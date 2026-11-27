export type VoiceAssistantState =
  | "idle"
  | "listening"
  | "processing"
  | "speaking"
  | "interrupted"
  | "error";

export type VoiceAssistantMode = "local" | "hybrid" | "cloud";

export interface VoiceAssistantApi {
  transcribe: (
    audioBase64: string,
    mimeType: string,
    language: string
  ) => Promise<{
    text: string;
    language?: string;
    confidence?: number;
    provider?: string;
  }>;

  chat: (
    text: string,
    language: string,
    mode: any
  ) => Promise<{ answer: string }>;

  chatStream?: (
    text: string,
    language: string,
    mode: any,
    onToken: (token: string) => void,
    signal?: AbortSignal,
  ) => Promise<{ answer: string }>;

  speak: (text: string, language: string, isOnline?: boolean) => Promise<void>;
}

export interface VoiceAssistantOptions {
  language: string;
  mode?: VoiceAssistantMode;
  isOnline?: boolean;
  bargeInEnabled?: boolean;
  bargeInThresholdRms?: number;
  silenceMs?: number;
  minSpeechMs?: number;
  maxTurnMs?: number;
  silenceThresholdRms?: number;
}

export interface VoiceAssistantCallbacks {
  onStateChange?: (state: VoiceAssistantState) => void;
  onUserTranscript?: (text: string) => void;
  onLiveTranscript?: (text: string) => void;
  onAssistantResponse?: (text: string) => void;
  onAudioLevel?: (level: number) => void;
  onBargeIn?: () => void;
  onLanguageDetected?: (lang: string) => void;
  onError?: (error: Error) => void;
}
