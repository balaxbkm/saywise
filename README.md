# Saywise

**Speak naturally. Write intelligently.**

Saywise is an independent, native Windows desktop voice-to-text dictation and AI text-transformation application.

---

## Key Features

- **Global Voice Activation**: System-wide Push-to-Talk (`Control+Space`), Hands-Free Toggle (`Control+Shift+Space`), Command Mode (`Alt+Shift+Space`), and Scratchpad (`Control+Alt+N`) shortcuts.
- **100% Offline English Transcription Out of the Box**: Bundled `whisper.cpp` (`ggml-tiny.bin`) + Local Rule-Based Cleanup work immediately with zero API keys or internet required, with an 8-second max transcription timeout and manual Cancel support.
- **Optional Cloud & Local LLM Providers**: Switch seamlessly to **Groq Whisper**, **OpenAI Whisper**, **Google Gemini**, **Custom Whisper HTTP Server**, or **Ollama** — Settings dynamically shows only relevant fields and auto-fills models and base URLs.
- **7 AI Text Processing Modes**: `Natural`, `Clean`, `Professional`, `Email`, `Message`, `Developer`, and `Custom` (plus an option to disable AI post-processing).
- **Automatic Text Insertion**: Inserts formatted text directly into the active Windows application via Win32 `SendInput` (Ctrl+V paste with clipboard preservation or Unicode keyboard typing), with automatic clipboard fallback.
- **Floating Recording Widget**: Always-on-top, draggable pill with live duration timer, 12-bar audio waveform, status indicators, and optional preview/edit before insertion.
- **Windows System Tray & Background Operation**: Minimizes to the system tray on close, supports launch at Windows startup, and never activates the microphone without explicit user action.
- **SQLite Persistence & Windows Credential Manager**: Stores history, dictionary, snippets, notes, and preferences in local SQLite (`saywise.sqlite`), while API keys are stored securely in Windows Credential Manager (`Advapi32.dll`).

---

## Stack Evaluation

Although Tauri 2 + Rust was initially considered, we evaluated the target Windows build environment and selected **Electron 34 + React 18 + TypeScript + Tailwind CSS + Vite + SQLite (`sql.js`) + Win32 C# Native Helper + `electron-builder` (NSIS)** because:

1. **Toolchain & Packaging Reliability**: `rustc`/`cargo` and standalone `makensis` are not required on the build host; `electron-builder` bundles NSIS x64 directly and produces `Saywise-Setup.exe` out of the box.
2. **Windows Integration**: Our PowerShell-hosted C# Win32 helper (`src/main/winHelper.ts`) provides direct `user32.dll` (`GetForegroundWindow`, `SendInput`, `GetAsyncKeyState`) and `advapi32.dll` (`CredWriteW`, `CredReadW`, `CredDeleteW`) access with zero native C++ compilation.
3. **Native Helper**: Our PowerShell-hosted C# Win32 helper (`src/main/winHelper.ts`) provides direct `user32.dll` (`GetForegroundWindow`, `SendInput`, `GetAsyncKeyState`) and `advapi32.dll` (`CredWriteW`, `CredReadW`, `CredDeleteW`) access with zero native C++ compilation.

---

## Installation (Windows 10/11 x64)

1. Download **`Saywise-Setup.exe`** from the [Latest GitHub Release](https://github.com/balaxbkm/saywise/releases/latest/download/Saywise-Setup.exe) (or browse all versioned `.exe` builds on the [Releases page](https://github.com/balaxbkm/saywise/releases)).
2. Double-click `Saywise-Setup.exe` and follow the installation wizard (no Node.js, Rust, or developer tools required).
3. Launch **Saywise** from the Desktop or Start Menu shortcut.

## Open Source & Versioning

Saywise is open-source software developed by **ansverse** under the [MIT License](./LICENSE).

To publish a new versioned `.exe` release on GitHub:

```bash
npm version patch   # bumps version in package.json and creates a vX.Y.Z tag
git push origin main --follow-tags
```

---

## Configuration Guide

Saywise works **100% offline in English** immediately after installation with no API keys required:
- **Default ASR:** **Built-in Offline Whisper** (`ggml-tiny.bin`, bundled).
- **Default Text Processing:** **Local Rule-Based Cleanup (Offline)**.

To optionally use cloud providers or Ollama:
1. Open **Saywise** and click **Settings** in the sidebar.
2. Go to **Transcription** to choose your Speech-to-Text provider (fields, model, and Base URL update automatically):
   - **Built-in Offline Whisper (100% Offline)** — bundled `Tiny` (77 MB), optional `Base` / `Small` / `Medium` / `Large v3 Turbo` downloads
   - **Groq Whisper (Ultra-Fast)** (`whisper-large-v3-turbo`) — requires Groq API key (`gsk_...`)
   - **OpenAI Whisper** (`whisper-1`) — requires OpenAI API key (`sk-...`)
   - **Google Gemini Multimodal** (`gemini-2.5-flash`) — requires Gemini API key (`AIza...`)
   - **Custom Whisper HTTP Server** — point to any OpenAI-compatible `/v1/audio/transcriptions` endpoint
   - **Local Demo (Simulated)** — offline UI test mode
3. Go to **AI Processing** to choose your LLM provider (`Local Rule-Based Cleanup`, `Ollama`, `OpenAI`, `Groq`, or `Google Gemini`), select one of the 7 processing modes, or disable AI processing.
4. API keys are saved directly into **Windows Credential Manager** (`Saywise:asrApiKey`, `Saywise:llmApiKey`), never in plaintext files, and can be cleared anytime in **Settings → Privacy**.

---

## Development & Building from Source

```bash
# Install dependencies
npm install

# Run typecheck, unit tests, and production build
npm run typecheck
npm test
npm run build

# Build Windows x64 executable & NSIS installer (release/Saywise-Setup.exe)
npm run dist:win
```

---

## Troubleshooting

- **Global shortcut not triggering**: Another app may have registered the same shortcut. Change the accelerator in **Settings → Shortcuts** (e.g., `Control+Alt+Space`).
- **Microphone not capturing audio**: Verify Windows Privacy settings allow desktop apps to access the microphone, and select your device in **Settings → Audio** or the Dashboard dropdown.
- **Text not pasting into elevated (Admin) apps**: Windows UIPI blocks `SendInput` from non-elevated apps into Administrator windows. Saywise automatically falls back to copying the text to your clipboard so you can paste manually with `Ctrl+V`.
- **API timeout or 401/429 errors**: Verify your API key in **Settings → Transcription / AI Processing** and check your internet connection. Saywise automatically retries transient 429/5xx errors with exponential backoff.

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for the system architecture diagram, and [docs/TESTING.md](./docs/TESTING.md) for the test report.
