import path from 'path';
import { KINDS } from '../brain/kinds.js';
import { parseBlockedDomains } from '../browser/blocked-sites.js';
import { fileURLToPath } from 'url';
import { DEFAULT_TTS_VOICE, isTtsVoice, TTS_MODEL_ID, TTS_VOICE_IDS } from '../voice/voices.js';

// backend/policy.json (P3.6), next to package.json.
const DEFAULT_POLICY_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'policy.json');
const DEFAULT_MCP_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'mcp.json'); // P4.5
const DEFAULT_REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..'); // this repository

// One place that reads and validates every setting (audit M29, M30, L26; H1 for HOST).
// Invalid values throw an Error that names the variable. The token value is never put in a message.

const LOOPBACK_HOSTS = ['127.0.0.1', '::1', 'localhost'];

// An unset or empty variable means "use the default".
function raw(env, name) {
  const v = env[name];
  if (v === undefined) return undefined;
  const t = String(v).trim();
  return t === '' ? undefined : t;
}

function bad(name, value, reason, showValue = true) {
  const shown = showValue ? `="${value}"` : '';
  return new Error(`Invalid ${name}${shown}: ${reason}`);
}

function str(env, name, fallback) {
  const v = raw(env, name);
  return v === undefined ? fallback : v;
}

function int(env, name, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  const v = raw(env, name);
  if (v === undefined) return fallback;
  // The whole string must be digits: "12abc", "1.5" and "-3" are rejected.
  if (!/^\d+$/.test(v)) throw bad(name, v, 'expected a whole number');
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw bad(name, v, `expected a whole number from ${min} to ${max}`);
  }
  return n;
}

// A decimal number between min and max (inclusive), e.g. 0.28.
function fraction(env, name, fallback, { min = 0, max = 1 } = {}) {
  const v = raw(env, name);
  if (v === undefined) return fallback;
  if (!/^\d+(\.\d+)?$/.test(v)) throw bad(name, v, 'expected a decimal number like 0.28');
  const n = Number(v);
  if (n < min || n > max) throw bad(name, v, `expected a number from ${min} to ${max}`);
  return n;
}

// Semicolon-separated absolute paths, e.g. "E:\Projects\Local-LLM;D:\notes". Empty or unset gives [].
function pathList(env, name) {
  const v = raw(env, name);
  if (v === undefined) return [];
  return v.split(';').map((p) => p.trim()).filter(Boolean).map((p) => {
    if (!path.isAbsolute(p)) throw bad(name, p, 'every entry must be an absolute path');
    return path.resolve(p);
  });
}

// a comma list of kinds of job (src/brain/kinds.js), or all
export const LAPTOP_HELP = Object.freeze(['tools', 'blocks', 'files', 'think', 'tries', 'examples', 'first']);
function wordList(env, name, words) {
  const v = str(env, name, 'all');
  if (v === 'all') return words;
  if (v === 'none') return Object.freeze([]);
  const list = v.split(',').map((k) => k.trim()).filter(Boolean);
  const not = list.every((k) => k.startsWith('-')); // "-think": all but this one
  const plain = list.map((k) => (not ? k.slice(1) : k));
  const odd = plain.find((k) => !words.includes(k));
  if (odd !== undefined) throw bad(name, odd, `every entry must be one of ${words.join(', ')} (all of them with a minus: everything else), or just: all, none`);
  return Object.freeze(not ? words.filter((k) => !plain.includes(k)) : plain);
}

function kindList(env, name, fallback) {
  const v = str(env, name, fallback);
  if (v === 'all') return KINDS;
  const list = v.split(',').map((k) => k.trim()).filter(Boolean);
  const odd = list.find((k) => !KINDS.includes(k));
  if (odd) throw bad(name, odd, `every entry must be one of ${KINDS.join(', ')} (or just: all)`);
  return Object.freeze(list);
}

function bool(env, name, fallback) {
  const v = raw(env, name);
  if (v === undefined) return fallback;
  const l = v.toLowerCase();
  if (l === '1' || l === 'true') return true;
  if (l === '0' || l === 'false') return false;
  throw bad(name, v, 'expected 1, true, 0 or false');
}

// Like httpUrl, but only for a service on this PC: audio and other private input must never be sent elsewhere.
function loopbackUrl(env, name, fallback) {
  const v = httpUrl(env, name, fallback);
  const host = new URL(v).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!LOOPBACK_HOSTS.includes(host)) throw bad(name, v, `must be on this PC (${LOOPBACK_HOSTS.join(', ')}); voice audio never leaves the laptop`);
  return v;
}

function ttsVoice(env) {
  const v = str(env, 'TTS_VOICE', DEFAULT_TTS_VOICE);
  if (!isTtsVoice(v)) throw bad('TTS_VOICE', v, `must be one of: ${TTS_VOICE_IDS.join(', ')}`);
  return v;
}

function httpUrl(env, name, fallback) {
  const v = str(env, name, fallback);
  if (!/^https?:\/\/\S+$/i.test(v)) throw bad(name, v, 'must start with http:// or https://');
  return v.replace(/\/+$/, '');
}

export function loadConfig(env = process.env) {
  const ttsCacheDir = path.resolve(str(env, 'TTS_CACHE_DIR', 'D:\\kokoro'));
  const host = str(env, 'HOST', '127.0.0.1');
  if (!LOOPBACK_HOSTS.includes(host.toLowerCase())) {
    throw bad('HOST', host, `must be one of ${LOOPBACK_HOSTS.join(', ')} (the API must never listen on the network)`);
  }

  const apiToken = raw(env, 'API_TOKEN') ?? '';
  if (apiToken.length < 32) {
    throw bad('API_TOKEN', '', 'missing or shorter than 32 characters. Set it in backend/.env (see backend/.env.example)', false);
  }

  const allowedOrigins = str(env, 'ALLOWED_ORIGINS', 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowedOrigins.length) throw bad('ALLOWED_ORIGINS', '', 'needs at least one origin', false);
  for (const o of allowedOrigins) {
    if (!/^https?:\/\/[^/\s]+$/i.test(o)) {
      throw bad('ALLOWED_ORIGINS', o, 'each origin must look like http://host:port (no path)');
    }
  }

  const ocrLang = str(env, 'OCR_LANG', 'eng');
  if (!/^[A-Za-z0-9_+]+$/.test(ocrLang)) {
    throw bad('OCR_LANG', ocrLang, 'only letters, digits, + and _ are allowed (for example eng or eng+deu)');
  }

  const dataDir = str(env, 'DATA_DIR', 'D:\\LLM storage');

  const cfg = {
    host: host.toLowerCase(),
    port: int(env, 'PORT', 3001, { max: 65535 }),
    apiToken,
    allowedOrigins: Object.freeze(allowedOrigins),
    dataDir,
    ollamaHost: httpUrl(env, 'OLLAMA_HOST', 'http://127.0.0.1:11434'),
    chatModel: str(env, 'CHAT_MODEL', 'qwen3.5:4b'),
    embedModel: str(env, 'EMBED_MODEL', 'embeddinggemma'),
    numCtx: int(env, 'NUM_CTX', 32768),
    numPredict: int(env, 'NUM_PREDICT', 2048),
    keepAlive: str(env, 'KEEP_ALIVE', '30m'),
    modelKeepsMb: int(env, 'MODEL_KEEPS_MB', 1500, { min: 0 }), // src/llm/kept.js; 0: the model server has a limit of its own (LLAMA_ARG_CACHE_RAM)
    ollamaTimeoutMs: int(env, 'OLLAMA_TIMEOUT_MS', 120000),
    ocrLang,
    // Folder with <lang>.traineddata files (uncompressed). OCR reads from here and never downloads.
    tessdataDir: path.resolve(str(env, 'TESSDATA_DIR', path.join(dataDir, 'tessdata'))),
    maxUploadMb: int(env, 'MAX_UPLOAD_MB', 10),
    // P2.10: all files of one upload together, and the chunks one chat may hold (a file over budget is refused;
    // nothing already indexed is dropped).
    maxUploadTotalMb: int(env, 'MAX_UPLOAD_TOTAL_MB', 50),
    maxChunksPerChat: int(env, 'MAX_CHUNKS_PER_CHAT', 5000),
    ragDebug: bool(env, 'RAG_DEBUG', false),
    // P2.7: top raw cosine needed before document chunks are injected. Rule (book P2.7): fewer than 10% of the
    // eval's out-of-scope questions may score above it. P2.6 baseline max 0.277 -> 0.28; P2.8 max 0.287 -> 0.29;
    // P2.9 (prefixes) off-topic max 0.222, real questions min 0.317 -> 0.25, leaving room on both sides (n = 8).
    // Re-derive after every retrieval change (see backend/eval/results).
    ragMinConfidence: fraction(env, 'RAG_MIN_CONFIDENCE', 0.25),
    // P3.2: folders the agent may read (semicolon-separated absolute paths). Empty = no agent runs.
    workspaces: pathList(env, 'WORKSPACES'),
    // P3.3: agent runs (book 8.2.4 caps). The agent model defaults to the chat model.
    agentModel: str(env, 'AGENT_MODEL', str(env, 'CHAT_MODEL', 'qwen3.5:4b')),
    // MASTER I 1B.8: the kinds of job where the laptop brain thinks before it acts (jobs) or answers (chat). Slower; measured with eval/everyday.
    thinkJobs: kindList(env, 'THINK_JOBS', ''),
    thinkHard: env.THINK_HARD === '1', // I7: off until eval/brain/hard.mjs has shown that it beats one brain
    thinkChat: kindList(env, 'THINK_CHAT', ''),
    // MASTER I 3.11: what helps the laptop brain in a job, each one to be measured alone: LAPTOP_HELP=all, none, or a list of them
    laptopHelp: wordList(env, 'LAPTOP_HELP', LAPTOP_HELP),
    // How strongly it avoids words it has just used (presence_penalty, 0 to 2). qwen3.5 brings 1.5 along, meant for talk; its makers say 0 for exact work
    // such as code (https://huggingface.co/Qwen/Qwen3.5-4B). null: as the model brings it. PENALTY_CHAT is for every kind of answer except plain talk.
    penaltyJobs: fraction(env, 'PENALTY_JOBS', null, { max: 2 }),
    penaltyChat: fraction(env, 'PENALTY_CHAT', null, { max: 2 }),
    // MASTER I 1B: OmniRoute on this PC, the one door to the big brains. Its key is read from the Windows user variable OMNIROUTE_API_KEY when needed.
    omniUrl: loopbackUrl(env, 'OMNIROUTE_URL', 'http://127.0.0.1:20128'),
    agentMaxSteps: int(env, 'AGENT_MAX_STEPS', 25, { max: 200 }),
    agentMaxMinutes: int(env, 'AGENT_MAX_MINUTES', 20, { max: 240 }),
    agentMaxTokens: int(env, 'AGENT_MAX_TOKENS', 300000, { min: 1000 }),
    // P4.2 (book 8.6.4): the memory block's fixed token budget, and how long a chat must be quiet before the
    // extraction job reads it. MEMORY_JOBS=false stops the background jobs (tests start them by hand).
    memoryBudget: int(env, 'MEMORY_BUDGET', 500, { min: 50, max: 4000 }),
    memoryIdleMinutes: int(env, 'MEMORY_IDLE_MINUTES', 10, { max: 1440 }),
    memoryJobs: bool(env, 'MEMORY_JOBS', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    // P4.3: the job scheduler (reminders, scheduled runs, background indexing). Off in tests and in the eval's
    // own test backend; tests drive it with tick().
    jobs: bool(env, 'JOBS', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    jobsPollSeconds: int(env, 'JOBS_POLL_SECONDS', 30),
    evalPort: int(env, 'EVAL_PORT', 3003),
    // P5.1: speech to text (whisper.cpp server on the CPU). The backend starts it with the first voice request and stops it after
    // STT_IDLE_MINUTES, on a free port it picks itself (voice/stt.js). STT_URL: only for a server you started yourself; it is then never stopped by us.
    sttUrl: str(env, 'STT_URL', '') ? loopbackUrl(env, 'STT_URL', '') : null,
    sttBin: str(env, 'STT_BIN', 'D:\\whisper\\Release\\whisper-server.exe'),
    sttModel: str(env, 'STT_MODEL', 'D:\\whisper\\models\\ggml-base.en.bin'),
    sttThreads: int(env, 'STT_THREADS', 8, { max: 64 }),
    sttIdleMinutes: int(env, 'STT_IDLE_MINUTES', 10, { max: 1440 }),
    sttAutostart: bool(env, 'STT_AUTOSTART', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    // P5.2 voice out (Kokoro-82M, q8, CPU, worker thread). The model is read from ttsCacheDir only; `npm run tts:fetch` puts it there once.
    tts: bool(env, 'TTS', true),
    earDir: str(env, 'EAR_DIR', 'D:\\sherpa'), // the model that listens for his name (only to measure his recordings; the ear itself belongs to the app)
    ttsVoice: ttsVoice(env),
    ttsSpeed: fraction(env, 'TTS_SPEED', 1, { min: 0.5, max: 2 }),
    ttsThreads: int(env, 'TTS_THREADS', 4, { max: 64 }), // measured: 2 to 4 beat the default of every core by about 20% on this laptop
    ttsCacheDir,
    ttsModelFile: path.join(ttsCacheDir, ...TTS_MODEL_ID.split('/'), 'onnx', 'model_quantized.onnx'),
    ttsIdleMinutes: int(env, 'TTS_IDLE_MINUTES', 10, { max: 1440 }),
    // P4.4: workspace indexing. Limits per workspace; the watcher (fs.watch) asks for an incremental pass 5 s after the last change.
    workspaceMaxFiles: int(env, 'WORKSPACE_MAX_FILES', 5000, { min: 10, max: 100000 }),
    workspaceMaxChunks: int(env, 'WORKSPACE_MAX_CHUNKS', 20000, { min: 100, max: 500000 }),
    // P5.6: Windows actions (open_path, open_app, list_windows, clipboard, media_key, notify, screenshot), all through fixed PowerShell templates.
    // APP_ALLOWLIST "Notepad=C:\\Windows\\System32\\notepad.exe;VS Code=C:\\...\\Code.exe" (unset: Notepad and VS Code if they are installed);
    // OPEN_FOLDERS: the folders open_path may open (unset: the WORKSPACES); BLOCKED_DOMAINS: more banking or payment sites the agent never visits.
    hostActions: bool(env, 'HOST_ACTIONS', process.platform === 'win32' && (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    // the pages of a finished Office file are looked at with his Office; a test may have that alone, with every other hand on his PC off
    officeCheck: bool(env, 'OFFICE_CHECK', bool(env, 'HOST_ACTIONS', process.platform === 'win32' && (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test')),
    appAllowlist: raw(env, 'APP_ALLOWLIST'),
    openFolders: pathList(env, 'OPEN_FOLDERS'),
    blockedDomains: parseBlockedDomains(raw(env, 'BLOCKED_DOMAINS')),
    // P5.5: the briefing (30 8 * * 1-5) and the monitor pass (every 5 minutes) are created once, the first time the backend starts with jobs on
    // (delete them in the Jobs tab and they stay deleted). MONITOR_DISKS and WATCH_FOLDERS are ';' lists of absolute paths.
    defaultJobs: bool(env, 'DEFAULT_JOBS', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    monitorDisks: pathList(env, 'MONITOR_DISKS'),
    watchFolders: pathList(env, 'WATCH_FOLDERS'),
    workspaceWatch: bool(env, 'WORKSPACE_WATCH', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    workspaceDebounceMs: int(env, 'WORKSPACE_DEBOUNCE_MS', 5000, { min: 100, max: 600000 }),
    // P3.6: the permission policy (book 8.4.1). Re-read on change; a bad edit keeps the previous policy.
    policyFile: path.resolve(str(env, 'POLICY_FILE', DEFAULT_POLICY_FILE)),
    // P4.5: tool servers (browser, filesystem), see src/tools/mcpClient.js. MCP=false: none is ever started.
    mcp: bool(env, 'MCP', (env.NODE_ENV ?? process.env.NODE_ENV) !== 'test'),
    mcpFile: path.resolve(str(env, 'MCP_FILE', DEFAULT_MCP_FILE)),
    // P3.8: the agent sandbox (tools/agent-sandbox/). A workspace at \\wsl.localhost\<WSL_DISTRO>\... runs its shell
    // commands and checks there as WSL_USER; its branches come from and go back to AGENT_SOURCE_REPO.
    wslDistro: str(env, 'WSL_DISTRO', 'LocalLLM-Agent'),
    wslUser: str(env, 'WSL_USER', 'agent'),
    // The one Windows folder the sandbox sees, and where it appears inside Linux (tools/agent-sandbox/setup.ps1).
    agentWsWindows: str(env, 'AGENT_WS_WINDOWS', 'E:\\AgentWS'),
    agentWsLinux: str(env, 'AGENT_WS_LINUX', '/home/agent/ws'),
    sourceDir: env.JARVIS_SOURCE_DIR ? path.resolve(env.JARVIS_SOURCE_DIR) : null, // set by the packed app, which runs a copy of this backend
    agentSourceRepo: path.resolve(str(env, 'AGENT_SOURCE_REPO', str(env, 'JARVIS_SOURCE_DIR', DEFAULT_REPO))),
    // The book says main; here main only holds real-world-tested code and is far behind, so the agent starts from
    // the branch where the work happens. Agent branches never touch main.
    agentBaseBranch: str(env, 'AGENT_BASE_BRANCH', 'testing-building'),
  };
  return Object.freeze(cfg);
}

// Everything safe to log: the token is replaced by its length.
export function redactedSummary(cfg) {
  return { ...cfg, apiToken: `set (${cfg.apiToken.length} chars)` };
}
