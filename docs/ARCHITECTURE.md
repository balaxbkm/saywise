# Wispr Flow Reverse Engineering & Saywise Architecture

## 1. Reverse Engineering Findings (Wispr Flow v1.6.1631)

Using **REA (Reverse Engineer Anything)** artifact inspection, Electron fuse analysis, PE import/export inspection, and static analysis of `app.asar` (`C:\Users\BALA\AppData\Local\WisprFlow\app-1.6.1631`), we identified the following architecture:

### Application Stack
- **Shell**: Electron `43.8.8` + React `18.3.1` + TypeScript + Webpack + Squirrel (`Update.exe`).
- **Electron Fuses (`Wispr Flow.exe`)**: `RunAsNode`, `EnableNodeCliInspectArguments`, `EnableEmbeddedAsarIntegrityValidation`, and `OnlyLoadAppFromAsar` are disabled; `GrantFileProtocolExtraPrivileges` and `WasmTrapHandlers` are enabled.
- **State & IPC**: `@zubridge/electron` + `zustand` synchronizes state across the Main process and 11 renderer windows:
  - `overlay` (floating bottom dictation pill)
  - `hub` (main dashboard, history, dictionary, snippets, style, settings)
  - `status`, `contextMenu`, `scratchpad`, `meeting_recorder`, `feature_tour`, `accessibility_drop`, `extensionScreenRecorder`, `meeting_ax_inspector`, `voiceprint_inspector`.
- **Native Helper (`Wispr Flow Helper.exe`)**:
  - Compiled as a **20.8 MB .NET NativeAOT** PE executable (`DotNetRuntimeDebugHeader` export, no CLI metadata directory).
  - Spawned as a child process by Electron Main and controlled over **stdin/stdout pipes** using `quicktype`-generated schemas (`src/api/helper/schema.json`).
  - Handles global low-level hotkeys, active window/accessibility context, and text insertion into focused applications.
- **Audio & ML**:
  - `opusscript` (`opusEncoder.worker.js`, `incrementalOpusEncoder.worker.js`) for Opus audio encoding.
  - `onnxruntime-node` + `DirectML.dll` for local neural inference (e.g., speaker/voiceprint embeddings `voxceleb_resnet34_LM.onnx`).
  - `howler` for UI sound effects.
- **Local Persistence (`flow.sqlite`)**:
  - `sqlite3` + `sequelize` + `umzug` storing `History`, `Dictionary`, `Polish`, `Notes`, `Meetings`, `InstructHistory`, `TranscriptCorrections`, `UserContext`, and `UserVoicePreferences`.
- **Cloud Transcription & Transformation**:
  - Streams audio and rich context (`serializeFlowRequest` to `/llm/dictation` over `wss://api.wisprflow.ai/` / gRPC / HTTP fallback) including `app` (`name`, `bundle_id`, `type`, `url`), `textbox_contents` (up to 500 chars), `dictionary_context`, `personalization_style_settings`, and `prev_asr_text` / `prev_llm_text`.

---

## 2. Saywise Architecture

Saywise independently recreates Wispr Flow's core UX and architecture using clean, maintainable TypeScript, Electron, React, Vite, and replaceable AI backends.

```mermaid
flowchart TD
    User["User (Hotkey / Floating Pill / Hub)"] --> Main["Electron Main Process (src/main/index.ts)"]
    Main <-->|"stdin/stdout JSON lines"| Helper["Windows Native Helper (PowerShell + C# Win32)"]
    Helper -->|"GetForegroundWindow / SendInput"| ActiveApp["Target Desktop App"]
    Main <-->|"IPC State & Audio Commands"| Overlay["Floating Pill Overlay (overlay.tsx)"]
    Main <-->|"IPC State & Settings"| Hub["Saywise Hub Window (hub.tsx)"]
    Overlay -->|"Web Audio API + MediaRecorder"| Mic["Microphone + FFT Waveform"]
    Mic -->|"Base64 Audio + Duration"| Main
    Main --> Pipeline["Transcription & Transform Pipeline (textPipeline.ts)"]
    Pipeline -->|"Pluggable ASR"| ASR["OpenAI Whisper / Groq / Gemini / Custom / Local Demo"]
    Pipeline -->|"Pluggable LLM"| LLM["OpenAI / Groq / Gemini / Local Rule Cleanup"]
    Main <--> Store["Local Atomic JSON Store (saywise-data.json)"]
```

## 3. End-to-End Dictation Workflow

1. **Activation**: User holds Push-to-Talk (`Control+Space`), toggles Hands-Free (`Control+Shift+Space`), activates Command Mode (`Alt+Shift+Space`), or clicks the Floating Pill.
2. **Context Capture**: Main queries `WindowsNativeHelper.getActiveApp()` to identify the foreground process and window title, classifying it into `email`, `chat`, `code`, `browser`, or `other`. In Command Mode, it also captures the current text selection via `Ctrl+C` + clipboard restoration.
3. **Audio Capture**: `overlay.tsx` captures microphone audio via `MediaRecorder` (`audio/webm;codecs=opus`) and streams 16-band FFT levels to render the live waveform pill.
4. **Transcription (ASR)**: Audio is sent to the configured ASR backend (`OpenAI`, `Groq`, `Gemini`, `Custom Whisper`, or `Local Demo`) with custom dictionary vocabulary hints.
5. **Transformation (LLM / Rules)**: Raw text passes through filler-word removal, self-correction handling ("scratch that"), custom dictionary replacements, snippet expansions, and app-aware tone formatting.
6. **Insertion**: `WindowsNativeHelper.pasteText()` snapshots the clipboard, pastes via `SendInput` (`Ctrl+V`), and restores the previous clipboard contents.
7. **Persistence**: Transcript, WPM, app context, and duration are saved to `saywise-data.json` and immediately reflected in Hub KPIs and History.

## 4. Limitations & Differences from Wispr Flow

- **Proprietary Cloud Backend**: Wispr Flow uses proprietary gRPC/WebSocket endpoints (`api.wisprflow.ai`). Saywise replaces these with standard, user-configurable OpenAI, Groq, Gemini, or self-hosted Whisper HTTP backends, plus an offline Local Demo / Local Rule-Based mode.
- **Native Helper**: Instead of a 20.8 MB compiled .NET NativeAOT binary, Saywise uses a transparent, zero-build-dependency PowerShell-hosted C# Win32 helper (`src/main/winHelper.ts`).
- **Scope**: Focused on core dictation, command mode, floating pill, hub dashboard, history, dictionary, snippets, app-aware styles, scratchpad, and configurable shortcuts. Enterprise MDM, cloud account sync, and meeting bot recording are omitted.
