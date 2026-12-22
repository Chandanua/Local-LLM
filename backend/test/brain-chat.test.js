// MASTER I 1B through the real routes: a stub Ollama, a fake OmniRoute, and a look at every byte that would leave the laptop.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { sseEvents } from '../eval/sse.mjs';
import { loadConfig } from '../src/config/index.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { startStubOllama, toolCall } from './stubOllama.js';

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
let stub; let omni; let sent; let answers; let app; let base; let desktop;
const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
const say = async (message, chatId, more = {}) => {
  const id = chatId ?? (await as(request(app).post('/api/chats')).send({})).body.id;
  const res = await as(request(app).post('/api/chat')).send({ message, chatId: id, ...more });
  const events = sseEvents(res.text);
  let reply = '';
  for (const e of events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.text; }
  return { chatId: id, events, reply, meta: events.find((e) => e.event === 'meta')?.data, done: events.find((e) => e.event === 'done')?.data };
};
const brain = (body) => as(request(app).put('/api/settings/brain')).send(body);
const piece = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
const text = (t) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(`${piece({ content: t })}${piece({}, 'stop')}data: [DONE]\n\n`); };
const call = (name, args) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(`${piece({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: JSON.stringify(args) } }] })}${piece({}, 'tool_calls')}data: [DONE]\n\n`); };
const cut = (t) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.write(piece({ content: t })); setTimeout(() => res.destroy(), 20); };
const busy = (res) => { res.writeHead(429); res.end('{}'); };

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  stub = await startStubOllama();
  omni = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { sent.push({ body, json: JSON.parse(body) }); (answers.shift() ?? text('big answer'))(res); });
  });
  await new Promise((r) => { omni.listen(0, '127.0.0.1', r); });
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-brain-chat-'));
  desktop = path.join(base, 'Desktop');
  fs.mkdirSync(desktop);
});
afterAll(async () => { await stub.close(); omni.closeAllConnections(); await new Promise((r) => { omni.close(r); }); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });
let n = 0;
beforeEach(async () => {
  sent = []; answers = []; stub.state.agentScript.length = 0; n += 1;
  app = createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${n}`), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${omni.address().port}`,
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
  }), { omniKey: 'k', knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) });
  return () => app.locals.shutdown();
});

describe('his one yes', () => {
  it('never asked: the laptop answers, nothing leaves, and the page is told to ask', async () => {
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'stub reply', meta: { askBrain: true }, done: { brain: { id: 'local' } } });
    expect(sent).toHaveLength(0);
  });
  it('No: the laptop, and no more asking', async () => {
    await brain({ cloud: false });
    const r = await say('Hello there');
    expect(r.meta.askBrain).toBeUndefined();
    expect(r.reply).toBe('stub reply');
    expect(sent).toHaveLength(0);
  });
  it('Yes: a big brain answers, and the answer says which one', async () => {
    expect((await brain({ cloud: true })).body).toMatchObject({ cloud: true, ready: true });
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'big answer', done: { brain: { id: 'groq-120b', name: 'GPT-OSS 120B' } } });
    expect(sent[0].json.model).toBe('groq/openai/gpt-oss-120b');
  });
  it('the switches take only what they know', async () => {
    for (const bad of [{}, { cloud: 'yes' }, { off: ['auto/best'] }, { off: 'groq-120b' }]) expect((await brain(bad)).status).toBe(400);
    expect((await request(app).put('/api/settings/brain').set('Host', 'localhost:3994').send({ cloud: true })).status).toBe(401);
    await brain({ cloud: true, off: ['groq-120b'] });
    await say('Hello there');
    expect(sent[0].json.model).toBe('groq/qwen/qwen3.8-27b');
  });
});

describe('fail-over in the chat', () => {
  beforeEach(() => brain({ cloud: true }));
  it('cut in the middle: the next brain starts over, he sees one whole answer', async () => {
    answers.push(cut('Half an ans'), text('A whole answer'));
    expect((await say('Hello there')).reply).toBe('A whole answer');
  });
  it('all busy: the laptop answers, no error', async () => {
    answers.push(busy, busy, busy, busy);
    const r = await say('Hello there');
    expect(r.reply).toBe('stub reply');
    expect(r.events.some((e) => e.event === 'error')).toBe(false);
  });
  it('a big brain cannot claim either', async () => {
    answers.push(text('Sure! I have opened WhatsApp for you.'));
    expect((await say('hi')).reply).not.toMatch(/have opened/);
  });
});

describe('what stays on the laptop', () => {
  beforeEach(() => brain({ cloud: true }));
  const wire = () => sent.map((s) => s.body).join('\n');
  it('his name is a placeholder outside and his name inside', async () => {
    await as(request(app).patch('/api/profile')).send({ name: 'Arjun' });
    answers.push(text('Hi [[name-1]]!'));
    expect((await say('Say hi to Arjun')).reply).toBe('Hi Arjun!');
    expect(wire()).not.toMatch(/arjun/i);
  });
  it('"What was sent" shows exactly that, and goes away with the chat', async () => {
    const r = await say('Hello, call me on 98450 12345');
    const get = () => as(request(app).get(`/api/brain/sent/${r.done.sentRef}`)).then((x) => x.body.sent);
    const [row] = await get();
    expect(row).toMatchObject({ name: 'GPT-OSS 120B', calls: 1, replaced: 1 });
    expect(row.messages.map((m) => m.content)).toEqual(sent[0].json.messages.map((m) => m.content));
    expect((await as(request(app).get('/api/settings/brain'))).body.today.find((t) => t.provider === 'Groq').requests).toBe(1);
    await as(request(app).delete(`/api/chats/${r.chatId}`));
    expect(await get()).toEqual([]);
  });
  it('a secret he types: this chat stays here, also later', async () => {
    const r = await say('my locker number lock is 7731');
    expect(r.reply).toBe('stub reply');
    await say('and now tell me a joke', r.chatId);
    expect(sent).toHaveLength(0);
    await say('tell me a joke'); // another chat is free
    expect(sent).toHaveLength(1);
    expect(wire()).not.toContain('7731');
  });
  it('his facts: a question about him stays here; other questions go out without the facts', async () => {
    const { memory } = app.locals;
    const f = memory.addFact({ subject: 'user', predicate: 'exam_date', object: '14 January, physics', kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: 'x' }, 'user');
    memory.confirm(f.id, 'user');
    const mine = await say('When is my exam?');
    expect(mine.done.brain.id).toBe('local');
    await say('thanks, and what is a prime number?', mine.chatId); // the answer above may hold the fact
    expect(sent).toHaveLength(0);
    await say('What is a prime number?');
    expect(sent).toHaveLength(1);
    expect(wire()).not.toMatch(/physics|January/);
  });
});

const NEMO = 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free';
describe('jobs', () => {
  beforeEach(() => brain({ cloud: true }));
  const finish = (summary) => ({ status: 'done', summary, changed_files: ['a.txt'], evidence: [], verification: 'ran it' });
  it('a job in its own folder is thought out by the strongest brain and still goes through his rules', async () => {
    answers.push(call('write_file', { path: 'a.txt', content: 'hello\n' }), call('save_to', { path: 'a.txt', place: 'desktop' }), text('{"ok": true, "problems": []}'), call('finish', finish('A small text.')));
    const r = await say('Write a text file and put it on my desktop');
    expect(r.reply).toContain('a.txt is on your Desktop.');
    expect(sent.map((s) => s.json.model)).toEqual([NEMO, NEMO, 'gemini/gemini-3.8-flash', NEMO]); // the third call is the second brain
    expect(app.locals.db.get('SELECT tier, model FROM runs WHERE id = ?', r.done.runId)).toEqual({ tier: 'cloud', model: 'Nemotron 3 Ultra 550B, Gemini 3.8 Flash' });
  });
  it('the second brain finds a fault: nothing reaches his Desktop until it is fixed', async () => {
    let early;
    const looked = (verdict) => (res) => { early ??= fs.existsSync(path.join(desktop, 'b.txt')); text(verdict)(res); };
    answers.push(call('write_file', { path: 'b.txt', content: 'helo\n' }), call('save_to', { path: 'b.txt', place: 'desktop' }), looked('Here: {"ok": false, "problems": ["b.txt says helo, not hello"]}'));
    answers.push(call('write_file', { path: 'b.txt', content: 'hello\n' }), call('save_to', { path: 'b.txt', place: 'desktop' }), looked('{"ok": true, "problems": []}'), call('finish', { ...finish('A small text.'), changed_files: ['b.txt'] }));
    const r = await say('Write a text file and put it on my desktop');
    expect(early).toBe(false);
    expect(fs.readFileSync(path.join(desktop, 'b.txt'), 'utf8')).toBe('hello\n');
    expect(fs.existsSync(path.join(desktop, 'b (2).txt'))).toBe(false);
    expect(r.reply).toContain('b.txt is on your Desktop.');
    expect(sent[2].body).toContain('helo');
    expect(sent[3].body).toContain('b.txt says helo, not hello');
    expect(r.events.some((e) => e.event === 'phase' && e.data.text === 'A second brain checks the work')).toBe(true);
  });
  it('no second brain free, or an unreadable opinion: the work is not lost', async () => {
    answers.push(call('write_file', { path: 'c.txt', content: 'x\n' }), call('save_to', { path: 'c.txt', place: 'desktop' }), text('looks fine to me'), call('finish', { ...finish('A small text.'), changed_files: ['c.txt'] }), busy, busy, busy);
    const r = await say('Write a text file and put it on my desktop');
    expect(fs.existsSync(path.join(desktop, 'c.txt'))).toBe(true);
    expect(r.reply).toContain('c.txt is on your Desktop.');
  });
  it('a big brain gets the to-do list and the long limits, the laptop brain does not', async () => {
    answers.push(call('todo', { items: [{ text: 'write', state: 'doing' }] }), call('finish', { ...finish('Nothing.'), status: 'blocked', changed_files: [] }));
    await say('Write a text file and put it on my desktop');
    expect(sent[0].json.tools.map((t) => t.function.name)).toContain('todo');
    expect(sent[0].json.tools.length).toBeLessThanOrEqual(25);
    await brain({ cloud: false });
    const from = stub.requests.length;
    await say('Write a text file and put it on my desktop');
    const local = stub.requests.slice(from).find((q) => JSON.stringify(q).includes('write_file'));
    expect(JSON.stringify(local)).not.toContain('to-do list');
  });
  it('after a look into his memory the rest of the job is thought on the laptop', async () => {
    answers.push(call('memory_search', { query: 'exam' }));
    stub.state.agentScript.push({ tool_calls: [toolCall('write_file', { path: 'a.txt', content: 'x\n' })] }, { tool_calls: [toolCall('finish', finish('Done.'))] });
    // a look into his memory asks him; here he says yes
    const yes = setInterval(() => { for (const p of app.locals.runs.pendingApprovals()) app.locals.runs.answer(p.runId, p.approvalId ?? p.id, 'allow', null); }, 50);
    const r = await say('Write a text file and put it on my desktop').finally(() => clearInterval(yes));
    expect(sent).toHaveLength(1);
    expect((await as(request(app).get(`/api/brain/sent/${r.done.runId}`))).body.sent).toHaveLength(1);
    expect(app.locals.db.get('SELECT chat_id FROM brain_sent WHERE ref = ?', r.done.runId).chat_id).toBe(r.chatId); // goes away with the chat
    // the log names who really thought
    const run = app.locals.db.get('SELECT tier, model FROM runs WHERE id = ?', r.done.runId);
    expect(run).toEqual({ tier: 'mixed', model: 'Nemotron 3 Ultra 550B, test-model' });
  });
});
