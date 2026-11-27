import type { Intent, SafetyResult, SupportedLanguage } from '../types.js';

const EXPERT_MESSAGES: Partial<Record<SupportedLanguage, string>> = {
  en: 'If the problem is severe or uncertain, contact a local agriculture expert.',
  hi: 'यदि समस्या गंभीर है या निश्चित नहीं है, तो स्थानीय कृषि विशेषज्ञ से संपर्क करें।',
};

export function finalizeAnswer(
  answer: string,
  language: SupportedLanguage,
  intent: Intent,
  safety: SafetyResult,
): string {
  let result = answer.trim();

  // Strip accidental prompt echoes from small edge models
  if (/^(\[?(FARM & FIELD DOSSIER|किसान व खेत का विवरण)\]?|किसान व खेत का)/i.test(result)) {
    const match = result.search(/(?:Agronomist Advice:|मेरी सलाह:|Based on|According to|नमस्ते|Hello|Hi\b|Dear\b|1\.)/i);
    if (match > 0) result = result.slice(match).trim();
  }

  if (safety.warnings.length) {
    result += '\n\n⚠️ ' + safety.warnings.join('\n⚠️ ');
  }

  if (safety.riskLevel === 'high' || intent === 'disease_detection') {
    result += '\n\n' + (EXPERT_MESSAGES[language] ?? EXPERT_MESSAGES.en);
  }

  return result;
}
