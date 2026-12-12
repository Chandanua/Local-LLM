// Book 3.5 Demo M1 (it runs and streams) and Demo M2 (it answers from my files with citations), as one script.
// Runs against its own TEST backend on 3002 with a temporary DATA_DIR, never the live app on 3001.
// The UI step of M1 (Stop ends generation within a second) is part of the owner's browser check.
// Usage: node backend/eval/demo-m1-m2.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authHeaders, call, check, done, startBackend } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const dataDir = mkdtempSync(path.join(os.tmpdir(), 'llm-demo-m1m2-'));
const env = { DATA_DIR: dataDir };
let backend = await startBackend({ env });
const api = (pathname, options = {}) => call(pathname, { ...options, base: backend.base, timeoutMs: 300000 });

// Reads the SSE stream itself, so the arrival time of each token event is known.
async function streamTimes(body) {
  const t0 = Date.now();
  const res = await fetch(`${backend.base}/api/chat`, {
    method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const tokens = [];
  let final = null;
  for (;;) {
    const { value, done: end } = await reader.read();
    if (end) break;
    buffer += decoder.decode(value, { stream: true });
    let i;
    while ((i = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      const event = frame.match(/^event: (.*)$/m)?.[1];
      const data = frame.match(/^data: (.*)$/m)?.[1];
      if (event === 'token') tokens.push(Date.now() - t0);
      if (event === 'done') final = JSON.parse(data);
    }
  }
  return { tokens, final, status: res.status };
}

try {
  // ---- Demo M1 ----
  const health = await api('/api/health');
  check('M1 health with token: Ollama reachable, both models present', health.status === 200 && health.json?.ollama?.reachable
    && health.json?.chatModel?.present && health.json?.embedModel?.present, health.text.slice(0, 200));
  const anon = await fetch(`${backend.base}/api/health`);
  check('M1 health without token: 401', anon.status === 401, String(anon.status));
  const listening = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split('\n').filter((l) => /:3002\s/.test(l) && /LISTENING/.test(l));
  check('M1 the port listens on 127.0.0.1 only', listening.length > 0 && listening.every((l) => /127\.0\.0\.1:3002/.test(l)), listening.join(' | '));
  // The backend warms the model up after it starts listening; measure only once that has finished (a cold load
  // from disk after an Ollama restart took 7.6 s on 2026-12-13 and is not what M1 measures).
  for (let i = 0; i < 120 && !/warm-up of .*: HTTP/.test(backend.log()); i += 1) await new Promise((r) => setTimeout(r, 500));
  let chat;
  const runs = [];
  for (let i = 0; i < 3; i += 1) {
    chat = (await api('/api/chats', { method: 'POST' })).json.id;
    runs.push(await streamTimes({ chatId: chat, message: 'Count from 1 to 40, one number per line.', mode: 'dev_buddy' }));
  }
  const firsts = runs.map((r) => r.tokens[0]).sort((x, y) => x - y);
  const s = runs[0];
  const spread = s.tokens.length > 1 ? s.tokens.at(-1) - s.tokens[0] : 0;
  console.log(`      first token ${firsts.join(' / ')} ms (median ${firsts[1]}); run 1: ${s.tokens.length} token events over ${spread} ms, finish ${s.final?.usage?.finishReason}`);
  check('M1 tokens arrive progressively (spread over time, not one block)', runs.every((r) => r.tokens.length > 10 && r.tokens.at(-1) - r.tokens[0] > 500));
  check('M1 first token: median under 1 s (goal), none over 3 s', firsts[1] < 1000 && firsts[2] < 3000, firsts.join(' / '));
  check('M1 final event with usage and finishReason stop (3 of 3)', runs.every((r) => r.final?.usage?.finishReason === 'stop' && r.final.usage.out > 0));
  const ps = execFileSync('docker', ['exec', 'ollama-local', 'ollama', 'ps'], { encoding: 'utf8' });
  const chatLine = ps.split('\n').find((l) => l.startsWith('qwen3.5:4b')) ?? '';
  console.log(`      ollama ps: ${chatLine.replace(/\s+/g, ' ').trim()}`);
  check('M1 ollama ps: chat model 100% GPU', /100% GPU/.test(chatLine), chatLine);

  // ---- Demo M2 ----
  const form = new FormData();
  form.append('chatId', chat);
  form.append('files', new Blob([readFileSync(path.join(HERE, 'fixtures', 'auth-flow.pdf'))]), 'auth-flow.pdf');
  const up = await api('/api/upload', { method: 'POST', body: form });
  const f = up.json?.files?.[0];
  check('M2 upload: auth-flow.pdf indexed with chunks > 0', f?.status === 'indexed' && f.chunks > 0, up.text.slice(0, 200));
  const q = { chatId: chat, message: 'Where is the login token validated, according to my files?', mode: 'dev_buddy' };
  const a = (await api('/api/chat', { method: 'POST', body: q })).json;
  console.log(`      answer: ${String(a.reply).replace(/\s+/g, ' ').slice(0, 200)}`);
  console.log(`      sources: ${(a.sources ?? []).map((x) => x.label).join(', ')}`);
  check('M2 sources carry page labels (auth-flow.pdf p.N), not "chunk 3"', a.sources?.length > 0 && a.sources.every((x) => /auth-flow\.pdf p\.\d/.test(x.label)));
  check('M2 the answer cites the PDF with a page', /\[auth-flow\.pdf p\.\d/.test(a.reply ?? ''), String(a.reply).slice(0, 160));
  const code = (await api('/api/chat', { method: 'POST', body: { chatId: chat, message: 'Write a Python function that reverses a string.', mode: 'dev_buddy' } })).json;
  check('M2 unrelated question: normal code answer, no citations, no canned refusal',
    /def \w+\(/.test(code.reply ?? '') && code.sources?.length === 0 && !/enough reliable information/i.test(code.reply ?? ''));

  await backend.stop();
  backend = await startBackend({ env });
  const listed = await api(`/api/documents?chatId=${chat}`);
  check('M2 a backend restart keeps the index', listed.json?.files?.[0]?.name === 'auth-flow.pdf');
  const del = await api(`/api/chats/${chat}`, { method: 'DELETE' });
  check('M2 deleting the chat leaves no chunks behind', del.status === 204 && !existsSync(path.join(dataDir, 'index', `${chat}.json`)));
  console.log('      M2 eval: run "npm run eval:rag" on a test backend (P2 result: recall@5 1.000, MRR 0.909; goal 0.8)');
} finally {
  await backend.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
done();
