// Free-worker gateway: send one job to a local Ollama model or an OmniRoute free cloud model.
// The brain (Claude) uses this to delegate drafts. Workers only return text; the brain checks every answer.
//
// Usage:
//   node tools/worker.mjs --to local       --in job.txt --out draft.txt [--code] [--max 800] [--ctx 8192]
//   node tools/worker.mjs --to local-coder --prompt "..."
//   node tools/worker.mjs --to free-auto   --prompt "plain-text general question"   (cloud: NO code, NO secrets)
//   node tools/worker.mjs --to gemini      --in question.txt
//   node tools/worker.mjs --list-cloud     (list OmniRoute models)
// Cloud key: env OMNIROUTE_API_KEY (falls back to the Windows user variable). Never printed.
// Every call is logged (metadata only, no content) to docs/worker-log.csv.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OLLAMA = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const OMNI = process.env.OMNIROUTE_URL || 'http://127.0.0.1:20128/v1';
const LOG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'worker-log.csv');
const TARGETS = {
  local: { kind: 'ollama', model: 'qwen3.5:4b' },
  'local-coder': { kind: 'ollama', model: 'qwen2.5-coder:7b' },
  'free-auto': { kind: 'cloud', model: 'auto/coding:free' },
  gemini: { kind: 'cloud', model: 'gemini/gemini-3-flash-preview' },
};

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
}

function cloudKey() {
  if (process.env.OMNIROUTE_API_KEY) return process.env.OMNIROUTE_API_KEY;
  try {
    return execSync(`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('OMNIROUTE_API_KEY','User')"`,
      { encoding: 'utf8' }).trim();
  } catch { return ''; }
}

// Cloud privacy gate: cloud workers get plain text only - never code, keys, IPs or SSH details.
const SECRET = /(sk-[A-Za-z0-9-]{10,}|ghp_[A-Za-z0-9]{20,}|api[_-]?key\s*[:=]|password\s*[:=]|secret\s*[:=]|BEGIN [A-Z ]*PRIVATE KEY|ssh-(rsa|ed25519)|\b\d{1,3}(\.\d{1,3}){3}\b)/i;
const CODE = /(```|^\s*(import|export|const|let|var|function|class|def|async function|#include|require\()\b)/m;
function cloudGate(text) {
  if (SECRET.test(text)) return 'blocked: looks like a secret, key or IP address';
  if (CODE.test(text)) return 'blocked: looks like code (cloud workers get plain text only)';
  return '';
}

function log(row) {
  if (!existsSync(LOG)) writeFileSync(LOG, 'time,to,model,ok,ms,prompt_chars,answer_chars,tokens,note\n');
  appendFileSync(LOG, row.map((v) => String(v ?? '').replace(/[,\n]/g, ' ')).join(',') + '\n');
}

async function post(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body), signal: AbortSignal.timeout(300_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function callOllama(model, system, prompt, max, ctx) {
  const body = { model, stream: false, keep_alive: '10m',
    messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
    options: { num_ctx: ctx, num_predict: max, temperature: 0.2 } };
  if (model.startsWith('qwen3')) body.think = false;
  const r = await post(`${OLLAMA}/api/chat`, body);
  return { text: r.message.content, tokens: r.eval_count };
}

async function callCloud(model, system, prompt, max) {
  const key = cloudKey();
  if (!key) throw new Error('OMNIROUTE_API_KEY is not set (owner step)');
  // Cloud models often "think" first and spend hidden tokens; give them room (min 2000) or the answer comes back empty.
  const r = await post(`${OMNI}/chat/completions`, { model, max_tokens: Math.max(max, 2000), temperature: 0.2,
    messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] },
  { Authorization: `Bearer ${key}` });
  const text = r.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error(`empty answer from ${r.model || model}`);
  return { text, tokens: r.usage?.completion_tokens, model: r.model };
}

if (arg('list-cloud', false) === true) {
  const res = await fetch(`${OMNI}/models`, { headers: { Authorization: `Bearer ${cloudKey()}` } });
  if (!res.ok) { console.log(`HTTP ${res.status}`); process.exit(1); }
  const j = await res.json();
  for (const m of j.data || []) console.log(m.id);
  process.exit(0);
}

const to = arg('to', 'local');
const target = TARGETS[to];
if (!target) { console.error(`unknown --to ${to}; use ${Object.keys(TARGETS).join(', ')}`); process.exit(2); }
const model = arg('model', target.model);
const inFile = arg('in');
const prompt = inFile ? readFileSync(inFile, 'utf8') : String(arg('prompt', ''));
if (!prompt.trim()) { console.error('give --prompt or --in'); process.exit(2); }
const system = String(arg('system', 'You are a careful helper. Answer briefly and exactly what is asked. If code is requested, reply with ONE code block only.'));
const max = Number.parseInt(arg('max', '800'), 10);
const ctx = Number.parseInt(arg('ctx', '8192'), 10);
const call = () => (target.kind === 'ollama' ? callOllama(model, system, prompt, max, ctx) : callCloud(model, system, prompt, max));

const t0 = Date.now();
let note = '';
try {
  if (target.kind === 'cloud') {
    note = cloudGate(prompt);
    if (note) throw new Error(note);
  }
  let r;
  try { r = await call(); } catch (e) {
    if (String(e.message).includes('not set')) throw e;
    note = 'retried once';
    r = await call();
  }
  let out = r.text;
  if (arg('code', false) === true) {
    const m = out.match(/```[a-zA-Z]*\s*\n([\s\S]*?)```/);
    if (m) out = m[1];
  }
  const outFile = arg('out');
  if (outFile) writeFileSync(outFile, out); else process.stdout.write(out + '\n');
  log([new Date().toISOString(), to, r.model || model, true, Date.now() - t0, prompt.length, out.length, r.tokens, note]);
  console.error(`[worker] ${to} (${r.model || model}) ok in ${Date.now() - t0} ms, ${r.tokens ?? '?'} tokens${outFile ? ` -> ${outFile}` : ''}`);
} catch (e) {
  log([new Date().toISOString(), to, model, false, Date.now() - t0, prompt.length, 0, '', note || String(e.message).slice(0, 100)]);
  console.error(`[worker] ${to} FAILED: ${e.message}`);
  process.exit(1);
}
