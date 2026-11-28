import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { SupportedLanguageCode } from '../shared/languages';
import { AiBackendSettings, DictionaryEntry, LocalWhisperModelId } from '../shared/types';

const execFileAsync = promisify(execFile);

const BUNDLED_MODEL_FILENAME = 'ggml-tiny.bin';
export const MAX_WHISPER_TIMEOUT_MS = 8000;

export interface LocalWhisperModelMeta {
  id: LocalWhisperModelId;
  filename: string;
  label: string;
  sizeLabel: string;
  description: string;
}

export const LOCAL_WHISPER_MODELS: readonly LocalWhisperModelMeta[] = [
  {
    id: 'tiny',
    filename: 'ggml-tiny.bin',
    label: 'Tiny (Bundled — Recommended)',
    sizeLabel: '77 MB',
    description: 'Fastest offline English model (~2–3s on CPU). Included out of the box.',
  },
  {
    id: 'base',
    filename: 'ggml-base.bin',
    label: 'Base',
    sizeLabel: '148 MB',
    description: 'Higher offline English accuracy while staying fast on CPU.',
  },
  {
    id: 'small',
    filename: 'ggml-small.bin',
    label: 'Small',
    sizeLabel: '488 MB',
    description: 'Strong offline English accuracy; may exceed the 8s timeout on slower CPUs.',
  },
  {
    id: 'medium',
    filename: 'ggml-medium.bin',
    label: 'Medium',
    sizeLabel: '1.5 GB',
    description: 'High offline English accuracy; slow on CPU-only PCs.',
  },
  {
    id: 'large-v3-turbo',
    filename: 'ggml-large-v3-turbo.bin',
    label: 'Large v3 Turbo (Slow on CPU)',
    sizeLabel: '1.6 GB',
    description: 'Highest offline accuracy, but slow on CPU-only PCs. Use Tiny/Base for CPU or Groq Whisper for cloud.',
  },
] as const;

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

export function getUserModelsDir(userDataDir?: string): string | null {
  if (!userDataDir) return null;
  return path.join(userDataDir, 'models');
}

export function resolveWhisperModelPath(
  modelId: LocalWhisperModelId = 'tiny',
  userDataDir?: string
): string {
  const meta = LOCAL_WHISPER_MODELS.find((m) => m.id === modelId) ?? LOCAL_WHISPER_MODELS[0];
  const userDir = getUserModelsDir(userDataDir);
  if (userDir) {
    const userModelPath = path.join(userDir, meta.filename);
    if (fs.existsSync(userModelPath)) return userModelPath;
  }
  const bundledCandidate = path.join(getWhisperBaseDir(), 'models', meta.filename);
  if (fs.existsSync(bundledCandidate)) return bundledCandidate;
  return getBundledModelPath();
}

export function getLocalWhisperModelStatus(userDataDir?: string): Array<{
  id: LocalWhisperModelId;
  label: string;
  sizeLabel: string;
  description: string;
  installed: boolean;
}> {
  const userDir = getUserModelsDir(userDataDir);
  return LOCAL_WHISPER_MODELS.map((m) => {
    const inUser = userDir ? fs.existsSync(path.join(userDir, m.filename)) : false;
    const inBundled = fs.existsSync(path.join(getWhisperBaseDir(), 'models', m.filename));
    return {
      id: m.id,
      label: m.label,
      sizeLabel: m.sizeLabel,
      description: m.description,
      installed: inUser || inBundled,
    };
  });
}

export interface WhisperDownloadProgress {
  modelId: LocalWhisperModelId;
  status: 'downloading' | 'completed' | 'cancelled' | 'error';
  receivedBytes: number;
  totalBytes: number;
  percent: number;
  message?: string;
}

let activeDownloadController: AbortController | null = null;

export function cancelLocalWhisperModelDownload(): boolean {
  if (!activeDownloadController) return false;
  activeDownloadController.abort();
  activeDownloadController = null;
  return true;
}

export async function downloadLocalWhisperModel(
  modelId: LocalWhisperModelId,
  userDataDir: string,
  onProgress?: (progress: WhisperDownloadProgress) => void
): Promise<{ ok: boolean; cancelled?: boolean; message: string }> {
  const meta = LOCAL_WHISPER_MODELS.find((m) => m.id === modelId);
  if (!meta) return { ok: false, message: `Unknown model: ${modelId}` };
  if (activeDownloadController) {
    return { ok: false, message: 'Another model download is already in progress.' };
  }

  const modelsDir = path.join(userDataDir, 'models');
  fs.mkdirSync(modelsDir, { recursive: true });
  const targetPath = path.join(modelsDir, meta.filename);
  if (fs.existsSync(targetPath)) {
    return { ok: true, message: `${meta.label} is already installed.` };
  }

  const tmpPath = `${targetPath}.tmp`;
  const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${meta.filename}`;
  const controller = new AbortController();
  activeDownloadController = controller;

  let writeStream: fs.WriteStream | null = null;
  try {
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal });
    if (!res.ok || !res.body) {
      return { ok: false, message: `Download failed (HTTP ${res.status})` };
    }

    const totalBytes = Number(res.headers.get('content-length') ?? 0);
    let receivedBytes = 0;
    let lastEmitAt = 0;

    onProgress?.({
      modelId,
      status: 'downloading',
      receivedBytes: 0,
      totalBytes,
      percent: 0,
    });

    writeStream = fs.createWriteStream(tmpPath);
    const nodeStream = Readable.fromWeb(res.body as unknown as import('node:stream/web').ReadableStream);

    for await (const chunk of nodeStream) {
      if (controller.signal.aborted) {
        throw new Error('Download cancelled');
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      receivedBytes += buf.length;
      if (!writeStream.write(buf)) {
        await new Promise<void>((resolve, reject) => {
          writeStream!.once('drain', resolve);
          writeStream!.once('error', reject);
        });
      }

      const now = Date.now();
      if (now - lastEmitAt >= 150) {
        lastEmitAt = now;
        const percent =
          totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 0;
        onProgress?.({
          modelId,
          status: 'downloading',
          receivedBytes,
          totalBytes,
          percent,
        });
      }
    }

    await new Promise<void>((resolve, reject) => {
      writeStream!.end(() => resolve());
      writeStream!.on('error', reject);
    });
    writeStream = null;

    fs.renameSync(tmpPath, targetPath);
    onProgress?.({
      modelId,
      status: 'completed',
      receivedBytes,
      totalBytes: totalBytes || receivedBytes,
      percent: 100,
      message: `Downloaded ${meta.label} (${meta.sizeLabel}).`,
    });
    return { ok: true, message: `Downloaded ${meta.label} (${meta.sizeLabel}).` };
  } catch (err) {
    if (writeStream) {
      try {
        writeStream.destroy();
      } catch {
        // ignore
      }
    }
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup errors
    }

    const cancelled = controller.signal.aborted;
    const message = cancelled
      ? 'Download stopped by user.'
      : err instanceof Error
        ? err.message
        : String(err);
    onProgress?.({
      modelId,
      status: cancelled ? 'cancelled' : 'error',
      receivedBytes: 0,
      totalBytes: 0,
      percent: 0,
      message,
    });
    return { ok: false, cancelled, message };
  } finally {
    if (activeDownloadController === controller) {
      activeDownloadController = null;
    }
  }
}

export function buildWhisperCliArgs(params: {
  modelPath: string;
  wavPath: string;
  tmpBase: string;
  ai: AiBackendSettings;
  dictionary?: DictionaryEntry[];
  threads?: number;
}): string[] {
  const { modelPath, wavPath, tmpBase, ai, dictionary = [], threads } = params;
  const modelId = ai.localWhisperModel ?? 'tiny';
  const isFastModel = modelId === 'tiny' || modelId === 'base';
  const cpuCount = threads ?? Math.max(4, Math.min(8, os.cpus().length || 4));
  // Greedy decoding (-bs 1 -bo 1) avoids a ~5x CPU slowdown on small/medium/large-v3-turbo.
  const beamSize = isFastModel ? '2' : '1';
  const vocab = dictionary.map((d) => d.word).slice(0, 25).join(', ');

  const args = [
    '-m',
    modelPath,
    '-f',
    wavPath,
    '-l',
    'en',
    '-t',
    String(cpuCount),
    '-bs',
    beamSize,
    '-bo',
    beamSize,
    '-mc',
    '64',
    '-sns',
    '-nt',
    '-oj',
    '-of',
    tmpBase,
  ];

  if (vocab) {
    args.push('--prompt', vocab);
  }

  return args;
}

/**
 * Transcribes 16kHz mono PCM WAV audio completely offline using bundled whisper.cpp.
 */
export async function transcribeWithLocalWhisper(
  wavBuffer: Buffer,
  ai: AiBackendSettings,
  dictionary: DictionaryEntry[] = [],
  userDataDir?: string,
  options?: { signal?: AbortSignal; timeoutMs?: number }
): Promise<{ text: string; detectedLanguage: SupportedLanguageCode }> {
  if (options?.signal?.aborted) {
    throw new Error('Transcription cancelled.');
  }
  const cliPath = getWhisperCliPath();
  if (!fs.existsSync(cliPath)) {
    throw new Error(`Offline Whisper binary not found at ${cliPath}`);
  }

  const modelId = ai.localWhisperModel ?? 'tiny';
  const modelPath = resolveWhisperModelPath(modelId, userDataDir);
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

    const args = buildWhisperCliArgs({
      modelPath,
      wavPath,
      tmpBase,
      ai,
      dictionary,
    });
    const timeoutMs = Math.min(options?.timeoutMs ?? MAX_WHISPER_TIMEOUT_MS, MAX_WHISPER_TIMEOUT_MS);

    try {
      await execFileAsync(cliPath, args, {
        windowsHide: true,
        timeout: timeoutMs,
        signal: options?.signal,
      });
    } catch (err) {
      const execErr = err as { name?: string; killed?: boolean; code?: string | number; stderr?: string };
      if (execErr.name === 'AbortError' || options?.signal?.aborted) {
        if (execErr.killed || execErr.code === 'ETIMEDOUT') {
          throw new Error(
            `Transcription timed out after ${Math.round(timeoutMs / 1000)}s and was cancelled.`
          );
        }
        throw new Error('Transcription cancelled.');
      }
      if (execErr.killed || execErr.code === 'ETIMEDOUT') {
        throw new Error(
          `Transcription timed out after ${Math.round(timeoutMs / 1000)}s and was cancelled. Use Tiny/Base offline model or Groq Whisper for faster results.`
        );
      }
      const detail = execErr.stderr?.trim() || (err instanceof Error ? err.message : String(err));
      throw new Error(`Offline Whisper failed (${modelId}): ${detail.slice(0, 220)}`);
    }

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
      return { text, detectedLanguage: 'en' };
    }

    return {
      text: '',
      detectedLanguage: 'en',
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
