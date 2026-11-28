export type SupportedLanguageCode = 'en' | 'hi' | 'ta';

export type LanguageSelection = 'auto' | SupportedLanguageCode;

export interface SupportedLanguage {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  scriptFamily: 'latin' | 'devanagari' | 'tamil';
}

/**
 * Languages supported by Saywise in exact display order:
 * English, Hindi, Tamil.
 */
export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', scriptFamily: 'latin' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', scriptFamily: 'devanagari' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', scriptFamily: 'tamil' },
] as const;

export const SUPPORTED_LANGUAGE_CODES: readonly SupportedLanguageCode[] = SUPPORTED_LANGUAGES.map(
  (l) => l.code
);

export const INDIAN_ENGLISH_COMBINATIONS = ['Hindi-English', 'Tamil-English'] as const;

export function getLanguageName(code: string): string {
  if (code === 'auto') return 'Auto-Detect';
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? found.name : code;
}

export function isSupportedLanguageCode(code: string): code is SupportedLanguageCode {
  return SUPPORTED_LANGUAGE_CODES.includes(code as SupportedLanguageCode);
}

/**
 * Normalizes a provider-returned language name or ISO code to a supported code.
 */
export function normalizeLanguageCode(raw?: string | null): SupportedLanguageCode | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  const short = cleaned.split(/[-_]/)[0];
  if (isSupportedLanguageCode(short)) return short;

  const byName: Record<string, SupportedLanguageCode> = {
    english: 'en',
    hindi: 'hi',
    tamil: 'ta',
  };
  return byName[cleaned] ?? null;
}

/**
 * Lightweight Unicode-script detector for English, Hindi, and Tamil.
 */
export function detectLanguageFromText(
  text: string,
  preferred: SupportedLanguageCode = 'en'
): SupportedLanguageCode {
  if (!text.trim()) return preferred;
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta'; // Tamil
  if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Devanagari (Hindi)
  return preferred;
}

export interface ProviderLanguageSupport {
  supportsAll: boolean;
  supportsAutoDetect: boolean;
  supportsMixedCodeSwitching: boolean;
  note: string;
}

export const PROVIDER_LANGUAGE_SUPPORT: Record<string, ProviderLanguageSupport> = {
  local_whisper: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Built-in offline Whisper runs 100% locally for English, Hindi, and Tamil.',
  },
  openai: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'OpenAI Whisper supports English, Hindi, and Tamil with automatic detection.',
  },
  groq: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Groq Whisper Large v3 supports English, Hindi, and Tamil with fast code-switching.',
  },
  gemini: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Google Gemini Multimodal supports English, Hindi, Tamil, and mixed speech.',
  },
  custom_whisper: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Depends on your self-hosted Whisper model.',
  },
  local_demo: {
    supportsAll: false,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Simulated offline demo mode.',
  },
};
