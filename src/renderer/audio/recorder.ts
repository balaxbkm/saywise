export interface AudioCaptureResult {
  audioBase64: string;
  wavBase64: string;
  mimeType: string;
  durationMs: number;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = input[Math.min(idx, input.length - 1)];
    const b = input[Math.min(idx + 1, input.length - 1)];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

function encode16kMonoWavBase64(chunks: Float32Array[], sampleRate: number): string {
  const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
  if (totalLen === 0) return '';

  const merged = new Float32Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }

  const targetRate = 16000;
  const samples = resampleLinear(merged, sampleRate, targetRate);
  const wavBuffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(wavBuffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return uint8ToBase64(new Uint8Array(wavBuffer));
}

export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private pcmChunks: Float32Array[] = [];
  private sampleRate = 16000;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private rafId: number | null = null;
  private startedAt = 0;
  private startingPromise: Promise<void> | null = null;
  private cancelled = false;

  start(
    deviceId: string,
    onLevel: (level: number, bars: number[]) => void
  ): Promise<void> {
    this.cancelled = false;
    this.startingPromise = this.startInternal(deviceId, onLevel);
    return this.startingPromise;
  }

  private async startInternal(
    deviceId: string,
    onLevel: (level: number, bars: number[]) => void
  ): Promise<void> {
    const primaryConstraint: MediaTrackConstraints | boolean =
      deviceId && deviceId !== 'default'
        ? {
            deviceId: { ideal: deviceId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: primaryConstraint });
    } catch {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    if (this.cancelled) {
      this.cleanup();
      return;
    }

    this.chunks = [];
    this.pcmChunks = [];
    this.startedAt = Date.now();

    this.audioCtx = new AudioContext();
    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }
    this.sampleRate = this.audioCtx.sampleRate || 48000;
    const source = this.audioCtx.createMediaStreamSource(this.stream);

    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 64;
    source.connect(this.analyser);

    // Direct PCM capture guarantees reliable 16kHz WAV output for offline Whisper
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (ev) => {
      if (this.cancelled) return;
      const input = ev.inputBuffer.getChannelData(0);
      this.pcmChunks.push(new Float32Array(input));
    };
    source.connect(this.processor);
    this.processor.connect(this.audioCtx.destination);

    const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteFrequencyData(dataArray);
      let sum = 0;
      const bars: number[] = [];
      const step = Math.max(1, Math.floor(dataArray.length / 16));
      for (let i = 0; i < 16; i++) {
        const val = dataArray[Math.min(i * step, dataArray.length - 1)] / 255;
        bars.push(Math.max(0.08, Math.min(1, val * 1.35)));
        sum += val;
      }
      onLevel(sum / 16, bars);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);

    try {
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      this.recorder = new MediaRecorder(this.stream, { mimeType: preferredMime });
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data);
      };
      this.recorder.start(100);
    } catch {
      this.recorder = null;
    }
  }

  async stop(): Promise<AudioCaptureResult> {
    if (this.startingPromise) {
      try {
        await this.startingPromise;
      } catch {
        this.cleanup();
        return { audioBase64: '', wavBase64: '', mimeType: 'audio/wav', durationMs: 250 };
      } finally {
        this.startingPromise = null;
      }
    }

    const durationMs = Math.max(250, Date.now() - this.startedAt);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const wavBase64 = encode16kMonoWavBase64(this.pcmChunks, this.sampleRate);
    let audioBase64 = '';
    let mimeType = 'audio/wav';

    const recorder = this.recorder;
    if (recorder && recorder.state !== 'inactive') {
      const blob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' }));
        };
        recorder.stop();
      });
      const buffer = await blob.arrayBuffer();
      audioBase64 = uint8ToBase64(new Uint8Array(buffer));
      mimeType = recorder.mimeType || 'audio/webm';
    }

    if (!audioBase64 && wavBase64) {
      audioBase64 = wavBase64;
      mimeType = 'audio/wav';
    }

    this.cleanup();
    return { audioBase64, wavBase64, mimeType, durationMs };
  }

  cancel(): void {
    this.cancelled = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.analyser = null;
    this.pcmChunks = [];
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
  }
}

export function playFeedbackTone(kind: 'start' | 'stop' | 'error'): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === 'start') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'stop') {
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.08);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.12);
    } else {
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.setValueAtTime(220, now + 0.09);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.21);
    }
    setTimeout(() => void ctx.close(), 300);
  } catch {
    // Ignore audio context restriction errors
  }
}
