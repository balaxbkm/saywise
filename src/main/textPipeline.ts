import {
  detectLanguageFromText,
  getLanguageName,
  INDIAN_ENGLISH_COMBINATIONS,
  normalizeLanguageCode,
  SupportedLanguageCode,
} from '../shared/languages';
import {
  ActiveAppContext,
  AiBackendSettings,
  DictionaryEntry,
  DictationMode,
  ProcessingMode,
  SnippetEntry,
  StyleSettings,
  StyleTone,
} from '../shared/types';

import { transcribeWithLocalWhisper } from './localWhisper';
import { filterOffensiveWords } from './profanityFilter';

export interface TranscriptionInput {
  audioBuffer: Buffer;
  wavBuffer?: Buffer;
  mimeType: string;
  ai: AiBackendSettings;
  dictionary: DictionaryEntry[];
  userDataDir?: string;
}

export interface TranscriptionOutput {
  text: string;
  detectedLanguage: SupportedLanguageCode;
}

export interface TransformInput {
  rawText: string;
  mode: DictationMode;
  activeApp: ActiveAppContext;
  ai: AiBackendSettings;
  styles: StyleSettings;
  dictionary: DictionaryEntry[];
  snippets: SnippetEntry[];
  detectedLanguage?: SupportedLanguageCode;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Performs an HTTP fetch with timeout and exponential backoff retries for transient failures.
 * Never logs Authorization headers or query-string API keys.
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs = 30000,
  maxRetries = 2
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok || (res.status < 500 && res.status !== 429)) {
        return res;
      }
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      const cause = (err as { cause?: { code?: string; message?: string } })?.cause;
      const detail = cause?.code ? `${msg} (${cause.code})` : msg;
      lastError = msg.includes('aborted')
        ? new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`)
        : new Error(`Network error: ${detail}`);
    }
    if (attempt < maxRetries) {
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError ?? new Error('Request failed');
}

function buildMultilingualAsrHint(ai: AiBackendSettings, dictionary: DictionaryEntry[]): string {
  const parts: string[] = [];
  if (ai.language === 'auto') {
    parts.push(
      `Preferred language: ${getLanguageName(ai.preferredLanguage)}. Detect the spoken language(s) automatically, including casual, colloquial, and regional spoken dialects.`
    );
  } else {
    parts.push(
      `Spoken language: ${getLanguageName(ai.language)}, including casual, colloquial, and regional spoken dialects.`
    );
  }
  if (ai.mixedLanguageMode && !ai.translateToEnglish) {
    parts.push(
      `Preserve mixed-language / code-switched speech and colloquial phrasing verbatim (e.g., ${INDIAN_ENGLISH_COMBINATIONS.join(', ')}). Never translate speech into English.`
    );
  } else if (ai.translateToEnglish) {
    parts.push(
      'Understand casual, colloquial, and regional spoken phrasing and translate the meaning accurately into natural English.'
    );
  } else {
    parts.push('Transcribe verbatim in the original spoken language and colloquial style. Do not translate.');
  }
  const vocab = dictionary.map((d) => d.word).slice(0, 30).join(', ');
  if (vocab) {
    parts.push(`Vocabulary hints: ${vocab}.`);
  }
  return parts.join(' ');
}

/**
 * Transcribes audio using the configured ASR backend.
 * Supports OpenAI Whisper API, Groq Whisper API, Custom Whisper-compatible HTTP endpoints,
 * Google Gemini Multimodal Audio, and a Local Demo fallback.
 */
export async function transcribeAudio(input: TranscriptionInput): Promise<TranscriptionOutput> {
  const { audioBuffer, wavBuffer, mimeType, ai, dictionary } = input;

  if (ai.asrProvider === 'local_whisper') {
    const pcmWav = wavBuffer && wavBuffer.length > 44 ? wavBuffer : audioBuffer;
    const out = await transcribeWithLocalWhisper(pcmWav, ai, dictionary, input.userDataDir);
    return { ...out, text: filterOffensiveWords(out.text) };
  }

  if (ai.asrProvider === 'local_demo') {
    const hint = dictionary.length > 0 ? dictionary[0].word : 'Saywise';
    const lang: SupportedLanguageCode = ai.language === 'auto' ? ai.preferredLanguage : ai.language;
    return {
      text: `Um, this is a local demo transcription in ${hint}, uh, please add an OpenAI, Groq, or Gemini API key in Settings for live speech recognition.`,
      detectedLanguage: lang,
    };
  }

  if (ai.asrProvider === 'gemini') {
    if (!ai.asrApiKey) {
      throw new Error('Gemini API key is required for Gemini speech transcription.');
    }
    const model = ai.asrModel || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(ai.asrApiKey)}`;
    const cleanMime = mimeType.split(';')[0] || 'audio/webm';
    const instruction = `${buildMultilingualAsrHint(ai, dictionary)} Output ONLY the transcribed text.`;

    const res = await fetchWithRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: instruction },
              {
                inline_data: {
                  mime_type: cleanMime,
                  data: audioBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini ASR failed (${res.status}): ${errText.slice(0, 220)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? '';
    const detectedLanguage =
      ai.language !== 'auto' ? ai.language : detectLanguageFromText(text, ai.preferredLanguage);
    return { text, detectedLanguage };
  }

  // OpenAI / Groq / Custom Whisper-compatible multipart/form-data endpoint
  const baseUrl =
    ai.asrProvider === 'groq'
      ? 'https://api.groq.com/openai/v1'
      : (ai.asrBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');

  if (ai.asrProvider !== 'custom_whisper' && !ai.asrApiKey) {
    throw new Error(
      `API key is missing for ${ai.asrProvider.toUpperCase()} ASR. Configure it in Settings > Transcription.`
    );
  }

  const ext = mimeType.includes('wav')
    ? 'wav'
    : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('mp4')
        ? 'mp4'
        : 'webm';

  const form = new FormData();
  const blob = new Blob([new Uint8Array(audioBuffer)], {
    type: mimeType.split(';')[0] || 'audio/webm',
  });
  form.append('file', blob, `dictation.${ext}`);
  form.append(
    'model',
    ai.asrModel || (ai.asrProvider === 'groq' ? 'whisper-large-v3-turbo' : 'whisper-1')
  );
  const endpoint = ai.translateToEnglish ? 'translations' : 'transcriptions';
  if (ai.language && ai.language !== 'auto' && !ai.translateToEnglish) {
    form.append('language', ai.language);
  } else if (!ai.translateToEnglish) {
    form.append('response_format', 'verbose_json');
  }
  const promptHint = buildMultilingualAsrHint(ai, dictionary);
  if (promptHint) {
    form.append('prompt', promptHint);
  }

  const headers: Record<string, string> = {};
  if (ai.asrApiKey) {
    headers['Authorization'] = `Bearer ${ai.asrApiKey}`;
  }

  const res = await fetchWithRetry(`${baseUrl}/audio/${endpoint}`, {
    method: 'POST',
    headers,
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ASR request failed (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as { text?: string; language?: string };
  const text = filterOffensiveWords((data.text ?? '').trim());
  const normalized = normalizeLanguageCode(data.language);
  const detectedLanguage =
    ai.language !== 'auto'
      ? ai.language
      : (normalized ?? detectLanguageFromText(text, ai.preferredLanguage));

  return { text, detectedLanguage };
}

/**
 * Deterministic local text cleanup (works offline and as a fallback when AI is disabled).
 */
export function applyLocalCleanup(
  rawText: string,
  styles: StyleSettings,
  dictionary: DictionaryEntry[],
  snippets: SnippetEntry[],
  processingMode: ProcessingMode = 'clean'
): string {
  let text = rawText.trim();
  if (!text) return '';

  // Natural mode preserves original wording closely
  if (processingMode === 'natural') {
    for (const snippet of snippets) {
      if (!snippet.trigger.trim()) continue;
      const pattern = new RegExp(`\\b${escapeRegex(snippet.trigger.trim())}\\b`, 'gi');
      text = text.replace(pattern, snippet.expansion);
    }
    return text.replace(/\s+/g, ' ').trim();
  }

  // 1. Handle spoken self-corrections like "scratch that" or "never mind"
  text = text.replace(/[^.!?]*\b(?:scratch that|never mind|wait no)\b[,.\s]*/gi, '');

  // 2. Remove filler words if enabled (and not in developer mode where "like" might be intentional)
  if (styles.removeFillerWords) {
    text = text.replace(/\b(?:um+|uh+|er+|ah+|you know|i mean)\b[,\s]*/gi, '');
  }

  // 3. Apply snippet expansions
  for (const snippet of snippets) {
    if (!snippet.trigger.trim()) continue;
    const pattern = new RegExp(`\\b${escapeRegex(snippet.trigger.trim())}\\b`, 'gi');
    text = text.replace(pattern, snippet.expansion);
  }

  // 4. Apply custom dictionary replacements / casing
  for (const entry of dictionary) {
    if (entry.replacement) {
      const pattern = new RegExp(`\\b${escapeRegex(entry.word)}\\b`, 'gi');
      text = text.replace(pattern, entry.replacement);
    } else if (entry.phoneticHint) {
      const pattern = new RegExp(`\\b${escapeRegex(entry.phoneticHint)}\\b`, 'gi');
      text = text.replace(pattern, entry.word);
    } else {
      const pattern = new RegExp(`\\b${escapeRegex(entry.word)}\\b`, 'gi');
      text = text.replace(pattern, entry.word);
    }
  }

  // 5. Normalize whitespace and punctuation spacing
  text = text.replace(/\s+/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();

  // 6. Auto-capitalize first character & after sentence boundaries
  if (styles.autoCapitalize && text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
    text = text.replace(/([.!?]\s+)([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
  }

  // 7. Smart formatting: ensure terminal punctuation for multi-word sentences
  if (styles.smartFormatting && text.length > 0 && !/[.!?]$/.test(text) && text.split(' ').length >= 4) {
    text += '.';
  }

  return text;
}

function getToneForCategory(styles: StyleSettings, category: ActiveAppContext['category']): StyleTone {
  return styles[category] ?? styles.other;
}

function getProcessingModeInstruction(mode: ProcessingMode, customPrompt: string): string {
  switch (mode) {
    case 'natural':
      return 'Processing Mode: NATURAL. Preserve the speaker’s exact wording, phrasing, and structure; only fix obvious punctuation and spacing.';
    case 'clean':
      return 'Processing Mode: CLEAN. Fix grammar, punctuation, and capitalization, and remove filler words (um, uh, ah, you know) without altering meaning.';
    case 'professional':
      return 'Processing Mode: PROFESSIONAL. Polish into clear, confident, professional business prose while preserving every fact, name, and number.';
    case 'email':
      return 'Processing Mode: EMAIL. Format as a well-structured email with clear paragraphs and natural greeting/closing if implied by the speech.';
    case 'message':
      return 'Processing Mode: MESSAGE. Format as a concise, natural chat message suitable for Slack, Teams, or WhatsApp.';
    case 'developer':
      return 'Processing Mode: DEVELOPER. Preserve all programming terminology, camelCase/snake_case identifiers, CLI flags, API names, and technical terms verbatim.';
    case 'custom':
      return customPrompt.trim()
        ? `Processing Mode: CUSTOM. Follow these user instructions: ${customPrompt.trim()}`
        : 'Processing Mode: CUSTOM. Clean up grammar and punctuation while preserving meaning.';
  }
}

function buildSystemPrompt(input: TransformInput): string {
  const tone = getToneForCategory(input.styles, input.activeApp.category);
  const dictTerms = input.dictionary
    .map((d) => (d.replacement ? `${d.word} -> ${d.replacement}` : d.word))
    .slice(0, 40)
    .join('; ');
  const snippetList = input.snippets
    .map((s) => `"${s.trigger}" -> "${s.expansion}"`)
    .slice(0, 20)
    .join('; ');

  if (input.mode === 'command' && input.activeApp.selectedText) {
    return [
      'You are Saywise Command Mode, an inline text transformation assistant.',
      'The user has selected text and spoken an editing instruction.',
      'Return ONLY the transformed text with no markdown fences, quotes, or commentary.',
      'Preserve the original language unless the instruction explicitly asks to translate.',
      dictTerms ? `Custom dictionary: ${dictTerms}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    'You are Saywise, a multilingual voice-to-text formatting engine.',
    getProcessingModeInstruction(input.ai.processingMode, input.ai.customPrompt),
    input.styles.removeFillerWords && input.ai.processingMode !== 'natural'
      ? 'Remove filler words and false starts.'
      : '',
    input.styles.smartFormatting
      ? 'Apply clean punctuation, sentence casing, and paragraph/list formatting when appropriate.'
      : '',
    `Target application: ${input.activeApp.processName || 'Unknown'} (${input.activeApp.category}), tone: ${tone}.`,
    input.detectedLanguage
      ? `Detected spoken language: ${getLanguageName(input.detectedLanguage)}.`
      : '',
    input.ai.translateToEnglish
      ? 'Translate the text—including casual, colloquial, and regional spoken expressions—accurately into natural English while preserving technical terms and names.'
      : 'CRITICAL: Preserve the original spoken language(s), colloquial/informal phrasing, and mixed-language code-switching. Do NOT translate into English or over-formalize regional dialects unless explicitly requested.',
    'Never output profanity, slurs, or offensive/unparliamentary language in any language.',
    'Preserve all names, numbers, and technical terms.',
    dictTerms ? `Preferred vocabulary/spellings: ${dictTerms}.` : '',
    snippetList ? `Expand these spoken snippet triggers if present: ${snippetList}.` : '',
    'Output ONLY the final formatted text with no commentary.',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Transforms raw transcribed text using either an LLM backend or the local rule-based engine.
 * Respects `ai.aiProcessingEnabled` to allow disabling AI post-processing completely.
 */
export async function transformText(input: TransformInput): Promise<string> {
  const raw = input.rawText.trim();
  if (!raw) return '';

  // If AI processing is disabled by user, return filtered raw text
  if (!input.ai.aiProcessingEnabled) {
    return filterOffensiveWords(raw);
  }

  // Fast local pass if local_rules is selected or cloud API key is missing
  if (
    input.ai.llmProvider === 'local_rules' ||
    (input.ai.llmProvider !== 'ollama' && !input.ai.llmApiKey)
  ) {
    if (input.mode === 'command' && input.activeApp.selectedText) {
      return filterOffensiveWords(`${input.activeApp.selectedText}\n\n[Instruction: ${raw}]`);
    }
    return filterOffensiveWords(
      applyLocalCleanup(
        raw,
        input.styles,
        input.dictionary,
        input.snippets,
        input.ai.processingMode
      )
    );
  }

  const systemPrompt = buildSystemPrompt(input);
  const userMessage =
    input.mode === 'command' && input.activeApp.selectedText
      ? `Selected text:\n${input.activeApp.selectedText}\n\nInstruction:\n${raw}`
      : raw;

  if (input.ai.llmProvider === 'gemini') {
    try {
      const model = input.ai.llmModel || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(input.ai.llmApiKey)}`;
      const res = await fetchWithRetry(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ parts: [{ text: userMessage }] }],
          generationConfig: { temperature: 0.2 },
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const out = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (out) return filterOffensiveWords(out);
      }
    } catch {
      // Fall back to local cleanup so already-transcribed speech is never lost
    }
    return filterOffensiveWords(
      applyLocalCleanup(raw, input.styles, input.dictionary, input.snippets, input.ai.processingMode)
    );
  }

  // OpenAI / Groq / Ollama compatible Chat Completions
  const isOllama = input.ai.llmProvider === 'ollama';
  const baseUrl =
    input.ai.llmProvider === 'groq'
      ? 'https://api.groq.com/openai/v1'
      : isOllama
        ? (input.ai.llmBaseUrl && input.ai.llmBaseUrl !== 'https://api.openai.com/v1'
            ? input.ai.llmBaseUrl
            : 'http://127.0.0.1:11434/v1'
          ).replace(/\/+$/, '')
        : (input.ai.llmBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model =
    input.ai.llmModel ||
    (input.ai.llmProvider === 'groq'
      ? 'llama-3.3-70b-versatile'
      : isOllama
        ? 'llama3.2'
        : 'gpt-4o-mini');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (input.ai.llmApiKey && !isOllama) {
    headers['Authorization'] = `Bearer ${input.ai.llmApiKey}`;
  }

  try {
    const res = await fetchWithRetry(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userMessage },
          ],
        }),
      },
      25000,
      isOllama ? 0 : 2
    );

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const out = data.choices?.[0]?.message?.content?.trim();
      if (out) return filterOffensiveWords(out);
    }
  } catch {
    // Gracefully fall back to local rule cleanup if Ollama/LLM is offline or unreachable
  }

  return filterOffensiveWords(
    applyLocalCleanup(raw, input.styles, input.dictionary, input.snippets, input.ai.processingMode)
  );
}

/**
 * Lists locally installed models from a running Ollama instance (/api/tags).
 */
export async function listOllamaModels(baseUrl?: string): Promise<string[]> {
  const root =
    baseUrl && baseUrl !== 'https://api.openai.com/v1'
      ? baseUrl.replace(/\/v1\/?$/, '').replace(/\/+$/, '')
      : 'http://127.0.0.1:11434';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(`${root}/api/tags`, { signal: controller.signal });
    if (!res.ok) return [];
    const json = (await res.json()) as { models?: Array<{ name?: string }> };
    return (json.models ?? []).map((m) => m.name ?? '').filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
