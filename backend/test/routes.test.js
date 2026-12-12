import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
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

  it('chat saves both messages in the test data folder', async () => {
    const chat = (await as(request(app).post('/api/chats'))).body;
    const res = await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'hello there', mode: 'mentor' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ reply: 'stub reply', mode: 'mentor' });
    const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'chats', `${chat.id}.json`), 'utf8'));
    expect(saved.messages.map((m) => [m.role, m.content])).toEqual([['user', 'hello there'], ['assistant', 'stub reply']]);
    expect(stub.requests.find((r) => r.path === '/api/chat').body.messages.at(-1)).toEqual({ role: 'user', content: 'hello there' });
  });
});
