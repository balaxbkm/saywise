# Saywise Architecture

## Overview

Saywise is an independent, offline-first Windows desktop voice-to-text dictation and AI text-transformation application built with Electron, React, TypeScript, Vite, Tailwind CSS, SQLite, and a Win32 native helper.

## System Architecture

```mermaid
flowchart TD
    User["User (Hotkey / Floating Pill / Hub)"] --> Main["Electron Main Process (src/main/index.ts)"]
    Main <-->|"stdin/stdout JSON lines"| Helper["Windows Native Helper (PowerShell + C# Win32)"]
    Helper -->|"GetForegroundWindow / SendInput"| ActiveApp["Target Desktop App"]
    Main <-->|"IPC State & Audio Commands"| Overlay["Floating Pill Overlay (overlay.tsx)"]
    Main <-->|"IPC State & Settings"| Hub["Saywise Hub Window (hub.tsx)"]
    Overlay -->|"Web Audio API + PCM WAV"| Mic["Microphone + FFT Waveform"]
    Mic -->|"16kHz WAV + Duration"| Main
    Main --> Pipeline["Transcription & Transform Pipeline (textPipeline.ts)"]
    Pipeline -->|"Offline Default"| LocalWhisper["Bundled whisper.cpp (ggml-tiny.bin)"]
    Pipeline -->|"Optional Cloud ASR"| ASR["OpenAI Whisper / Groq / Gemini / Custom"]
    Pipeline -->|"Pluggable LLM"| LLM["Local Rule Cleanup / OpenAI / Groq / Gemini"]
    Main <--> Store["SQLite Store (saywise.sqlite)"]
    Main <--> Vault["Windows Credential Manager (Advapi32.dll)"]
```

## Key Components

- **Main Process & Lifecycle** ([index.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/index.ts)): Single-instance lock, system tray, global keyboard shortcuts, Hub window (`860×580`), and click-through Floating Bar overlay (`overlayWindow`).
- **Windows Native Helper** ([winHelper.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/winHelper.ts)): PowerShell-hosted C# Win32 service communicating over stdin/stdout JSON lines for `GetForegroundWindow`, `GetAsyncKeyState` push-to-talk release detection, `SendInput` text insertion, and `CredWriteW`/`CredReadW` credential storage.
- **Audio Capture** ([recorder.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/renderer/audio/recorder.ts)): Captures 16kHz mono 16-bit PCM WAV directly via Web Audio API and computes 16-band FFT levels for the floating waveform.
- **Speech & Text Pipeline** ([textPipeline.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/textPipeline.ts), [localWhisper.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/localWhisper.ts), [profanityFilter.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/profanityFilter.ts)): Runs offline English `whisper.cpp` (`-l en`) by default with an 8-second maximum transcription timeout and cancel support (plus optional cloud ASR/LLM and Ollama), applies 7 processing modes, and filters offensive words.
- **SQLite Persistence** ([store.ts](file:///c:/Users/BALA/Works/Antigravity/saywise/src/main/store.ts)): Stores settings, history, custom dictionary, snippets, and scratchpad notes locally in `saywise.sqlite`, stripping API keys before disk writes.
