import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertCircle,
  Check,
  Copy,
  GripVertical,
  Loader2,
  Mic,
  Send,
  Square,
  X,
} from 'lucide-react';
import { DictationMode, SaywiseState } from '../shared/types';
import { playFeedbackTone, VoiceRecorder } from './audio/recorder';
import './overlay.css';

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function OverlayApp(): React.ReactElement | null {
  const [state, setState] = useState<SaywiseState | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [editedText, setEditedText] = useState('');
  const recorderRef = useRef<VoiceRecorder>(new VoiceRecorder());
  const modeRef = useRef<DictationMode>('dictation');

  useEffect(() => {
    void window.saywise.getState().then(setState);
    const unsubState = window.saywise.onStateChanged((next) => {
      setState(next);
      if (next.pendingPreviewText !== null) {
        setEditedText(next.pendingPreviewText);
      }
    });

    const unsubStart = window.saywise.onCommandStartRecording(async (mode) => {
      modeRef.current = mode;
      const latest = await window.saywise.getState();
      if (latest.settings.audio.soundEffects) playFeedbackTone('start');
      try {
        await recorderRef.current.start(latest.settings.audio.selectedDeviceId, (level, bars) => {
          window.saywise.sendAudioLevel(level, bars);
        });
      } catch (err) {
        if (latest.settings.audio.soundEffects) playFeedbackTone('error');
        console.error('[Overlay] Mic capture failed:', err);
        await window.saywise.cancelDictation();
      }
    });

    const unsubStop = window.saywise.onCommandStopRecording(async () => {
      const latest = await window.saywise.getState();
      if (latest.settings.audio.soundEffects) playFeedbackTone('stop');
      const result = await recorderRef.current.stop();
      if (result.wavBase64 || result.audioBase64) {
        await window.saywise.processAudio({
          ...result,
          mode: modeRef.current,
        });
      } else {
        await window.saywise.cancelDictation();
      }
    });

    const unsubCancel = window.saywise.onCommandCancelRecording(() => {
      recorderRef.current.cancel();
    });

    return () => {
      unsubState();
      unsubStart();
      unsubStop();
      unsubCancel();
    };
  }, []);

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

  if (!state) return null;

  const hoverHandlers = {
    onMouseEnter: () => window.saywise.setOverlayInteractive(true),
    onMouseLeave: () => window.saywise.setOverlayInteractive(false),
  };

  if (state.pendingPreviewText !== null) {
    return (
      <div className="overlay-root">
        <div className="preview-card" {...hoverHandlers}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="drag-handle" title="Drag widget">
                <GripVertical size={14} />
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#cbd5e1' }}>
                Preview &amp; Edit Before Insert
              </span>
            </div>
            <button
              className="wf-btn no-drag"
              title="Dismiss"
              onClick={() => void window.saywise.dismissPreview()}
            >
              <X size={11} />
            </button>
          </div>
          <textarea
            className="preview-textarea no-drag"
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
            <button
              className="no-drag"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 10px',
                borderRadius: 8,
                border: '1px solid rgba(255,255,255,0.16)',
                background: 'rgba(255,255,255,0.08)',
                color: '#e2e8f0',
                fontSize: 12,
                cursor: 'pointer',
              }}
              onClick={() => {
                void window.saywise.copyToClipboard(editedText);
                void window.saywise.dismissPreview();
              }}
            >
              <Copy size={12} /> Copy
            </button>
            <button
              className="no-drag"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '5px 12px',
                borderRadius: 8,
                border: 'none',
                background: '#ffffff',
                color: '#0e0e12',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
              onClick={() => void window.saywise.insertText(editedText)}
            >
              <Send size={12} /> Insert
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isIdle = state.status === 'idle';
  if (isIdle && !state.settings.general.showFloatingPillWhenIdle) {
    return null;
  }

  return (
    <div className="overlay-root">
      {isIdle && (
        <div
          className="wf-pill-idle"
          {...hoverHandlers}
          title={`Click or hold ${state.settings.shortcuts.pushToTalk} to dictate`}
          onClick={() => void window.saywise.startDictation('dictation')}
        >
          <span className="wf-idle-content">
            <Mic size={11} />
            <span>Saywise</span>
          </span>
        </div>
      )}

      {state.status === 'listening' && (
        <div className="wf-pill" {...hoverHandlers}>
          <span className="drag-handle" title="Drag widget">
            <GripVertical size={9} />
          </span>
          <span className="wf-rec-dot" />
          <div className="wf-waveform" aria-label="Audio level waveform">
            {state.waveformBars.slice(0, 12).map((bar, idx) => (
              <div
                key={idx}
                className="wf-bar"
                style={{ height: `${Math.round(2 + bar * 9)}px` }}
              />
            ))}
          </div>
          <span className="wf-timer">{formatDuration(elapsedMs)}</span>
          {state.mode === 'command' && <span className="wf-mode-badge">CMD</span>}
          <button
            className="wf-btn wf-btn-stop no-drag"
            title="Stop and transcribe"
            onClick={() => void window.saywise.stopDictation()}
          >
            <Square size={7} fill="currentColor" />
          </button>
          <button
            className="wf-btn no-drag"
            title="Cancel"
            onClick={() => void window.saywise.cancelDictation()}
          >
            <X size={9} />
          </button>
        </div>
      )}

      {(state.status === 'transcribing' ||
        state.status === 'transforming' ||
        state.status === 'inserting') && (
        <div className="wf-pill" {...hoverHandlers}>
          <Loader2 size={11} className="spin" color="#ffffff" />
          <span className="wf-label">
            {state.status === 'transcribing'
              ? 'Transcribing...'
              : state.status === 'transforming'
                ? 'Polishing...'
                : 'Inserting...'}
          </span>
          {state.status === 'transcribing' && (
            <button
              className="wf-btn no-drag"
              title="Cancel transcribing"
              onClick={() => void window.saywise.cancelDictation()}
            >
              <X size={9} />
            </button>
          )}
        </div>
      )}

      {state.status === 'done' && (
        <div className="wf-pill" {...hoverHandlers}>
          <Check size={11} color="#ffffff" />
          <span className="wf-label">
            {state.lastTranscript ? state.lastTranscript : 'Inserted'}
          </span>
        </div>
      )}

      {state.status === 'error' && (
        <div className="wf-pill" {...hoverHandlers} style={{ borderColor: 'rgba(255,255,255,0.4)' }}>
          <AlertCircle size={11} color="#d4d4d8" />
          <span className="wf-label" style={{ color: '#e4e4e7' }}>
            {state.lastError || 'Dictation error'}
          </span>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<OverlayApp />);
