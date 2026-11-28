import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import {
  INDIAN_ENGLISH_COMBINATIONS,
  LanguageSelection,
  PROVIDER_LANGUAGE_SUPPORT,
  SUPPORTED_LANGUAGES,
  SupportedLanguageCode,
} from '../../shared/languages';
import {
  ASR_PROVIDER_DEFAULTS,
  AsrProviderType,
  InsertionMethod,
  LLM_PROVIDER_DEFAULTS,
  LlmProviderType,
  LocalWhisperModelId,
  ProcessingMode,
  SaywiseSettings,
  SaywiseState,
} from '../../shared/types';

interface Props {
  state: SaywiseState;
  onUpdate: (partial: Partial<SaywiseSettings>) => Promise<void>;
}

type SettingsTab =
  | 'general'
  | 'audio'
  | 'shortcuts'
  | 'languages'
  | 'transcription'
  | 'ai'
  | 'history'
  | 'privacy'
  | 'appearance';

const TAB_LABELS: { id: SettingsTab; label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'audio', label: 'Audio' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'languages', label: 'Languages' },
  { id: 'transcription', label: 'Transcription' },
  { id: 'ai', label: 'AI Processing' },
  { id: 'history', label: 'History' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'appearance', label: 'Appearance' },
];

function keyEventToAccelerator(e: React.KeyboardEvent): string | null {
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');

  const raw = e.key;
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(raw)) return null;

  let key = '';
  if (raw === ' ') key = 'Space';
  else if (raw.length === 1) key = raw.toUpperCase();
  else if (/^F\d{1,2}$/i.test(raw)) key = raw.toUpperCase();
  else if (['Enter', 'Tab', 'Backspace', 'Delete', 'Escape', 'Up', 'Down', 'Left', 'Right'].includes(raw)) {
    key = raw;
  } else if (raw.startsWith('Arrow')) {
    key = raw.replace('Arrow', '');
  } else {
    return null;
  }

  return mods.length > 0 ? [...mods, key].join('+') : key;
}

function ShortcutRecorder({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
}): React.ReactElement {
  const [recording, setRecording] = useState(false);

  return (
    <div>
      <label className="field-label">{label}</label>
      <div className="row" style={{ gap: 6 }}>
        <input
          className="input"
          readOnly={recording}
          value={recording ? 'Press shortcut keys...' : value}
          placeholder="Click Record or type..."
          onKeyDown={(e) => {
            if (!recording) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
              setRecording(false);
              return;
            }
            const accel = keyEventToAccelerator(e);
            if (accel) {
              onChange(accel);
              setRecording(false);
            }
          }}
          onChange={(e) => {
            if (!recording) onChange(e.target.value);
          }}
        />
        <button
          type="button"
          className={`btn ${recording ? 'btn-primary' : ''}`}
          onClick={() => setRecording((r) => !r)}
        >
          {recording ? 'Listening...' : 'Record'}
        </button>
      </div>
    </div>
  );
}

export function SettingsView({ state, onUpdate }: Props): React.ReactElement {
  const [subTab, setSubTab] = useState<SettingsTab>('general');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [savedNotice, setSavedNotice] = useState('');
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [ollamaStatus, setOllamaStatus] = useState('');
  const [updateStatus, setUpdateStatus] = useState('');
  const [whisperModels, setWhisperModels] = useState<
    Array<{
      id: LocalWhisperModelId;
      label: string;
      sizeLabel: string;
      description: string;
      installed: boolean;
    }>
  >([]);
  const [whisperDownloadStatus, setWhisperDownloadStatus] = useState('');
  const [downloadingModel, setDownloadingModel] = useState<LocalWhisperModelId | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<{
    receivedBytes: number;
    totalBytes: number;
    percent: number;
  } | null>(null);

  useEffect(() => {
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => setDevices(list.filter((d) => d.kind === 'audioinput')))
      .catch(() => setDevices([]));
    void window.saywise.getWhisperModelsStatus().then(setWhisperModels).catch(() => {});
    const unsubProgress = window.saywise.onWhisperDownloadProgress((p) => {
      if (p.status === 'downloading') {
        setDownloadingModel(p.modelId);
        setDownloadProgress({
          receivedBytes: p.receivedBytes,
          totalBytes: p.totalBytes,
          percent: p.percent,
        });
      } else {
        setDownloadingModel(null);
        setDownloadProgress(null);
        if (p.message) setWhisperDownloadStatus(p.message);
      }
    });
    return () => {
      unsubProgress();
    };
  }, []);

  const flashSaved = () => {
    setSavedNotice('Saved');
    setTimeout(() => setSavedNotice(''), 1500);
  };

  const update = async (partial: Partial<SaywiseSettings>) => {
    await onUpdate(partial);
    flashSaved();
  };

  const { general, shortcuts, audio, ai } = state.settings;
  const providerSupport = PROVIDER_LANGUAGE_SUPPORT[ai.asrProvider] ?? PROVIDER_LANGUAGE_SUPPORT.local_demo;
  const asrPreset = ASR_PROVIDER_DEFAULTS[ai.asrProvider] ?? ASR_PROVIDER_DEFAULTS.local_whisper;
  const llmPreset = LLM_PROVIDER_DEFAULTS[ai.llmProvider] ?? LLM_PROVIDER_DEFAULTS.local_rules;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Configure shortcuts, multilingual ASR (English, Hindi, Tamil), AI processing modes, privacy, and Windows behavior.
          </p>
        </div>
        {savedNotice && (
          <span className="tag" style={{ color: 'var(--success)' }}>
            {savedNotice}
          </span>
        )}
      </div>

      <div className="tabs">
        {TAB_LABELS.map((t) => (
          <button
            key={t.id}
            className={`tab-btn ${subTab === t.id ? 'active' : ''}`}
            onClick={() => setSubTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'general' && (
        <div className="card stack">
          <div>
            <label className="field-label">Your Name</label>
            <input
              className="input"
              value={general.userName}
              onChange={(e) => void update({ general: { ...general, userName: e.target.value } })}
            />
          </div>
          <div>
            <label className="field-label">Default Recording Mode</label>
            <select
              className="select"
              value={general.recordingMode}
              onChange={(e) =>
                void update({
                  general: {
                    ...general,
                    recordingMode: e.target.value as 'push_to_talk' | 'toggle',
                  },
                })
              }
            >
              <option value="push_to_talk">Push-to-Talk (Hold to record, release to transcribe)</option>
              <option value="toggle">Toggle Mode (Press once to start, press again to stop)</option>
            </select>
            <div className="page-subtitle" style={{ marginTop: 6 }}>
              {general.recordingMode === 'push_to_talk'
                ? `Active shortcut: Hold ${shortcuts.pushToTalk} to dictate, release to transcribe.`
                : `Active shortcut: Press ${shortcuts.handsFreeToggle} to start, press again to stop.`}
            </div>
          </div>
          <div className="toggle-row">
            <div>
              <strong>Launch Saywise at Windows startup</strong>
              <div className="page-subtitle">Start in background without activating the microphone</div>
            </div>
            <input
              type="checkbox"
              checked={general.launchAtLogin}
              onChange={(e) =>
                void update({ general: { ...general, launchAtLogin: e.target.checked } })
              }
            />
          </div>
          <div className="toggle-row">
            <div>
              <strong>Minimize to System Tray on close</strong>
              <div className="page-subtitle">Keep Saywise running in the background when closing the window</div>
            </div>
            <input
              type="checkbox"
              checked={general.minimizeToTray}
              onChange={(e) =>
                void update({ general: { ...general, minimizeToTray: e.target.checked } })
              }
            />
          </div>
          <div className="toggle-row">
            <div>
              <strong>Updates</strong>
              <div className="page-subtitle">
                {updateStatus || 'Check GitHub Releases for newer versions of Saywise'}
              </div>
            </div>
            <button
              className="btn"
              onClick={async () => {
                setUpdateStatus('Checking...');
                const res = await window.saywise.checkForUpdates();
                setUpdateStatus(
                  res.status === 'up-to-date'
                    ? `Up to date (v${res.version})`
                    : res.status === 'update-available'
                      ? `Update available: v${res.version}`
                      : res.message || res.status
                );
              }}
            >
              Check for Updates
            </button>
          </div>
        </div>
      )}

      {subTab === 'audio' && (
        <div className="card stack">
          <div>
            <label className="field-label">Microphone Input Device</label>
            <select
              className="select"
              value={audio.selectedDeviceId}
              onChange={(e) => {
                const chosen = devices.find((d) => d.deviceId === e.target.value);
                void update({
                  audio: {
                    ...audio,
                    selectedDeviceId: e.target.value,
                    selectedDeviceLabel: chosen?.label || 'System Default Microphone',
                  },
                });
              }}
            >
              <option value="default">System Default Microphone</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Microphone (${d.deviceId.slice(0, 8)})`}
                </option>
              ))}
            </select>
          </div>
          <div className="toggle-row">
            <div>
              <strong>Sound effects</strong>
              <div className="page-subtitle">Play subtle chimes when recording starts and stops</div>
            </div>
            <input
              type="checkbox"
              checked={audio.soundEffects}
              onChange={(e) =>
                void update({ audio: { ...audio, soundEffects: e.target.checked } })
              }
            />
          </div>
          <div className="toggle-row">
            <div>
              <strong>Microphone Permission</strong>
              <div className="page-subtitle">
                Status:{' '}
                {audio.microphonePermission === 'granted'
                  ? 'Allowed'
                  : audio.microphonePermission === 'denied'
                    ? 'Denied (recording blocked)'
                    : 'Not asked yet (will prompt on first recording)'}
              </div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              {audio.microphonePermission !== 'granted' && (
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    void update({ audio: { ...audio, microphonePermission: 'granted' } })
                  }
                >
                  Allow
                </button>
              )}
              {audio.microphonePermission !== 'prompt' && (
                <button
                  className="btn"
                  onClick={() =>
                    void update({ audio: { ...audio, microphonePermission: 'prompt' } })
                  }
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'shortcuts' && (
        <div className="card stack">
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Click <strong>Record</strong> and press any key combination (e.g., <code>Control+Space</code>), or type an accelerator directly. Press <code>Esc</code> to cancel.
          </p>
          <div className="field-grid">
            {general.recordingMode === 'push_to_talk' ? (
              <ShortcutRecorder
                label="Push-to-Talk (Hold) — Active Mode"
                value={shortcuts.pushToTalk}
                onChange={(v) => void update({ shortcuts: { ...shortcuts, pushToTalk: v } })}
              />
            ) : (
              <ShortcutRecorder
                label="Hands-Free Toggle — Active Mode"
                value={shortcuts.handsFreeToggle}
                onChange={(v) => void update({ shortcuts: { ...shortcuts, handsFreeToggle: v } })}
              />
            )}
            <ShortcutRecorder
              label="Command Mode (Transform Selection)"
              value={shortcuts.commandMode}
              onChange={(v) => void update({ shortcuts: { ...shortcuts, commandMode: v } })}
            />
            <ShortcutRecorder
              label="Open Scratchpad"
              value={shortcuts.scratchpad}
              onChange={(v) => void update({ shortcuts: { ...shortcuts, scratchpad: v } })}
            />
          </div>
        </div>
      )}

      {subTab === 'languages' && (
        <div className="card stack">
          {ai.asrProvider === 'local_demo' ? (
            <div className="page-subtitle">
              Local Demo (Simulated) is selected under Transcription. Switch to Built-in Offline Whisper or a cloud ASR provider to configure language detection and translation.
            </div>
          ) : (
            <>
              <div className="field-grid">
                <div>
                  <label className="field-label">Spoken Language Mode</label>
                  <select
                    className="select"
                    value={ai.language}
                    onChange={(e) =>
                      void update({ ai: { ...ai, language: e.target.value as LanguageSelection } })
                    }
                  >
                    <option value="auto">Automatic Language Detection</option>
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.name} ({lang.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
                {ai.language === 'auto' && (
                  <div>
                    <label className="field-label">Preferred / Fallback Language</label>
                    <select
                      className="select"
                      value={ai.preferredLanguage}
                      onChange={(e) =>
                        void update({
                          ai: { ...ai, preferredLanguage: e.target.value as SupportedLanguageCode },
                        })
                      }
                    >
                      {SUPPORTED_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.name} ({lang.nativeName})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!ai.translateToEnglish && (
                <div className="toggle-row">
                  <div>
                    <strong>Multilingual &amp; Code-Switching Priority</strong>
                    <div className="page-subtitle">
                      Optimized for {INDIAN_ENGLISH_COMBINATIONS.join(', ')} without translating to English
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={ai.mixedLanguageMode}
                    onChange={(e) =>
                      void update({ ai: { ...ai, mixedLanguageMode: e.target.checked } })
                    }
                  />
                </div>
              )}

              {ai.language !== 'en' && (
                <div className="toggle-row">
                  <div>
                    <strong>Translate Speech to English</strong>
                    <div className="page-subtitle">
                      Automatically translate spoken speech from Hindi or Tamil into English
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={ai.translateToEnglish}
                    onChange={(e) =>
                      void update({ ai: { ...ai, translateToEnglish: e.target.checked } })
                    }
                  />
                </div>
              )}
            </>
          )}

          <div
            style={{
              padding: 10,
              borderRadius: 8,
              background: 'var(--surface-muted)',
              fontSize: 11.5,
            }}
          >
            <strong>Active Provider Support ({ai.asrProvider}):</strong> {providerSupport.note}
          </div>
        </div>
      )}

      {subTab === 'transcription' && (
        <div className="card stack">
          <div className="field-grid">
            <div>
              <label className="field-label">Speech-to-Text (ASR) Provider</label>
              <select
                className="select"
                value={ai.asrProvider}
                onChange={(e) => {
                  const provider = e.target.value as AsrProviderType;
                  const preset = ASR_PROVIDER_DEFAULTS[provider];
                  void update({
                    ai: {
                      ...ai,
                      asrProvider: provider,
                      asrModel: preset.model,
                      asrBaseUrl: preset.baseUrl,
                    },
                  });
                }}
              >
                <option value="local_whisper">Built-in Offline Whisper (100% Offline)</option>
                <option value="openai">OpenAI Whisper</option>
                <option value="groq">Groq Whisper (Ultra-Fast)</option>
                <option value="gemini">Google Gemini Multimodal</option>
                <option value="custom_whisper">Custom Whisper HTTP Server</option>
                <option value="local_demo">Local Demo (Simulated)</option>
              </select>
            </div>
            {asrPreset.showModel && (
              <div>
                <label className="field-label">ASR Model</label>
                <input
                  className="input"
                  value={ai.asrModel}
                  placeholder={asrPreset.model || 'whisper-1'}
                  onChange={(e) => void update({ ai: { ...ai, asrModel: e.target.value } })}
                />
              </div>
            )}
            {asrPreset.needsApiKey && (
              <div>
                <label className="field-label">
                  {ai.asrProvider === 'custom_whisper'
                    ? 'ASR API Key (Optional)'
                    : 'ASR API Key (Windows Credential Manager)'}
                </label>
                <input
                  className="input"
                  type="password"
                  value={ai.asrApiKey}
                  placeholder={
                    ai.asrProvider === 'groq'
                      ? 'gsk_...'
                      : ai.asrProvider === 'gemini'
                        ? 'AIza...'
                        : 'sk-...'
                  }
                  onChange={(e) => void update({ ai: { ...ai, asrApiKey: e.target.value } })}
                />
              </div>
            )}
            {asrPreset.showBaseUrl && (
              <div>
                <label className="field-label">ASR Base URL</label>
                <input
                  className="input"
                  value={ai.asrBaseUrl}
                  placeholder={asrPreset.baseUrl}
                  onChange={(e) => void update({ ai: { ...ai, asrBaseUrl: e.target.value } })}
                />
              </div>
            )}
          </div>

          {ai.asrProvider === 'local_demo' && (
            <div className="page-subtitle">
              Simulated offline demo mode returns placeholder text for UI testing and does not require an API key or Whisper model.
            </div>
          )}

          {ai.asrProvider === 'local_whisper' && (
            <div className="stack" style={{ marginTop: 8 }}>
              <div className="toggle-row" style={{ alignItems: 'flex-end', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <label className="field-label">Offline Whisper Model</label>
                  <select
                    className="select"
                    disabled={downloadingModel !== null}
                    value={ai.localWhisperModel ?? 'tiny'}
                    onChange={(e) =>
                      void update({
                        ai: { ...ai, localWhisperModel: e.target.value as LocalWhisperModelId },
                      })
                    }
                  >
                    {(whisperModels.length > 0
                      ? whisperModels
                      : [
                          {
                            id: 'tiny' as LocalWhisperModelId,
                            label: 'Tiny (Bundled)',
                            sizeLabel: '77 MB',
                            description: '',
                            installed: true,
                          },
                        ]
                    ).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} — {m.sizeLabel} {m.installed ? '(Installed)' : '(Not downloaded)'}
                      </option>
                    ))}
                  </select>
                </div>
                {(() => {
                  const selected = whisperModels.find(
                    (m) => m.id === (ai.localWhisperModel ?? 'tiny')
                  );
                  if (!selected || selected.installed) return null;
                  const isDownloading = downloadingModel !== null;
                  return (
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        className="btn btn-primary"
                        disabled={isDownloading}
                        style={isDownloading ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                        onClick={async () => {
                          setDownloadingModel(selected.id);
                          setDownloadProgress({ receivedBytes: 0, totalBytes: 0, percent: 0 });
                          setWhisperDownloadStatus(
                            `Downloading ${selected.label} (${selected.sizeLabel})...`
                          );
                          const res = await window.saywise.downloadWhisperModel(selected.id);
                          setDownloadingModel(null);
                          setDownloadProgress(null);
                          setWhisperDownloadStatus(res.message);
                          const updated = await window.saywise.getWhisperModelsStatus();
                          setWhisperModels(updated);
                        }}
                      >
                        {isDownloading ? 'Downloading...' : 'Download Model'}
                      </button>
                      {isDownloading && (
                        <button
                          className="btn"
                          onClick={async () => {
                            setWhisperDownloadStatus('Stopping download...');
                            await window.saywise.cancelWhisperModelDownload();
                          }}
                        >
                          Stop
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              {downloadingModel && downloadProgress && (
                <div className="stack" style={{ gap: 6 }}>
                  <div
                    style={{
                      width: '100%',
                      height: 8,
                      borderRadius: 999,
                      background: 'var(--surface-muted)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${downloadProgress.totalBytes > 0 ? downloadProgress.percent : 15}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'var(--accent)',
                        transition: 'width 150ms ease',
                      }}
                    />
                  </div>
                  <div className="page-subtitle" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>
                      {(downloadProgress.receivedBytes / (1024 * 1024)).toFixed(1)} MB
                      {downloadProgress.totalBytes > 0
                        ? ` / ${(downloadProgress.totalBytes / (1024 * 1024)).toFixed(1)} MB`
                        : ''}
                    </span>
                    <span>
                      {downloadProgress.totalBytes > 0 ? `${downloadProgress.percent}%` : 'Connecting...'}
                    </span>
                  </div>
                </div>
              )}
              <div className="page-subtitle">
                {whisperDownloadStatus ||
                  'Note: The bundled Tiny model (77 MB) is fast for English but weak on casual colloquial Tamil & regional dialects. Download Small (488 MB) or Large v3 Turbo (1.6 GB) for offline colloquial accuracy, or use Groq Whisper / Gemini.'}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'ai' && (
        <div className="card stack">
          <div className="toggle-row">
            <div>
              <strong>Enable AI Text Processing</strong>
              <div className="page-subtitle">
                Turn off to insert raw transcription directly without LLM or rule cleanup
              </div>
            </div>
            <input
              type="checkbox"
              checked={ai.aiProcessingEnabled}
              onChange={(e) =>
                void update({ ai: { ...ai, aiProcessingEnabled: e.target.checked } })
              }
            />
          </div>

          {!ai.aiProcessingEnabled ? (
            <div className="page-subtitle">
              AI text processing is disabled. Raw speech transcription will be inserted directly without grammar cleanup or formatting.
            </div>
          ) : (
            <>
              <div className="toggle-row">
                <div>
                  <strong>Auto-switch mode by active app</strong>
                  <div className="page-subtitle">
                    Automatically use Developer in editors/terminals, Email in mail apps, and Message in chat apps
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={general.autoSwitchProcessingMode}
                  onChange={(e) =>
                    void update({
                      general: { ...general, autoSwitchProcessingMode: e.target.checked },
                    })
                  }
                />
              </div>

              <div className="field-grid">
                <div>
                  <label className="field-label">Processing Mode</label>
                  <select
                    className="select"
                    value={ai.processingMode}
                    onChange={(e) =>
                      void update({ ai: { ...ai, processingMode: e.target.value as ProcessingMode } })
                    }
                  >
                    <option value="natural">Natural (Preserve original speech &amp; wording)</option>
                    <option value="clean">Clean (Fix grammar &amp; remove fillers)</option>
                    <option value="professional">Professional (Polished business tone)</option>
                    <option value="email">Email (Structured email format)</option>
                    <option value="message">Message (Concise chat message)</option>
                    <option value="developer">Developer (Preserve code, APIs &amp; identifiers)</option>
                    <option value="custom">Custom (User-defined instructions)</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Text Transformation (LLM) Provider</label>
                  <select
                    className="select"
                    value={ai.llmProvider}
                    onChange={(e) => {
                      const provider = e.target.value as LlmProviderType;
                      const preset = LLM_PROVIDER_DEFAULTS[provider];
                      void update({
                        ai: {
                          ...ai,
                          llmProvider: provider,
                          llmModel: preset.model,
                          llmBaseUrl: preset.baseUrl,
                        },
                      });
                    }}
                  >
                    <option value="local_rules">Local Rule-Based Cleanup (Offline)</option>
                    <option value="ollama">Ollama (100% Offline Local LLM)</option>
                    <option value="openai">OpenAI Chat Completions</option>
                    <option value="groq">Groq LLM</option>
                    <option value="gemini">Google Gemini</option>
                  </select>
                </div>
                {llmPreset.showModel && (
                  <div>
                    <label className="field-label">LLM Model</label>
                    {ai.llmProvider === 'ollama' && ollamaModels.length > 0 ? (
                      <select
                        className="select"
                        value={ai.llmModel}
                        onChange={(e) => void update({ ai: { ...ai, llmModel: e.target.value } })}
                      >
                        {ollamaModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className="input"
                        value={ai.llmModel}
                        placeholder={llmPreset.model || 'llama3.2'}
                        onChange={(e) => void update({ ai: { ...ai, llmModel: e.target.value } })}
                      />
                    )}
                  </div>
                )}
                {llmPreset.needsApiKey && (
                  <div>
                    <label className="field-label">LLM API Key (Windows Credential Manager)</label>
                    <input
                      className="input"
                      type="password"
                      value={ai.llmApiKey}
                      placeholder={
                        ai.llmProvider === 'groq'
                          ? 'gsk_...'
                          : ai.llmProvider === 'gemini'
                            ? 'AIza...'
                            : 'sk-...'
                      }
                      onChange={(e) => void update({ ai: { ...ai, llmApiKey: e.target.value } })}
                    />
                  </div>
                )}
                {llmPreset.showBaseUrl && (
                  <div>
                    <label className="field-label">LLM Base URL</label>
                    <input
                      className="input"
                      value={ai.llmBaseUrl}
                      placeholder={llmPreset.baseUrl}
                      onChange={(e) => void update({ ai: { ...ai, llmBaseUrl: e.target.value } })}
                    />
                  </div>
                )}
                {ai.llmProvider === 'ollama' && (
                  <div>
                    <label className="field-label">Local Ollama Models</label>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={async () => {
                          setOllamaStatus('Detecting...');
                          const models = await window.saywise.listOllamaModels(ai.llmBaseUrl);
                          setOllamaModels(models);
                          if (models.length > 0) {
                            setOllamaStatus(`Found ${models.length} model(s)`);
                            if (!models.includes(ai.llmModel)) {
                              void update({ ai: { ...ai, llmModel: models[0] } });
                            }
                          } else {
                            setOllamaStatus('Ollama not detected at 127.0.0.1:11434');
                          }
                        }}
                      >
                        Detect Local Models
                      </button>
                      {ollamaStatus && <span className="page-subtitle">{ollamaStatus}</span>}
                    </div>
                  </div>
                )}
              </div>

              {ai.llmProvider === 'local_rules' && (
                <div className="page-subtitle">
                  Local Rule-Based Cleanup runs 100% offline with zero API keys: removes filler words, fixes capitalization and punctuation, and applies your custom dictionary &amp; snippets.
                </div>
              )}

              {ai.processingMode === 'custom' && (
                <div>
                  <label className="field-label">Custom Processing Instructions</label>
                  <textarea
                    className="textarea"
                    rows={3}
                    placeholder="e.g., Format as bullet points and keep Hindi/Tamil/English technical terms intact."
                    value={ai.customPrompt}
                    onChange={(e) => void update({ ai: { ...ai, customPrompt: e.target.value } })}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'history' && (
        <div className="card stack">
          <div className="toggle-row">
            <div>
              <strong>Save Transcription History</strong>
              <div className="page-subtitle">
                Store transcripts locally in SQLite for search, reuse, and WPM statistics
              </div>
            </div>
            <input
              type="checkbox"
              checked={general.saveHistory}
              onChange={(e) =>
                void update({ general: { ...general, saveHistory: e.target.checked } })
              }
            />
          </div>
          {state.history.length > 0 ? (
            <div className="row">
              <button className="btn btn-danger" onClick={() => void window.saywise.clearHistory()}>
                Clear All Stored History ({state.history.length})
              </button>
            </div>
          ) : (
            <div className="page-subtitle">No stored history records.</div>
          )}
        </div>
      )}

      {subTab === 'privacy' && (
        <div className="card stack">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row">
              <ShieldCheck size={18} color="var(--success)" />
              <strong>
                Windows Credential Manager:{' '}
                {ai.asrApiKey || ai.llmApiKey
                  ? 'API Key(s) Stored in Windows Vault'
                  : state.credentialsStoredInVault
                    ? 'Ready (No API keys stored)'
                    : 'Standby'}
              </strong>
            </div>
            {(ai.asrApiKey || ai.llmApiKey) && (
              <button
                className="btn btn-danger"
                onClick={() => void update({ ai: { ...ai, asrApiKey: '', llmApiKey: '' } })}
              >
                Clear Stored API Keys
              </button>
            )}
          </div>
          <p className="page-subtitle" style={{ margin: 0, lineHeight: 1.5 }}>
            • API keys are never written to plaintext SQLite or log files; they are stored in Windows Credential Manager.<br />
            • The microphone is only activated when you explicitly trigger a shortcut or click Start Recording.<br />
            • Active setup: ASR = <strong>{ai.asrProvider}</strong>, Text Processing ={' '}
            <strong>{ai.aiProcessingEnabled ? ai.llmProvider : 'disabled'}</strong>
            {!asrPreset.needsApiKey && (!ai.aiProcessingEnabled || !llmPreset.needsApiKey)
              ? ' (100% offline — no audio or text leaves your PC).'
              : '.'}
          </p>
        </div>
      )}

      {subTab === 'appearance' && (
        <div className="card stack">
          <div className="field-grid">
            <div>
              <label className="field-label">Theme</label>
              <select
                className="select"
                value={general.theme}
                onChange={(e) =>
                  void update({
                    general: { ...general, theme: e.target.value as 'light' | 'dark' | 'system' },
                  })
                }
              >
                <option value="light">Light</option>
                <option value="dark">Dark</option>
                <option value="system">System Default</option>
              </select>
            </div>
            <div>
              <label className="field-label">Text Insertion Method</label>
              <select
                className="select"
                value={general.insertionMethod}
                onChange={(e) =>
                  void update({
                    general: { ...general, insertionMethod: e.target.value as InsertionMethod },
                  })
                }
              >
                <option value="clipboard_paste">Automatic Paste (Ctrl+V via Win32 SendInput)</option>
                <option value="keyboard_typing">Keyboard Typing (Unicode SendInput)</option>
                <option value="clipboard_only">Copy to Clipboard Only</option>
              </select>
            </div>
          </div>

          <div className="toggle-row">
            <div>
              <strong>Automatic Text Insertion</strong>
              <div className="page-subtitle">
                Disable to preview and edit transcribed text in the floating widget before inserting
              </div>
            </div>
            <input
              type="checkbox"
              checked={general.autoInsert}
              onChange={(e) =>
                void update({ general: { ...general, autoInsert: e.target.checked } })
              }
            />
          </div>

          {general.insertionMethod === 'clipboard_paste' && (
            <div className="toggle-row">
              <div>
                <strong>Preserve Clipboard Contents</strong>
                <div className="page-subtitle">Restore your previous clipboard after pasting dictated text</div>
              </div>
              <input
                type="checkbox"
                checked={general.preserveClipboard}
                onChange={(e) =>
                  void update({ general: { ...general, preserveClipboard: e.target.checked } })
                }
              />
            </div>
          )}

          <div className="toggle-row">
            <div>
              <strong>Floating Widget Always on Top</strong>
              <div className="page-subtitle">Keep the floating recording pill above other Windows apps</div>
            </div>
            <input
              type="checkbox"
              checked={general.floatingWidgetAlwaysOnTop}
              onChange={(e) =>
                void update({
                  general: { ...general, floatingWidgetAlwaysOnTop: e.target.checked },
                })
              }
            />
          </div>

          <div className="toggle-row">
            <div>
              <strong>Show Floating Pill When Idle</strong>
              <div className="page-subtitle">Keep the compact quick-dictate pill visible on screen</div>
            </div>
            <input
              type="checkbox"
              checked={general.showFloatingPillWhenIdle}
              onChange={(e) =>
                void update({
                  general: { ...general, showFloatingPillWhenIdle: e.target.checked },
                })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
