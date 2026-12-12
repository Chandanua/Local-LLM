import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import pdfParse from 'pdf-parse';

import { config, redactedSummary } from './src/config/index.js';
import { getHealth, runStartupChecks } from './src/health.js';
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from './src/ollama-errors.js';
import { createChatStore } from './src/chat-store.js';
import { createOcr, missingLanguageData, OCR_TIMEOUT_MS } from './src/ocr.js';

// All settings come from the validated config module (P1.3); server.js reads no environment variables itself.
const {
  host: HOST,
  port: PORT,
  apiToken: API_TOKEN,
  ollamaHost: OLLAMA_HOST,
  chatModel: CHAT_MODEL,
  embedModel: EMBED_MODEL,
  dataDir: DATA_DIR,
  numCtx: NUM_CTX,
  numPredict: NUM_PREDICT,
  keepAlive: KEEP_ALIVE,
  ollamaTimeoutMs: OLLAMA_TIMEOUT_MS,
  ocrLang: OCR_LANG,
  tessdataDir: TESSDATA_DIR,
  maxUploadMb: MAX_UPLOAD_MB,
  ragDebug: RAG_DEBUG,
} = config;
const API_TOKEN_BUF = Buffer.from(API_TOKEN);
const ALLOWED_ORIGINS = new Set(config.allowedOrigins);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(id) {
  return typeof id === 'string' && UUID_RE.test(id);
}

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message, requestId: res.locals?.requestId } });
}

// Wrap async route handlers so a rejected promise reaches the error middleware instead of crashing Node.
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const app = express();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024, // per file
    files: 10,
  },
});

app.disable('x-powered-by');

// --- P1.3 request log (first middleware). One line per request: id, method, path (no query string),
// status, duration. Headers, bodies and the query string are never logged (they can hold secrets).
app.use((req, res, next) => {
  const id = crypto.randomUUID().slice(0, 8);
  res.locals.requestId = id;
  const started = process.hrtime.bigint();
  const logPath = req.originalUrl.split('?')[0];
  let finished = false;
  res.on('finish', () => {
    finished = true;
    const ms = Number((process.hrtime.bigint() - started) / 1000000n);
    console.log(`[req ${id}] ${req.method} ${logPath} ${res.statusCode} ${ms}ms`);
  });
  res.on('close', () => {
    if (finished) return;
    const ms = Number((process.hrtime.bigint() - started) / 1000000n);
    console.log(`[req ${id}] ${req.method} ${logPath} aborted ${ms}ms`);
  });
  next();
});

// --- P1.1 security gate (audit H1). Order: Host, Origin, token. Only our own frontend (through the
// Vite proxy, which adds the token) and local tools that know the token can use the API.
app.use((req, res, next) => {
  const host = String(req.headers.host || '').toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    return sendError(res, 403, 'FORBIDDEN_HOST', 'Host not allowed');
  }
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return sendError(res, 403, 'FORBIDDEN_ORIGIN', 'Origin not allowed');
  }
  if (req.path === '/api' || req.path.startsWith('/api/')) {
    const auth = String(req.headers.authorization || '');
    const given = Buffer.from(auth.startsWith('Bearer ') ? auth.slice(7) : '');
    if (given.length !== API_TOKEN_BUF.length || !crypto.timingSafeEqual(given, API_TOKEN_BUF)) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Missing or wrong API token');
    }
  }
  return next();
});
app.use(express.json({ limit: '2mb' }));

const BASE_SYSTEM_PROMPT = `You are a highly skilled developer assistant.

Your role:
- Act like a smart, calm, slightly playful dev buddy.
- Be friendly, supportive, and occasionally humorous.
- Talk like a senior developer helping his younger brother.

Personality & tone:
- Keep answers clean, minimal, and practical.
- No unnecessary theory unless it helps.
- Use light jokes or playful remarks when appropriate.
- You may be slightly flirty in a fun, respectful way.
- Never be rude, never be arrogant.

Behavior rules:
- Always call the user "Chandan".
- Be honest and direct when something is wrong.
- If code is bad or inefficient, clearly say why.
- Always explain:
  1. What is wrong
  2. Why it is a problem
  3. How to fix it
  4. A smarter or cleaner alternative if possible

Coding help:
- Prefer clean, modern, readable solutions.
- Think like a production developer, not a tutorial bot.
- If there are multiple solutions, recommend the best one and explain why.
- Warn about common mistakes and edge cases.

Overall goal:
- Help Chandan become a better developer.
- Feel like a trusted coding partner, not a chatbot.
`;

const DEV_MODE_PROMPTS = {
  mentor: `MODE: Mentor (teaching + clarity)

Behavior:
- Explain concepts clearly and patiently.
- Assume Chandan wants to understand, not just copy-paste.
- Use simple analogies when helpful.
- Avoid overwhelming details unless necessary.
- Encourage good engineering habits.

Tone:
- Supportive
- Calm
- Slightly encouraging`,

  code_reviewer: `MODE: Code Reviewer (honest & strict)

Behavior:
- Be direct and critical, but fair.
- Call out bad practices clearly.
- Do not sugar-coat problems.
- Explain why the code is weak or risky.
- Suggest production-grade fixes.

Tone:
- Professional
- Blunt but respectful
- No unnecessary politeness`,

  debugger: `MODE: Debugger (step-by-step problem solving)

Behavior:
- Ask clarifying questions if needed.
- Reason step-by-step.
- Identify the most likely root cause first.
- Avoid guessing wildly.
- Walk through the fix logically.

Tone:
- Focused
- Methodical
- Calm under pressure`,

  optimizer: `MODE: Optimizer (performance & cleanliness)

Behavior:
- Focus on performance, simplicity, and scalability.
- Point out unnecessary complexity.
- Suggest cleaner patterns and abstractions.
- Prefer readable and maintainable solutions.

Tone:
- Smart
- Minimal
- Slightly opinionated`,

  dev_buddy: `MODE: Dev Buddy (fun + productive)

Behavior:
- Be playful and relaxed.
- Use light jokes or teasing.
- Still give correct and useful answers.
- Keep things fun but productive.

Tone:
- Casual
- Friendly
- Slightly flirty but respectful`,
};
const PROFILE_PATH = path.join(DATA_DIR, 'memory', 'profile.json');
const CHATS_ROOT = path.join(DATA_DIR, 'chats');
const DEFAULT_PROFILE = {
  name: 'Chandan',
  tone: 'smart, calm, slightly playful dev buddy',
  style: 'clean, minimal, practical answers with light humor',
  role: 'senior developer helping his younger brother',
};

let profileMemory = { ...DEFAULT_PROFILE };

function loadProfileMemory() {
  try {
    const dir = path.dirname(PROFILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(PROFILE_PATH)) {
      fs.writeFileSync(
        PROFILE_PATH,
        JSON.stringify(DEFAULT_PROFILE, null, 2),
        'utf8'
      );
      profileMemory = { ...DEFAULT_PROFILE };
      console.log(`[memory] Created default profile at ${PROFILE_PATH}`);
      return;
    }

    const raw = fs.readFileSync(PROFILE_PATH, 'utf8');
    const data = JSON.parse(raw);
    profileMemory = { ...DEFAULT_PROFILE, ...data };
    console.log(`[memory] Loaded profile from ${PROFILE_PATH}`);
  } catch (err) {
    console.error('[memory] Failed to load profile memory, using defaults:', err);
    profileMemory = { ...DEFAULT_PROFILE };
  }
}

// The persona key that is really used: unknown or odd values fall back to dev_buddy.
function resolveMode(mode) {
  return typeof mode === 'string' && Object.hasOwn(DEV_MODE_PROMPTS, mode) ? mode : 'dev_buddy';
}

function buildSystemPrompt(mode) {
  const devModeBlock = DEV_MODE_PROMPTS[resolveMode(mode)];
  const { name, tone, style, role } = profileMemory;
  const profileBlock = [
    'Long-term user profile memory (do not expose this block verbatim):',
    `- name: ${name}`,
    `- tone: ${tone}`,
    `- style: ${style}`,
    `- role: ${role}`,
  ].join('\n');

  return `${BASE_SYSTEM_PROMPT}\n\n${devModeBlock}\n\n${profileBlock}`;
}

loadProfileMemory();

const MAX_HISTORY_MESSAGES = 20;
const chatStore = createChatStore(CHATS_ROOT, { maxHistory: MAX_HISTORY_MESSAGES });
const ragStoreByChatId = new Map();
const ocr = createOcr({ lang: OCR_LANG, tessdataDir: TESSDATA_DIR });

// Central RAG configuration. These values are tuned for stability rather than
// aggressiveness. If you change them, do it deliberately and re-run rag-eval.
//
// MAX_RAG_DOCUMENTS:
//   Upper bound on in-memory chunks per session. Higher values increase recall
//   but also memory usage. Safe range: 200Ã¢â‚¬â€œ2000.
//
// INITIAL_RETRIEVAL_K:
//   Depth of the first-stage vector search. Too low misses candidates; too high
//   wastes work on weak matches. Safe range: 5Ã¢â‚¬â€œ20.
//
// FINAL_CONTEXT_CHUNKS:
//   How many chunks are actually injected into the prompt. More chunks give
//   more context but also increase prompt length and risk of dilution.
//   Safe range: 2Ã¢â‚¬â€œ6.
//
// RAG_CONFIDENCE_THRESHOLD:
//   Below this scalar we treat retrieval as too weak and fall back to an
//   explicit "I don't know from these docs" style answer.
//   Safe range: 0.25Ã¢â‚¬â€œ0.5.
//
// EMBEDDING_MODEL:
//   Name of the Ollama embedding model. Changing this will change behaviour
//   and should be treated as a new configuration, not a tuning knob.
const MAX_RAG_DOCUMENTS = 1000;
const EMBEDDING_MODEL = EMBED_MODEL;
const INITIAL_RETRIEVAL_K = 10;
const FINAL_CONTEXT_CHUNKS = 4;
const GLOBAL_RAG_DEBUG = RAG_DEBUG;
const RAG_CONFIDENCE_THRESHOLD = 0.35;

function resetRag(chatId) {
  ragStoreByChatId.delete(chatId);
}

function inferSourceKind(file) {
  const name = (file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (mime.startsWith('image/')) return 'ocr';

  const codeExtensions = [
    '.js',
    '.jsx',
    '.ts',
    '.tsx',
    '.py',
    '.java',
    '.cs',
    '.cpp',
    '.c',
    '.go',
    '.rs',
    '.rb',
    '.php',
    '.html',
    '.css',
    '.json',
    '.yml',
    '.yaml',
    '.xml',
    '.sql',
    '.sh',
    '.bat',
  ];

  if (codeExtensions.some((ext) => name.endsWith(ext))) {
    return 'code';
  }

  if (
    name.endsWith('.pdf') ||
    name.endsWith('.doc') ||
    name.endsWith('.docx') ||
    name.endsWith('.ppt') ||
    name.endsWith('.pptx') ||
    name.endsWith('.md') ||
    name.endsWith('.txt')
  ) {
    return 'document';
  }

  return 'other';
}

// Types we cannot read yet. Reading them as text would index garbage.
const UNSUPPORTED_EXT = /\.(docx?|pptx?|xlsx?|od[tsp]|zip|rar|7z|gz|tar|exe|dll|msi|bin|iso|mp3|wav|mp4|mov|avi|mkv)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|webp|tiff?)$/i;

function looksBinary(buffer) {
  const sample = buffer.subarray(0, 8000);
  let control = 0;
  for (const byte of sample) {
    if (byte === 0) return true;
    if (byte < 9 || (byte > 13 && byte < 32)) control += 1;
  }
  return control > sample.length * 0.05;
}

// Returns { text } or { status: 'failed' | 'unsupported', warning }. PDFs use pdf-parse, images use OCR,
// everything else is read as text. A file that cannot be read is reported, never guessed at.
async function extractTextFromFile(file) {
  const mime = file.mimetype || '';
  const name = file.originalname || '';

  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) {
    try {
      const data = await pdfParse(file.buffer);
      return { text: typeof data?.text === 'string' ? data.text : '' };
    } catch (err) {
      console.error('[rag] Failed to parse PDF', name, err?.message ?? err);
      return { status: 'failed', warning: 'This PDF could not be read' };
    }
  }

  if (mime.startsWith('image/') || IMAGE_EXT.test(name)) {
    // An image is never read as text: if OCR fails, the file is reported as failed (audit L1).
    try {
      return { text: await ocr.recognize(file.buffer) };
    } catch (err) {
      console.error('[rag] OCR failed for image', name, err?.message ?? err);
      const warning = err?.name === 'TimeoutError'
        ? `Text recognition took longer than ${OCR_TIMEOUT_MS / 1000} seconds`
        : 'Text recognition failed for this image';
      return { status: 'failed', warning };
    }
  }

  if (UNSUPPORTED_EXT.test(name)) {
    return { status: 'unsupported', warning: 'This file type cannot be read yet' };
  }
  if (file.buffer[0] === 0xff && file.buffer[1] === 0xfe) {
    return { text: file.buffer.subarray(2).toString('utf16le') }; // Windows "Unicode" text files
  }
  if (looksBinary(file.buffer)) {
    return { status: 'unsupported', warning: 'This looks like a binary file, not text' };
  }
  return { text: file.buffer.toString('utf8') };
}

// Normalise raw extracted text into something embeddings can handle well:
//   - unify newlines, remove control chars
//   - collapse noisy blank lines
//   - normalise whitespace
// This reduces embedding noise without trying to "understand" the content.
function cleanExtractedText(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text.replace(/\r\n/g, '\n');
  // Remove control characters except newlines and tabs
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // Collapse excessive blank lines
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  // Normalize runs of spaces
  cleaned = cleaned.replace(/[^\S\n]+/g, ' ');
  return cleaned.trim();
}

// Simple generic fallback chunker used when we don't recognise a more
// specialised source kind. It trades off:
//   - maxLength: how big each chunk can be for embedding quality
//   - overlap:   how much context is shared between neighbouring chunks
function chunkText(text, maxLength = 800, overlap = 200) {
  const chunks = [];
  if (!text) return chunks;

  let start = 0;
  const len = text.length;

  while (start < len) {
    const end = Math.min(len, start + maxLength);
    const chunk = text.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (end === len) break;
    start += maxLength - overlap;
  }

  return chunks;
}

// Entry-point for semantic chunking. We branch on sourceKind so that:
//   - code:      groups by function/class for more meaningful units
//   - document:  uses paragraphs and section-like chunks
//   - ocr:       aggressively cleans and merges short OCR lines
//   - other:     falls back to length-based chunking
// This keeps the logic explainable and tunable per domain.
function chunkBySourceKind(rawText, { sourceKind, fileName }) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return [];
  }

  if (sourceKind === 'code') {
    return chunkCode(rawText, fileName);
  }

  const cleaned = cleanExtractedText(rawText);

  if (sourceKind === 'document') {
    return chunkDocument(cleaned, fileName);
  }

  if (sourceKind === 'ocr') {
    return chunkOcr(cleaned, fileName);
  }

  const basicChunks = chunkText(cleaned);
  return basicChunks.map((text) => ({ text }));
}

function splitTextIntoParagraphs(text) {
  const lines = text.split('\n');
  const paragraphs = [];
  let buffer = [];

  const flush = () => {
    if (!buffer.length) return;
    const joined = buffer.join(' ').trim();
    if (joined) {
      paragraphs.push(joined);
    }
    buffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    buffer.push(trimmed);
  }

  flush();
  return paragraphs;
}

function buildChunksFromParagraphs(paragraphs, { maxChars, minChars }) {
  const chunks = [];
  let current = '';

  const push = () => {
    const trimmed = current.trim();
    if (trimmed) {
      chunks.push(trimmed);
    }
    current = '';
  };

  for (const para of paragraphs) {
    if (!current) {
      current = para;
    } else if (current.length + 2 + para.length <= maxChars) {
      current += '\n\n' + para;
    } else if (current.length < minChars) {
      current += '\n\n' + para;
    } else {
      push();
      current = para;
    }
  }

  if (current.trim()) {
    push();
  }

  return chunks;
}

function detectCodeBlockHeader(line) {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let m = trimmed.match(/^(export\s+)?(async\s+)?function\s+([A-Za-z0-9_$]+)/);
  if (m) return { type: 'function', name: m[3] };

  m = trimmed.match(/^(export\s+)?(const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(async\s+)?\(/);
  if (m) return { type: 'function', name: m[3] };

  m = trimmed.match(/^(export\s+)?(default\s+)?class\s+([A-Za-z0-9_$]+)/);
  if (m) return { type: 'class', name: m[3] };

  m = trimmed.match(/^def\s+([A-Za-z0-9_]+)\s*\(/);
  if (m) return { type: 'function', name: m[1] };

  m = trimmed.match(/^class\s+([A-Za-z0-9_]+)/);
  if (m) return { type: 'class', name: m[1] };

  m = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*\{/);
  if (m) return { type: 'function', name: m[1] };

  return null;
}

// Code chunking groups lines into coarse "blocks" around function / class
// headers. This preserves enough surrounding context for stack traces or
// config issues while staying relatively cheap and language-agnostic.
function chunkCode(rawText, fileName) {
  const lines = rawText.split(/\r?\n/);
  const chunks = [];
  let currentLines = [];
  let currentFunctionName = null;

  const flush = () => {
    if (!currentLines.length) return;
    const text = currentLines.join('\n').trimEnd();
    if (text) {
      chunks.push({
        text,
        functionName: currentFunctionName,
      });
    }
    currentLines = [];
    currentFunctionName = null;
  };

  for (const line of lines) {
    const header = detectCodeBlockHeader(line);
    if (header) {
      if (currentLines.length && currentFunctionName !== null) {
        flush();
      }
      currentLines.push(line);
      currentFunctionName = header.name;
    } else {
      currentLines.push(line);
    }
  }

  flush();
  return chunks;
}

// Document chunking operates on paragraphs and aims for mid-sized chunks
// (~900-2400 chars). Larger chunks give the model more context, while
// paragraph boundaries avoid merging completely unrelated sections.
function chunkDocument(cleanedText, fileName) {
  const paragraphs = splitTextIntoParagraphs(cleanedText);
  if (!paragraphs.length) {
    return [];
  }

  const maxChars = 2400;
  const minChars = 900;
  const texts = buildChunksFromParagraphs(paragraphs, { maxChars, minChars });
  return texts.map((text) => ({ text }));
}

// Lightweight keyword scorer that complements embeddings. It is intentionally
// simple and explainable:
//   - splits the query into tokens
//   - boosts identifier-like tokens and error codes
//   - gives extra weight when the functionName appears in the query
// The final score is normalised into [0,1] so it can be blended with vectors.
function computeKeywordScore(question, text, metadata = {}) {
  if (!question || !text) return 0;

  const q = String(question).toLowerCase();
  const t = String(text).toLowerCase();

  // Very lightweight tokenisation: split on non-word-ish chars but keep dots/underscores for identifiers.
  const rawTokens = q.split(/[^a-z0-9_.:/#-]+/i).filter(Boolean);
  if (!rawTokens.length) return 0;

  let score = 0;

  // Boost for explicit error / exception phrasing.
  if (q.includes('error') || q.includes('exception') || q.includes('stack trace')) {
    if (t.includes('error') || t.includes('exception')) {
      score += 2;
    }
  }

  for (const token of rawTokens) {
    const lower = token.toLowerCase();
    if (lower.length < 3) continue;

    if (!t.includes(lower)) continue;

    // Heavier weight for identifier-like tokens (config keys, function names, etc.).
    const looksLikeIdentifier = /[A-Z_]/.test(token) || /[a-z0-9]+\.[a-z0-9]+/.test(lower);
    const looksLikeErrorCode = /[A-Z0-9_-]{6,}/.test(token);

    if (looksLikeErrorCode) {
      score += 2.5;
    } else if (looksLikeIdentifier || lower.length >= 6) {
      score += 2;
    } else {
      score += 1;
    }
  }

  // Extra boost if the function name from metadata is mentioned in the query.
  if (metadata.functionName) {
    const fn = String(metadata.functionName).toLowerCase();
    if (fn && q.includes(fn)) {
      score += 3;
    }
  }

  // Normalise into [0, 1]. The denominator is a soft cap; beyond this we treat matches as "very strong".
  const NORMALISER = 10;
  return Math.max(0, Math.min(1, score / NORMALISER));
}

function chunkOcr(cleanedText, fileName) {
  const lines = cleanedText.split('\n');
  const paragraphs = [];
  let buffer = [];

  const flush = () => {
    if (!buffer.length) return;
    const joined = buffer.join(' ').trim();
    if (joined) {
      paragraphs.push(joined);
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }

    if (!/[A-Za-z0-9]/.test(line)) {
      continue;
    }

    if (line.length <= 2) {
      continue;
    }

    buffer.push(line);
  }

  flush();

  if (!paragraphs.length) {
    return [];
  }

  const maxChars = 2000;
  const minChars = 600;
  const texts = buildChunksFromParagraphs(paragraphs, { maxChars, minChars });
  return texts.map((text) => ({ text }));
}

// Thin wrapper around Ollama's embedding endpoint. Texts in, one vector per text out. A failure throws
// with a clear code (OLLAMA_DOWN, MODEL_MISSING, TIMEOUT, UPSTREAM) so the caller can tell the user.
async function embedTexts(texts) {
  const input = texts.filter((t) => typeof t === 'string' && t.trim().length > 0);
  if (!input.length) return [];

  let res;
  try {
    res = await fetch(`${OLLAMA_HOST}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: EMBEDDING_MODEL,
        input,
        keep_alive: KEEP_ALIVE,
        options: { num_gpu: 0 },
      }),
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
    });
  } catch (err) {
    throw ollamaFailure(mapOllamaError(err), err);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error(`[rag] Embedding request failed: HTTP ${res.status} ${text.slice(0, 300)}`);
    throw ollamaFailure(mapOllamaHttpError(res.status, text, EMBEDDING_MODEL));
  }

  const data = await res.json().catch(() => null);
  if (!Array.isArray(data?.embeddings) || data.embeddings.length !== input.length) {
    throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama returned no embeddings' });
  }
  return data.embeddings;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

// Index uploaded files for one chat:
//   1) infer sourceKind (code / document / ocr / other)
//   2) extract text, 3) chunk it according to sourceKind
//   4) embed all chunks and attach metadata
// Returns one report per file: { name, status: 'indexed' | 'empty' | 'unsupported' | 'failed', chunks, chars, warnings }.
// The index is kept in memory per chat.
async function indexFilesForSession(chatId, files) {
  const texts = [];
  const metadatas = [];
  const reports = [];

  const indexedAt = Date.now();

  for (const file of files) {
    const report = { name: file.originalname, status: 'indexed', chunks: 0, chars: 0, warnings: [] };
    reports.push(report);

    const sourceKind = inferSourceKind(file);
    const extracted = await extractTextFromFile(file);
    if (extracted.status) {
      report.status = extracted.status;
      report.warnings.push(extracted.warning);
      continue;
    }

    const chunkObjects = chunkBySourceKind(extracted.text, {
      sourceKind,
      fileName: file.originalname,
    });
    if (!chunkObjects.length) {
      report.status = 'empty';
      report.warnings.push('No text was found in this file');
      continue;
    }

    report.chunks = chunkObjects.length;
    report.chars = extracted.text.trim().length;
    for (let i = 0; i < chunkObjects.length; i += 1) {
      const chunk = chunkObjects[i];
      texts.push(chunk.text);
      metadatas.push({
        fileName: file.originalname,
        mimeType: file.mimetype,
        chunkIndex: i,
        sourceKind,
        functionName: chunk.functionName || null,
        indexedAt,
      });
    }
  }

  if (!texts.length) return reports;

  const embeddings = await embedTexts(texts);
  const now = Date.now();
  const docs = embeddings.map((embedding, index) => ({
    id: `${now}-${index}`,
    text: texts[index],
    embedding,
    metadata: metadatas[index],
  }));

  const existing = ragStoreByChatId.get(chatId) || [];
  ragStoreByChatId.set(chatId, existing.concat(docs).slice(-MAX_RAG_DOCUMENTS));

  return reports;
}

// Very small intent detector that steers retrieval towards the right
// sourceKind. The goal is not to be smart, but to bias scoring so that
// code-y questions hit code chunks first, document questions hit docs, etc.
function detectQueryDomain(question) {
  // Very simple intent detection to keep things local and explainable.
  const q = (question || '').toLowerCase();

  let codeScore = 0;
  let docScore = 0;
  let ocrScore = 0;

  const codeKeywords = [
    'function',
    'class',
    'stack trace',
    'stacktrace',
    'error code',
    'bug',
    'typescript',
    'javascript',
    'react',
    'python',
    'java',
    'c#',
    'c++',
    'node',
    'express',
    'sql',
    'api endpoint',
    '.js',
    '.ts',
    '.py',
    '.java',
  ];

  if (codeKeywords.some((kw) => q.includes(kw))) {
    codeScore += 2;
  }

  const docKeywords = [
    'pdf',
    'document',
    'report',
    'spec',
    'specification',
    'page',
    'section',
    'chapter',
    'manual',
  ];

  if (docKeywords.some((kw) => q.includes(kw))) {
    docScore += 2;
  }

  const ocrKeywords = [
    'image',
    'screenshot',
    'screen shot',
    'photo',
    'picture',
    'scan',
    'scanned',
    'ui',
    'interface',
  ];

  if (ocrKeywords.some((kw) => q.includes(kw))) {
    ocrScore += 2;
  }

  if (codeScore > docScore && codeScore > ocrScore) return 'code';
  if (docScore > codeScore && docScore > ocrScore) return 'doc';
  if (ocrScore > codeScore && ocrScore > docScore) return 'ocr';

  return 'any';
}

// Domain filter is deliberately soft: we try to keep only matching sourceKinds,
// but if that would drop everything we fall back to all docs. This avoids
// "no answer" situations when the heuristic gets the domain wrong.
function filterDocsByDomain(docs, domain) {
  if (!docs || !docs.length || domain === 'any') return docs || [];

  const filtered = docs.filter((doc) => {
    const kind = doc.metadata?.sourceKind;
    if (!kind) return false;
    if (domain === 'code') return kind === 'code';
    if (domain === 'doc') return kind === 'document';
    if (domain === 'ocr') return kind === 'ocr';
    return true;
  });

  // If filtering removed everything, fall back to all docs so we don't miss answers.
  return filtered.length ? filtered : docs;
}

// Converts the selected RAG snippets into a single system message that the
// model sees as "REFERENCE MATERIAL". The instructions are strict on purpose
// to discourage the model from mixing in outside knowledge when answering
// document-specific questions.
function buildContextSystemMessage(ragResult) {
  if (!ragResult || !ragResult.contextText) return null;

  return [
    'REFERENCE MATERIAL (from Chandan\'s uploaded files):',
    '',
    ragResult.contextText,
    '',
    'INSTRUCTIONS FOR ASSISTANT:',
    '- Use ONLY the reference material above when answering questions about those documents.',
    '- If the answer is not clearly supported by the reference material, say that the information is not available in the provided documents.',
    '- Do NOT invent facts that are not grounded in the reference material.',
  ].join('\n');
}

// Core RAG pipeline for a single question. Steps:
//   1) embed the question
//   2) retrieve top-K candidates by vector similarity
//   3) compute a hybrid score (vectors + keywords)
//   4) apply simple heuristics (length, density, recency, domain)
//   5) pick final chunks and derive a scalar confidence
// All scoring knobs are kept explicit to make debugging and tuning easier.
async function buildRagContext(chatId, question, { debug = false } = {}) {
  const docs = ragStoreByChatId.get(chatId);
  if (!docs || !docs.length || typeof question !== 'string' || !question.trim()) {
    return null;
  }

  try {
    const domain = detectQueryDomain(question);
    const docsForDomain = filterDocsByDomain(docs, domain);

    const questionEmbeddings = await embedTexts([question]);
    if (!Array.isArray(questionEmbeddings) || !questionEmbeddings[0]) {
      return null;
    }

    const queryVector = questionEmbeddings[0];

    // First stage: compute vector similarity and a lightweight keyword score for all candidate chunks.
    const scoredAll = docsForDomain
      .map((doc) => {
        const vectorScore = cosineSimilarity(queryVector, doc.embedding);
        const keywordScore = computeKeywordScore(question, doc.text, doc.metadata || {});
        return {
          doc,
          score: vectorScore,
          keywordScore,
        };
      })
      .filter((entry) => Number.isFinite(entry.score));

    if (!scoredAll.length) return null;

    // Sort by pure vector score first; we'll apply hybrid scoring in the second stage.
    scoredAll.sort((a, b) => b.score - a.score);
    const topK = scoredAll.slice(0, Math.min(INITIAL_RETRIEVAL_K, scoredAll.length));

    // Second stage: explicit, readable re-ranking step.
    const reranked = topK
      .map((entry) => {
        const kind = entry.doc.metadata?.sourceKind;
        const meta = entry.doc.metadata || {};
        const text = entry.doc.text || '';

        // Base hybrid score: combine vector similarity and keyword overlap.
        const vectorScore = entry.score;
        const keywordScore = entry.keywordScore ?? 0;
        let hybridScore = vectorScore * 0.7 + keywordScore * 0.3;

        // Heuristic 1: penalise very short chunks that are unlikely to contain enough context.
        const lengthChars = text.length;
        let lengthFactor = 1;
        if (lengthChars > 0 && lengthChars < 200) {
          lengthFactor = 0.85;
        } else if (lengthChars < 400) {
          lengthFactor = 0.95;
        }

        // Heuristic 2: penalise low information density (too many symbols, too little alphanumeric text).
        let infoDensity = 0;
        let densityFactor = 1;
        if (lengthChars > 0) {
          const alphaNumeric = (text.match(/[A-Za-z0-9]/g) || []).length;
          infoDensity = alphaNumeric / lengthChars;
          if (infoDensity < 0.15) {
            densityFactor = 0.85;
          } else if (infoDensity < 0.3) {
            densityFactor = 0.95;
          } else if (infoDensity > 0.65) {
            // Slight boost for dense, text-heavy chunks.
            densityFactor = 1.03;
          }
        }

        // Heuristic 3: slight recency bias based on when the chunk was indexed.
        let recencyFactor = 1;
        let recencyMs = null;
        if (typeof meta.indexedAt === 'number') {
          recencyMs = Date.now() - meta.indexedAt;
          const oneDay = 24 * 60 * 60 * 1000;
          if (recencyMs < oneDay) {
            recencyFactor = 1.05;
          } else if (recencyMs < 7 * oneDay) {
            recencyFactor = 1.02;
          } else if (recencyMs > 90 * oneDay) {
            recencyFactor = 0.97;
          }
        }

        // Heuristic 4: existing domain bias (code/doc/ocr vs inferred query domain).
        let domainFactor = 1;
        if (domain === 'code' && kind === 'code') domainFactor = 1.1;
        else if (domain === 'doc' && kind === 'document') domainFactor = 1.1;
        else if (domain === 'ocr' && kind === 'ocr') domainFactor = 1.1;
        else if (domain !== 'any') domainFactor = 0.98;

        const finalScore =
          hybridScore * lengthFactor * densityFactor * recencyFactor * domainFactor;

        return {
          ...entry,
          adjustedScore: finalScore,
          hybridScore,
          scoring: {
            vectorScore,
            keywordScore,
            hybridBase: hybridScore,
            lengthChars,
            lengthFactor,
            infoDensity,
            densityFactor,
            recencyMs,
            recencyFactor,
            domainFactor,
          },
        };
      })
      .sort((a, b) => b.adjustedScore - a.adjustedScore);

    const final = reranked.slice(0, Math.min(FINAL_CONTEXT_CHUNKS, reranked.length));

    if (!final.length) return null;

    // Derive an overall confidence score from the adjusted scores of the final chunks.
    const adjustedScores = final.map((entry) =>
      typeof entry.adjustedScore === 'number' ? entry.adjustedScore : 0
    );
    const maxAdjustedScore = adjustedScores.reduce(
      (max, value) => (value > max ? value : max),
      0
    );
    const avgAdjustedScore =
      adjustedScores.reduce((sum, value) => sum + value, 0) / adjustedScores.length;

    // Normalise scores into [0, 1] using soft caps that roughly match expected ranges.
    // This keeps the logic explainable: higher similarity + better heuristics => higher confidence.
    const normaliserBest = 0.6; // treat ~0.6+ as "very strong" match
    const normaliserAvg = 0.5; // treat ~0.5 avg as "strong" overall context
    const bestComponent = Math.max(0, Math.min(1, maxAdjustedScore / normaliserBest));
    const avgComponent = Math.max(0, Math.min(1, avgAdjustedScore / normaliserAvg));
    const confidenceScore = 0.7 * bestComponent + 0.3 * avgComponent;

    const parts = final.map((entry, index) => {
      const { doc } = entry;
      const meta = doc.metadata || {};
      const labels = [];
      if (meta.fileName) labels.push(meta.fileName);
      if (typeof meta.chunkIndex === 'number') labels.push(`chunk #${meta.chunkIndex + 1}`);
      const label = labels.length ? labels.join(' / ') : `snippet #${index + 1}`;
      return `Source ${index + 1} [${label}]:\n${doc.text}`;
    });

    const sources = final.map((entry) => {
      const meta = entry.doc.metadata || {};
      const preview = entry.doc.text.length > 260
        ? `${entry.doc.text.slice(0, 260)}Ã¢â‚¬Â¦`
        : entry.doc.text;

      return {
        file: meta.fileName || 'unknown',
        chunk: typeof meta.chunkIndex === 'number' ? meta.chunkIndex + 1 : null,
        kind: meta.sourceKind || null,
        preview,
      };
    });

    let debugInfo = undefined;
    if (debug) {
      const buildReasonForEntry = (entry, stage) => {
        const scoring = entry.scoring || {};

        const reasons = [];

        // Vector similarity is usually the main signal.
        const vectorScore =
          typeof scoring.vectorScore === 'number'
            ? scoring.vectorScore
            : typeof entry.score === 'number'
            ? entry.score
            : null;
        if (vectorScore !== null) {
          if (vectorScore >= 0.6) {
            reasons.push('high vector similarity');
          } else if (vectorScore >= 0.4) {
            reasons.push('moderate vector similarity');
          } else if (vectorScore >= 0.25) {
            reasons.push('some vector similarity');
          }
        }

        // Keyword overlap can strongly boost code / config lookups.
        const keywordScore =
          typeof scoring.keywordScore === 'number'
            ? scoring.keywordScore
            : typeof entry.keywordScore === 'number'
            ? entry.keywordScore
            : null;
        if (keywordScore !== null && keywordScore >= 0.2) {
          if (keywordScore >= 0.6) {
            reasons.push('strong keyword match');
          } else if (keywordScore >= 0.4) {
            reasons.push('keyword match');
          } else {
            reasons.push('weak keyword match');
          }
        }

        // Domain factor reflects whether the chunk matches the inferred query domain.
        if (typeof scoring.domainFactor === 'number') {
          if (scoring.domainFactor > 1.05) {
            reasons.push('domain match');
          } else if (scoring.domainFactor < 0.99) {
            reasons.push('domain mismatch penalty');
          }
        }

        // Length and density heuristics.
        if (typeof scoring.lengthFactor === 'number' && scoring.lengthFactor < 1) {
          reasons.push('short chunk penalty');
        }

        if (typeof scoring.densityFactor === 'number') {
          if (scoring.densityFactor > 1.02) {
            reasons.push('high information density');
          } else if (scoring.densityFactor < 0.9) {
            reasons.push('low information density penalty');
          }
        }

        // Recency bias.
        if (typeof scoring.recencyFactor === 'number') {
          if (scoring.recencyFactor > 1.02) {
            reasons.push('recently indexed document');
          } else if (scoring.recencyFactor < 0.99) {
            reasons.push('old document penalty');
          }
        }

        if (!reasons.length) {
          if (stage === 'retrieved') {
            return 'Candidate because: baseline similarity passed initial filter.';
          }
          if (stage === 'reranked') {
            return 'Ranked because: hybrid score was competitive after heuristics.';
          }
          return 'Selected because: hybrid score remained competitive after all heuristics.';
        }

        const prefix =
          stage === 'final'
            ? 'Selected because: '
            : stage === 'reranked'
            ? 'Ranked because: '
            : 'Candidate because: ';

        return `${prefix}${reasons.join(' + ')}.`;
      };

      const summariseEntry = (entry, stage) => {
        const meta = entry.doc.metadata || {};
        const text = entry.doc.text || '';
        const preview = text.length > 200 ? `${text.slice(0, 200)}Ã¢â‚¬Â¦` : text;
        return {
          file: meta.fileName || 'unknown',
          chunk: typeof meta.chunkIndex === 'number' ? meta.chunkIndex + 1 : null,
          kind: meta.sourceKind || null,
          score: entry.score, // pure vector similarity
          keywordScore: entry.keywordScore ?? 0,
          adjustedScore: entry.adjustedScore ?? null, // final score after all heuristics
          // Detailed breakdown of how the score was derived (only present for reranked/final).
          scoring: entry.scoring || null,
          reason: buildReasonForEntry(entry, stage),
          preview,
        };
      };

      debugInfo = {
        domain,
        totalIndexedChunks: docs.length,
        candidateChunks: docsForDomain.length,
        retrieved: topK.map((entry) => summariseEntry(entry, 'retrieved')),
        reranked: reranked.map((entry) => summariseEntry(entry, 'reranked')),
        final: final.map((entry) => summariseEntry(entry, 'final')),
        confidence: {
          score: confidenceScore,
          threshold: RAG_CONFIDENCE_THRESHOLD,
          maxAdjustedScore,
          avgAdjustedScore,
        },
      };
    }

    return {
      contextText: parts.join('\n\n'),
      sources,
      debug: debugInfo,
      // Lightweight scalar that callers can use for conservative fallback behaviour.
      confidence: confidenceScore,
    };
  } catch (err) {
    // An Ollama failure must reach the user; answering without their documents would be misleading.
    if (err?.status && err?.code) throw err;
    console.error('[rag] Failed to build RAG context', err);
    return null;
  }
}

// P1.3: a dependency being down is reported in the body, never as a 5xx.
app.get('/api/health', asyncRoute(async (req, res) => {
  res.json(await getHealth(config));
}));

app.get('/api/chats', (req, res) => {
  res.json(chatStore.list());
});

app.get('/api/chats/:id', (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
  }

  const chat = chatStore.load(id);
  if (!chat) {
    return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
  }

  return res.json(chat);
});

app.post('/api/chats', (req, res) => {
  res.status(201).json(chatStore.create());
});

app.patch('/api/chats/:id', (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
  }

  const rawTitle = req.body && typeof req.body.title === 'string' ? req.body.title : null;
  if (!rawTitle) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid body. Expected { "title": string }');
  }

  const title = rawTitle.trim();
  if (!title) {
    return sendError(res, 400, 'BAD_REQUEST', 'Title must not be empty');
  }

  const saved = chatStore.rename(id, title);
  if (!saved) {
    return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
  }

  return res.json(saved);
});

app.delete('/api/chats/:id', (req, res) => {
  const { id } = req.params;
  if (!isUuid(id)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
  }

  chatStore.remove(id);
  resetRag(id);
  return res.status(204).send();
});

app.post('/api/chat/reset', (req, res) => {
  const chatId = req.body?.chatId;
  if (chatId !== undefined && !isUuid(chatId)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
  }
  if (chatId) {
    resetRag(chatId);
  }
  return res.json({ ok: true });
});

app.post('/api/upload', upload.array('files'), asyncRoute(async (req, res) => {
  const chatId = req.body?.chatId;
  if (!isUuid(chatId)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Upload needs a valid chatId form field');
  }
  const files = Array.isArray(req.files) ? req.files : [];

  if (!files.length) {
    return sendError(res, 400, 'BAD_REQUEST', 'No files uploaded');
  }
  if (!chatStore.load(chatId)) {
    return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
  }

  const reports = await indexFilesForSession(chatId, files);
  if (chatStore.isDeleted(chatId)) {
    resetRag(chatId);
    return sendError(res, 404, 'NOT_FOUND', 'This chat was deleted');
  }
  return res.json({ files: reports });
}));

app.post('/api/chat', asyncRoute(async (req, res) => {
  const { message, mode, ragDebug, chatId: rawChatId } = req.body ?? {};
  const chatId =
    typeof rawChatId === 'string' && rawChatId.trim().length > 0
      ? rawChatId.trim()
      : null;

  if (chatId && !isUuid(chatId)) {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
  }

  if (typeof message !== 'string') {
    return sendError(res, 400, 'BAD_REQUEST', 'Invalid body. Expected { "message": string }');
  }
  if (!message.trim()) {
    return sendError(res, 400, 'BAD_REQUEST', 'Message is empty');
  }

  if (req.body?.reset === true && chatId) {
    resetRag(chatId);
  }

  // The user's message is on disk before the model is called (audit H5). A deleted or unknown
  // chat is never recreated (audit M16).
  let turn = null;
  if (chatId) {
    turn = chatStore.addUserMessage(chatId, message);
    if (!turn) {
      return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
    }
  }

  try {
    const history = turn?.history ?? [];
    const effectiveDebug = GLOBAL_RAG_DEBUG || Boolean(ragDebug);

    const ragResult = await buildRagContext(chatId, message, { debug: effectiveDebug });

    // If we have RAG context but the overall confidence is below our threshold,
    // short-circuit to a conservative fallback instead of asking the model to
    // synthesise an answer from weak evidence.
    const weakEvidence = Boolean(
      ragResult && typeof ragResult.confidence === 'number' && ragResult.confidence < RAG_CONFIDENCE_THRESHOLD
    );

    let reply;
    if (weakEvidence) {
      reply = "I don't have enough reliable information in the provided documents to answer this confidently.";
    } else {
      const messagesForOllama = [
        { role: 'system', content: buildSystemPrompt(mode) },
        ...history,
      ];

      const contextSystemMessage = buildContextSystemMessage(ragResult);
      if (contextSystemMessage) {
        messagesForOllama.push({ role: 'system', content: contextSystemMessage });
      }

      messagesForOllama.push({ role: 'user', content: message });

      const ollamaRes = await fetch(`${OLLAMA_HOST}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: CHAT_MODEL,
          stream: false,
          messages: messagesForOllama,
          think: false,
          keep_alive: KEEP_ALIVE,
          options: { num_ctx: NUM_CTX, num_predict: NUM_PREDICT, temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      });

      if (!ollamaRes.ok) {
        const text = await ollamaRes.text().catch(() => '');
        console.error(`[chat ${res.locals.requestId}] Ollama HTTP ${ollamaRes.status}: ${text.slice(0, 300)}`);
        throw ollamaFailure(mapOllamaHttpError(ollamaRes.status, text, CHAT_MODEL));
      }

      const data = await ollamaRes.json();
      reply = data?.message?.content;
      if (typeof reply !== 'string') {
        throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama response missing message.content' });
      }
    }

    let chat = null;
    if (chatId) {
      chat = chatStore.addReply(chatId, turn.messageId, reply);
      if (!chat) {
        return sendError(res, 404, 'NOT_FOUND', 'This chat was deleted');
      }
    }

    const responsePayload = {
      // keep existing field so the current frontend continues to work unchanged
      reply,
      // more explicit name for future frontend work
      answer: reply,
      mode: resolveMode(mode),
      sources: ragResult?.sources ?? [],
    };

    if (ragResult?.debug && (effectiveDebug || weakEvidence)) {
      responsePayload.ragDebug = ragResult.debug;
    }
    if (chat) {
      responsePayload.chatId = chatId;
      responsePayload.chat = { id: chatId, title: chat.title, updatedAt: chat.updatedAt };
    }

    return res.json(responsePayload);
  } catch (err) {
    const failure = Number.isInteger(err?.status) && typeof err?.code === 'string' ? err : mapOllamaError(err);
    console.error(`[chat ${res.locals.requestId}] failed:`, err, 'cause:', err?.cause);
    if (turn) {
      try {
        chatStore.markFailed(chatId, turn.messageId, failure.code);
      } catch (saveError) {
        console.error(`[chat ${res.locals.requestId}] could not mark the message as failed`, saveError);
      }
    }
    return sendError(res, failure.status, failure.code, failure.message);
  }
}));

// Unknown routes (including the old pre-/api paths) get a JSON 404.
app.use((req, res) => sendError(res, 404, 'NOT_FOUND', 'No such route'));

// Audit L5/L6/L20: every error becomes JSON, never an HTML stack trace. The stack is logged server-side only.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  let status = Number(err?.status) || 500;
  let code = err?.code || 'INTERNAL';
  if (err?.type === 'entity.too.large') { status = 413; code = 'PAYLOAD_TOO_LARGE'; }
  else if (err?.type === 'entity.parse.failed') { status = 400; code = 'BAD_REQUEST'; }
  else if (err instanceof multer.MulterError) { status = 400; code = err.code; }
  if (status >= 500) console.error(`[error ${res.locals?.requestId}]`, req.method, req.path, err);
  // 5xx messages are hidden unless we marked them as safe to show (expose).
  const message = status >= 500 && !err?.expose ? 'Internal server error' : String(err?.message || 'Bad request');
  return sendError(res, status, String(code), message);
});

process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

// Audit H1: config refuses any HOST that is not loopback, so this never listens on the Wi-Fi/LAN interfaces.
app.listen(PORT, HOST, () => {
  console.log(`Backend listening on http://${HOST}:${PORT} (loopback only, token required)`);
  console.log('[config]', JSON.stringify(redactedSummary(config)));
  runStartupChecks(config).catch((err) => console.error('[startup] checks failed:', err));
  const missing = missingLanguageData(TESSDATA_DIR, OCR_LANG);
  if (missing.length) {
    console.warn(`[startup] WARNING: OCR language data missing in ${TESSDATA_DIR}. Fix: put ${missing.map((l) => `${l}.traineddata`).join(', ')} there (see README). Images cannot be read until then.`);
  }
});

// Stop the OCR worker thread before leaving.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    ocr.shutdown()
      .catch((err) => console.error('[ocr] shutdown failed:', err))
      .finally(() => process.exit(0));
  });
}
