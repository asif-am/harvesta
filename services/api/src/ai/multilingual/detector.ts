import type {
  LanguageResult,
  SupportedLanguage,
} from '../types.js';

const hindiKeywords = new Set([
  'kya', 'kaise', 'kab', 'kaha', 'kaun', 'kitna', 'kitni', 'kyu', 'kyon',
  'aap', 'tum', 'mera', 'meri', 'mere', 'hum', 'hamara', 'kar', 'karo', 'kare', 'karein',
  'sakte', 'sakta', 'sakti', 'ho', 'hai', 'hain', 'tha', 'thi', 'the', 'batao', 'bataiye',
  'fasal', 'gehu', 'gehun', 'dhan', 'makka', 'sarso', 'tamatar', 'chawal', 'aalu',
  'pani', 'khad', 'kisan', 'sinchai', 'mitti',
  'keet', 'rog', 'upchar', 'dawa', 'dawai', 'paudhe', 'patte', 'patti',
  'namaste', 'namaskar', 'pranam', 'bhai', 'sahayata', 'madad', 'bataye',
  'hoga', 'hogi', 'chahiye', 'lagana', 'roktham', 'kheti', 'beej', 'kisaan', 'keede',
  'aur', 'kal', 'parso', 'kaisa', 'kaisi', 'rahega', 'rahegi', 'rahenge', 'barish', 'mausam', 'hawa', 'badal', 'dhoop', 'dhup'
]);

const englishKeywords = new Set([
  'what', 'how', 'when', 'where', 'why', 'which', 'who', 'tell', 'me', 'can', 'you',
  'crop', 'wheat', 'rice', 'fertilizer', 'soil', 'water', 'irrigation', 'field', 'acres',
  'farmer', 'disease', 'pest', 'treatment', 'tomato', 'yield', 'hello', 'hi', 'hey',
  'dose', 'schedule', 'symptoms', 'management', 'nitrogen', 'phosphorus', 'potassium',
  'urea', 'dap', 'potash', 'npk', 'zinc', 'sulfur', 'gypsum', 'apply', 'application',
  'rust', 'yellow', 'blight', 'spray', 'fungicide', 'pesticide', 'insecticide', 'organic',
  'seed', 'plant', 'leaf', 'leaves', 'price', 'market', 'mandi', 'weather', 'rain',
  'give', 'advice', 'recommendation', 'good', 'morning', 'stage', 'control', 'cure', 'prevent',
  'use', 'using', 'need', 'should', 'would', 'is', 'are', 'was', 'were', 'for', 'with', 'in', 'on', 'at'
]);

export function detectLanguage(text: string): LanguageResult {
  const originalText = text.trim();

  if (!originalText) {
    return {
      language: 'en',
      confidence: 1,
      originalText,
      normalizedText: '',
    };
  }

  // 1. Devanagari script (Hindi)
  if (/[\u0900-\u097F]/.test(originalText)) {
    return {
      language: 'hi',
      confidence: 0.99,
      originalText,
      normalizedText: originalText,
    };
  }

  // 2. Phonetic Hindi / Hinglish keywords
  const words = originalText.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z]/g, '')).filter(Boolean);
  let hindiMatches = 0;
  let englishMatches = 0;

  for (const w of words) {
    if (hindiKeywords.has(w)) hindiMatches++;
    if (englishKeywords.has(w)) englishMatches++;
  }

  // If text is written in Latin script and has English vocabulary, English MUST win
  if (englishMatches > 0 && englishMatches >= hindiMatches) {
    return {
      language: 'en',
      confidence: 0.98,
      originalText,
      normalizedText: originalText,
    };
  }

  if (hindiMatches > englishMatches) {
    return {
      language: 'hi',
      confidence: 0.95,
      originalText,
      normalizedText: originalText,
    };
  }

  // Default to English for general Latin script text without Devanagari
  return {
    language: 'en',
    confidence: 0.90,
    originalText,
    normalizedText: originalText,
  };
}
