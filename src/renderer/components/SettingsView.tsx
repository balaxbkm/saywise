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
  AsrProviderType,
  InsertionMethod,
  LlmProviderType,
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

export function SettingsView({ state, onUpdate }: Props): React.ReactElement {
  const [subTab, setSubTab] = useState<SettingsTab>('general');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => setDevices(list.filter((d) => d.kind === 'audioinput')))
      .catch(() => setDevices([]));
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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Configure shortcuts, multilingual ASR (10 languages), AI processing modes, privacy, and Windows behavior.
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
        </div>
      )}

      {subTab === 'shortcuts' && (
        <div className="card stack">
          <p className="page-subtitle" style={{ marginTop: 0 }}>
            Use Electron accelerator syntax (e.g., <code>Control+Space</code>,{' '}
            <code>Control+Shift+Space</code>, <code>Alt+Shift+Space</code>).
          </p>
          <div className="field-grid">
            <div>
              <label className="field-label">Push-to-Talk (Hold)</label>
              <input
                className="input"
                value={shortcuts.pushToTalk}
                onChange={(e) =>
                  void update({ shortcuts: { ...shortcuts, pushToTalk: e.target.value } })
                }
              />
            </div>
            <div>
              <label className="field-label">Hands-Free Toggle</label>
              <input
                className="input"
                value={shortcuts.handsFreeToggle}
                onChange={(e) =>
                  void update({ shortcuts: { ...shortcuts, handsFreeToggle: e.target.value } })
                }
              />
            </div>
            <div>
              <label className="field-label">Command Mode (Transform Selection)</label>
              <input
                className="input"
                value={shortcuts.commandMode}
                onChange={(e) =>
                  void update({ shortcuts: { ...shortcuts, commandMode: e.target.value } })
                }
              />
            </div>
            <div>
              <label className="field-label">Open Scratchpad</label>
              <input
                className="input"
                value={shortcuts.scratchpad}
                onChange={(e) =>
                  void update({ shortcuts: { ...shortcuts, scratchpad: e.target.value } })
                }
              />
            </div>
          </div>
        </div>
      )}

      {subTab === 'languages' && (
        <div className="card stack">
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
          </div>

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
                onChange={(e) =>
                  void update({ ai: { ...ai, asrProvider: e.target.value as AsrProviderType } })
                }
              >
                <option value="local_whisper">Built-in Offline Whisper (100% Offline)</option>
                <option value="openai">OpenAI Whisper</option>
                <option value="groq">Groq Whisper (Ultra-Fast)</option>
                <option value="gemini">Google Gemini Multimodal</option>
                <option value="custom_whisper">Custom Whisper HTTP Server</option>
                <option value="local_demo">Local Demo (Simulated)</option>
              </select>
            </div>
            <div>
              <label className="field-label">ASR Model</label>
              <input
                className="input"
                value={ai.asrModel}
                placeholder="whisper-1 / whisper-large-v3-turbo / gemini-2.5-flash"
                onChange={(e) => void update({ ai: { ...ai, asrModel: e.target.value } })}
              />
            </div>
            <div>
              <label className="field-label">ASR API Key (Windows Credential Manager)</label>
              <input
                className="input"
                type="password"
                value={ai.asrApiKey}
                placeholder="sk-... / gsk_... / AIza..."
                onChange={(e) => void update({ ai: { ...ai, asrApiKey: e.target.value } })}
              />
            </div>
            <div>
              <label className="field-label">ASR Base URL (OpenAI / Custom Whisper)</label>
              <input
                className="input"
                value={ai.asrBaseUrl}
                onChange={(e) => void update({ ai: { ...ai, asrBaseUrl: e.target.value } })}
              />
            </div>
          </div>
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

          <div className="field-grid">
            <div>
              <label className="field-label">Processing Mode</label>
              <select
                className="select"
                value={ai.processingMode}
                disabled={!ai.aiProcessingEnabled}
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
                disabled={!ai.aiProcessingEnabled}
                onChange={(e) =>
                  void update({ ai: { ...ai, llmProvider: e.target.value as LlmProviderType } })
                }
              >
                <option value="local_rules">Local Rule-Based Cleanup (Offline)</option>
                <option value="openai">OpenAI Chat Completions</option>
                <option value="groq">Groq LLM</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </div>
            <div>
              <label className="field-label">LLM Model</label>
              <input
                className="input"
                value={ai.llmModel}
                disabled={!ai.aiProcessingEnabled}
                placeholder="gpt-4o-mini / llama-3.3-70b-versatile / gemini-2.5-flash"
                onChange={(e) => void update({ ai: { ...ai, llmModel: e.target.value } })}
              />
            </div>
            <div>
              <label className="field-label">LLM API Key (Windows Credential Manager)</label>
              <input
                className="input"
                type="password"
                value={ai.llmApiKey}
                disabled={!ai.aiProcessingEnabled}
                placeholder="sk-... / gsk_... / AIza..."
                onChange={(e) => void update({ ai: { ...ai, llmApiKey: e.target.value } })}
              />
            </div>
          </div>

          {ai.processingMode === 'custom' && (
            <div>
              <label className="field-label">Custom Processing Instructions</label>
              <textarea
                className="textarea"
                rows={3}
                placeholder="e.g., Format as bullet points and keep Tamil/English technical terms intact."
                value={ai.customPrompt}
                onChange={(e) => void update({ ai: { ...ai, customPrompt: e.target.value } })}
              />
            </div>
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
          <div className="row">
            <button className="btn btn-danger" onClick={() => void window.saywise.clearHistory()}>
              Clear All Stored History ({state.history.length})
            </button>
          </div>
        </div>
      )}

      {subTab === 'privacy' && (
        <div className="card stack">
          <div className="row">
            <ShieldCheck size={18} color="var(--success)" />
            <strong>
              Windows Credential Manager:{' '}
              {state.credentialsStoredInVault ? 'Active (Keys stored in Windows Vault)' : 'Standby'}
            </strong>
          </div>
          <p className="page-subtitle" style={{ margin: 0, lineHeight: 1.5 }}>
            • API keys are never written to plaintext SQLite or log files; they are stored in Windows Credential Manager.<br />
            • The microphone is only activated when you explicitly trigger a shortcut or click Start Recording.<br />
            • Audio is only sent to the external ASR/LLM provider you configure (or stays 100% local in Local Demo / Local Rules mode).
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
