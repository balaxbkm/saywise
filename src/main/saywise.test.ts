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
import { buildWhisperCliArgs, LOCAL_WHISPER_MODELS, resolveWhisperModelPath } from './localWhisper';
import { filterOffensiveWords } from './profanityFilter';
import {
  applyLocalCleanup,
  listOllamaModels,
  transcribeAudio,
  transformText,
} from './textPipeline';
import { acceleratorToWin32Vks } from './winHelper';

describe('Multilingual Support (10 Languages in Requested Order)', () => {
  it('supports all 10 languages in the exact requested order', () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(10);
    expect(SUPPORTED_LANGUAGE_CODES).toEqual([
      'en',
      'hi',
      'ta',
      'ar',
      'bn',
      'zh',
      'te',
      'fr',
      'ru',
      'es',
    ]);
  });

  it.each([
    ['en', 'Hello, this is a Windows desktop voice test.'],
    ['hi', 'नमस्ते, यह हिंदी आवाज़ परीक्षण है।'],
    ['ta', 'வணக்கம், இது தமிழ் குரல் சோதனை.'],
    ['ar', 'مرحبا، هذا اختبار صوتي باللغة العربية.'],
    ['bn', 'নমস্কার, এটি বাংলা ভয়েস পরীক্ষা।'],
    ['zh', '你好，这是一个简体中文语音测试。'],
    ['te', 'నమస్కారం, ఇది తెలుగు వాయిస్ పరీక్ష.'],
    ['fr', 'Bonjour, merci beaucoup pour votre aide aujourd’hui.'],
    ['ru', 'Привет, это голосовой тест на русском языке.'],
    ['es', 'Hola, ¿cómo estás? Muchas gracias por tu ayuda.'],
  ] as const)('detects %s script/language accurately', (expected, sample) => {
    expect(detectLanguageFromText(sample, 'en')).toBe(expected);
  });

  it('detects Tamil-English and Hindi-English mixed speech and preserves original scripts', () => {
    const tamilEnglish = 'நான் இப்போ React component deploy பண்ணிட்டேன்';
    const hindiEnglish = 'मैं अभी TypeScript build run कर रहा हूँ';

    expect(detectLanguageFromText(tamilEnglish, 'en')).toBe('ta');
    expect(detectLanguageFromText(hindiEnglish, 'en')).toBe('hi');

    const cleanedTa = applyLocalCleanup(
      tamilEnglish,
      DEFAULT_SETTINGS.styles,
      [{ id: 'd1', word: 'React', createdAt: '' }],
      []
    );
    expect(cleanedTa).toContain('நான்');
    expect(cleanedTa).toContain('React');

    const cleanedHi = applyLocalCleanup(
      hindiEnglish,
      DEFAULT_SETTINGS.styles,
      [{ id: 'd2', word: 'TypeScript', createdAt: '' }],
      []
    );
    expect(cleanedHi).toContain('मैं');
    expect(cleanedHi).toContain('TypeScript');
  });

  it('normalizes provider language names and ISO codes', () => {
    expect(normalizeLanguageCode('Tamil')).toBe('ta');
    expect(normalizeLanguageCode('Hindi')).toBe('hi');
    expect(normalizeLanguageCode('zh-CN')).toBe('zh');
    expect(normalizeLanguageCode('Arabic')).toBe('ar');
    expect(normalizeLanguageCode('Bengali')).toBe('bn');
    expect(normalizeLanguageCode('Telugu')).toBe('te');
    expect(normalizeLanguageCode('French')).toBe('fr');
    expect(normalizeLanguageCode('Russian')).toBe('ru');
    expect(normalizeLanguageCode('Spanish')).toBe('es');
    expect(normalizeLanguageCode('unknown-lang')).toBeNull();
  });

  it('uses preferred fallback language when script is ambiguous', () => {
    expect(detectLanguageFromText('ok 123', 'ta')).toBe('ta');
    expect(detectLanguageFromText('c est bon', 'fr')).toBe('fr');
    expect(detectLanguageFromText('   ', 'hi')).toBe('hi');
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

  it('blocks offensive and unparliamentary words across languages and defaults to dark theme', () => {
    expect(DEFAULT_SETTINGS.general.theme).toBe('dark');
    expect(filterOffensiveWords('Hello fuck world')).toBe('Hello *** world');
    expect(filterOffensiveWords('यह चूतिया बात है')).toBe('यह *** बात है');
    expect(filterOffensiveWords('это блядь тест')).toBe('это *** тест');
    expect(filterOffensiveWords('Hola mierda amigo')).toBe('Hola *** amigo');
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
          language: 'ta',
        },
      });

      store.addHistory({
        id: 'h1',
        createdAt: new Date().toISOString(),
        durationMs: 3000,
        rawText: 'வணக்கம்',
        formattedText: 'வணக்கம்',
        mode: 'dictation',
        processingMode: 'clean',
        language: 'ta',
        appName: 'notepad',
        appCategory: 'other',
        wordCount: 1,
        wpm: 20,
        provider: 'groq/local_rules',
        insertedIntoApp: true,
      });

      const reloaded = new SaywiseStore(tmpDir);
      await reloaded.init();
      const snap = reloaded.getSnapshot();

      expect(fs.existsSync(path.join(tmpDir, 'saywise.sqlite'))).toBe(true);
      expect(snap.settings.ai.asrProvider).toBe('groq');
      expect(snap.settings.ai.language).toBe('ta');
      expect(snap.settings.ai.asrApiKey).toBe('');
      expect(snap.settings.ai.llmApiKey).toBe('');
      expect(snap.history).toHaveLength(1);
      expect(snap.history[0].language).toBe('ta');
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
      ai: { ...DEFAULT_SETTINGS.ai, localWhisperModel: 'large-v3-turbo', language: 'ta', translateToEnglish: true },
      threads: 8,
    });
    expect(largeArgs).toContain('-t');
    expect(largeArgs[largeArgs.indexOf('-t') + 1]).toBe('8');
    expect(largeArgs[largeArgs.indexOf('-bs') + 1]).toBe('1');
    expect(largeArgs[largeArgs.indexOf('-bo') + 1]).toBe('1');
    expect(largeArgs[largeArgs.indexOf('-l') + 1]).toBe('ta');
    expect(largeArgs).toContain('-tr');

    const tinyArgs = buildWhisperCliArgs({
      modelPath: 'ggml-tiny.bin',
      wavPath: 'in.wav',
      tmpBase: 'out',
      ai: { ...DEFAULT_SETTINGS.ai, localWhisperModel: 'tiny', language: 'auto', translateToEnglish: false },
      threads: 6,
    });
    expect(tinyArgs[tinyArgs.indexOf('-bs') + 1]).toBe('2');
    expect(tinyArgs[tinyArgs.indexOf('-bo') + 1]).toBe('2');
    expect(tinyArgs[tinyArgs.indexOf('-l') + 1]).toBe('auto');
    expect(tinyArgs).not.toContain('-tr');
  });
});
