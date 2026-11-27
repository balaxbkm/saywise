# Saywise Testing Report

## Automated Test Suite (`vitest`)

Run via `npm test`.

### Coverage Summary

1. **12-Language Multilingual Support (`src/main/saywise.test.ts`)**
   - Verified `SUPPORTED_LANGUAGES` contains **exactly** the 12 specified languages (`en`, `ta`, `hi`, `te`, `ml`, `kn`, `es`, `fr`, `de`, `pt`, `ja`, `zh`).
   - Tested script/language detection across all 12 languages:
     - English, Tamil, Hindi, Telugu, Malayalam, Kannada, Spanish, French, German, Portuguese, Japanese, Chinese (Simplified).
   - Tested Indian mixed-language code-switching:
     - Tamil-English (`நான் இப்போ React component deploy பண்ணிட்டேன்`)
     - Hindi-English (`मैं अभी TypeScript build run कर रहा हूँ`)
     - Verified original native script and English technical terms are preserved without translation.
2. **AI Processing Modes & Technical Vocabulary (`src/main/saywise.test.ts`, `src/main/textPipeline.test.ts`)**
   - Verified filler-word removal, smart capitalization/punctuation, snippet expansion, dictionary replacement, and spoken self-corrections (`scratch that`).
   - Verified `aiProcessingEnabled: false` bypasses post-processing and preserves raw identifiers (`getUserProfile`, `fetchWithRetry`).
   - Verified `natural` mode preserves original wording.
3. **SQLite Persistence & Credential Security (`src/main/saywise.test.ts`)**
   - Verified `SaywiseStore` creates and reloads `saywise.sqlite`.
   - Verified `asrApiKey` and `llmApiKey` are stripped before writing to SQLite (never stored in plaintext).
   - Verified history persistence with `language` and `processingMode` metadata.
4. **Global Shortcuts & API Reliability (`src/main/saywise.test.ts`)**
   - Verified `acceleratorToWin32Vks` mapping for `Control+Space`, `Control+Shift+Space`, `Alt+Shift+Space`.
   - Verified missing API key error handling and automatic retry (3 attempts) on transient HTTP 500 errors.
5. **App Categorization (`src/main/appCategorizer.test.ts`)**
   - Verified foreground process/title categorization (`email`, `chat`, `code`, `browser`, `other`).

## Notes on Live Cloud ASR

- Live cloud transcription accuracy for each of the 12 languages depends on the user-configured ASR provider (OpenAI Whisper, Groq Whisper Large v3, or Google Gemini Multimodal) and valid user API credentials.
- Offline unit tests verify the language registry, script detection, prompt construction, mixed-language preservation, SQLite persistence, and error/retry paths without making unauthorized external API calls.
