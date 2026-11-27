export const languages = [
  { code: 'en', name: 'English' },
  { code: 'hi', name: 'Hindi' }
] as const;

export type SupportedLanguageCode = typeof languages[number]['code'];
