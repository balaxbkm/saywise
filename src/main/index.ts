import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  session,
  Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { IPC_CHANNELS } from '../shared/ipc';
import {
  ActiveAppContext,
  DictationMode,
  DictationStatus,
  LocalWhisperModelId,
  ProcessAudioPayload,
  ProcessingMode,
  SaywiseSettings,
  SaywiseState,
} from '../shared/types';
import { categorizeActiveApp, resolveEffectiveProcessingMode } from './appCategorizer';
import { WindowsCredentialManager } from './credentials';
import {
  cancelLocalWhisperModelDownload,
  downloadLocalWhisperModel,
  getLocalWhisperModelStatus,
} from './localWhisper';
import { SaywiseStore } from './store';
import { listOllamaModels, transcribeAudio, transformText } from './textPipeline';
import { checkForUpdatesInteractive, initAutoUpdater } from './updater';
import { WindowsNativeHelper } from './winHelper';

const distHubPath = path.join(__dirname, '../../dist/hub.html');
const isDev = process.env.SAYWISE_DEV === '1' || (!app.isPackaged && !fs.existsSync(distHubPath));
const DEV_SERVER_URL = 'http://localhost:5173';

let hubWindow: BrowserWindow | null = null;
let overlayWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let store: SaywiseStore;
let helper: WindowsNativeHelper;
let credentials: WindowsCredentialManager;
let credentialsStoredInVault = false;
let isQuitting = false;
let resetTimer: NodeJS.Timeout | null = null;
let permissionPromptPromise: Promise<boolean> | null = null;
let activeTranscriptionAbort: AbortController | null = null;
let transcriptionCancelledByUser = false;

async function ensureMicrophonePermission(): Promise<{ granted: boolean; prompted: boolean }> {
  const current = store.getSnapshot().settings.audio.microphonePermission;
  if (current === 'granted') return { granted: true, prompted: false };
  if (current === 'denied') return { granted: false, prompted: false };

  if (permissionPromptPromise) {
    const granted = await permissionPromptPromise;
    return { granted, prompted: true };
  }

  permissionPromptPromise = (async () => {
    const opts: Electron.MessageBoxOptions = {
      type: 'question',
      title: 'Microphone Permission',
      message: 'Saywise needs access to your microphone',
      detail:
        'Allow Saywise to use your microphone to record and transcribe speech? You can change this anytime in Settings → Audio.',
      buttons: ['Allow Microphone', 'Deny'],
      defaultId: 0,
      cancelId: 1,
    };
    const res =
      hubWindow && !hubWindow.isDestroyed() && hubWindow.isVisible()
        ? await dialog.showMessageBox(hubWindow, opts)
        : await dialog.showMessageBox(opts);
    const granted = res.response === 0;
    const snap = store.getSnapshot();
    await store.updateSettings({
      audio: {
        ...snap.settings.audio,
        microphonePermission: granted ? 'granted' : 'denied',
      },
    });
    broadcastState();
    return granted;
  })();

  try {
    const granted = await permissionPromptPromise;
    return { granted, prompted: true };
  } finally {
    permissionPromptPromise = null;
  }
}

const runtimeState: {
  status: DictationStatus;
  mode: DictationMode;
  audioLevel: number;
  waveformBars: number[];
  recordingStartedAt: number | null;
  activeApp: ActiveAppContext;
  lastError: string | null;
  lastTranscript: string | null;
  pendingPreviewText: string | null;
} = {
  status: 'idle',
  mode: 'dictation',
  audioLevel: 0,
  waveformBars: new Array(16).fill(0.08),
  recordingStartedAt: null,
  activeApp: { processName: 'Saywise', windowTitle: 'Saywise Hub', category: 'other' },
  lastError: null,
  lastTranscript: null,
  pendingPreviewText: null,
};

function getState(): SaywiseState {
  const snap = store.getSnapshot();
  return {
    ...runtimeState,
    helperConnected: helper?.isReady() ?? false,
    credentialsStoredInVault,
    settings: snap.settings,
    stats: snap.stats,
    history: snap.history,
    dictionary: snap.dictionary,
    snippets: snap.snippets,
    notes: snap.notes,
  };
}

function broadcastState(): void {
  const state = getState();
  for (const win of [hubWindow, overlayWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.STATE_CHANGED, state);
    }
  }
}

function getAppIconPath(ext: 'ico' | 'png' = 'ico'): string {
  const resPath = typeof process.resourcesPath === 'string'
    ? path.join(process.resourcesPath, `icon.${ext}`)
    : '';
  if (resPath && fs.existsSync(resPath)) return resPath;
  return path.join(__dirname, `../../build/icon.${ext}`);
}

function createHubWindow(initialTab?: string): void {
  if (hubWindow && !hubWindow.isDestroyed()) {
    if (hubWindow.isMinimized()) hubWindow.restore();
    hubWindow.show();
    hubWindow.focus();
    if (initialTab) {
      hubWindow.webContents.send('saywise:navigate-tab', initialTab);
    }
    return;
  }

  hubWindow = new BrowserWindow({
    width: 860,
    height: 580,
    minWidth: 720,
    minHeight: 480,
    title: 'Saywise',
    icon: getAppIconPath('ico'),
    backgroundColor: '#09090b',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    hubWindow.loadURL(`${DEV_SERVER_URL}/hub.html`);
  } else {
    hubWindow.loadFile(path.join(__dirname, '../../dist/hub.html'));
  }

  hubWindow.once('ready-to-show', () => {
    hubWindow?.show();
    hubWindow?.focus();
    if (initialTab) {
      hubWindow?.webContents.send('saywise:navigate-tab', initialTab);
    }
  });

  hubWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => {
      if (hubWindow && !hubWindow.isDestroyed() && !hubWindow.isVisible()) {
        hubWindow.show();
      }
    }, 400);
  });

  hubWindow.on('close', (e) => {
    const minimizeToTray = store?.getSnapshot().settings.general.minimizeToTray ?? true;
    if (!isQuitting && minimizeToTray) {
      e.preventDefault();
      hubWindow?.hide();
    }
  });
}

function setOverlayExpanded(expanded: boolean): void {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const primary = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primary.workAreaSize;
  const { x: areaX, y: areaY } = primary.workArea;
  const w = expanded ? 420 : 240;
  const h = expanded ? 175 : 34;
  const x = Math.round(areaX + (screenW - w) / 2);
  const y = Math.round(areaY + screenH - h - 4);
  overlayWindow.setBounds({ x, y, width: w, height: h });
  overlayWindow.setFocusable(expanded);
  if (expanded) {
    overlayWindow.setIgnoreMouseEvents(false);
  } else {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  }
}

function createOverlayWindow(): void {
  if (overlayWindow && !overlayWindow.isDestroyed()) return;

  const primary = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primary.workAreaSize;
  const { x: areaX, y: areaY } = primary.workArea;
  const pillW = 240;
  const pillH = 34;

  const alwaysOnTop = store?.getSnapshot().settings.general.floatingWidgetAlwaysOnTop ?? true;

  overlayWindow = new BrowserWindow({
    width: pillW,
    height: pillH,
    x: Math.round(areaX + (screenW - pillW) / 2),
    y: Math.round(areaY + screenH - pillH - 4),
    frame: false,
    transparent: true,
    alwaysOnTop,
    skipTaskbar: true,
    resizable: false,
    focusable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (alwaysOnTop) {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });

  overlayWindow.once('ready-to-show', () => {
    overlayWindow?.showInactive();
    if (alwaysOnTop) {
      overlayWindow?.setAlwaysOnTop(true, 'screen-saver');
    }
  });

  if (isDev) {
    overlayWindow.loadURL(`${DEV_SERVER_URL}/overlay.html`);
  } else {
    overlayWindow.loadFile(path.join(__dirname, '../../dist/overlay.html'));
  }

  overlayWindow.webContents.once('did-finish-load', () => {
    overlayWindow?.showInactive();
    if (alwaysOnTop) {
      overlayWindow?.setAlwaysOnTop(true, 'screen-saver');
    }
  });
}

function createAppMenu(): void {
  const menu = Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'Settings', click: () => createHubWindow('settings') },
        { type: 'separator' },
        {
          label: 'Quit',
          accelerator: 'Alt+F4',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates...',
          click: () => {
            void checkForUpdatesInteractive(() => hubWindow);
          },
        },
        { type: 'separator' },
        {
          label: 'About Saywise',
          click: () => {
            const opts = {
              type: 'info' as const,
              title: 'About Saywise',
              message: `Saywise v${app.getVersion()}`,
              detail: [
                'Speak naturally. Write intelligently.',
                'Developed by ansverse',
                '',
                `App Version: ${app.getVersion()}`,
                `Electron: ${process.versions.electron}`,
                `Chromium: ${process.versions.chrome}`,
                `Node.js: ${process.versions.node}`,
                `Platform: Windows (${process.arch})`,
              ].join('\n'),
              buttons: ['OK'],
            };
            void (hubWindow && !hubWindow.isDestroyed()
              ? dialog.showMessageBox(hubWindow, opts)
              : dialog.showMessageBox(opts));
          },
        },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function createTray(): void {
  const icoPath = getAppIconPath('ico');
  const pngPath = getAppIconPath('png');
  const chosen = fs.existsSync(icoPath) ? icoPath : pngPath;
  const icon = fs.existsSync(chosen)
    ? nativeImage.createFromPath(chosen)
    : nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('Saywise — Speak naturally. Write intelligently.');

  const menu = Menu.buildFromTemplate([
    { label: 'Open Saywise', click: () => createHubWindow() },
    { type: 'separator' },
    {
      label: 'Start Recording',
      click: () => void startDictation('dictation', false),
    },
    {
      label: 'Stop Recording',
      click: () => void stopDictation(),
    },
    { type: 'separator' },
    { label: 'Settings', click: () => createHubWindow('settings') },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => createHubWindow());
  tray.on('double-click', () => createHubWindow());
}

async function insertTextIntoTarget(text: string): Promise<boolean> {
  const { general } = store.getSnapshot().settings;
  if (!text) return false;

  if (general.insertionMethod === 'clipboard_only' || !helper.isReady()) {
    clipboard.writeText(text);
    return false;
  }

  try {
    if (general.insertionMethod === 'keyboard_typing') {
      await helper.typeText(text);
      return true;
    }
    await helper.pasteText(text, general.preserveClipboard);
    return true;
  } catch (err) {
    console.warn('[Insertion] Helper insertion failed, falling back to clipboard:', err);
    clipboard.writeText(text);
    return false;
  }
}

async function startDictation(mode: DictationMode = 'dictation', isPtt = false): Promise<void> {
  if (runtimeState.status === 'listening') return;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }

  const { granted, prompted } = await ensureMicrophonePermission();
  if (!granted) {
    runtimeState.status = 'error';
    runtimeState.lastError = 'Microphone permission denied. Enable it in Settings → Audio.';
    broadcastState();
    resetTimer = setTimeout(() => {
      if (runtimeState.status === 'error') {
        runtimeState.status = 'idle';
        broadcastState();
      }
    }, 4000);
    return;
  }
  if (prompted) {
    // Avoid immediate PTT key-release stop if the user had to click the permission dialog.
    isPtt = false;
  }

  runtimeState.lastError = null;
  runtimeState.pendingPreviewText = null;
  setOverlayExpanded(false);
  runtimeState.mode = mode;
  runtimeState.status = 'listening';
  runtimeState.recordingStartedAt = Date.now();
  runtimeState.audioLevel = 0;

  if (helper.isReady()) {
    try {
      const appInfo = await helper.getActiveApp();
      let selectedText = '';
      if (mode === 'command') {
        selectedText = await helper.captureSelection();
      }
      runtimeState.activeApp = {
        processName: appInfo.processName || 'Unknown',
        windowTitle: appInfo.windowTitle || '',
        category: categorizeActiveApp(appInfo.processName, appInfo.windowTitle),
        selectedText: selectedText || undefined,
      };
    } catch {
      runtimeState.activeApp = { processName: 'Unknown', windowTitle: '', category: 'other' };
    }
  }

  broadcastState();
  overlayWindow?.webContents.send(IPC_CHANNELS.COMMAND_RECORDING_START, mode);

  if (isPtt && helper.isReady()) {
    const pttAccel = store.getSnapshot().settings.shortcuts.pushToTalk;
    void helper
      .watchPttRelease(pttAccel)
      .then(() => {
        if (runtimeState.status === 'listening') {
          void stopDictation();
        }
      })
      .catch(() => {
        // Ignore if helper disconnected
      });
  }
}

async function stopDictation(): Promise<void> {
  if (runtimeState.status !== 'listening') return;
  runtimeState.status = 'transcribing';
  broadcastState();
  overlayWindow?.webContents.send(IPC_CHANNELS.COMMAND_RECORDING_STOP);
}

async function cancelDictation(): Promise<void> {
  if (activeTranscriptionAbort) {
    transcriptionCancelledByUser = true;
    activeTranscriptionAbort.abort();
  }
  runtimeState.status = 'idle';
  runtimeState.recordingStartedAt = null;
  runtimeState.audioLevel = 0;
  runtimeState.pendingPreviewText = null;
  runtimeState.waveformBars = new Array(16).fill(0.08);
  setOverlayExpanded(false);
  broadcastState();
  overlayWindow?.webContents.send(IPC_CHANNELS.COMMAND_RECORDING_CANCEL);
}

function registerShortcuts(): void {
  globalShortcut.unregisterAll();
  const { shortcuts } = store.getSnapshot().settings;

  const tryRegister = (accel: string, handler: () => void) => {
    if (!accel) return;
    try {
      const ok = globalShortcut.register(accel, handler);
      if (!ok) {
        console.warn(`[Shortcuts] Could not register ${accel} (already in use).`);
      }
    } catch (err) {
      console.warn(`[Shortcuts] Invalid accelerator ${accel}:`, err);
    }
  };

  tryRegister(shortcuts.pushToTalk, () => {
    if (runtimeState.status === 'idle' || runtimeState.status === 'done' || runtimeState.status === 'error') {
      void startDictation('dictation', true);
    }
  });

  tryRegister(shortcuts.handsFreeToggle, () => {
    if (runtimeState.status === 'listening') void stopDictation();
    else if (runtimeState.status === 'idle' || runtimeState.status === 'done' || runtimeState.status === 'error') {
      void startDictation('dictation', false);
    }
  });

  tryRegister(shortcuts.commandMode, () => {
    if (runtimeState.status === 'listening') void stopDictation();
    else if (runtimeState.status === 'idle' || runtimeState.status === 'done' || runtimeState.status === 'error') {
      void startDictation('command', false);
    }
  });

  tryRegister(shortcuts.scratchpad, () => {
    createHubWindow('scratchpad');
  });
}

function setupIpc(): void {
  ipcMain.handle(IPC_CHANNELS.STATE_GET, () => getState());

  ipcMain.handle(IPC_CHANNELS.DICTATION_START, (_, mode?: DictationMode) =>
    startDictation(mode ?? 'dictation', false)
  );
  ipcMain.handle(IPC_CHANNELS.DICTATION_STOP, () => stopDictation());
  ipcMain.handle(IPC_CHANNELS.DICTATION_CANCEL, () => cancelDictation());

  ipcMain.on(
    IPC_CHANNELS.DICTATION_AUDIO_LEVEL,
    (_, payload: { level: number; bars: number[] }) => {
      runtimeState.audioLevel = payload.level;
      runtimeState.waveformBars = payload.bars;
      broadcastState();
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.DICTATION_PROCESS_AUDIO,
    async (_, payload: ProcessAudioPayload): Promise<{ text: string }> => {
      const snap = store.getSnapshot();
      const controller = new AbortController();
      activeTranscriptionAbort = controller;
      transcriptionCancelledByUser = false;
      try {
        runtimeState.status = 'transcribing';
        broadcastState();

        const audioBuffer = Buffer.from(payload.audioBase64, 'base64');
        const wavBuffer = payload.wavBase64 ? Buffer.from(payload.wavBase64, 'base64') : undefined;
        const asrResult = await transcribeAudio({
          audioBuffer,
          wavBuffer,
          mimeType: payload.mimeType,
          ai: snap.settings.ai,
          dictionary: snap.dictionary,
          userDataDir: app.getPath('userData'),
          signal: controller.signal,
        });

        if (controller.signal.aborted || transcriptionCancelledByUser) {
          return { text: '' };
        }

        if (!asrResult.text) {
          throw new Error('No speech detected in audio.');
        }

        runtimeState.status = 'transforming';
        broadcastState();

        const effectiveProcessingMode = resolveEffectiveProcessingMode(
          snap.settings.ai.processingMode,
          runtimeState.activeApp.category,
          snap.settings.general.autoSwitchProcessingMode
        );

        const formattedText = await transformText({
          rawText: asrResult.text,
          mode: payload.mode,
          activeApp: runtimeState.activeApp,
          ai: { ...snap.settings.ai, processingMode: effectiveProcessingMode },
          styles: snap.settings.styles,
          dictionary: snap.dictionary,
          snippets: snap.snippets,
          detectedLanguage: asrResult.detectedLanguage,
        });

        let insertedIntoApp = false;
        if (payload.mode !== 'scratchpad' && formattedText) {
          if (snap.settings.general.autoInsert) {
            runtimeState.status = 'inserting';
            broadcastState();
            insertedIntoApp = await insertTextIntoTarget(formattedText);
          } else {
            // Preview and allow editing in floating widget before insertion
            runtimeState.pendingPreviewText = formattedText;
            setOverlayExpanded(true);
          }
        }

        const words = formattedText ? formattedText.trim().split(/\s+/).length : 0;
        const mins = Math.max(payload.durationMs, 1000) / 60000;
        const wpm = Math.round(words / mins);

        if (snap.settings.general.saveHistory) {
          store.addHistory({
            id: `hist-${Date.now()}`,
            createdAt: new Date().toISOString(),
            durationMs: payload.durationMs,
            rawText: asrResult.text,
            formattedText,
            mode: payload.mode,
            processingMode: effectiveProcessingMode,
            language: asrResult.detectedLanguage,
            appName: runtimeState.activeApp.processName,
            appCategory: runtimeState.activeApp.category,
            wordCount: words,
            wpm,
            provider: `${snap.settings.ai.asrProvider}/${snap.settings.ai.llmProvider}`,
            insertedIntoApp,
          });
        }

        runtimeState.lastTranscript = formattedText;
        runtimeState.status = 'done';
        runtimeState.recordingStartedAt = null;
        broadcastState();

        if (!runtimeState.pendingPreviewText) {
          resetTimer = setTimeout(() => {
            if (runtimeState.status === 'done') {
              runtimeState.status = 'idle';
              broadcastState();
            }
          }, 1800);
        }

        return { text: formattedText };
      } catch (err) {
        if (transcriptionCancelledByUser || controller.signal.aborted && err instanceof Error && err.message === 'Transcription cancelled.') {
          runtimeState.status = 'idle';
          runtimeState.recordingStartedAt = null;
          broadcastState();
          return { text: '' };
        }
        const message = err instanceof Error ? err.message : String(err);
        runtimeState.lastError = message;
        runtimeState.status = 'error';
        runtimeState.recordingStartedAt = null;
        broadcastState();

        resetTimer = setTimeout(() => {
          if (runtimeState.status === 'error') {
            runtimeState.status = 'idle';
            broadcastState();
          }
        }, 3800);

        return { text: '' };
      } finally {
        if (activeTranscriptionAbort === controller) {
          activeTranscriptionAbort = null;
          transcriptionCancelledByUser = false;
        }
      }
    }
  );

  ipcMain.handle(IPC_CHANNELS.DICTATION_INSERT_TEXT, async (_, text: string) => {
    runtimeState.pendingPreviewText = null;
    setOverlayExpanded(false);
    const ok = await insertTextIntoTarget(text);
    runtimeState.lastTranscript = text;
    runtimeState.status = 'idle';
    broadcastState();
    return ok;
  });

  ipcMain.handle(IPC_CHANNELS.DICTATION_DISMISS_PREVIEW, () => {
    runtimeState.pendingPreviewText = null;
    runtimeState.status = 'idle';
    setOverlayExpanded(false);
    broadcastState();
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, async (_, partial: Partial<SaywiseSettings>) => {
    if (partial.ai?.asrApiKey !== undefined) {
      const stored = await credentials.setSecret('asrApiKey', partial.ai.asrApiKey);
      credentialsStoredInVault = credentialsStoredInVault || stored;
    }
    if (partial.ai?.llmApiKey !== undefined) {
      const stored = await credentials.setSecret('llmApiKey', partial.ai.llmApiKey);
      credentialsStoredInVault = credentialsStoredInVault || stored;
    }

    const updated = store.updateSettings(partial);
    if (partial.shortcuts) {
      registerShortcuts();
    }
    if (partial.general?.launchAtLogin !== undefined) {
      app.setLoginItemSettings({
        openAtLogin: updated.general.launchAtLogin,
        args: ['--startup'],
      });
    }
    if (partial.general?.floatingWidgetAlwaysOnTop !== undefined && overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.setAlwaysOnTop(
        updated.general.floatingWidgetAlwaysOnTop,
        updated.general.floatingWidgetAlwaysOnTop ? 'screen-saver' : 'normal'
      );
    }
    broadcastState();
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.DICTIONARY_ADD, (_, entry) => {
    const added = store.addDictionaryEntry(entry);
    broadcastState();
    return added;
  });
  ipcMain.handle(IPC_CHANNELS.DICTIONARY_DELETE, (_, id: string) => {
    store.deleteDictionaryEntry(id);
    broadcastState();
  });

  ipcMain.handle(IPC_CHANNELS.SNIPPET_ADD, (_, entry) => {
    const added = store.addSnippet(entry);
    broadcastState();
    return added;
  });
  ipcMain.handle(IPC_CHANNELS.SNIPPET_DELETE, (_, id: string) => {
    store.deleteSnippet(id);
    broadcastState();
  });

  ipcMain.handle(IPC_CHANNELS.HISTORY_DELETE, (_, id: string) => {
    store.deleteHistory(id);
    broadcastState();
  });
  ipcMain.handle(IPC_CHANNELS.HISTORY_CLEAR, () => {
    store.clearHistory();
    broadcastState();
  });
  ipcMain.handle(
    IPC_CHANNELS.HISTORY_REPROCESS,
    async (_, payload: { id: string; processingMode: ProcessingMode }) => {
      const snap = store.getSnapshot();
      const item = snap.history.find((h) => h.id === payload.id);
      if (!item) return '';
      return transformText({
        rawText: item.rawText,
        mode: item.mode,
        activeApp: { processName: item.appName, windowTitle: '', category: item.appCategory },
        ai: { ...snap.settings.ai, processingMode: payload.processingMode },
        styles: snap.settings.styles,
        dictionary: snap.dictionary,
        snippets: snap.snippets,
        detectedLanguage: item.language,
      });
    }
  );

  ipcMain.handle(IPC_CHANNELS.NOTE_SAVE, (_, note) => {
    const saved = store.saveNote(note);
    broadcastState();
    return saved;
  });
  ipcMain.handle(IPC_CHANNELS.NOTE_DELETE, (_, id: string) => {
    store.deleteNote(id);
    broadcastState();
  });
  ipcMain.handle(IPC_CHANNELS.NOTE_POLISH, async (_, content: string) => {
    const snap = store.getSnapshot();
    return transformText({
      rawText: content,
      mode: 'scratchpad',
      activeApp: { processName: 'Saywise', windowTitle: 'Scratchpad', category: 'other' },
      ai: snap.settings.ai,
      styles: snap.settings.styles,
      dictionary: snap.dictionary,
      snippets: snap.snippets,
    });
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_OPEN_HUB, (_, tab?: string) => createHubWindow(tab));
  ipcMain.handle(IPC_CHANNELS.WINDOW_HIDE_HUB, () => hubWindow?.hide());

  ipcMain.on(IPC_CHANNELS.OVERLAY_SET_INTERACTIVE, (_, interactive: boolean) => {
    if (overlayWindow && !overlayWindow.isDestroyed() && !runtimeState.pendingPreviewText) {
      overlayWindow.setIgnoreMouseEvents(!interactive, { forward: true });
    }
  });

  ipcMain.handle(IPC_CHANNELS.CLIPBOARD_COPY, (_, text: string) => {
    clipboard.writeText(text);
  });

  ipcMain.handle(IPC_CHANNELS.OLLAMA_LIST_MODELS, (_, baseUrl?: string) =>
    listOllamaModels(baseUrl)
  );

  ipcMain.handle(IPC_CHANNELS.WHISPER_MODELS_STATUS, () =>
    getLocalWhisperModelStatus(app.getPath('userData'))
  );

  ipcMain.handle(IPC_CHANNELS.WHISPER_DOWNLOAD_MODEL, (_, modelId: LocalWhisperModelId) =>
    downloadLocalWhisperModel(modelId, app.getPath('userData'), (progress) => {
      if (hubWindow && !hubWindow.isDestroyed()) {
        hubWindow.webContents.send(IPC_CHANNELS.WHISPER_DOWNLOAD_PROGRESS, progress);
      }
    })
  );

  ipcMain.handle(IPC_CHANNELS.WHISPER_DOWNLOAD_CANCEL, () => cancelLocalWhisperModelDownload());

  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, () =>
    checkForUpdatesInteractive(() => hubWindow)
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => createHubWindow());

  app.whenReady().then(async () => {
    store = new SaywiseStore(app.getPath('userData'));
    await store.init();

    session.defaultSession.setPermissionCheckHandler((_, permission) => {
      if (permission === 'media') {
        return store.getSnapshot().settings.audio.microphonePermission === 'granted';
      }
      return true;
    });
    session.defaultSession.setPermissionRequestHandler((_, permission, callback) => {
      if (permission === 'media') {
        void ensureMicrophonePermission()
          .then(({ granted }) => callback(granted))
          .catch(() => callback(false));
        return;
      }
      callback(true);
    });

    helper = new WindowsNativeHelper();
    credentials = new WindowsCredentialManager(helper);

    helper.on('ready', async () => {
      const asrKey = await credentials.getSecret('asrApiKey');
      const llmKey = await credentials.getSecret('llmApiKey');
      store.setRuntimeApiKeys(asrKey, llmKey);
      credentialsStoredInVault = true;
      broadcastState();
    });
    helper.on('disconnected', () => broadcastState());
    helper.start();

    setupIpc();
    createAppMenu();
    createTray();

    const launchedAtStartup = process.argv.includes('--startup');
    if (!launchedAtStartup) {
      createHubWindow();
    }
    createOverlayWindow();

    const { launchAtLogin } = store.getSnapshot().settings.general;
    app.setLoginItemSettings({
      openAtLogin: launchAtLogin,
      args: ['--startup'],
    });

    registerShortcuts();
    initAutoUpdater(() => hubWindow);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    helper?.stop();
  });
}
