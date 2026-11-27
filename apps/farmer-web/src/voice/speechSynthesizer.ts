/**
 * Neural speech synthesizer with Web Speech API fallback.
 * Online = Microsoft Edge Neural TTS -> Piper fallback.
 * Offline = local Piper Neural TTS.
 */

import { playAcousticInhale } from './breathSynthesizer';

const TTS_FETCH_TIMEOUT_MS = 8000;

export interface NaturalSpeechOptions {
  text: string;
  language: string;
  isOnline: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (error: Error) => void;
}

const ORDINAL_MAPS = {
  hi: {
    punct: '।',
    fallbackPrefix: 'बिंदु',
    ordinals: {
      '1': 'पहला', '2': 'दूसरा', '3': 'तीसरा', '4': 'चौथा', '5': 'पांचवां',
      '6': 'छठा', '7': 'सातवां', '8': 'आठवां', '9': 'नौवां', '10': 'दसवां',
    } as Record<string, string>,
  },
  en: {
    punct: '.',
    fallbackPrefix: 'Point',
    ordinals: {
      '1': 'First', '2': 'Second', '3': 'Third', '4': 'Fourth', '5': 'Fifth',
      '6': 'Sixth', '7': 'Seventh', '8': 'Eighth', '9': 'Ninth', '10': 'Tenth',
    } as Record<string, string>,
  },
};

const HINDI_KEYWORDS = new Set([
  'kya', 'kaise', 'kab', 'kaha', 'kaun', 'kitna', 'kitni', 'kyu', 'kyon',
  'aap', 'tum', 'mera', 'meri', 'mere', 'hum', 'hamara', 'kar', 'karo', 'kare', 'karein',
  'sakte', 'sakta', 'sakti', 'ho', 'hai', 'hain', 'tha', 'thi', 'the', 'batao', 'bataiye',
  'fasal', 'gehu', 'gehun', 'dhan', 'makka', 'sarso', 'tamatar', 'chawal', 'aalu',
  'pani', 'khad', 'kisan', 'sinchai', 'mitti',
  'keet', 'rog', 'upchar', 'dawa', 'dawai', 'paudhe', 'patte', 'patti',
  'namaste', 'namaskar', 'pranam', 'bhai', 'sahayata', 'madad', 'bataye',
  'hoga', 'hogi', 'chahiye', 'lagana', 'roktham', 'kheti', 'beej', 'kisaan', 'keede',
  'aur', 'kal', 'parso', 'kaisa', 'kaisi', 'rahega', 'rahegi', 'rahenge', 'barish', 'mausam', 'hawa', 'badal', 'dhoop', 'dhup',
]);

const ENGLISH_KEYWORDS = new Set([
  'what', 'how', 'when', 'where', 'why', 'which', 'who', 'tell', 'me', 'can', 'you',
  'crop', 'wheat', 'rice', 'fertilizer', 'soil', 'water', 'irrigation', 'field', 'acres',
  'farmer', 'disease', 'pest', 'treatment', 'tomato', 'yield', 'hello', 'hi', 'hey',
  'dose', 'schedule', 'symptoms', 'management', 'nitrogen', 'phosphorus', 'potassium',
  'urea', 'dap', 'potash', 'npk', 'apply', 'application', 'use', 'using',
  'rust', 'yellow', 'blight', 'spray', 'price', 'rates', 'weather', 'rain', 'is', 'are', 'for',
]);

export function cleanTextForSpeech(raw: string, langHint = 'hi'): string {
  const isHindi = langHint.startsWith('hi') || /[\u0900-\u097F]/.test(raw);
  const { punct, fallbackPrefix, ordinals } = ORDINAL_MAPS[isHindi ? 'hi' : 'en'];
  const pauseChar = `${punct} `;

  let text = raw
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1')
    .replace(/[*#_~`>]/g, '')
    .replace(/\|/g, ' ')
    .replace(/[\u{1F300}-\u{1F9FF}]/gu, '');

  text = text
    .replace(/^\s*(\d+)[\.\)]\s+/gm, (_m, num) => `${pauseChar}${ordinals[num] || `${fallbackPrefix} ${num}`}: `)
    .replace(/^\s*[-•*]\s+/gm, pauseChar);

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/[.!?:।]$/.test(l) ? l : `${l}${punct}`));

  return lines.join(' ').replace(/\s+/g, ' ').replace(/[।\.]{2,}/g, pauseChar).trim();
}

export function warmupVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve([]);
  return Promise.resolve(window.speechSynthesis.getVoices());
}

let activePlaybackCancelled = false;
let activeAudioElement: HTMLAudioElement | null = null;

export function stopNaturalSpeech(): void {
  activePlaybackCancelled = true;
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {}
    activeAudioElement = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

function getTtsUrl(): string {
  const host = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';
  const protocol = typeof window !== 'undefined' && window.location?.protocol ? window.location.protocol : 'http:';
  return `${protocol}//${host}:4109/tts`;
}

function playAudioElement(src: string, onStart?: () => void): Promise<boolean> {
  const audio = new Audio(src);
  activeAudioElement = audio;

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => settle(false), 45000);
    const settle = (success: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (activeAudioElement === audio) activeAudioElement = null;
      resolve(success);
    };

    audio.onplay = () => { if (!activePlaybackCancelled) onStart?.(); };
    audio.onended = () => settle(!activePlaybackCancelled);
    audio.onerror = () => settle(false);
    audio.play().catch(() => settle(false));
  });
}

function speakWithWebSpeechFallback(text: string, language: string, onStart?: () => void): Promise<boolean> {
  if (
    activePlaybackCancelled ||
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    return Promise.resolve(false);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;
    let safetyTimer: ReturnType<typeof setTimeout>;
    const settle = (success: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(safetyTimer);
      resolve(success);
    };

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const isHindi = language.startsWith('hi');
      const targetLang = isHindi ? 'hi-IN' : 'en-IN';
      utterance.lang = targetLang;
      utterance.rate = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(isHindi ? 'hi' : 'en'));
      if (matchedVoice) utterance.voice = matchedVoice;

      safetyTimer = setTimeout(() => settle(false), 45000);
      utterance.onstart = () => { if (!activePlaybackCancelled) onStart?.(); };
      utterance.onend = () => settle(!activePlaybackCancelled);
      utterance.onerror = () => settle(false);
      window.speechSynthesis.speak(utterance);
    } catch {
      settle(false);
    }
  });
}

export async function speakNatural(options: NaturalSpeechOptions): Promise<void> {
  const { text, language: rawLang, isOnline, onStart, onEnd, onError } = options;

  stopNaturalSpeech();
  activePlaybackCancelled = false;

  const language = detectLanguageFromQuery(text) || rawLang || 'en';
  const cleaned = cleanTextForSpeech(text, language);
  if (!cleaned) {
    onEnd?.();
    return;
  }

  await playAcousticInhale();
  if (activePlaybackCancelled) {
    onEnd?.();
    return;
  }

  const mode: 'online' | 'offline' = isOnline ? 'online' : 'offline';
  const engine = mode === 'online' ? 'Edge Neural TTS' : 'Piper Neural TTS';
  let played = false;

  try {
    const response = await fetch(getTtsUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleaned.length > 850 ? cleaned.slice(0, 850) : cleaned,
        language,
        mode,
      }),
      signal: AbortSignal.timeout(TTS_FETCH_TIMEOUT_MS),
    });

    if (!response.ok) throw new Error(`${engine} gateway returned HTTP ${response.status}`);
    if (activePlaybackCancelled) {
      onEnd?.();
      return;
    }

    const data = await response.json();
    if (!data?.audioBase64) throw new Error(`${engine} returned no audio`);

    played = await playAudioElement(`data:${data.mimeType || 'audio/mpeg'};base64,${data.audioBase64}`, onStart);
  } catch (error) {
    console.warn(`[NaturalSpeech] ${engine} failed, attempting Web Speech API fallback:`, error);
  }

  if (!played && !activePlaybackCancelled) {
    played = await speakWithWebSpeechFallback(cleaned, language, onStart);
  }
  if (!played && !activePlaybackCancelled) {
    onError?.(new Error(`${engine} unavailable and browser speech synthesis fallback failed.`));
  }

  onEnd?.();
}

export function detectLanguageFromQuery(query: string): 'hi' | 'en' | null {
  if (!query?.trim()) return null;
  if (/[\u0900-\u097F]/.test(query)) return 'hi';

  const words = query.toLowerCase().split(/\s+/).map((w) => w.replace(/[^a-z]/g, ''));
  let hindiMatches = 0;
  let enMatches = 0;
  for (const w of words) {
    if (HINDI_KEYWORDS.has(w)) hindiMatches++;
    if (ENGLISH_KEYWORDS.has(w)) enMatches++;
  }

  if (enMatches > 0 && enMatches >= hindiMatches) return 'en';
  if (hindiMatches > enMatches) return 'hi';
  return 'en';
}
