export type SupportedLanguageCode = 'en';

export type LanguageSelection = SupportedLanguageCode;

export interface SupportedLanguage {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  scriptFamily: 'latin';
}

/**
 * Saywise focuses exclusively on English speech recognition and text formatting.
 */
export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  { code: 'en', name: 'English', nativeName: 'English', scriptFamily: 'latin' },
] as const;

export const SUPPORTED_LANGUAGE_CODES: readonly SupportedLanguageCode[] = SUPPORTED_LANGUAGES.map(
  (l) => l.code
);

export function getLanguageName(code: string): string {
  if (code === 'en' || code === 'auto') return 'English';
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? found.name : 'English';
}

export function isSupportedLanguageCode(code: string): code is SupportedLanguageCode {
  return code === 'en';
}

/**
 * Normalizes a provider-returned language name or ISO code to English ('en') or null.
 */
export function normalizeLanguageCode(raw?: string | null): SupportedLanguageCode | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  const short = cleaned.split(/[-_]/)[0];
  if (short === 'en' || cleaned === 'english') return 'en';
  return null;
}

/**
 * Returns English ('en') as the active language.
 */
export function detectLanguageFromText(
  _text: string,
  _preferred: SupportedLanguageCode = 'en'
): SupportedLanguageCode {
  return 'en';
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
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Built-in offline Whisper runs 100% locally for English.',
  },
  openai: {
    supportsAll: true,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'OpenAI Whisper transcribes English speech.',
  },
  groq: {
    supportsAll: true,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Groq Whisper Large v3 Turbo provides ultra-fast English transcription.',
  },
  gemini: {
    supportsAll: true,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Google Gemini Multimodal transcribes English speech.',
  },
  custom_whisper: {
    supportsAll: true,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Depends on your self-hosted Whisper model.',
  },
  local_demo: {
    supportsAll: false,
    supportsAutoDetect: false,
    supportsMixedCodeSwitching: false,
    note: 'Simulated offline demo mode.',
  },
};
