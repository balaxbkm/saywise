import { LanguageSelection, SupportedLanguageCode } from './languages';

export type DictationStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'transforming'
  | 'inserting'
  | 'done'
  | 'error';

export type DictationMode = 'dictation' | 'command' | 'scratchpad';

export type AppCategory = 'email' | 'chat' | 'code' | 'browser' | 'other';

export type StyleTone = 'very_casual' | 'casual' | 'formal' | 'excited' | 'literal';

export type ProcessingMode =
  | 'natural'
  | 'clean'
  | 'professional'
  | 'email'
  | 'message'
  | 'developer'
  | 'custom';

export type InsertionMethod = 'clipboard_paste' | 'keyboard_typing' | 'clipboard_only';

export type AsrProviderType =
  | 'local_whisper'
  | 'openai'
  | 'groq'
  | 'gemini'
  | 'custom_whisper'
  | 'local_demo';

export type LocalWhisperModelId = 'tiny' | 'base' | 'small' | 'medium' | 'large-v3-turbo';

export type LlmProviderType = 'openai' | 'groq' | 'gemini' | 'ollama' | 'local_rules';

export interface ActiveAppContext {
  processName: string;
  windowTitle: string;
  category: AppCategory;
  selectedText?: string;
}

export interface DictionaryEntry {
  id: string;
  word: string;
  replacement?: string;
  phoneticHint?: string;
  starred?: boolean;
  createdAt: string;
}

export interface SnippetEntry {
  id: string;
  trigger: string;
  expansion: string;
  description?: string;
  createdAt: string;
}

export interface TranscriptRecord {
  id: string;
  createdAt: string;
  durationMs: number;
  rawText: string;
  formattedText: string;
  mode: DictationMode;
  processingMode: ProcessingMode;
  language: SupportedLanguageCode;
  appName: string;
  appCategory: AppCategory;
  wordCount: number;
  wpm: number;
  provider: string;
  insertedIntoApp: boolean;
  error?: string;
}

export interface ScratchpadNote {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShortcutConfig {
  pushToTalk: string;
  handsFreeToggle: string;
  commandMode: string;
  scratchpad: string;
}

export interface StyleSettings {
  email: StyleTone;
  chat: StyleTone;
  code: StyleTone;
  browser: StyleTone;
  other: StyleTone;
  removeFillerWords: boolean;
  smartFormatting: boolean;
  autoCapitalize: boolean;
}

export type MicrophonePermissionStatus = 'prompt' | 'granted' | 'denied';

export interface AudioSettings {
  selectedDeviceId: string;
  selectedDeviceLabel: string;
  muteSystemAudio: boolean;
  soundEffects: boolean;
  silenceThreshold: number;
  microphonePermission: MicrophonePermissionStatus;
}

export interface AiBackendSettings {
  asrProvider: AsrProviderType;
  localWhisperModel: LocalWhisperModelId;
  asrApiKey: string;
  asrBaseUrl: string;
  asrModel: string;
  llmProvider: LlmProviderType;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  language: LanguageSelection;
  preferredLanguage: SupportedLanguageCode;
  mixedLanguageMode: boolean;
  translateToEnglish: boolean;
  processingMode: ProcessingMode;
  aiProcessingEnabled: boolean;
  customPrompt: string;
}

export interface GeneralSettings {
  launchAtLogin: boolean;
  minimizeToTray: boolean;
  showFloatingPillWhenIdle: boolean;
  floatingWidgetAlwaysOnTop: boolean;
  autoInsert: boolean;
  preserveClipboard: boolean;
  insertionMethod: InsertionMethod;
  saveHistory: boolean;
  autoSwitchProcessingMode: boolean;
  recordingMode: 'push_to_talk' | 'toggle';
  autoAddCorrections: boolean;
  theme: 'light' | 'dark' | 'system';
  userName: string;
}

export interface SaywiseSettings {
  general: GeneralSettings;
  shortcuts: ShortcutConfig;
  audio: AudioSettings;
  ai: AiBackendSettings;
  styles: StyleSettings;
}

export interface SaywiseStats {
  totalWords: number;
  totalDictations: number;
  averageWpm: number;
  timeSavedMinutes: number;
}

export interface SaywiseState {
  status: DictationStatus;
  mode: DictationMode;
  audioLevel: number;
  waveformBars: number[];
  recordingStartedAt: number | null;
  activeApp: ActiveAppContext;
  lastError: string | null;
  lastTranscript: string | null;
  pendingPreviewText: string | null;
  helperConnected: boolean;
  credentialsStoredInVault: boolean;
  settings: SaywiseSettings;
  stats: SaywiseStats;
  history: TranscriptRecord[];
  dictionary: DictionaryEntry[];
  snippets: SnippetEntry[];
  notes: ScratchpadNote[];
}

export interface ProcessAudioPayload {
  audioBase64: string;
  wavBase64?: string;
  mimeType: string;
  durationMs: number;
  mode: DictationMode;
  targetScratchpadNoteId?: string;
}

export interface ProviderPreset {
  model: string;
  baseUrl: string;
  needsApiKey: boolean;
  showModel: boolean;
  showBaseUrl: boolean;
}

export const ASR_PROVIDER_DEFAULTS: Record<AsrProviderType, ProviderPreset> = {
  local_whisper: {
    model: '',
    baseUrl: '',
    needsApiKey: false,
    showModel: false,
    showBaseUrl: false,
  },
  openai: {
    model: 'whisper-1',
    baseUrl: 'https://api.openai.com/v1',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: true,
  },
  groq: {
    model: 'whisper-large-v3-turbo',
    baseUrl: 'https://api.groq.com/openai/v1',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: true,
  },
  gemini: {
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: false,
  },
  custom_whisper: {
    model: 'whisper-1',
    baseUrl: 'http://127.0.0.1:8000/v1',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: true,
  },
  local_demo: {
    model: '',
    baseUrl: '',
    needsApiKey: false,
    showModel: false,
    showBaseUrl: false,
  },
};

export const LLM_PROVIDER_DEFAULTS: Record<LlmProviderType, ProviderPreset> = {
  local_rules: {
    model: '',
    baseUrl: '',
    needsApiKey: false,
    showModel: false,
    showBaseUrl: false,
  },
  ollama: {
    model: 'llama3.2',
    baseUrl: 'http://127.0.0.1:11434/v1',
    needsApiKey: false,
    showModel: true,
    showBaseUrl: true,
  },
  openai: {
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: true,
  },
  groq: {
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: true,
  },
  gemini: {
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    needsApiKey: true,
    showModel: true,
    showBaseUrl: false,
  },
};
