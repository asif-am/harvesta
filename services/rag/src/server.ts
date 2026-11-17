import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { retrieve, getKnowledgeSlice } from './retriever.js';
import { seedKnowledgeBase } from './ingester.js';
import { chunkDocument } from './chunker.js';
import {
  addChunks,
  deleteDocument,
  getStoreStats,
  loadStoreFromDisk,
} from './store.js';
import type { KnowledgeDocument } from './types.js';

const app = express();
const PORT = Number(process.env.RAG_PORT ?? 4102);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

const retrievalSchema = z.object({
  query: z.string().min(1).max(5000),
  intent: z.string().max(100).optional(),
  language: z.string().max(30).optional(),
  state: z.string().max(100).optional(),
  region: z.string().max(100).optional(),
  crop: z.string().max(100).optional(),
  category: z.string().max(100).optional(),
  season: z.string().max(50).optional(),
  soilType: z.string().max(50).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

const ingestSchema = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(250),
  source: z.string().max(200).optional().default('Agricultural Advisory Bulletin'),
  content: z.string().min(10),
  url: z.string().url().optional(),
  state: z.string().max(100).optional(),
  region: z.string().max(100).optional(),
  crop: z.string().max(100).optional(),
  category: z.string().max(100).optional(),
  language: z.string().max(30).optional(),
  season: z.string().max(50).optional(),
  soilType: z.string().max(50).optional(),
  growthStage: z.string().max(80).optional(),
  tags: z.array(z.string()).optional(),
});

const syncSchema = z.object({
  crops: z
    .union([z.array(z.string()), z.string()])
    .optional()
    .transform((val) => {
      if (!val) return [];
      if (Array.isArray(val)) return val;
      return val.split(',').map((s) => s.trim()).filter(Boolean);
    }),
  state: z.string().max(100).optional(),
  soil: z.string().max(100).optional(),
  language: z.string().max(30).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

/*
 * =========================================================
 * HEALTH & STATISTICS
 * =========================================================
 */
app.get(['/health', '/api/v1/health'], (_req, res) => {
  res.json({
    ok: true,
    service: 'rag',
    version: '4.0.0',
    stats: getStoreStats(),
  });
});

app.get('/stats', (_req, res) => {
  res.json({
    ok: true,
    stats: getStoreStats(),
  });
});

/*
 * =========================================================
 * RETRIEVAL ENDPOINT
 * =========================================================
 */
app.post('/retrieve', (req, res) => {
  try {
    const request = retrievalSchema.parse(req.body);
    const sources = retrieve(request);
    res.json({
      ok: true,
      query: request.query,
      count: sources.length,
      sources,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: 'Invalid retrieval request.',
        details: error.issues,
      });
    }
    console.error('[RAG] Retrieval error:', error);
    res.status(500).json({ error: 'RAG retrieval failed.' });
  }
});

/*
 * =========================================================
 * DYNAMIC INGESTION ENDPOINT
 * =========================================================
 */
app.post('/ingest', (req, res) => {
  try {
    // Support either single document or array of documents
    const payload = Array.isArray(req.body) ? req.body : [req.body];
    let totalChunksAdded = 0;
    const documentIds: string[] = [];

    for (let i = 0; i < payload.length; i++) {
      const data = ingestSchema.parse(payload[i]);
      const docId = data.id || `manual-ingest-${Date.now()}-${i + 1}`;

      const doc: KnowledgeDocument = {
        ...data,
        id: docId,
        source: data.source || 'Verified Agricultural Extension',
      };

      const chunks = chunkDocument(doc);
      if (chunks.length > 0) {
        addChunks(chunks, true);
        totalChunksAdded += chunks.length;
        documentIds.push(docId);
      }
    }

    res.status(201).json({
      ok: true,
      message: `Successfully ingested ${documentIds.length} document(s) (${totalChunksAdded} chunks).`,
      documentIds,
      totalChunksAdded,
      stats: getStoreStats(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: 'Invalid document ingestion payload.',
        details: error.issues,
      });
    }
    console.error('[RAG] Ingestion error:', error);
    res.status(500).json({ error: 'Failed to ingest document.' });
  }
});

/*
 * =========================================================
 * DOCUMENT DELETION
 * =========================================================
 */
app.delete('/documents/:id', (req, res) => {
  const docId = req.params.id;
  const deleted = deleteDocument(docId);
  if (!deleted) {
    return res.status(404).json({ error: `Document ${docId} not found.` });
  }
  res.json({
    ok: true,
    message: `Document ${docId} and its chunks deleted successfully.`,
    stats: getStoreStats(),
  });
});

/*
 * =========================================================
 * DATASET RE-INDEXING
 * =========================================================
 */
app.post('/reindex', (_req, res) => {
  try {
    seedKnowledgeBase(true);
    res.json({
      ok: true,
      message: 'Knowledge base re-indexed successfully.',
      stats: getStoreStats(),
    });
  } catch (err) {
    console.error('[RAG] Reindex failed:', err);
    res.status(500).json({ error: 'Re-indexing failed.' });
  }
});

/*
 * =========================================================
 * OFFLINE / EDGE KNOWLEDGE SYNC
 * =========================================================
 */
function handleKnowledgeSync(req: express.Request, res: express.Response) {
  try {
    const raw = req.method === 'GET' ? req.query : req.body;
    const params = syncSchema.parse(raw);
    const chunks = getKnowledgeSlice(params);

    res.json({
      ok: true,
      count: chunks.length,
      cropsSynced: params.crops,
      stateSynced: params.state,
      chunks,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({
        error: 'Invalid knowledge sync request.',
        details: error.issues,
      });
    }
    console.error('[RAG] Knowledge sync error:', error);
    res.status(500).json({ error: 'RAG knowledge sync failed.' });
  }
}

app.get('/sync', handleKnowledgeSync);
app.post('/sync', handleKnowledgeSync);

/*
 * =========================================================
 * INITIALIZATION & STARTUP
 * =========================================================
 */
const loaded = loadStoreFromDisk();
if (!loaded) {
  seedKnowledgeBase(false);
}

app.listen(PORT, () => {
  console.log(`[RAG] Agricultural Knowledge Engine running on http://localhost:${PORT}`);
  console.log('[RAG] Knowledge Base Status:', getStoreStats());
});
