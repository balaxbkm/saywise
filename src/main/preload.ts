import { contextBridge, ipcRenderer } from 'electron';
import type {
  DictionaryEntry,
  DictationMode,
  LocalWhisperModelId,
  ProcessAudioPayload,
  ProcessingMode,
  SaywiseSettings,
  SaywiseState,
  ScratchpadNote,
  SnippetEntry,
} from '../shared/types';

// Inline channel names so sandboxed preload never issues relative require() calls at runtime.
const CHANNELS = {
  STATE_GET: 'saywise:state:get',
  STATE_CHANGED: 'saywise:state:changed',
  DICTATION_START: 'saywise:dictation:start',
  DICTATION_STOP: 'saywise:dictation:stop',
  DICTATION_CANCEL: 'saywise:dictation:cancel',
  DICTATION_AUDIO_LEVEL: 'saywise:dictation:audio-level',
  DICTATION_PROCESS_AUDIO: 'saywise:dictation:process-audio',
  DICTATION_INSERT_TEXT: 'saywise:dictation:insert-text',
  DICTATION_DISMISS_PREVIEW: 'saywise:dictation:dismiss-preview',
  SETTINGS_UPDATE: 'saywise:settings:update',
  DICTIONARY_ADD: 'saywise:dictionary:add',
  DICTIONARY_DELETE: 'saywise:dictionary:delete',
  SNIPPET_ADD: 'saywise:snippet:add',
  SNIPPET_DELETE: 'saywise:snippet:delete',
  HISTORY_DELETE: 'saywise:history:delete',
  HISTORY_CLEAR: 'saywise:history:clear',
  HISTORY_REPROCESS: 'saywise:history:reprocess',
  OLLAMA_LIST_MODELS: 'saywise:ollama:list-models',
  WHISPER_MODELS_STATUS: 'saywise:whisper:models-status',
  WHISPER_DOWNLOAD_MODEL: 'saywise:whisper:download-model',
  WHISPER_DOWNLOAD_CANCEL: 'saywise:whisper:download-cancel',
  WHISPER_DOWNLOAD_PROGRESS: 'saywise:whisper:download-progress',
  UPDATER_CHECK: 'saywise:updater:check',
  NOTE_SAVE: 'saywise:note:save',
  NOTE_DELETE: 'saywise:note:delete',
  NOTE_POLISH: 'saywise:note:polish',
  WINDOW_OPEN_HUB: 'saywise:window:open-hub',
  WINDOW_HIDE_HUB: 'saywise:window:hide-hub',
  OVERLAY_SET_INTERACTIVE: 'saywise:overlay:set-interactive',
  COMMAND_RECORDING_START: 'saywise:command:recording-start',
  COMMAND_RECORDING_STOP: 'saywise:command:recording-stop',
  COMMAND_RECORDING_CANCEL: 'saywise:command:recording-cancel',
  CLIPBOARD_COPY: 'saywise:clipboard:copy',
} as const;

export interface SaywiseApi {
  getState: () => Promise<SaywiseState>;
  onStateChanged: (cb: (state: SaywiseState) => void) => () => void;
  startDictation: (mode?: DictationMode) => Promise<void>;
  stopDictation: () => Promise<void>;
  cancelDictation: () => Promise<void>;
  sendAudioLevel: (level: number, bars: number[]) => void;
  processAudio: (payload: ProcessAudioPayload) => Promise<{ text: string }>;
  insertText: (text: string) => Promise<boolean>;
  dismissPreview: () => Promise<void>;
  updateSettings: (partial: Partial<SaywiseSettings>) => Promise<SaywiseSettings>;
  addDictionaryEntry: (entry: Omit<DictionaryEntry, 'id' | 'createdAt'>) => Promise<DictionaryEntry>;
  deleteDictionaryEntry: (id: string) => Promise<void>;
  addSnippet: (entry: Omit<SnippetEntry, 'id' | 'createdAt'>) => Promise<SnippetEntry>;
  deleteSnippet: (id: string) => Promise<void>;
  deleteHistory: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  reprocessHistory: (id: string, processingMode: ProcessingMode) => Promise<string>;
  listOllamaModels: (baseUrl?: string) => Promise<string[]>;
  getWhisperModelsStatus: () => Promise<
    Array<{
      id: LocalWhisperModelId;
      label: string;
      sizeLabel: string;
      description: string;
      installed: boolean;
    }>
  >;
  downloadWhisperModel: (modelId: LocalWhisperModelId) => Promise<{ ok: boolean; cancelled?: boolean; message: string }>;
  cancelWhisperModelDownload: () => Promise<boolean>;
  onWhisperDownloadProgress: (
    cb: (progress: {
      modelId: LocalWhisperModelId;
      status: 'downloading' | 'completed' | 'cancelled' | 'error';
      receivedBytes: number;
      totalBytes: number;
      percent: number;
      message?: string;
    }) => void
  ) => () => void;
  checkForUpdates: () => Promise<{ status: string; version?: string; message?: string }>;
  saveNote: (note: Partial<ScratchpadNote> & { title: string; content: string }) => Promise<ScratchpadNote>;
  deleteNote: (id: string) => Promise<void>;
  polishNote: (content: string) => Promise<string>;
  openHub: (tab?: string) => Promise<void>;
  hideHub: () => Promise<void>;
  setOverlayInteractive: (interactive: boolean) => void;
  copyToClipboard: (text: string) => Promise<void>;
  onCommandStartRecording: (cb: (mode: DictationMode) => void) => () => void;
  onCommandStopRecording: (cb: () => void) => () => void;
  onCommandCancelRecording: (cb: () => void) => () => void;
  onNavigateTab: (cb: (tab: string) => void) => () => void;
}

const api: SaywiseApi = {
  getState: () => ipcRenderer.invoke(CHANNELS.STATE_GET),
  onStateChanged: (cb) => {
    const listener = (_: Electron.IpcRendererEvent, state: SaywiseState) => cb(state);
    ipcRenderer.on(CHANNELS.STATE_CHANGED, listener);
    return () => ipcRenderer.removeListener(CHANNELS.STATE_CHANGED, listener);
  },
  startDictation: (mode) => ipcRenderer.invoke(CHANNELS.DICTATION_START, mode),
  stopDictation: () => ipcRenderer.invoke(CHANNELS.DICTATION_STOP),
  cancelDictation: () => ipcRenderer.invoke(CHANNELS.DICTATION_CANCEL),
  sendAudioLevel: (level, bars) =>
    ipcRenderer.send(CHANNELS.DICTATION_AUDIO_LEVEL, { level, bars }),
  processAudio: (payload) => ipcRenderer.invoke(CHANNELS.DICTATION_PROCESS_AUDIO, payload),
  insertText: (text) => ipcRenderer.invoke(CHANNELS.DICTATION_INSERT_TEXT, text),
  dismissPreview: () => ipcRenderer.invoke(CHANNELS.DICTATION_DISMISS_PREVIEW),
  updateSettings: (partial) => ipcRenderer.invoke(CHANNELS.SETTINGS_UPDATE, partial),
  addDictionaryEntry: (entry) => ipcRenderer.invoke(CHANNELS.DICTIONARY_ADD, entry),
  deleteDictionaryEntry: (id) => ipcRenderer.invoke(CHANNELS.DICTIONARY_DELETE, id),
  addSnippet: (entry) => ipcRenderer.invoke(CHANNELS.SNIPPET_ADD, entry),
  deleteSnippet: (id) => ipcRenderer.invoke(CHANNELS.SNIPPET_DELETE, id),
  deleteHistory: (id) => ipcRenderer.invoke(CHANNELS.HISTORY_DELETE, id),
  clearHistory: () => ipcRenderer.invoke(CHANNELS.HISTORY_CLEAR),
  reprocessHistory: (id, processingMode) =>
    ipcRenderer.invoke(CHANNELS.HISTORY_REPROCESS, { id, processingMode }),
  listOllamaModels: (baseUrl) => ipcRenderer.invoke(CHANNELS.OLLAMA_LIST_MODELS, baseUrl),
  getWhisperModelsStatus: () => ipcRenderer.invoke(CHANNELS.WHISPER_MODELS_STATUS),
  downloadWhisperModel: (modelId) => ipcRenderer.invoke(CHANNELS.WHISPER_DOWNLOAD_MODEL, modelId),
  cancelWhisperModelDownload: () => ipcRenderer.invoke(CHANNELS.WHISPER_DOWNLOAD_CANCEL),
  onWhisperDownloadProgress: (cb) => {
    const listener = (
      _: Electron.IpcRendererEvent,
      progress: {
        modelId: LocalWhisperModelId;
        status: 'downloading' | 'completed' | 'cancelled' | 'error';
        receivedBytes: number;
        totalBytes: number;
        percent: number;
        message?: string;
      }
    ) => cb(progress);
    ipcRenderer.on(CHANNELS.WHISPER_DOWNLOAD_PROGRESS, listener);
    return () => ipcRenderer.removeListener(CHANNELS.WHISPER_DOWNLOAD_PROGRESS, listener);
  },
  checkForUpdates: () => ipcRenderer.invoke(CHANNELS.UPDATER_CHECK),
  saveNote: (note) => ipcRenderer.invoke(CHANNELS.NOTE_SAVE, note),
  deleteNote: (id) => ipcRenderer.invoke(CHANNELS.NOTE_DELETE, id),
  polishNote: (content) => ipcRenderer.invoke(CHANNELS.NOTE_POLISH, content),
  openHub: (tab) => ipcRenderer.invoke(CHANNELS.WINDOW_OPEN_HUB, tab),
  hideHub: () => ipcRenderer.invoke(CHANNELS.WINDOW_HIDE_HUB),
  setOverlayInteractive: (interactive) =>
    ipcRenderer.send(CHANNELS.OVERLAY_SET_INTERACTIVE, interactive),
  copyToClipboard: (text) => ipcRenderer.invoke(CHANNELS.CLIPBOARD_COPY, text),
  onCommandStartRecording: (cb) => {
    const listener = (_: Electron.IpcRendererEvent, mode: DictationMode) => cb(mode);
    ipcRenderer.on(CHANNELS.COMMAND_RECORDING_START, listener);
    return () => ipcRenderer.removeListener(CHANNELS.COMMAND_RECORDING_START, listener);
  },
  onCommandStopRecording: (cb) => {
    const listener = () => cb();
    ipcRenderer.on(CHANNELS.COMMAND_RECORDING_STOP, listener);
    return () => ipcRenderer.removeListener(CHANNELS.COMMAND_RECORDING_STOP, listener);
  },
  onCommandCancelRecording: (cb) => {
    const listener = () => cb();
    ipcRenderer.on(CHANNELS.COMMAND_RECORDING_CANCEL, listener);
    return () => ipcRenderer.removeListener(CHANNELS.COMMAND_RECORDING_CANCEL, listener);
  },
  onNavigateTab: (cb) => {
    const listener = (_: Electron.IpcRendererEvent, tab: string) => cb(tab);
    ipcRenderer.on('saywise:navigate-tab', listener);
    return () => ipcRenderer.removeListener('saywise:navigate-tab', listener);
  },
};

contextBridge.exposeInMainWorld('saywise', api);
