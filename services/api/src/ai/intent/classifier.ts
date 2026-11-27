import type { Intent, IntentResult } from '../types.js';

interface IntentRule {
  intent: Intent;
  keywords: string[];
  requiresVision?: boolean;
  requiresFarmData?: boolean;
  requiresRag?: boolean;
}

const rules: IntentRule[] = [
  {
    intent: 'general_question',
    keywords: [
      'what can you do', 'who are you', 'how can you help', 'what do you do',
      'features', 'capabilities', 'hello', 'hi', 'hey', 'namaste', 'namaskar',
      'नमस्ते', 'नमस्कार', 'आप क्या कर सकते हैं', 'तुम क्या कर सकते हो', 'आप कौन हैं', 'मदद करें',
    ],
    requiresVision: false, requiresFarmData: false, requiresRag: false,
  },
  {
    intent: 'disease_detection',
    keywords: [
      'disease', 'diseased', 'infection', 'leaf', 'leaves', 'spot', 'spots',
      'fungus', 'fungal', 'yellow', 'yellowing', 'stripe', 'stripes', 'rust',
      'blight', 'rot', 'borer', 'aphid', 'whitefly', 'bollworm', 'caterpillar',
      'pest', 'pests', 'insect', 'insects', 'curl', 'curling', 'mildew', 'wilt',
      'कीट', 'रोग', 'पीला', 'पीली', 'धब्बा', 'धब्बे', 'कीड़ा', 'कीड़े', 'झुलसा',
      'रतुआ', 'सड़न', 'फफूंद', 'माहू', 'सुंडी',
    ],
    requiresVision: false, requiresFarmData: true, requiresRag: true,
  },
  {
    intent: 'soil_analysis',
    keywords: ['soil', 'soil test', 'ph', 'nitrogen', 'phosphorus', 'potassium', 'npk', 'मिट्टी', 'मृदा'],
    requiresFarmData: true, requiresRag: true,
  },
  {
    intent: 'fertilizer_advice',
    keywords: ['fertilizer', 'fertiliser', 'urea', 'dap', 'mop', 'nutrient', 'खाद', 'उर्वरक'],
    requiresFarmData: true, requiresRag: true,
  },
  {
    intent: 'irrigation',
    keywords: ['water', 'watering', 'irrigation', 'irrigate', 'सिंचाई', 'पानी'],
    requiresFarmData: true, requiresRag: true,
  },
  {
    intent: 'weather',
    keywords: [
      'weather', 'rain', 'rainfall', 'temperature', 'forecast', 'barish', 'barsaat',
      'mausam', 'hawa', 'badal', 'dhoop', 'dhup', 'spray', 'spraying', 'chhidkaw',
      'humidity', 'wind', 'वारिश', 'बारिश', 'बरसात', 'मौसम', 'हवा', 'बादल',
      'धूप', 'छिड़काव', 'स्प्रे', 'तापमान', 'नमी',
    ],
    requiresFarmData: true,
  },
  {
    intent: 'market_price',
    keywords: ['market', 'price', 'mandi', 'sell', 'selling', 'rate', 'bhav', 'daam', 'भाव', 'दाम', 'बाजार', 'मंडी', 'कीमत'],
    requiresRag: true,
  },
  {
    intent: 'crop_advice',
    keywords: [
      'crop', 'crops', 'sowing', 'planting', 'seed', 'seeds', 'harvest', 'harvesting',
      'variety', 'varieties', 'yield', 'wheat', 'rice', 'paddy', 'mustard', 'cotton',
      'sugarcane', 'potato', 'maize', 'tomato',
      'फसल', 'बीज', 'बुवाई', 'कटाई', 'किस्म', 'गेहूं', 'धान', 'सरसों', 'गन्ना', 'आलू', 'कपास',
    ],
    requiresFarmData: true, requiresRag: true,
  },
  {
    intent: 'farm_management',
    keywords: ['farm', 'field', 'acre', 'manage', 'management', 'खेत', 'किसान'],
    requiresFarmData: true,
  },
];

const FOLLOW_UP_PATTERNS = [
  /^(aur|and|what about|how about|then|next)\b/i,
  /\b(kal|parso|tomorrow|yesterday|aaj|today)\b/i,
  /\b(kaisa|kaisi|kaise|rahega|rahegi|hoga|hogi|padega|kare|karein)\b/i,
  /^(और|तथा|फिर|कल|आज|परसों|कैसा|कैसी|रहेगा|रहेगी|होगा|होगी|क्या होगा)/,
  /\?$/,
];

const INHERITANCE_INTENTS: Array<{ intent: Intent; requiresRag: boolean }> = [
  { intent: 'weather', requiresRag: false },
  { intent: 'irrigation', requiresRag: true },
  { intent: 'fertilizer_advice', requiresRag: true },
  { intent: 'disease_detection', requiresRag: true },
  { intent: 'crop_advice', requiresRag: true },
];

export function classifyIntent(
  text: string,
  conversation?: Array<{ role: string; content: string }>,
): IntentResult {
  const normalized = text.toLowerCase().trim();
  let bestRule: IntentRule | undefined;
  let bestScore = 0;

  for (const rule of rules) {
    const score = rule.keywords.filter((kw) => normalized.includes(kw.toLowerCase())).length;
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  // Inherit ongoing subject from prior turns for short/follow-up queries
  if ((!bestRule || bestRule.intent === 'general_question') && conversation?.length) {
    const words = normalized.split(/\s+/).filter(Boolean);
    const isShortOrFollowUp = words.length <= 8 || FOLLOW_UP_PATTERNS.some((p) => p.test(normalized));

    if (isShortOrFollowUp) {
      for (let i = conversation.length - 1; i >= 0; i--) {
        const prevText = conversation[i]?.content?.toLowerCase();
        if (!prevText) continue;

        for (const candidate of INHERITANCE_INTENTS) {
          const hit = rules.find((r) => r.intent === candidate.intent)?.keywords.some((k) => prevText.includes(k.toLowerCase()));
          if (hit) {
            return {
              intent: candidate.intent,
              confidence: 0.85,
              requiresVision: false,
              requiresFarmData: true,
              requiresRag: candidate.requiresRag,
            };
          }
        }
      }
    }
  }

  if (!bestRule) {
    return { intent: 'general_question', confidence: 0.5, requiresVision: false, requiresFarmData: false, requiresRag: false };
  }

  return {
    intent: bestRule.intent,
    confidence: Math.min(0.95, 0.55 + bestScore * 0.15),
    requiresVision: Boolean(bestRule.requiresVision),
    requiresFarmData: Boolean(bestRule.requiresFarmData),
    requiresRag: Boolean(bestRule.requiresRag),
  };
}
