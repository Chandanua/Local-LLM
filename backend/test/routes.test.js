import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { sseEvents } from '../eval/sse.mjs';
import { startStubOllama } from './stubOllama.js';

const TOKEN = 't'.repeat(40);
const HOST = '127.0.0.1:3999'; // the test config's port, so this Host is on the allowlist

let stub;
let dataDir;
let app;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  stub = await startStubOllama();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-routes-'));
  app = createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: '3999', DATA_DIR: dataDir, OLLAMA_HOST: stub.url,
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed',
  }));
});

afterAll(async () => {
  await app.locals.shutdown();
  await stub.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
const newChat = async () => (await as(request(app).post('/api/chats'))).body;
const send = (body) => as(request(app).post('/api/chat')).send(body);
const read = (id) => JSON.parse(fs.readFileSync(path.join(dataDir, 'chats', `${id}.json`), 'utf8'));

describe('security gate', () => {
  it('401 without the token', async () => {
    const res = await request(app).get('/api/chats').set('Host', HOST);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('403 for a foreign Origin or Host', async () => {
    expect((await as(request(app).get('/api/chats')).set('Origin', 'https://evil.example')).status).toBe(403);
    expect((await as(request(app).get('/api/chats')).set('Host', 'evil.example:3999')).status).toBe(403);
  });

  it('400 for a chat id that is not a UUID', async () => {
    const res = await as(request(app).get('/api/chats/..%2Fmemory%2Fprofile'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('routes with a stub Ollama', () => {
  it('health reports the models', async () => {
    const res = await as(request(app).get('/api/health'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, ollama: { reachable: true }, chatModel: { present: true } });
  });

  it('chat streams meta, tokens and done, and saves both messages once', async () => {
    const chat = await newChat();
    const res = await send({ chatId: chat.id, message: 'hello there', mode: 'mentor' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/event-stream/);
    const events = sseEvents(res.text);
    expect(events.map((e) => e.event)).toEqual(['meta', 'token', 'token', 'done']);
    expect(events[0].data).toMatchObject({ chatId: chat.id, model: 'test-model', mode: 'mentor', sources: [] });
    expect(events.at(-1).data.usage).toMatchObject({ in: 40, out: 2, finishReason: 'stop', tokPerSec: 20 });

    const saved = read(chat.id);
    expect(saved.messages.map((m) => [m.role, m.content])).toEqual([['user', 'hello there'], ['assistant', 'stub reply']]);
    expect(saved.messages[0].id).toBe(events[0].data.userMessageId);
    expect(saved.messages[1]).toMatchObject({ id: events.at(-1).data.messageId, meta: { usage: { in: 40 } } });
    expect(stub.requests.findLast((r) => r.path === '/api/chat').body).toMatchObject({ stream: true });
  });

  it('a failing model gives an error event and keeps the user message', async () => {
    const chat = await newChat();
    const events = sseEvents((await send({ chatId: chat.id, message: 'BROKEN please' })).text);
    expect(events.map((e) => e.event)).toEqual(['meta', 'error']);
    expect(events[1].data).toMatchObject({ code: 'UPSTREAM' });
    expect(events[1].data.requestId).toBeTruthy();
    expect(read(chat.id).messages).toHaveLength(1);
    expect(read(chat.id).messages[0].meta).toEqual({ failed: true, errorCode: 'UPSTREAM' });
  });

  it('bad input is still a plain JSON error', async () => {
    const res = await send({ chatId: '3f2b8c1e-9a4d-4e7b-8c2a-1d5f6a7b8c9d', message: 'hi' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('closing the connection stops the model and saves the partial answer', async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address();
    // http.request rather than fetch, because the Host header has to match the allowlist.
    const chat = await newChat();
    await new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1', port, path: '/api/chat', method: 'POST',
        headers: { Host: HOST, Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      }, (res) => {
        let text = '';
        res.on('data', (d) => {
          text += d;
          if (text.split('event: token').length > 3) { req.destroy(); resolve(); }
        });
      });
      req.on('error', reject);
      req.end(JSON.stringify({ chatId: chat.id, message: 'SLOW one' }));
    });
    await vi.waitFor(() => expect(read(chat.id).messages).toHaveLength(2), { timeout: 3000 });
    const reply = read(chat.id).messages[1];
    expect(reply.content.startsWith('tick ')).toBe(true);
    expect(reply.meta.flags).toEqual({ stopped: true });
    await vi.waitFor(() => expect(stub.requests.findLast((r) => r.path === '/api/chat').aborted).toBe(true), { timeout: 3000 });
    server.close();
  });
});
