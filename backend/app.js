// Builds the Express app (Master B P2.1). It never listens: server.js does that, and tests import this file.
import express from 'express';
import crypto from 'crypto';
import path from 'path';
import multer from 'multer';
import pdfParse from 'pdf-parse';

import { getHealth } from './src/health.js';
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from './src/ollama-errors.js';
import { createChatStore } from './src/chat-store.js';
import { createOcr, OCR_TIMEOUT_MS } from './src/ocr.js';
import { createOllama } from './src/llm/ollama.js';
import { openSse } from './src/lib/sse.js';
import {
  DEFAULT_MODE, MODES, PROMPT_VERSION, TEMPERATURE_BY_MODE, buildSystemPrompt, isMode,
} from './src/llm/prompts/index.js';
import { checkProfilePatch, createProfileStore } from './src/profile.js';
import { planContext } from './src/chat/context.js';
import { SUMMARY_FORMAT, readSummary, summaryMessages } from './src/chat/summary.js';
import { estimateTokens, kindOf, updateRatio } from './src/llm/budget.js';
import { isUuid } from './src/lib/ids.js';
import { chunkBySourceKind, inferSourceKind } from './src/rag/chunk.js';
import { computeKeywordScore, cosineSimilarity, detectQueryDomain, filterDocsByDomain } from './src/rag/score.js';
import { contextMessage, decideInjection, isDirected } from './src/rag/gate.js';
import { createIndexStore, isFileId } from './src/rag/index-store.js';

// Safety bound only: what really goes into a prompt is decided by the token budget (P2.3).
const MAX_HISTORY_MESSAGES = 1000;

// Central RAG configuration. These values are tuned for stability rather than
// aggressiveness. If you change them, do it deliberately and re-run npm run eval:rag.
//
// MAX_RAG_DOCUMENTS:
//   Upper bound on in-memory chunks per session. Higher values increase recall
//   but also memory usage. Safe range: 200-2000.
//
// INITIAL_RETRIEVAL_K:
//   Depth of the first-stage vector search. Too low misses candidates; too high
//   wastes work on weak matches. Safe range: 5-20.
//
// FINAL_CONTEXT_CHUNKS:
//   How many chunks are actually injected into the prompt. More chunks give
//   more context but also increase prompt length and risk of dilution.
//   Safe range: 2-6.
//
// RAG_MIN_CONFIDENCE (config, P2.7):
//   Below this top cosine, a document-directed question is told "your files do not cover this".
//   Set from the eval's out-of-scope questions; re-run eval:rag before changing it. Default 0.29 (P2.8).
//
// EMBEDDING_MODEL:
//   Name of the Ollama embedding model. Changing this will change behaviour
//   and should be treated as a new configuration, not a tuning knob.
const MAX_RAG_DOCUMENTS = 1000;
const INITIAL_RETRIEVAL_K = 10;
const FINAL_CONTEXT_CHUNKS = 4;
// The old fixed 0.35 gate (audit H4) is gone: the P2.7 gate uses RAG_MIN_CONFIDENCE from config.

// Types we cannot read yet. Reading them as text would index garbage.
const UNSUPPORTED_EXT = /\.(docx?|pptx?|xlsx?|od[tsp]|zip|rar|7z|gz|tar|exe|dll|msi|bin|iso|mp3|wav|mp4|mov|avi|mkv)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|webp|tiff?)$/i;

// The citation label of a chunk. Indexes built before P2.8 have no label, so it is rebuilt from the old fields.
function chunkLabel(meta, index) {
  if (meta.label) return meta.label;
  if (meta.fileName && typeof meta.chunkIndex === 'number') return `${meta.fileName} #${meta.chunkIndex + 1}`;
  return meta.fileName || `snippet #${index + 1}`;
}

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message, requestId: res.locals?.requestId } });
}

// Wrap async route handlers so a rejected promise reaches the error middleware instead of crashing Node.
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function createApp(config) {
  const {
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
    ragMinConfidence: RAG_MIN_CONFIDENCE,
  } = config;
  const API_TOKEN_BUF = Buffer.from(API_TOKEN);
  const ALLOWED_ORIGINS = new Set(config.allowedOrigins);
  const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
  const ollama = createOllama(OLLAMA_HOST);
  const EMBEDDING_MODEL = EMBED_MODEL;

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
    return next();
  });
  // Mounted on the path, not compared by hand: Express matches routes without regard to letter case, and a
  // string test on req.path let "/API/..." through without the token.
  app.use('/api', (req, res, next) => {
    const auth = String(req.headers.authorization || '');
    const given = Buffer.from(auth.startsWith('Bearer ') ? auth.slice(7) : '');
    if (given.length !== API_TOKEN_BUF.length || !crypto.timingSafeEqual(given, API_TOKEN_BUF)) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Missing or wrong API token');
    }
    return next();
  });
  app.use(express.json({ limit: '2mb' }));

  const CHATS_ROOT = path.join(DATA_DIR, 'chats');
  const profileStore = createProfileStore(path.join(DATA_DIR, 'memory', 'profile.json'));
  profileStore.ensure();

  const chatStore = createChatStore(CHATS_ROOT, { maxHistory: MAX_HISTORY_MESSAGES });
  // P2.7: each chat's document index is persisted under <DATA_DIR>/index (survives restarts).
  const indexStore = createIndexStore(path.join(DATA_DIR, 'index'), { model: EMBEDDING_MODEL, maxChunks: MAX_RAG_DOCUMENTS });
  const ocr = createOcr({ lang: OCR_LANG, tessdataDir: TESSDATA_DIR });

  function resetRag(chatId) {
    indexStore.remove(chatId);
  }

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
        // pdf-parse's own page renderer, but the text is kept per page so chunks carry page numbers (M25).
        const pages = [];
        const pagerender = async (pageData) => {
          const content = await pageData.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false });
          let lastY;
          let text = '';
          for (const item of content.items) {
            text += lastY === item.transform[5] || !lastY ? item.str : `\n${item.str}`;
            lastY = item.transform[5];
          }
          pages[(pageData.pageNumber ?? pages.length + 1) - 1] = text;
          return text;
        };
        const data = await pdfParse(file.buffer, { pagerender });
        return { text: typeof data?.text === 'string' ? data.text : '', pages: Array.from(pages, (p) => p ?? '') };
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

  // Thin wrapper around Ollama's embedding endpoint. Texts in, one vector per text out. A failure throws
  // with a clear code (OLLAMA_DOWN, MODEL_MISSING, TIMEOUT, UPSTREAM) so the caller can tell the user.
  async function embedTexts(texts) {
    const input = texts.filter((t) => typeof t === 'string' && t.trim().length > 0);
    if (!input.length) return [];

    let res;
    try {
      res = await ollama.embed(
        { model: EMBEDDING_MODEL, input, keep_alive: KEEP_ALIVE, options: { num_gpu: 0 } },
        { signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS) },
      );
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

    const fileEntries = [];
    for (const file of files) {
      // A stable id per file content (first 12 hex of SHA-256): chunk ids and DELETE /api/documents use it.
      const sha256 = crypto.createHash('sha256').update(file.buffer ?? Buffer.alloc(0)).digest('hex');
      const fileId = sha256.slice(0, 12);
      const report = { name: file.originalname, fileId, status: 'indexed', chunks: 0, chars: 0, warnings: [] };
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
        pages: extracted.pages,
      });
      if (!chunkObjects.length) {
        report.status = 'empty';
        report.warnings.push('No text was found in this file');
        continue;
      }

      report.chunks = chunkObjects.length;
      report.chars = extracted.text.trim().length;
      fileEntries.push({
        fileId, name: file.originalname, kind: sourceKind, sha256, chunks: report.chunks, chars: report.chars, indexedAt,
      });
      for (let i = 0; i < chunkObjects.length; i += 1) {
        const chunk = chunkObjects[i];
        texts.push(chunk.text);
        metadatas.push({
          fileId,
          fileName: file.originalname,
          mimeType: file.mimetype,
          chunkIndex: i,
          sourceKind,
          functionName: chunk.functionName || null,
          // P2.8: citation label ("<file> p.3", "<file> L10-L42", "<file> #2"), where it came from, and a hash.
          label: chunk.label,
          page: chunk.page ?? null,
          lines: chunk.lines ?? null,
          sha256: chunk.sha256,
          indexedAt,
        });
      }
    }

    if (!texts.length) return reports;

    const embeddings = await embedTexts(texts);
    const docs = embeddings.map((embedding, index) => ({
      // Stable chunk id: <fileId>-<chunk number> (book 8.7.5).
      id: `${metadatas[index].fileId}-${String(metadatas[index].chunkIndex).padStart(4, '0')}`,
      text: texts[index],
      embedding,
      metadata: metadatas[index],
    }));

    // Uploading the same file again replaces its old chunks instead of duplicating them.
    const existing = indexStore.get(chatId);
    if (existing) {
      for (const entry of fileEntries) {
        if (existing.files.some((f) => f.fileId === entry.fileId)) indexStore.removeFile(chatId, entry.fileId);
      }
    }
    indexStore.add(chatId, fileEntries, docs);

    return reports;
  }

  // Core RAG pipeline for a single question. Steps:
  //   1) embed the question
  //   2) retrieve top-K candidates by vector similarity
  //   3) compute a hybrid score (vectors + keywords)
  //   4) apply simple heuristics (length, density, recency, domain)
  //   5) pick final chunks and derive a scalar confidence
  // All scoring knobs are kept explicit to make debugging and tuning easier.
  async function buildRagContext(chatId, question, { debug = false } = {}) {
    const docs = indexStore.get(chatId)?.chunks;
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
        return `Source ${index + 1} [${chunkLabel(meta, index)}]:\n${doc.text}`;
      });

      const sources = final.map((entry) => {
        const meta = entry.doc.metadata || {};
        // (This used to end with a double-encoded "..." character that showed as garbage in the Sources panel.)
        const preview = entry.doc.text.length > 260
          ? `${entry.doc.text.slice(0, 260)}…`
          : entry.doc.text;

        return {
          fileId: meta.fileId || null,
          chunkId: entry.doc.id,
          label: chunkLabel(meta, 0),
          file: meta.fileName || 'unknown',
          chunk: typeof meta.chunkIndex === 'number' ? meta.chunkIndex + 1 : null,
          kind: meta.sourceKind || null,
          preview,
        };
      });

      // What the eval reads (P2.6): the ranking as it is, with the raw cosine next to the adjusted score.
      // The chat route adds `injected` once the token budget has decided how many chunks are really sent.
      const debugInfo = !debug ? undefined : {
        final: reranked.map((entry, index) => ({
          chunkId: entry.doc.id,
          file: entry.doc.metadata?.fileName || 'unknown',
          rank: index + 1,
          score: entry.adjustedScore,
          cosine: entry.score,
          textPreview: entry.doc.text.slice(0, 200),
          text: entry.doc.text,
        })),
        confidence: confidenceScore,
        topCosine: reranked[0].score,
        threshold: RAG_MIN_CONFIDENCE,
        chunksIndexed: docs.length,
      };

      return {
        contextText: parts.join('\n\n'),
        parts,
        sources,
        debug: debugInfo,
        // Lightweight scalar that callers can use for conservative fallback behaviour.
        confidence: confidenceScore,
        // P2.7 gate input (book 8.7.6): the best raw cosine of the question against any chunk.
        topCosine: reranked[0]?.score ?? null,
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

  app.get('/api/profile', (req, res) => {
    res.json(profileStore.get());
  });

  app.patch('/api/profile', (req, res) => {
    const { patch, error } = checkProfilePatch(req.body);
    if (error) return sendError(res, 400, 'BAD_REQUEST', error);
    return res.json(profileStore.update(patch));
  });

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

  // P2.7: the files indexed in one chat.
  app.get('/api/documents', (req, res) => {
    const chatId = req.query?.chatId;
    if (!isUuid(chatId)) return sendError(res, 400, 'BAD_REQUEST', 'Needs ?chatId=<chat id>');
    if (!chatStore.load(chatId)) return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
    return res.json({ files: indexStore.listFiles(chatId) });
  });

  // P2.7: forget one file of a chat (its chunks go with it).
  app.delete('/api/documents/:fileId', (req, res) => {
    const { fileId } = req.params;
    const chatId = req.query?.chatId;
    if (!isFileId(fileId) || !isUuid(chatId)) {
      return sendError(res, 400, 'BAD_REQUEST', 'Needs a file id and ?chatId=<chat id>');
    }
    if (!indexStore.removeFile(chatId, fileId)) return sendError(res, 404, 'NOT_FOUND', 'File not found in this chat');
    return res.status(204).send();
  });

  // Tokens per character, learned per model from what Ollama reports.
  const ratioByModel = new Map();
  const seedFor = (id) => parseInt(crypto.createHash('sha256').update(String(id)).digest('hex').slice(0, 7), 16);

  // One extra model call that folds the turns which no longer fit into the chat's summary. If it fails,
  // the answer is still given, without them, and the summary is tried again next time.
  const summarise = async (chatId, plan, signal) => {
    const ratio = ratioByModel.get(CHAT_MODEL) ?? 0.25;
    try {
      const res = await ollama.chat({
        model: CHAT_MODEL,
        stream: false,
        think: false,
        keep_alive: KEEP_ALIVE,
        format: SUMMARY_FORMAT,
        messages: summaryMessages({
          previous: plan.previous,
          evicted: plan.evicted,
          maxChars: Math.floor((NUM_CTX - 800) / (ratio * 1.4)),
        }),
        options: { num_ctx: NUM_CTX, num_predict: 300, temperature: 0 },
      }, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const summary = readSummary((await res.json()).message?.content);
      if (!summary) throw new Error('empty summary');
      chatStore.setSummary(chatId, { summary, uptoMessageId: plan.evicted.at(-1).id });
      return summary;
    } catch (err) {
      if (signal.aborted) throw err;
      console.warn(`[chat] could not summarise ${plan.evicted.length} older messages:`, err?.message ?? err);
      return plan.previous;
    }
  };

  // Numbers from the last chunk of a streamed answer.
  const usageOf = (final, ttftMs) => ({
    in: final.prompt_eval_count ?? null,
    out: final.eval_count ?? null,
    finishReason: final.done_reason ?? 'stop',
    ttftMs,
    tokPerSec: final.eval_count && final.eval_duration
      ? Math.round((final.eval_count / (final.eval_duration / 1e9)) * 10) / 10
      : null,
  });

  const asFailure = (err) =>
    Number.isInteger(err?.status) && typeof err?.code === 'string' ? err : mapOllamaError(err);

  // Answers with server-sent events: meta, token..., then done or error (P2.2). Anything that fails before
  // the stream starts (bad input, unknown chat, embedding failure) is a normal JSON error with its status.
  app.post('/api/chat', asyncRoute(async (req, res) => {
    const startedAt = Date.now();
    const { message, mode, ragDebug, chatId: rawChatId, attachments: rawAttachments, askFiles } = req.body ?? {};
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
    if (mode !== undefined && !isMode(mode)) {
      return sendError(res, 400, 'BAD_REQUEST', `Unknown mode. Use one of: ${MODES.join(', ')}`);
    }
    const chatMode = mode ?? DEFAULT_MODE;
    // P2.7: files attached in this turn travel as data (fileIds), never pasted into the message text.
    if (rawAttachments !== undefined && (!Array.isArray(rawAttachments) || rawAttachments.length > 10 || !rawAttachments.every(isFileId))) {
      return sendError(res, 400, 'BAD_REQUEST', 'attachments must be a list of up to 10 file ids');
    }
    if (askFiles !== undefined && typeof askFiles !== 'boolean') {
      return sendError(res, 400, 'BAD_REQUEST', 'askFiles must be true or false');
    }

    if (req.body?.reset === true && chatId) {
      resetRag(chatId);
    }

    const indexedFiles = chatId ? indexStore.listFiles(chatId) : [];
    const attached = (rawAttachments ?? [])
      .map((fileId) => indexedFiles.find((f) => f.fileId === fileId))
      .filter(Boolean)
      .map(({ fileId, name }) => ({ fileId, name }));

    // The user's message is on disk before the model is called (audit H5). A deleted or unknown
    // chat is never recreated (audit M16).
    let turn = null;
    if (chatId) {
      turn = chatStore.addUserMessage(chatId, message, attached.length ? { attachments: attached } : undefined);
      if (!turn) {
        return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
      }
    }

    // Stop button or closed tab: stop the model. This listens on res, not req: req 'close' fires as soon as
    // the request body has been read, which says nothing about the client.
    const stopped = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) stopped.abort();
    });

    const logFailure = (err) =>
      console.error(`[chat ${res.locals.requestId}] failed:`, err, 'cause:', err?.cause);
    const markFailed = (code) => {
      if (!turn) return;
      try {
        chatStore.markFailed(chatId, turn.messageId, code);
      } catch (saveError) {
        console.error(`[chat ${res.locals.requestId}] could not mark the message as failed`, saveError);
      }
    };

    const wantDebug = ragDebug === true;
    let ragResult;
    try {
      ragResult = await buildRagContext(chatId, message, { debug: wantDebug || RAG_DEBUG });
    } catch (err) {
      const failure = asFailure(err);
      logFailure(err);
      markFailed(failure.code);
      return sendError(res, failure.status, failure.code, failure.message);
    }

    // P2.7 gate (book 8.7.6, audit H4): the model is always called; only what it is given changes.
    const directed = isDirected(message, {
      attachmentsThisTurn: attached.length,
      askFiles: askFiles === true,
      fileNames: indexedFiles.map((f) => f.name),
    });
    const decision = decideInjection({
      directed,
      confidence: ragResult?.topCosine ?? null,
      threshold: RAG_MIN_CONFIDENCE,
      hasChunks: Boolean(ragResult?.parts?.length),
      hasFiles: indexedFiles.length > 0,
    });
    const injects = decision === 'cite' || decision === 'background';

    const system = buildSystemPrompt(chatMode, { ...profileStore.get(), model: CHAT_MODEL });
    const ratio = ratioByModel.get(CHAT_MODEL);
    const plan = planContext({
      numCtx: NUM_CTX,
      numPredict: NUM_PREDICT,
      estimate: (text) => estimateTokens(text, kindOf(text), ratio),
      system,
      user: message,
      history: turn?.history,
      summary: turn?.summary,
      ragParts: injects ? ragResult?.parts : undefined,
    });
    // Only the chunks that fit are sent, so only their sources are listed. Nothing injected -> no sources.
    const sentChunks = injects ? plan.chunks : 0;
    const contextText = injects && ragResult?.parts ? ragResult.parts.slice(0, sentChunks).join('\n\n') : '';
    const sources = injects && ragResult?.sources ? ragResult.sources.slice(0, sentChunks) : [];

    // Retrieval details go out only when this request asked for them, in the done event.
    const retrieval = ragResult?.debug ?? { final: [], confidence: null };
    retrieval.gate = { directed, decision, topCosine: ragResult?.topCosine ?? null, threshold: RAG_MIN_CONFIDENCE };
    if (retrieval.final.length) retrieval.final = retrieval.final.map((c) => ({ ...c, injected: c.rank <= sentChunks }));
    if (RAG_DEBUG) {
      const top = retrieval.final.slice(0, FINAL_CONTEXT_CHUNKS).map((c) => `${c.file}:${c.score.toFixed(3)}`).join(' ');
      console.log(`[rag ${res.locals.requestId}] confidence=${retrieval.confidence?.toFixed(3) ?? '-'} ${top}`);
    }

    const sse = openSse(res);
    const meta = {
      chatId,
      userMessageId: turn?.messageId ?? null,
      model: CHAT_MODEL,
      mode: chatMode,
      sources,
    };
    if (turn) meta.chat = turn.chat;
    sse.send('meta', meta);

    let reply = '';
    let ttftMs = null;
    const addToken = (text) => {
      ttftMs ??= Date.now() - startedAt;
      reply += text;
      sse.send('token', { t: text });
    };

    const seed = turn ? seedFor(turn.messageId) : undefined;
    const flags = {};

    try {
      let final = null;
      {
        const signal = AbortSignal.any([stopped.signal, AbortSignal.timeout(OLLAMA_TIMEOUT_MS)]);
        const summary = plan.evicted.length ? await summarise(chatId, plan, signal) : plan.previous;

        const messagesForOllama = [{ role: 'system', content: system }];
        if (summary) {
          messagesForOllama.push({ role: 'system', content: `Earlier in this conversation (summary): ${summary}` });
        }
        messagesForOllama.push(...plan.kept.map(({ role, content }) => ({ role, content })));
        const contextSystemMessage = contextMessage(decision, contextText, { fileNames: indexedFiles.map((f) => f.name) });
        if (contextSystemMessage) {
          messagesForOllama.push({ role: 'system', content: contextSystemMessage });
        }
        messagesForOllama.push({ role: 'user', content: message });

        // An empty answer is asked for once more with another seed, then reported.
        for (let attempt = 0; attempt < 2 && !reply; attempt += 1) {
          final = null;
          const stream = ollama.chatStream({
            model: CHAT_MODEL,
            messages: messagesForOllama,
            think: false,
            keep_alive: KEEP_ALIVE,
            options: {
              num_ctx: NUM_CTX,
              num_predict: NUM_PREDICT,
              temperature: TEMPERATURE_BY_MODE[chatMode],
              ...(seed === undefined ? {} : { seed: seed + attempt }),
            },
          }, { signal });

          for await (const part of stream) {
            if (part.message?.content) addToken(part.message.content);
            if (part.done) final = part;
          }
          stopped.signal.throwIfAborted();
          if (!final) {
            throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama ended the answer early' });
          }
          if (final.done_reason !== 'stop') break;
        }
        if (!reply && final.done_reason === 'stop') {
          throw ollamaFailure({ status: 502, code: 'EMPTY_REPLY', message: 'The model returned an empty answer' });
        }

        const promptChars = messagesForOllama.reduce((sum, m) => sum + m.content.length, 0);
        const measured = updateRatio(ratioByModel.get(CHAT_MODEL), final.prompt_eval_count, promptChars);
        if (measured) ratioByModel.set(CHAT_MODEL, measured);
        if (final.done_reason === 'length') flags.cutOff = true;
        // A prompt this close to the window means Ollama may have cut the oldest part off.
        if (final.prompt_eval_count >= NUM_CTX - NUM_PREDICT) flags.truncated = true;
      }

      const usage = final ? usageOf(final, ttftMs) : null;
      let messageId = null;
      if (turn) {
        const stored = {
          prompt_version: PROMPT_VERSION,
          mode: chatMode,
          // P2.7: citations are stored with the answer so the Sources panel survives a reload (audit L8).
          ...(sources.length ? { sources } : {}),
          rag: { decision, topCosine: ragResult?.topCosine ?? null },
          ...(usage ? { usage, seed } : {}),
          ...(Object.keys(flags).length ? { flags } : {}),
        };
        const saved = chatStore.addReply(chatId, turn.messageId, reply, stored);
        if (!saved) {
          sse.send('error', { code: 'NOT_FOUND', message: 'This chat was deleted', requestId: res.locals.requestId });
          return;
        }
        messageId = saved.replyId;
      }
      sse.send('done', { messageId, usage, flags, ...(wantDebug ? { ragDebug: retrieval } : {}) });
    } catch (err) {
      if (stopped.signal.aborted) {
        // Keep what was already written. With nothing written, the message can simply be retried.
        if (!reply) {
          markFailed('STOPPED');
        } else if (turn) {
          try {
            chatStore.addReply(chatId, turn.messageId, reply, {
              prompt_version: PROMPT_VERSION,
              mode: chatMode,
              ...(sources.length ? { sources } : {}),
              flags: { stopped: true },
              usage: { in: null, out: null, finishReason: 'stopped', ttftMs, tokPerSec: null },
              seed,
            });
          } catch (saveError) {
            console.error(`[chat ${res.locals.requestId}] could not save the stopped answer`, saveError);
          }
        }
        return;
      }
      const failure = asFailure(err);
      logFailure(err);
      markFailed(failure.code);
      sse.send('error', { code: failure.code, message: failure.message, requestId: res.locals.requestId });
    } finally {
      sse.close();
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

  app.locals.shutdown = () => ocr.shutdown();
  return app;
}
