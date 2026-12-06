// P1.1 security checks against a running backend. Usage: node backend/eval/security-checks.mjs
// Reads API_TOKEN from the environment or backend/.env (never prints it). Exit code 1 if any check fails.
// First draft by the local worker (qwen3.5:4b); fixed and completed by Claude (5 bugs in the draft).
import http from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.API_BASE || 'http://127.0.0.1:3001').replace(/\/+$/, '');
function loadToken() {
  if (process.env.API_TOKEN) return process.env.API_TOKEN;
  const envFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env');
  const m = readFileSync(envFile, 'utf8').match(/^API_TOKEN=(.+)$/m);
  return m ? m[1].trim() : '';
}
const token = loadToken();
if (!token) { console.error('API_TOKEN not found'); process.exit(1); }
const auth = { Authorization: `Bearer ${token}` };

async function call(pathname, { method = 'GET', headers = {}, body } = {}) {
  try {
    const res = await fetch(BASE + pathname, { method, headers, body });
    return { status: res.status, text: await res.text() };
  } catch (e) {
    return { status: 0, text: String(e.message) };
  }
}

function rawGet(pathname, headers) { // fetch cannot override Host, so use node:http
  return new Promise((resolve) => {
    const req = http.request(BASE + pathname, { method: 'GET', headers }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, text: data }));
    });
    req.on('error', (e) => resolve({ status: 0, text: String(e.message) }));
    req.end();
  });
}

const isJsonArray = (t) => { try { return Array.isArray(JSON.parse(t)); } catch { return false; } };
const hasErrorCode = (t) => { try { const j = JSON.parse(t); return typeof j?.error?.code === 'string'; } catch { return false; } };

const checks = [
  ['no token -> 401', async () => (await call('/api/chats')).status === 401],
  ['token -> 200 JSON array', async () => { const r = await call('/api/chats', { headers: auth }); return r.status === 200 && isJsonArray(r.text); }],
  ['bad origin -> 403', async () => (await call('/api/chats', { headers: { ...auth, Origin: 'https://evil.example' } })).status === 403],
  ['good origin -> 200', async () => (await call('/api/chats', { headers: { ...auth, Origin: 'http://localhost:5173' } })).status === 200],
  ['path traversal -> 400', async () => (await call('/api/chats/..%2Fmemory%2Fprofile', { headers: auth })).status === 400],
  ['bad JSON -> 400 JSON error', async () => {
    const r = await call('/api/chat', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: '{bad' });
    return r.status === 400 && hasErrorCode(r.text);
  }],
  ['bad cookie -> 200 (no crash)', async () => (await call('/api/chats', { headers: { ...auth, Cookie: 'x=%E0' } })).status === 200],
  ['still alive after bad cookie', async () => (await call('/api/chats', { headers: auth })).status === 200],
  ['old route /chats -> 404', async () => (await call('/chats', { headers: auth })).status === 404],
  ['bad host -> 403', async () => (await rawGet('/api/chats', { ...auth, Host: 'evil.example:3001' })).status === 403],
  ['bad chatId in /api/chat -> 400', async () => (await call('/api/chat', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'hi', chatId: '../memory/profile' }) })).status === 400],
  ['upload without chatId -> 400', async () => {
    const fd = new FormData();
    fd.append('files', new Blob(['hello']), 'a.txt');
    return (await call('/api/upload', { method: 'POST', headers: auth, body: fd })).status === 400;
  }],
];

let passed = 0;
for (const [name, fn] of checks) {
  const ok = await fn();
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
}
console.log(`${passed}/${checks.length} passed`);
process.exit(passed === checks.length ? 0 : 1);
