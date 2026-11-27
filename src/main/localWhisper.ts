import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  detectLanguageFromText,
  normalizeLanguageCode,
  SupportedLanguageCode,
} from '../shared/languages';
import { AiBackendSettings, DictionaryEntry } from '../shared/types';

const execFileAsync = promisify(execFile);

const BUNDLED_MODEL_FILENAME = 'ggml-tiny.bin';

function getWhisperBaseDir(): string {
  if (typeof process.resourcesPath === 'string' && fs.existsSync(path.join(process.resourcesPath, 'whisper'))) {
    return path.join(process.resourcesPath, 'whisper');
  }
  return path.resolve(__dirname, '../../resources/whisper');
}

export function getWhisperCliPath(): string {
  return path.join(getWhisperBaseDir(), 'bin', 'Release', 'whisper-cli.exe');
}

export function getBundledModelPath(): string {
  return path.join(getWhisperBaseDir(), 'models', BUNDLED_MODEL_FILENAME);
}

/**
 * Transcribes 16kHz mono PCM WAV audio completely offline using bundled whisper.cpp.
 */
export async function transcribeWithLocalWhisper(
  wavBuffer: Buffer,
  ai: AiBackendSettings,
  dictionary: DictionaryEntry[] = []
): Promise<{ text: string; detectedLanguage: SupportedLanguageCode }> {
  const cliPath = getWhisperCliPath();
  if (!fs.existsSync(cliPath)) {
    throw new Error(`Offline Whisper binary not found at ${cliPath}`);
  }

  const modelPath = getBundledModelPath();
  if (!fs.existsSync(modelPath)) {
    throw new Error(`Offline Whisper model not found at ${modelPath}`);
  }

  const tmpBase = path.join(
    os.tmpdir(),
    `saywise-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  );
  const wavPath = `${tmpBase}.wav`;
  const jsonPath = `${tmpBase}.json`;

  try {
    fs.writeFileSync(wavPath, wavBuffer);

    const vocab = dictionary.map((d) => d.word).slice(0, 25).join(', ');
    const promptParts: string[] = [];
    if (ai.mixedLanguageMode) {
      promptParts.push(
        'English, Hindi, Tamil, Arabic, Bengali, Chinese, Telugu, French, Russian, Spanish.'
      );
    }
    if (vocab) {
      promptParts.push(vocab);
    }

    const args = [
      '-m',
      modelPath,
      '-f',
      wavPath,
      '-l',
      ai.language === 'auto' ? 'auto' : ai.language,
      '-bs',
      '5',
      '-bo',
      '5',
      '-mc',
      '64',
      '-sns',
      '-nt',
      '-oj',
      '-of',
      tmpBase,
    ];

    if (promptParts.length > 0) {
      args.push('--prompt', promptParts.join(' '));
    }

    await execFileAsync(cliPath, args, {
      windowsHide: true,
      timeout: 45000,
    });

    if (fs.existsSync(jsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as {
        result?: { language?: string };
        transcription?: Array<{ text?: string }>;
      };
      const text = (parsed.transcription ?? [])
        .map((seg) => seg.text ?? '')
        .join(' ')
        .replace(/\[(?:BLANK_AUDIO|Silence|INAUDIBLE)\]/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      const norm = normalizeLanguageCode(parsed.result?.language);
      const detectedLanguage =
        ai.language !== 'auto'
          ? ai.language
          : (norm ?? detectLanguageFromText(text, ai.preferredLanguage));
      return { text, detectedLanguage };
    }

    return {
      text: '',
      detectedLanguage: ai.language === 'auto' ? ai.preferredLanguage : ai.language,
    };
  } finally {
    for (const p of [wavPath, jsonPath]) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore temp cleanup errors
      }
    }
  }
}
