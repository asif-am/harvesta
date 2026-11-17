import { query } from '../db.js';
import { syncKnowledge } from '../ai/rag/index.js';
import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from 'express';

import {
  z,
} from 'zod';

import {
  getProviderStatus,
  runAssistantPipeline,
  runAssistantPipelineStream,
  diagnosePlantPathology,
  calculateAcreageDosage,
  analyzeCropImage,
  ICAR_PLANT_DISEASES,
} from '../ai/index.js';

import {
  generateAIFarmAlerts,
} from '../ai/notifications/alertEngine.js';
import { assistantRequestSchema } from '../contracts/assistant.js';

const router = Router();

function cleanBase64(str: string): string {
  const trimmed = str.trim();
  return trimmed.includes(',') ? trimmed.split(',')[1].trim() : trimmed;
}

function normalizeImagePayload(raw: Record<string, any>) {
  const img = raw.image;
  if (!img && typeof raw.imageBase64 === 'string' && raw.imageBase64.trim()) {
    return {
      mimeType: raw.imageMimeType || 'image/jpeg',
      data: cleanBase64(raw.imageBase64),
    };
  }
  if (img && typeof img === 'object') {
    const data = img.data || img.base64;
    if (typeof data === 'string' && data.trim()) {
      return {
        mimeType: img.mimeType || 'image/jpeg',
        data: cleanBase64(data),
        filename: img.filename,
      };
    }
  }
  return undefined;
}

function parseChatPayload(raw: Record<string, any>, authUserId?: string) {
  const messageText = (raw.message ?? raw.text ?? '').toString().trim();
  const image = normalizeImagePayload(raw);

  if (!messageText && !image) {
    return { error: 'Message or image is required.' };
  }

  const conversation = Array.isArray(raw.conversation)
    ? raw.conversation
        .filter((m: any) => m && typeof m.content === 'string' && m.content.trim().length > 0)
        .map((m: any) => ({
          role: m.role === 'model' ? 'assistant' : m.role,
          content: m.content.trim(),
        }))
    : undefined;

  const payload = {
    ...raw,
    message: messageText || 'Please analyze this image.',
    preferredModel: raw.preferredModel || raw.preferredModelMode,
    farmId: typeof raw.farmId === 'string' && raw.farmId.trim().length > 2 ? raw.farmId.trim() : undefined,
    fieldId: typeof raw.fieldId === 'string' && raw.fieldId.trim().length > 2 ? raw.fieldId.trim() : undefined,
    image,
    conversation,
    ownerId: authUserId,
    farmContext: raw.farmContext,
  };

  return { input: assistantRequestSchema.parse(payload) };
}

async function handleChat(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = parseChatPayload(req.body || {}, req.auth?.userId);
    if ('error' in parsed) {
      return res.status(400).json({ error: parsed.error });
    }

    const result = await runAssistantPipeline(parsed.input);
    res.json({
      ...result,
      reply: result.answer,
    });
  } catch (error) {
    next(error);
  }
}

async function handleChatStream(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = parseChatPayload(req.body || {}, req.auth?.userId);
    if ('error' in parsed) {
      return res.status(400).json({ error: parsed.error });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const controller = new AbortController();
    req.on('close', () => {
      controller.abort();
    });

    const result = await runAssistantPipelineStream(
      parsed.input,
      (token) => {
        res.write(`data: ${JSON.stringify({ type: 'token', token })}\n\n`);
      },
      controller.signal,
    );

    res.write(
      `data: ${JSON.stringify({
        type: 'done',
        answer: result.answer,
        reply: result.answer,
        intent: result.intent,
        language: result.language,
        model: result.model,
        provider: result.provider,
        safety: result.safety,
        sources: result.sources,
        vision: result.vision,
        actions: result.actions,
        metadata: result.metadata,
      })}\n\n`,
    );
    res.end();
  } catch (error) {
    if (!res.headersSent) {
      next(error);
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: error instanceof Error ? error.message : String(error) })}\n\n`);
      res.end();
    }
  }
}

router.post('/chat/stream', handleChatStream);
router.post('/stream', handleChatStream);
router.post('/chat', handleChat);
router.post('/', handleChat);

router.get(['/', '/notifications', '/alerts'], async (req: Request, res: Response, next: NextFunction) => {
  try {
    const farmId = typeof req.query.farmId === 'string' && req.query.farmId.length > 5 ? req.query.farmId : undefined;
    const fieldId = typeof req.query.fieldId === 'string' && req.query.fieldId.length > 5 ? req.query.fieldId : undefined;
    const language = typeof req.query.language === 'string' ? req.query.language : 'en';
    const alerts = await generateAIFarmAlerts({ farmId, fieldId, language });
    res.json({ ok: true, alerts });
  } catch (error) {
    next(error);
  }
});

router.get(
  ['/status', '/health'],
  (_req, res) => {
    res.json({
      ok: true,

      architecture: [
        'multilingual',
        'intent-router',
        'farm-context',
        'rag',
        'vision',
        'safety-engine',
        'model-router',
        'local-q4',
        'hybrid',
        'cloud',
      ],

      providers:
        getProviderStatus(),
    });
  },
);


router.all(['/sync-knowledge', '/knowledge-sync'], async (req: Request, res: Response, next: NextFunction) => {
  try {
    const raw = req.method === 'GET' ? req.query : req.body;
    let crops: string[] = [];
    let state: string | undefined = typeof raw.state === 'string' && raw.state.trim() ? raw.state.trim() : undefined;
    let soil: string | undefined = typeof raw.soil === 'string' && raw.soil.trim() ? raw.soil.trim() : undefined;

    if (raw.crops) {
      if (Array.isArray(raw.crops)) {
        crops = raw.crops.map((c: any) => String(c).trim()).filter(Boolean);
      } else if (typeof raw.crops === 'string') {
        crops = raw.crops.split(',').map((c: string) => c.trim()).filter(Boolean);
      }
    }

    const userId = req.auth?.userId;
    if (userId && crops.length === 0) {
      try {
        const cropRows = await query<{ name: string; variety?: string }>(
          `SELECT DISTINCT c.name, c.variety
           FROM crops c
           JOIN fields f ON f.id = c.field_id
           JOIN farms fm ON fm.id = f.farm_id
           WHERE fm.owner_id = $1`,
          [userId]
        );
        crops = cropRows.map((r) => r.name).filter(Boolean);

        if (!state) {
          const farmRows = await query<{ state?: string; district?: string }>(
            `SELECT state, district FROM farms WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 1`,
            [userId]
          );
          if (farmRows.length > 0 && farmRows[0].state) {
            state = farmRows[0].state;
          }
        }
      } catch (dbErr) {
        console.warn('[AI/SyncKnowledge] Could not query user farm context from DB:', dbErr);
      }
    }

    if (crops.length === 0) {
      crops = ['Wheat', 'Rice', 'Mustard'];
    }

    const limitVal = typeof raw.limit === 'number' ? raw.limit : (raw.limit ? Number(raw.limit) : 25);
    const syncResult = await syncKnowledge({
      crops,
      state,
      soil,
      limit: Number.isNaN(limitVal) ? 25 : limitVal,
    });

    res.json({
      ok: true,
      farmerId: userId ?? 'farmer-default',
      cropsSynced: syncResult.cropsSynced,
      stateSynced: syncResult.stateSynced ?? state ?? 'All India',
      count: syncResult.count,
      chunks: syncResult.chunks,
      timestamp: syncResult.timestamp,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * ICAR Plant Pathology Catalog
 */
router.get(['/pathology/catalog', '/plant-pathology/catalog', '/catalog'], (_req: Request, res: Response) => {
  res.json({
    ok: true,
    total: ICAR_PLANT_DISEASES.length,
    diseases: ICAR_PLANT_DISEASES.map((d) => ({
      id: d.id,
      crop: d.crop,
      cropHi: d.cropHi,
      disease: d.disease,
      diseaseHi: d.diseaseHi,
      pathogenType: d.pathogenType,
      severity: d.severity,
      activeIngredient: d.activeIngredient,
      dosagePerAcre: d.dosagePerAcre,
      source: d.source,
    })),
  });
});

/**
 * ICAR Plant Pathology Diagnosis
 */
router.post(['/pathology/diagnose', '/plant-pathology/diagnose', '/diagnose'], async (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, any>;
  const queryText = (body.query || body.disease || body.symptoms || '').toString();
  const filename = body.filename ? String(body.filename) : undefined;
  const cropHint = body.crop ? String(body.crop) : undefined;
  const acreage = typeof body.acreage === 'number' ? body.acreage : parseFloat(body.acreage) || 1.0;
  const imageBase64 = body.imageBase64 || body.image;
  const biomarkers = body.biomarkers as Record<string, number> | undefined;
  const leafMorphology = (body.leafMorphology || body.morphology) as Record<string, any> | undefined;

  let visionRes: any = null;
  if (imageBase64) {
    try {
      visionRes = await analyzeCropImage(
        { data: imageBase64, mimeType: body.imageMimeType || 'image/jpeg', filename },
        { query: queryText, cropHint, biomarkers, leafMorphology }
      );
    } catch (e) {
      console.warn('[Pathology Route] Vision analysis notice:', e);
    }
  }

  let chromaticHint = '';
  if (biomarkers) {
    if (biomarkers.powderyPct && biomarkers.powderyPct > 1.5) chromaticHint += ' powdery mildew white mycelium bloom';
    if (biomarkers.rustPct && biomarkers.rustPct > 5) chromaticHint += ' rust pustules';
    if (biomarkers.necrosisPct && biomarkers.necrosisPct > 9) chromaticHint += ' necrotic lesion spots';
    if (biomarkers.chlorosisPct && biomarkers.chlorosisPct > 15) chromaticHint += ' chlorosis yellowing';
  }

  // Vision diagnosis takes precedence over generic query placeholders
  const isGenericQuery = !queryText || queryText === 'crop disease leaf image' || queryText === 'crop leaf pathology' || queryText.endsWith('.jpg') || queryText.endsWith('.avif') || queryText.endsWith('.png');
  const searchInput = (visionRes?.disease && isGenericQuery)
    ? `${visionRes.crop || ''} ${visionRes.disease} ${visionRes.scientificName || ''}`.trim()
    : (visionRes?.disease)
      ? `${visionRes.crop || ''} ${visionRes.disease} ${queryText}`.trim()
      : `${queryText || ''} ${chromaticHint} ${filename || ''}`.trim();

  const diagnosis = diagnosePlantPathology(searchInput || 'crop disease', {
    filename,
    cropHint: visionRes?.crop || cropHint,
    biomarkers,
    leafMorphology,
  });

  const isUnrecognized = diagnosis.record.id === 'unrecognized-non-target-plant';
  const finalCrop = isUnrecognized ? diagnosis.record.crop : (visionRes?.crop || diagnosis.record.crop);
  const finalCropHi = isUnrecognized ? diagnosis.record.cropHi : (visionRes?.cropHi || diagnosis.record.cropHi);
  const finalDisease = isUnrecognized ? diagnosis.record.disease : (visionRes?.disease || diagnosis.record.disease);
  const finalDiseaseHi = isUnrecognized ? diagnosis.record.diseaseHi : (visionRes?.diseaseHi || diagnosis.record.diseaseHi);
  const finalConfidence = isUnrecognized
    ? 15
    : (visionRes && typeof visionRes.confidence === 'number' && visionRes.confidence > 0)
      ? Math.round(visionRes.confidence <= 1 ? visionRes.confidence * 100 : visionRes.confidence)
      : diagnosis.confidence;

  const dosage = calculateAcreageDosage(diagnosis.record.id, acreage);

  // If vision provided specific foliar symptoms, combine them with ICAR reference description
  const combinedSymptomsEn = (visionRes?.symptoms && visionRes.symptoms.length > 0 && !isUnrecognized)
    ? `${visionRes.symptoms.join('. ')}. (ICAR Diagnostic Reference: ${diagnosis.record.symptomsEn})`
    : diagnosis.record.symptomsEn;

  res.json({
    ok: true,
    diagnosis: {
      id: diagnosis.record.id,
      isUnrecognized,
      crop: finalCrop,
      cropHi: finalCropHi,
      disease: finalDisease,
      diseaseHi: finalDiseaseHi,
      scientificName: diagnosis.record.scientificName,
      pathogenType: isUnrecognized ? 'Healthy' : (visionRes?.pathogenType || diagnosis.record.pathogenType),
      severity: isUnrecognized ? 'Low' : (visionRes?.severity || diagnosis.record.severity),
      confidence: finalConfidence,
      favorableConditions: diagnosis.record.favorableConditions,
      phiDays: diagnosis.record.phiDays,
      reiHours: diagnosis.record.reiHours,
      differentials: isUnrecognized ? [] : (diagnosis.differentials || []),
      symptomsEn: combinedSymptomsEn,
      symptomsHi: diagnosis.record.symptomsHi,
      chemicalControlEn: diagnosis.record.chemicalControlEn,
      chemicalControlHi: diagnosis.record.chemicalControlHi,
      activeIngredient: diagnosis.record.activeIngredient,
      dosagePerLitre: diagnosis.record.dosagePerLitre,
      dosagePerAcre: diagnosis.record.dosagePerAcre,
      waterPerAcreLiters: diagnosis.record.waterPerAcreLiters,
      organicControlEn: diagnosis.record.organicControlEn,
      organicControlHi: diagnosis.record.organicControlHi,
      preventionEn: diagnosis.record.preventionEn,
      preventionHi: diagnosis.record.preventionHi,
      source: diagnosis.record.source,
      dosageCalculation: dosage,
      observations: visionRes?.observations || [],
    },
  });
});

/**
 * Dynamic Chemical Dosage Calculator
 */
router.post(['/pathology/dosage', '/plant-pathology/dosage', '/dosage'], (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, any>;
  const diseaseId = String(body.diseaseId || 'wheat-yellow-rust');
  const acreage = typeof body.acreage === 'number' ? body.acreage : parseFloat(body.acreage) || 1.0;

  const dosage = calculateAcreageDosage(diseaseId, acreage);
  res.json({
    ok: true,
    diseaseId,
    acreage,
    dosage,
  });
});

export default router;