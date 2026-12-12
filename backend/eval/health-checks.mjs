// P1.3 health checks against a running backend. Usage: node backend/eval/health-checks.mjs
// Reads API_TOKEN from the environment or backend/.env (never prints it). Exit code 1 if any check fails.
// First draft by the local worker (qwen3.5:4b); fixed by Claude (unanchored token regex, no exit on missing token,
// six repeated health calls replaced by one shared call, no timeout on the warm-up request).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.API_BASE || 'http://127.0.0.1:3001').replace(/\/+$/, '');

function loadToken() {
  if (process.env.API_TOKEN) return process.env.API_TOKEN.trim();
  try {
    const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
    const m = readFileSync(envFile, 'utf8').match(/^API_TOKEN=(.+)$/m);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}
const token = loadToken();
if (!token) {
  console.error('API_TOKEN not found');
  process.exit(1);
}
const auth = { Authorization: `Bearer ${token}` };

async function call(pathname, { method = 'GET', headers = {}, body, timeoutMs = 20000 } = {}) {
  try {
    const res = await fetch(BASE + pathname, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  } catch (e) {
    return { status: 0, json: null, text: String(e?.message || e) };
  }
}

let passed = 0;
let total = 0;
function check(name, ok, detail = '') {
  total += 1;
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` (${detail})`}`);
}
const nonEmpty = (v) => typeof v === 'string' && v.trim().length > 0;

// 1-2: no token
const noTok = await call('/api/health');
check('health without token -> 401', noTok.status === 401, `got ${noTok.status}`);
check('401 body has error.code and error.requestId', typeof noTok.json?.error?.code === 'string' && nonEmpty(noTok.json?.error?.requestId));

// 3: warm-up chat so the model is loaded when we look at it (waits up to the backend's own timeout)
const warm = await call('/api/chat', {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ message: 'Say OK.' }),
  timeoutMs: 130000,
});
check('warm-up chat request -> answered', warm.status === 200 && warm.text.includes('event: done'), `got ${warm.status} ${warm.text.slice(0, 120)}`);

// 4-10: one health call, then look at its fields
const h = await call('/api/health', { headers: auth });
check('health with token -> 200', h.status === 200, `got ${h.status}`);
const j = h.json;
const field = (name, fn) => check(name, Boolean(j) && fn(j) === true, j ? '' : 'no health body');
field('health ok', (x) => x.ok);
field('ollama reachable', (x) => x.ollama?.reachable);
field('chat model present', (x) => x.chatModel?.present);
field('embed model present', (x) => x.embedModel?.present);
field('db ok', (x) => x.db?.ok);
field('chat model fully on GPU', (x) => x.chatModel?.fullyOnGpu);

// 11: error bodies carry a request id
const nope = await call('/api/nope', { headers: auth });
check('unknown route -> 404 with error.requestId', nope.status === 404 && nonEmpty(nope.json?.error?.requestId), `got ${nope.status}`);

console.log(`${passed}/${total} passed`);
process.exit(passed === total ? 0 : 1);
