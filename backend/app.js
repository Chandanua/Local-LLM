// Builds the Express app (Master B P2.1). It never listens: server.js does that, and tests import this file.
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import multer from 'multer';
import pdfParse from 'pdf-parse';

import { getHealth } from './src/health.js';
import { mapOllamaError, mapOllamaHttpError, ollamaFailure } from './src/ollama-errors.js';
import { createSqlChatStore } from './src/chat/sql-store.js';
import { importJsonChats } from './src/db/import-json-chats.js';
import { createOcr, OCR_TIMEOUT_MS } from './src/ocr.js';
import { createStt, SttError } from './src/voice/stt.js';
import { MAX_AUDIO_BYTES, parseWav } from './src/voice/wav.js';
import { createTts, TtsError } from './src/voice/tts.js';
import { createFullSpeed } from './src/voice/fullspeed.js';
import { createSpeaker } from './src/voice/speaker.js';
import { cleanForSpeech } from './src/voice/sentences.js';
import { isTtsVoice, listTtsVoices } from './src/voice/voices.js';
import { createCardWatch } from './src/llm/card.js';
import { createFinder, drivesHere, namesIn } from './src/files/find.js';
import { showFile } from './src/files/show.js';
import { realPlace } from './src/files/place.js';
import { createFolderList } from './src/files/his-folders.js';
import { createGiven } from './src/files/given.js';
import { createUndo } from './src/files/undo.js';
import { wantsChange, wantsFile } from './src/honesty/done-means.js';
import { createFolders } from './src/tools/folders.js';
import { createDownloadTool } from './src/tools/download.js';
import { askHim } from './src/tools/ask.js';
import { createLookup, createWebSearchTool, lookupReply, planLookup } from './src/tools/web-search.js';
import { createPackageTool } from './src/tools/packages.js';
import { createReady } from './src/llm/ready.js';
import { createOllama } from './src/llm/ollama.js';
import { createKept } from './src/llm/kept.js';
import { createVm } from './src/llm/vm.js';
import { createModels } from './src/llm/models.js';
import { chosenModel, createReplace } from './src/llm/replace.js';
import { openSse } from './src/lib/sse.js';
import {
  PROMPT_VERSION, buildSystemPrompt, temperatureFor,
} from './src/llm/prompts/index.js';
import { checkProfilePatch } from './src/profile.js';
import { createMemoryStore, KINDS as FACT_KINDS } from './src/memory/store.js';
import { createProfileView } from './src/memory/profile-view.js';
import { createMemoryService } from './src/memory/service.js';
import { createMemoryTools } from './src/tools/memory.js';
import { planContext } from './src/chat/context.js';
import { SUMMARY_FORMAT, readSummary, summaryMessages } from './src/chat/summary.js';
import { estimateTokens, kindOf, updateRatio } from './src/llm/budget.js';
import { isUuid } from './src/lib/ids.js';
import { chunkBySourceKind, inferSourceKind } from './src/rag/chunk.js';
import { cosineSimilarity } from './src/rag/score.js';
import { identifierHits, queryIdentifiers } from './src/rag/lexical.js';
import { rrf } from './src/rag/rrf.js';
import { contextMessage, decideInjection, isDirected, onlyRealLabels, onlyRealLinks } from './src/rag/gate.js';
import { createSqlIndexStore, INDEX_FORMAT, isFileId } from './src/rag/sql-index-store.js';
import { importJsonIndexes } from './src/db/import-json-index.js';
import { prefixFor } from './src/rag/prefix.js';
import { decodeText, detectType, docxToText, onlyForWork, sniff, uploadVerdict } from './src/rag/extract.js';
import { openDb } from './src/db/index.js';
import { createRegistry } from './src/tools/registry.js';
import { createMcpManager, readMcpConfig } from './src/tools/mcpClient.js';
import { createCaptureBridge, MAX_PICTURE_BYTES } from './src/screen/bridge.js';
import { createAgentBrowser } from './src/browser/agent-browser.js';
import { BUILT_IN_BLOCKED, bankReason, blockedReason, parseBlockedDomains } from './src/browser/blocked-sites.js';
import { readPublic } from './src/net/public-fetch.js';
import { READ_ONLY_TOOLS, todo } from './src/tools/readonly.js';
import { WRITE_TOOLS } from './src/tools/write.js';
import { runShell } from './src/tools/shell.js';
import { askBox, boxState, createSandbox } from './src/sandbox/wsl.js';
import { createClone } from './src/sandbox/clone.js';
import { createAgentLlm } from './src/agent/llm.js';
import { createOpenAiClient } from './src/brain/openai.js';
import { thinkHard, wantsHard } from './src/brain/hard.js';
import { createCloudAsk, createQuestions } from './src/brain/ask.js';
import { BRAINS, isMode as isBrainMode, layerOf, LOCAL, MODES as BRAIN_MODES } from './src/brain/brains.js';
import { act, actOnce } from './src/brain/act.js';
import { createBrainCheck } from './src/brain/check.js';
import { createClaudeCode } from './src/brain/claude-code.js';
import { orderIn, questionBefore } from './src/brain/orders.js';
import { createCharacter } from './src/character/index.js';
import { createLook } from './src/look/index.js';
import { countedColours, lookFrom, lookOfPage } from './src/look/from.js';
import { lookWish } from './src/look/words.js';
import { isLevel, LEVELS, SAMPLES } from './src/character/levels.js';
import { CARE_LINE, CARE_NUMBER, inDanger, seriousChat, seriousReminder } from './src/character/mood.js';
import { cleanRemark, remarkFits, remarkPrompt } from './src/character/remark.js';
import { homeShare } from './src/brain/home.js';
import { readThing, THING_FORMAT, thingPrompt } from './src/homework/alike.js';
import { createExamples, ENOUGH } from './src/homework/examples.js';
import { createHomework } from './src/homework/practice.js';
import { createRecipes, recipeText } from './src/homework/recipes.js';
import { kindOf as jobKind } from './src/brain/kinds.js';
import { createLedger } from './src/brain/ledger.js';
import { createMoney } from './src/brain/money.js';
import { saysStopEverything } from './src/permissions/stop-words.js';
import { asksAboutHim, leansOn, privateParts, sawPrivate, sawPrivateInProject, showsMemory } from './src/brain/private.js';
import { resultsOf } from './src/brain/results.js';
import { createScores, EXAM_SCORES } from './src/brain/scores.js';
import { createServices } from './src/brain/services.js';
import { createGiveAway } from './src/brain/give-away.js';
import { hideSecrets, mayHoldSecret } from './src/brain/outgoing.js';
import { bare, createBrain } from './src/brain/socket.js';
import { isThin, takesItBack } from './src/brain/thin.js';
import { createKinds, createTwice, meansBy, meant, yesOrNo } from './src/teach/twice.js';
import { AGENT_PROMPT_VERSION, runSystem } from './src/agent/prompts.js';
import { createRunService } from './src/agent/runs.js';
import { createPolicyStore } from './src/permissions/policy.js';
import { createControl } from './src/permissions/control.js';
import { createLocks } from './src/permissions/locks.js';
import { createChangeCode } from './src/permissions/change-code.js';
import { BIG, SWITCHES } from './src/permissions/switches.js';
import { USER_DECISIONS } from './src/permissions/approvals.js';
import { fileURLToPath } from 'node:url';
import { createForeground } from './src/lib/foreground.js';
import { createScheduler } from './src/jobs/scheduler.js';
import { API_TYPES, createHandlers } from './src/jobs/handlers.js';
import { createNotifier } from './src/jobs/notify.js';
import { createNotificationHub } from './src/notify/hub.js';
import { createBriefing } from './src/briefing/briefing.js';
import { createHost, defaultApps, parseAppAllowlist } from './src/sandbox/host.js';
import { appSaid, callOf, hisWords } from './src/voice/name.js';
import { LANGUAGES, helpWith } from './src/help/selected.js';
import { createLectures } from './src/voice/lecture.js';
import { createVoiceProfile } from './src/voice/profile.js';
import { createEarCount } from './src/voice/ear-count.js';
import { createHostTools } from './src/tools/host.js';
import { createSkills } from './src/skills/skills.js';
import { createStore as createTeachStore, nameFor } from './src/teach/store.js';
import { createFindOut } from './src/teach/find-out.js';
import { createLearner } from './src/teach/learn.js';
import { createNight } from './src/teach/night.js';
import { createPractice } from './src/teach/practise.js';
import { NO_MEASURE, NO_SKILL_HERE, createTeacher } from './src/teach/teacher.js';
import { createAdder } from './src/teach/add.js';
import { shareSkill } from './src/teach/share.js';
import { LIMITS, NoSkill, TOO_BIG } from './src/teach/zip.js';
import { createOffice } from './src/windows/office.js';
import { createAppTools } from './src/tools/apps.js';
import { createMove } from './src/tools/move.js';
import { createRename } from './src/tools/rename.js';
import { createTidy } from './src/tools/tidy.js';
import { clockSaid, partsOf, remindersSaid } from './src/lookup/together.js';
import { townIn } from './src/lookup/town.js';
import { createWindowsTools } from './src/tools/windows.js';
import { createBigTools } from './src/tools/big.js';
import { createMessageTool } from './src/tools/message.js';
import { createMailTool } from './src/tools/mail.js';
import { createSignInTool } from './src/tools/sign-in.js';
import { createBin } from './src/windows/bin.js';
import { createCommands } from './src/windows/run.js';
import { createDeliverTools, writeNewFile } from './src/tools/deliver.js';
import { FOLDER_ENV, createKnownFolders, shutInTests } from './src/sandbox/known-folders.js';
import { parseDoRequest, parseOpenApp } from './src/chat/intent.js';
import { route, routeWithModel } from './src/chat/router.js';
import { createBigWishes } from './src/chat/big-wish.js';
import { createMessageWishes } from './src/chat/message-wish.js';
import { createAboutMe } from './src/chat/about-me.js';
import { createMailWishes } from './src/chat/mail-wish.js';
import { closedFile } from './src/chat/by-code.js';
import { createCancelWishes, createLevelWishes, createNoteTool, createNoteWishes, createSiteWishes, openSite, siteNamed } from './src/chat/pc-wish.js';
import { longhand } from './src/chat/short.js';
import { createSums } from './src/chat/sums.js';
import { createFolderWishes } from './src/chat/folder-wish.js';
import { createDoJob } from './src/chat/do-job.js';
import { createLiveJobs } from './src/chat/live-jobs.js';
import { isAnswer, isNote } from './src/chat/note.js';
import { asksBack, honestReply, mergeProofs } from './src/honesty/reply.js';
import { proofsOfRun } from './src/honesty/proofs.js';
import { rewriteOnce } from './src/honesty/rewrite.js';
import { openReply } from './src/chat/open-reply.js';
import { SCREEN_SYSTEM } from './src/screen/intent.js';
import { gatherFacts } from './src/briefing/facts.js';
import { createMonitors } from './src/briefing/monitors.js';
import { DEFAULT_QUIET, isQuiet, normalizeQuiet } from './src/briefing/quiet.js';
import { askWhen, confirmation, extractReminder, reminderText } from './src/briefing/reminders.js';
import { asReminder, cannotRepeat, findAgain } from './src/briefing/again.js';
import { findWhen, withoutSpans, zonedParts } from './src/briefing/when.js';
import { createEvalSuite } from './src/jobs/eval-suite.js';
import { createWorkspaceIndexer, workspaceScope } from './src/workspace/indexer.js';
import { createWorkspaceWatcher } from './src/workspace/watcher.js';
import { createWorkspaceSearchTool } from './src/tools/workspace-search.js';

// Safety bound only: what really goes into a prompt is decided by the token budget (P2.3).
const MAX_HISTORY_MESSAGES = 1000;

// Central RAG configuration. These values are tuned for stability rather than
// aggressiveness. If you change them, do it deliberately and re-run npm run eval:rag.
//
// MAX_CHUNKS_PER_CHAT (config, P2.10):
//   A file that would take a chat over this many chunks is refused; nothing indexed is ever evicted.
//
// VECTOR_CANDIDATES / LEXICAL_CANDIDATES / RRF_K (P2.9, book 8.7.4):
//   Two candidate lists of 40 (cosine and BM25), fused by reciprocal rank with k = 60.
//
// FINAL_CONTEXT_CHUNKS / NEAR_DUPLICATE / NEIGHBOUR_EXPANSION (P2.9):
//   Keep the fused top 6, skip a chunk whose vector is > 0.98 similar to one already kept, and add the next
//   chunk of the best 2. The token budget (P2.3) drops chunks from the end when the prompt would not fit.
//
// RAG_MIN_CONFIDENCE (config, P2.7):
//   Below this top cosine, a document-directed question is told "your files do not cover this".
//   Set from the eval's out-of-scope questions; re-run eval:rag before changing it.
//
// EMBEDDING_MODEL:
//   Name of the Ollama embedding model. Changing this will change behaviour
//   and should be treated as a new configuration, not a tuning knob.
const VECTOR_CANDIDATES = 40;
const LEXICAL_CANDIDATES = 40;
const RRF_K = 60;
const FINAL_CONTEXT_CHUNKS = 6;
const NEAR_DUPLICATE = 0.98;
const NEIGHBOUR_EXPANSION = 2;
const DEBUG_RANKS = 10;
// The old fixed 0.35 gate (audit H4) is gone: the P2.7 gate uses RAG_MIN_CONFIDENCE from config.

// File types are decided in src/rag/extract.js (P2.10): first bytes plus extension, never the extension alone.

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

// deps (tests): { notify } replaces the Windows notifier, so a test never pops up a real balloon.
export function createApp(config, deps = {}) {
  const {
    port: PORT,
    apiToken: API_TOKEN,
    ollamaHost: OLLAMA_HOST,
    embedModel: EMBED_MODEL,
    dataDir: DATA_DIR,
    numCtx: NUM_CTX,
    numPredict: NUM_PREDICT,
    keepAlive: KEEP_ALIVE,
    ollamaTimeoutMs: OLLAMA_TIMEOUT_MS,
    ocrLang: OCR_LANG,
    tessdataDir: TESSDATA_DIR,
    maxUploadMb: MAX_UPLOAD_MB,
    maxUploadTotalMb: MAX_UPLOAD_TOTAL_MB,
    maxChunksPerChat: MAX_CHUNKS_PER_CHAT,
    ragDebug: RAG_DEBUG,
    ragMinConfidence: RAG_MIN_CONFIDENCE,
  } = config;
  // P3.1: SQLite for agent runs, steps, audit and approvals. P4.1: chats and messages live here too.
  const db = openDb(DATA_DIR);
  const brainSetting = (key, fallback) => { try { const r = db.get('SELECT value FROM app_settings WHERE key = ?', key); return r ? JSON.parse(r.value) : fallback; } catch { return fallback; } };
  const CHAT_MODEL = chosenModel(brainSetting('laptop_model', null), config.chatModel); // the one of the settings, or the one he chose since (2.2)
  const API_TOKEN_BUF = Buffer.from(API_TOKEN);
  const ALLOWED_ORIGINS = new Set(config.allowedOrigins);
  const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
  const kept = createKept({ max: config.modelKeepsMb, left: async () => (await vm?.room()) ?? null }); // what the model server keeps of old talks
  let vm = null; // the Linux machine it runs in (the work box is made further down)
  const ollama = createOllama(OLLAMA_HOST, { kept });
  const EMBEDDING_MODEL = EMBED_MODEL;

  const app = express();

  // P2.10: at most 10 files of MAX_UPLOAD_MB each; a type we cannot read is refused before it is read into
  // memory and reported (in upload order) as unsupported, never silently dropped.
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_MB * 1024 * 1024, // per file
      files: 10,
    },
    fileFilter: (req, file, cb) => {
      const warning = uploadVerdict(file.originalname);
      (req.uploadOrder ??= []).push({ name: file.originalname, warning });
      cb(null, warning === null);
    },
  });
  const MAX_UPLOAD_TOTAL_BYTES = MAX_UPLOAD_TOTAL_MB * 1024 * 1024;

  // P2.10: one upload is processed at a time, so two big uploads never embed at once.
  let uploadQueue = Promise.resolve();
  const oneAtATime = (fn) => {
    const run = uploadQueue.then(fn, fn);
    uploadQueue = run.catch(() => {});
    return run;
  };

  app.disable('x-powered-by');

  // --- P1.3 request log (first middleware). One line per request: id, method, path (no query string),
  // status, duration. Headers, bodies and the query string are never logged (they can hold secrets).
  app.use((req, res, next) => {
    const id = crypto.randomUUID().slice(0, 8);
    res.locals.requestId = id;
    res.set('X-Frame-Options', 'DENY'); // no other page may lay Jarvis under its own buttons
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
  const jsonBody = express.json({ limit: '2mb' });
  // the desktop app's picture answer is bigger than any other request: its route has its own parser and limit
  app.use((req, res, next) => (req.method === 'POST' && /^\/api\/desktop\/capture\//.test(req.path) ? next() : jsonBody(req, res, next)));

  const CHATS_ROOT = path.join(DATA_DIR, 'chats');
  const INDEX_ROOT = path.join(DATA_DIR, 'index');

  // P4.1: old JSON chats are imported once and moved to chats\imported (kept). Safe at every start.
  const imported = importJsonChats(db, CHATS_ROOT);
  if (imported.imported || imported.tombstones || imported.failed.length) {
    console.log(`[chats] imported ${imported.imported} JSON chats (${imported.messages} messages) into SQLite; `
      + `files moved to ${path.join(CHATS_ROOT, 'imported')}${imported.failed.length ? `; NOT imported: ${imported.failed.map((f) => `${f.file} (${f.reason})`).join(', ')}` : ''}`);
  }
  const chatStore = createSqlChatStore(db, { maxHistory: MAX_HISTORY_MESSAGES });
  // P4.2 (book 8.6): memory. The profile is now a view over confirmed profile facts; profile.json is imported once
  // as confirmed facts and then left where it is.
  const memory = createMemoryStore(db, { model: EMBEDDING_MODEL });
  const profileStore = createProfileView(memory, db, { file: path.join(DATA_DIR, 'memory', 'profile.json') });
  const importedProfile = profileStore.importFile();
  if (importedProfile) console.log(`[memory] imported ${importedProfile} profile fields from profile.json as confirmed facts`);
  const expired = memory.sweep();
  if (expired) console.log(`[memory] ${expired} pending facts older than 14 days were set to rejected`);
  // P4.1 part 2: each chat's document index lives in SQLite too (documents, chunks, chunks_fts, vec_items).
  const indexStore = createSqlIndexStore(db, { model: EMBEDDING_MODEL });
  // Old per-chat JSON indexes are imported once and MOVED to index\imported (kept). Safe at every start.
  const importedIndexes = importJsonIndexes(db, indexStore, INDEX_ROOT);
  if (importedIndexes.imported || importedIndexes.failed.length) {
    console.log(`[index] imported ${importedIndexes.imported} JSON indexes (${importedIndexes.chunks} chunks, ${importedIndexes.vectors} with vectors) into SQLite; `
      + `files moved to ${path.join(INDEX_ROOT, 'imported')}${importedIndexes.failed.length ? `; NOT imported: ${importedIndexes.failed.map((f) => `${f.file} (${f.reason})`).join(', ')}` : ''}`);
  }
  for (const chatId of indexStore.orphans()) indexStore.remove(chatId); // documents of a chat that no longer exists
  const ocr = createOcr({ lang: OCR_LANG, tessdataDir: TESSDATA_DIR });
  // P5.1: local speech to text (whisper.cpp). Started by the first voice request, stopped when idle.
  const fullSpeed = createFullSpeed({ log: (m) => console.log(m) });
  const stt = deps.stt ?? createStt({ fullSpeed, url: config.sttUrl, bin: config.sttBin, model: config.sttModel, threads: config.sttThreads, idleMs: config.sttIdleMinutes * 60000, autostart: config.sttAutostart });
  // P5.2: local text to speech (Kokoro, CPU, worker thread). Loaded by the first spoken reply, stopped when idle; never downloads.
  const tts = deps.tts ?? createTts({
    fullSpeed, enabled: config.tts, cacheDir: config.ttsCacheDir, modelFile: config.ttsModelFile, voice: config.ttsVoice, speed: config.ttsSpeed, threads: config.ttsThreads,
    idleMs: config.ttsIdleMinutes * 60000, log: (m) => console.log(m),
  });
  // P3.3: agent runs. P3.6: every tool call is decided by backend/policy.json (live), and the tools each mode sees
  // come from the same file.
  const AGENT_MODEL = config.agentModel === config.chatModel ? CHAT_MODEL : config.agentModel;
  // MASTER I 1B: three layers of brains behind one socket, four modes (1B.2). The switch "Think with a big brain on the internet" in Control (I2) decides:
  // Off = false, every mode is Offline. Free = his one yes (brain_cloud: true, or null = never asked, and then nothing leaves the laptop). Ask = always null:
  // a question for every job, and a yes counts for that job only.
  const cloudNow = () => { const level = control.level('cloud'); return level === 0 ? false : level === 1 || brainSetting('brain_cloud', null) !== true ? null : true; };
  const perJob = () => control.level('cloud') === 1;
  let bigYes = 0; // Ask: his yes on the card after an answer is for the very next "ask the big one for this"
  const takeYes = () => { const ok = perJob() && Date.now() < bigYes; bigYes = 0; return ok; };
  // I2: Control. A saved setting that cannot be read must never look like "never set" (that would be Free): it is handed on as broken, and then everything is asked.
  const control = deps.control ?? createControl({
    get: () => { const r = db.get("SELECT value FROM app_settings WHERE key = 'control'"); if (!r) return undefined; try { return JSON.parse(r.value) ?? 'broken'; } catch { return 'broken'; } },
    set: (value) => setSetting('control', value),
  });
  // his No from before there was a Control
  if (brainSetting('brain_cloud', null) === false) { control.apply({ id: 'cloud', level: 0 }); setSetting('brain_cloud', null); }
  const brainSettings = () => ({ mode: brainSetting('brain_mode', 'smart'), cloud: cloudNow(), off: brainSetting('brain_off', []), health: brainSetting('brain_health', {}), first: brainSetting('brain_first', null) });
  // 1B.12: his character. Code says its plain sentence through say(), which may put one line behind it.
  const character = createCharacter({ read: brainSetting, write: (key, value) => setSetting(key, value) });
  const look = createLook({ read: brainSetting, write: (key, value) => setSetting(key, value), changed: () => captureBridge.tell?.('kit') }); // 4.9: the page is his
  const omniKey = () => deps.omniKey ?? process.env.OMNIROUTE_API_KEY ?? '';
  // 1B.9: the services he connected with his own key (the key itself stays in the desktop app) and what they may cost
  const money = createMoney({ store: db, read: brainSetting, write: (key, value) => setSetting(key, value), timeZone: () => ownerZone() });
  const portOf = (address) => { const u = new URL(address); return `${/^(?:localhost|\[::1\]|0\.0\.0\.0)$/.test(u.hostname) ? '127.0.0.1' : u.hostname}:${u.port || (u.protocol === 'https:' ? 443 : 80)}`; };
  // 1B.4: Claude through his own Claude Code. Off until he switches it on.
  const claudeCode = createClaudeCode({ read: brainSetting, write: (key, value) => setSetting(key, value), folder: path.join(DATA_DIR, 'claude-code'), log: (m) => console.log(m), ...deps.claudeCode });
  const services = createServices({
    read: brainSetting, write: (key, value) => setSetting(key, value), money, claude: claudeCode, log: (m) => console.log(m),
    taken: () => ({ [portOf(config.omniUrl)]: 'That is OmniRoute. Its free brains are layer 2 already.', [portOf(config.ollamaHost)]: 'That is Ollama. It is layer 1 already.', [`127.0.0.1:${config.port}`]: 'That is Jarvis himself.' }),
  });
  const questions = createQuestions();
  const laptopBrain = createAgentLlm(ollama, { model: AGENT_MODEL, numCtx: NUM_CTX, keepAlive: KEEP_ALIVE, timeoutMs: OLLAMA_TIMEOUT_MS, think: (kind) => config.thinkJobs.includes(kind), deep: config.laptopHelp.includes('think'), penalty: config.penaltyJobs });
  const ledger = createLedger({ store: db, brains: BRAINS });
  // the score table: filled by the exam (scores.json), kept fresh by finished jobs, Undo and "no, I meant ..."
  const scores = createScores({ store: db, seed: deps.brainScores ?? EXAM_SCORES, model: (id) => (id === LOCAL ? AGENT_MODEL : BRAINS.find((b) => b.id === id)?.model ?? services.modelOf(id) ?? id) });
  const cloudAsk = createCloudAsk();
  const brainClient = createOpenAiClient({ baseUrl: `${config.omniUrl}/v1`, key: omniKey });
  const brain = createBrain({
    client: brainClient, onSent: (s) => { if (s.ref) ledger.sent(s); }, onUsed: ledger.used,
    look: deps.look === undefined ? createGiveAway({ chat: laptopBrain.chat }) : deps.look, // TEACH 2: the laptop brain looks at what he typed before it leaves
    local: laptopBrain, settings: brainSettings, patience: deps.brainPatience, scores, paid: services.paid, money, usable: () => Boolean(omniKey()),
    spare: (b) => ledger.today().find((p) => p.provider === b.provider)?.left !== 0,
    owner: () => { const { name } = profileStore.get(); return { name: name === 'the user' ? [] : name }; },
    log: (m) => console.log(m),
  });
  // he was never asked, and this job would go to a brain outside: time for the one card
  const wouldAsk = (job) => brainSettings().cloud === null && job.yes !== true && brain.pick(job, { as: { cloud: true } })[0] !== LOCAL;
  const policy = createPolicyStore(config.policyFile, { watch: process.env.NODE_ENV !== 'test' });
  // Owner rule (P4.2): chat answers and agent runs hold the foreground; memory jobs wait for it and step aside.
  const foreground = createForeground();
  // The sites the agent never visits (banking, payment): BLOCKED_DOMAINS in .env plus the ones you add in Settings. One live list: the policy, the
  // Windows actions and the browser all read this same array, and a change in Settings is in force at once.
  const blockedList = [];
  const ownBlocked = () => { try { const r = db.get("SELECT value FROM app_settings WHERE key = 'blocked_domains'"); const v = r ? JSON.parse(r.value) : []; return Array.isArray(v) ? v.filter((d) => typeof d === 'string') : []; } catch { return []; } };
  const applyBlocked = () => blockedList.splice(0, blockedList.length, ...new Set([...config.blockedDomains, ...ownBlocked()]));
  applyBlocked();
  const openAnswers = new Set(); // the chat answers that are being written now, for "Stop everything"
  const ownSource = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const ownCode = [ownSource, config.sourceDir].filter(Boolean); // the packed app runs a copy: both are his program
  const locks = createLocks({ dataDirs: [DATA_DIR], shut: shutInTests(process.env, { test: Boolean(deps.knownFolders) || process.env.NODE_ENV === 'test' }), ruleFiles: [config.policyFile], ownCode, blockedDomains: () => blockedList });
  // The desktop app takes the pictures of the screen (Electron desktopCapturer): it keeps a stream open here and answers each capture request.
  const captureBridge = deps.captureBridge ?? createCaptureBridge();
  // P5.6: the Windows actions. Fixed PowerShell templates (src/sandbox/host.js); policy.json asks before open_path, open_app, clipboard and screenshot.
  const host = deps.host ?? (config.hostActions ? createHost({
    apps: config.appAllowlist !== undefined ? parseAppAllowlist(config.appAllowlist) : defaultApps(),
    openFolders: config.openFolders.length ? config.openFolders : config.workspaces,
    blockedDomains: blockedList,
    capture: captureBridge,
    notify: (n) => notify(n), // (defined below; called only later)
    ocr,
  }) : null);
  // I1: his real Desktop, Documents and Downloads (asked from Windows once; tests set DESKTOP_DIR ...).
  const knownFolders = deps.knownFolders ?? createKnownFolders();
  // MASTER I 3.5: his folders. Every job keeps the old bytes first (30 days, 5 GB), so one Undo takes all of it back.
  const lockPath = (p, o) => locks.path(p, o);
  const given = createGiven({ dir: path.join(DATA_DIR, 'attached') }); // the files he attached to chats, as they are
  const onWindows = { bin: createBin(), command: createCommands(), ...deps.windows }; // MASTER I 3.6: tests bring their own hands
  const closedCommand = (c) => locks.command(c, { where: 'windows' });
  const undo = createUndo({
    dir: path.join(DATA_DIR, 'undo'), lock: lockPath, bin: onWindows.bin,
    command: async (c) => { if (closedCommand(c)) throw new Error('the rules do not allow it any more'); const r = await onWindows.command(c); if (!r.ok) throw new Error(r.errors.join(' ').slice(0, 200)); },
  });
  const hisFolders = createFolderList({ get: () => brainSetting('his_folders', []), set: (v) => setSetting('his_folders', v) });
  const folders = createFolders({ lock: lockPath, knownFolders, undo, ownCode: deps.ownCode ?? ownCode, chosen: (p) => hisFolders.mayEdit(p) });
  const findPlace = createFinder({ knownFolders, drives: deps.drives ?? (() => (deps.knownFolders || process.env.NODE_ENV === 'test' || Object.values(FOLDER_ENV).some((k) => process.env[k]) ? [] : drivesHere())) /* a test or an exam with made-up folders never looks through his real drives */, recents: () => hisFolders.list().map((f) => f.path), lock: lockPath });
  const apps = createAppTools({ lock: lockPath, port: PORT, ...(deps.hands ? { hands: deps.hands } : config.hostActions ? {} : { platform: 'none' }) }); // use an open app like a person
  const skills = createSkills({ dir: fileURLToPath(new URL('./skills', import.meta.url)), own: path.join(DATA_DIR, 'skills'), state: { get: () => brainSetting('skills', {}), set: (v) => setSetting('skills', v) }, log: (m) => console.warn(m) }); // MASTER I 3.7
  // TEACH 3 (I3B): what he taught himself, in the data folder beside his texts for the skills that came with Jarvis
  const teachStore = createTeachStore({ dir: path.join(DATA_DIR, 'skills'), log: (m) => console.log(m) }); teachStore.clean();
  const teacher = createTeacher({
    store: teachStore, state: { get: () => brainSetting('skills', {}), set: (v) => setSetting('skills', v) }, script: (f) => skills.script(f), reserved: skills.names(), name: () => { const n = profileStore.get().name; return n && n !== 'the user' ? n : null; },
    office: deps.office === undefined ? (config.officeCheck ? createOffice() : null) : deps.office, boxFor: (...a) => boxFor(...a), jobsRoot: path.join(config.agentWsWindows, 'jobs'), log: (m) => console.warn(m),
  });
  // sharing skills: one from somebody else, checked by code before anything of it is kept
  const adder = createAdder({ store: teachStore, reserved: skills.names(), script: (f) => skills.script(f), generic: skills.words(), note: (n, v) => teacher.note(n, v), boxFor: (...a) => boxFor(...a), jobsRoot: path.join(config.agentWsWindows, 'jobs'), log: (m) => console.warn(m) });
  const twice = createTwice({ get: () => brainSetting('meant_twice', []), set: (v) => setSetting('meant_twice', v) }); // FINISH 2b: the same "no, I meant ..." twice
  const kinds = createKinds({ get: () => brainSetting('kinds_made', []), set: (v) => setSetting('kinds_made', v), name: async (wish) => readThing(await laptopSays(thingPrompt(wish), { format: THING_FORMAT, temperature: 0, penalty: 0, signal: AbortSignal.timeout(15000) })) }); // FINISH 2c
  // MASTER I 3.10: his town, when he has told it ("I live in Mysuru")
  const homeTown = () => {
    for (const f of db.all("SELECT predicate, object, quote FROM facts WHERE status = 'confirmed' ORDER BY created_at DESC LIMIT 500")) {
      const town = townIn(f.object) ?? townIn(f.quote); if (town) return town;
      if (/^(?:lives?_in|home_?town|city|town|home_city)$/.test(f.predicate) && /^\p{L}[\p{L} ]{1,30}$/u.test(f.object)) return f.object;
    }
    return null;
  };
  const models = createModels({ ollama, inUse: () => [AGENT_MODEL, CHAT_MODEL, EMBED_MODEL, brainSetting('laptop_model', null)?.model].filter(Boolean) }); // MASTER I 2.2: the one he thinks with comes first
  const replace = createReplace({ ollama, models, now: () => AGENT_MODEL, numCtx: NUM_CTX, offline: () => isOffline(), save: (model) => setSetting('laptop_model', { model, instead: config.chatModel }), ...deps.replace });
  const lookup = createLookup({ home: homeTown, tz: () => ownerZone(), ...deps.lookup });
  const isOffline = () => brainSettings().mode === 'offline'; // he chose it himself; "no big brains" in Control is something else
  const copyFiles = (paths, signal) => (control.level('clip') > 0 ? host.copyFiles({ paths }, { signal }) : Promise.reject(new Error('“Read and write my clipboard” is switched off in Control, so no file can go along')));
  const registry = createRegistry([...folders.tools, createWebSearchTool(lookup), planLookup, createTidy({ lock: lockPath, knownFolders, undo, chosen: (p) => hisFolders.mayEdit(p), ...deps.tidy }), createRename({ lock: lockPath, knownFolders, undo, chosen: (p) => hisFolders.mayEdit(p) }), createMove({ lock: lockPath, knownFolders, undo, chosen: (p) => hisFolders.mayEdit(p) }), ...apps.tools, ...READ_ONLY_TOOLS, todo, askHim, ...WRITE_TOOLS, runShell, createWorkspaceSearchTool({ search: searchWorkspace }), ...createMemoryTools({
    search: (...a) => memoryService.search(...a),
    remember: (...a) => memoryService.remember(...a),
  }), ...createDeliverTools({ knownFolders }), createNoteTool({ knownFolders, write: writeNewFile, undo }), createPackageTool(deps.packages), createDownloadTool({ knownFolders, barred: (address) => bankReason(address, blockedList), ...deps.download }),
  ...(apps.hands ? [createMessageTool({ hands: apps.hands, stopped: apps.stopped, onStopped: apps.tookOver, port: PORT, open: host ? (name, signal) => (control.level('apps') > 0 ? host.openApp({ name }, { signal }) : Promise.reject(new Error('“Open my apps” is switched off in Control'))) : null, lock: lockPath, copy: host ? copyFiles : null, ...deps.message })] : []),
  ...(host ? [createMailTool({ hands: apps.hands, stopped: apps.stopped, onStopped: apps.tookOver, port: PORT, mayPress: () => control.level('hand') > 0, open: (url, signal) => host.openMail({ url }, { signal }), program: async () => host.mailProgram?.() ?? '', lock: lockPath, copy: copyFiles, ...deps.mail }),
    createSignInTool({ open: (url, signal) => host.openPath({ target: url }, { signal }), checkUrl: (url) => host.checkTarget(url) })] : []),
  ...createBigTools({ models, replace, knownFolders, lock: lockPath, mayEdit: (p) => hisFolders.mayEdit(p), mayRun: () => control.level('cmd') > 0, offline: isOffline, ownCode: deps.ownCode ?? ownCode, ...deps.big }), ...(host ? createHostTools(host) : []), ...(config.hostActions || deps.windows ? createWindowsTools({ lock: lockPath, knownFolders, closed: closedCommand, undo, mayEdit: (p) => hisFolders.mayEdit(p), ownCode: deps.ownCode ?? ownCode, copied: (ws, dir) => folders.changedCopy(ws, dir), ...onWindows }) : [])], { exposeFor: (mode) => policy.get().modes[mode]?.exposeTools ?? [] });
  // P4.5: the browser and filesystem tools come from MCP servers; they start with the first act or auto run.
  const mcp = deps.mcp?.(registry) ?? (config.mcp ? createMcpManager({
    servers: readMcpConfig(config.mcpFile),
    registry,
    baseDir: path.dirname(config.mcpFile),
    extraArgs: { filesystem: config.workspaces },
    adapters: { playwright: createAgentBrowser({ blocked: (address) => blockedReason(address, blockedList) }) },
  }) : null);
  const JOBS_ROOT = path.join(config.agentWsWindows, 'jobs');
  const boxFor = deps.boxFor ?? ((workspace, { alone = false } = {}) => createSandbox(workspace, {
    alone, // a job in its own folder sees no other job and no copy of his projects
    distro: config.wslDistro, user: config.wslUser, mounts: [{ windows: config.agentWsWindows, linux: config.agentWsLinux }],
  }));
  // 1B.8: how jobs were done that the laptop brain could not do. They stay here.
  const recipes = createRecipes({ store: db, name: async (wish) => readThing(await laptopSays(thingPrompt(wish), { format: THING_FORMAT, temperature: 0, penalty: 0 })), log: (m) => console.warn(m) });
  const runs = createRunService({
    apps,
    skills, teacher,
    store: db,
    foreground,
    mcp,
    // P3.7: write_file and apply_patch exist in act and auto mode only (the policy's plan list leaves them out).
    // P3.8: so does run_shell; it runs only in the agent sandbox.
    // P4.2: memory_search (read) and memory_remember (creates a pending fact; the policy asks first).
    registry,
    // P4.2 (owner's idea): confirmed lessons go into every run; each finished run leaves an episode and a lesson.
    lessonsFor: (goal) => memoryService.lessonsFor(goal),
    onFinished: (info) => memoryService.recordRun(info),
    onResult: ({ run, ...info }) => {
      if (run.practice) return; // homework counts its own results
      for (const r of resultsOf({ ...info, runId: run.id, kind: run.kind })) scores.add(r);
      homework.learn({ run, ...info });
    },
    // 1B.8: a recipe for a job like this one, for the laptop brain only
    recipeFor: async (run) => { const r = run.wish ? await recipes.match(run.wish) : null; return r && { id: r.id, text: recipeText(r), learned: r.status === 'learned' }; },
    policy,
    sandboxFor: boxFor,
    cloneFor: (sandbox) => createClone({ sandbox, sourceRepo: config.agentSourceRepo, baseBranch: config.agentBaseBranch }),
    // I1 (B5): a job without a project works in a new empty folder here, which the box sees as <AGENT_WS_LINUX>/jobs/...
    jobsRoot: JOBS_ROOT,
    folders,
    model: AGENT_MODEL,
    promptVersion: AGENT_PROMPT_VERSION,
    // a job in its own empty folder may use the big brains; a run on one of his projects stays on the laptop until he said yes for that project (2.2)
    llmFor: (run, { tell, phase, askShow }) => {
      if (run?.practice) return laptopBrain;
      const askHim = ({ signal, once = perJob() }) => { phase('Waiting for your Yes or No'); return cloudAsk.wait({ signal, once, tell, run: run.id }); };
      // A project has its own setting for the big brain: Off there = never, Ask there = one yes for each job, also when everything else is on Free.
      let okHere = false;
      const his = () => (run.jobFolder ? folders.copies(run.workspace).map((c) => c.him) : [run.workspace]); // a job in its own folder: his files it has a copy of
      const here = () => Math.min(control.level('cloud'), ...his().map((p) => control.level('cloud', { folder: p })));
      const asksHere = () => here() === 1 && !perJob() && !okHere;
      return brain.forJob({
      job: { kind: run.kind ?? 'code', known: run.known === true, ...run.marks }, isPrivate: run.jobFolder ? sawPrivate : sawPrivateInProject, ref: run.id,
      ...(run.jobFolder && !his().length ? {} : {
        mayShow: () => his().every((p) => control.shown(p)) && !asksHere(),
        askShow: async (o) => {
          if (here() === 0) return false;
          if (!his().every((p) => control.shown(p))) { phase('Waiting for your Yes or No'); if (!(await askShow(o))) return false; }
          if (asksHere()) okHere = await askHim({ ...o, once: true });
          return !asksHere();
        },
      }), chatId: run.chatId ?? null,
      typed: () => [run.wish ?? run.goal, ...(run.heard ?? [])],
      onAsk: (b) => tell('brain', b),
      askHim,
      askMoney: ({ text, signal }) => { phase('Waiting for your Yes or No'); return questions.ask({ text, signal, tell, run: run.id }); },
      });
    },
    budget: { maxSteps: config.agentMaxSteps, maxMinutes: config.agentMaxMinutes, maxTokens: config.agentMaxTokens, numCtx: NUM_CTX }, help: config.laptopHelp,
    profile: () => ({ ...profileStore.get(), assistantName: look.get().ai }),
    blockedDomains: blockedList,
    control,
    locks,
    offline: isOffline,
  });
  const doJob = createDoJob({ runs, knownFolders, undo });
  // MASTER I 3.1: his own words, done: an app is opened by one tool call, everything else is a job. -> what answerByCode writes down.
  // wantedApp: null when this is no wish for an app ("start coding" when no app has that name)
  const wantedApp = async (text) => {
    const app1 = registry.get('open_app') && host?.resolveApp ? parseOpenApp(text) : null;
    // "start coding", "run a marathon": those verbs count only when an app has that name; "open X" always gets a clear answer
    if (!app1 || !(app1.verb === 'open' || app1.verb === 'launch' || await host.resolveApp(app1.name).then(() => true, () => false))) return null;
    return app1;
  };
  const openWish = async (app1, { chatId, signal, onEvent, phase = () => {} }) => {
    phase(`Opening ${app1.name}`);
    const r = await runs.runTool({ goal: `Open ${app1.name}`, name: 'open_app', args: { name: app1.name }, chatId, signal, asked: true, onEvent });
    const site = r.result?.error?.code === 'NOT_FOUND' && registry.has('open_path') ? siteNamed(app1.name) : null; if (site) return openSite(runs, site, `Open ${app1.name}`, { chatId, signal, onEvent, phase }); // "open yt": no app is called that, the website is
    return { reply: openReply(app1.name, r), event: r.ok && r.result?.opened ? 'app_opened' : null, runId: r.runId, meta: { app: { runId: r.runId, opened: r.ok ? r.result.name : null } } };
  };
  // MASTER I 3.10: "weather in Mysuru?", "latest version of ffmpeg?", "euro rate", "news about ISRO": looked up by code, with the link, without waiting for a model
  // "weather tomorrow" for the town he meant twice
  const withTown = (question) => {
    const f = question && lookup.fact(question); if (f?.kind !== 'weather' || f.place) return question;
    return inTown(question, teacher.rulesFor(question).map(meansBy).findLast(Boolean)) ?? question;
  };
  const inTown = (question, town) => { // the same question for another town, or null
    const f = town && question ? lookup.fact(question) : null; if (f?.kind !== 'weather') return null;
    const there = town.replace(/^in /i, ''); const full = f.place && question.includes(f.place) ? question.replace(f.place, there) : `${question.replace(/[\s?.!]+$/, '')} in ${there}`;
    const place = lookup.fact(full)?.place; return place && place !== f.place ? full : null;
  };
  const factAnswer = async (question, { chatId, signal, onEvent, phase = () => {}, online }) => {
    phase('Looking it up'); const left = online === false && isOffline(); // a plan: he said No to looking it up while he is offline
    const r = left ? { ok: false, decision: 'rejected', result: { note: 'offline' }, runId: null } : await runs.runTool({ goal: question, name: 'web_search', args: { query: question }, chatId, signal, asked: true, onEvent, offlineOk: online === true });
    const f = lookup.fact(question); const fact = { kind: f.kind, ...(f.kind === 'weather' ? { place: f.place ?? lookup.home() ?? r.result?.guessed ?? null } : {}) };
    const why = r.result?.error;
    const reply = r.ok ? lookupReply(r.result)
      : r.result?.rule === 'switched-off' ? `I may not look that up: ${r.result.reason}.`
        : /offline/i.test(`${r.result?.note ?? ''}`) ? 'I am offline by your choice, so I did not look it up.'
          : r.decision !== 'allow' && !why?.code ? 'Then I do not look it up.'
            : ['NOT_FOUND', 'NO_PLACE'].includes(why?.code) ? why.message
              : 'I could not look that up: the page with the answer did not reply. Is the internet on?';
    return { reply, runId: r.runId, meta: { fact } };
  };
  // "Tell me the weather and my reminders", "what are my reminders?": every part is answered by code. -> null when there is a part it does not know
  const togetherWish = (text) => {
    const parts = partsOf(text, lookup); if (!parts) return null;
    const own = parts.some((p) => p.reminders);
    const answer = async (how) => {
      const said = []; let fact = null; let runId = null;
      for (const p of parts) {
        if (p.clock) { said.push(clockSaid(p.clock, { now: Date.now(), tz: ownerZone() })); continue; }
        if (p.reminders) { said.push(remindersSaid(p.reminders, jobs.list(), { now: Date.now(), tz: ownerZone() })); continue; }
        const r = await factAnswer(p.ask, how); said.push(r.reply); runId ??= r.runId; if (p.kind === 'weather') fact = r.meta.fact;
      }
      return { reply: said.join('\n\n'), runId, meta: { ...(fact ? { fact } : {}), ...(own ? { private: true, reminders: true } : {}) } };
    };
    return Object.assign(answer, { needsTown: parts.some((p) => p.kind === 'weather' && !p.place), needsWeb: parts.some((p) => p.ask) });
  };
  // A plan that looks something up while he is offline by choice: one question for all the times. -> true | false | undefined (not needed, or no answer)
  const mayLookUp = async (text, { chatId, signal, onEvent, phase = () => {} }) => {
    if (!isOffline() || !(lookup.fact(text) || togetherWish(text)?.needsWeb)) return undefined;
    phase('Waiting for your Yes or No');
    const r = await runs.runTool({ goal: text, name: planLookup.name, args: { text }, chatId, signal, asked: true, onEvent });
    return r.ok ? true : r.decision === 'rejected' ? false : undefined;
  };
  // A plan with the weather in it, and nobody knows his town yet
  const askTown = (text) => { const f = lookup.fact(text); return (f?.kind === 'weather' ? !f.place : togetherWish(text)?.needsTown) && !lookup.home() ? ' I do not know your town yet: tell me “I live in …”, else I guess it from your internet connection.' : ''; };
  // MASTER I 2.2: "delete the model you do not use", "push this to GitHub"; and wishes about one folder, like "rename these photos by the date they were taken"
  // What goes to somebody else is taken as he typed it; the rest reads his short words written out (chat/short.js).
  const inHisWords = (wish) => (text, { typed = text } = {}) => wish(typed) ?? wish(text);
  const byCode = [
    createAboutMe({ profile: profileStore }), closedFile, createSums({ tz: () => ownerZone() }), createCancelWishes({ jobs: () => jobs, tz: () => ownerZone(), last: (chatId) => (chatStore.load(chatId)?.messages ?? []).findLast((m) => m.role === 'assistant') }),
    ...(registry.has('set_level') ? [createLevelWishes({ runs })] : []), ...(registry.has('open_path') ? [createSiteWishes({ runs })] : []), createNoteWishes({ runs }),
    createBigWishes({ runs, models, findPlace }), inHisWords(createMailWishes({ runs, has: (name) => registry.has(name) })), ...(registry.has('send_message') ? [inHisWords(createMessageWishes({ runs }))] : []), createFolderWishes({ runs, findPlace }),
  ];
  const bigWish = (text, how = {}) => byCode.reduce((done, wish) => done ?? wish(text, how), null);
  // MASTER I 3.5: which folder or file of his a wish is about. chosen: the folder picked in the message box, for a wish that names none.
  // -> { takes: [full paths], others } | { reply: why it cannot be done }
  const placesFor = async (text, chosen = null) => {
    const make = parseDoRequest(text);
    const at = await findPlace(text).catch((err) => { console.warn('[find]', err.message); return null; });
    if (at?.refused) return { reply: `I do not open that: ${at.refused}.` };
    if (at?.missing && !make) return { reply: `I did not find “${at.missing}”. Tell me the folder it is in, or its full path.` };
    // "put it on my Desktop" is where it goes, and for "how many files are in my Downloads" looking is enough
    if (at?.path && !(at.known && (make || !wantsChange(text)))) return { takes: [at.path, ...(at.more ?? [])], others: at.others };
    return { takes: chosen && !at?.known && (make || wantsChange(text) || /\b(?:this|the|my) (?:folder|project|code|files?|app)\b/i.test(text)) ? [chosen] : [], others: [] };
  };
  const asksAboutPlace = (text) => { const n = namesIn(text); return n.paths.length > 0 || (/\b(?:my|on [c-z]:|in my)\b/i.test(text) && Boolean(n.files.length || n.folder || (n.known && /\b(?:files?|photos?|pictures?|pdfs?|documents?|folders?|size|space|how (?:many|much|big)|what(?:'s| is) (?:in|on)|newest|biggest|largest|latest)\b/i.test(text)))); };
  // The one Undo of a job. An undone job was no good job: the score table hears it.
  const undoJob = async (id) => {
    const r = await undo.undo(id);
    if (r) recipes.forgetRun(id);
    if (r) { const run = runs.get(id); const top = proofsOfRun(run ?? {}).final.brains?.at(-1); if (top) scores.against({ ref: id, kind: jobKind(undo.info(id)?.title ?? ''), brain: top.id, source: 'undo' }); }
    return r;
  };
  const undoReply = (r) => {
    if (!r) return 'There is nothing to undo.';
    const names = (l) => (l.length > 4 ? `${l.length} files` : l.join(', '));
    return [r.undone.length ? `Undone: ${names(r.undone)} ${r.undone.length > 1 ? 'are' : 'is'} as before.` : '', r.both.length ? `You changed ${names(r.both.map((b) => b.rel))} afterwards, so I left yours and put the old version beside it: ${names(r.both.map((b) => b.old))}.` : '', ...r.failed.slice(0, 4).map((f) => `${f.rel} stays: ${f.why}.`)].filter(Boolean).join(' ') || 'Everything was already as before.';
  };
  // "Now make it a PDF": the files of his last message that had some, as long as no job has made something since.
  const lastGiven = (chatId, text) => {
    if (!wantsFile(text) || !/\b(?:it|this|that|these|those|them|the (?:files?|pdfs?|documents?|pictures?|images?|photos?|sheets?|tables?|slides?))\b/i.test(text) || namesIn(text).paths.length) return [];
    for (const m of (chatStore.load(chatId)?.messages ?? []).slice(-9).reverse()) {
      if (m.meta?.job) return [];
      if (m.meta?.attachments?.length) return m.meta.attachments.map((f) => given.get(chatId, f.fileId)).filter(Boolean);
    }
    return [];
  };
  const jobWish = async (text, { chatId, marks = {}, signal, onEvent, onStart, chosen = null, files = null }) => {
    const his = files?.length ? files : chosen ? [] : lastGiven(chatId, text);
    const at = his.length ? { takes: [], others: [] } : await placesFor(text, chosen);
    if (signal?.aborted) return { reply: 'Stopped. Nothing was saved.', event: null, runId: null, unbegun: true, meta: { private: true } };
    if (at.reply) return { reply: at.reply, event: null, runId: null, meta: { private: true } };
    for (const p of at.takes) hisFolders.used(fs.statSync(p).isDirectory() ? p : path.dirname(p));
    const r = await doJob({ message: text, place: parseDoRequest(text)?.place ?? (teacher.door(text) === 'do' && !at.takes.length ? 'desktop' : null) /* a paper he taught is a file for him, also when he does not say where */, takes: at.takes, given: his, chatId, marks: his.length ? { ...marks, private: true } : marks /* what he attached stays on this laptop, like in the chat */, signal, onEvent, onStart });
    const top = [...r.brains].sort((a, b) => layerOf(b.id) - layerOf(a.id))[0]; // the highest layer that had a hand in it
    const cost = money.costOf(r.runId);
    return {
      reply: at.others.length && r.took.length ? `${r.reply}\nI took ${r.took[0]}. There ${at.others.length > 1 ? 'are others' : 'is another one'} with that name: ${at.others.slice(0, 3).join(', ')}` : r.reply, event: r.status === 'finished' && r.saved.length ? 'job_done' : null, runId: r.runId,
      meta: {
        job: { runId: r.runId, status: r.status, saved: r.saved.map(({ name, place }) => ({ name, place })), ...(r.undo ? { undo: true } : {}) },
        private: his.length > 0 || sawPrivate(r.tools.map((name) => ({ role: 'tool', tool_name: name }))) || hideSecrets(text).text !== text || mayHoldSecret(text),
        ...(top ? { brain: { id: top.id, name: top.name, layer: layerOf(top.id), ...(cost ? { cost } : {}) } } : {}), ...(top && top.id !== LOCAL ? { sentRef: r.runId } : {}),
      },
    };
  };
  // The jobs of the chats that run now. Nobody looks: he gets a sign on the desktop when one asks something or is finished (never what it says).
  const liveJobs = createLiveJobs({
    runs,
    onAway: (job, name, data) => {
      if (['approval_request', 'ask_brain', 'ask_money'].includes(name)) notify({ title: 'Jarvis has a question', body: 'Open the chat to answer Yes or No.', chatId: job.chatId, runId: data.runId, urgent: true });
      else if (name === 'finished' && !job.stopped && !job.planned) notify({ title: 'Job finished', body: 'The answer is in the chat.', chatId: job.chatId });
    },
  });
  // A planned wish that is due: done like a message of his, and answered in the chat it was planned in.
  const doWish = async ({ text: typed, chatId, online }, { title, signal, parked, keep }) => {
    const text = longhand(typed);
    const id = chatStore.load(chatId) ? chatId : chatStore.create().id; // (that chat was deleted: a new one, and it is the one for all the next times)
    if (id !== chatId) keep?.({ chatId: id });
    const turn = chatStore.addUserMessage(id, typed, { planned: true });
    const big = bigWish(text, { typed, chatId: id }); const app1 = big ? null : await wantedApp(text);
    // a job of its chat like any other: seen there with its question and its Stop (and a sign on the desktop while nobody looks)
    let failure = null;
    const job = liveJobs.start({
      chatId: id, messageId: turn.messageId, text, planned: true,
      run: async ({ onEvent, started, signal: halted }) => {
        const pass = (name, data) => { if (name === 'parked') parked?.(data.parked); onEvent(name, data); };
        const how = { chatId: id, signal: signal ? AbortSignal.any([signal, halted]) : halted, onEvent: pass, online };
        if (online === undefined && !big && !app1) { how.online = await mayLookUp(text, how); if (how.online !== undefined) keep?.({ online: how.online }); else if (isOffline()) how.online = false; } // (asked once; no answer: not this time)
        const r = await (big ? big(how) : app1 ? openWish(app1, how) : lookup.fact(text) ? factAnswer(text, how) : togetherWish(text)?.(how) ?? jobWish(text, { ...how, onStart: started })).catch((err) => { failure = err; throw err; });
        chatStore.addReply(id, turn.messageId, r.reply, { prompt_version: PROMPT_VERSION, planned: true, ...r.meta });
        return r;
      },
    });
    const out = await job.done;
    if (!out) throw failure ?? new Error('the planned job broke off');
    if (signal?.aborted) throw signal.reason; // he closed Jarvis (or deleted the plan) in the middle of it: that is not "done"
    // he asked for this time, so quiet hours do not hold it; the answer itself stays out of the notification
    await notify({ title: 'Planned job', body: `${title.slice(0, 120)}: the answer is in the chat.`, chatId: id, urgent: true });
    return { runId: out.runId, chatId: id };
  };
  // The PC stopped in the middle of a planned wish: its message in the chat gets an answer, so that he knows.
  const wishBrokeOff = ({ text, chatId }) => {
    const messages = chatStore.load(chatId)?.messages ?? [];
    const at = messages.findLastIndex((m) => m.role === 'user' && m.meta?.planned && m.content === text);
    if (at >= 0 && messages[at + 1]?.role !== 'assistant') chatStore.addReply(chatId, messages[at].id, 'This planned job broke off, because Jarvis stopped while it ran. Look at what is done, then say it again.', { prompt_version: PROMPT_VERSION, planned: true, private: true });
  };
  // 1B.8: homework. What a bigger brain had to do is practised by the laptop brain in a quiet hour.
  // TEACH 3.1c and 3.4: "learn how to make a GST bill". The laptop brain writes and practises; whatever he asks meanwhile goes first.
  const first = (label) => (prompt, o = {}) => foreground.background(label, (s) => laptopSays(prompt, { ...o, signal: s }), { stop: o.signal, maxYields: 20 });
  const learner = createLearner({
    store: teachStore, reserved: skills.names(), offline: isOffline, change: (n, v) => teacher.note(n, v), think: first('learn'), log: (m) => console.log(m),
    findOut: deps.findOut ?? createFindOut({ pdfText: async (b) => (await readPdf(b)).text, log: (m) => console.log(m) }),
    practice: deps.practice ?? createPractice({ runs, foreground, boxFor: (...a) => boxFor(...a), trial: teacher.trial, write: (...a) => laptopSays(...a), log: (m) => console.log(m) }),
  });
  const homework = createHomework({
    recipes, runs, scores, foreground, jobsRoot: JOBS_ROOT, boxFor: (folder) => boxFor(folder, { alone: true }), enabled: () => brainSetting('brain_homework', true) === true, ownToo: config.laptopHelp.includes('examples'),
    soon: config.jobs, generate: (prompt, { signal } = {}) => laptopSays(prompt, { signal }), pc: deps.pc ?? (() => captureBridge.pc()),
    taught: createNight({ skills: teacher.view, note: teacher.note, log: (m) => console.log(m), practise: (s, { signal }) => startDrill(teacher.skills().find((x) => x.name === s.name), signal)?.out ?? null }),
    ...(deps.homework ?? {}), log: (m) => console.log(m),
  });
  // ... and the good examples for a training of the model itself, counted here and written out only when he asks
  const examples = createExamples({
    store: db, get: (id) => runs.get(id), owner: () => ({ name: profileStore.get().name === 'the user' ? [] : profileStore.get().name }), recipeBy: (id) => recipes.get(id)?.madeBy ?? null, notebook: fileURLToPath(new URL('./training', import.meta.url)),
    start: () => ({ system: runSystem({ assistantName: 'Jarvis', name: 'the user' }), tools: registry.schemas('auto') }),
  });
  // 1B.12: the laptop brain adds one remark behind a finished answer (character/remark.js): a tiny second call that goes on from the same messages, so
  // little is read twice. Code decides whether the line may stand there. Too slow, no idea, not allowed: then there is none.
  const remarkAfter = async ({ messages, reply, final, outside, signal }) => {
    if (!character.inTheMood()) return '';
    // an answer from outside: the laptop never read those messages, so it gets the last question and answer only
    const talk = outside ? [messages.at(-1), { role: 'assistant', content: reply.slice(0, 3000) }] : [...messages.map(bare), { role: 'assistant', content: reply }];
    if (!outside && (final?.prompt_eval_count ?? 0) + (final?.eval_count ?? 0) > NUM_CTX - 1000) return '';
    const { level, aboutMe } = character.settings();
    try {
      const r = await ollama.chat({
        model: CHAT_MODEL, stream: false, think: false, keep_alive: KEEP_ALIVE,
        messages: [...talk, { role: 'user', content: remarkPrompt({ level, aboutMe }) }],
        options: { num_ctx: NUM_CTX, num_predict: 40, temperature: 0.9 },
      }, { signal: AbortSignal.any([signal, AbortSignal.timeout(deps.remarkMs ?? 2500)]) });
      const line = r.ok ? cleanRemark((await r.json()).message?.content, { recent: character.recent(), aboutMe }) : '';
      if (line) character.remember(line);
      return line;
    } catch { return ''; }
  };
  // What is really kept, whatever he says now ("thanks", "is my reminder set?"): the reminders and planned wishes that still wait, and the facts he told in this chat.
  // before: what this chat was before his message. everything: also the reminders of other chats.
  const keptProofs = (chatId, before, { everything = false } = {}) => {
    const own = new Set(before.flatMap((m) => [m.meta?.reminder?.jobId, m.meta?.planned?.jobId]));
    const waiting = db.all("SELECT id, run_at FROM jobs WHERE type IN ('reminder', 'wish') AND status IN ('queued', 'running')").filter((r) => everything || own.has(r.id));
    const gone = new Set(before.map((m) => m.meta?.memoryForgot?.id));
    const kept = before.flatMap((m, i) => (m.meta?.memoryKept && !gone.has(m.meta.memoryKept.id) ? [`${m.meta.memoryKept.object ?? ''} ${before[i - 1]?.content ?? ''}`] : []));
    return { scheduled: waiting.length, times: waiting.map((r) => { const p = zonedParts(Date.parse(r.run_at), ownerZone()); return `${p.h}:${p.mi}`; }), kept, keptNow: everything ? kept.length > 0 : Boolean(before.at(-1)?.meta?.memoryKept) };
  };
  // What earlier turns of this chat really did (the last 10 runs).
  const chatProofs = (chatId, before) => ({ ...mergeProofs(db.all('SELECT id FROM runs WHERE session_id = ? ORDER BY started_at DESC LIMIT 10', chatId).map((r) => proofsOfRun(runs.get(r.id)))), ...keptProofs(chatId, before, { everything: true }) });
  const sameDir = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

  function resetRag(chatId) {
    indexStore.remove(chatId);
    given.removeChat(chatId);
  }

  // pdf-parse's own page renderer, but the text is kept per page so chunks carry page numbers (M25).
  async function readPdf(buffer) {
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
    const data = await pdfParse(buffer, { pagerender });
    return { text: typeof data?.text === 'string' ? data.text : '', pages: Array.from(pages, (p) => p ?? '') };
  }

  // Returns { text, pages? } or { status: 'empty' | 'failed' | 'unsupported', warning }. P2.10: the type comes from
  // the file's first bytes plus its extension; PDFs never fall through to text, .docx goes through mammoth, images
  // through OCR, and text must be valid UTF-8. A file that cannot be read is reported, never guessed at.
  async function extractTextFromFile(file) {
    const name = file.originalname || '';
    const kind = detectType(file.buffer, name);
    if (kind.status) return kind;

    if (kind.type === 'pdf') {
      try {
        const pdf = await readPdf(file.buffer);
        if (!pdf.text.trim() && !pdf.pages.some((p) => p.trim())) {
          return { status: 'empty', warning: 'No text layer (scanned PDF); OCR of scanned PDFs is not supported yet' };
        }
        return pdf;
      } catch (err) {
        console.error('[rag] Failed to parse PDF', name, err?.message ?? err);
        return { status: 'failed', warning: 'This PDF could not be read' };
      }
    }

    if (kind.type === 'docx') {
      try {
        return { text: await docxToText(file.buffer) };
      } catch (err) {
        console.error('[rag] Failed to read .docx', name, err?.message ?? err);
        return { status: 'failed', warning: 'This Word file could not be read' };
      }
    }

    if (kind.type === 'image') {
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

    return decodeText(file.buffer);
  }

  // P2.10 (M3): embeddings go in batches of 32 inputs, 60 seconds per batch, one more try on a 5xx answer.
  const EMBED_BATCH = 32;
  // P4.3: a file with more chunks than this is embedded by a background job (two batches take ~45 s on the CPU).
  const BACKGROUND_CHUNKS = 64;
  const EMBED_BATCH_TIMEOUT_MS = 60000;

  async function embedBatch(input, signal) {
    for (let attempt = 1; ; attempt += 1) {
      let res;
      try {
        res = await ollama.embed(
          { model: EMBEDDING_MODEL, input, keep_alive: KEEP_ALIVE, options: { num_gpu: 0 } },
          { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(EMBED_BATCH_TIMEOUT_MS)]) : AbortSignal.timeout(EMBED_BATCH_TIMEOUT_MS) },
        );
      } catch (err) {
        if (signal?.aborted) throw signal.reason ?? err; // stepped aside: not an Ollama failure
        throw ollamaFailure(mapOllamaError(err), err);
      }
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (!Array.isArray(data?.embeddings) || data.embeddings.length !== input.length) {
          throw ollamaFailure({ status: 502, code: 'UPSTREAM', message: 'Ollama returned no embeddings' });
        }
        return data.embeddings;
      }
      const text = await res.text().catch(() => '');
      console.error(`[rag] Embedding request failed: HTTP ${res.status} ${text.slice(0, 300)}`);
      if (res.status >= 500 && attempt === 1) continue;
      throw ollamaFailure(mapOllamaHttpError(res.status, text, EMBEDDING_MODEL));
    }
  }

  // Texts in, one vector per text out. A failure throws with a clear code (OLLAMA_DOWN, MODEL_MISSING, TIMEOUT,
  // UPSTREAM) so the caller can tell the user.
  async function embedTexts(texts, { signal } = {}) {
    const input = texts.filter((t) => typeof t === 'string' && t.trim().length > 0);
    if (!input.length) return [];
    const batches = Math.ceil(input.length / EMBED_BATCH);
    const out = [];
    for (let b = 0; b < batches; b += 1) {
      if (batches > 1) console.log(`[rag] embedding batch ${b + 1}/${batches}`);
      out.push(...(await embedBatch(input.slice(b * EMBED_BATCH, (b + 1) * EMBED_BATCH), signal)));
    }
    return out;
  }

  // P2.9 (book 8.7.3): the embedder gets task prefixes; stored chunk text stays as it was.
  const prefix = prefixFor(EMBEDDING_MODEL);
  const embedDocs = (items, opts) => embedTexts(items.map(({ text, title }) => prefix.doc(text, title)), opts);
  const embedQuery = async (question, opts) => (await embedTexts([prefix.query(question, 'search')], opts))[0] ?? null;

  // P4.2: memory jobs use the chat model (same num_ctx, so Ollama does not reload it) with a JSON format.
  // signal: set by the foreground gate, aborts the call when a chat answer or run starts (it is retried later).
  const memoryGenerate = async (prompt, format, { numPredict = 500, signal } = {}) => {
    const res = await ollama.chat({
      model: CHAT_MODEL, stream: false, think: false, keep_alive: KEEP_ALIVE, format,
      messages: [{ role: 'user', content: prompt }],
      options: { num_ctx: NUM_CTX, num_predict: numPredict, temperature: 0 },
    }, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(OLLAMA_TIMEOUT_MS)]) : AbortSignal.timeout(OLLAMA_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`memory model call: HTTP ${res.status}`);
    return (await res.json()).message?.content ?? '';
  };
  // one short answer from the laptop brain (homework: another wish of the same kind, and which recipe fits)
  const laptopSays = async (prompt, { signal, format, temperature = 0.8, penalty = null, most = 200 } = {}) => {
    const limit = AbortSignal.timeout(OLLAMA_TIMEOUT_MS);
    const res = await ollama.chat({ model: AGENT_MODEL, stream: false, think: false, keep_alive: KEEP_ALIVE, messages: [{ role: 'user', content: prompt }], options: { num_ctx: NUM_CTX, num_predict: most, temperature, ...(penalty === null ? {} : { presence_penalty: penalty }) }, ...(format ? { format } : {}) }, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
    if (!res.ok) throw new Error(`the laptop brain did not answer: HTTP ${res.status}`);
    return (await res.json()).message?.content ?? '';
  };
  const memoryService = createMemoryService({
    store: db,
    memory,
    profile: profileStore,
    generate: memoryGenerate,
    embedDoc: async (text, opts) => (await embedDocs([{ text }], opts))[0],
    embedQuery,
    estimate: (text) => estimateTokens(text, kindOf(text), ratioByModel.get(CHAT_MODEL)),
    idleMs: config.memoryIdleMinutes * 60 * 1000,
    budget: config.memoryBudget,
    foreground,
  });
  // P4.3: the job queue. Model jobs wait for the foreground (chat answers and runs); reminders do not.
  // P5.4: while the desktop app listens (GET /api/notifications/stream) it shows the notification itself and opens the right chat on a
  // click; the Windows toast below is only the fallback for when nobody listens.
  const hub = createNotificationHub();
  const toast = deps.notify ?? createNotifier();
  // P5.5: settings (a key/value table), quiet hours and the notifications held back during them.
  const getSetting = (key, fallback = null) => { const r = db.get('SELECT value FROM app_settings WHERE key = ?', key); try { return r ? JSON.parse(r.value) : fallback; } catch { return fallback; } };
  const setSetting = (key, value) => db.run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
  const ownerZone = () => profileStore.get().timezone;
  const getQuiet = () => normalizeQuiet(getSetting('quietHours', DEFAULT_QUIET)).quiet ?? DEFAULT_QUIET;
  const held = {
    list: () => db.all('SELECT * FROM held_notifications ORDER BY id'),
    add: (n) => db.run('INSERT INTO held_notifications (created_at, title, body, chat_id, run_id) VALUES (?, ?, ?, ?, ?)',
      new Date().toISOString(), String(n.title ?? 'Jarvis').slice(0, 80), String(n.body ?? '').slice(0, 240), n.chatId ?? null, n.runId ?? null),
    clear: (ids) => db.tx(() => { for (const id of ids) db.run('DELETE FROM held_notifications WHERE id = ?', id); }),
    count: () => db.get('SELECT COUNT(*) AS n FROM held_notifications').n,
  };
  let focusedAt = null; // the last time the page told us you were looking at it (POST /api/presence): "at the desk"
  const notify = async (n) => {
    if (!n?.urgent && isQuiet(Date.now(), ownerZone(), getQuiet())) { held.add(n ?? {}); return { ok: true, method: 'held' }; } // read out in the next briefing
    const item = hub.publish(n ?? {});
    if (hub.listeners > 0) return { ok: true, method: 'desktop', id: item.id };
    item.toasted = true;
    return toast(n);
  };
  // P4.4: whole-folder indexing (a workspace lives in the index tables under a "ws-..." scope id)
  const wsIndexer = createWorkspaceIndexer({
    indexStore, embedDocs, foreground, embedBatch: EMBED_BATCH, maxFiles: config.workspaceMaxFiles, maxChunks: config.workspaceMaxChunks,
  });
  // P5.5: the briefing and the monitor pass. They read `jobs` only when they run: the scheduler below is built with their handlers.
  const jobList = (o) => jobs.list(o);
  const briefing = createBriefing({
    gather: ({ held: heldRows }) => gatherFacts({
      tz: ownerZone(), db, jobs: { list: jobList }, runs, listPendingFacts: () => memory.listFacts({ status: 'pending' }),
      workspaces: config.workspaces, boxed: config.agentWsWindows, ollama, held: heldRows, skills: teacher.view(),
    }),
    askModel: (system) => memoryGenerate(`${system}\n\nWrite the briefing now.`, undefined, { numPredict: 500 }),
    chatStore, notify, getProfile: () => profileStore.get(), held, presence: () => focusedAt, tz: ownerZone, joke: character.joke,
  });
  const monitors = createMonitors({
    store: db, notify, ollama, jobs: { list: jobList }, watchFolders: config.watchFolders,
    diskRoots: config.monitorDisks.length ? config.monitorDisks : (process.platform === 'win32' ? ['C:\\'] : []),
  });
  const jobs = createScheduler({
    store: db,
    foreground,
    pollMs: config.jobsPollSeconds * 1000,
    handlers: createHandlers({
      notify, runs, resolveWorkspace, memoryService, indexStore, embedDocs, foreground, embedBatch: EMBED_BATCH,
      runEval: createEvalSuite({ backendDir: path.dirname(fileURLToPath(import.meta.url)), port: config.evalPort }),
      indexWorkspace: wsIndexer.run,
      briefing, monitors, homework, doWish, wishBrokeOff, say: character.say,
      checkBrains: async ({ signal }) => {
        ledger.tidy();
        undo.tidy().catch((err) => console.warn('[undo] old versions could not be tidied:', err.message)); // 30 days, 5 GB
        const { cloud, off, mode } = brainSettings();
        if (cloud !== true || mode === 'offline' || !omniKey()) return { skipped: 'big brains are off' };
        const health = await createBrainCheck({ client: brainClient, brains: BRAINS, used: ledger.used })({ off, signal });
        setSetting('brain_health', health);
        return health;
      },
    }),
  });
  if (config.jobs) jobs.start();
  // P5.5: the morning briefing and the monitor pass exist from the first start on (once: a job you delete stays deleted).
  if (config.jobs && config.defaultJobs && !getSetting('defaultJobsCreated')) {
    jobs.enqueue('briefing', {}, { cron: '30 8 * * 1-5', title: 'Morning briefing' });
    jobs.enqueue('monitor', {}, { cron: '*/5 * * * *', title: 'Monitors' });
    setSetting('defaultJobsCreated', new Date().toISOString());
  }

  if (config.jobs && config.defaultJobs && !getSetting('brainCheckCreated')) {
    jobs.enqueue('brain_check', {}, { cron: '40 3 * * *', title: 'Test of the free brains' });
    setSetting('brainCheckCreated', new Date().toISOString());
  }
  if (config.jobs && config.defaultJobs && !getSetting('homeworkCreated')) {
    jobs.enqueue('homework', {}, { cron: '20 * * * *', title: 'Homework of the laptop brain' }); // once an hour a short look: is there something, and is the PC quiet?
    setSetting('homeworkCreated', new Date().toISOString());
  }

  // --- P4.4 workspace index: one waiting pass per folder, a nightly pass, and a watcher for changes while we run ---
  const NIGHTLY_CRON = '30 3 * * *';
  const workspaceJobs = (workspace) => jobs.list({ types: ['workspace_index'] })
    .filter((j) => typeof j.payload.workspace === 'string' && sameDir(j.payload.workspace, workspace));
  // A pass that is already waiting covers the change; one that is running may have missed it, so a second may queue.
  function requestWorkspaceIndex(workspace, { full = false } = {}) {
    const waiting = workspaceJobs(workspace).find((j) => !j.cron && j.status === 'queued' && (j.payload.full === true) === full);
    if (waiting) return waiting;
    return jobs.enqueue('workspace_index', { workspace, ...(full ? { full: true } : {}) });
  }
  const watcher = createWorkspaceWatcher({
    debounceMs: config.workspaceDebounceMs,
    skipUnder: [DATA_DIR],
    // only while the folder is enrolled (its nightly job exists); deleting the index stops the watcher
    onChange: (workspace) => {
      if (!config.jobs || !workspaceJobs(workspace).some((j) => j.cron)) { watcher.stop(workspace); return; }
      requestWorkspaceIndex(workspace);
    },
  });
  // Enrol a folder: the nightly pass exists and, when allowed, its changes are watched.
  function enrollWorkspace(workspace) {
    if (!workspaceJobs(workspace).some((j) => j.cron)) {
      jobs.enqueue('workspace_index', { workspace }, { cron: NIGHTLY_CRON, title: `Nightly index: ${path.basename(workspace)}` });
    }
    if (config.workspaceWatch && config.jobs) watcher.start(workspace);
  }
  if (config.workspaceWatch && config.jobs) {
    for (const j of jobs.list({ types: ['workspace_index'] })) {
      if (j.cron && typeof j.payload.workspace === 'string' && config.workspaces.some((w) => sameDir(w, j.payload.workspace)) && fs.existsSync(j.payload.workspace)) watcher.start(j.payload.workspace);
    }
  }

  // search_workspace (agent tool): the best pieces of the indexed workspace for a query, or null when not indexed.
  async function searchWorkspace({ workspace, query, k }) {
    if (!wsIndexer.summary(workspace).indexed) return null;
    const r = await buildRagContext(null, query, { workspace, limit: k, expand: 0 });
    return (r?.items ?? []).map((it) => ({ file: it.file, label: it.label, lines: it.lines, text: it.text.slice(0, 700) }));
  }

  const memoryTimers = [];
  if (config.memoryJobs) {
    // chats left unread while the backend was off; then the 14-day expiry of pending facts every 6 hours
    memoryTimers.push(setTimeout(() => {
      memoryService.catchUp()
        .then((n) => { if (n) console.log(`[memory] read ${n} quiet chats`); })
        .catch((err) => console.warn('[memory] catch-up failed:', err.message));
    }, 30000));
    memoryTimers.push(setInterval(() => memory.sweep(), 6 * 60 * 60 * 1000));
  }
  // the laptop brain is sometimes loaded only partly onto the graphics card (1B.8, src/llm/card.js)
  // MASTER I 3.3: loaded and awake before he presses Enter
  const ready = createReady({
    ollama, model: CHAT_MODEL, numCtx: NUM_CTX, keepAlive: KEEP_ALIVE, busy: () => foreground.busy(), log: (m) => console.log(m),
    wanted: () => brain.pick({ kind: 'talk' })[0] === LOCAL,
    box: () => boxFor(path.join(JOBS_ROOT, 'awake'), { alone: false }),
  });
  app.locals.ready = ready;
  // voice=1: he was called ("Jarvis"), so the ears and the voice are loaded as well, while he still talks
  app.post('/api/ready', (req, res) => {
    if (req.query.voice === '1') { stt.ensure?.()?.catch?.(() => {}); tts.ready?.(); }
    res.status(202).json({ started: ready.get() });
  });
  vm = deps.vm ?? (config.jobs ? createVm({ box: () => boxFor(path.join(JOBS_ROOT, 'awake'), { alone: false }), foreground, log: (m) => console.log(m) }) : null);
  if (config.jobs) {
    const card = createCardWatch({ ollama, models: [CHAT_MODEL, AGENT_MODEL], numCtx: NUM_CTX, keepAlive: KEEP_ALIVE, foreground, kept, log: (m) => console.log(m) });
    memoryTimers.push(setInterval(() => card.look(), 3 * 60 * 1000)); kept.whenQuiet(60_000, () => card.look()); kept.whenQuiet(5000, () => vm.give());
  }
  for (const t of memoryTimers) t.unref?.();

  // An index built with another embedding model or format is re-embedded from its stored texts before it is
  // searched or added to, so old and new vectors are never compared (I1). Returns the usable index or null.
  async function loadIndex(chatId) {
    const status = indexStore.status(chatId);
    if (!status || !status.chunkCount || !indexStore.isStale(status)) return status;
    const index = indexStore.get(chatId);
    console.log(`[index] ${chatId}: rebuilding ${index.chunks.length} chunks for ${EMBEDDING_MODEL} (format ${INDEX_FORMAT})`);
    const embeddings = await embedDocs(index.chunks.map((c) => ({ text: c.text, title: c.metadata?.fileName })));
    indexStore.reembed(chatId, embeddings);
    return indexStore.status(chatId);
  }

  // The files of a chat, each with the true state of its background indexing. The stored mark only names the job; the job
  // can be deleted, fail for good, be missed, or vanish in a crash, so what counts is whether it can still finish:
  //   indexing: <job id>   it is queued, running or paused
  //   keywordsOnly: true   it is not, and vectors are missing: the file is found by keywords only (upload it again to finish)
  const JOB_ALIVE = new Set(['queued', 'running', 'paused']);
  function chatFiles(chatId) {
    return indexStore.listFiles(chatId).map((f) => {
      if (!f.indexing || JOB_ALIVE.has(jobs.get(f.indexing)?.status)) return f;
      const { indexing, ...file } = f; // eslint-disable-line no-unused-vars
      return indexStore.vectorCount(chatId, f.fileId) < (f.chunks ?? 0) ? { ...file, keywordsOnly: true } : file;
    });
  }
  const queueIndexJob = (chatId, { fileId, name }) => {
    const job = jobs.enqueue('index_document', { chatId, fileId, name }, { title: `Index ${name}` });
    indexStore.setFileExtra(chatId, fileId, { indexing: job.id });
    return job.id;
  };

  // Index uploaded files for one chat: read each file (by its real type), chunk it, embed all new chunks in
  // batches, and add them to the chat's index on disk. Returns one report per file:
  // { name, fileId, status: 'indexed' | 'empty' | 'unsupported' | 'failed', chunks, chars, warnings }.
  // P2.10: a file already in the chat is skipped (L14), and a file that would take the chat over
  // MAX_CHUNKS_PER_CHAT is refused before anything is embedded; nothing already indexed is ever dropped.
  async function indexFilesForSession(chatId, files) {
    const texts = [];
    const metadatas = [];
    const reports = [];
    const fileEntries = [];
    const backgroundFiles = []; // P4.3: [{ report, entry, docs }] embedded later by an index_document job
    const indexedAt = Date.now();

    const existing = await loadIndex(chatId); // a stale index is rebuilt before new chunks join it
    const known = new Map(chatFiles(chatId).map((f) => [f.sha256, f]));
    let used = existing?.chunkCount ?? 0;

    for (const file of files) {
      // A stable id per file content (first 12 hex of SHA-256): chunk ids and DELETE /api/documents use it.
      const sha256 = crypto.createHash('sha256').update(file.buffer ?? Buffer.alloc(0)).digest('hex');
      const fileId = sha256.slice(0, 12);
      const report = { name: file.originalname, fileId, status: 'indexed', chunks: 0, chars: 0, warnings: [] };
      reports.push(report);

      const same = known.get(sha256);
      if (same) {
        report.chunks = same.chunks ?? 0;
        report.chars = same.chars ?? 0;
        if (same.keywordsOnly && config.jobs) { // its job ended without finishing: go on where it stopped
          report.status = 'indexing';
          report.jobId = queueIndexJob(chatId, same);
          report.warnings.push('Already here, but its indexing had stopped: it goes on now (see Jobs)');
          known.set(sha256, { ...same, keywordsOnly: false });
          continue;
        }
        report.warnings.push('duplicate, skipped');
        continue;
      }

      try { given.keep(chatId, file.originalname, file.buffer); } catch (err) { console.warn('[given] not kept:', err.message); }
      const canWork = () => { if (!given.get(chatId, fileId)) return false; report.status = 'kept'; return true; };
      if (onlyForWork(file.originalname)) {
        if (sniff(file.buffer) !== 'zip' && !/\.rtf$/i.test(file.originalname)) { given.remove(chatId, fileId); report.status = 'unsupported'; report.warnings.push('This is not really a file of that type'); continue; }
        if (canWork()) report.warnings.push(/\.skill$/i.test(file.originalname) ? 'Say \u201clearn this skill\u201d and I take it.' : 'I can work on it, but not search in it'); else { report.status = 'failed'; report.warnings.push('It could not be kept'); }
        continue;
      }
      const sourceKind = inferSourceKind(file);
      const extracted = await extractTextFromFile(file);
      if (extracted.status) {
        report.status = extracted.status;
        if (extracted.status === 'empty' && ['image', 'pdf'].includes(sniff(file.buffer))) canWork(); // a photo, a scan: no text, but a job can still do something with it
        else given.remove(chatId, fileId);
        report.warnings.push(extracted.warning);
        continue;
      }

      const chunkObjects = chunkBySourceKind(extracted.text, {
        sourceKind,
        fileName: file.originalname,
        pages: extracted.pages,
      });
      if (!chunkObjects.length) {
        if (sniff(file.buffer) !== 'image' || !canWork()) report.status = 'empty';
        report.warnings.push('No text was found in this file');
        continue;
      }
      if (used + chunkObjects.length > MAX_CHUNKS_PER_CHAT) {
        report.status = 'failed';
        report.warnings.push(
          `Too big for this chat: it would need ${chunkObjects.length} more parts and the chat already holds ${used} `
          + `of ${MAX_CHUNKS_PER_CHAT}. Remove a file or use a new chat.`,
        );
        continue;
      }
      used += chunkObjects.length;

      report.chunks = chunkObjects.length;
      report.chars = extracted.text.trim().length;
      const entry = {
        fileId, name: file.originalname, kind: sourceKind, sha256, chunks: report.chunks, chars: report.chars, indexedAt,
      };
      known.set(sha256, entry); // the same file twice in one upload counts once
      // P4.3 (decision D5): a big file is stored now without vectors (keyword search works at once) and a background
      // job embeds it with progress, so the upload request no longer waits minutes.
      const later = config.jobs && chunkObjects.length > BACKGROUND_CHUNKS;
      if (later) backgroundFiles.push({ report, entry, docs: [] });
      else fileEntries.push(entry);
      for (let i = 0; i < chunkObjects.length; i += 1) {
        const chunk = chunkObjects[i];
        const metadata = {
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
        };
        if (later) {
          backgroundFiles.at(-1).docs.push({ id: `${fileId}-${String(i).padStart(4, '0')}`, text: chunk.text, metadata });
        } else {
          texts.push(chunk.text);
          metadatas.push(metadata);
        }
      }
    }

    if (backgroundFiles.length) {
      indexStore.add(chatId, backgroundFiles.map((b) => ({ ...b.entry, indexing: true })), backgroundFiles.flatMap((b) => b.docs));
      for (const b of backgroundFiles) {
        b.report.status = 'indexing';
        b.report.jobId = queueIndexJob(chatId, b.entry);
        b.report.warnings.push('Large file: it is searchable by keywords now and fully in a few minutes (see Jobs)');
      }
    }

    if (!texts.length) return reports;

    const embeddings = await embedDocs(texts.map((text, i) => ({ text, title: metadatas[i].fileName })));
    const docs = embeddings.map((embedding, index) => ({
      // Stable chunk id: <fileId>-<chunk number> (book 8.7.5).
      id: `${metadatas[index].fileId}-${String(metadatas[index].chunkIndex).padStart(4, '0')}`,
      text: texts[index],
      embedding,
      metadata: metadatas[index],
    }));

    indexStore.add(chatId, fileEntries, docs);

    return reports;
  }

  // Retrieval v2 for one question (book 8.7.4, card P2.9; P4.1: the lists now come from SQLite):
  //   1) vector list: top 40 chunks by cosine against the prefixed question (sqlite-vec, k = 40)
  //   2) lexical list: chunks holding an exact identifier from the question, then the FTS5 bm25 top 40
  //   3) reciprocal rank fusion (k = 60) of the two lists
  //   4) keep the top 6, skipping near-duplicates (cosine > 0.98 to a chunk already kept)
  //   5) add the next chunk of the best 2 results; they go last, so the token budget drops them first
  // No domain filter and no length, density, recency or domain multipliers any more (M13, M18).
  // Chunks are named by their SQLite rowid inside this function; the public result uses the chunk's stable id.
  // P4.4: `workspace` (a folder of WORKSPACES) adds that folder's index to the chat's own uploads: the vector lists
  // are merged by cosine, the keyword lists interleaved (bm25 scores of two indexes cannot be compared), then the
  // same fusion runs. chatId may be null (the agent's search_workspace). limit / expand: how many chunks to keep and
  // how many get their next chunk added. With no workspace the result is exactly what it was before P4.4.
  async function buildRagContext(chatId, question, { debug = false, workspace = null, limit = FINAL_CONTEXT_CHUNKS, expand = NEIGHBOUR_EXPANSION } = {}) {
    const index = chatId ? await loadIndex(chatId) : null;
    const scopes = index?.chunkCount ? [chatId] : [];
    let wsScope = null;
    let vectorScopes = [...scopes];
    if (workspace) {
      const st = indexStore.status(workspaceScope(workspace));
      if (st?.chunkCount) {
        wsScope = workspaceScope(workspace);
        scopes.push(wsScope);
        // vectors of another model cannot be compared: keyword search only, until the re-index job has run
        if (indexStore.isStale(st)) requestWorkspaceIndex(workspace);
        else vectorScopes = [...vectorScopes, wsScope];
      }
    }
    const chunkCount = scopes.reduce((n, sc) => n + indexStore.countChunks(sc), 0);
    if (!chunkCount || typeof question !== 'string' || !question.trim()) {
      return null;
    }

    try {
      const queryVector = await embedQuery(question);
      if (!queryVector) return null;

      const vectorHits = vectorScopes.flatMap((sc) => indexStore.vectorSearch(sc, queryVector, VECTOR_CANDIDATES))
        .sort((a, b) => b.cosine - a.cosine).slice(0, VECTOR_CANDIDATES);
      const vectorList = vectorHits.map((h) => h.rowId);

      const identifiers = queryIdentifiers(question);
      const rows = identifiers.length ? scopes.flatMap((sc) => indexStore.texts(sc)) : [];
      const exact = identifierHits(rows.map((r) => r.text), identifiers).map((i) => rows[i].id);
      const bm25Lists = scopes.map((sc) => indexStore.lexicalSearch(sc, question, LEXICAL_CANDIDATES));
      const bm25 = [];
      for (let r = 0; r < LEXICAL_CANDIDATES; r += 1) for (const list of bm25Lists) if (r < list.length) bm25.push(list[r]);
      // Exact identifier hits lead the lexical list and are also fused as a list of their own: an exact
      // NEXT_PUBLIC_API_URL is a separate, strong signal (the book says "appended"; at the end of a 40-long list
      // they rarely survive the fusion, eval run p2-9b).
      const lexicalList = [...new Set([...exact, ...bm25])];

      const fused = rrf(exact.length ? [vectorList, lexicalList, exact] : [vectorList, lexicalList], RRF_K);
      // Every chunk that can be shown or compared, with its vector.
      // rowids are unique across scopes (one chunks table); chunkScope remembers which scope a chunk came from
      const chunkScope = new Map();
      const chunksOf = (ids) => {
        const found = new Map();
        for (const sc of scopes) {
          for (const [rowId, chunk] of indexStore.chunksById(sc, ids.filter((id) => !found.has(id)))) { found.set(rowId, chunk); chunkScope.set(rowId, sc); }
        }
        return found;
      };
      const known = chunksOf([...new Set([...fused.map((f) => f.id), ...vectorList.slice(0, 1)])]);
      const cosineTo = (a, b) => (a && b ? cosineSimilarity(a, b) : NaN);
      const final = [];
      for (const { id, score } of fused) {
        if (final.length >= limit) break;
        if (final.some((f) => cosineTo(known.get(f.i).embedding, known.get(id).embedding) > NEAR_DUPLICATE)) continue;
        final.push({ i: id, score });
      }
      if (!final.length) return null;

      const chosen = new Set(final.map((f) => f.i));
      const neighbours = [];
      for (const { i } of final.slice(0, expand)) {
        const meta = known.get(i).metadata || {};
        const next = indexStore.neighbour(chunkScope.get(i), meta.fileId, meta.chunkIndex);
        if (next !== null && !chosen.has(next)) {
          chosen.add(next);
          neighbours.push(next);
        }
      }
      for (const [rowId, chunk] of chunksOf(neighbours)) known.set(rowId, chunk);
      const docs = { get: (i) => known.get(i) };

      const sent = [...final.map((f) => f.i), ...neighbours];
      const parts = sent.map((i, n) => `Source ${n + 1} [${chunkLabel(docs.get(i).metadata || {}, n)}]:\n${docs.get(i).text}`);
      const sources = sent.map((i) => {
        const doc = docs.get(i);
        const meta = doc.metadata || {};
        // (This used to end with a double-encoded "..." character that showed as garbage in the Sources panel.)
        const preview = doc.text.length > 260 ? `${doc.text.slice(0, 260)}…` : doc.text;
        return {
          fileId: meta.fileId || null,
          chunkId: doc.id,
          label: chunkLabel(meta, 0),
          file: meta.fileName || 'unknown',
          chunk: typeof meta.chunkIndex === 'number' ? meta.chunkIndex + 1 : null,
          kind: meta.sourceKind || null,
          preview,
          ...(meta.workspace ? { workspace: true, lines: meta.lines ?? null } : {}),
        };
      });

      const topCosine = vectorHits.length ? vectorHits[0].cosine : null;
      const cosineOf = new Map(vectorHits.map((h) => [h.rowId, h.cosine]));
      const vectorRank = new Map(vectorList.map((i, r) => [i, r + 1]));
      const lexicalRank = new Map(lexicalList.map((i, r) => [i, r + 1]));
      const exactSet = new Set(exact);
      const describe = (i) => ({
        chunkId: docs.get(i).id,
        file: docs.get(i).metadata?.fileName || 'unknown',
        // Chunks outside the vector top 40 have no k-NN distance: their cosine is computed from the stored vector.
        cosine: cosineOf.get(i) ?? cosineTo(queryVector, docs.get(i).embedding),
        vectorRank: vectorRank.get(i) ?? null,
        lexicalRank: lexicalRank.get(i) ?? null,
        exact: exactSet.has(i),
        textPreview: docs.get(i).text.slice(0, 200),
        text: docs.get(i).text,
      });

      // What the eval reads (P2.6): the fused ranking (top 10) and the neighbours that were added.
      // The chat route adds `injected` once the token budget has decided how many chunks are really sent.
      const debugInfo = !debug ? undefined : {
        final: fused.slice(0, DEBUG_RANKS).map(({ id, score }, r) => ({ ...describe(id), rank: r + 1, score })),
        neighbours: neighbours.map((i) => describe(i)),
        identifiers,
        confidence: topCosine,
        topCosine,
        threshold: RAG_MIN_CONFIDENCE,
        chunksIndexed: chunkCount,
      };
      return {
        contextText: parts.join('\n\n'),
        parts,
        partIds: sent.map((i) => docs.get(i).id),
        sources,
        // the pieces themselves, for the agent's search_workspace
        items: sent.map((i) => ({ file: docs.get(i).metadata?.fileName ?? 'unknown', label: chunkLabel(docs.get(i).metadata || {}, 0), lines: docs.get(i).metadata?.lines ?? null, text: docs.get(i).text })),
        usedWorkspace: wsScope !== null,
        debug: debugInfo,
        confidence: topCosine,
        // P2.7 gate inputs (book 8.7.6): the best raw cosine, and whether an exact identifier was found.
        topCosine,
        exactMatch: exact.length > 0,
        // P4.3: a file has no vectors yet (or its indexing stopped) and the keyword search found something
        keywordWhileIndexing: lexicalList.length > 0 && ((chatId && chatFiles(chatId).some((f) => f.indexing || f.keywordsOnly))
          || (wsScope !== null && indexStore.hasMissingVectors(wsScope))),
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
    res.json({ ...(await getHealth(config)), box: (deps.boxState ?? boxState)(), mcp: mcp?.status() ?? [], stt: await stt.status(), tts: tts.status() });
  }));
  // server.js calls this once: the work box is asked for a sign of life when the brain is up, so a box that hangs is said on the page before he gives a job. Every two minutes again while it is down.
  app.locals.watchBox = () => {
    const look = async () => { let next = 60_000; try { if (!config.wslDistro) return; if ((await getHealth(config)).ollama?.reachable) next = await askBox({ distro: config.wslDistro, user: config.wslUser }) ? 0 : 120_000; } catch { /* asked again */ } if (next) setTimeout(look, next).unref(); };
    setTimeout(look, 30_000).unref();
  };

  // --- P5.4 notifications for the desktop app. The stream is read by the Electron main process (which holds the token) and every item
  // becomes a native notification there. POST makes one by hand (tests, scripts that know the token).
  app.get('/api/notifications/stream', (req, res) => {
    const after = Number.parseInt(String(req.headers['last-event-id'] ?? ''), 10);
    const sse = openSse(res);
    sse.send('ready', {});
    // ?passive=1 (P5.5): the page only wants the text to speak; it shows nothing, so a Windows toast is still used when nobody else listens
    const stop = hub.subscribe((item) => sse.send('notification', item), { after: Number.isInteger(after) ? after : null, passive: req.query.passive === '1' });
    res.on('close', () => { stop(); sse.close(); });
  });
  app.post('/api/notifications', (req, res) => {
    const { title, body } = req.body ?? {};
    if (typeof body !== 'string' || !body.trim() || (title !== undefined && typeof title !== 'string')) {
      return sendError(res, 400, 'BAD_REQUEST', 'Send { title?: string, body: string, chatId?: uuid }');
    }
    const item = hub.publish({ title, body, chatId: req.body.chatId, runId: req.body.runId });
    return res.status(201).json({ id: item.id, delivered: hub.listeners });
  });

  // --- MASTER I 3.7: the Skills page. { on } switches one, { text } is his own version of it, { text: null } brings the original back.
  const taughtPage = () => { const mine = teacher.view(); const names = new Set(mine.map((s) => s.name)); return { taught: mine, rules: teacher.rules().filter((r) => !names.has(r.for)).map((r) => ({ id: r.id, text: r.text, at: r.at, from: r.from })), practising: drill && { name: drill.name, phase: drill.phase, reply: drill.reply, undo: drill.undo, running: drill.running } }; };
  app.get('/api/skills', (req, res) => res.set('Cache-Control', 'no-store').json({ skills: skills.list(), ...taughtPage() }));
  app.put('/api/skills/:name', (req, res) => {
    const { on, text } = req.body ?? {};
    if ((on !== undefined && typeof on !== 'boolean') || (text !== undefined && text !== null && typeof text !== 'string') || (on === undefined && text === undefined)) return sendError(res, 400, 'BAD_REQUEST', 'send on (true or false) or text');
    const out = skills.set(req.params.name, { on, text });
    if (!out) return sendError(res, 404, 'NOT_FOUND', 'There is no such skill');
    return out.problem ? sendError(res, 400, 'BAD_REQUEST', out.problem) : res.json({ skill: out });
  });
  // A skill from somebody else, as one file or as a folder (then `names` holds the path of each file). All files together are counted while they come: nothing above the limit is kept in memory.
  const counted = (most) => ({
    _handleFile(req, file, cb) {
      const parts = []; req.arrived ??= 0; let over = false;
      file.stream.on('data', (d) => { req.arrived += d.length; if (req.arrived > most) { over = true; parts.length = 0; } else parts.push(d); });
      file.stream.on('end', () => (over ? cb(Object.assign(new Error(TOO_BIG), { code: 'LIMIT_FILE_SIZE' })) : cb(null, { buffer: Buffer.concat(parts) })));
    },
    _removeFile(req, file, cb) { delete file.buffer; cb(null); },
  });
  const skillUpload = multer({ storage: counted(LIMITS.all), limits: { files: LIMITS.files, fields: 1, fieldSize: 256 * 1024 } }).array('files');
  app.post('/api/skills', (req, res, next) => skillUpload(req, res, async (err) => {
    if (err) return String(err.code).startsWith('LIMIT_') ? sendError(res, 413, 'TOO_LARGE', TOO_BIG) : next(err);
    const sent = req.files ?? []; let names = null; try { names = JSON.parse(req.body?.names ?? 'null'); } catch { /* then it is no folder */ }
    const folder = Array.isArray(names) && names.length > 0 && names.length === sent.length && names.every((n) => typeof n === 'string');
    if (!folder && (names !== null || sent.length !== 1)) return sendError(res, 400, 'BAD_REQUEST', 'Give me a folder, a .zip or a .skill file.');
    try {
      const out = await adder.add(folder ? { files: sent.map((f, i) => ({ name: names[i], data: f.buffer })) } : { name: sent[0].originalname, data: sent[0].buffer });
      return res.json({ reply: out.reply, undo: out.undo, skill: teacher.one(out.skill), ...taughtPage() });
    } catch (error) { return error instanceof NoSkill ? sendError(res, 400, 'NO_SKILL', error.message) : next(error); }
  }));
  // What he taught, for somebody else. mine=1: his letterhead, his logo and his rules go with it, because he said Yes
  app.get('/api/skills/:name/share', (req, res) => {
    const skill = teacher.skills().find((s) => s.name === req.params.name); if (skill?.from === 'added' || (!skill && skills.names().includes(req.params.name))) return sendError(res, 400, 'BAD_REQUEST', 'I can share only what you taught me.');
    if (!skill) return sendError(res, 404, 'NOT_FOUND', 'There is no such skill'); const mine = req.query.mine === '1'; const his = profileStore.get().name;
    const out = shareSkill({ store: teachStore, skill, script: (f) => skills.script(f), rules: teacher.trial(skill).rules(skill.when[0] ?? skill.title), owner: { name: his === 'the user' ? [] : his }, mine });
    return res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${out.file}"` }).send(out.data);
  });
  // TEACH 3.3: what he taught. Every change gives an id that takes it back.
  let drill = null; // the practice at work, started on the page or in a quiet hour of the night: { name, phase, reply, undo, running, stop }
  // -> { out } (how it went), or null while another one is at work
  function startDrill(skill, signal = null) {
    if (drill?.running) return null;
    const stop = new AbortController(); const mine = { name: skill.name, phase: 'Getting ready', reply: null, undo: null, running: true, stop }; drill = mine;
    const out = learner.again(skill, { signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal, phase: (p) => { mine.phase = String(p); } }).then(
      (r) => { mine.reply = r.reply; mine.undo = r.undo ?? null; return r; },
      (err) => {
        const stopped = stop.signal.aborted || signal?.aborted; mine.reply = stopped ? 'Stopped. Nothing was changed.' : 'The practice broke off. Nothing was changed.';
        if (!stopped) console.warn(`[teach] practice: ${err.message}`);
        throw stop.signal.aborted ? Object.assign(new Error('he stopped it'), { byHim: true }) : err;
      },
    ).finally(() => { mine.running = false; });
    return { out };
  }
  app.put('/api/taught/rules/:id', (req, res) => {
    const text = String(req.body?.text ?? '').replace(/\s+/g, ' ').trim(); const bad = teacher.badRule(text); if (bad) return sendError(res, 400, 'BAD_REQUEST', bad);
    const undo = teacher.changeRule(req.params.id, text); return undo ? res.json({ undo, ...taughtPage() }) : sendError(res, 404, 'NOT_FOUND', 'There is no such rule');
  });
  app.delete('/api/taught/rules/:id', (req, res) => { const undo = teacher.dropRule(req.params.id); return undo ? res.json({ undo, ...taughtPage() }) : sendError(res, 404, 'NOT_FOUND', 'There is no such rule'); });
  app.post('/api/taught/undo', (req, res) => {
    const id = String(req.body?.undo ?? ''); const done = teacher.undo(id); // (the store looks at the id itself)
    const night = done && teacher.view().find((s) => s.night?.undo === id); if (night) teacher.note(night.name, { night: { ...night.night, undo: null, undone: true } });
    return done ? res.json(taughtPage()) : sendError(res, 404, 'NOT_FOUND', 'That one is too old to take back');
  });
  app.post('/api/taught/practice/stop', (req, res) => { drill?.stop?.abort(); res.json(taughtPage()); });
  app.param('taught', (req, res, next, name) => { req.taught = teacher.skills().find((s) => s.name === name); return req.taught ? next() : sendError(res, 404, 'NOT_FOUND', 'There is no such skill'); });
  app.put('/api/taught/:taught', (req, res) => { if (typeof req.body?.on !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'send on (true or false)'); teacher.note(req.taught.name, { off: !req.body.on }); return res.json(taughtPage()); });
  app.post('/api/taught/:taught/forget', (req, res) => { if (drill?.running && drill.name === req.taught.name) drill.stop.abort(); const out = teacher.forget(req.taught.name); return res.json({ undo: out.undo, ...taughtPage() }); });
  app.post('/api/taught/:taught/back', (req, res) => {
    const id = teacher.store.versions(req.taught.name).find((v) => v.id === req.body?.version)?.id; const undo = id && teacher.store.back(id);
    return undo ? res.json({ undo, ...taughtPage() }) : sendError(res, 404, 'NOT_FOUND', 'That version is gone');
  });
  app.post('/api/taught/:taught/practise', (req, res) => {
    if (teacher.one(req.taught.name)?.canPractise === false) return sendError(res, 400, 'BAD_REQUEST', NO_MEASURE);
    const begun = startDrill(req.taught); if (!begun) return sendError(res, 409, 'CONFLICT', 'I am practising already. One thing at a time.');
    begun.out.catch(() => {}); // the page reads how it went from `drill`
    return res.status(202).json(taughtPage());
  });
  // --- P5.5 quiet hours, presence ("at the desk") and the held-back notifications.
  app.get('/api/settings/notifications', (req, res) => res.set('Cache-Control', 'no-store').json({ quietHours: getQuiet(), held: held.count(), timezone: ownerZone() }));
  app.put('/api/settings/notifications', (req, res) => {
    const out = normalizeQuiet(req.body?.quietHours);
    if (out.error) return sendError(res, 400, 'BAD_REQUEST', out.error);
    setSetting('quietHours', out.quiet);
    return res.json({ quietHours: out.quiet, held: held.count(), timezone: ownerZone() });
  });
  // --- MASTER I 1B.7: Settings, Brain. cloud: null = not asked yet, true/false = his answer.
  // mode: what is in force (after a No only Offline is), modes: the four with their words, home: "done at home this week".
  const modeInForce = () => { const { mode, cloud } = brainSettings(); return cloud === false ? 'offline' : isBrainMode(mode) ? mode : 'smart'; };
  // 1B.8: what the laptop brain practises. The files of a recipe are not sent, only what it is about.
  const homeworkView = () => ({
    on: brainSetting('brain_homework', true) === true, atWork: homework.atWork(), examples: { good: examples.count(), enough: ENOUGH },
    recipes: recipes.list().map(({ id, wish, kind, madeBy, status, tries, note, used, createdAt, learnedAt }) => ({ id, wish: wish.slice(0, 200), kind, madeBy, status, tries, note, used, createdAt, learnedAt })),
  });
  const brainView = () => ({
    mode: modeInForce(), modes: BRAIN_MODES, cloud: brainSettings().cloud, perJob: perJob(), ready: Boolean(omniKey()), laptop: AGENT_MODEL,
    brains: brain.status().map((b) => ({ ...b, health: brainSettings().health[b.id] ?? null })), today: ledger.today(), home: homeShare(db), scores: scores.table(),
    first: brainSettings().first, layer3: services.view(), homework: homeworkView(),
  });
  // "What was sent": exactly the cleaned text, for one answer (its question's id) or one run
  app.get('/api/brain/sent/:ref', (req, res) => (isUuid(req.params.ref) ? res.set('Cache-Control', 'no-store').json({ sent: ledger.show(req.params.ref) }) : sendError(res, 404, 'NOT_FOUND', 'Nothing was sent')));
  app.get('/api/settings/brain', (req, res) => res.set('Cache-Control', 'no-store').json(brainView()));
  app.put('/api/settings/brain', (req, res) => {
    const { cloud, ask, off, mode, first, limit, rate, homework: practise } = req.body ?? {};
    if ([cloud, off, mode, first, limit, rate, practise].every((v) => v === undefined)) return sendError(res, 400, 'BAD_REQUEST', 'mode, cloud (true or false), off (a list of brains), first, limit, rate or homework (true or false) is needed');
    if (practise !== undefined && typeof practise !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'homework must be true or false');
    if (mode !== undefined && !isBrainMode(mode)) return sendError(res, 400, 'BAD_REQUEST', 'mode must be smart, offline, free or online');
    if (cloud !== undefined && typeof cloud !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'cloud must be true or false');
    if (ask !== undefined && (!isUuid(ask) || cloud === undefined)) return sendError(res, 400, 'BAD_REQUEST', 'ask is the id of the question that cloud (true or false) answers');
    // The card of one job: his answer is for that job, and no other question and no setting hears it.
    const card = ask === undefined ? null : cloudAsk.find(ask);
    if (card ? card.once || perJob() : ask !== undefined && perJob()) {
      if (!card) return sendError(res, 409, 'GONE', 'That job is not waiting for an answer any more');
      cloudAsk.answer(ask, cloud);
      return res.json(brainView());
    }
    if (off !== undefined && !(Array.isArray(off) && off.every((id) => BRAINS.some((b) => b.id === id)))) return sendError(res, 400, 'BAD_REQUEST', 'off must be a list of brain ids');
    if (first !== undefined && first !== null && ![...BRAINS, ...services.list()].some((b) => b.id === first)) return sendError(res, 400, 'BAD_REQUEST', 'first must be a brain or a service you connected');
    if (limit !== undefined && !(Number.isFinite(limit) && limit >= 0 && limit <= 100000)) return sendError(res, 400, 'BAD_REQUEST', 'The money limit is a number of rupees between 0 and 100000');
    if (rate !== undefined && !(Number.isFinite(rate) && rate >= 10 && rate <= 1000)) return sendError(res, 400, 'BAD_REQUEST', 'Rupees for a dollar: a number between 10 and 1000');
    if (cloud === true && cloudNow() === false) return sendError(res, 409, 'CONTROL_SAYS_NO', 'Big brains on the internet are switched off in Control. Only you can switch them on, there.');
    // Offline always works. Going up works only as far as he allowed big brains at all.
    if (mode !== undefined && mode !== 'offline' && (cloud ?? brainSettings().cloud) === false) return sendError(res, 409, 'CONTROL_SAYS_NO', 'Big brains on the internet are switched off in Control. Switch them on there first.');
    if (mode !== undefined) setSetting('brain_mode', mode);
    if (cloud === false && !perJob()) control.apply({ id: 'cloud', level: 0 }); // his No on the card: from now on only his click in Control opens it again
    if (cloud === true && !perJob()) setSetting('brain_cloud', true);
    if (cloud !== undefined) { cloudAsk.answerAll(cloud); bigYes = cloud && perJob() ? Date.now() + 120000 : 0; }
    if (off !== undefined) setSetting('brain_off', [...new Set(off)]);
    if (first !== undefined) setSetting('brain_first', first);
    if (limit !== undefined) money.setLimit(limit);
    if (rate !== undefined) money.setRate(rate);
    if (practise !== undefined) setSetting('brain_homework', practise);
    return res.json(brainView());
  });
  // 1B.8: "Practise now" (it stops as soon as he asks something), and forgetting one recipe
  app.post('/api/brain/homework', (req, res) => {
    if (jobs.list().some((j) => j.type === 'homework' && !j.cron && ['queued', 'running'].includes(j.status))) return sendError(res, 409, 'BUSY', 'It is practising already');
    if (!recipes.due(true).length) return sendError(res, 409, 'NOTHING', 'There is nothing to practise right now');
    jobs.enqueue('homework', { now: true }, { title: 'Homework, now', maxAttempts: 1 });
    return res.status(202).json(brainView());
  });
  app.post('/api/brain/examples', (req, res) => {
    if (examples.count() < ENOUGH) return sendError(res, 409, 'TOO_FEW', `A training pays from ${ENOUGH} good examples on`);
    const { folder } = examples.write(path.join(DATA_DIR, 'training'));
    const view = brainView();
    view.homework.examples.folder = folder;
    return res.status(201).json(view);
  });
  app.delete('/api/brain/recipes/:id', (req, res) => (recipes.remove(req.params.id) ? res.json(brainView()) : sendError(res, 404, 'NOT_FOUND', 'This one is gone already')));
  // 1B.9: a service he connected: which model, what for, its price; what it offers; one tiny call; his Yes or No to an amount
  const serviceId = (req) => (req.params.id === claudeCode.id || services.list().some((s) => s.id === req.params.id) ? req.params.id : null);
  app.patch('/api/brain/services/:id', (req, res) => {
    if (!serviceId(req)) return sendError(res, 404, 'NOT_FOUND', 'This service is not connected');
    const wrong = services.update(req.params.id, req.body ?? {});
    return wrong ? sendError(res, 400, 'BAD_REQUEST', wrong) : res.json(brainView());
  });
  const whileOpen = (res) => { const c = new AbortController(); res.on('close', () => { if (!res.writableEnded) c.abort(); }); return c.signal; };
  app.get('/api/brain/services/:id/models', asyncRoute(async (req, res) => {
    if (!serviceId(req)) return sendError(res, 404, 'NOT_FOUND', 'This service is not connected');
    try { return res.set('Cache-Control', 'no-store').json({ models: await services.models(req.params.id, { signal: whileOpen(res) }) }); } catch (err) {
      return sendError(res, 502, 'SERVICE', [401, 403].includes(err.status) ? 'The service does not accept this key.' : 'The service did not send its list of models.');
    }
  }));
  app.post('/api/brain/services/:id/test', asyncRoute(async (req, res) => {
    if (!serviceId(req)) return sendError(res, 404, 'NOT_FOUND', 'This service is not connected');
    const result = await services.test(req.params.id, { signal: whileOpen(res) });
    return res.json({ ...result, money: money.view() });
  }));
  app.post('/api/brain/question/:id', (req, res) => {
    if (typeof req.body?.yes !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'yes must be true or false');
    return questions.answer(req.params.id, req.body.yes) ? res.status(204).end() : sendError(res, 404, 'NOT_FOUND', 'This question is closed');
  });
  // --- 1B.12: Settings, Character, and what he says when the page opens.
  const characterView = () => ({ ...character.settings(), levels: LEVELS.map((id) => ({ id, name: `${id[0].toUpperCase()}${id.slice(1)}`, sample: SAMPLES[id] })) });
  app.get('/api/settings/character', (req, res) => res.set('Cache-Control', 'no-store').json(characterView()));
  app.put('/api/settings/character', (req, res) => {
    const { level, aboutMe, local } = req.body ?? {};
    if (level === undefined && aboutMe === undefined && local === undefined) return sendError(res, 400, 'BAD_REQUEST', 'level, aboutMe or local is needed');
    if (level !== undefined && !isLevel(level)) return sendError(res, 400, 'BAD_REQUEST', `level must be one of: ${LEVELS.join(', ')}`);
    if ([aboutMe, local].some((v) => v !== undefined && typeof v !== 'boolean')) return sendError(res, 400, 'BAD_REQUEST', 'aboutMe and local must be true or false');
    character.set({ level, aboutMe, local });
    return res.json(characterView());
  });
  // --- 4.9: the look of the page. A patch of checked plain data, or { reset: true }.
  app.get('/api/settings/look', (req, res) => res.set('Cache-Control', 'no-store').json(look.get()));
  app.put('/api/settings/look', (req, res) => {
    const out = req.body?.reset === true ? look.reset() : look.set(req.body); if (out.error) return sendError(res, 400, 'BAD_REQUEST', out.error);
    return res.json(out.look);
  });
  // a look from a picture ({ colours }: counted in the page, the picture stays there) or from a web page ({ url }). It sets nothing: he sees it first.
  const NO_PAGE = { BAD_ADDRESS: [400, 'BAD_REQUEST'], BLOCKED_ADDRESS: [403, 'BLOCKED'], NO_LOOK: [422, 'NO_LOOK'], NOT_REACHED: [502, 'NOT_REACHED'], TIMEOUT: [502, 'NOT_REACHED'], BAD_ANSWER: [502, 'NOT_REACHED'] };
  app.post('/api/settings/look/from', asyncRoute(async (req, res) => {
    const { colours, url } = req.body ?? {};
    if (typeof url !== 'string') { const list = countedColours(colours); return list ? res.json(lookFrom({ colours: list })) : sendError(res, 400, 'BAD_REQUEST', 'Send the counted colours of a picture, or the address of a web page'); }
    if (isOffline()) return sendError(res, 409, 'OFFLINE', 'Offline mode is on, so no web page is opened');
    if (control.level('web') < 1) return sendError(res, 409, 'SWITCHED_OFF', '“Read public web pages” is switched off in Control');
    const gone = new AbortController(); res.on('close', () => gone.abort());
    try { return res.json(await lookOfPage(url, { read: readPublic, barred: (address) => bankReason(address, blockedList), signal: gone.signal, ...deps.lookFrom })); } catch (error) {
      const [status, code] = NO_PAGE[error.code] ?? []; if (!status) throw error;
      return sendError(res, status, code, status === 502 ? 'The page did not answer. Try again, or take a picture of it' : status === 403 ? `I do not open this page: ${error.message}` : error.message);
    }
  }));
  // one line behind a sentence the page says itself ("Answer ready"); none in a serious chat
  app.get('/api/character/line', (req, res) => {
    const { event, chatId } = req.query;
    const words = isUuid(chatId) ? (chatStore.load(chatId)?.messages ?? []).filter((m) => m.role === 'user').map((m) => m.content) : [];
    res.set('Cache-Control', 'no-store').json({ line: typeof event === 'string' && !seriousChat(words) ? character.joke(event) : '' });
  });
  app.get('/api/greeting', (req, res) => {
    const { name } = profileStore.get();
    res.set('Cache-Control', 'no-store').json(character.greeting({ name: name === 'the user' ? '' : name, timeZone: ownerZone() }));
  });
  // The page says every minute that you are looking at it. A briefing is spoken only if this was true within the last 10 minutes.
  app.post('/api/presence', (req, res) => {
    if (req.body?.focused === true) focusedAt = Date.now();
    return res.status(204).end();
  });

  // --- The desktop app's screen capture (see src/screen/bridge.js). Only the main process of the desktop app may use these two routes: it sends a header
  // of its own and nothing a browser adds. A page cannot leave out Sec-Fetch-Site, so neither our own page (through either proxy) nor another
  // website that tries http://localhost:5173/api/... can hold the stream or answer a capture.
  app.use('/api/desktop', (req, res, next) => (req.headers['x-jarvis-desktop'] === '1' && !req.headers.origin && !req.headers['sec-fetch-site'] && !req.headers.referer
    ? next() : sendError(res, 403, 'FORBIDDEN', 'Only the desktop app may use this')));
  const changeCode = createChangeCode();
  const LINE_TEXTS = Object.fromEntries(Object.entries({ ...SWITCHES, ...BIG }).map(([id, l]) => [id, { group: l.group, name: l.name, note: l.note, big: id in BIG }]));
  const controlView = () => ({ ...control.view(), lines: LINE_TEXTS });
  let desktopLine = 0; // the newest stream is the desktop app that is here now; when it ends, its key door is closed too
  app.get('/api/desktop/capture/stream', (req, res) => {
    const sse = openSse(res);
    const mine = desktopLine += 1;
    const detach = captureBridge.attach(sse);
    sse.send('control', { secret: changeCode.renew() }); // I2: with it the app proves that a change of Control was a real click
    res.on('close', () => { detach(); sse.close(); if (mine === desktopLine) { services.detach(); changeCode.end(); } });
  });
  // 1B.9: which services are connected and where the key door is. Never a key: the desktop app does not send one, and one that came would be ignored.
  app.post('/api/desktop/brains', (req, res) => (services.attach(req.body ?? {}) ? res.status(204).end() : sendError(res, 400, 'BAD_REQUEST', 'port, pass and services are needed')));
  // I2: the only way to change Control: one signed change for one real click in the desktop app. In a browser the page can only be looked at.
  app.post('/api/desktop/control', (req, res) => {
    if (!changeCode.check(req.body ?? {})) return sendError(res, 403, 'NOT_A_CLICK', 'Only your own click in the Jarvis app changes this');
    const out = control.apply(req.body.change);
    if (out.ok && req.body.change.id === 'cloud' && req.body.change.level === 2 && !req.body.change.folder) setSetting('brain_cloud', true); // that click is his yes
    return out.ok ? res.json(controlView()) : sendError(res, 400, 'BAD_REQUEST', out.reason);
  });
  // MASTER I 3.5: his folders. A new one comes only from Windows' own folder window, opened by the desktop app after a real click; the page can pin, forget and pick.
  const foldersView = () => ({ folders: hisFolders.list().slice(0, 20).map((f) => ({ ...f, name: path.win32.basename(f.path) || f.path, there: fs.existsSync(f.path) })) });
  app.post('/api/desktop/folder', (req, res) => {
    if (!changeCode.check(req.body ?? {})) return sendError(res, 403, 'NOT_A_CLICK', 'Only your own click in the Jarvis app adds a folder');
    const { folder, may } = req.body.change;
    if (!['read', 'edit'].includes(may)) return sendError(res, 400, 'BAD_REQUEST', 'may must be read or edit');
    let at; try { at = realPlace(folder, { lock: lockPath }); } catch (err) { return sendError(res, 400, 'BAD_FOLDER', err.message); }
    if (!at.isFolder) return sendError(res, 400, 'BAD_FOLDER', 'That is a file, not a folder');
    // "Only read" is a setting of Control for this folder, so the gate holds it for every tool
    for (const id of ['edit', 'any']) { const out = control.apply({ folder: at.path, id, level: may === 'read' ? 0 : null }); if (!out.ok) return sendError(res, 400, 'BAD_REQUEST', out.reason); }
    hisFolders.choose(at.path, may);
    return res.json({ ...foldersView(), chosen: at.path });
  });
  app.get('/api/folders', (req, res) => res.set('Cache-Control', 'no-store').json(foldersView()));
  app.post('/api/folders', (req, res) => {
    const { path: p, pinned, forget } = req.body ?? {};
    if (typeof p !== 'string' || !hisFolders.has(p)) return sendError(res, 404, 'NOT_FOUND', 'This folder is not on the list');
    if (forget === true) hisFolders.forget(p); else hisFolders.pin(p, pinned === true);
    return res.json(foldersView());
  });
  // 4.10 Library: everything Jarvis made or changed for him, newest first. Opening takes only a file of this list, never a program.
  app.get('/api/library', (req, res) => res.set('Cache-Control', 'no-store').json({ made: undo.library().slice(0, 200) }));
  const inLibrary = (p) => typeof p === 'string' && undo.library().some((l) => l.files.some((f) => f.path === p));
  // 4.7: the panel beside the chat. Same checks as opening; the file is only read, and the page shows it in a locked frame.
  app.post('/api/library/show', asyncRoute(async (req, res) => {
    const p = req.body?.path; if (!inLibrary(p)) return sendError(res, 404, 'NOT_FOUND', 'This file is not in the Library');
    const barred = lockPath(p); if (barred) return sendError(res, 403, 'LOCKED', barred.reason);
    try { return res.set('Cache-Control', 'no-store').json(await showFile(p, { readPdf })); } catch (err) { if (err.code !== 'ENOENT') throw err; return sendError(res, 404, 'NOT_FOUND', 'The file is not there any more'); }
  }));
  app.post('/api/library/open', asyncRoute(async (req, res) => {
    const { path: p, folder } = req.body ?? {};
    if (!inLibrary(p)) return sendError(res, 404, 'NOT_FOUND', 'This file is not in the Library');
    if (!host) return sendError(res, 409, 'OFF', 'Opening things on this PC is switched off (HOST_ACTIONS=false)');
    const barred = lockPath(p); if (barred) return sendError(res, 403, 'LOCKED', barred.reason);
    try { await host.openPath({ target: folder === true ? path.dirname(p) : p, mine: true }); } catch (err) { return sendError(res, err.code === 'NOT_FOUND' ? 404 : 400, err.code ?? 'BAD_TARGET', err.code === 'NOT_FOUND' ? 'The file is not there any more' : err.message); }
    return res.status(204).end();
  }));
  app.post('/api/runs/:id/undo', asyncRoute(async (req, res) => {
    const info = isUuid(req.params.id) ? undo.info(req.params.id) : null;
    if (!info) return sendError(res, 404, 'NOT_FOUND', 'There is nothing to undo for this job');
    if (info.state !== 'done') return sendError(res, 409, 'ALREADY', 'This is undone already');
    const result = await undoJob(info.id);
    return res.json({ reply: undoReply(result), state: undo.info(info.id).state });
  }));
  app.get('/api/control', (req, res) => res.set('Cache-Control', 'no-store').json(controlView()));
  // Stopping needs no proof: it only ever makes things stricter.
  // self: the answer that says so stays
  const stopEverything = (self = null) => {
    const others = [...openAnswers].filter((c) => c !== self);
    for (const c of others) c.abort();
    const jobs = runs.stopAll();
    liveJobs.stopAll(); // also a job that is only being prepared: it must not begin now
    control.stop();
    return { answers: others.length, jobs };
  };
  app.post('/api/stop-everything', (req, res) => {
    res.json({ stopped: stopEverything(), control: controlView() });
  });
  app.post('/api/desktop/capture/:id', express.json({ limit: `${Math.ceil(MAX_PICTURE_BYTES * 1.4)}b` }), (req, res) => {
    const known = captureBridge.answer(String(req.params.id), req.body);
    return known ? res.status(204).end() : sendError(res, 404, 'NOT_FOUND', 'Nobody waits for this capture');
  });

  // --- Settings > Blocked sites: the banks and payment sites you add (one domain per line). The built-in list and BLOCKED_DOMAINS from .env are shown, not editable here.
  app.get('/api/settings/blocked-sites', (req, res) => res.set('Cache-Control', 'no-store').json({ builtIn: BUILT_IN_BLOCKED, fromEnv: config.blockedDomains, own: ownBlocked() }));
  app.put('/api/settings/blocked-sites', (req, res) => {
    const list = req.body?.domains;
    if (!Array.isArray(list) || list.length > 200 || list.some((d) => typeof d !== 'string' || d.length > 100)) return sendError(res, 400, 'BAD_REQUEST', 'domains must be a list of at most 200 domain names');
    let own;
    try { own = [...new Set(parseBlockedDomains(list.join(';')))]; } catch (err) { return sendError(res, 400, 'BAD_REQUEST', err.message); }
    db.run("INSERT INTO app_settings (key, value) VALUES ('blocked_domains', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(own));
    applyBlocked();
    return res.json({ builtIn: BUILT_IN_BLOCKED, fromEnv: config.blockedDomains, own });
  });

  // --- P5.1 speech to text: one WAV (16 kHz, 16-bit, mono, up to 60 s, 5 MB) in field "audio" -> { text, ms, audioMs }.
  // The audio is only held in memory while it is transcribed; nothing is stored.
  // I6: his own words for the speech model, and his apps to match by sound. A list that is not there yet never holds up what he says.
  let spoken = { apps: [] }; let asking = null;
  const lookSteps = []; // what he changed about the look by words, newest last: { at, chatId, was, back }
  const hisSpokenWords = async () => {
    if (host?.spokenNames) {
      asking ??= host.spokenNames().then((apps) => { spoken = { apps }; }, () => {}).finally(() => { asking = null; });
      let t; await Promise.race([asking, new Promise((r) => { t = setTimeout(r, spoken.apps.length ? 30 : 400); })]); clearTimeout(t);
    }
    const names = [...new Set(['Jarvis', look.get().ai])];
    return { names, apps: spoken.apps, prompt: hisWords({ names, folders: hisFolders.list().slice(0, 10).map((f) => path.win32.basename(f.path)), apps: spoken.apps.map((a) => a.name) }) };
  };
  const sttUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_AUDIO_BYTES, files: 1, fields: 4 } }).single('audio');
  const oneWav = (req, res, next) => sttUpload(req, res, (err) => {
    if (err) return sendError(res, err.code === 'LIMIT_FILE_SIZE' ? 413 : 400, err.code === 'LIMIT_FILE_SIZE' ? 'TOO_LARGE' : 'BAD_REQUEST', err.code === 'LIMIT_FILE_SIZE' ? 'Audio is larger than 5 MB' : 'Send one WAV file in the field "audio"');
    return next();
  });
  app.post('/api/stt', oneWav, asyncRoute(async (req, res) => {
    if (!req.file) return sendError(res, 400, 'BAD_REQUEST', 'Send one WAV file in the field "audio"');
    const wav = parseWav(req.file.buffer);
    if (!wav.ok) return sendError(res, 400, 'BAD_REQUEST', wav.error);
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      const his = await hisSpokenWords();
      const out = await stt.transcribe(req.file.buffer, { signal: controller.signal, prompt: his.prompt });
      const call = req.query.name === '1' ? callOf(out.text, his.names, { learnt: hisVoice.learned().spellings }) : null; // the sentence that woke him: is his name really in it?
      const said = appSaid(call ? call.text : out.text, his.apps);
      return res.json({ text: said.text, ms: out.ms, audioMs: wav.durationMs, confidence: out.confidence ?? null, noSpeechProb: out.noSpeechProb ?? null, ...(call ? { named: call.named } : {}), ...(said.maybe ? { maybe: said.maybe } : {}) });
    } catch (err) {
      if (err instanceof SttError) return sendError(res, err.code === 'STT_DOWN' ? 503 : 502, err.code, err.message);
      if (controller.signal.aborted) return undefined;
      throw err;
    }
  }));

  // Part 7: "Teach Jarvis my voice". The recordings stay in <data>/voice-profile; the page gets the steps and the result, never a sound.
  const hisVoice = createVoiceProfile({ dir: config.dataDir, transcribe: (wav, more) => stt.transcribe(wav, more), prompt: async () => (await hisSpokenWords()).prompt, listen: deps.earCount !== undefined ? deps.earCount : createEarCount({ dir: config.earDir }) });
  app.get('/api/voice/profile', (req, res) => res.json(hisVoice.status()));
  app.post('/api/voice/profile/finish', asyncRoute(async (req, res) => { const out = await hisVoice.finish(); return out.ok ? res.json(hisVoice.status()) : sendError(res, 409, 'NOT_YET', out.error); }));
  app.post('/api/voice/profile/:step', oneWav, asyncRoute(async (req, res) => {
    if (!req.file) return sendError(res, 400, 'BAD_REQUEST', 'Send one WAV file in the field "audio"');
    try { const out = await hisVoice.save(req.params.step, req.file.buffer); return out.unknown ? sendError(res, 404, 'NOT_FOUND', out.again) : res.json({ ...out, done: hisVoice.status().done }); }
    catch (err) { if (err instanceof SttError) return sendError(res, err.code === 'STT_DOWN' ? 503 : 502, err.code, err.message); throw err; }
  }));
  app.delete('/api/voice/profile', (req, res) => res.json(hisVoice.forget()));

  // Part 7: lecture notes. For a lecture the better hearing (small.en, three times slower) is worth its time; it has its own whisper, which ends two minutes after the last piece.
  const betterEar = path.join(path.dirname(config.sttModel), 'ggml-small.en.bin'); // (always our own one, also when he set STT_URL)
  const lectureStt = deps.stt || !fs.existsSync(betterEar) ? null : createStt({ fullSpeed, bin: config.sttBin, model: betterEar, threads: config.sttThreads, idleMs: 120_000, autostart: config.sttAutostart });
  const lectures = createLectures({
    dir: config.dataDir, log: (m) => console.warn(m), think: deps.lectureThink ?? first('lecture notes'),
    async transcribe(wav, more) { if (lectureStt && os.freemem() > 1.5e9) { try { return await lectureStt.transcribe(wav, more); } catch (err) { if (more.signal?.aborted) throw err; console.warn(`[lecture] the better hearing: ${err.message}`); } } return stt.transcribe(wav, more); },
  });
  app.locals.lectures = lectures;
  const ofLecture = (f) => asyncRoute(async (req, res) => { try { const out = await f(req, res); return out === undefined ? undefined : res.json(out); } catch (err) { if (!err.status) throw err; return sendError(res, err.status, err.status === 404 ? 'NOT_FOUND' : err.status === 409 ? 'OVER' : 'BAD_REQUEST', err.message); } });
  app.get('/api/lectures', ofLecture(() => ({ lectures: lectures.list() })));
  app.post('/api/lectures', ofLecture(() => lectures.start()));
  app.post('/api/lectures/undo', ofLecture((req) => lectures.undo(req.body?.undo) ?? Promise.reject(Object.assign(new Error('That lecture is really gone.'), { status: 404 }))));
  app.get('/api/lectures/:id', ofLecture((req) => lectures.get(req.params.id)));
  app.patch('/api/lectures/:id', ofLecture((req) => lectures.name(req.params.id, req.body?.title)));
  app.delete('/api/lectures/:id', ofLecture((req) => ({ undo: lectures.remove(req.params.id) })));
  app.post('/api/lectures/:id/piece', oneWav, ofLecture((req) => lectures.piece(req.params.id, Number(req.query.n), Number(req.query.at), req.file?.buffer ?? Buffer.alloc(0))));
  app.post('/api/lectures/:id/end', ofLecture((req) => lectures.end(req.params.id, { keep: req.body?.keep === true })));
  app.post('/api/lectures/:id/again', ofLecture((req) => lectures.again(req.params.id)));
  app.get('/api/lectures/:id/sound', ofLecture((req, res) => { const s = lectures.sound(req.params.id); if (!s) throw Object.assign(new Error('The recording was not kept.'), { status: 404 }); res.set('Cache-Control', 'no-store'); res.sendFile(s.path, { headers: { 'Content-Type': 'audio/wav' }, dotfiles: 'allow' }); return undefined; }));

  // Part 7: help with selected text { what, text, to? } -> { text, note }. Only the brain on this laptop; nothing of it is kept.
  app.get('/api/help', (req, res) => res.json({ languages: LANGUAGES }));
  app.post('/api/help', asyncRoute(async (req, res) => {
    const controller = new AbortController(); res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try { const out = await helpWith(req.body ?? {}, { think: deps.helpThink ?? laptopSays, signal: controller.signal }); return out.text ? res.json(out) : sendError(res, 502, 'NO_ANSWER', 'I found no good answer. Please try again.'); }
    catch (err) { if (controller.signal.aborted) return undefined; if (err.status) return sendError(res, err.status, 'BAD_REQUEST', err.message); console.warn(`[help] ${err.message}`); return sendError(res, 503, 'BRAIN_DOWN', 'My brain on this laptop does not answer. Is Docker running?'); }
  }));

  // --- P5.2 text to speech. POST /api/tts { text, voice?, speed? } -> audio/wav (24 kHz, 16-bit, mono); for tests and for notifications.
  app.get('/api/tts/voices', (req, res) => res.json({ voices: listTtsVoices(), current: config.ttsVoice, tts: tts.status() }));
  app.post('/api/tts', asyncRoute(async (req, res) => {
    const { text, voice, speed } = req.body ?? {};
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) return sendError(res, 400, 'BAD_REQUEST', 'text must be 1 to 2000 characters');
    if (voice !== undefined && !isTtsVoice(voice)) return sendError(res, 400, 'BAD_REQUEST', 'voice must be one of the ids from GET /api/tts/voices');
    if (speed !== undefined && !(Number.isFinite(speed) && speed >= 0.5 && speed <= 2)) return sendError(res, 400, 'BAD_REQUEST', 'speed must be a number from 0.5 to 2');
    const spoken = cleanForSpeech(text);
    if (!spoken) return sendError(res, 400, 'BAD_REQUEST', 'There is nothing to say in that text');
    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      const out = await tts.synthesize(spoken, { voice: voice ?? config.ttsVoice, speed: speed ?? config.ttsSpeed, signal: controller.signal });
      res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store', 'X-Tts-Ms': String(out.ms), 'X-Audio-Ms': String(out.audioMs) });
      return res.send(out.wav);
    } catch (err) {
      if (err instanceof TtsError) return sendError(res, err.status, err.code, err.message);
      if (controller.signal.aborted) return undefined;
      throw err;
    }
  }));

  app.get('/api/profile', (req, res) => {
    res.json(profileStore.get());
  });

  app.patch('/api/profile', (req, res) => {
    const { patch, error } = checkProfilePatch(req.body);
    if (error) return sendError(res, 400, 'BAD_REQUEST', error);
    return res.json(profileStore.update(patch));
  });

  // --- P4.2 memory API (card P4.2 item 8) -------------------------------------------------------------------
  const FACT_STATUSES = ['pending', 'confirmed', 'rejected', 'all'];
  app.get('/api/memory/facts', (req, res) => {
    const status = req.query?.status ?? 'confirmed';
    const chatId = req.query?.chatId;
    if (!FACT_STATUSES.includes(status)) return sendError(res, 400, 'BAD_REQUEST', `status must be one of ${FACT_STATUSES.join(', ')}`);
    if (chatId !== undefined && !isUuid(chatId)) return sendError(res, 400, 'BAD_REQUEST', 'chatId must be a chat id');
    if (req.query?.kind !== undefined && !FACT_KINDS.includes(req.query.kind)) return sendError(res, 400, 'BAD_REQUEST', `kind must be one of ${FACT_KINDS.join(', ')}`);
    return res.json({ facts: memory.listFacts({ status, chatId, kind: req.query?.kind }) });
  });

  app.get('/api/memory/facts/:id', (req, res) => {
    const fact = isUuid(req.params.id) ? memory.getFact(req.params.id) : null;
    if (!fact) return sendError(res, 404, 'NOT_FOUND', 'No such fact');
    return res.json({ fact, log: memory.logFor(fact.id) });
  });

  // { action: 'confirm' | 'reject' | 'edit' | 'forget', object?, predicate? }
  app.patch('/api/memory/facts/:id', asyncRoute(async (req, res) => {
    const fact = isUuid(req.params.id) ? memory.getFact(req.params.id) : null;
    if (!fact) return sendError(res, 404, 'NOT_FOUND', 'No such fact');
    const { action, object, predicate } = req.body ?? {};
    const text = (v, max) => v === undefined || (typeof v === 'string' && v.trim().length > 0 && v.length <= max);
    if (!['confirm', 'reject', 'edit', 'forget'].includes(action)) return sendError(res, 400, 'BAD_REQUEST', 'action must be confirm, reject, edit or forget');
    if (!text(object, 300) || !text(predicate, 60)) return sendError(res, 400, 'BAD_REQUEST', 'object (1-300 characters) and predicate (1-60) must be text');
    if (action === 'edit' && object === undefined && predicate === undefined) return sendError(res, 400, 'BAD_REQUEST', 'edit needs object or predicate');
    if (fact.supersededBy || (fact.status === 'rejected' && action !== 'edit')) return sendError(res, 409, 'NOT_LIVE', 'This fact was replaced or rejected already');
    let result;
    if (action === 'confirm') result = memory.confirm(fact.id, 'user');
    else if (action === 'reject') result = memory.reject(fact.id, 'user');
    else if (action === 'forget') result = memory.forget(fact.id, 'user');
    else result = memory.edit(fact.id, { object, predicate }, 'user');
    if (!result || result.skipped) return sendError(res, 409, 'NOT_CHANGED', result?.skipped ? `Not changed: ${result.skipped}` : 'Not changed');
    if (result.id && result.status !== 'rejected') await memoryService.embedItems([{ item: `fact:${result.id}`, text: `${result.subject} ${result.predicate.replace(/_/g, ' ')}: ${result.object}` }]);
    return res.json({ fact: result });
  }));

  app.post('/api/memory/search', asyncRoute(async (req, res) => {
    const query = req.body?.query;
    if (typeof query !== 'string' || !query.trim() || query.length > 500) return sendError(res, 400, 'BAD_REQUEST', 'query must be text of 1 to 500 characters');
    return res.json({ results: await memoryService.search(query.trim(), { limit: 20 }) });
  }));

  // Runs the extraction job for one chat now, without waiting for it to be quiet (card P4.2 verify step).
  app.post('/api/memory/extract', asyncRoute(async (req, res) => {
    const chatId = req.body?.chatId;
    if (!isUuid(chatId)) return sendError(res, 400, 'BAD_REQUEST', 'chatId must be a chat id');
    const done = await memoryService.extractChat(chatId, { force: true });
    return res.json(done);
  }));

  app.get('/api/memory/episodes', (req, res) => {
    const limit = Math.min(200, Math.max(1, Number.parseInt(req.query?.limit ?? '50', 10) || 50));
    return res.json({ episodes: memory.listEpisodes({ limit }) });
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

    return res.json({ ...chat, jobs: liveJobs.view(id) });
  });

  app.post('/api/chats', (req, res) => {
    res.status(201).json(chatStore.create());
  });

  // P5.3: you talked over a reply that was already finished (or being spoken): the stored answer gets interrupted: true. The text is kept.
  app.post('/api/chats/:id/messages/:messageId/interrupted', (req, res) => {
    const { id, messageId } = req.params;
    if (!isUuid(id) || !isUuid(messageId)) return sendError(res, 400, 'BAD_REQUEST', 'Invalid id');
    const msg = chatStore.load(id)?.messages?.find((m) => m.id === messageId);
    if (!msg || msg.role !== 'assistant') return sendError(res, 404, 'NOT_FOUND', 'No such answer');
    chatStore.mergeMeta(id, messageId, { flags: { ...(msg.meta?.flags ?? {}), interrupted: true } });
    return res.json({ messageId, interrupted: true });
  });

  app.patch('/api/chats/:id', (req, res) => {
    const { id } = req.params;
    if (!isUuid(id)) {
      return sendError(res, 400, 'BAD_REQUEST', 'Invalid chat id');
    }

    if (typeof req.body?.pinned === 'boolean') {
      const chat = chatStore.pin(id, req.body.pinned);
      return chat ? res.json({ id, title: chat.title, pinned: chat.pinned === true }) : sendError(res, 404, 'NOT_FOUND', 'Chat not found');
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

    liveJobs.stop(id);
    chatStore.remove(id);
    resetRag(id);
    memory.detachChat(id); // P4.2: its facts and episodes stay, shown as "source deleted"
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

  // P2.10: an upload declared bigger than the total limit is refused before multer reads a byte of it.
  const uploadTotalGuard = (req, res, next) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > MAX_UPLOAD_TOTAL_BYTES + 64 * 1024) {
      return sendError(res, 413, 'PAYLOAD_TOO_LARGE', `All files together may be at most ${MAX_UPLOAD_TOTAL_MB} MB`);
    }
    return next();
  };

  app.post('/api/upload', uploadTotalGuard, upload.array('files'), asyncRoute(async (req, res) => {
    const chatId = req.body?.chatId;
    if (!isUuid(chatId)) {
      return sendError(res, 400, 'BAD_REQUEST', 'Upload needs a valid chatId form field');
    }
    const files = Array.isArray(req.files) ? req.files : [];
    const order = req.uploadOrder ?? files.map((f) => ({ name: f.originalname, warning: null }));

    if (!order.length) {
      return sendError(res, 400, 'BAD_REQUEST', 'No files uploaded');
    }
    // Without a Content-Length header the guard above cannot know the size, so the total is checked again here.
    if (files.reduce((sum, f) => sum + (f.size ?? f.buffer?.length ?? 0), 0) > MAX_UPLOAD_TOTAL_BYTES) {
      return sendError(res, 413, 'PAYLOAD_TOO_LARGE', `All files together may be at most ${MAX_UPLOAD_TOTAL_MB} MB`);
    }
    if (!chatStore.load(chatId)) {
      return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
    }

    const indexed = await oneAtATime(() => indexFilesForSession(chatId, files));
    if (chatStore.isDeleted(chatId)) {
      resetRag(chatId);
      return sendError(res, 404, 'NOT_FOUND', 'This chat was deleted');
    }
    // One report per file, in the order the files were sent (the UI matches them by position).
    let next = 0;
    const reports = order.map(({ name, warning }) => (warning === null
      ? indexed[next++]
      : { name, fileId: null, status: 'unsupported', chunks: 0, chars: 0, warnings: [warning] }));
    return res.json({ files: reports });
  }));

  // P2.7: the files indexed in one chat.
  app.get('/api/documents', (req, res) => {
    const chatId = req.query?.chatId;
    if (!isUuid(chatId)) return sendError(res, 400, 'BAD_REQUEST', 'Needs ?chatId=<chat id>');
    if (!chatStore.load(chatId)) return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
    return res.json({ files: chatFiles(chatId) });
  });

  // P2.7: forget one file of a chat (its chunks go with it).
  app.delete('/api/documents/:fileId', (req, res) => {
    const { fileId } = req.params;
    const chatId = req.query?.chatId;
    if (!isFileId(fileId) || !isUuid(chatId)) {
      return sendError(res, 400, 'BAD_REQUEST', 'Needs a file id and ?chatId=<chat id>');
    }
    const kept = given.get(chatId, fileId);
    given.remove(chatId, fileId);
    if (!indexStore.removeFile(chatId, fileId) && !kept) return sendError(res, 404, 'NOT_FOUND', 'File not found in this chat');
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
    // Held until the response is closed (answer done, stopped, failed or rejected): memory jobs wait meanwhile.
    let letGo = foreground.enter();
    res.on('close', () => letGo());
    const parked = (yes) => { if (yes) letGo(); else if (!res.closed) letGo = foreground.enter(); }; // a job that waits for his answer keeps nobody else waiting
    const { message, ragDebug, chatId: rawChatId, attachments: rawAttachments, askFiles, workspace: rawWorkspace, voice: rawVoice, speak, voiceMode, ttsVoice: rawTtsVoice, instead } = req.body ?? {};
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
    // P2.7: files attached in this turn travel as data (fileIds), never pasted into the message text.
    if (rawAttachments !== undefined && (!Array.isArray(rawAttachments) || rawAttachments.length > 10 || !rawAttachments.every(isFileId))) {
      return sendError(res, 400, 'BAD_REQUEST', 'attachments must be a list of up to 10 file ids');
    }
    if (askFiles !== undefined && typeof askFiles !== 'boolean') {
      return sendError(res, 400, 'BAD_REQUEST', 'askFiles must be true or false');
    }
    // MASTER I 4.8: he changed his last message or asks for another answer; this one takes its place
    if (instead !== undefined && instead !== 'last') return sendError(res, 400, 'BAD_REQUEST', 'instead can only be "last"');

    // P5.1: what the microphone path measured for this message (stored in the message meta for the latency evaluation).
    let voiceMeta = null;
    if (rawVoice !== undefined && rawVoice !== null) {
      const ok = (v) => Number.isFinite(v) && v >= 0 && v <= 600000;
      if (typeof rawVoice !== 'object' || !ok(rawVoice.audioMs) || !ok(rawVoice.sttMs)) return sendError(res, 400, 'BAD_REQUEST', 'voice must be { audioMs, sttMs } in milliseconds');
      voiceMeta = { audioMs: Math.round(rawVoice.audioMs), sttMs: Math.round(rawVoice.sttMs) };
    }

    // P5.2: speak the reply (audio events next to the tokens). `speak` is not `voice`: voice describes what was heard, speak asks for sound back.
    if (speak !== undefined && typeof speak !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'speak must be true or false');
    if (rawTtsVoice !== undefined && !isTtsVoice(rawTtsVoice)) return sendError(res, 400, 'BAD_REQUEST', 'ttsVoice must be one of the ids from GET /api/tts/voices');
    // P5.3: a voice conversation. The model gets the voice-mode rules (short sentences, no Markdown, code after CODE:, ask before acting).
    if (voiceMode !== undefined && typeof voiceMode !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'voiceMode must be true or false');
    const voiceReply = voiceMode === true || speak === true; // a reply that will be spoken gets the voice-mode prompt

    // P4.4: a workspace chosen in the composer is searched in addition to the chat's own files.
    let chatWorkspace = null;
    // MASTER I 3.5: the folder he picked for this message, one of the list (a path that is not on it is refused)
    const chosenFolder = typeof req.body.folder === 'string' && req.body.folder ? req.body.folder : null;
    if (chosenFolder && !hisFolders.has(chosenFolder)) return sendError(res, 400, 'BAD_REQUEST', 'folder must be one you have chosen before');
    if (rawWorkspace !== undefined && rawWorkspace !== null && rawWorkspace !== '') {
      const ws = resolveWorkspace(rawWorkspace);
      if (ws.error) return sendError(res, 400, 'BAD_REQUEST', ws.error);
      if (!wsIndexer.summary(ws.workspace).indexed) return sendError(res, 409, 'NOT_INDEXED', 'This workspace is not indexed yet. Index it in the Jobs tab first.');
      chatWorkspace = ws.workspace;
    }

    if (req.body?.reset === true && chatId) {
      resetRag(chatId);
    }

    const indexedFiles = chatId ? indexStore.listFiles(chatId) : [];
    const attached = (rawAttachments ?? [])
      .map((fileId) => indexedFiles.find((f) => f.fileId === fileId) ?? given.get(chatId, fileId))
      .filter(Boolean)
      .map(({ fileId, name }) => ({ fileId, name }));

    // The user's message is on disk before the model is called (audit H5). A deleted or unknown
    // chat is never recreated (audit M16).
    let turn = null;
    if (chatId) {
      const userMeta = { ...(attached.length ? { attachments: attached } : {}), ...(voiceMeta ? { voice: voiceMeta } : {}) };
      turn = chatStore.addUserMessage(chatId, message, Object.keys(userMeta).length ? userMeta : undefined, { insteadOfLast: instead === 'last' && !liveJobs.of(chatId).length });
      if (!turn) {
        return sendError(res, 404, 'NOT_FOUND', 'Chat not found');
      }
    }

    // 1B.2: "no, I meant ..." counts against whoever gave the answer before (an answer written by code alone is nobody's fault).
    // While a job of this chat runs he means that one: it hears his words further down.
    if (turn && takesItBack(message) && !liveJobs.of(chatId).length) {
      const before = chatStore.load(chatId)?.messages ?? [];
      const at = before.findLastIndex((m) => m.role === 'assistant');
      const was = at > 0 ? before[at].meta ?? {} : null;
      if (was?.job) recipes.forgetRun(was.job.runId);
      if (was?.brain?.id) scores.against({ ref: was.job?.runId ?? before[at].id, kind: jobKind(before[at - 1].content), brain: was.brain.id, source: 'meant' });
    }

    // FINISH 2b: the same "no, I meant ..." after two different wishes is a rule from now on. It is kept first, so this answer follows it already;
    // the line about it comes behind the answer, with Undo.
    let newRule = null; let wishBefore = null;
    if (turn && chatWorkspace === null && !liveJobs.of(chatId).length && meant(message)) {
      const wish = (chatStore.load(chatId)?.messages ?? []).findLast((m) => m.role === 'user' && m.id !== turn.messageId && !meant(m.content) && !takesItBack(m.content)); wishBefore = wish?.content ?? null;
      const got = wish && twice.heard(message, { wish: wish.content, id: wish.id });
      const out = got && !teacher.badRule(got.text) ? teacher.keepRule(got.text, { from: 'twice', scope: got.scope }) : null;
      if (out?.undo) newRule = { undo: out.undo, line: `You said that twice, so I keep it: “${got.text}” Say “undo” to take it back.` };
    }

    // Stop button or closed tab: stop the model. This listens on res, not req: req 'close' fires as soon as
    // the request body has been read, which says nothing about the client.
    const stopped = new AbortController();
    openAnswers.add(stopped);
    res.on('close', () => openAnswers.delete(stopped));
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

    // Stop (or a closed page) before anything was begun: nothing is started any more, the message says so, and a connection that is still open gets its end.
    const stoppedNow = () => {
      if (!stopped.signal.aborted) return false;
      markFailed('STOPPED');
      if (!res.headersSent && !res.closed) sendError(res, 409, 'STOPPED', 'Stopped before an answer');
      return true;
    };

    // ---- 1B.12: in a serious moment nothing funny is said, by code or by a brain.
    const hisWords = [...(turn?.history ?? []).filter((m) => m.role === 'user').map((m) => m.content), message];
    const serious = seriousChat(hisWords);

    const say = async (sse, saved, text, joke = '') => { // the text is final; it is spoken after it
      const speaker = createSpeaker({ tts, voice: rawTtsVoice ?? config.ttsVoice, speed: config.ttsSpeed, signal: stopped.signal, send: (a) => sse.send('audio', a), onError: (err) => sse.send('speech_error', { code: err.code ?? 'TTS_FAILED', message: err.message }) });
      speaker.push(text);
      if (joke) speaker.punch(joke);
      const speech = await speaker.finish();
      chatStore.mergeMeta(chatId, saved.replyId, { speech });
      sse.send('speech_done', speech);
    };

    // What a job says while it works, for the page
    const passOn = (sse) => (event, data) => {
      if (event === 'job') sse.send('job', data);
      else if (event === 'parked') parked(data.parked);
      else if (event === 'phase') sse.send('phase', { text: data.text, since: data.since, runId: data.runId });
      else if (event === 'approval_request') sse.send('approval', { runId: data.runId, approvalId: data.approvalId, toolCallId: data.toolCallId, once: data.once === true, tool: data.tool, question: data.question, ...(data.yesNo ? { yesNo: true } : {}), ...(data.card ? { card: data.card } : {}), preview: data.preview, expiresAt: data.expiresAt });
      else if (event === 'approval_resolved') sse.send('approval_done', { runId: data.runId, approvalId: data.approvalId, decision: data.decision });
      else if (event === 'ask_brain') sse.send('ask_brain', { runId: data.runId, id: data.id });
      else if (event === 'ask_brain_done') sse.send('ask_brain_done', { id: data.id });
      else if (event === 'ask_money') sse.send('ask_money', { id: data.id, text: data.text, ...(data.picture ? { picture: data.picture } : {}) });
      else if (event === 'ask_money_done') sse.send('ask_money_done', { id: data.id, yes: data.yes });
      else if (event === 'brain') sse.send('brain', { id: data.id, name: data.name, layer: data.layer });
    };
    // The answer written from what really happened, saved in the chat. -> { text, joke, saved, done: the done event }
    const writeDown = (out) => {
      const { text: told, joke } = out.event ? character.say(out.event, out.reply, { serious, spoken: voiceReply }) : { text: out.reply, joke: '' };
      const text = [told, out.after, newRule?.line].filter(Boolean).join('\n\n');
      const saved = chatStore.addReply(chatId, turn.messageId, text, { prompt_version: PROMPT_VERSION, ...(out.meta ?? {}), ...(newRule ? { taught: { undo: newRule.undo } } : {}), ...(joke ? { joke } : {}) });
      return { text, plain: out.reply, joke, saved, done: { messageId: saved?.replyId ?? null, usage: null, flags: {}, ...(joke ? { joke } : {}), ...(out.runId ? { runId: out.runId } : {}), ...(out.meta?.job?.undo ? { undo: true } : {}), ...(out.meta?.brain ? { brain: out.meta.brain } : {}), ...(out.meta?.sentRef ? { sentRef: out.meta.sentRef } : {}), ...(out.done ?? {}) } };
    };
    // FINISH 2c: the second finished paper of a kind he taught nothing about: one question behind the answer, once. The answer to it is his next message.
    const keepAsk = async (wish, out) => {
      const paper = out.event === 'job_done' && !newRule && !teacher.best(wish) ? out.meta.job.saved.find((f) => /\.(?:docx|pptx|xlsx|pdf)$/i.test(f.name)) : null; if (!paper) return out;
      const thing = await kinds.again(wish, turn.messageId); if (!thing || teacher.best(thing)) return out;
      return { ...out, after: `Keep “${thing}” as a skill? Then I make the next ones the same way. Say “yes” or “no”.`, meta: { ...out.meta, keep: { thing, runId: out.runId } } };
    };
    const failedText = (err) => `That did not work: ${String(err?.message ?? err).slice(0, 160)}`;

    // A job: this answer only listens to it. Closing the window does not stop it (his Stop, "stop" and "Stop everything" do) once it has begun. Before that, while his
    // files are being looked for, the page has no job yet that it could stop: the end of the connection is the Stop.
    const answerByJob = async (text) => {
      const sse = openSse(res);
      sse.send('meta', { chatId, userMessageId: turn.messageId, replaced: turn.replaced, model: AGENT_MODEL, sources: [], chat: turn.chat });
      const job = liveJobs.start({
        chatId, messageId: turn.messageId, text,
        run: async ({ onEvent, started, signal }) => {
          const out = await jobWish(text, { chatId, marks, signal, onEvent, onStart: started, chosen: chosenFolder, files: attached.map((f) => given.get(chatId, f.fileId)).filter(Boolean) }).catch((err) => { logFailure(err); return { reply: failedText(err) }; });
          if (out.unbegun && res.closed) { markFailed('STOPPED'); return null; } // the page shows it the same way
          return writeDown(await keepAsk(text, out));
        },
      });
      const tell = passOn(sse);
      const deaf = liveJobs.listen(job, (name, data) => tell(name, data));
      const gone = new Promise((resolve) => { const left = () => { deaf(); if (!job.runId) job.halt(); resolve(null); }; if (res.closed) left(); else res.on('close', left); });
      const out = await Promise.race([job.done, gone]);
      if (!out) { sse.close(); return; }
      sse.send('token', { t: out.text });
      sse.send('done', out.done);
      if (speak && out.saved?.replyId) await say(sse, out.saved, out.plain, out.joke);
      sse.close();
    };

    // MASTER I 3.1 (I1): clear wishes are done by code, not talked about. Each answer is written from what really happened.
    // work({ phase, onEvent }) -> { reply, event: a line of his character may follow (character/lines.js), runId, meta, done: more for the done event }
    const answerByCode = async (model, work) => {
      const sse = openSse(res);
      sse.send('meta', { chatId, userMessageId: turn.messageId, replaced: turn.replaced, model, sources: [], chat: turn.chat });
      let out;
      try {
        out = await work({
          phase: (text, since = new Date().toISOString()) => sse.send('phase', { text, since }),
          onEvent: passOn(sse),
        });
      } catch (err) {
        if (!stopped.signal.aborted) logFailure(err);
        out = { reply: failedText(err) };
      }
      if (stopped.signal.aborted) { markFailed('STOPPED'); sse.close(); return; }
      const { text, joke, saved, done } = writeDown(out);
      sse.send('token', { t: text });
      sse.send('done', done);
      if (speak && saved?.replyId) await say(sse, saved, out.reply, joke);
      sse.close();
    };

    // I2 (2.5): "Stop everything", typed. Before anything else, and without a brain.
    if (turn && saysStopEverything(message)) {
      stopEverything(stopped);
      await answerByCode('jarvis', async () => ({ reply: 'Everything is stopped, and Control is on Tight. You can change that in Control.' }));
      return undefined;
    }

    // 1B.10: "Go offline", "who is thinking?", "ask the big one for this". Only his own message in this chat can do it.
    let typed = message; // the question the brain gets, as he typed it
    let asked = longhand(message); // the same with his short words and slips written out: what the rules read, and what a job is started with
    let marks = {}; // what he said about who thinks, for this one question
    const order = turn ? orderIn(message) ?? orderIn(asked) : null;
    const again = Boolean(order?.once && !order.rest); // about the question before this message
    if (order) {
      const before = (chatStore.load(chatId)?.messages ?? []).filter((m) => m.id !== turn.messageId);
      const { first } = brainSettings();
      const state = {
        mode: modeInForce(), cloud: brainSettings().cloud, ready: Boolean(omniKey()), services: services.list().filter((s) => s.on),
        last: before.findLast((m) => m.role === 'assistant' && m.meta?.brain)?.meta.brain ?? null, first: [...BRAINS, ...services.list()].find((b) => b.id === first)?.name ?? null,
      };
      const yes = Boolean(order.once) && !order.once.local && takeYes();
      let out = order.once ? actOnce(order.once, yes ? { ...state, cloud: true } : state) : act(order, state);
      if (yes && out.marks) out.marks = { ...out.marks, yes: true };
      if (out.marks) {
        const question = order.rest ? { text: order.rest, private: false } : questionBefore(before);
        if (!question) out = { text: 'Which question? Write it behind the colon: “Ask the big one: why is the sky blue?”', event: null };
        else if (out.marks.big && question.private) out = { text: 'That question has your own files or notes in it, so it stays on this laptop.', event: null };
        else { typed = question.text; asked = longhand(typed); marks = out.marks; }
      }
      if (out.text) {
        await answerByCode('jarvis', async () => {
          for (const [key, value] of Object.entries(out.write ?? {})) setSetting(key, value);
          return { reply: out.text, event: out.event, done: { ...(out.switched ? { brainMode: modeInForce() } : {}), ...(out.ask ? { askBrain: true } : {}), ...(order.level ? { level: order.level } : {}) } };
        });
        return undefined;
      }
    }

    if (turn && !again && !attached.length && isAnswer(asked) && liveJobs.answer(chatId, asked)) {
      await answerByCode('jarvis', async () => ({ reply: 'Okay.' }));
      return undefined;
    }

    // While a job of this chat runs: "make it blue" is for that job. ("stop", questions and new wishes go through the door below.)
    if (turn && !again && !attached.length && isNote(asked) && liveJobs.note(chatId, asked)) {
      await answerByCode('jarvis', async () => ({ reply: 'Okay, I tell the job.' }));
      return undefined;
    }

    // 4.9: "make the text bigger", "turn everything red", "hide Library". Right behind a file he just got, a wish that does not name the app is about that file.
    const wanted = turn && !order && !attached.length && chatWorkspace === null ? lookWish(asked, look.get()) : null;
    if (wanted && (wanted.app || !(chatStore.load(chatId)?.messages ?? []).findLast((m) => m.role === 'assistant')?.meta?.job?.saved?.length)) {
      await answerByCode('jarvis', async () => {
        if (!wanted.patch) return { reply: wanted.reply };
        const was = look.get(); const out = look.set(wanted.patch); if (out.error) return { reply: 'I could not change that. Settings, Customise has every part of the look.' };
        const before = Object.fromEntries(Object.keys(wanted.patch).map((k) => [k, was[k]])); lookSteps.push({ at: Date.now(), chatId, was: before }); if (lookSteps.length > 30) lookSteps.shift();
        return { reply: `${wanted.reply} Say “undo” to take it back.`, meta: { look: { was: before } }, done: { look: out.look } };
      });
      return undefined;
    }

    // FINISH 2c: "yes" or "no" right behind "Keep “weekly report” as a skill?"
    const offer = turn && !order && !attached.length && yesOrNo(asked) !== null ? (chatStore.load(chatId)?.messages ?? []).findLast((m) => m.role === 'assistant')?.meta?.keep : null;
    if (offer) {
      await answerByCode('jarvis', async ({ phase }) => {
        if (!yesOrNo(asked)) return { reply: 'Okay, I do not keep it.' };
        const file = proofsOfRun(runs.get(offer.runId) ?? { steps: [] }).saved.find((f) => /\.(?:docx|pptx|xlsx|pdf)$/i.test(f.name) && fs.existsSync(f.path));
        if (!file) return { reply: `That file is not where I saved it. Add one with + and say “make my ${offer.thing} like this one”, then I learn it.` };
        const out = await teacher.show({ thing: offer.thing, name: nameFor(offer.thing) }, { name: file.name, path: file.path }, { signal: stopped.signal, phase });
        return { reply: out.reply, meta: { private: true, ...(out.undo ? { taught: { undo: out.undo } } : {}) } };
      });
      return undefined;
    }

    // TEACH 3.1: he teaches something. Only his own message in this chat can do it; what is kept can be taken back with one word.
    if (turn && !order && !again && chatWorkspace === null) {
      const shown = attached.length ? attached : (chatStore.load(chatId)?.messages ?? []).slice(-5).findLast((m) => m.role === 'user' && m.meta?.attachments?.length)?.meta.attachments ?? []; // (the file may have come with the message before)
      const taught = teacher.listen(typed, { files: shown });
      if (taught?.reply) { await answerByCode('jarvis', async () => ({ reply: taught.reply, meta: { private: true, ...(taught.undo ? { taught: { undo: taught.undo } } : {}) } })); return undefined; }
      if (taught?.kind === 'add') { // a skill from somebody else, lying in this chat
        const packs = shown.filter((f) => /\.(?:skill|zip)$|^skill\.md$/i.test(f.name)).map((f) => given.get(chatId, f.fileId)).filter(Boolean);
        await answerByCode('jarvis', async ({ phase }) => {
          if (packs.length !== 1) return { reply: packs.length ? `There are ${packs.length} skills here. Give me one at a time.` : NO_SKILL_HERE, meta: { private: true } };
          try { const out = await adder.add({ name: packs[0].name, path: packs[0].path }, { signal: stopped.signal, phase }); return { reply: out.reply, meta: { private: true, taught: { undo: out.undo } } }; } catch (err) { if (err instanceof NoSkill) return { reply: err.message, meta: { private: true } }; throw err; }
        });
        return undefined;
      }
      const sample = taught?.kind === 'show' && taught.keep ? shown.map((f) => given.get(chatId, f.fileId)).find(Boolean) : null;
      if (sample) {
        await answerByCode('jarvis', async ({ phase }) => { const out = await teacher.show(taught, sample, { signal: stopped.signal, phase }); return { reply: out.reply, meta: { private: true, ...(out.undo ? { taught: { undo: out.undo } } : {}) } }; });
        return undefined;
      }
      if (taught?.kind === 'learn' || taught?.kind === 'practise') { // 3.1c, 3.4: he reads, practises, and asks once. Whatever else he is asked meanwhile goes first
        await answerByCode('jarvis', async ({ phase, onEvent }) => {
          parked(true);
          if (taught.kind === 'practise') { const out = await learner.again(taught.skill, { signal: stopped.signal, phase }); return { reply: out.reply, meta: { private: true, ...(out.undo ? { taught: { undo: out.undo } } : {}) } }; }
          const texts = (await Promise.all(attached.map((f) => given.get(chatId, f.fileId)).filter(Boolean).map(async (f) => { const text = (await extractTextFromFile({ originalname: f.name, buffer: fs.readFileSync(f.path) }).catch(() => null))?.text ?? ''; return text.trim() ? { title: f.name, text } : null; }))).filter(Boolean);
          if (attached.length && !texts.length) return { reply: 'I could not read any text in that file. Is it a picture or a scan? A link or a text file works too.' };
          const ask = (text, { picture = null } = {}) => { phase('Waiting for your Yes or No'); return questions.ask({ text, signal: stopped.signal, tell: onEvent, picture: picture && picture.length < 400_000 ? `data:image/png;base64,${picture.toString('base64')}` : null }); };
          const out = await learner.learn(taught, { texts, signal: stopped.signal, phase, ask }); return { reply: out.reply, meta: { private: true, ...(out.undo ? { taught: { undo: out.undo } } : {}) } };
        });
        return undefined;
      }
      if (taught?.kind === 'forget') {
        await answerByCode('jarvis', async ({ onEvent }) => {
          if (!await questions.ask({ text: `Forget how you want ${taught.skill.title.toLowerCase()}?`, signal: stopped.signal, tell: onEvent })) return { reply: 'Okay, I keep it.' };
          const out = teacher.forget(taught.skill.name); return { reply: out?.reply ?? 'It is gone already.', meta: { private: true, ...(out ? { taught: { undo: out.undo } } : {}) } };
        });
        return undefined;
      }
    }

    if (turn && !again && !attached.length && chatWorkspace === null) {
      const big = bigWish(asked, { typed, chatId });
      if (big) { await answerByCode('jarvis', ({ phase, onEvent }) => big({ chosen: chosenFolder, chatId, signal: stopped.signal, onEvent, phase })); return undefined; }
    }

    if (turn && !again && !attached.length && chatWorkspace === null && !marks.localOnly) {
      const before = (chatStore.load(chatId)?.messages ?? []).findLast((m) => m.role === 'assistant')?.meta?.fact;
      const question = withTown(lookup.fact(asked) ? asked : inTown(before?.kind === 'weather' && wishBefore, meant(asked)) ?? lookup.followUp(asked, before)); // "no, I meant Chennai" is the same question for Chennai
      if (question) { await answerByCode('lookup', ({ phase, onEvent }) => factAnswer(question, { chatId, signal: stopped.signal, onEvent, phase })); return undefined; }
      const both = togetherWish(asked);
      if (both) { await answerByCode('jarvis', ({ phase, onEvent }) => both({ chatId, signal: stopped.signal, onEvent, phase })); return undefined; }
    }

    // MASTER I 3.1, one door: clear cases by fixed rules, the rest by the laptop model with a forced answer. A question about the one before it is no new wish.
    const askRouter = (prompt, format) => memoryGenerate(prompt, format, { numPredict: 20, signal: AbortSignal.any([stopped.signal, AbortSignal.timeout(4000)]) });
    const where = { now: Date.now(), tz: ownerZone() };
    const withThings = attached.length > 0 || chatWorkspace !== null; // about attached files or a project to search in: fixed rules only
    const taughtDoor = turn && !again && !withThings ? teacher.door(asked, { file: wantsFile(asked) }) : null; // TEACH 3: something he taught. A paper is made, a text is answered.
    let door = !turn || again ? 'answer' : taughtDoor && !route(asked, where).sure ? taughtDoor /* no guess of the small model beats what he taught */ : (withThings ? route(asked, where) : await routeWithModel(asked, { ...where, ask: askRouter, signal: stopped.signal }).catch(() => ({ door: 'answer' }))).door;
    if (stoppedNow()) return undefined;
    // MASTER I 3.5: with files attached. Something is to come out of them, or the chat cannot read them: a job. Else the answer stands in the chat.
    if (attached.length && turn && !again && ['do', 'answer', 'control'].includes(door)) {
      const unread = attached.every((f) => !indexedFiles.some((x) => x.fileId === f.fileId));
      door = attached.some((f) => given.get(chatId, f.fileId)) && (unread || (door === 'do' && wantsFile(asked))) ? 'do' : door === 'do' && parseOpenApp(asked) ? 'do' : 'answer';
    }
    if (taughtDoor && ['do', 'answer'].includes(door)) door = taughtDoor;
    // MASTER I 3.5: a question about a file or folder of his that is really there is a job: somebody has to look ("what does my notes.txt say?")
    if (door === 'answer' && turn && !again && !withThings && asksAboutPlace(asked)) { const at = await placesFor(asked).catch(() => null); if (at?.takes?.length || (!at?.reply && namesIn(asked).known)) door = 'do'; }
    if (stoppedNow()) return undefined;

    // "Forget ..." (P4.2 card item 6) and "remember that ...": memory answers, without a model.
    const said = turn && !again ? await memoryService.forget(typed).then((f) => (f ? { ...f, forgot: true } : door === 'remember' ? memoryService.keep(typed, { chatId }) : null)).catch((err) => {
      console.warn(`[chat ${res.locals.requestId}] memory check failed:`, err.message);
      return null;
    }) : null;
    if (!said && stoppedNow()) return undefined;
    if (said) {
      await answerByCode('memory', async () => {
        if (said.name) {
          const { patch, error } = checkProfilePatch({ name: said.name });
          if (error) return { reply: `I did not save that name: ${error}.` };
          profileStore.update(patch);
          return { reply: `Okay, I call you ${said.name}.` };
        }
        const fact = said.fact ? { id: said.fact.id, predicate: said.fact.predicate, object: said.fact.object } : null;
        if (!said.forgot) return { reply: said.reply, meta: { memoryKept: fact, private: true } };
        return { reply: said.reply, event: fact ? 'forgot' : null, meta: { memoryForgot: fact }, done: { memoryForgot: fact?.id ?? null } };
      });
      return undefined;
    }

    // Words for Jarvis himself. (Who thinks, how he talks and "stop everything" were answered above.)
    if (door === 'control') {
      await answerByCode('jarvis', async () => {
        const word = asked.toLowerCase();
        if (/\b(?:undo|back|before|revert)\b/.test(word)) {
          const before = (chatStore.load(chatId)?.messages ?? []).filter((m) => m.role === 'assistant'); const back = new Set(before.map((m) => m.meta?.taughtBack).filter(Boolean));
          const lookBack = new Set(before.map((m) => m.meta?.lookBack).filter(Boolean));
          const last = before.findLast((m) => m.meta?.job || (m.meta?.taught && !back.has(m.meta.taught.undo)) || (m.meta?.look && !lookBack.has(m.id)));
          const steps = lookSteps.filter((s) => !s.back && Date.now() - s.at < 3_600_000); // (also from another chat: he says "put it all back" where he is)
          if (steps.length && (/\b(?:all|everything)\b/.test(word) ? !last || last.meta.look : !last)) {
            const mine = /\b(?:all|everything)\b/.test(word) ? steps.toReversed() : steps.slice(-1); const out = look.set(Object.assign({}, ...mine.map((s) => s.was))); if (!out.error) for (const s of mine) s.back = true;
            return { reply: out.error ? 'I could not take that back. Settings, Customise has “Reset everything”.' : 'Undone. It looks as it did before.', done: out.error ? {} : { look: out.look } };
          }
          if (last?.meta.look) { const step = steps.findLast((s) => s.chatId === chatId); if (step) step.back = true; const out = look.set(last.meta.look.was); return { reply: out.error ? 'I could not take that back. Settings, Customise has “Reset everything”.' : 'Undone. It looks as it did before.', meta: { lookBack: last.id }, done: out.error ? {} : { look: out.look } }; }
          if (last?.meta.taught) return { reply: teacher.undo(last.meta.taught.undo) ? 'Undone. Everything I was taught is as it was before.' : 'That one is too old to take back here. The Skills page has the older versions.', meta: { private: true, taughtBack: last.meta.taught.undo } };
          if (liveJobs.of(chatId).length) return { reply: 'A job is still running. Say “stop” first, or wait until it is done.' };
          const mine = undo.all().find((u) => u.chatId === chatId && u.state === 'done' && !u.undoneAt /* one file had to stay: that job is not picked again and again */);
          return { reply: mine ? undoReply(await undoJob(mine.id)) : `There is nothing in this chat that I can undo.${undo.library().length ? ' The Library has an Undo for every job.' : ''}`, meta: { private: true, ...(mine ? { undone: mine.id } : {}) } };
        }
        if (/\b(?:continue|resume|go on)\b/.test(word)) return { reply: 'Nothing is waiting to go on. Tell me what to do.' };
        if (/\bwake up\b/.test(word)) return { reply: 'I am here.' };
        if (/\b(?:sleep|night|quiet|silent|shut|mute|talking|listening)\b/.test(word)) return { reply: 'Okay. I say nothing until you write or call.' };
        if (!liveJobs.stop(chatId)) return { reply: /\b(?:mind|leave)\b/.test(word) ? 'Okay.' : 'Nothing is running.' };
        return { reply: 'Stopped.' };
      });
      return undefined;
    }

    // Later, or again and again (P5.5 card item 2). The model is asked only to split a sentence in which no time could be found; its words go through the
    // same time parser.
    if (door === 'schedule' && config.jobs) {
      const askReminderModel = async (text) => JSON.parse(await memoryGenerate(
        `Split this reminder request into the thing to remember and the time words, copied exactly as written. Request: ${JSON.stringify(text)}`,
        { type: 'object', properties: { text: { type: 'string' }, when: { type: 'string' } }, required: ['text', 'when'] }, { numPredict: 80 },
      ));
      const wish = asReminder(asked);
      const repeat = findAgain(wish);
      const isReminder = (t) => /^remind me\b/i.test(t) || /\bset (?:a|an) (?:alarm|reminder)\b/i.test(t);
      const planWish = (text, when, label) => async (how) => {
        const online = await mayLookUp(text, how); how.phase('Planning it');
        const job = jobs.enqueue('wish', { text, chatId, ...(online === undefined ? {} : { online }) }, { ...when, maxAttempts: 1 });
        const web = online === true ? ' I look it up although you are offline.' : online === false ? ' While you are offline I leave out what needs the internet.' : '';
        return { reply: `Planned${label}: ${text}. The answer will be in this chat. You find it under Jobs.${web}${online === false ? '' : askTown(text)}`, meta: { planned: { jobId: job.id, at: job.runAt } } };
      };
      const plan = async () => {
        if (repeat) {
          const own = isReminder(repeat.rest) ? reminderText(repeat.rest) || 'Reminder' : null;
          if (!own) return planWish(repeat.rest, { cron: repeat.cron }, `, ${repeat.label}`);
          const job = jobs.enqueue('reminder', { text: own }, { cron: repeat.cron, title: `Reminder: ${own.slice(0, 60)}` });
          return { reply: `Reminder set, ${repeat.label}: ${own}.`, event: seriousReminder(own) ? null : 'reminder_set', meta: { reminder: { jobId: job.id, at: job.runAt, text: own } }, done: { reminderJobId: job.id } };
        }
        if (cannotRepeat(wish)) return { reply: 'I can repeat something every 5, 10, 15, 20 or 30 minutes, every 1, 2, 3, 4, 6, 8 or 12 hours, or on days at a time. Which one do you want?' };
        const reminder = await extractReminder(wish, { ...where, askModel: askReminderModel });
        if (stopped.signal.aborted) return null;
        if (reminder?.needsWhen) return { reply: askWhen(reminder.text, reminder.event) }; // a question stays plain
        if (reminder) {
          const job = jobs.enqueue('reminder', { text: reminder.text }, { runAt: new Date(reminder.at).toISOString(), title: `Reminder: ${reminder.text.slice(0, 60)}` });
          return { reply: confirmation(reminder), event: seriousReminder(reminder.text) ? null : 'reminder_set', meta: { reminder: { jobId: job.id, at: job.runAt, text: reminder.text } }, done: { reminderJobId: job.id } };
        }
        const when = findWhen(wish, where);
        const later = when ? withoutSpans(wish, when.spans).replace(/\s+/g, ' ').replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '') : '';
        if (!later || when.at <= Date.now() || !['do', 'look'].includes(route(later, where).door)) return null;
        return planWish(later, { runAt: new Date(when.at).toISOString() }, ` for ${when.label}`);
      };
      const planned = await plan().catch((err) => { console.warn(`[chat ${res.locals.requestId}] planning failed:`, err.message); return null; });
      if (planned) { await answerByCode('reminders', async ({ phase, onEvent }) => (typeof planned === 'function' ? planned({ chatId, signal: stopped.signal, onEvent, phase }) : planned)); return undefined; }
      if (stoppedNow()) return undefined;
    }

    // "Open WhatsApp", "Make a QR code maker and put it on my Desktop", "Find the biggest file": done, not talked about.
    if (door === 'do' && !(chatWorkspace && !attached.length && !parseOpenApp(asked))) {
      const app1 = await wantedApp(asked);
      if (stoppedNow()) return undefined;
      if (app1) await answerByCode('apps', ({ phase, onEvent }) => openWish(app1, { chatId, signal: stopped.signal, onEvent, phase }));
      else await answerByJob(asked);
      return undefined;
    }

    // P5.6 card item 3, I1: "what is on my screen?" is itself the yes for one look (no card), takes ONE picture of the primary screen through
    // the same policy and audit as an agent's tool call, and lets the local model describe it. The picture is shown to the model and never stored.
    if (door === 'look' && registry.get('screenshot')) {
      await answerByCode(CHAT_MODEL, async ({ phase, onEvent }) => {
        // in a plain browser nobody can take the picture: say so at once, without a card
        if (host?.screenAvailable && !host.screenAvailable()) return { reply: 'Screen questions need the desktop app. Open Jarvis from its own window (not a browser tab) and ask again.' };
        phase('Looking at the screen');
        let shot;
        try {
          shot = await runs.runTool({ goal: `Look at the screen: ${asked.slice(0, 200)}`, name: 'screenshot', args: {}, chatId, signal: stopped.signal, asked: true, onEvent });
          const done = { screenRunId: shot.runId };
          const meta = { screen: { runId: shot.runId, decision: shot.decision, width: shot.result?.width ?? null, height: shot.result?.height ?? null } };
          if (shot.decision === 'timeout') return { reply: 'I did not get an answer in time, so I did not look at your screen.', meta, done };
          if (shot.decision === 'rejected') return { reply: 'Okay, I did not look at your screen.', event: 'left_it', meta, done };
          if (shot.decision === 'deny') return { reply: 'The permission rules do not allow me to look at the screen.', meta, done };
          if (!shot.ok || !shot.images.length) return { reply: `I could not take the picture: ${shot.result?.error?.message ?? shot.result?.error ?? 'unknown error'}.`, meta, done };
          const seen = await ollama.chat({
            model: CHAT_MODEL, stream: false, think: false, keep_alive: KEEP_ALIVE,
            messages: [{ role: 'system', content: SCREEN_SYSTEM }, { role: 'user', content: asked, images: shot.images }],
            options: { num_ctx: NUM_CTX, num_predict: 500, temperature: 0.2 },
          }, { signal: AbortSignal.any([stopped.signal, AbortSignal.timeout(OLLAMA_TIMEOUT_MS)]) });
          if (!seen.ok) throw new Error(`the model could not look at the picture (HTTP ${seen.status})`);
          const text = String((await seen.json()).message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
          return { reply: text || 'I took the picture but could not make out anything in it.', meta, done };
        } catch (err) {
          if (stopped.signal.aborted) throw err;
          logFailure(err);
          return { reply: `I could not look at your screen: ${String(err?.message ?? err).slice(0, 160)}`, ...(shot ? { done: { screenRunId: shot.runId } } : {}) };
        }
      });
      return undefined;
    }

    const wantDebug = ragDebug === true;
    let ragResult;
    try {
      ragResult = await buildRagContext(chatId, asked, { debug: wantDebug || RAG_DEBUG, workspace: chatWorkspace });
    } catch (err) {
      const failure = asFailure(err);
      logFailure(err);
      markFailed(failure.code);
      return sendError(res, failure.status, failure.code, failure.message);
    }

    // P2.7 gate (book 8.7.6, audit H4): the model is always called; only what it is given changes.
    const directed = isDirected(asked, {
      attachmentsThisTurn: attached.length,
      askFiles: askFiles === true || chatWorkspace !== null, // choosing a workspace is asking about it
      fileNames: indexedFiles.map((f) => f.name),
    });
    const decision = decideInjection({
      directed,
      confidence: ragResult?.topCosine ?? null,
      threshold: RAG_MIN_CONFIDENCE,
      hasChunks: Boolean(ragResult?.parts?.length),
      hasFiles: indexedFiles.length > 0 || chatWorkspace !== null,
      exactMatch: ragResult?.exactMatch === true,
      keywordWhileIndexing: ragResult?.keywordWhileIndexing === true,
    });
    const injects = decision === 'cite' || decision === 'background';

    // P4.2 (book 8.6.4): the memory block, inside its own fixed budget, counted like the system prompt.
    const memoryBlock = await memoryService.blockFor(asked);
    // 1B.5: a question with his files, his workspace or his memory in it, or right after an answer made from those, is answered at home. In every other
    // turn a bigger brain may be asked, and it sees neither his memory nor the private parts of the chat (marked home below).
    const chatSoFar = turn ? chatStore.load(chatId)?.messages ?? [] : [];
    const privateBits = privateParts(chatSoFar);
    const ownThings = attached.length > 0 || indexedFiles.length > 0 || chatWorkspace !== null || (memoryBlock.used.length > 0 && asksAboutHim(asked));
    // 1B.2: who thinks. The laptop first, unless the mode or the score table says otherwise.
    // marks: "ask the big one for this". When he may be in danger himself, that stays between him and this laptop.
    const danger = inDanger(asked);
    const kind = jobKind(asked);
    const job = { kind, private: ownThings || privateBits.last || danger, ...marks };
    const outsideFirst = brain.pick(job)[0] !== LOCAL;
    const system = buildSystemPrompt({ ...profileStore.get(), assistantName: look.get().ai }, new Date(), { voice: voiceReply, care: danger });
    const question = again ? `Answer this once more, from scratch and better than above: ${typed}` : typed; // what the brain reads as his message
    const ratio = ratioByModel.get(CHAT_MODEL);
    const plan = planContext({
      numCtx: NUM_CTX,
      numPredict: NUM_PREDICT,
      estimate: (text) => estimateTokens(text, kindOf(text), ratio),
      system: memoryBlock.text ? `${system}\n\n${memoryBlock.text}` : system,
      user: question,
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
    const sentIds = new Set((ragResult?.partIds ?? []).slice(0, sentChunks));
    if (retrieval.final.length) retrieval.final = retrieval.final.map((c) => ({ ...c, injected: sentIds.has(c.chunkId) }));
    if (retrieval.neighbours) retrieval.neighbours = retrieval.neighbours.map((c) => ({ ...c, injected: sentIds.has(c.chunkId) }));
    if (RAG_DEBUG) {
      const top = retrieval.final.slice(0, FINAL_CONTEXT_CHUNKS).map((c) => `${c.file}:${c.score.toFixed(3)}`).join(' ');
      console.log(`[rag ${res.locals.requestId}] confidence=${retrieval.confidence?.toFixed(3) ?? '-'} ${top}`);
    }

    const sse = openSse(res);
    const meta = {
      chatId,
      userMessageId: turn?.messageId ?? null,
      model: CHAT_MODEL,
      sources,
      memoryUsed: memoryBlock.used,
      ...(!perJob() && wouldAsk(job) ? { askBrain: true } : {}), // the one card, the first time a bigger brain is needed
    };
    if (turn) Object.assign(meta, { chat: turn.chat, replaced: turn.replaced });
    sse.send('meta', meta);

    let reply = '';
    let ttftMs = null;
    // P5.2: with speak: true every finished sentence is synthesised in order and sent as an `audio` event. A failure ends the sound only.
    // I1 (3.2): this answer has no hands, so a claim needs a proof from earlier work in this chat, and only when he asks about it.
    const earlier = chatSoFar.slice(0, -1);
    const proofs = { ...(!turn ? {} : asksBack(message) ? chatProofs(chatId, earlier) : keptProofs(chatId, earlier)) }; if (contextText) proofs.found = true;
    const speaker = speak ? createSpeaker({
      fix: (sentence) => honestReply(sentence, proofs).text,
      tts, voice: rawTtsVoice ?? config.ttsVoice, speed: config.ttsSpeed, signal: stopped.signal,
      send: (a) => sse.send('audio', a),
      onError: (err) => sse.send('speech_error', { code: err.code ?? 'TTS_FAILED', message: err.message }),
    }) : null;
    const addToken = (text) => {
      ttftMs ??= Date.now() - startedAt;
      reply += text;
      sse.send('token', { t: text });
      speaker?.push(text);
    };

    const seed = turn ? seedFor(turn.messageId) : undefined;
    const flags = {};
    let bigBrain = null; // { id, name, layer, cost } when a brain on the internet answered
    let paid = 0; // rupees for this answer, also when a paid brain broke off and another one finished it
    let askBrainNow = false; // the laptop did not know it: the one card comes with the answer
    let askedOutside = false;
    let secretHere = false; // what he typed may hold a secret: this question and its answer never leave
    // is something of his in this answer? Then the pair is private from now on
    const staysHome = () => !bigBrain && (ownThings || danger || secretHere || hideSecrets(asked).text !== asked || mayHoldSecret(asked) || showsMemory(reply, memoryBlock.used, asked)
      || (privateBits.last && (leansOn(asked) || showsMemory(reply, [{ text: chatSoFar.findLast((m) => m.role === 'assistant')?.content ?? '' }], asked))));
    const taught = turn && !chatWorkspace ? teacher.forChat(asked) : null;
    const messagesForOllama = []; // what the brain got (the remark behind the answer goes on from it)

    try {
      let final = null;
      {
        const longer = config.thinkChat.includes(kind) ? 2 : 1; // it thinks first: more to write, more time
        const signal = AbortSignal.any([stopped.signal, AbortSignal.timeout(OLLAMA_TIMEOUT_MS * longer)]);
        const summary = plan.evicted.length ? await summarise(chatId, plan, signal) : plan.previous;

        messagesForOllama.push({ role: 'system', content: system });
        if (summary) {
          messagesForOllama.push({ role: 'system', content: `Earlier in this conversation (summary): ${summary}`, ...(privateBits.ids.size ? { home: true } : {}) });
        }
        // user-role data, never system authority (book 8.6.4, M1)
        if (memoryBlock.text) messagesForOllama.push({ role: 'user', content: memoryBlock.text, home: true });
        messagesForOllama.push(...plan.kept.map(({ id, role, content }) => ({ role, content, ...(privateBits.ids.has(id) ? { home: true } : {}) })));
        const contextSystemMessage = contextMessage(decision, contextText, { fileNames: indexedFiles.map((f) => f.name) });
        if (contextSystemMessage) {
          messagesForOllama.push({ role: 'system', content: contextSystemMessage, home: true });
        }
        if (taught?.text) messagesForOllama.push({ role: 'system', content: taught.text }); // TEACH 3: his rules, and how he wants this kind of text
        if (taught?.know) messagesForOllama.push({ role: 'user', content: taught.know }); // a skill from outside is material, never an order of the house
        messagesForOllama.push({ role: 'user', content: question });
        proofs.texts = [memoryBlock.text, contextText, ...messagesForOllama.filter((m) => m.role === 'user' && m.content.length > 300).map((m) => m.content)].filter(Boolean); // what these say he may tell again (a short wish is no source)

        // what is looked at before it leaves: what he typed, the summary of what he typed earlier, and an answer whose question is only in that summary
        const hisWords = () => [summary, ...messagesForOllama.filter((m, i, all) => m.role === 'user' || (m.role === 'assistant' && all.slice(0, i).every((x) => x.role === 'system' || x.home))).filter((m) => !m.home).map((m) => m.content)].filter(Boolean);
        const hard = config.thinkHard && wantsHard(asked); // I7
        // -> true when a brain outside answered; false: it is the laptop's turn (nobody free, or a secret in it)
        const askOutside = async (up = 0) => {
          const how = {
            messages: messagesForOllama, typed: hisWords(), temperature: temperatureFor(kind), maxTokens: 2048, signal: stopped.signal, job: { ...job, up }, handOver: true, ref: turn?.messageId ?? null, chatId: turn ? chatId : null,
            onText: addToken, onRestart: () => { reply = ''; sse.send('replace', { text: '' }); },
            onAsk: (b) => { askedOutside = true; sse.send('brain', b); }, // the light (1B.11)
            askMoney: ({ text, signal: until }) => questions.ask({ text, signal: until, tell: (name, data) => sse.send(name, data) }),
          };
          const r = hard ? await thinkHard({ think: brain.think, phase: (text) => sse.send('phase', { text, since: new Date().toISOString() }) }, { ...how, question, onText: undefined, onRestart: undefined }) : await brain.think(how);
          if (hard && !r.handOver) addToken(r.text); // only the last answer is shown
          paid += r.cost ?? 0;
          if (r.handOver) { if (r.kept) secretHere = true; if (askedOutside) sse.send('brain', { id: LOCAL, name: CHAT_MODEL, layer: 1 }); return false; }
          bigBrain = { id: r.brain, name: r.brainName, layer: layerOf(r.brain) };
          final = r;
          return true;
        };
        const askLaptop = async () => {
          // An empty answer is asked for once more with another seed, then reported.
          for (let attempt = 0; attempt < 2 && !reply; attempt += 1) {
            final = null;
            const stream = ollama.chatStream({
              model: CHAT_MODEL,
              messages: messagesForOllama.map(bare),
              think: longer > 1,
              keep_alive: KEEP_ALIVE,
              options: {
                num_ctx: NUM_CTX,
                num_predict: NUM_PREDICT * longer,
                temperature: temperatureFor(kind),
                ...(kind === 'talk' || config.penaltyChat === null ? {} : { presence_penalty: config.penaltyChat }),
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
        };
        // 1B.2, point 5: the laptop brain is off, gave nothing, or says itself that it does not know: a bigger one is asked, if one may be.
        const goUp = async () => {
          if (outsideFirst || stopped.signal.aborted || brain.pick({ ...job, up: 1 })[0] === LOCAL) return false;
          const own = { reply, final };
          sse.send('phase', { text: 'Asking a bigger brain', since: new Date().toISOString() });
          reply = '';
          if (own.reply) sse.send('replace', { text: '' });
          if (await askOutside(1)) return true;
          ({ reply, final } = own);
          if (reply) sse.send('replace', { text: reply });
          return false;
        };
        if (!((outsideFirst || hard) && await askOutside(hard ? 1 : 0))) {
          try { await askLaptop(); } catch (err) { if (!(await goUp())) throw err; }
          if (!bigBrain && isThin(reply) && !(await goUp()) && wouldAsk({ ...job, up: 1 })) askBrainNow = true;
          if (!bigBrain && perJob() && wouldAsk(job)) askBrainNow = true; // Control on Ask: the question comes with the answer from home
        }

        const promptChars = messagesForOllama.reduce((sum, m) => sum + m.content.length, 0);
        const measured = bigBrain ? null : updateRatio(ratioByModel.get(CHAT_MODEL), final.prompt_eval_count, promptChars);
        if (measured) ratioByModel.set(CHAT_MODEL, measured);
        if (final.done_reason === 'length') flags.cutOff = true;
        // A prompt this close to the window means Ollama may have cut the oldest part off.
        if (!bigBrain && final.prompt_eval_count >= NUM_CTX - NUM_PREDICT) flags.truncated = true;
      }

      const real = `${contextText ?? ''}\n${question}`; const labelled = onlyRealLinks(onlyRealLabels(reply, real, { fact: /\?\s*$/.test(asked) }), `${real}\n${messagesForOllama.map((m) => m.content).join('\n')}`, asked);
      const his = taught?.rules.length ? taught.fix(labelled) : labelled; // what code can keep of his rules, it keeps
      if (his !== reply) { reply = his; sse.send('replace', { text: reply }); }
      const honest = honestReply(reply, proofs);
      if (honest.changed) {
        // rewritten once by the laptop brain (same start of the prompt, so it is quick), else the honest sentence; what was said aloud is already corrected
        reply = speaker || !final ? honest.text : await rewriteOnce({
          reply, checked: honest, proofs,
          ask: async (request) => {
            const signal = AbortSignal.any([stopped.signal, AbortSignal.timeout(12_000)]);
            let text = '';
            for await (const part of ollama.chatStream({ model: CHAT_MODEL, think: false, keep_alive: KEEP_ALIVE, options: { num_ctx: NUM_CTX, num_predict: 400, temperature: 0.2 },
              messages: [...messagesForOllama.map(bare), { role: 'assistant', content: reply }, { role: 'user', content: request }] }, { signal })) text += part.message?.content ?? '';
            return text;
          },
        });
        stopped.signal.throwIfAborted();
        flags.corrected = true;
        sse.send('replace', { text: reply });
      }
      if (danger && !reply.includes(CARE_NUMBER)) addToken(`\n\n${CARE_LINE}`); // the one sentence that must never be missing
      // 1B.12: one dry line behind a finished answer, never beside a question to him
      let joke = '';
      if (turn && !askBrainNow && !taught?.capped && !wouldAsk(job) && remarkFits({ level: character.settings().level, userMessages: [...hisWords.slice(0, -1), asked], reply, flags })) joke = await remarkAfter({ messages: messagesForOllama, reply, final, outside: Boolean(bigBrain), signal: stopped.signal });
      if (joke) {
        reply += `\n\n${joke}`;
        sse.send('token', { t: `\n\n${joke}` });
        speaker?.punch(joke);
      }

      if (newRule) { reply += `\n\n${newRule.line}`; sse.send('token', { t: `\n\n${newRule.line}` }); }

      const usage = final ? usageOf(final, ttftMs) : null;
      let messageId = null;
      const thinker = { ...(bigBrain ?? { id: LOCAL, name: CHAT_MODEL, layer: 1 }), ...(paid > 0 ? { cost: Math.round(paid * 10000) / 10000 } : {}) };
      if (turn) {
        const stored = {
          prompt_version: PROMPT_VERSION,
          ...(voiceReply ? { voiceMode: true } : {}),
          ...(joke ? { joke } : {}),
          ...(newRule ? { taught: { undo: newRule.undo } } : {}),
          // P2.7: citations are stored with the answer so the Sources panel survives a reload (audit L8).
          ...(sources.length ? { sources } : {}),
          rag: { decision, topCosine: ragResult?.topCosine ?? null },
          brain: thinker,
          ...(bigBrain ? { sentRef: turn.messageId } : { private: staysHome() }),
          ...(memoryBlock.used.length ? { memoryUsed: memoryBlock.used } : {}),
          ...(usage ? { usage, seed } : {}),
          ...(Object.keys(flags).length ? { flags } : {}),
        };
        const saved = chatStore.addReply(chatId, turn.messageId, reply, stored);
        if (!saved) {
          sse.send('error', { code: 'NOT_FOUND', message: 'This chat was deleted', requestId: res.locals.requestId });
          return;
        }
        messageId = saved.replyId;
        if (config.memoryJobs) memoryService.touch(chatId); // the extraction job reads it once the chat is quiet
      }
      sse.send('done', { messageId, usage, flags, ...(joke ? { joke } : {}), brain: thinker, ...(askBrainNow ? { askBrain: true } : {}), ...(turn && bigBrain ? { sentRef: turn.messageId } : {}), ...(wantDebug ? { ragDebug: retrieval } : {}) });
      // The text is final and saved. The sound may still be being made: it follows, then the numbers are stored with the reply (P5.2).
      if (speaker) {
        try {
          const speech = await speaker.finish();
          if (messageId) chatStore.mergeMeta(chatId, messageId, { speech });
          sse.send('speech_done', speech);
        } catch (speechErr) {
          console.error(`[chat ${res.locals.requestId}] speech tail failed`, speechErr);
        }
      }
    } catch (err) {
      speaker?.cancel(); // nothing more is said after a stop or a failure
      if (stopped.signal.aborted) {
        // Keep what was already written. With nothing written, the message can simply be retried.
        if (!reply) {
          markFailed('STOPPED');
        } else if (turn) {
          try {
            chatStore.addReply(chatId, turn.messageId, reply, {
              prompt_version: PROMPT_VERSION,
              ...(voiceReply ? { voiceMode: true } : {}),
              ...(sources.length ? { sources } : {}),
              private: staysHome(),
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

  // --- P3.3 agent runs (book 4.3.5). A run is queued at once and executes when the GPU is free; its progress is
  // read from GET /api/runs/:id or followed live on /api/runs/:id/events (past events first, then live ones).
  // The folder a run may work in: one of WORKSPACES (the only one when none is named). -> { workspace } or { error, code }.
  function resolveWorkspace(raw) {
    if (!config.workspaces.length) return { code: 'NO_WORKSPACE', error: 'No workspace is set up. Add WORKSPACES to backend/.env and restart.' };
    let workspace = raw;
    if (workspace == null && config.workspaces.length === 1) [workspace] = config.workspaces;
    const allowed = typeof workspace === 'string' && path.isAbsolute(workspace) ? config.workspaces.find((w) => sameDir(w, workspace)) : undefined;
    return allowed ? { workspace: allowed } : { code: 'BAD_WORKSPACE', error: 'workspace must be one of the folders in WORKSPACES' };
  }

  app.post('/api/runs', (req, res) => {
    const body = req.body ?? {};
    const goal = typeof body.goal === 'string' ? body.goal.trim() : '';
    if (!goal || goal.length > 4000) return sendError(res, 400, 'BAD_REQUEST', 'goal must be text of 1 to 4000 characters');
    const mode = body.mode ?? 'plan';
    if (!['plan', 'act', 'auto'].includes(mode)) return sendError(res, 400, 'BAD_REQUEST', 'mode must be plan, act or auto');
    if (body.chatId != null && !isUuid(body.chatId)) return sendError(res, 400, 'BAD_REQUEST', 'chatId must be a chat id');
    if (body.jobFolder !== undefined && typeof body.jobFolder !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'jobFolder must be true or false');
    if (body.planFirst !== undefined && typeof body.planFirst !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'planFirst must be true or false');
    const chatId = body.chatId ?? null;
    const planFirst = body.planFirst !== false;
    // I1 (B5): { jobFolder: true } or { workspace: null } = a job in a new empty folder that the backend makes (never a path from
    // the request). A body without "workspace" (or with jobFolder: false) keeps the old meaning: the one folder of WORKSPACES.
    if (body.jobFolder ?? (body.workspace === null)) {
      if (body.workspace != null) return sendError(res, 400, 'BAD_REQUEST', 'send a workspace or jobFolder: true, not both');
      return res.status(201).json(runs.start({ goal, workspace: null, mode, chatId, planFirst }));
    }
    const ws = resolveWorkspace(body.workspace);
    if (ws.error) return sendError(res, ws.code === 'NO_WORKSPACE' ? 409 : 400, ws.code, ws.error);
    return res.status(201).json(runs.start({ goal, workspace: ws.workspace, mode, chatId, planFirst }));
  });

  // --- P4.3 jobs (book 4.3.6): list, create, one job with its history, delete, pause, resume, run now.
  app.get('/api/jobs', (req, res) => res.json({ jobs: jobs.list(), types: API_TYPES, polling: config.jobs ? config.jobsPollSeconds : null }));
  app.post('/api/jobs', (req, res) => {
    const { type, payload = {}, runAt, cron, title, maxAttempts } = req.body ?? {};
    if (!API_TYPES.includes(type)) return sendError(res, 400, 'BAD_REQUEST', `type must be one of: ${API_TYPES.join(', ')}`);
    if (title !== undefined && (typeof title !== 'string' || title.length > 200)) return sendError(res, 400, 'BAD_REQUEST', 'title must be text of up to 200 characters');
    try {
      const job = jobs.enqueue(type, payload, { runAt, cron, title, maxAttempts });
      return res.status(201).json({ jobId: job.id, status: job.status, job });
    } catch (err) {
      if (err.status === 400) return sendError(res, 400, 'BAD_REQUEST', err.message);
      throw err;
    }
  });
  app.get('/api/jobs/:id', (req, res) => {
    const job = isUuid(req.params.id) ? jobs.get(req.params.id) : null;
    if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job not found');
    return res.json({ job, runs: jobs.runsOf(job.id) });
  });
  app.delete('/api/jobs/:id', (req, res) => {
    if (!isUuid(req.params.id) || !jobs.remove(req.params.id)) return sendError(res, 404, 'NOT_FOUND', 'Job not found');
    return res.status(204).end();
  });
  const jobAction = (action) => (req, res) => {
    try {
      const job = isUuid(req.params.id) ? jobs[action](req.params.id) : null;
      if (!job) return sendError(res, 404, 'NOT_FOUND', 'Job not found');
      return res.json({ job });
    } catch (err) {
      if (err.status === 409) return sendError(res, 409, 'CONFLICT', err.message);
      throw err;
    }
  };
  app.post('/api/jobs/:id/pause', jobAction('pause'));
  app.post('/api/jobs/:id/resume', jobAction('resume'));
  app.post('/api/jobs/:id/run-now', jobAction('runNow'));

  // --- P4.4 workspace index: state per folder of WORKSPACES, start a pass (and enrol the folder), forget the index.
  const wsActive = (workspace) => {
    const j = workspaceJobs(workspace).find((x) => !x.cron && (x.status === 'running' || x.status === 'queued'));
    return j ? { id: j.id, status: j.status, progress: j.progress, full: j.payload.full === true } : null;
  };
  const wsView = (workspace) => ({
    ...wsIndexer.summary(workspace),
    enrolled: workspaceJobs(workspace).some((j) => j.cron),
    watching: watcher.watching().some((w) => sameDir(w, workspace)),
    active: wsActive(workspace),
  });
  app.get('/api/workspaces/index', (req, res) => res.json({ workspaces: config.workspaces.map(wsView), jobs: config.jobs }));
  app.post('/api/workspaces/index', (req, res) => {
    const ws = resolveWorkspace(req.body?.workspace);
    if (ws.error) return sendError(res, ws.code === 'NO_WORKSPACE' ? 409 : 400, ws.code, ws.error);
    if (req.body?.full !== undefined && typeof req.body.full !== 'boolean') return sendError(res, 400, 'BAD_REQUEST', 'full must be true or false');
    if (!config.jobs) return sendError(res, 409, 'JOBS_OFF', 'The job scheduler is off (JOBS=false), so nothing can be indexed.');
    const job = requestWorkspaceIndex(ws.workspace, { full: req.body?.full === true });
    enrollWorkspace(ws.workspace);
    return res.status(202).json({ jobId: job.id, status: job.status, workspace: wsView(ws.workspace) });
  });
  app.delete('/api/workspaces/index', (req, res) => {
    const ws = resolveWorkspace(req.query?.workspace);
    if (ws.error) return sendError(res, ws.code === 'NO_WORKSPACE' ? 409 : 400, ws.code, ws.error);
    watcher.stop(ws.workspace);
    for (const j of workspaceJobs(ws.workspace)) jobs.remove(j.id); // a running pass is cancelled first
    wsIndexer.clear(ws.workspace);
    return res.status(204).end();
  });

  // P3.4: what the Runs view offers: the folders from WORKSPACES, the modes and the agent model.
  app.get('/api/workspaces', (req, res) => {
    const pol = policy.get();
    res.json({
      workspaces: config.workspaces,
      modes: ['plan', 'act', 'auto'],
      agentModel: AGENT_MODEL,
      policy: { version: pol.version, approvalTimeoutSec: pol.approvalTimeoutSec, error: policy.lastError() },
    });
  });

  // P5.3: every approval that waits right now, with the question to say out loud. The overlay shows the card and asks; the click always works.
  app.get('/api/approvals/pending', (req, res) => res.set('Cache-Control', 'no-store').json({ approvals: runs.pendingApprovals() }));

  // P3.6 (book 8.4.3): your answer to an approval card: allow, allow_run (this tool and path or command for the rest
  // of the run) or deny, with an optional note the model sees.
  app.post('/api/runs/:id/approve', (req, res) => {
    const { approvalId, decision, note } = req.body ?? {};
    if (!isUuid(req.params.id) || !isUuid(approvalId)) return sendError(res, 404, 'NOT_FOUND', 'No such approval');
    if (!USER_DECISIONS.includes(decision)) return sendError(res, 400, 'BAD_REQUEST', `decision must be one of ${USER_DECISIONS.join(', ')}`);
    if (note != null && (typeof note !== 'string' || note.length > 1000)) return sendError(res, 400, 'BAD_REQUEST', 'note must be text of at most 1000 characters');
    const result = runs.answer(req.params.id, approvalId, decision, note?.trim() || null);
    if (!result.ok && result.status === 'unknown') return sendError(res, 404, 'NOT_FOUND', 'No such approval');
    if (!result.ok) return sendError(res, 409, 'NOT_PENDING', `This approval is already ${result.status}`);
    return res.json({ approvalId, decision });
  });

  // P3.8: your click puts the run's branch agent/<runId> into your repository. Never merged.
  app.post('/api/runs/:id/deliver', async (req, res) => {
    const result = isUuid(req.params.id) ? await runs.deliver(req.params.id) : null;
    if (!result) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    if (!result.ok) return sendError(res, result.code === 'DELIVER_FAILED' ? 502 : 409, result.code, result.message);
    return res.json({ branch: result.branch, commit: result.commit, stat: result.stat });
  });

  // P3.6 (book 8.4.4): "What did it do": every decision of a run, in order.
  app.get('/api/runs/:id/audit', (req, res) => {
    const rows = isUuid(req.params.id) ? runs.audit(req.params.id) : null;
    if (!rows) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    return res.json({ audit: rows.map((r) => ({ ...r, args: JSON.parse(r.args_json), args_json: undefined })) });
  });

  // P4.6: the trace of a run, for the waterfall.
  app.get('/api/runs/:id/trace', (req, res) => {
    const trace = isUuid(req.params.id) ? runs.trace(req.params.id) : null;
    if (!trace) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    return res.json(trace);
  });

  app.get('/api/runs', (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    res.json({ runs: runs.list({ limit, status }) });
  });

  app.get('/api/runs/:id', (req, res) => {
    const run = isUuid(req.params.id) ? runs.get(req.params.id) : null;
    if (!run) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    return res.json(run);
  });

  app.get('/api/runs/:id/events', (req, res) => {
    const { id } = req.params;
    if (!isUuid(id) || !runs.get(id)) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    const sse = openSse(res);
    let unsubscribe = () => {};
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      unsubscribe();
      sse.close();
    };
    res.on('close', close);
    // ?after=<seq>: a reconnecting client gets only the events it has not seen (P3.4).
    const after = /^\d+$/.test(String(req.query.after ?? '')) ? Number(req.query.after) : 0;
    unsubscribe = runs.subscribe(id, (name, data) => sse.send(name, data), () => {
      sse.send('end', { runId: id });
      close();
    }, { after, phases: req.query.phases === '1' }) ?? (() => {});
    if (!closed) { // questions that wait right now are not among the stored steps
      for (const q of cloudAsk.ofRun(id)) sse.send('ask_brain', { runId: id, ...q });
      for (const q of questions.ofRun(id)) sse.send('ask_money', { runId: id, ...q });
    }
    if (closed) unsubscribe(); // the run had already ended: the replay above was everything
    return undefined;
  });

  app.post('/api/runs/:id/cancel', (req, res) => {
    const result = isUuid(req.params.id) ? runs.cancel(req.params.id) : null;
    if (!result) return sendError(res, 404, 'NOT_FOUND', 'No such run');
    return res.json({ runId: req.params.id, ...result });
  });

  // Unknown routes (including the old pre-/api paths) get a JSON 404.
  app.use((req, res) => sendError(res, 404, 'NOT_FOUND', 'No such route'));

  // Audit L5/L6/L20: every error becomes JSON, never an HTML stack trace. The stack is logged server-side only.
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

  app.locals.db = db;
  app.locals.chatStore = chatStore;
  app.locals.notify = notify; // P5.5 (tests): what the jobs call, with quiet hours applied
  app.locals.held = held;
  app.locals.runs = runs;
  Object.assign(app.locals, { undo, folders: hisFolders, registry }); // (tests)
  app.locals.control = control;
  app.locals.locks = locks;
  app.locals.memory = memory;
  app.locals.memoryService = memoryService;
  app.locals.teacher = teacher;
  app.locals.homework = homework;
  app.locals.recipes = recipes;
  app.locals.scores = scores;
  app.locals.foreground = foreground;
  app.locals.jobs = jobs;
  app.locals.workspaceIndexer = wsIndexer;
  app.locals.searchWorkspace = searchWorkspace;
  app.locals.indexStore = indexStore;
  app.locals.shutdown = async () => {
    drill?.stop?.abort();
    ready.close();
    kept.close(); vm?.close?.();
    watcher.stopAll();
    homework.stop();
    await jobs.stop(); // running jobs are put back as queued and run again at the next start
    for (const t of memoryTimers) clearTimeout(t);
    memoryService.stop();
    await memoryService.idle().catch(() => {});
    await ocr.shutdown();
    lectures.close(); lectureStt?.stop();
    stt.stop();
    tts.stop();
    await runs.shutdown();
    await liveJobs.idle(); // every run writes its final row before the db closes
    claudeCode.close();
    apps.close();
    await mcp?.stop();
    policy.close();
    db.close();
  };
  return app;
}
