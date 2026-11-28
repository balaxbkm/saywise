import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen,
  Copy,
  FileText,
  History,
  Home,
  Mic,
  Palette,
  RefreshCw,
  Settings,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import { getLanguageName, LanguageSelection, SUPPORTED_LANGUAGES } from '../shared/languages';
import { ProcessingMode, SaywiseSettings, SaywiseState } from '../shared/types';
import logoDark from './assets/logo-dark.png';
import logoLight from './assets/logo-light.png';
import {
  DictionaryView,
  ScratchpadView,
  SnippetsView,
  StyleView,
} from './components/PersonalizationViews';
import { SettingsView } from './components/SettingsView';
import './hub.css';

type NavTab = 'home' | 'history' | 'dictionary' | 'snippets' | 'style' | 'scratchpad' | 'settings';

function formatElapsed(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function HubApp(): React.ReactElement {
  const [state, setState] = useState<SaywiseState | null>(null);
  const [tab, setTab] = useState<NavTab>('home');
  const [search, setSearch] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    void window.saywise.getState().then(setState);
    const unsubState = window.saywise.onStateChanged(setState);
    const unsubNav = window.saywise.onNavigateTab((target) => {
      if (
        target === 'home' ||
        target === 'history' ||
        target === 'dictionary' ||
        target === 'snippets' ||
        target === 'style' ||
        target === 'scratchpad' ||
        target === 'settings'
      ) {
        setTab(target);
      }
    });
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((list) => setDevices(list.filter((d) => d.kind === 'audioinput')))
      .catch(() => setDevices([]));
    return () => {
      unsubState();
      unsubNav();
    };
  }, []);

  const theme = state?.settings.general.theme ?? 'dark';
  const resolvedTheme: 'light' | 'dark' =
    theme === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : theme;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  useEffect(() => {
    if (state?.status !== 'listening' || !state.recordingStartedAt) {
      setElapsedMs(0);
      return;
    }
    const start = state.recordingStartedAt;
    setElapsedMs(Date.now() - start);
    const id = setInterval(() => setElapsedMs(Date.now() - start), 250);
    return () => clearInterval(id);
  }, [state?.status, state?.recordingStartedAt]);

  if (!state) {
    return <div style={{ padding: 32 }}>Loading Saywise...</div>;
  }

  const updateSettings = async (partial: Partial<SaywiseSettings>) => {
    await window.saywise.updateSettings(partial);
  };

  const filteredHistory = state.history.filter(
    (h) =>
      h.formattedText.toLowerCase().includes(search.toLowerCase()) ||
      h.rawText.toLowerCase().includes(search.toLowerCase()) ||
      h.appName.toLowerCase().includes(search.toLowerCase()) ||
      getLanguageName(h.language).toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="hub-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-top">
            <img
              src={resolvedTheme === 'dark' ? logoLight : logoDark}
              alt="Saywise"
              className="brand-logo"
            />
            <span>Saywise</span>
          </div>
          <div className="brand-tagline">Speak naturally. Write intelligently.</div>
        </div>

        <nav className="nav-list">
          {(
            [
              { id: 'home', label: 'Dashboard', icon: Home },
              { id: 'history', label: 'History', icon: History },
              { id: 'dictionary', label: 'Dictionary', icon: BookOpen },
              { id: 'snippets', label: 'Snippets', icon: Zap },
              { id: 'style', label: 'Style', icon: Palette },
              { id: 'scratchpad', label: 'Scratchpad', icon: FileText },
              { id: 'settings', label: 'Settings', icon: Settings },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-item ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="status-badge">
            <span
              className="status-dot"
              style={{
                background:
                  state.status === 'error'
                    ? '#ef4444'
                    : state.helperConnected
                      ? '#22c55e'
                      : '#eab308',
              }}
            />
            <span>
              {state.status === 'error'
                ? 'Helper Error'
                : state.helperConnected
                  ? 'Helper Ready'
                  : 'Connecting...'}
            </span>
          </div>
          <div className="footer-row">
            <span>Engine</span>
            <strong>
              {state.settings.ai.asrProvider === 'local_whisper'
                ? 'Local Whisper'
                : state.settings.ai.asrProvider}
            </strong>
          </div>
          <div className="footer-row">
            <span>Language</span>
            <strong>{getLanguageName(state.settings.ai.language)}</strong>
          </div>
          <div className="footer-row">
            <span>Mode</span>
            <strong style={{ textTransform: 'capitalize' }}>{state.settings.ai.processingMode}</strong>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {tab === 'home' && (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Welcome back, {state.settings.general.userName}</h1>
                <p className="page-subtitle">
                  Hold <code>{state.settings.shortcuts.pushToTalk}</code> or press{' '}
                  <code>{state.settings.shortcuts.handsFreeToggle}</code> in any Windows app.
                </p>
              </div>
              <div className="row">
                <button className="btn" onClick={() => setTab('settings')}>
                  <Settings size={14} /> Settings
                </button>
                {state.status === 'listening' ? (
                  <button
                    className="btn btn-primary"
                    onClick={() => void window.saywise.stopDictation()}
                  >
                    <Square size={12} fill="currentColor" /> Stop ({formatElapsed(elapsedMs)})
                  </button>
                ) : (
                  <button
                    className="btn btn-primary"
                    onClick={() => void window.saywise.startDictation('dictation')}
                  >
                    <Mic size={13} /> Start
                  </button>
                )}
              </div>
            </div>

            <div className="card field-grid" style={{ marginBottom: 18 }}>
              <div>
                <label className="field-label">Microphone</label>
                <select
                  className="select"
                  value={state.settings.audio.selectedDeviceId}
                  onChange={(e) => {
                    const chosen = devices.find((d) => d.deviceId === e.target.value);
                    void updateSettings({
                      audio: {
                        ...state.settings.audio,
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
              <div className="field-grid">
                <div>
                  <label className="field-label">Processing Mode</label>
                  <select
                    className="select"
                    value={state.settings.ai.processingMode}
                    onChange={(e) =>
                      void updateSettings({
                        ai: {
                          ...state.settings.ai,
                          processingMode: e.target.value as ProcessingMode,
                        },
                      })
                    }
                  >
                    <option value="natural">Natural</option>
                    <option value="clean">Clean</option>
                    <option value="professional">Professional</option>
                    <option value="email">Email</option>
                    <option value="message">Message</option>
                    <option value="developer">Developer</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Language</label>
                  <select
                    className="select"
                    value={state.settings.ai.language}
                    onChange={(e) =>
                      void updateSettings({
                        ai: {
                          ...state.settings.ai,
                          language: e.target.value as LanguageSelection,
                        },
                      })
                    }
                  >
                    <option value="auto">Auto-Detect (English, Hindi, Tamil)</option>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="kpi-grid">
              <div className="card">
                <div className="kpi-label">Words Dictated</div>
                <div className="kpi-value">{state.stats.totalWords.toLocaleString()}</div>
              </div>
              <div className="card">
                <div className="kpi-label">Average Speed</div>
                <div className="kpi-value">{state.stats.averageWpm} WPM</div>
              </div>
              <div className="card">
                <div className="kpi-label">Time Saved</div>
                <div className="kpi-value">{state.stats.timeSavedMinutes} min</div>
              </div>
              <div className="card">
                <div className="kpi-label">Dictations</div>
                <div className="kpi-value">{state.stats.totalDictations}</div>
              </div>
            </div>

            <div className="card stack" style={{ marginBottom: 20 }}>
              <strong>Test Dictation Sandbox</strong>
              <p className="page-subtitle" style={{ marginTop: 0 }}>
                Click inside the box below and press{' '}
                <code>{state.settings.shortcuts.handsFreeToggle}</code> to test live transcription
                and text insertion.
              </p>
              <textarea
                className="textarea"
                rows={4}
                placeholder="Click here and dictate..."
              />
            </div>

            <h3 style={{ marginBottom: 10 }}>Recent Transcriptions</h3>
            <div className="stack">
              {state.history.slice(0, 5).map((item) => (
                <div key={item.id} className="list-item">
                  <div>
                    <div className="row" style={{ marginBottom: 4 }}>
                      <span className="tag">{item.appName}</span>
                      <span className="tag">{getLanguageName(item.language)}</span>
                      <span className="tag">{item.processingMode}</span>
                      <span className="page-subtitle" style={{ margin: 0 }}>
                        {item.wpm} WPM
                      </span>
                    </div>
                    <div>{item.formattedText}</div>
                  </div>
                  <button
                    className="btn"
                    title="Copy"
                    onClick={() => void window.saywise.copyToClipboard(item.formattedText)}
                  >
                    <Copy size={14} />
                  </button>
                </div>
              ))}
              {state.history.length === 0 && (
                <div className="card page-subtitle">
                  No dictations yet. Try dictating in the sandbox above!
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Transcription History</h1>
                <p className="page-subtitle">
                  Search, copy, or reuse past voice dictations.
                </p>
              </div>
              {state.history.length > 0 && (
                <button
                  className="btn btn-danger"
                  onClick={() => void window.saywise.clearHistory()}
                >
                  <Trash2 size={14} /> Clear All
                </button>
              )}
            </div>
            {!state.settings.general.saveHistory && (
              <div className="card" style={{ marginBottom: 12 }}>
                History storage is currently disabled in Settings &rarr; History. New dictations are not saved.
              </div>
            )}
            <input
              className="input"
              style={{ marginBottom: 14 }}
              placeholder="Search transcripts, languages, or apps..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="stack">
              {filteredHistory.map((item) => (
                <div key={item.id} className="list-item">
                  <div style={{ flex: 1 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <span className="tag">{item.appName}</span>
                      <span className="tag">{getLanguageName(item.language)}</span>
                      <span className="tag">{item.processingMode}</span>
                      <span className="page-subtitle" style={{ margin: 0 }}>
                        {new Date(item.createdAt).toLocaleString()} · {item.wpm} WPM
                      </span>
                    </div>
                    <div>{item.formattedText}</div>
                    {item.rawText !== item.formattedText && (
                      <div className="page-subtitle" style={{ fontSize: 12, marginTop: 4 }}>
                        Original: {item.rawText}
                      </div>
                    )}
                  </div>
                  <div className="row">
                    <button
                      className="btn"
                      title="Copy"
                      onClick={() => void window.saywise.copyToClipboard(item.formattedText)}
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      className="btn"
                      title="Reuse & Re-format in Current Mode"
                      onClick={async () => {
                        const out = await window.saywise.reprocessHistory(
                          item.id,
                          state.settings.ai.processingMode
                        );
                        if (out) await window.saywise.copyToClipboard(out);
                      }}
                    >
                      <RefreshCw size={14} />
                    </button>
                    <button
                      className="btn btn-danger"
                      title="Delete"
                      onClick={() => void window.saywise.deleteHistory(item.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {filteredHistory.length === 0 && (
                <div className="card page-subtitle">No matching history items.</div>
              )}
            </div>
          </div>
        )}

        {tab === 'dictionary' && <DictionaryView state={state} />}
        {tab === 'snippets' && <SnippetsView state={state} />}
        {tab === 'style' && <StyleView state={state} onUpdate={updateSettings} />}
        {tab === 'scratchpad' && <ScratchpadView state={state} />}
        {tab === 'settings' && <SettingsView state={state} onUpdate={updateSettings} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<HubApp />);
