// P1.4 checks. Starts and stops its own TEST backend (port 3002, throwaway DATA_DIR). It also stops and
// restarts the ollama-local container. Usage: node backend/eval/p1-4-checks.mjs
// First draft by the local worker (qwen3.5:4b); rewritten by Claude (crashing import, const reassigned,
// double-encoded body, wrong App.jsx path, Docker restart not in finally).
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { call as request, check, done, sleep, startBackend } from './lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-test-p14-'));
const backend = await startBackend({ env: { DATA_DIR: dataDir } });
process.on('exit', () => { try { process.kill(backend.pid); } catch { /* already gone */ } });
const call = (pathname, options = {}) => request(pathname, { ...options, base: backend.base });

// 1-2: the persona actually used is reported back
const review = await call('/api/chat', { method: 'POST', body: { message: 'review: let x = 1', mode: 'code_reviewer' } });
check('mode code_reviewer is used', review.status === 200 && review.json?.mode === 'code_reviewer', `status=${review.status} mode=${review.json?.mode}`);

// Changed by P2.5: an unknown persona is refused instead of being replaced by dev_buddy.
const odd = await call('/api/chat', { method: 'POST', body: { message: 'say ok', mode: 'nonsense' } });
check('unknown mode -> 400 BAD_REQUEST', odd.status === 400 && odd.json?.error?.code === 'BAD_REQUEST', `status=${odd.status} code=${odd.json?.error?.code}`);

const proto = await call('/api/chat', { method: 'POST', body: { message: 'say ok', mode: 'constructor' } });
check('mode "constructor" -> 400 BAD_REQUEST', proto.status === 400 && proto.json?.error?.code === 'BAD_REQUEST', `status=${proto.status} code=${proto.json?.error?.code}`);

// 3: one error shape
const missing = await call(`/api/chats/${randomUUID()}`);
check('unknown chat -> 404 with error.code and error.requestId',
  missing.status === 404 && Boolean(missing.json?.error?.code) && Boolean(missing.json?.error?.requestId),
  `status=${missing.status} body=${missing.text.slice(0, 80)}`);

// 4: only the user's own Delete remains in the app
const app = readFileSync(path.join(here, '..', '..', 'frontend', 'src', 'App.jsx'), 'utf8');
const deletes = (app.match(/method:\s*'DELETE'/g) || []).length;
check("App.jsx has exactly one DELETE request (the user's)", deletes === 1, `count=${deletes}`);

// 5: Ollama stopped
try {
  execFileSync('docker', ['stop', 'ollama-local'], { stdio: 'pipe' });
  const down = await call('/api/chat', { method: 'POST', body: { message: 'hi' } });
  check('Ollama stopped: chat -> error event OLLAMA_DOWN', down.status === 200 && down.json?.error?.code === 'OLLAMA_DOWN', `status=${down.status} code=${down.json?.error?.code}`);
  const health = await call('/api/health');
  check('Ollama stopped: health reports reachable false', health.status === 200 && health.json?.ollama?.reachable === false, `status=${health.status}`);
} finally {
  execFileSync('docker', ['start', 'ollama-local'], { stdio: 'pipe' });
}

let restored = false;
for (let i = 0; i < 60 && !restored; i += 1) {
  const health = await call('/api/health');
  restored = health.json?.ollama?.reachable === true;
  if (!restored) await sleep(2000);
}
check('Ollama restored', restored);

await backend.stop();
done();
