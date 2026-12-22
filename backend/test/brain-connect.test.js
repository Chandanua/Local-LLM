// MASTER I 1B.9 through the real app: his services, his money, the one question with an amount. The desktop side (key store, key door) is the real one,
// the services are fake. At the end everything that was written or sent anywhere is searched for his keys.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeyDoor } from '../../desktop/src/lib/keydoor.mjs';
import { createKeyStore } from '../../desktop/src/lib/keys.mjs';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { fakeVault, keyFor, startFakeServices } from './fakeServices.js';
import { startStubOllama, toolCall } from './stubOllama.js';

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
const HEAD = { host: 'localhost:3994', authorization: `Bearer ${TOKEN}` };
const DESKTOP = { 'x-jarvis-desktop': '1' };
let base; let stub; let fake; let door; let keys; let app; let server; let desktop; let logs; const heard = []; // heard: every answer of the app, as text
const id = {};
const as = (r) => r.set('Host', HEAD.host).set('Authorization', HEAD.authorization);
const call = async (method, url, body, headers = {}) => { const r = await as(request(app)[method](url)).set(headers).send(body); heard.push(JSON.stringify([r.headers, r.body, r.text])); return r; };
const settings = (body) => call('put', '/api/settings/brain', body);
const view = async () => (await call('get', '/api/settings/brain')).body;
const attached = () => ({ ...door.address(), gone: [], services: keys.list().map((s) => ({ ...s, host: new URL(s.base).host })) });
const tell = (body = attached()) => call('post', '/api/desktop/brains', body, DESKTOP);

// a chat as the page has it: every event as it comes. on(event, data) may answer a question or stop.
const say = async (message, { chatId, on } = {}) => {
  const chat = chatId ?? (await call('post', '/api/chats', {})).body.id;
  const events = [];
  const raw = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/chat', method: 'POST', headers: { ...HEAD, 'content-type': 'application/json' } }, (res) => {
      let text = ''; let seen = 0;
      res.on('data', (d) => {
        text += d;
        const parts = text.slice(seen).split('\n\n'); seen = text.length - parts.at(-1).length;
        for (const p of parts.slice(0, -1)) { const e = /^event: (.*)$/m.exec(p)?.[1]; const data = /^data: (.*)$/m.exec(p)?.[1]; if (e) { events.push({ event: e, data: JSON.parse(data) }); on?.(e, JSON.parse(data), req); } }
      });
      res.on('end', () => resolve(text)); res.on('error', () => resolve(text));
    });
    req.on('error', (err) => (events.length ? resolve('') : reject(err)));
    req.end(JSON.stringify({ message, chatId: chat }));
  });
  heard.push(raw);
  let reply = '';
  for (const e of events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.text; }
  return { chatId: chat, events, reply, done: events.find((e) => e.event === 'done')?.data, asked: events.filter((e) => e.event === 'ask_money').map((e) => e.data.text) };
};
const answer = (yes) => (event, data) => { if (event === 'ask_money') call('post', `/api/brain/question/${data.id}`, { yes }); };
const paidCalls = () => fake.state.calls.filter((c) => c.method === 'POST');

beforeAll(async () => {
  logs = [];
  for (const m of ['log', 'warn', 'error']) vi.spyOn(console, m).mockImplementation((...a) => { logs.push(a.map(String).join(' ')); });
  stub = await startStubOllama();
  fake = await startFakeServices();
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-connect-'));
  desktop = path.join(base, 'Desktop'); fs.mkdirSync(desktop);
  keys = createKeyStore({ file: path.join(base, 'services.json'), vault: fakeVault() });
  for (const provider of ['openai', 'anthropic']) id[provider] = (await keys.add(keys.plan({ provider }), keyFor(provider))).service.id;
  door = createKeyDoor({ store: keys, fetch: fake.fetch });
  await door.start();
});
afterAll(async () => { await door.stop(); await fake.close(); await stub.close(); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });
let n = 0;
beforeEach(async () => {
  stub.state.agentScript.length = 0; stub.state.chatScript.length = 0; stub.state.plan = null; fake.state.calls.length = 0; fake.state.answers.length = 0; n += 1;
  app = createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${n}`), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: 'http://127.0.0.1:9',
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
  }), { omniKey: '', knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) });
  server = app.listen(0, '127.0.0.1');
  await call('put', '/api/settings/character', { level: 'serious' });
  return async () => { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); await app.locals.shutdown(); };
});
const online = async (provider, limit = 500) => { await tell(); await settings({ cloud: true, mode: 'online', first: id[provider], limit, rate: 100 }); };

describe('the line from the desktop app', () => {
  it('only the desktop app may say what is connected, and a key would be ignored', async () => {
    for (const headers of [{}, { ...DESKTOP, origin: 'http://localhost:5173' }, { ...DESKTOP, 'sec-fetch-site': 'same-origin' }]) expect((await call('post', '/api/desktop/brains', attached(), headers)).status).toBe(403);
    expect((await call('post', '/api/desktop/brains', { port: 1 }, DESKTOP)).status).toBe(400);
    expect((await view()).layer3).toMatchObject({ desktop: false, services: [], money: { limit: 0, spent: 0 } });
    expect((await tell({ ...attached(), services: attached().services.map((s) => ({ ...s, key: keyFor('openai') })) })).status).toBe(204);
    expect((await view()).layer3).toMatchObject({ desktop: true, services: [{ id: id.openai, name: 'OpenAI', last4: keyFor('openai').slice(-4), problem: 'Your money limit is ₹0, so it cannot answer yet.' }, { id: id.anthropic, name: 'Anthropic' }] });
  });
  it('the desktop app is gone: so are the services', async () => {
    const line = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/desktop/capture/stream', headers: { ...HEAD, ...DESKTOP } });
    line.on('error', () => {});
    await new Promise((r) => { line.on('response', (res) => { res.once('data', r); }); line.end(); });
    await tell();
    expect((await view()).layer3.services).toHaveLength(2);
    line.destroy();
    await vi.waitFor(async () => expect((await view()).layer3).toMatchObject({ desktop: false, services: [] }));
  });
});

describe('Settings, Brain, layer 3', () => {
  beforeEach(() => tell());
  it('limit, rate and the first brain take only what makes sense', async () => {
    for (const bad of [{ limit: -1 }, { limit: '200' }, { limit: 1e9 }, { limit: null }, { rate: 0 }, { rate: 5000 }, { first: 'svc-000000000000' }, { first: 'auto/best' }]) expect((await settings(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await settings({ limit: 200, rate: 96, first: id.openai })).body).toMatchObject({ first: id.openai, layer3: { money: { limit: 200, rate: 96, left: 200 } } });
    expect((await settings({ first: null })).body.first).toBeNull();
  });
  it('the model, what it is for, its price, the list of models, the test', async () => {
    const url = `/api/brain/services/${id.openai}`;
    expect((await call('patch', url, { model: 'gpt-6-luna', for: ['study'], price: { in: 0.2, out: 1 } })).body.layer3.services[0]).toMatchObject({ model: 'gpt-6-luna', for: ['study'], price: { in: 0.2, out: 1, his: true } });
    expect((await call('patch', url, { for: ['nonsense'] })).status).toBe(400);
    expect((await call('patch', '/api/brain/services/svc-000000000000', { on: false })).status).toBe(404);
    expect((await call('get', `${url}/models`)).body.models.map((m) => m.id)).toContain('gpt-6-luna');
    expect((await call('post', `${url}/test`)).body).toMatchObject({ ok: true, cost: 0, text: expect.stringContaining('limit is ₹0') });
    expect(paidCalls()).toHaveLength(0);
    await settings({ limit: 200 });
    const paid = (await call('post', `${url}/test`)).body;
    expect(paid).toMatchObject({ ok: true, text: expect.stringMatching(/^GPT-6 Luna answered/) });
    expect(paid.money.spent).toBeCloseTo(paid.cost, 4);
    fake.state.keys.openai = 'x';
    expect((await call('get', `${url}/models`)).body.error.message).toBe('The service does not accept this key.');
    fake.state.keys.openai = keyFor('openai');
  });
});

describe('a plain answer from his service', () => {
  it('costs what it says it cost: in the answer, in the saved chat, in the month', async () => {
    await online('anthropic');
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'hello from anthropic', done: { brain: { id: id.anthropic, name: 'Claude Opus 5.6', layer: 3, cost: 0.6 } }, asked: [] });
    expect(r.events.filter((e) => e.event === 'brain')).toEqual([{ event: 'brain', data: { id: id.anthropic, name: 'Claude Opus 5.6', layer: 3 } }]);
    const saved = (await call('get', `/api/chats/${r.chatId}`)).body.messages.at(-1);
    expect(saved.meta.brain).toEqual({ id: id.anthropic, name: 'Claude Opus 5.6', layer: 3, cost: 0.6 });
    expect((await view()).layer3.money).toMatchObject({ spent: 0.6, left: 499.4 });
    expect((await call('get', `/api/brain/sent/${r.done.sentRef}`)).body.sent[0]).toMatchObject({ name: 'Claude Opus 5.6' });
  });
  it('before his one yes, with limit ₹0, or in Smart: his service is not asked', async () => {
    await tell(); await settings({ mode: 'online', first: id.openai, limit: 500 });
    const first = await say('Hello there');
    expect(first).toMatchObject({ reply: 'stub reply', done: { brain: { id: 'local' } } });
    expect(first.events.find((e) => e.event === 'meta').data.askBrain).toBe(true); // the one card
    await settings({ cloud: true, limit: 0 });
    expect((await say('Hello there')).done.brain.id).toBe('local');
    await settings({ mode: 'smart', limit: 500 });
    expect((await say('Hello there')).done.brain.id).toBe('local');
    expect(paidCalls()).toHaveLength(0);
  });
  const LONG = `Please check this story for mistakes. ${'The rain fell on the town and nobody had an umbrella. '.repeat(700)}`; // about 10000 tokens: 4 rupees to read, 2 to answer
  it('expected above 5 rupees: one question with the amount; Yes', async () => {
    await online('anthropic');
    const r = await say(LONG, { on: answer(true) });
    expect(r.asked).toEqual(['Ask Claude Opus 5.6 for this? About ₹6, at most ₹20.']);
    expect(r.events.find((e) => e.event === 'ask_money_done').data).toMatchObject({ yes: true });
    expect(r).toMatchObject({ reply: 'hello from anthropic', done: { brain: { layer: 3 } } });
  });
  it('No: nothing is spent, somebody else answers', async () => {
    await online('anthropic'); await call('patch', `/api/brain/services/${id.openai}`, { on: false });
    const r = await say(LONG, { on: answer(false) });
    expect(r.asked).toHaveLength(1);
    expect(r).toMatchObject({ reply: 'stub reply', done: { brain: { id: 'local' } } });
    expect(r.done.brain.cost).toBeUndefined();
    expect((await view()).layer3.money.spent).toBe(0);
  });
  it('he presses Stop instead of answering: that is a No, and an old question cannot be answered', async () => {
    await online('anthropic');
    let question;
    await say(LONG, { on: (event, data, req) => { if (event === 'ask_money') { question = data.id; setTimeout(() => req.destroy(), 20); } } });
    await vi.waitFor(async () => expect((await call('post', `/api/brain/question/${question}`, { yes: true })).status).toBe(404));
    expect((await call('post', `/api/brain/question/${question}`, { yes: 'sure' })).status).toBe(400);
    expect(paidCalls()).toHaveLength(0);
  });
  it('broke off in the middle: the laptop finishes, and the answer still shows what was paid', async () => {
    await online('anthropic'); await call('patch', `/api/brain/services/${id.openai}`, { on: false });
    fake.state.answers.push({ text: 'Half an answer that', cut: true });
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'stub reply', done: { brain: { id: 'local', cost: expect.any(Number) } } });
    expect(r.done.brain.cost).toBeGreaterThan(0);
  });
});

describe('by word', () => {
  it('"use GPT" makes it the first one; "who is thinking?" tells the truth, also about a limit of ₹0', async () => {
    await tell(); await settings({ cloud: true, limit: 200 });
    const r = await say('use GPT');
    expect(r.reply).toBe('ChatGPT thinks first now. Your money limit still counts.');
    expect(await view()).toMatchObject({ mode: 'online', first: id.openai });
    expect((await say('who is thinking?')).reply).toMatch(/^ChatGPT, the service you connected\. Then the free brains, then Ollama\./);
    await settings({ limit: 0 });
    expect((await say('who is thinking?')).reply).toBe('Ollama. ChatGPT would be first, but: Your money limit is ₹0, so it cannot answer yet.');
    expect((await say('use Claude')).reply).toBe('Claude is first now, but: Your money limit is ₹0, so it cannot answer yet. Until then the others think.');
  });
  it('"ask Claude for this" once: that one, for this message, also when it is offline otherwise', async () => {
    await tell(); await settings({ cloud: true, mode: 'offline', limit: 200 });
    const { chatId } = await say('What is a prime number?');
    const once = await say('ask Claude for this', { chatId });
    expect(once.done.brain).toMatchObject({ id: id.anthropic, cost: expect.any(Number) });
    expect((await say('And what is an even number?', { chatId })).done.brain.id).toBe('local');
    expect(paidCalls()).toHaveLength(1);
  });
  it('"go offline": from then on nothing goes to a service', async () => {
    await online('openai');
    await say('go offline');
    for (const q of ['Hello there', 'Explain in detail how the immune system tells friend from foe']) expect((await say(q)).done.brain.id).toBe('local');
    expect(fake.state.calls).toHaveLength(0);
  });
});

describe('a job', () => {
  const WISH = 'Write a text file and put it on my desktop';
  const done = (name) => ['finish', { status: 'done', summary: 'A small text.', changed_files: [name], evidence: [], verification: 'ran it' }];
  it('one question for the whole job, then his service does it; the message shows the price of all of it', async () => {
    await online('anthropic'); await call('patch', `/api/brain/services/${id.openai}`, { on: false });
    fake.state.answers.push({ calls: [['write_file', { path: 'p1.txt', content: 'hello\n' }]] }, { calls: [['save_to', { path: 'p1.txt', place: 'desktop' }]] }, { calls: [done('p1.txt')] });
    const r = await say(WISH, { on: answer(true) });
    expect(r.asked).toEqual([expect.stringMatching(/^Ask Claude Opus 5\.6 for this\? About ₹\d+, at most ₹\d+\.$/)]);
    expect(r.reply).toContain('p1.txt is on your Desktop.');
    expect(fs.readFileSync(path.join(desktop, 'p1.txt'), 'utf8')).toBe('hello\n');
    expect(r.done.brain).toMatchObject({ id: id.anthropic, layer: 3 });
    expect(paidCalls().length).toBeGreaterThanOrEqual(3);
    expect(r.done.brain.cost).toBeCloseTo((await view()).layer3.money.spent, 3);
    expect(r.done.brain.cost).toBeGreaterThan(1.7); // three calls of 0.60 at least
  });
  it('No: the laptop does it, nothing was spent', async () => {
    await online('anthropic'); await call('patch', `/api/brain/services/${id.openai}`, { on: false });
    stub.state.agentScript.push(...[['write_file', { path: 'p2.txt', content: 'x\n' }], ['save_to', { path: 'p2.txt', place: 'desktop' }], done('p2.txt')].map(([name, args]) => ({ tool_calls: [toolCall(name, args)] })));
    const r = await say(WISH, { on: answer(false) });
    expect(r.asked).toHaveLength(1);
    expect(r.reply).toContain('p2.txt is on your Desktop.');
    expect(r.done.brain).toEqual({ id: 'local', name: expect.any(String), layer: 1 });
    expect(paidCalls()).toHaveLength(0);
  });
});

describe('his keys', () => {
  it('are in no file, no log line and no answer of all the tests above; the pass of the door is in none either', () => {
    const files = fs.readdirSync(base, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.join(f.parentPath, f.name));
    expect(files.some((f) => f.endsWith('local-llm.db'))).toBe(true);
    expect(logs.length + heard.length).toBeGreaterThan(50);
    for (const secret of [keyFor('openai'), keyFor('anthropic'), door.address().pass]) {
      for (const f of files) expect(fs.readFileSync(f).includes(secret), f).toBe(false);
      expect(logs.some((l) => l.includes(secret))).toBe(false);
      expect(heard.some((l) => l.includes(secret))).toBe(false);
    }
    expect(fake.state.total).toBeGreaterThan(10); // and they really were used
  });
});
