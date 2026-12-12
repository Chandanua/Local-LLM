// Small helpers shared by the P1 check scripts. They talk to a TEST backend (port 3002 by default).
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sseEvents, sseResult } from './sse.mjs';

export const BASE = (process.env.API_BASE || 'http://127.0.0.1:3002').replace(/\/+$/, '');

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

export const authHeaders = { Authorization: `Bearer ${token}` };

// body: plain object (sent as JSON) or FormData. Never throws; status 0 means no HTTP answer.
export async function call(pathname, { method = 'GET', body, timeoutMs = 150000, base = BASE } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = { ...authHeaders };
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  try {
    const res = await fetch(base + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    if (res.headers.get('content-type')?.includes('text/event-stream')) {
      const events = sseEvents(text);
      return { status: res.status, json: sseResult(events), text, events };
    }
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  } catch (e) {
    return { status: 0, json: null, text: String(e?.message || e) };
  }
}

let passed = 0;
let total = 0;

export function check(name, ok, detail = '') {
  total += 1;
  if (ok) passed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` (${detail})`}`);
}

export function done() {
  console.log(`${passed}/${total} passed`);
  process.exit(passed === total ? 0 : 1);
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Starts an extra backend (token and other settings come from backend/.env, env overrides them).
export async function startBackend({ port = 3002, env = {} } = {}) {
  const child = spawn(process.execPath, ['--env-file-if-exists=backend/.env', 'backend/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  for (let i = 0; i < 100 && !log.includes('Backend listening'); i += 1) {
    if (child.exitCode !== null) break;
    await sleep(100);
  }
  if (!log.includes('Backend listening')) {
    child.kill();
    throw new Error(`backend did not start on port ${port}: ${log.slice(-600)}`);
  }
  return {
    base: `http://127.0.0.1:${port}`,
    pid: child.pid,
    log: () => log,
    async stop() {
      if (child.exitCode === null) child.kill();
      await exited;
    },
  };
}

export const docker = (action) => execFileSync('docker', [action, 'ollama-local'], { stdio: 'pipe' });

export async function waitForOllama(base = BASE) {
  for (let i = 0; i < 60; i += 1) {
    const health = await call('/api/health', { base });
    if (health.json?.ollama?.reachable === true) return true;
    await sleep(2000);
  }
  return false;
}
