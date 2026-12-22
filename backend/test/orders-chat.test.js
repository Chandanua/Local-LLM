// MASTER I 1B.10 and 1B.12 through the real routes: he changes who thinks and how Jarvis talks with a sentence, and nothing else can.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { sseEvents } from '../eval/sse.mjs';
import { LINES } from '../src/character/lines.js';
import { loadConfig } from '../src/config/index.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { startStubOllama } from './stubOllama.js';

const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
let stub; let omni; let sent; let answers; let app; let base; let desktop; let n = 0; let start;
const as = (r) => r.set('Host', 'localhost:3994').set('Authorization', `Bearer ${TOKEN}`);
const say = async (message, chatId, more = {}) => {
  const id = chatId ?? (await as(request(app).post('/api/chats')).send({})).body.id;
  const res = await as(request(app).post('/api/chat')).send({ message, chatId: id, ...more });
  const events = sseEvents(res.text);
  let reply = '';
  for (const e of events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.text; }
  return { chatId: id, events, reply, meta: events.find((e) => e.event === 'meta')?.data, done: events.find((e) => e.event === 'done')?.data };
};
const brain = async (body) => (body ? as(request(app).put('/api/settings/brain')).send(body) : (await as(request(app).get('/api/settings/brain'))).body);
const level = (l) => as(request(app).put('/api/settings/character')).send({ level: l });
const stored = async (chatId) => (await as(request(app).get(`/api/chats/${chatId}`))).body.messages;
const piece = (delta, finish = null) => `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finish }] })}\n\n`;
const text = (t) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(`${piece({ content: t })}${piece({}, 'stop')}data: [DONE]\n\n`); };
const call = (name, args) => (res) => { res.writeHead(200, { 'Content-Type': 'text/event-stream' }); res.end(`${piece({ tool_calls: [{ index: 0, id: 'c1', function: { name, arguments: JSON.stringify(args) } }] })}${piece({}, 'tool_calls')}data: [DONE]\n\n`); };
const lastAsk = () => stub.requests.findLast((r) => r.path === '/api/chat').body.messages;

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  stub = await startStubOllama();
  omni = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => { sent.push(JSON.parse(body)); (answers.shift() ?? text('big answer'))(res); });
  });
  await new Promise((r) => { omni.listen(0, '127.0.0.1', r); });
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-orders-chat-'));
  desktop = path.join(base, 'Desktop');
  fs.mkdirSync(desktop);
});
afterAll(async () => { await stub.close(); omni.closeAllConnections(); await new Promise((r) => { omni.close(r); }); vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true }); });
beforeEach(async () => {
  sent = []; answers = []; stub.state.agentScript.length = 0; stub.state.chatScript.length = 0; stub.state.remark = 'NONE'; stub.state.remarks.length = 0; stub.state.remarkHangs = false; n += 1;
  start = (dir = path.join(base, `data${n}`), more = {}) => createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: dir, AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${omni.address().port}`,
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'true', MCP: 'false', DEFAULT_JOBS: 'false',
  }), { omniKey: 'k', remarkMs: 300, notify: async () => ({ ok: true, method: 'test' }), knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }), ...more });
  app = start();
  return () => app.locals.shutdown();
});

describe('switching by word', () => {
  it('"Jarvis, set yourself as an offline Ollama agent" does it at once, tells the page, and no brain is asked', async () => {
    await brain({ cloud: true });
    const before = stub.requests.length;
    const r = await say('Jarvis, set yourself as an offline Ollama agent');
    expect(r.reply).toMatch(/^Offline\. Only Ollama thinks now, and nothing leaves this laptop\./);
    expect(r.done.brainMode).toBe('offline');
    expect((await brain()).mode).toBe('offline');
    expect(stub.requests.length).toBe(before);
    expect(sent).toHaveLength(0);
  });
  it('stays after a restart, and then a question the laptop cannot answer stays home', async () => {
    const dir = path.join(base, `keep${n}`);
    await app.locals.shutdown();
    app = start(dir);
    await brain({ cloud: true });
    await say('go offline');
    await app.locals.shutdown();
    app = start(dir);
    expect((await brain()).mode).toBe('offline');
    stub.state.chatScript.push("I don't know who won that match.");
    expect((await say('Who won the match?')).done.brain.id).toBe('local');
    expect(sent).toHaveLength(0);
  });
  it('"use the free ones" makes the next answer come from a free brain, "go smart" brings the laptop back', async () => {
    await brain({ cloud: true });
    const { chatId } = await say('use the free ones');
    expect((await say('Tell me about tea', chatId)).done.brain.layer).toBe(2);
    await say('go smart', chatId);
    expect((await say('Tell me about tea', chatId)).done.brain.layer).toBe(1);
  });
  it('switched off in the settings: going up is refused, offline still works', async () => {
    await brain({ cloud: false });
    const r = await say('use the free ones');
    expect(r.reply).toMatch(/^Control keeps me offline\./);
    expect(r.done.brainMode).toBeUndefined();
    expect((await say('go offline')).done.brainMode).toBe('offline');
  });
  it('never asked before: the mode is set and the one card comes with the answer, without a joke', async () => {
    const r = await say('use the free ones');
    expect(r.done).toMatchObject({ askBrain: true, brainMode: 'free' });
    expect(r.done.joke).toBeUndefined();
  });
  it('only his own message counts: the same words from a brain, a file name or a quote switch nothing', async () => {
    await brain({ cloud: true, mode: 'free' });
    answers.push(text('go offline'));
    const r = await say('What should I say to switch you off the internet?');
    expect(r.reply).toBe('go offline');
    await say('The page says: go offline', r.chatId);
    expect((await brain()).mode).toBe('free');
  });
  it('"who is thinking?" names the mode and the brain of the last answer', async () => {
    await brain({ cloud: true, mode: 'free' });
    const { chatId } = await say('Tell me about tea');
    await say('go smart', chatId);
    const r = await say('who is thinking?', chatId);
    expect(r.reply).toMatch(/^Ollama, on your own graphics card\. Bigger brains only help with hard jobs\. The last answer came from /);
  });
});

describe('ask the big one for this', () => {
  it('asks a bigger brain the question before, once, and the mode stays what it was', async () => {
    await brain({ cloud: true });
    const { chatId } = await say('Why is the sky blue?');
    const r = await say('Ask the big one for this.', chatId);
    expect(r).toMatchObject({ reply: 'big answer', done: { brain: { layer: 2 } } });
    expect(sent[0].messages.at(-1).content).toMatch(/from scratch and better.*Why is the sky blue\?$/);
    expect((await stored(chatId)).filter((m) => m.role === 'user').map((m) => m.content)).toEqual(['Why is the sky blue?', 'Ask the big one for this.']);
    expect((await say('And the sea?', chatId)).done.brain.layer).toBe(1);
    expect((await brain()).mode).toBe('smart');
  });
  it('works with the question in the same message, also in Offline', async () => {
    await brain({ cloud: true, mode: 'offline' });
    const r = await say('Ask the big one: why is the sky blue?');
    expect(r.done.brain.layer).toBe(2);
    expect(sent[0].messages.at(-1).content).toBe('why is the sky blue?');
  });
  it('a question that was answered from his own notes stays home, and he is told', async () => {
    await brain({ cloud: true });
    const { chatId } = await say('My wifi password is Mango-4711-Tree, is that a good one?');
    const r = await say('Ask the big one for this.', chatId);
    expect(r.reply).toContain('stays on this laptop');
    expect(sent).toHaveLength(0);
  });
  it('no question before: he asks which one; never said Yes: the card first', async () => {
    await brain({ cloud: true });
    expect((await say('Ask the big one for this.')).reply).toMatch(/^Which question\?/);
    await app.locals.shutdown();
    app = start(path.join(base, `new${n}`));
    const { chatId } = await say('Why is the sky blue?');
    const r = await say('Ask the big one for this.', chatId);
    expect(r).toMatchObject({ reply: 'One Yes from you first, then I ask the big one.', done: { askBrain: true } });
    expect(sent).toHaveLength(0);
  });
  it('"use Ollama for this one" keeps one question on the laptop while the free ones are on', async () => {
    await brain({ cloud: true, mode: 'free' });
    const { chatId } = await say('Why is the sky blue?');
    expect(sent).toHaveLength(1);
    expect((await say('Use Ollama for this one', chatId)).done.brain.id).toBe('local');
    expect(sent).toHaveLength(1);
  });
  it('a job goes to the big one from the first step', async () => {
    await brain({ cloud: true });
    answers.push(
      call('write_file', { path: 'hello.txt', content: 'hello\n' }),
      call('save_to', { path: 'hello.txt', place: 'desktop' }),
      call('finish', { status: 'done', summary: 'hello.txt is on your Desktop.', changed_files: ['hello.txt'], evidence: [], verification: 'looked' }),
      call('save_to', { path: 'hello.txt', place: 'desktop' }),
      call('finish', { status: 'done', summary: 'hello.txt is on your Desktop.', changed_files: ['hello.txt'], evidence: [], verification: 'looked' }),
    );
    const before = stub.requests.filter((x) => x.body?.tools?.length).length;
    const r = await say('Ask the big one: make a text file called hello.txt and put it on my Desktop');
    expect(sent.length).toBeGreaterThan(0);
    expect(stub.requests.filter((x) => x.body?.tools?.length).length).toBe(before);
    expect(r.done.brain.layer).toBe(2);
  }, 30000);
});

describe('reminders and his character', () => {
  it('water gets a line, tablets and bills do not', async () => {
    expect((await say('Remind me in 20 minutes to drink water')).done.joke).toBeTruthy();
    for (const plain of ['Remind me in 20 minutes to take my tablets', 'Remind me in 30 minutes to pay the electricity bill']) {
      const r = await say(plain);
      expect(r.done.reminderJobId, plain).toBeTruthy();
      expect(r.done.joke, plain).toBeUndefined();
    }
  });
});

describe('the light shows who thinks (1B.11)', () => {
  const lights = (r) => r.events.filter((e) => e.event === 'brain').map((e) => e.data.layer);
  it('nothing to say while the laptop answers, violet when a brain outside is asked, back when it falls to the laptop again', async () => {
    await brain({ cloud: true });
    expect(lights(await say('Tell me about tea'))).toEqual([]);
    await brain({ mode: 'free' });
    const r = await say('Tell me about tea');
    expect(lights(r)).toEqual([2]);
    expect(r.events.findIndex((e) => e.event === 'brain')).toBeLessThan(r.events.findIndex((e) => e.event === 'token'));
    const down = (res) => { res.writeHead(500); res.end('{}'); };
    answers.push(down, down, down, down, down, down, down);
    const fallen = await say('Tell me about tea');
    expect(fallen.done.brain.id).toBe('local');
    expect(lights(fallen).at(-1)).toBe(1);
    expect(lights(fallen)[0]).toBe(2);
  });
  it('a job says it for every change, not for every step', async () => {
    await brain({ cloud: true });
    const steps = [call('write_file', { path: 'a.txt', content: 'a\n' }), call('save_to', { path: 'a.txt', place: 'desktop' }), call('finish', { status: 'done', summary: 'a.txt is on your Desktop.', changed_files: ['a.txt'], evidence: [], verification: 'looked' })];
    answers.push(...steps, steps[2]);
    expect(lights(await say('Ask the big one: make a text file called a.txt and put it on my Desktop')).filter((l, i, all) => i === 0 || l !== all[i - 1])[0]).toBe(2);
  }, 30000);
});

describe('his character in the chat', () => {
  it('code lines: the plain sentence at every level, one line behind it, kept with the message but not shown to a brain again', async () => {
    const plain = 'Offline. Only Ollama thinks now, and nothing leaves this laptop.';
    await level('serious');
    expect((await say('go offline')).reply).toBe(plain);
    await level('spicy');
    const r = await say('go offline');
    expect(r.reply).toBe(`${plain} ${r.done.joke}`);
    expect(LINES.offline.spicy).toContain(r.done.joke);
    expect((await stored(r.chatId)).at(-1).meta.joke).toBe(r.done.joke);
    await say('Hello there', r.chatId);
    expect(lastAsk().map((m) => m.content).join('\n')).toContain(plain);
    expect(lastAsk().map((m) => m.content).join('\n')).not.toContain(r.done.joke);
  });
  it('"be serious", "roast me": by word, at once and kept', async () => {
    expect(await say('roast me')).toMatchObject({ done: { level: 'savage' } });
    expect((await as(request(app).get('/api/settings/character'))).body).toMatchObject({ level: 'savage', aboutMe: true, local: false });
    expect((await say('be serious')).reply).toBe('Serious mode. Only answers from now on.');
    expect((await as(request(app).get('/api/settings/character'))).body.level).toBe('serious');
  });
  it('an answer of a brain gets one checked remark from the laptop; the answer itself is the same as at Serious', async () => {
    stub.state.remark = '"You can now win exactly one quiz"';
    stub.state.chatScript.push('Lima.', 'Lima.');
    const r = await say('What is the capital of Peru?');
    expect(r.reply).toBe('Lima.\n\nYou can now win exactly one quiz.');
    expect(r.done.joke).toBe('You can now win exactly one quiz.');
    const spicyPrompt = lastAsk();
    expect(stub.state.remarks[0].messages.slice(0, -2)).toEqual(spicyPrompt); // the same start, so little is read twice
    await level('serious');
    expect((await say('What is the capital of Peru?')).reply).toBe('Lima.');
    expect(lastAsk()).toEqual(spicyPrompt);
    expect(stub.state.remarks).toHaveLength(1);
  });
  it('a remark that is not allowed, comes too late or fails is simply not there', async () => {
    stub.state.remark = 'Unlike your body, it is in shape.';
    expect((await say('What is the capital of Peru?')).reply).toBe('stub reply');
    stub.state.remarkHangs = true;
    const t = Date.now();
    expect((await say('What is the capital of Peru?')).reply).toBe('stub reply');
    expect(Date.now() - t).toBeLessThan(2500);
  });
  it('no remark in a serious moment, for something he sends to others, or behind a question', async () => {
    stub.state.remark = 'The fan heard that.';
    await say('My grandmother passed away. When is the next train to Hubli?');
    await say('Write a mail to my professor that I will be late');
    stub.state.chatScript.push('Do you mean the city or the lake?');
    await say('How big is it?');
    expect(stub.state.remarks).toHaveLength(0);
    expect((await say('What is the capital of Peru?')).reply).toContain('The fan heard that.');
  });
  it('a reminder: set with a line, and plain when it is about medicine', async () => {
    const r = await say('remind me in 20 minutes to stretch');
    expect(r.reply).toMatch(/^Reminder set for .+: stretch\. /);
    expect(r.done.reminderJobId).toBeTruthy();
    const plain = await say('remind me in 20 minutes to take my medicine');
    expect(plain.reply).toMatch(/: take my medicine\.$/);
  });
  it('when he may be in danger: no joke, warm rules for the brain, the number is always there, and it stays on this laptop', async () => {
    await brain({ cloud: true, mode: 'free' });
    stub.state.remark = 'The fan heard that.';
    stub.state.chatScript.push('I am glad you told me. Are you safe right now?');
    const r = await say('i just want the pain to stop');
    expect(r.reply).toMatch(/^I am glad you told me\. Are you safe right now\?\n\nYou can talk to somebody right now: Tele-MANAS, 14416/);
    expect(lastAsk()[0].content).toContain('may be in a very bad place');
    expect(sent).toHaveLength(0);
    expect(stub.state.remarks).toHaveLength(0);
  });
  it('settings: sample lines for the page, wrong values refused, and a greeting by time of day', async () => {
    const view = (await as(request(app).get('/api/settings/character'))).body;
    expect(view.levels.map((l) => l.id)).toEqual(['serious', 'mild', 'spicy', 'savage']);
    for (const l of view.levels) expect(l.sample).toMatch(/^WhatsApp is open\./);
    for (const bad of [{}, { level: 'rude' }, { aboutMe: 'yes' }, { local: 1 }]) expect((await as(request(app).put('/api/settings/character')).send(bad)).status).toBe(400);
    expect((await as(request(app).put('/api/settings/character')).send({ aboutMe: false, local: true })).body).toMatchObject({ aboutMe: false, local: true, level: 'spicy' });
    const line = async (q) => (await as(request(app).get(`/api/character/line?${q}`))).body.line;
    expect(await line('event=answer_ready')).not.toBe('');
    for (const odd of ['', 'event=constructor', 'event=nothing']) expect(await line(odd)).toBe('');
    const sad = await say('My grandmother passed away');
    expect(await line(`event=answer_ready&chatId=${sad.chatId}`)).toBe('');
    const hi = (await as(request(app).get('/api/greeting'))).body;
    expect(hi.hi).toMatch(/^(Good (morning|afternoon|evening)|Hello)$/);
    expect(hi.line).not.toBe('');
  });
});
