# Saywise Testing Report

## Automated Test Suite (`vitest`)

Run via `npm test`.

### Coverage Summary

1. **English-Only Language Support (`src/main/saywise.test.ts`)**
   - Verified `SUPPORTED_LANGUAGES` contains English (`en`) exclusively.
   - Verified `normalizeLanguageCode` accepts English variants (`English`, `en-US`) and rejects removed languages.
2. **Offline Defaults, Dynamic Provider Presets & 8s Timeout (`src/main/saywise.test.ts`)**
   - Verified `DEFAULT_SETTINGS.ai` defaults to `local_whisper` (`tiny`) + `local_rules` with zero API keys.
   - Verified `ASR_PROVIDER_DEFAULTS` and `LLM_PROVIDER_DEFAULTS` auto-populate models/base URLs and control API key / field visibility.
   - Verified `MAX_TRANSCRIPTION_TIMEOUT_MS` and `MAX_WHISPER_TIMEOUT_MS` enforce an 8-second ceiling and cancel cleanly on timeout or `AbortSignal`.
3. **AI Processing Modes & Technical Vocabulary (`src/main/saywise.test.ts`, `src/main/textPipeline.test.ts`)**
   - Verified filler-word removal, smart capitalization/punctuation, snippet expansion, dictionary replacement, and spoken self-corrections (`scratch that`).
   - Verified `aiProcessingEnabled: false` bypasses post-processing and preserves raw identifiers (`getUserProfile`, `fetchWithRetry`).
   - Verified `natural` mode preserves original wording.
4. **SQLite Persistence & Credential Security (`src/main/saywise.test.ts`)**
   - Verified `SaywiseStore` creates and reloads `saywise.sqlite`.
   - Verified `asrApiKey` and `llmApiKey` are stripped before writing to SQLite (never stored in plaintext).
5. **Global Shortcuts & API Reliability (`src/main/saywise.test.ts`)**
   - Verified `acceleratorToWin32Vks` mapping for `Control+Space`, `Control+Shift+Space`, `Alt+Shift+Space`.
   - Verified missing API key error handling and automatic retry on transient HTTP 500 errors.
6. **App Categorization (`src/main/appCategorizer.test.ts`)**
   - Verified foreground process/title categorization (`email`, `chat`, `code`, `browser`, `other`).
