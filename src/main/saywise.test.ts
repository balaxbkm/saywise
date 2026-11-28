import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  detectLanguageFromText,
  normalizeLanguageCode,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
} from '../shared/languages';
import { DEFAULT_SETTINGS, SaywiseStore } from './store';
import { ASR_PROVIDER_DEFAULTS, LLM_PROVIDER_DEFAULTS } from '../shared/types';
import {
  buildWhisperCliArgs,
  LOCAL_WHISPER_MODELS,
  MAX_WHISPER_TIMEOUT_MS,
  resolveWhisperModelPath,
} from './localWhisper';
import { filterOffensiveWords } from './profanityFilter';
import {
  applyLocalCleanup,
  listOllamaModels,
  MAX_TRANSCRIPTION_TIMEOUT_MS,
  transcribeAudio,
  transformText,
} from './textPipeline';
import { acceleratorToWin32Vks } from './winHelper';

describe('English Language Support', () => {
  it('supports only English', () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(1);
    expect(SUPPORTED_LANGUAGE_CODES).toEqual(['en']);
    expect(detectLanguageFromText('Hello, this is a Windows desktop voice test.', 'en')).toBe('en');
  });

  it('normalizes English language names and ISO codes and rejects removed languages', () => {
    expect(normalizeLanguageCode('English')).toBe('en');
    expect(normalizeLanguageCode('en-US')).toBe('en');
    expect(normalizeLanguageCode('Hindi')).toBeNull();
    expect(normalizeLanguageCode('Tamil')).toBeNull();
    expect(normalizeLanguageCode('ta-IN')).toBeNull();
    expect(normalizeLanguageCode('unknown-lang')).toBeNull();
  });
});

describe('AI Processing Modes & Technical Vocabulary', () => {
  it('preserves technical identifiers and bypasses AI when disabled', async () => {
    const raw = 'um update getUserProfile API endpoint and call fetchWithRetry';
    const disabled = await transformText({
      rawText: raw,
      mode: 'dictation',
      activeApp: { processName: 'Code', windowTitle: 'main.ts', category: 'code' },
      ai: { ...DEFAULT_SETTINGS.ai, aiProcessingEnabled: false },
      styles: DEFAULT_SETTINGS.styles,
      dictionary: [],
      snippets: [],
    });
    expect(disabled).toBe(raw);

    const natural = applyLocalCleanup(
      'um hello world',
      DEFAULT_SETTINGS.styles,
      [],
      [],
      'natural'
    );
    expect(natural).toBe('um hello world');
  });

  it('blocks offensive words in English and defaults to dark theme', () => {
    expect(DEFAULT_SETTINGS.general.theme).toBe('dark');
    expect(filterOffensiveWords('Hello fuck world')).toBe('Hello *** world');
    expect(filterOffensiveWords('Normal clean sentence')).toBe('Normal clean sentence');
  });
});

describe('SQLite Persistence & Security', () => {
  it('persists settings and history in SQLite while stripping API keys', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saywise-test-'));
    try {
      const store = new SaywiseStore(tmpDir);
      await store.init();

      store.updateSettings({
        ai: {
          ...DEFAULT_SETTINGS.ai,
          asrProvider: 'groq',
          asrApiKey: 'gsk_secret_should_not_persist',
          llmApiKey: 'sk_secret_should_not_persist',
          language: 'en',
        },
      });

      store.addHistory({
        id: 'h1',
        createdAt: new Date().toISOString(),
        durationMs: 3000,
        rawText: 'hello world',
        formattedText: 'Hello world.',
        mode: 'dictation',
        processingMode: 'clean',
        language: 'en',
        appName: 'notepad',
        appCategory: 'other',
        wordCount: 2,
        wpm: 40,
        provider: 'groq/local_rules',
        insertedIntoApp: true,
      });

      const reloaded = new SaywiseStore(tmpDir);
      await reloaded.init();
      const snap = reloaded.getSnapshot();

      expect(fs.existsSync(path.join(tmpDir, 'saywise.sqlite'))).toBe(true);
      expect(snap.settings.ai.asrProvider).toBe('groq');
      expect(snap.settings.ai.language).toBe('en');
      expect(snap.settings.ai.asrApiKey).toBe('');
      expect(snap.settings.ai.llmApiKey).toBe('');
      expect(snap.history).toHaveLength(1);
      expect(snap.history[0].language).toBe('en');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Global Shortcuts & API Error Handling', () => {
  it('maps Electron shortcut accelerators to Win32 virtual keys', () => {
    expect(acceleratorToWin32Vks('Control+Space')).toEqual([0x11, 0x20]);
    expect(acceleratorToWin32Vks('Control+Shift+Space')).toEqual([0x11, 0x10, 0x20]);
    expect(acceleratorToWin32Vks('Alt+Shift+Space')).toEqual([0x12, 0x10, 0x20]);
  });

  it('fails clearly when API key is missing for cloud ASR', async () => {
    await expect(
      transcribeAudio({
        audioBuffer: Buffer.from('test'),
        mimeType: 'audio/webm',
        ai: { ...DEFAULT_SETTINGS.ai, asrProvider: 'openai', asrApiKey: '' },
        dictionary: [],
      })
    ).rejects.toThrow(/API key is missing/i);
  });

  it('retries transient 500 errors and surfaces clear error message', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('Server Error', { status: 500 }));
    try {
      await expect(
        transcribeAudio({
          audioBuffer: Buffer.from('test'),
          mimeType: 'audio/webm',
          ai: { ...DEFAULT_SETTINGS.ai, asrProvider: 'openai', asrApiKey: 'sk-test' },
          dictionary: [],
        })
      ).rejects.toThrow(/HTTP 500/);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('lists local Ollama models and transforms text with Ollama without an API key', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith('/api/tags')) {
          return new Response(
            JSON.stringify({ models: [{ name: 'llama3.2' }, { name: 'qwen2.5:7b' }] }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Clean Ollama output.' } }] }),
          { status: 200 }
        );
      });
    try {
      const models = await listOllamaModels();
      expect(models).toEqual(['llama3.2', 'qwen2.5:7b']);

      const out = await transformText({
        rawText: 'um clean ollama output',
        mode: 'dictation',
        activeApp: { processName: 'notepad', windowTitle: '', category: 'other' },
        ai: { ...DEFAULT_SETTINGS.ai, llmProvider: 'ollama', llmApiKey: '', llmModel: 'llama3.2' },
        styles: DEFAULT_SETTINGS.styles,
        dictionary: [],
        snippets: [],
      });
      expect(out).toBe('Clean Ollama output.');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('gracefully falls back to local cleanup when Ollama is offline', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('fetch failed'));
    try {
      const out = await transformText({
        rawText: 'um hello everyone uh this is working offline',
        mode: 'dictation',
        activeApp: { processName: 'notepad', windowTitle: '', category: 'other' },
        ai: { ...DEFAULT_SETTINGS.ai, llmProvider: 'ollama', llmApiKey: '', llmModel: 'llama3.2' },
        styles: DEFAULT_SETTINGS.styles,
        dictionary: [],
        snippets: [],
      });
      expect(out).toBe('Hello everyone this is working offline.');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('defaults microphonePermission to prompt and persists updates', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'saywise-mic-test-'));
    const store = new SaywiseStore(tmpDir);
    await store.init();
    expect(store.getSnapshot().settings.audio.microphonePermission).toBe('prompt');

    await store.updateSettings({
      audio: { ...store.getSnapshot().settings.audio, microphonePermission: 'granted' },
    });
    expect(store.getSnapshot().settings.audio.microphonePermission).toBe('granted');

    await store.updateSettings({
      audio: { ...store.getSnapshot().settings.audio, microphonePermission: 'denied' },
    });
    expect(store.getSnapshot().settings.audio.microphonePermission).toBe('denied');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('provides larger local Whisper models and falls back to tiny if not downloaded', () => {
    const ids = LOCAL_WHISPER_MODELS.map((m) => m.id);
    expect(ids).toContain('small');
    expect(ids).toContain('large-v3-turbo');
    const resolved = resolveWhisperModelPath('small', os.tmpdir());
    expect(resolved.endsWith('ggml-tiny.bin')).toBe(true);
  });

  it('uses greedy decoding (-bs 1 -bo 1) and explicit CPU threads for larger Whisper models', () => {
    const largeArgs = buildWhisperCliArgs({
      modelPath: 'ggml-large-v3-turbo.bin',
      wavPath: 'in.wav',
      tmpBase: 'out',
      ai: { ...DEFAULT_SETTINGS.ai, localWhisperModel: 'large-v3-turbo', language: 'en', translateToEnglish: false },
      threads: 8,
    });
    expect(largeArgs).toContain('-t');
    expect(largeArgs[largeArgs.indexOf('-t') + 1]).toBe('8');
    expect(largeArgs[largeArgs.indexOf('-bs') + 1]).toBe('1');
    expect(largeArgs[largeArgs.indexOf('-bo') + 1]).toBe('1');
    expect(largeArgs[largeArgs.indexOf('-l') + 1]).toBe('en');
    expect(largeArgs).not.toContain('-tr');

    const tinyArgs = buildWhisperCliArgs({
      modelPath: 'ggml-tiny.bin',
      wavPath: 'in.wav',
      tmpBase: 'out',
      ai: { ...DEFAULT_SETTINGS.ai, localWhisperModel: 'tiny', language: 'en', translateToEnglish: false },
      threads: 6,
    });
    expect(tinyArgs[tinyArgs.indexOf('-bs') + 1]).toBe('2');
    expect(tinyArgs[tinyArgs.indexOf('-bo') + 1]).toBe('2');
    expect(tinyArgs[tinyArgs.indexOf('-l') + 1]).toBe('en');
    expect(tinyArgs).not.toContain('-tr');
  });

  it('defaults to Built-in Offline Whisper ASR and Local Rule-Based Cleanup LLM without API keys', async () => {
    expect(DEFAULT_SETTINGS.ai.asrProvider).toBe('local_whisper');
    expect(DEFAULT_SETTINGS.ai.localWhisperModel).toBe('tiny');
    expect(DEFAULT_SETTINGS.ai.asrModel).toBe('');
    expect(DEFAULT_SETTINGS.ai.asrBaseUrl).toBe('');
    expect(DEFAULT_SETTINGS.ai.llmProvider).toBe('local_rules');
    expect(DEFAULT_SETTINGS.ai.llmModel).toBe('');
    expect(DEFAULT_SETTINGS.ai.llmBaseUrl).toBe('');
    expect(DEFAULT_SETTINGS.ai.language).toBe('en');

    const cleaned = await transformText({
      rawText: 'um hello saywise team today',
      mode: 'dictation',
      activeApp: { processName: 'notepad', windowTitle: '', category: 'other' },
      ai: DEFAULT_SETTINGS.ai,
      styles: DEFAULT_SETTINGS.styles,
      dictionary: [{ id: 'd1', word: 'Saywise', starred: true, createdAt: '2026-01-01T00:00:00Z' }],
      snippets: [],
      detectedLanguage: 'en',
    });
    expect(cleaned).toBe('Hello Saywise team today.');
  });

  it('exposes automatic model, baseUrl, and field visibility presets for every ASR and LLM provider', () => {
    expect(ASR_PROVIDER_DEFAULTS.local_whisper).toEqual({
      model: '',
      baseUrl: '',
      needsApiKey: false,
      showModel: false,
      showBaseUrl: false,
    });
    expect(ASR_PROVIDER_DEFAULTS.groq).toEqual({
      model: 'whisper-large-v3-turbo',
      baseUrl: 'https://api.groq.com/openai/v1',
      needsApiKey: true,
      showModel: true,
      showBaseUrl: true,
    });
    expect(ASR_PROVIDER_DEFAULTS.gemini.showBaseUrl).toBe(false);
    expect(ASR_PROVIDER_DEFAULTS.gemini.model).toBe('gemini-2.5-flash');
    expect(LLM_PROVIDER_DEFAULTS.local_rules.needsApiKey).toBe(false);
    expect(LLM_PROVIDER_DEFAULTS.local_rules.showModel).toBe(false);
    expect(LLM_PROVIDER_DEFAULTS.ollama.needsApiKey).toBe(false);
    expect(LLM_PROVIDER_DEFAULTS.ollama.model).toBe('llama3.2');
    expect(LLM_PROVIDER_DEFAULTS.groq.model).toBe('llama-3.3-70b-versatile');
    expect(LLM_PROVIDER_DEFAULTS.groq.baseUrl).toBe('https://api.groq.com/openai/v1');
  });

  it('supports Groq Whisper Ultra-Fast ASR and Groq LLM for English with dictionary hints', async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, body: init?.body });
      if (url.includes('/audio/transcriptions')) {
        return new Response(
          JSON.stringify({ text: 'Saywise Groq English test', language: 'english' }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'Saywise Groq English test.' } }] }),
        { status: 200 }
      );
    });

    try {
      const groqAi = {
        ...DEFAULT_SETTINGS.ai,
        asrProvider: 'groq' as const,
        asrModel: 'whisper-large-v3-turbo',
        asrApiKey: 'gsk_test_key',
        llmProvider: 'groq' as const,
        llmModel: 'llama-3.3-70b-versatile',
        llmApiKey: 'gsk_test_key',
      };
      const asrResult = await transcribeAudio({
        audioBuffer: Buffer.from('fake-audio'),
        mimeType: 'audio/webm',
        ai: groqAi,
        dictionary: [
          { id: 'd1', word: 'Saywise', starred: true, createdAt: '2026-01-01T00:00:00Z' },
          { id: 'd2', word: 'Vitest', starred: false, createdAt: '2026-01-01T00:00:00Z' },
        ],
      });

      expect(asrResult.text).toBe('Saywise Groq English test');
      expect(asrResult.detectedLanguage).toBe('en');
      expect(calls[0].url).toBe('https://api.groq.com/openai/v1/audio/transcriptions');
      const form = calls[0].body as FormData;
      expect(form.get('model')).toBe('whisper-large-v3-turbo');
      expect(form.get('language')).toBe('en');
      expect(String(form.get('prompt'))).toContain('Vocabulary hints: Saywise, Vitest.');

      const llmOut = await transformText({
        rawText: asrResult.text,
        mode: 'dictation',
        activeApp: { processName: 'notepad', windowTitle: '', category: 'other' },
        ai: groqAi,
        styles: DEFAULT_SETTINGS.styles,
        dictionary: [{ id: 'd1', word: 'Saywise', starred: true, createdAt: '2026-01-01T00:00:00Z' }],
        snippets: [],
        detectedLanguage: asrResult.detectedLanguage,
      });

      expect(llmOut).toBe('Saywise Groq English test.');
      expect(calls[1].url).toBe('https://api.groq.com/openai/v1/chat/completions');
      const llmPayload = JSON.parse(String(calls[1].body));
      expect(llmPayload.model).toBe('llama-3.3-70b-versatile');
      expect(llmPayload.messages[0].content).toContain('Preferred vocabulary/spellings: Saywise.');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('enforces an 8s maximum transcription timeout and cancels cleanly on timeout or abort', async () => {
    expect(MAX_TRANSCRIPTION_TIMEOUT_MS).toBe(8000);
    expect(MAX_WHISPER_TIMEOUT_MS).toBe(8000);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    try {
      await expect(
        transcribeAudio({
          audioBuffer: Buffer.from('fake-audio'),
          mimeType: 'audio/webm',
          ai: { ...DEFAULT_SETTINGS.ai, asrProvider: 'openai', asrApiKey: 'sk-test' },
          dictionary: [],
          timeoutMs: 80,
        })
      ).rejects.toThrow(/timed out.*cancelled/i);

      const controller = new AbortController();
      setTimeout(() => controller.abort(), 30);
      await expect(
        transcribeAudio({
          audioBuffer: Buffer.from('fake-audio'),
          mimeType: 'audio/webm',
          ai: { ...DEFAULT_SETTINGS.ai, asrProvider: 'openai', asrApiKey: 'sk-test' },
          dictionary: [],
          signal: controller.signal,
          timeoutMs: 8000,
        })
      ).rejects.toThrow(/Transcription cancelled/i);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
