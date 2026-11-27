import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { AppCategory, SaywiseSettings, SaywiseState, StyleTone } from '../../shared/types';

export function DictionaryView({ state }: { state: SaywiseState }): React.ReactElement {
  const [word, setWord] = useState('');
  const [replacement, setReplacement] = useState('');
  const [phoneticHint, setPhoneticHint] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim()) return;
    await window.saywise.addDictionaryEntry({
      word: word.trim(),
      replacement: replacement.trim() || undefined,
      phoneticHint: phoneticHint.trim() || undefined,
      starred: true,
    });
    setWord('');
    setReplacement('');
    setPhoneticHint('');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dictionary</h1>
          <p className="page-subtitle">
            Teach Saywise custom names, acronyms, and domain-specific spellings.
          </p>
        </div>
      </div>

      <form className="card row" style={{ marginBottom: 16 }} onSubmit={(e) => void handleAdd(e)}>
        <input
          className="input"
          placeholder="Word or term (e.g., Saywise)"
          value={word}
          onChange={(e) => setWord(e.target.value)}
        />
        <input
          className="input"
          placeholder="Optional replacement"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
        />
        <input
          className="input"
          placeholder="Phonetic hint (e.g., say wise)"
          value={phoneticHint}
          onChange={(e) => setPhoneticHint(e.target.value)}
        />
        <button className="btn btn-primary" type="submit">
          <Plus size={15} /> Add
        </button>
      </form>

      <div className="stack">
        {state.dictionary.map((entry) => (
          <div key={entry.id} className="list-item">
            <div>
              <strong>{entry.word}</strong>
              {entry.replacement && <span className="tag" style={{ marginLeft: 8 }}>→ {entry.replacement}</span>}
              {entry.phoneticHint && (
                <div className="page-subtitle">Phonetic hint: “{entry.phoneticHint}”</div>
              )}
            </div>
            <button
              className="btn btn-danger"
              onClick={() => void window.saywise.deleteDictionaryEntry(entry.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SnippetsView({ state }: { state: SaywiseState }): React.ReactElement {
  const [trigger, setTrigger] = useState('');
  const [expansion, setExpansion] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trigger.trim() || !expansion.trim()) return;
    await window.saywise.addSnippet({
      trigger: trigger.trim(),
      expansion: expansion.trim(),
    });
    setTrigger('');
    setExpansion('');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Snippets</h1>
          <p className="page-subtitle">
            Expand spoken trigger phrases into full text, links, or templates automatically.
          </p>
        </div>
      </div>

      <form className="card stack" style={{ marginBottom: 16 }} onSubmit={(e) => void handleAdd(e)}>
        <div className="field-grid">
          <input
            className="input"
            placeholder="Voice trigger (e.g., my email)"
            value={trigger}
            onChange={(e) => setTrigger(e.target.value)}
          />
          <input
            className="input"
            placeholder="Expanded text (e.g., hello@saywise.app)"
            value={expansion}
            onChange={(e) => setExpansion(e.target.value)}
          />
        </div>
        <div>
          <button className="btn btn-primary" type="submit">
            <Plus size={15} /> Add Snippet
          </button>
        </div>
      </form>

      <div className="stack">
        {state.snippets.map((s) => (
          <div key={s.id} className="list-item">
            <div>
              <strong>“{s.trigger}”</strong>
              <div className="page-subtitle">Expands to: {s.expansion}</div>
            </div>
            <button
              className="btn btn-danger"
              onClick={() => void window.saywise.deleteSnippet(s.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const CATEGORIES: Array<{ key: AppCategory; label: string; desc: string }> = [
  { key: 'email', label: 'Email', desc: 'Outlook, Gmail, Thunderbird' },
  { key: 'chat', label: 'Messaging & Chat', desc: 'Slack, Discord, Teams, WhatsApp' },
  { key: 'code', label: 'Code & Terminal', desc: 'VS Code, Cursor, Windows Terminal' },
  { key: 'browser', label: 'Browser', desc: 'Chrome, Edge, Brave, Arc' },
  { key: 'other', label: 'Other Apps', desc: 'Notes, Docs, general text fields' },
];

const TONES: Array<{ value: StyleTone; label: string }> = [
  { value: 'very_casual', label: 'Very Casual' },
  { value: 'casual', label: 'Casual' },
  { value: 'formal', label: 'Formal' },
  { value: 'excited', label: 'Excited' },
  { value: 'literal', label: 'Literal / Technical' },
];

export function StyleView({
  state,
  onUpdate,
}: {
  state: SaywiseState;
  onUpdate: (partial: Partial<SaywiseSettings>) => Promise<void>;
}): React.ReactElement {
  const { styles } = state.settings;
  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Style & Formatting</h1>
          <p className="page-subtitle">
            Customize how Saywise formats your speech depending on the active application.
          </p>
        </div>
      </div>

      <div className="card stack" style={{ marginBottom: 16 }}>
        <div className="toggle-row">
          <div>
            <strong>Remove filler words</strong>
            <div className="page-subtitle">Automatically strip “um”, “uh”, “you know”</div>
          </div>
          <input
            type="checkbox"
            checked={styles.removeFillerWords}
            onChange={(e) =>
              void onUpdate({ styles: { ...styles, removeFillerWords: e.target.checked } })
            }
          />
        </div>
        <div className="toggle-row">
          <div>
            <strong>Smart formatting & punctuation</strong>
            <div className="page-subtitle">Punctuate sentences and format spoken lists</div>
          </div>
          <input
            type="checkbox"
            checked={styles.smartFormatting}
            onChange={(e) =>
              void onUpdate({ styles: { ...styles, smartFormatting: e.target.checked } })
            }
          />
        </div>
        <div className="toggle-row">
          <div>
            <strong>Auto-capitalize sentences</strong>
            <div className="page-subtitle">Capitalize sentence starts automatically</div>
          </div>
          <input
            type="checkbox"
            checked={styles.autoCapitalize}
            onChange={(e) =>
              void onUpdate({ styles: { ...styles, autoCapitalize: e.target.checked } })
            }
          />
        </div>
      </div>

      <div className="card stack">
        {CATEGORIES.map((cat) => (
          <div key={cat.key} className="toggle-row">
            <div>
              <strong>{cat.label}</strong>
              <div className="page-subtitle">{cat.desc}</div>
            </div>
            <select
              className="select"
              style={{ width: 190 }}
              value={styles[cat.key]}
              onChange={(e) =>
                void onUpdate({
                  styles: { ...styles, [cat.key]: e.target.value as StyleTone },
                })
              }
            >
              {TONES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ScratchpadView({ state }: { state: SaywiseState }): React.ReactElement {
  const [selectedId, setSelectedId] = useState<string>(state.notes[0]?.id ?? '');
  const activeNote = state.notes.find((n) => n.id === selectedId) ?? state.notes[0];
  const [title, setTitle] = useState(activeNote?.title ?? 'Untitled Note');
  const [content, setContent] = useState(activeNote?.content ?? '');
  const [polishing, setPolishing] = useState(false);

  useEffect(() => {
    if (activeNote) {
      setSelectedId(activeNote.id);
      setTitle(activeNote.title);
      setContent(activeNote.content);
    }
  }, [activeNote?.id]);

  const handleNew = async () => {
    const created = await window.saywise.saveNote({ title: 'Untitled Note', content: '' });
    setSelectedId(created.id);
    setTitle(created.title);
    setContent(created.content);
  };

  const handleSave = async () => {
    await window.saywise.saveNote({ id: activeNote?.id, title, content });
  };

  const handlePolish = async () => {
    if (!content.trim()) return;
    setPolishing(true);
    try {
      const polished = await window.saywise.polishNote(content);
      setContent(polished);
      await window.saywise.saveNote({ id: activeNote?.id, title, content: polished });
    } finally {
      setPolishing(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Scratchpad</h1>
          <p className="page-subtitle">Quick voice notes with instant AI cleanup.</p>
        </div>
        <button className="btn btn-primary" onClick={() => void handleNew()}>
          <Plus size={15} /> New Note
        </button>
      </div>

      <div className="scratchpad-grid">
        <div className="card stack" style={{ overflowY: 'auto' }}>
          {state.notes.map((n) => (
            <div
              key={n.id}
              onClick={() => {
                setSelectedId(n.id);
                setTitle(n.title);
                setContent(n.content);
              }}
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                cursor: 'pointer',
                background: n.id === activeNote?.id ? 'var(--accent-soft)' : 'var(--bg-muted)',
              }}
            >
              <strong style={{ fontSize: 13.5 }}>{n.title || 'Untitled'}</strong>
              <div className="page-subtitle" style={{ fontSize: 12 }}>
                {n.content.slice(0, 48) || 'Empty note'}
              </div>
            </div>
          ))}
        </div>

        <div className="card stack">
          <div className="row">
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
            />
            <button className="btn" onClick={() => void handleSave()}>
              Save
            </button>
            <button
              className="btn btn-primary"
              disabled={polishing}
              onClick={() => void handlePolish()}
            >
              <Sparkles size={13} /> {polishing ? 'Polishing...' : 'Polish'}
            </button>
            {activeNote && (
              <button
                className="btn btn-danger"
                onClick={() => void window.saywise.deleteNote(activeNote.id)}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
          <textarea
            className="textarea"
            style={{ flex: 1, resize: 'none', lineHeight: 1.6 }}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Start typing or dictate here..."
          />
        </div>
      </div>
    </div>
  );
}
