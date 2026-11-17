import { getChunks } from './store.js';
import type {
  KnowledgeChunk,
  RetrievalRequest,
  RetrievalResult,
  KnowledgeSyncRequest,
} from './types.js';

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  // English
  'what', 'can', 'you', 'do', 'how', 'why', 'when', 'where', 'who', 'which',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'because', 'as', 'until',
  'while', 'of', 'at', 'by', 'for', 'with', 'about', 'against', 'between',
  'into', 'through', 'during', 'before', 'after', 'above', 'below', 'to',
  'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again',
  'further', 'then', 'once', 'here', 'there', 'all', 'any', 'both', 'each',
  'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not', 'only',
  'own', 'same', 'so', 'than', 'too', 'very', 's', 't', 'just', 'don',
  'should', 'now', 'i', 'me', 'my', 'myself', 'we', 'our', 'ours', 'ourselves',
  'your', 'yours', 'yourself', 'yourselves', 'he', 'him', 'his', 'himself',
  'she', 'her', 'hers', 'herself', 'it', 'its', 'itself', 'they', 'them',
  'their', 'theirs', 'themselves', 'tell', 'give', 'please', 'help', 'know',
  'want', 'need', 'like', 'hello', 'hi', 'hey', 'today', 'tomorrow', 'yesterday', 'assistant', 'bot', 'ai', 'good', 'morning', 'afternoon', 'evening', 'night', 'thanks', 'thank',
  // Hindi / Hinglish / Regional
  'namaste', 'kya', 'hai', 'kaise', 'batao', 'karo', 'mujhe', 'kuch', 'hoga',
  'mein', 'par', 'ko', 'se', 'bhi', 'aur', 'ya', 'ki', 'ke', 'ka', 'ye', 'woh',
  'toh', 'tha', 'the', 'thi', 'kar', 'karna', 'chahiye', 'hota', 'hoti', 'hote',
  'apne', 'meri', 'mera', 'mere', 'khet', 'crop'
]);

const INDIC_SYNONYMS: Record<string, string[]> = {
  gehu: ['wheat'],
  gehun: ['wheat'],
  'गेंहू': ['wheat'],
  'गेहूं': ['wheat'],
  wheat: ['wheat'],
  sinchai: ['irrigation', 'water'],
  'सिंचाई': ['irrigation', 'water'],
  khad: ['fertilizer', 'urea', 'npk'],
  'खाद': ['fertilizer', 'urea', 'npk'],
  urvarak: ['fertilizer'],
  'उर्वरक': ['fertilizer'],
  keet: ['pest', 'insect'],
  'कीट': ['pest', 'insect'],
  keeda: ['pest', 'insect'],
  keede: ['pest', 'insect'],
  'कीड़े': ['pest', 'insect'],
  rog: ['disease', 'fungus'],
  'रोग': ['disease', 'fungus'],
  bimari: ['disease'],
  'बीमारी': ['disease'],
  mitti: ['soil'],
  'मिट्टी': ['soil'],
  dhan: ['rice', 'paddy'],
  'धान': ['rice', 'paddy'],
  chawal: ['rice'],
  'चावल': ['rice'],
  sarso: ['mustard'],
  sarson: ['mustard'],
  'सरसों': ['mustard'],
  tamatar: ['tomato'],
  'टमाटर': ['tomato'],
  aalu: ['potato'],
  'आलू': ['potato'],
  makka: ['maize', 'corn'],
  'मक्का': ['maize', 'corn'],
  chana: ['chickpea', 'gram'],
  'चना': ['chickpea', 'gram'],
  ganna: ['sugarcane'],
  'गन्ना': ['sugarcane'],
  kapas: ['cotton'],
  'कपास': ['cotton'],
  pyaz: ['onion'],
  'प्याज': ['onion'],
  kheera: ['cucumber'],
  'खीरा': ['cucumber'],
  baingan: ['brinjal', 'eggplant'],
  'बैंगन': ['brinjal', 'eggplant'],
  bhindi: ['okra'],
  'भिंडी': ['okra'],
};

function tokenize(value: string): string[] {
  const rawTokens = normalize(value)
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));

  const expanded = new Set<string>();
  for (const token of rawTokens) {
    expanded.add(token);
    const syns = INDIC_SYNONYMS[token];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return [...expanded];
}

interface NormalizedChunk {
  title: string;
  content: string;
  tags: string;
  crop: string;
  category: string;
  state: string;
  language: string;
  season: string;
}

const chunkCache = new WeakMap<KnowledgeChunk, NormalizedChunk>();

function getNormalizedChunk(chunk: KnowledgeChunk): NormalizedChunk {
  let cached = chunkCache.get(chunk);
  if (!cached) {
    cached = {
      title: normalize(chunk.title),
      content: normalize(chunk.content),
      tags: (chunk.tags ?? []).map(normalize).join(' '),
      crop: normalize(chunk.crop || ''),
      category: normalize(chunk.category || ''),
      state: normalize(chunk.state || chunk.region || ''),
      language: normalize(chunk.language || ''),
      season: normalize(chunk.season || ''),
    };
    chunkCache.set(chunk, cached);
  }
  return cached;
}

export function rank(request: RetrievalRequest, chunks: KnowledgeChunk[]): RetrievalResult[] {
  const queryTokens = tokenize(request.query);
  if (!queryTokens.length) return [];

  const reqCrop = request.crop ? normalize(request.crop) : undefined;
  const reqState = request.state ? normalize(request.state) : undefined;
  const reqLang = request.language ? normalize(request.language) : undefined;
  const reqCategory = request.category ? normalize(request.category) : undefined;
  const reqSeason = request.season ? normalize(request.season) : undefined;

  const results: RetrievalResult[] = [];
  const maxPossibleWeight = queryTokens.length * 4.0;

  for (const chunk of chunks) {
    const norm = getNormalizedChunk(chunk);

    // Lexical scoring
    let matched = 0;
    let weighted = 0;
    for (const token of queryTokens) {
      let tokenMatched = false;
      if (norm.title.includes(token)) {
        weighted += 3.0;
        tokenMatched = true;
      }
      if (norm.crop && (norm.crop === token || norm.crop.includes(token) || token.includes(norm.crop))) {
        weighted += 3.0;
        tokenMatched = true;
      }
      if (norm.tags.includes(token)) {
        weighted += 2.0;
        tokenMatched = true;
      }
      if (norm.category.includes(token)) {
        weighted += 1.5;
        tokenMatched = true;
      }
      if (norm.content.includes(token)) {
        weighted += 1.0;
        tokenMatched = true;
      }
      if (tokenMatched) {
        matched++;
      }
    }

    if (matched === 0) continue;

    const coverage = matched / queryTokens.length;
    const normalizedWeight = Math.min(1.0, weighted / maxPossibleWeight);
    const lexical = coverage * 0.6 + normalizedWeight * 0.4;

    // Metadata scoring
    let metadata = 0;
    if (reqCrop && norm.crop) {
      if (reqCrop === norm.crop || reqCrop.includes(norm.crop) || norm.crop.includes(reqCrop)) {
        metadata += 0.25;
      }
    }
    if (reqState && norm.state) {
      if (reqState.includes(norm.state) || norm.state.includes(reqState)) {
        metadata += 0.15;
      }
    }
    if (reqLang && norm.language && reqLang === norm.language) {
      metadata += 0.10;
    }
    if (reqCategory && norm.category && reqCategory === norm.category) {
      metadata += 0.15;
    }
    if (reqSeason && norm.season && reqSeason === norm.season) {
      metadata += 0.10;
    }

    const combined = Math.min(1.0, lexical * 0.7 + metadata * 0.3);
    if (combined >= 0.25) {
      results.push({
        id: chunk.chunkId,
        title: chunk.title,
        source: chunk.source,
        content: chunk.content,
        score: Number(combined.toFixed(3)),
        url: chunk.url,
        state: chunk.state || chunk.region,
        region: chunk.region,
        crop: chunk.crop,
        category: chunk.category,
        language: chunk.language,
        publishedAt: chunk.publishedAt,
      });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

export function retrieve(request: RetrievalRequest): RetrievalResult[] {
  const queryTokens = tokenize(request.query);
  if (!queryTokens.length) {
    return [];
  }

  const chunks = getChunks();
  const ranked = rank(request, chunks);
  return ranked.slice(0, request.limit ?? 5);
}

export function getKnowledgeSlice(request: KnowledgeSyncRequest): KnowledgeChunk[] {
  const allChunks = getChunks();
  const normalizedCrops = (request.crops ?? []).map(normalize).filter(Boolean);
  const normalizedState = request.state ? normalize(request.state) : undefined;
  const normalizedSoil = request.soil ? normalize(request.soil) : undefined;

  const matchedChunks: KnowledgeChunk[] = [];
  const seenIds = new Set<string>();

  for (const chunk of allChunks) {
    if (seenIds.has(chunk.chunkId)) continue;

    const chunkCrop = chunk.crop ? normalize(chunk.crop) : '';
    const chunkState = chunk.state ? normalize(chunk.state) : '';
    const chunkTags = (chunk.tags ?? []).map(normalize);
    const chunkTitle = normalize(chunk.title);
    const chunkContent = normalize(chunk.content);

    // 1. Direct match with farmer's registered crops
    const isCropMatch =
      normalizedCrops.length > 0 &&
      normalizedCrops.some(
        (crop) =>
          chunkCrop.includes(crop) ||
          crop.includes(chunkCrop) ||
          chunkTags.some((t) => t.includes(crop) || crop.includes(t)) ||
          chunkTitle.includes(crop),
      );

    // 2. Direct match with farmer's state or agro-climatic region
    const isStateMatch = Boolean(
      normalizedState &&
        (chunkState.includes(normalizedState) ||
          normalizedState.includes(chunkState) ||
          chunkTags.some((t) => t.includes(normalizedState))),
    );

    // 3. Match with soil guidance
    const isSoilMatch = Boolean(
      normalizedSoil &&
        (chunkTags.some((t) => t.includes(normalizedSoil)) || chunkContent.includes(normalizedSoil)),
    );

    // 4. Core fundamental agronomy guidance
    const isCoreStandard =
      !chunkCrop ||
      chunkCrop === 'general' ||
      chunkTags.includes('general') ||
      chunkTags.includes('soil') ||
      chunkTags.includes('ipm');

    if (isCropMatch) {
      matchedChunks.unshift(chunk);
      seenIds.add(chunk.chunkId);
    } else if (isStateMatch && isCoreStandard) {
      matchedChunks.push(chunk);
      seenIds.add(chunk.chunkId);
    } else if (isCoreStandard || isSoilMatch) {
      matchedChunks.push(chunk);
      seenIds.add(chunk.chunkId);
    }
  }

  const limit = request.limit ?? 30;
  return matchedChunks.slice(0, limit);
}
