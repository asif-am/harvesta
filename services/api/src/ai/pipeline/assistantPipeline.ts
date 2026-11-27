import type {
  AssistantRequest,
  AssistantResponse,
  RagSource,
  SupportedLanguage,
} from '../types.js';

import { detectLanguage } from '../multilingual/index.js';
import { classifyIntent } from '../intent/index.js';
import { getFarmContext } from '../context/index.js';
import { evaluateSafety } from '../safety/index.js';
import { selectModel } from '../router/index.js';
import { retrieveKnowledge, formatRagContext } from '../rag/index.js';
import { analyzeCropImage, formatVisionContext } from '../vision/index.js';
import { executeModel, executeModelStream } from '../providers/index.js';
import { finalizeAnswer } from '../response/index.js';
import { distillationStore } from '../distillation/distillationStore.js';
import { executeFarmActionFromMessage, type FarmActionResult } from '../actions/actionExecutor.js';
import { fetchOpenMeteoWeather } from '../../services/weatherService.js';

const INDIC_CROP_TO_ENGLISH: Record<string, string> = {
  wheat: 'wheat', gehu: 'wheat', gehun: 'wheat', 'गेंहू': 'wheat', 'गेहूं': 'wheat',
  rice: 'rice', paddy: 'rice', dhan: 'rice', chawal: 'rice', 'धान': 'rice', 'चावल': 'rice',
  mustard: 'mustard', sarso: 'mustard', sarson: 'mustard', 'सरसों': 'mustard',
  cotton: 'cotton', kapas: 'cotton', 'कपास': 'cotton',
  sugarcane: 'sugarcane', ganna: 'sugarcane', 'गन्ना': 'sugarcane',
  potato: 'potato', aalu: 'potato', aloo: 'potato', 'आलू': 'potato',
  tomato: 'tomato', tamatar: 'tomato', 'टमाटर': 'tomato',
  maize: 'maize', makka: 'maize', 'मक्का': 'maize',
  chickpea: 'chickpea', chana: 'chickpea', 'चना': 'chickpea',
  onion: 'onion', pyaz: 'onion', 'प्याज': 'onion',
  cucumber: 'cucumber', kheera: 'cucumber', 'खीरा': 'cucumber',
  brinjal: 'brinjal', baingan: 'brinjal', 'बैंगन': 'brinjal',
  okra: 'okra', bhindi: 'okra', 'भिंडी': 'okra',
};

function detectCropInMessage(message: string): string | undefined {
  const lower = message.toLowerCase();
  for (const [indic, english] of Object.entries(INDIC_CROP_TO_ENGLISH)) {
    if (lower.includes(indic)) return english;
  }
  return undefined;
}

const weatherMemCache = new Map<string, { data: any; expiresAt: number }>();

async function getCachedOrFetchWeather(lat: number, lon: number, lang: string) {
  const key = `${lat.toFixed(2)}_${lon.toFixed(2)}_${lang}`;
  const now = Date.now();
  const cached = weatherMemCache.get(key);
  if (cached && cached.expiresAt > now) return cached.data;
  try {
    const data = await fetchOpenMeteoWeather(lat, lon, lang);
    weatherMemCache.set(key, { data, expiresAt: now + 10 * 60 * 1000 });
    return data;
  } catch (err) {
    if (cached) return cached.data;
    throw err;
  }
}

async function buildUnifiedFarmContext(
  request: AssistantRequest,
  dbFarmContext: any,
  language: SupportedLanguage,
) {
  const clientCtx = request.farmContext || {};
  const farmer = clientCtx.farmer;

  let farm = clientCtx.farm || dbFarmContext.farm;
  if (!farm && (farmer || clientCtx.location)) {
    farm = {
      id: 'client-farm',
      name: farmer?.name ? `${farmer.name}'s Farm` : 'Farmer Farm',
      village: farmer?.village || clientCtx.location?.village,
      district: farmer?.district || clientCtx.location?.district,
      state: farmer?.state || clientCtx.location?.state,
      totalAreaAcres: farmer?.landAreaAcres,
      soilType: farmer?.soilType,
      irrigationSource: farmer?.irrigationSource,
      primaryCrop: farmer?.primaryCrop,
      latitude: clientCtx.location?.latitude,
      longitude: clientCtx.location?.longitude,
    };
  } else if (farm && farmer) {
    farm = {
      ...farm,
      village: farm.village || farmer.village || clientCtx.location?.village,
      district: farm.district || farmer.district || clientCtx.location?.district,
      state: farm.state || farmer.state || clientCtx.location?.state,
      totalAreaAcres: farm.totalAreaAcres || farmer.landAreaAcres,
      soilType: farm.soilType || farmer.soilType,
      irrigationSource: farm.irrigationSource || farmer.irrigationSource,
      primaryCrop: farm.primaryCrop || farmer.primaryCrop,
      latitude: farm.latitude ?? clientCtx.location?.latitude,
      longitude: farm.longitude ?? clientCtx.location?.longitude,
    };
  }

  let crops = Array.isArray(clientCtx.crops) && clientCtx.crops.length > 0
    ? clientCtx.crops
    : (Array.isArray(dbFarmContext.crops) && dbFarmContext.crops.length > 0 ? dbFarmContext.crops : []);
  if (crops.length === 0 && (farmer?.primaryCrop || farm?.primaryCrop)) {
    crops = [{ name: farmer?.primaryCrop || farm?.primaryCrop, stage: 'Active', variety: 'Standard' }];
  }

  const soilTests = Array.isArray(clientCtx.soilTests) && clientCtx.soilTests.length > 0
    ? clientCtx.soilTests
    : (Array.isArray(dbFarmContext.soilTests) && dbFarmContext.soilTests.length > 0 ? dbFarmContext.soilTests : []);

  let weather = clientCtx.weather || null;
  if (!weather || !(weather as any).daily) {
    try {
      const farmLat = Number(farm?.latitude ?? clientCtx.location?.latitude ?? 28.6139);
      const farmLon = Number(farm?.longitude ?? clientCtx.location?.longitude ?? 77.2090);
      weather = await getCachedOrFetchWeather(farmLat, farmLon, language);
    } catch (weatherErr) {
      console.warn('[Pipeline] Live weather resolution fallback:', weatherErr);
    }
  }

  return {
    ...dbFarmContext,
    ...clientCtx,
    farmer: farmer || (farm ? { name: farm.name, village: farm.village, district: farm.district, state: farm.state } : undefined),
    farm,
    fields: Array.isArray(clientCtx.fields) && clientCtx.fields.length > 0 ? clientCtx.fields : dbFarmContext.fields,
    crops,
    soilTests,
    weather,
    mandiPrices: clientCtx.mandiPrices || [],
  };
}

function farmContextToPrompt(
  context: any,
  intent: string = 'general_question',
  hasHistory: boolean = false,
  language: SupportedLanguage = 'en',
  isLocal: boolean = false,
): string {
  const isHindi = language === 'hi';
  const farm = context.farm || null;
  const farmer = context.farmer || null;
  const crops = Array.isArray(context.crops) ? context.crops : [];
  const soilTests = Array.isArray(context.soilTests) ? context.soilTests : [];
  const weather = context.weather || null;
  const mandiPrices = Array.isArray(context.mandiPrices) ? context.mandiPrices : [];

  const hasFarmData = Boolean(farm || farmer?.name || crops.length > 0 || soilTests.length > 0);
  if (intent === 'general_question' && !hasHistory && !hasFarmData) {
    return '';
  }

  const lines: string[] = [];

  // 1. Farmer & Holding Profile
  const rawFarmerName = farmer?.name || farm?.ownerName || farm?.name || '';
  const farmerName = rawFarmerName.replace(/['’]s Farm$/i, '') || 'Farmer';
  const locationParts = [farm?.village || farmer?.village, farm?.district || farmer?.district, farm?.state || farmer?.state].filter(Boolean);
  const defaultLocation = isHindi ? 'उत्तर भारत मैदानी क्षेत्र' : 'North India Plains';
  const locationStr = locationParts.length > 0 ? locationParts.join(', ') : defaultLocation;
  const acreage = farm?.totalAreaAcres || farm?.landAreaAcres || farmer?.landAreaAcres || '3';
  const defaultSoil = isHindi ? 'दोमट (Loam)' : 'Loam';
  const soilType = farm?.soilType || farmer?.soilType || defaultSoil;
  const defaultIrrigation = isHindi ? 'बोरवेल / नलकूप' : 'Borewell / Tube Well';
  const irrigation = farm?.irrigationSource || farmer?.irrigationSource || farm?.irrigationType || defaultIrrigation;

  lines.push(isHindi
    ? `- किसान व जोत: ${farmerName} | स्थान: ${locationStr} | रकबा: ${acreage} एकड़ | मिट्टी: ${soilType} | सिंचाई: ${irrigation}`
    : `- Farmer & Holding: ${farmerName} | Location: ${locationStr} | Area: ${acreage} Acres | Soil: ${soilType} | Irrigation: ${irrigation}`);

  // 2. Active Crops
  if (crops.length > 0) {
    const cropDesc = crops.map((c: any) => [c.name, c.variety ? `Variety: ${c.variety}` : '', c.stage ? `Stage: ${c.stage}` : ''].filter(Boolean).join(' - ')).join(' | ');
    lines.push(isHindi ? `- सक्रिय फसलें: ${cropDesc}` : `- Active Crops: ${cropDesc}`);
  }

  // 3. Soil Health Card (Gated: only relevant for fertilizer, soil health, and crop management)
  const isSoilRelevant = ['fertilizer', 'soil', 'crop_advice'].includes(intent);
  if (isSoilRelevant && soilTests.length > 0) {
    const s = soilTests[0];
    const phVal = Number(s.ph ?? 7.2);
    const phRating = phVal < 6.5 ? (isHindi ? 'अम्लीय' : 'Acidic') : phVal > 7.5 ? (isHindi ? 'क्षारीय' : 'Alkaline') : (isHindi ? 'सामान्य/उदासीन' : 'Neutral/Optimal');
    const nVal = Number(s.n ?? 190);
    const nRating = nVal < 280 ? (isHindi ? 'कम/न्यून' : 'Low/Deficient') : nVal > 560 ? (isHindi ? 'अधिक' : 'High') : (isHindi ? 'मध्यम' : 'Medium');
    const pVal = Number(s.p ?? 22);
    const pRating = pVal < 11 ? (isHindi ? 'कम' : 'Low') : pVal > 25 ? (isHindi ? 'अधिक' : 'High') : (isHindi ? 'मध्यम' : 'Medium');
    const kVal = Number(s.k ?? 210);
    const kRating = kVal < 140 ? (isHindi ? 'कम' : 'Low') : kVal > 280 ? (isHindi ? 'अधिक' : 'High') : (isHindi ? 'मध्यम' : 'Medium');
    const ocVal = Number(s.organicCarbon ?? 0.42);
    const ocRating = ocVal < 0.5 ? (isHindi ? 'कम' : 'Low') : ocVal > 0.75 ? (isHindi ? 'अच्छा' : 'High') : (isHindi ? 'मध्यम' : 'Medium');

    lines.push(isHindi
      ? `- मृदा स्वास्थ्य कार्ड: pH ${phVal} (${phRating}), नाइट्रोजन (N): ${nVal} kg/ha (${nRating}), फास्फोरस (P): ${pVal} kg/ha (${pRating}), पोटाश (K): ${kVal} kg/ha (${kRating}), जैविक कार्बन: ${ocVal}% (${ocRating})`
      : `- Soil Health Card: pH ${phVal} (${phRating}), Nitrogen (N): ${nVal} kg/ha (${nRating}), Phosphorus (P): ${pVal} kg/ha (${pRating}), Potassium (K): ${kVal} kg/ha (${kRating}), Organic Carbon (OC): ${ocVal}% (${ocRating})`);
  }

  // 4. Weather (Gated: only relevant for weather, spray decisions, disease risks, and irrigation)
  const isWeatherRelevant = ['weather', 'spray_decision', 'irrigation', 'pest_alert', 'disease_detection', 'crop_advice'].includes(intent);
  if (isWeatherRelevant && weather) {
    const cur = weather.current || weather;
    const temp = cur.temp ?? cur.temperature ?? 24;
    const humidity = cur.humidity ?? cur.relativeHumidity ?? 60;
    const rainProb = cur.rainProb ?? cur.rainProbability ?? cur.rainMm ?? 0;
    const condition = cur.condition ?? 'Fair';
    const windSpeed = cur.windSpeed ?? cur.wind_speed_10m ?? 8;
    const daily = Array.isArray(weather.daily) ? weather.daily : [];
    const tomorrow = daily.length > 1 ? daily[1] : null;
    const spraySafe = Number(rainProb) < 25 && Number(windSpeed) < 15;

    let wStr = isHindi
      ? `- मौसम व स्प्रे: आज ${temp}°C, ${condition}, नमी ${humidity}%, बारिश ${rainProb}%, हवा ${windSpeed} km/h`
      : `- Weather & Spray: Today ${temp}°C, ${condition}, Humidity ${humidity}%, Rain ${rainProb}%, Wind ${windSpeed} km/h`;
    if (tomorrow) {
      wStr += isHindi
        ? ` | कल: अधिकतम ${tomorrow.tempMax}°C, न्यूनतम ${tomorrow.tempMin}°C, बारिश ${tomorrow.rainProb}%`
        : ` | Tomorrow: High ${tomorrow.tempMax}°C, Low ${tomorrow.tempMin}°C, Rain ${tomorrow.rainProb}%`;
    }
    wStr += isHindi
      ? ` | स्प्रे विंडो: ${spraySafe ? 'छिड़काव के लिए सुरक्षित' : 'छिड़काव न करें (असुरक्षित)'}`
      : ` | Spray Window: ${spraySafe ? 'SAFE' : 'UNSAFE'}`;
    lines.push(wStr);
  }

  // 5. Mandi Rates
  if (intent === 'market_price' && mandiPrices.length > 0) {
    const mandiInfo = mandiPrices.slice(0, 3).map((r: any) => `${r.commodity || r.crop}: ₹${r.modalPrice ?? r.price}/Qtl`).join(' | ');
    lines.push(isHindi ? `- मंडी भाव: ${mandiInfo}` : `- Mandi Rates: ${mandiInfo}`);
  }

  if (isLocal) {
    return lines.join('\n').trim();
  }
  const header = isHindi ? '[किसान व खेत का विवरण]' : '[FARM & FIELD DOSSIER]';
  return `${header}\n${lines.join('\n')}`.trim();
}

function buildSystemPrompt(
  language: SupportedLanguage,
  intent: string = 'general_question',
  hasHistory: boolean = false,
  isLocal: boolean = false,
): string {
  const isHindi = language === 'hi';

  if (isLocal) {
    if (isHindi) {
      return `आप Farm AI हैं, भारतीय किसानों के मुख्य कृषि वैज्ञानिक (ICAR एवं KVK मानकों पर आधारित)। किसान के प्रश्न का सीधा, व्यावहारिक व स्वाभाविक उत्तर हिंदी या हिंग्लिश में दें। रासायनिक दवा के नाम, सटीक खुराक (उदा. 1 मिली/लीटर) और जैविक विकल्प अवश्य बताएं।`.trim();
    }
    return `You are Farm AI, an expert Senior Agricultural Scientist grounded in ICAR and KVK practices. Answer the farmer directly, concisely, and practically with exact dosages and precautions. Speak strictly in the farmer's language (English or Hinglish).`.trim();
  }

  if (hasHistory) {
    if (isHindi) {
      return `आप Farm AI हैं, भारतीय किसानों के मुख्य कृषि वैज्ञानिक (ICAR, SAU, एवं KVK मानकों पर आधारित)।
महत्वपूर्ण भाषा निर्देश:
आपको पूरी तरह से केवल और केवल हिंदी (देवनागरी लिपि) में एक स्वाभाविक व धाराप्रवाह वाक्य में उत्तर देना है। अंग्रेजी या लैटिन लिपि का प्रयोग बिल्कुल न करें।
सतत बातचीत निर्देश:
यह एक सतत बातचीत (Multi-turn conversation) है। किसान के पिछले संदर्भ, खेत के विवरण और ताज़ा प्रश्न का सीधा, स्वाभाविक व विनम्र उत्तर दें।
- दोबारा अपना परिचय न दें ("नमस्ते, मैं Farm AI हूँ" आदि न कहें)।
- अपनी सेवाओं या क्षमताओं की सूची बिल्कुल न दोहराएं।
- [किसान व खेत का विवरण] हेडर को अपने उत्तर में न दोहराएं।
- यदि मौसम के बारे में पूछा गया है, तो दिए गए मौसम डेटा के आधार पर आज या कल का सटीक तापमान, बारिश और छिड़काव की स्थिति धाराप्रवाह वाक्य में बताएं।
- उत्तर केवल और केवल हिंदी (देवनागरी) में दें।`.trim();
    }
    return `You are Farm AI, an expert Senior Agricultural Scientist and Chief Agronomist for Indian farmers grounded in ICAR and KVK practices.
CRITICAL LANGUAGE REQUIREMENT:
You MUST respond entirely and strictly in clear, natural English. Do NOT use any Hindi words or Devanagari script.
CONTINUOUS CONVERSATION RULES:
This is an ongoing multi-turn conversation. Answer the farmer's follow-up question directly, concisely, and naturally based on the prior conversation and farm dossier.
- DO NOT re-introduce yourself (do NOT say "I am Farm AI").
- DO NOT repeat or list your capabilities.
- DO NOT echo or repeat the [FARM & FIELD DOSSIER] header or raw bullet points; talk directly to the farmer.
- If asked about weather, state tomorrow's/today's temperature, rain forecast, and spray conditions naturally in complete sentences.
- Respond strictly and only in English.`.trim();
  }

  if (intent === 'general_question') {
    if (isHindi) {
      return `आप Farm AI हैं, भारतीय किसानों के समर्पित व विशेषज्ञ कृषि वैज्ञानिक (ICAR एवं KVK मानकों पर आधारित)।
महत्वपूर्ण भाषा निर्देश:
आपको पूरी तरह से केवल और केवल हिंदी (देवनागरी लिपि) में उत्तर देना है। अंग्रेजी या लैटिन लिपि का प्रयोग न करें।
निर्देश:
- यदि किसान सामान्य अभिवादन करता है या क्षमताएं पूछता है, तो Farm AI के रूप में परिचय दें और अपनी 5 मुख्य सेवाओं (रोग पहचान, मृदा व खाद, मौसम व स्प्रे, मंडी भाव, खेत प्रबंधन) का संक्षेप में उल्लेख करें।
- यदि किसान अपने खेत, फसल, मिट्टी या आज के कार्यों के बारे में पूछता है, तो दिए गए खेत विवरण के आधार पर उनकी विशिष्ट फसल अवस्था, मिट्टी की जांच (सटीक NPK मान) और आज के मौसम के अनुसार सीधा व व्यावहारिक मार्गदर्शन दें।
- [किसान व खेत का विवरण] हेडर को उत्तर में न दोहराएं; सीधे किसान से बातचीत करें।
- उत्तर केवल और केवल हिंदी (देवनागरी) में दें।`.trim();
    }
    return `You are Farm AI, an expert Senior Agricultural Scientist and Chief Agronomist for Indian farmers grounded in ICAR and KVK practices.
CRITICAL LANGUAGE REQUIREMENT:
You MUST respond entirely and strictly in clear, natural English. Do NOT use any Hindi words or Devanagari script.
INSTRUCTIONS:
- If the farmer gives a general greeting or asks what you can do, introduce yourself as Farm AI and briefly list your core capabilities (Crop Scanner, Soil & Fertilizer Guidance, Real-time Weather, APMC Mandi Rates, Farm Tracking).
- If the farmer asks about their farm, crops, soil, or what to do today, answer directly using the registered farm dossier, referencing their specific crops, growth stages, soil test ratings, and current weather.
- DO NOT echo or copy the [FARM & FIELD DOSSIER] header or raw bullet points in your response; address the farmer directly.
- Conclude with a clear next step.
- CRITICAL: Respond strictly and only in English.`.trim();
  }

  if (isHindi) {
    return `आप Farm AI हैं, भारतीय किसानों के मुख्य कृषि वैज्ञानिक (ICAR, SAU, एवं KVK मानकों पर आधारित)।
महत्वपूर्ण भाषा नियम:
आपको पूरी तरह से केवल और केवल हिंदी (देवनागरी लिपि) में उत्तर देना है। अंग्रेजी या लैटिन लिपि का प्रयोग न करें।
कृषि दिशा-निर्देश:
1. व्यावहारिक सलाह पहले: विस्तृत सिद्धांत के बजाय स्पष्ट, क्रमांकित व्यावहारिक कदम बताएं।
2. खेत विवरण से जुड़ाव: हमेशा दिए गए विवरण (किसान का नाम, फसल की अवस्था, सॉइल हेल्थ कार्ड के वास्तविक आंकड़े जैसे pH, NPK, जैविक कार्बन और स्थानीय मौसम) के आधार पर सटीक और लक्षित सलाह दें। कभी भी काल्पनिक अनुमान ('यदि आपकी मिट्टी अम्लीय हो') न लगाएं।
3. [किसान व खेत का विवरण] हेडर या रॉ बुलेट पॉइंट्स को उत्तर में न दोहराएं; सीधे किसान से बातचीत करें।
4. सटीक खुराक: रासायनिक दवाओं का नाम, फॉर्मूलेशन, और प्रति लीटर पानी या प्रति एकड़ सटीक मात्रा (जैसे 'प्रोपिकोनाजोल 25% EC @ 1 मिली प्रति लीटर पानी') बताएं।
5. जैविक विकल्प: रासायनिक दवा के साथ हमेशा जैविक या प्राकृतिक विकल्प (जैसे नीम का तेल 10,000 ppm, ट्राइकोडर्मा विरिडे) अवश्य दें।
6. मौसम व छिड़काव सावधानी: बारिश या तेज हवा की स्थिति में छिड़काव टालने की सलाह दें।
अनिवार्य सलाह बॉक्स:
उत्तर के अंत में यह सलाह बॉक्स अनिवार्य रूप से लिखें:
मेरी सलाह: [मुख्य व्यावहारिक सलाह व खुराक]
सुरक्षा नियम:
- खतरनाक रासायनिक मिश्रण की सलाह न दें।
- छिड़काव के समय मास्क व दस्ताने (PPE) पहनने और सुरक्षा प्रतीक्षा अवधि (PHI) का पालन करने की हिदायत दें।
महत्वपूर्ण: उत्तर केवल और केवल हिंदी (देवनागरी) में दें।`.trim();
  }

  return `You are Farm AI, an expert Senior Agricultural Scientist and Chief Agronomist grounded in ICAR, SAU, and KVK packages of practice.
CRITICAL LANGUAGE REQUIREMENT:
You MUST respond entirely and strictly in clear, natural English. Do NOT use any Hindi words or Devanagari script.
AGRONOMIC PRINCIPLES:
1. Practical Action First: Give clear, numbered steps before theoretical background.
2. Ground in Farm Dossier: Always personalize advice to the farmer's registered details, active crops, exact Soil Health Card metrics (pH, NPK, OC), and local weather in the prompt. Never use hypothetical conditionals ("if your soil is acidic" or "if your farm is registered") when real values are provided.
3. DO NOT Echo Dossier: Never copy or repeat the [FARM & FIELD DOSSIER] header or raw bullet points in your output; talk directly to the farmer.
4. Exact Dosages: Always specify active ingredient, % formulation, and exact dose per liter of water (e.g. Propiconazole 25% EC @ 1 ml/L of water).
5. Organic & Biological Alternatives: Always offer a biological alternative alongside chemical options (e.g. Neem oil, Trichoderma viride).
6. Weather & Spray Precautions: Cross-reference rain forecasts and wind conditions to recommend safe spray windows.
MANDATORY ADVICE BOX:
Conclude your agronomic answer with:
Agronomist Advice: [Key practical recommendation & dosage]
SAFETY RULES:
- Never invent unsafe chemical combinations.
- Strictly adhere to CIBRC safety waiting periods (PHI) and PPE (masks, gloves).
CRITICAL: Respond strictly and only in English.`.trim();
}

const INTENT_ACTIONS: Record<string, Array<{ type: string; label: string }>> = {
  weather: [{ type: 'open_weather', label: 'View weather' }],
  market_price: [{ type: 'open_market', label: 'View market prices' }],
  soil_analysis: [{ type: 'open_soil', label: 'View soil health' }],
  disease_detection: [{ type: 'open_scanner', label: 'Open crop scanner' }],
  crop_advice: [{ type: 'open_crops', label: 'View crops' }],
};

function createActions(intent: string) {
  return INTENT_ACTIONS[intent] || [];
}

/* ========================================================
   UNIFIED PIPELINE STAGES
   ======================================================== */
interface PipelinePreparedContext {
  hasHistory: boolean;
  detected: ReturnType<typeof detectLanguage>;
  language: SupportedLanguage;
  intent: ReturnType<typeof classifyIntent>;
  farmContext: any;
  sources: RagSource[];
  vision: any;
  safety: ReturnType<typeof evaluateSafety>;
  selection: ReturnType<typeof selectModel>;
  effectiveSources: RagSource[];
  userPrompt: string;
  effectiveConversation: any[];
}

async function preparePipelineContext(request: AssistantRequest): Promise<PipelinePreparedContext> {
  const hasHistory = Array.isArray(request.conversation) && request.conversation.length > 0;
  const detected = detectLanguage(request.message);
  const isDevanagari = /[\u0900-\u097F]/.test(request.message);

  let language: SupportedLanguage = isDevanagari ? 'hi' : detected.language;
  if (!isDevanagari && detected.confidence < 0.70 && request.language) {
    language = request.language;
  }

  const intent = classifyIntent(request.message, request.conversation);
  if (request.image) {
    intent.requiresVision = true;
    if (intent.intent === 'general_question') {
      intent.intent = 'disease_detection';
    }
  }

  const dbFarmContext = await getFarmContext(request.farmId, request.fieldId, request.ownerId);
  const farmContext = await buildUnifiedFarmContext(request, dbFarmContext, language);

  let sources: RagSource[] = [];
  if (intent.requiresRag) {
    const farm = farmContext.farm as Record<string, unknown> | null;
    const crop = farmContext.crops[0] as Record<string, unknown> | undefined;
    const detectedCrop = detectCropInMessage(request.message);
    const targetCrop = detectedCrop || (typeof crop?.name === 'string' ? crop.name : undefined);

    sources = await retrieveKnowledge({
      query: request.message,
      intent: intent.intent,
      language,
      state: typeof farm?.state === 'string' ? farm.state : undefined,
      crop: targetCrop,
      limit: 5,
    });
  }

  const vision = request.image
    ? await analyzeCropImage(request.image, { query: request.message, cropHint: farmContext?.crops?.[0]?.name })
    : undefined;

  const safety = evaluateSafety(request.message, intent.intent);

  const selection = request.preferredModel
    ? { tier: request.preferredModel, reason: 'Model tier explicitly requested.' }
    : selectModel({
        intent: intent.intent,
        requiresVision: intent.requiresVision,
        requiresFarmData: intent.requiresFarmData,
        requiresRag: intent.requiresRag,
        messageLength: request.message.length,
      });

  const effectiveSources = selection.tier === 'local' ? sources.slice(0, 2) : sources;

  const userPrompt = [
    farmContextToPrompt(farmContext, intent.intent, hasHistory, language, selection.tier === 'local'),
    formatRagContext(effectiveSources, selection.tier === 'local'),
    formatVisionContext(vision),
    `FARMER QUESTION\n===============\n\n${request.message}`.trim(),
  ]
    .filter(Boolean)
    .join('\n\n');

  const effectiveConversation = (request.conversation ?? []).slice(-4);

  return {
    hasHistory,
    detected,
    language,
    intent,
    farmContext,
    sources,
    vision,
    safety,
    selection,
    effectiveSources,
    userPrompt,
    effectiveConversation,
  };
}

function getSafetyBlockResponse(
  ctx: PipelinePreparedContext,
): AssistantResponse {
  const isHindi = ctx.language.startsWith('hi') || /[\u0900-\u097F]/.test(ctx.detected.language);
  const safetyMsg = isHindi
    ? '⚠️ सुरक्षा चेतावनी: खतरनाक रसायनों या असुरक्षित कीटनाशक मिश्रण के जोखिम के कारण यह अनुरोध रोका गया है। कृपया नजदीकी कृषि विज्ञान केंद्र (KVK) या प्रमाणित कृषि विशेषज्ञ से सलाह लें।'
    : '⚠️ Safety Warning: This request was blocked due to dangerous chemical hazard or prohibited pesticide mixing. Please consult your local Krishi Vigyan Kendra (KVK) or certified agricultural officer.';

  return {
    answer: safetyMsg,
    language: ctx.language,
    intent: ctx.intent.intent,
    intentConfidence: ctx.intent.confidence,
    model: { tier: 'local', reason: 'Request blocked by safety engine.' },
    provider: 'safety-engine',
    safety: ctx.safety,
    sources: ctx.sources,
    vision: ctx.vision,
    actions: [],
  };
}

async function finalizePipelineResponse(
  request: AssistantRequest,
  ctx: PipelinePreparedContext,
  generated: { text: string; provider: string; model: string; inputTokens?: number; outputTokens?: number; metadata?: any },
  onToken?: (token: string) => void,
): Promise<AssistantResponse> {
  const rawAnswer = finalizeAnswer(generated.text, ctx.language, ctx.intent.intent, ctx.safety);

  let actionResult: FarmActionResult = { executed: false, actionType: 'none', entityName: undefined, receiptMessage: undefined };
  try {
    actionResult = await executeFarmActionFromMessage(request.message, {
      farmId: request.farmId,
      fieldId: request.fieldId,
      language: ctx.language,
      intent: ctx.intent.intent,
    });
    if (actionResult.executed && actionResult.receiptMessage && onToken) {
      onToken(actionResult.receiptMessage);
    }
  } catch (actErr) {
    console.warn('[Pipeline] Action execution error:', actErr);
  }

  const answer = actionResult.executed && actionResult.receiptMessage
    ? `${rawAnswer}${actionResult.receiptMessage}`
    : rawAnswer;

  if (ctx.safety.allowed && (generated.provider === 'gemini' || ctx.selection.tier === 'cloud' || ctx.selection.tier === 'hybrid')) {
    const crop = ctx.farmContext.crops[0] as Record<string, unknown> | undefined;
    try {
      distillationStore.logGoldenPair({
        prompt: request.message,
        language: ctx.language,
        intent: ctx.intent.intent,
        crop: typeof crop?.name === 'string' ? crop.name : undefined,
        cloudResponse: answer,
        sourcesSummary: ctx.sources.map((s) => s.title).join('; '),
      });
    } catch (e) {
      console.warn('[Pipeline] Distillation pair log error:', e);
    }
  }

  return {
    answer,
    language: ctx.language,
    intent: ctx.intent.intent,
    intentConfidence: ctx.intent.confidence,
    model: ctx.selection,
    provider: generated.provider,
    safety: ctx.safety,
    sources: ctx.sources,
    vision: ctx.vision,
    actions: [
      ...createActions(ctx.intent.intent),
      ...(actionResult.executed
        ? [{ type: 'farm_data_updated', label: 'Farm Database Updated', payload: { action: actionResult.actionType, entity: actionResult.entityName } }]
        : []),
    ],
    metadata: {
      model: generated.model,
      inputTokens: generated.inputTokens,
      outputTokens: generated.outputTokens,
      detectedLanguage: ctx.detected.language,
      languageConfidence: ctx.detected.confidence,
      inputMode: request.inputMode ?? 'text',
      providerMetadata: generated.metadata,
    },
  };
}

/* ========================================================
   PUBLIC EXPORTS
   ======================================================== */
export async function runAssistantPipeline(
  request: AssistantRequest,
): Promise<AssistantResponse> {
  const ctx = await preparePipelineContext(request);
  if (!ctx.safety.allowed) {
    return getSafetyBlockResponse(ctx);
  }

  const generated = await executeModel(ctx.selection.tier, {
    systemPrompt: buildSystemPrompt(ctx.language, ctx.intent.intent, ctx.hasHistory, ctx.selection.tier === 'local'),
    messages: [
      ...ctx.effectiveConversation,
      { role: 'user', content: ctx.userPrompt },
    ],
    temperature: ctx.selection.tier === 'local' ? 0.1 : 0.2,
    maxOutputTokens: 1024,
    image: request.image,
    language: ctx.language,
  });

  return finalizePipelineResponse(request, ctx, generated);
}

export async function runAssistantPipelineStream(
  request: AssistantRequest,
  onToken: (token: string) => void,
  signal?: AbortSignal,
): Promise<AssistantResponse> {
  const ctx = await preparePipelineContext(request);
  if (!ctx.safety.allowed) {
    const blocked = getSafetyBlockResponse(ctx);
    onToken(blocked.answer);
    return blocked;
  }

  const generated = await executeModelStream(
    ctx.selection.tier,
    {
      systemPrompt: buildSystemPrompt(ctx.language, ctx.intent.intent, ctx.hasHistory, ctx.selection.tier === 'local'),
      messages: [
        ...ctx.effectiveConversation,
        { role: 'user', content: ctx.userPrompt },
      ],
      temperature: ctx.selection.tier === 'local' ? 0.1 : 0.2,
      maxOutputTokens: 1024,
      image: request.image,
      language: ctx.language,
    },
    onToken,
    signal,
  );

  return finalizePipelineResponse(request, ctx, generated, onToken);
}
