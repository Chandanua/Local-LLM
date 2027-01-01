// The whole app for tests about what leaves the laptop: made-up brains outside (w.sent holds every request they got), a stub model at home, DATA_DIR under %TEMP%, no box.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { createApp } from '../../app.js';
import { sseEvents } from '../../eval/sse.mjs';
import { loadConfig } from '../../src/config/index.js';
import { startStubOllama, toolCall } from '../stubOllama.js';
export { fs, http, os, path, request, toolCall, sseEvents };
export const TOKEN = 'test-token-review-0123456789abcdef-xyz';
export const line = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
export const calls = (...list) => `${line({ tool_calls: list.map(([name, args], index) => ({ index, id: `c${index}`, function: { name, arguments: JSON.stringify(args) } })) })}${line({}, 'tool_calls')}data: [DONE]\n\n`;
export const text = (t) => `${line({ content: t })}${line({}, 'stop')}data: [DONE]\n\n`;
export const FINISH = { status: 'done', summary: 'Looked.', changed_files: [], evidence: [], verification: 'none' };
export async function world(label) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `llm-${label}-`));
  const stub = await startStubOllama();
  const w = { base, stub, sent: [], answers: [], apps: [], n: 0 };
  w.omni = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', async () => { w.sent.push(b); let a = w.answers.shift(); if (typeof a === 'function') a = await a(b); res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(a ?? text('big answer')); }); });
  await new Promise((r) => { w.omni.listen(0, '127.0.0.1', r); });
  w.make = (deps = {}, env = {}) => {
    w.n += 1;
    const app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${w.n}`), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${w.omni.address().port}`, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false', ...env }), { omniKey: 'k', boxFor: () => null, ...deps });
    w.apps.push(app); w.app = app; w.sent.length = 0; w.answers.length = 0; stub.state.agentScript.length = 0; stub.state.chatScript.length = 0; stub.requests.length = 0;
    return app;
  };
  w.as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
  w.get = (p) => w.as(request(w.app).get(p));
  w.post = (p, b) => w.as(request(w.app).post(p)).send(b);
  w.call = (how, p, b) => w.as(request(w.app)[how](p)).send(b);
  w.brain = (body) => w.as(request(w.app).put('/api/settings/brain')).send(body);
  w.serious = () => w.as(request(w.app).put('/api/settings/character')).send({ level: 'serious' }); // no joke behind the sentence a test compares
  w.newChat = async () => (await w.post('/api/chats', {})).body.id;
  w.chat = async (chatId, message, more = {}) => { const events = sseEvents((await w.post('/api/chat', { message, chatId, ...more }).buffer(true)).text); const of = (e) => events.find((x) => x.event === e)?.data; return { meta: of('meta'), done: of('done'), error: of('error'), events }; };
  // the same, every event as it comes: on(event, data) may answer a question of his
  w.live = (chatId, message, on) => new Promise((resolve, reject) => {
    const events = []; const srv = w.app.listen(0, '127.0.0.1', () => {
      const req = http.request({ host: '127.0.0.1', port: srv.address().port, path: '/api/chat', method: 'POST', headers: { Host: 'localhost:3994', Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' } }, (res) => {
        let text = ''; res.on('data', (d) => { text += d; const parts = text.split('\n\n'); text = parts.pop(); for (const e of parts.flatMap((p) => sseEvents(`${p}\n\n`))) { events.push(e); on?.(e.event, e.data); } });
        res.on('end', () => { srv.close(); const of = (e) => events.find((x) => x.event === e)?.data; resolve({ meta: of('meta'), done: of('done'), error: of('error'), events }); });
      });
      req.on('error', reject); req.end(JSON.stringify({ message, chatId }));
    });
  });
  w.contents = () => w.sent.map((b) => JSON.parse(b).messages.map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}`));
  w.close = async () => { for (const a of w.apps) await a.locals.shutdown(); await stub.close(); w.omni.closeAllConnections(); await new Promise((r) => { w.omni.close(r); }); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); };
  return w;
}
export const has = (w, needle) => w.sent.some((b) => b.includes(needle));
