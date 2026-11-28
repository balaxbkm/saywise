import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';
import { isSupportedLanguageCode } from '../shared/languages';
import {
  DictionaryEntry,
  SaywiseSettings,
  SaywiseStats,
  ScratchpadNote,
  SnippetEntry,
  TranscriptRecord,
} from '../shared/types';

export interface PersistedData {
  version: number;
  settings: SaywiseSettings;
  history: TranscriptRecord[];
  dictionary: DictionaryEntry[];
  snippets: SnippetEntry[];
  notes: ScratchpadNote[];
}

export const DEFAULT_SETTINGS: SaywiseSettings = {
  general: {
    launchAtLogin: true,
    minimizeToTray: true,
    showFloatingPillWhenIdle: true,
    floatingWidgetAlwaysOnTop: true,
    autoInsert: true,
    preserveClipboard: true,
    insertionMethod: 'clipboard_paste',
    saveHistory: true,
    autoSwitchProcessingMode: true,
    recordingMode: 'push_to_talk',
    autoAddCorrections: true,
    theme: 'dark',
    userName: 'User',
  },
  shortcuts: {
    pushToTalk: 'Control+Space',
    handsFreeToggle: 'Control+Shift+Space',
    commandMode: 'Alt+Shift+Space',
    scratchpad: 'Control+Alt+N',
  },
  audio: {
    selectedDeviceId: 'default',
    selectedDeviceLabel: 'System Default Microphone',
    muteSystemAudio: false,
    soundEffects: true,
    silenceThreshold: 0.015,
    microphonePermission: 'prompt',
  },
  ai: {
    asrProvider: 'local_whisper',
    localWhisperModel: 'small',
    asrApiKey: '',
    asrBaseUrl: '',
    asrModel: '',
    llmProvider: 'local_rules',
    llmApiKey: '',
    llmBaseUrl: '',
    llmModel: '',
    language: 'auto',
    preferredLanguage: 'en',
    mixedLanguageMode: true,
    translateToEnglish: false,
    processingMode: 'clean',
    aiProcessingEnabled: true,
    customPrompt: '',
  },
  styles: {
    email: 'formal',
    chat: 'casual',
    code: 'literal',
    browser: 'casual',
    other: 'casual',
    removeFillerWords: true,
    smartFormatting: true,
    autoCapitalize: true,
  },
};

function createDefaultData(): PersistedData {
  const now = new Date().toISOString();
  return {
    version: 2,
    settings: structuredClone(DEFAULT_SETTINGS),
    history: [],
    dictionary: [
      {
        id: 'dict-1',
        word: 'Saywise',
        phoneticHint: 'say wise',
        starred: true,
        createdAt: now,
      },
    ],
    snippets: [
      {
        id: 'snip-1',
        trigger: 'my email',
        expansion: 'hello@saywise.app',
        description: 'Quickly insert your email address',
        createdAt: now,
      },
      {
        id: 'snip-2',
        trigger: 'calendly link',
        expansion: 'https://cal.com/your-name/30min',
        description: 'Share your scheduling link',
        createdAt: now,
      },
    ],
    notes: [
      {
        id: 'note-welcome',
        title: 'Welcome to Saywise Scratchpad',
        content:
          'Use the Scratchpad to dictate quick ideas, meeting notes, or drafts. Click "Polish with AI" to clean up formatting and structure.',
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

let sqlPromise: Promise<SqlJsStatic> | null = null;
function getSql(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({
      locateFile: (file: string) => {
        const resolved = require.resolve(`sql.js/dist/${file}`);
        return resolved.replace('app.asar', 'app.asar.unpacked');
      },
    });
  }
  return sqlPromise;
}

/**
 * Strips API keys before persisting settings to SQLite so credentials are never stored in plaintext.
 */
function sanitizeSettingsForDisk(settings: SaywiseSettings): SaywiseSettings {
  return {
    ...settings,
    ai: {
      ...settings.ai,
      asrApiKey: '',
      llmApiKey: '',
    },
  };
}

function mergeSettings(parsed?: Partial<SaywiseSettings>): SaywiseSettings {
  const defaults = createDefaultData().settings;
  const mergedAi = { ...defaults.ai, ...parsed?.ai };
  if (mergedAi.language !== 'auto' && !isSupportedLanguageCode(mergedAi.language)) {
    mergedAi.language = 'auto';
  }
  if (!isSupportedLanguageCode(mergedAi.preferredLanguage)) {
    mergedAi.preferredLanguage = 'en';
  }
  return {
    general: { ...defaults.general, ...parsed?.general },
    shortcuts: { ...defaults.shortcuts, ...parsed?.shortcuts },
    audio: { ...defaults.audio, ...parsed?.audio },
    ai: mergedAi,
    styles: { ...defaults.styles, ...parsed?.styles },
  };
}

/**
 * SQLite-backed persistence layer (via sql.js) for Saywise.
 * Automatically migrates legacy saywise-data.json if found.
 */
export class SaywiseStore {
  private dbPath: string;
  private legacyJsonPath: string;
  private db: Database | null = null;
  private data: PersistedData;

  constructor(private readonly userDataDir: string) {
    this.dbPath = path.join(userDataDir, 'saywise.sqlite');
    this.legacyJsonPath = path.join(userDataDir, 'saywise-data.json');
    this.data = createDefaultData();
  }

  async init(): Promise<void> {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    const SQL = await getSql();

    if (fs.existsSync(this.dbPath)) {
      const fileBuffer = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileBuffer);
    } else {
      this.db = new SQL.Database();
    }

    this.ensureSchema();

    if (this.hasExistingRows()) {
      this.loadFromDb();
    } else if (fs.existsSync(this.legacyJsonPath)) {
      this.migrateFromLegacyJson();
      this.persistAllToDb();
    } else {
      this.data = createDefaultData();
      this.persistAllToDb();
    }
  }

  private ensureSchema(): void {
    if (!this.db) return;
    this.db.run(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL,
        raw_text TEXT NOT NULL,
        formatted_text TEXT NOT NULL,
        mode TEXT NOT NULL,
        processing_mode TEXT NOT NULL,
        language TEXT NOT NULL,
        app_name TEXT NOT NULL,
        app_category TEXT NOT NULL,
        word_count INTEGER NOT NULL,
        wpm INTEGER NOT NULL,
        provider TEXT NOT NULL,
        inserted_into_app INTEGER NOT NULL,
        error TEXT
      );
      CREATE TABLE IF NOT EXISTS dictionary (
        id TEXT PRIMARY KEY,
        word TEXT NOT NULL,
        replacement TEXT,
        phonetic_hint TEXT,
        starred INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS snippets (
        id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        expansion TEXT NOT NULL,
        description TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private hasExistingRows(): boolean {
    if (!this.db) return false;
    const res = this.db.exec('SELECT COUNT(*) FROM settings');
    const count = Number(res[0]?.values?.[0]?.[0] ?? 0);
    return count > 0;
  }

  private migrateFromLegacyJson(): void {
    try {
      const raw = fs.readFileSync(this.legacyJsonPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      const defaults = createDefaultData();
      this.data = {
        version: 2,
        settings: mergeSettings(parsed.settings),
        history: Array.isArray(parsed.history)
          ? parsed.history.map((h) => ({
              ...h,
              processingMode: h.processingMode ?? 'clean',
              language: h.language ?? 'en',
            }))
          : defaults.history,
        dictionary: Array.isArray(parsed.dictionary) ? parsed.dictionary : defaults.dictionary,
        snippets: Array.isArray(parsed.snippets) ? parsed.snippets : defaults.snippets,
        notes: Array.isArray(parsed.notes) ? parsed.notes : defaults.notes,
      };
    } catch {
      this.data = createDefaultData();
    }
  }

  private loadFromDb(): void {
    if (!this.db) return;
    const defaults = createDefaultData();

    const settingsRes = this.db.exec('SELECT json FROM settings WHERE id = 1');
    const settingsJson = settingsRes[0]?.values?.[0]?.[0];
    const parsedSettings =
      typeof settingsJson === 'string' ? (JSON.parse(settingsJson) as Partial<SaywiseSettings>) : undefined;

    const historyRes = this.db.exec(
      `SELECT id, created_at, duration_ms, raw_text, formatted_text, mode, processing_mode, language,
              app_name, app_category, word_count, wpm, provider, inserted_into_app, error
       FROM history ORDER BY created_at DESC LIMIT 500`
    );
    const history: TranscriptRecord[] = (historyRes[0]?.values ?? []).map((row) => ({
      id: String(row[0]),
      createdAt: String(row[1]),
      durationMs: Number(row[2]),
      rawText: String(row[3]),
      formattedText: String(row[4]),
      mode: row[5] as TranscriptRecord['mode'],
      processingMode: (row[6] as TranscriptRecord['processingMode']) ?? 'clean',
      language: (row[7] as TranscriptRecord['language']) ?? 'en',
      appName: String(row[8]),
      appCategory: row[9] as TranscriptRecord['appCategory'],
      wordCount: Number(row[10]),
      wpm: Number(row[11]),
      provider: String(row[12]),
      insertedIntoApp: Number(row[13]) === 1,
      error: row[14] ? String(row[14]) : undefined,
    }));

    const dictRes = this.db.exec(
      'SELECT id, word, replacement, phonetic_hint, starred, created_at FROM dictionary ORDER BY created_at DESC'
    );
    const dictionary: DictionaryEntry[] = (dictRes[0]?.values ?? []).map((row) => ({
      id: String(row[0]),
      word: String(row[1]),
      replacement: row[2] ? String(row[2]) : undefined,
      phoneticHint: row[3] ? String(row[3]) : undefined,
      starred: Number(row[4]) === 1,
      createdAt: String(row[5]),
    }));

    const snipRes = this.db.exec(
      'SELECT id, trigger, expansion, description, created_at FROM snippets ORDER BY created_at DESC'
    );
    const snippets: SnippetEntry[] = (snipRes[0]?.values ?? []).map((row) => ({
      id: String(row[0]),
      trigger: String(row[1]),
      expansion: String(row[2]),
      description: row[3] ? String(row[3]) : undefined,
      createdAt: String(row[4]),
    }));

    const notesRes = this.db.exec(
      'SELECT id, title, content, created_at, updated_at FROM notes ORDER BY updated_at DESC'
    );
    const notes: ScratchpadNote[] = (notesRes[0]?.values ?? []).map((row) => ({
      id: String(row[0]),
      title: String(row[1]),
      content: String(row[2]),
      createdAt: String(row[3]),
      updatedAt: String(row[4]),
    }));

    this.data = {
      version: 2,
      settings: mergeSettings(parsedSettings),
      history: history ?? defaults.history,
      dictionary: dictionary ?? defaults.dictionary,
      snippets: snippets ?? defaults.snippets,
      notes: notes ?? defaults.notes,
    };
  }

  private flushDb(): void {
    if (!this.db) return;
    try {
      const exported = this.db.export();
      const tmp = `${this.dbPath}.tmp`;
      fs.writeFileSync(tmp, Buffer.from(exported));
      fs.renameSync(tmp, this.dbPath);
    } catch (err) {
      console.error('[SaywiseStore] Failed to write SQLite database:', err);
    }
  }

  private persistSettings(): void {
    if (!this.db) return;
    const clean = sanitizeSettingsForDisk(this.data.settings);
    this.db.run('INSERT OR REPLACE INTO settings (id, json) VALUES (1, ?)', [JSON.stringify(clean)]);
    this.flushDb();
  }

  private persistAllToDb(): void {
    if (!this.db) return;
    this.db.run('DELETE FROM settings; DELETE FROM history; DELETE FROM dictionary; DELETE FROM snippets; DELETE FROM notes;');
    const clean = sanitizeSettingsForDisk(this.data.settings);
    this.db.run('INSERT INTO settings (id, json) VALUES (1, ?)', [JSON.stringify(clean)]);

    for (const h of this.data.history) {
      this.db.run(
        `INSERT INTO history (id, created_at, duration_ms, raw_text, formatted_text, mode, processing_mode, language,
          app_name, app_category, word_count, wpm, provider, inserted_into_app, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          h.id,
          h.createdAt,
          h.durationMs,
          h.rawText,
          h.formattedText,
          h.mode,
          h.processingMode,
          h.language,
          h.appName,
          h.appCategory,
          h.wordCount,
          h.wpm,
          h.provider,
          h.insertedIntoApp ? 1 : 0,
          h.error ?? null,
        ]
      );
    }
    for (const d of this.data.dictionary) {
      this.db.run(
        'INSERT INTO dictionary (id, word, replacement, phonetic_hint, starred, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [d.id, d.word, d.replacement ?? null, d.phoneticHint ?? null, d.starred ? 1 : 0, d.createdAt]
      );
    }
    for (const s of this.data.snippets) {
      this.db.run(
        'INSERT INTO snippets (id, trigger, expansion, description, created_at) VALUES (?, ?, ?, ?, ?)',
        [s.id, s.trigger, s.expansion, s.description ?? null, s.createdAt]
      );
    }
    for (const n of this.data.notes) {
      this.db.run(
        'INSERT INTO notes (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [n.id, n.title, n.content, n.createdAt, n.updatedAt]
      );
    }
    this.flushDb();
  }

  getSnapshot(): PersistedData & { stats: SaywiseStats } {
    return {
      ...this.data,
      stats: this.computeStats(),
    };
  }

  computeStats(): SaywiseStats {
    const valid = this.data.history.filter((h) => h.wordCount > 0 && !h.error);
    const totalWords = valid.reduce((acc, h) => acc + h.wordCount, 0);
    const totalDictations = valid.length;
    const totalMinutes = valid.reduce((acc, h) => acc + Math.max(h.durationMs, 1000) / 60000, 0);
    const averageWpm = totalMinutes > 0 ? Math.round(totalWords / totalMinutes) : 0;
    const typingMinutes = totalWords / 40;
    const timeSavedMinutes = Math.max(0, Math.round(typingMinutes - totalMinutes));
    return {
      totalWords,
      totalDictations,
      averageWpm,
      timeSavedMinutes,
    };
  }

  /**
   * Updates settings in memory and persists non-secret settings to SQLite.
   */
  updateSettings(partial: Partial<SaywiseSettings>): SaywiseSettings {
    this.data.settings = {
      general: { ...this.data.settings.general, ...partial.general },
      shortcuts: { ...this.data.settings.shortcuts, ...partial.shortcuts },
      audio: { ...this.data.settings.audio, ...partial.audio },
      ai: { ...this.data.settings.ai, ...partial.ai },
      styles: { ...this.data.settings.styles, ...partial.styles },
    };
    this.persistSettings();
    return this.data.settings;
  }

  setRuntimeApiKeys(asrApiKey: string, llmApiKey: string): void {
    this.data.settings.ai.asrApiKey = asrApiKey;
    this.data.settings.ai.llmApiKey = llmApiKey;
  }

  addHistory(record: TranscriptRecord): void {
    this.data.history.unshift(record);
    if (this.data.history.length > 500) {
      this.data.history = this.data.history.slice(0, 500);
    }
    if (this.db) {
      this.db.run(
        `INSERT OR REPLACE INTO history (id, created_at, duration_ms, raw_text, formatted_text, mode, processing_mode, language,
          app_name, app_category, word_count, wpm, provider, inserted_into_app, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id,
          record.createdAt,
          record.durationMs,
          record.rawText,
          record.formattedText,
          record.mode,
          record.processingMode,
          record.language,
          record.appName,
          record.appCategory,
          record.wordCount,
          record.wpm,
          record.provider,
          record.insertedIntoApp ? 1 : 0,
          record.error ?? null,
        ]
      );
      this.flushDb();
    }
  }

  deleteHistory(id: string): void {
    this.data.history = this.data.history.filter((h) => h.id !== id);
    this.db?.run('DELETE FROM history WHERE id = ?', [id]);
    this.flushDb();
  }

  clearHistory(): void {
    this.data.history = [];
    this.db?.run('DELETE FROM history');
    this.flushDb();
  }

  addDictionaryEntry(entry: Omit<DictionaryEntry, 'id' | 'createdAt'>): DictionaryEntry {
    const created: DictionaryEntry = {
      ...entry,
      id: `dict-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    this.data.dictionary.unshift(created);
    this.db?.run(
      'INSERT INTO dictionary (id, word, replacement, phonetic_hint, starred, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        created.id,
        created.word,
        created.replacement ?? null,
        created.phoneticHint ?? null,
        created.starred ? 1 : 0,
        created.createdAt,
      ]
    );
    this.flushDb();
    return created;
  }

  deleteDictionaryEntry(id: string): void {
    this.data.dictionary = this.data.dictionary.filter((d) => d.id !== id);
    this.db?.run('DELETE FROM dictionary WHERE id = ?', [id]);
    this.flushDb();
  }

  addSnippet(entry: Omit<SnippetEntry, 'id' | 'createdAt'>): SnippetEntry {
    const created: SnippetEntry = {
      ...entry,
      id: `snip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    this.data.snippets.unshift(created);
    this.db?.run(
      'INSERT INTO snippets (id, trigger, expansion, description, created_at) VALUES (?, ?, ?, ?, ?)',
      [created.id, created.trigger, created.expansion, created.description ?? null, created.createdAt]
    );
    this.flushDb();
    return created;
  }

  deleteSnippet(id: string): void {
    this.data.snippets = this.data.snippets.filter((s) => s.id !== id);
    this.db?.run('DELETE FROM snippets WHERE id = ?', [id]);
    this.flushDb();
  }

  saveNote(note: Partial<ScratchpadNote> & { title: string; content: string }): ScratchpadNote {
    const now = new Date().toISOString();
    if (note.id) {
      const idx = this.data.notes.findIndex((n) => n.id === note.id);
      if (idx !== -1) {
        this.data.notes[idx] = {
          ...this.data.notes[idx],
          title: note.title,
          content: note.content,
          updatedAt: now,
        };
        this.db?.run('UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ?', [
          note.title,
          note.content,
          now,
          note.id,
        ]);
        this.flushDb();
        return this.data.notes[idx];
      }
    }
    const created: ScratchpadNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: note.title,
      content: note.content,
      createdAt: now,
      updatedAt: now,
    };
    this.data.notes.unshift(created);
    this.db?.run('INSERT INTO notes (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [
      created.id,
      created.title,
      created.content,
      created.createdAt,
      created.updatedAt,
    ]);
    this.flushDb();
    return created;
  }

  deleteNote(id: string): void {
    this.data.notes = this.data.notes.filter((n) => n.id !== id);
    this.db?.run('DELETE FROM notes WHERE id = ?', [id]);
    this.flushDb();
  }
}
