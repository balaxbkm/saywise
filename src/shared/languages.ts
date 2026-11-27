export type SupportedLanguageCode =
  | 'en'
  | 'hi'
  | 'ta'
  | 'ar'
  | 'bn'
  | 'zh'
  | 'te'
  | 'fr'
  | 'ru'
  | 'es';

export type LanguageSelection = 'auto' | SupportedLanguageCode;

export interface SupportedLanguage {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  scriptFamily:
    | 'latin'
    | 'devanagari'
    | 'tamil'
    | 'arabic'
    | 'bengali'
    | 'cjk'
    | 'telugu'
    | 'cyrillic';
}

/**
 * Languages supported by Saywise in exact display order:
 * English, Hindi, Tamil, Arabic, Bengali, Chinese, Telugu, French, Russian, Spanish.
 */
export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', scriptFamily: 'latin' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', scriptFamily: 'devanagari' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', scriptFamily: 'tamil' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', scriptFamily: 'arabic' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', scriptFamily: 'bengali' },
  { code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文', scriptFamily: 'cjk' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', scriptFamily: 'telugu' },
  { code: 'fr', name: 'French', nativeName: 'Français', scriptFamily: 'latin' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', scriptFamily: 'cyrillic' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', scriptFamily: 'latin' },
] as const;

export const SUPPORTED_LANGUAGE_CODES: readonly SupportedLanguageCode[] = SUPPORTED_LANGUAGES.map(
  (l) => l.code
);

export const INDIAN_ENGLISH_COMBINATIONS = [
  'Hindi-English',
  'Tamil-English',
  'Bengali-English',
  'Telugu-English',
] as const;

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
    arabic: 'ar',
    bengali: 'bn',
    bangla: 'bn',
    chinese: 'zh',
    mandarin: 'zh',
    telugu: 'te',
    french: 'fr',
    russian: 'ru',
    spanish: 'es',
  };
  return byName[cleaned] ?? null;
}

/**
 * Lightweight Unicode-script + keyword detector for all 10 supported languages.
 */
export function detectLanguageFromText(
  text: string,
  preferred: SupportedLanguageCode = 'en'
): SupportedLanguageCode {
  if (!text.trim()) return preferred;
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta'; // Tamil
  if (/[\u0980-\u09FF]/.test(text)) return 'bn'; // Bengali (check before Devanagari danda U+0964)
  if (/[\u0900-\u097F]/.test(text)) return 'hi'; // Devanagari (Hindi)
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te'; // Telugu
  if (/[\u0600-\u06FF]/.test(text)) return 'ar'; // Arabic
  if (/[\u4E00-\u9FFF]/.test(text)) return 'zh'; // Chinese
  if (/[\u0400-\u04FF]/.test(text)) return 'ru'; // Russian (Cyrillic)

  if (/[ñ¿¡]/i.test(text) || /\b(hola|gracias|buenos|por favor|cómo|está)\b/i.test(text)) {
    return 'es';
  }
  if (
    /[àâæçéèêëîïôœùûüÿ]/i.test(text) ||
    /\b(bonjour|merci|salut|comment|allez|vous|avec|pour)\b/i.test(text)
  ) {
    return 'fr';
  }

  return preferred === 'en' || /[a-zA-Z]/.test(text) ? 'en' : preferred;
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
    note: 'Built-in offline Whisper runs 100% locally for all 10 supported languages.',
  },
  openai: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'OpenAI Whisper supports all 10 languages and automatic detection.',
  },
  groq: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Groq Whisper Large v3 supports all 10 languages and fast code-switching.',
  },
  gemini: {
    supportsAll: true,
    supportsAutoDetect: true,
    supportsMixedCodeSwitching: true,
    note: 'Google Gemini Multimodal supports all 10 languages and mixed speech.',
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
