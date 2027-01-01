// MASTER I 1B through the real routes: a stub Ollama, a fake OmniRoute, and a look at every byte that would leave the laptop.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { BRAINS } from '../src/brain/brains.js';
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
const FREE = { cloud: true, mode: 'free' }; // big brains first, as before 22 December, 23:55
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
  sent = []; answers = []; stub.state.agentScript.length = 0; stub.state.chatScript.length = 0; stub.state.plan = null; n += 1;
  app = createApp(loadConfig({
    API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: path.join(base, `data${n}`), AGENT_WS_WINDOWS: path.join(base, 'ws'), OLLAMA_HOST: stub.url, OMNIROUTE_URL: `http://127.0.0.1:${omni.address().port}`,
    CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false',
  }), { omniKey: 'k', knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) });
  return () => app.locals.shutdown();
});

describe('his one yes', () => {
  it('never asked: the laptop answers, nothing leaves, and he is asked only when a bigger brain is needed', async () => {
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'stub reply', done: { brain: { id: 'local', layer: 1 } } });
    expect(r.meta.askBrain ?? r.done.askBrain).toBeUndefined();
    stub.state.chatScript.push("I don't know who won that match.");
    const hard = await say('Tell me about the match');
    expect(hard).toMatchObject({ reply: "I don't know who won that match.", done: { askBrain: true, brain: { id: 'local' } } });
    await brain({ mode: 'free' }); // he wants the big ones first, but never said the one Yes
    expect((await say('Hello there')).meta.askBrain).toBe(true);
    expect(sent).toHaveLength(0);
  });
  it('No: the laptop, and no more asking', async () => {
    await brain({ cloud: false });
    stub.state.chatScript.push("I don't know that.");
    const r = await say('Hello there');
    expect(r.meta.askBrain ?? r.done.askBrain).toBeUndefined();
    expect(r.reply).toBe("I don't know that.");
    expect(sent).toHaveLength(0);
  });
  it('Free: a big brain answers, and the answer says which one', async () => {
    expect((await brain(FREE)).body).toMatchObject({ cloud: true, mode: 'free', ready: true });
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'big answer', done: { brain: { id: 'groq-120b', name: 'GPT-OSS 120B', layer: 2 } } });
    expect(sent[0].json.model).toBe('groq/openai/gpt-oss-120b');
  });
  it('the mode stays after a restart; after a No only Offline works', async () => {
    const view = () => as(request(app).get('/api/settings/brain')).then((r) => r.body);
    expect(await view()).toMatchObject({ mode: 'smart', cloud: null, home: { n: 0, share: null } });
    expect((await view()).modes.map((m) => m.id)).toEqual(['smart', 'offline', 'free', 'online']);
    await brain({ mode: 'offline' });
    expect(app.locals.db.get("SELECT value FROM app_settings WHERE key = 'brain_mode'").value).toBe('"offline"');
    await brain({ cloud: false, mode: 'offline' });
    const up = await brain({ mode: 'smart' });
    expect(up).toMatchObject({ status: 409, body: { error: { code: 'CONTROL_SAYS_NO' } } });
    expect((await view()).mode).toBe('offline');
    expect((await brain({ cloud: true })).body.error.code).toBe('CONTROL_SAYS_NO'); // after a No only his click in Control opens it again
    app.locals.control.apply({ id: 'cloud', level: 2 });
    expect((await brain({ mode: 'free', cloud: true })).body.mode).toBe('free');
  });
  it('the switches take only what they know', async () => {
    for (const bad of [{}, { cloud: 'yes' }, { off: ['auto/best'] }, { off: 'groq-120b' }, { mode: 'best' }, { mode: null }]) expect((await brain(bad)).status).toBe(400);
    expect((await request(app).put('/api/settings/brain').set('Host', 'localhost:3994').send({ cloud: true })).status).toBe(401);
    await brain({ ...FREE, off: ['groq-120b'] });
    await say('Hello there');
    expect(sent[0].json.model).toBe('groq/qwen/qwen3.8-27b');
  });
});

describe('Smart: Ollama first (22 December, 23:55)', () => {
  beforeEach(() => brain({ cloud: true }));
  const rows = () => app.locals.db.all('SELECT kind, brain, ok, source FROM brain_scores ORDER BY id');
  const seed = (kind, name, ok, times = 3) => { for (let i = 0; i < times; i += 1) app.locals.db.run("INSERT INTO brain_scores (at, kind, brain, model, ok, source) VALUES (?, ?, ?, ?, ?, 'exam')", new Date().toISOString(), kind, name, name === 'local' ? 'test-model' : null, ok ? 1 : 0); };
  it('the laptop answers; nothing leaves', async () => {
    const r = await say('Hello there');
    expect(r).toMatchObject({ reply: 'stub reply', done: { brain: { id: 'local', layer: 1 } } });
    expect(r.done.sentRef).toBeUndefined();
    expect(sent).toHaveLength(0);
  });
  it('the laptop says itself that it does not know: a bigger brain answers, he sees one answer', async () => {
    stub.state.chatScript.push("I don't have access to that information.");
    const r = await say('Tell me about the Hoysala kings');
    expect(r).toMatchObject({ reply: 'big answer', done: { brain: { id: 'groq-120b', layer: 2 } } });
    expect(r.done.sentRef).toBeTruthy();
    expect(r.events.some((e) => e.event === 'phase' && e.data.text === 'Asking a bigger brain')).toBe(true);
  });
  it('and when no bigger one answers, he still gets what the laptop said', async () => {
    stub.state.chatScript.push("I don't know that one.");
    answers.push(busy, busy, busy, busy, busy, busy);
    expect(await say('Tell me about the Hoysala kings')).toMatchObject({ reply: "I don't know that one.", done: { brain: { id: 'local' } } });
  });
  it('the laptop brain is down: a bigger one answers instead of an error', async () => {
    stub.state.chatScript.push({ httpStatus: 500 }, { httpStatus: 500 });
    const r = await say('Hello there');
    expect(r.reply).toBe('big answer');
    expect(r.events.some((e) => e.event === 'error')).toBe(false);
  });
  it('Offline: not even then', async () => {
    await brain({ mode: 'offline' });
    stub.state.chatScript.push("I don't know that one.");
    expect((await say('Tell me about the Hoysala kings')).reply).toBe("I don't know that one.");
    stub.state.chatScript.push({ httpStatus: 500 }, { httpStatus: 500 });
    expect((await say('Hello there')).events.some((e) => e.event === 'error')).toBe(true);
    expect(sent).toHaveLength(0);
  });
  it('the score table says the laptop fails at this kind: a bigger one is asked first', async () => {
    seed('study', 'local', false);
    expect((await say('Explain how a transistor works')).done.brain.layer).toBe(2);
    expect((await say('Hello there')).done.brain.layer).toBe(1);
    expect((await as(request(app).get('/api/settings/brain'))).body.scores).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'study', brain: 'local' })]));
  });
  it('"no, I meant ..." counts against the brain that answered', async () => {
    const first = await say('Explain how a transistor works');
    await say('No, I meant the one in a radio', first.chatId);
    expect(rows()).toEqual([{ kind: 'study', brain: 'local', ok: 0, source: 'meant' }]);
  });
  it('done at home this week', async () => {
    await say('Hello there');
    stub.state.chatScript.push("I don't know that one.");
    await say('Tell me about the Hoysala kings');
    expect((await as(request(app).get('/api/settings/brain'))).body.home).toEqual({ n: 2, share: 0.5 });
  });
});

describe('fail-over in the chat', () => {
  beforeEach(() => brain(FREE));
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
  beforeEach(() => brain(FREE));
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
  it('a secret he types: the question, its answer and the follow-up stay here; a later question goes out without them', async () => {
    stub.state.chatScript.push('Noted: 7731.', 'You are welcome.');
    const r = await say('my locker number lock is 7731');
    expect(r.reply).toBe('Noted: 7731.');
    await say('thanks a lot', r.chatId); // right after a private answer: at home
    expect(sent).toHaveLength(0);
    await say('Write a haiku about rain', r.chatId);
    expect(sent).toHaveLength(1);
    expect(wire()).toContain('haiku');
    expect(wire()).not.toMatch(/7731|locker/);
  });
  it('Smart: a password the laptop repeats in its answer never goes out later', async () => {
    await brain({ mode: 'smart' });
    stub.state.chatScript.push('Sure, I will use tulip-Garden-88 for that.', 'Four.', "I don't know that one.");
    const r = await say('my wifi password is tulip-Garden-88');
    await say('What is two plus two?', r.chatId);
    expect((await say('Who were the Hoysala kings?', r.chatId)).reply).toBe('big answer');
    expect(wire()).toContain('two plus two');
    expect(wire()).not.toMatch(/tulip|wifi/i);
  });
  it('his facts: a question about him stays here; other questions go out without the facts', async () => {
    const { memory } = app.locals;
    const f = memory.addFact({ subject: 'user', predicate: 'exam_date', object: '14 January, physics', kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: 'x' }, 'user');
    memory.confirm(f.id, 'user');
    stub.state.chatScript.push('It is on 14 January, physics.', 'A number with two divisors.');
    const mine = await say('When is my exam?');
    expect(mine.done.brain.id).toBe('local');
    await say('thanks, and what is a prime number?', mine.chatId); // the answer above holds the fact
    expect(sent).toHaveLength(0);
    await say('What is a prime number?', mine.chatId);
    expect(sent).toHaveLength(1);
    expect(wire()).not.toMatch(/physics|14 January|my exam/);
  });
  it('Smart: a fact of his that shows in the laptop answer never goes out later, not even in a long chat', async () => {
    await brain({ mode: 'smart' });
    const { memory } = app.locals;
    const f = memory.addFact({ subject: 'user', predicate: 'exam_date', object: '14 January, physics', kind: 'profile', confidence: 1, provenance: 'user_said', status: 'pending', quote: 'x' }, 'user');
    memory.confirm(f.id, 'user');
    stub.state.chatScript.push('Rain helps you to study physics.', 'Four.', "I don't know that one.");
    const r = await say('Tell me something about rain'); // no question about him, but the answer uses the fact
    await say('What is two plus two?', r.chatId);
    expect((await say('Tell me about the Hoysala kings', r.chatId)).reply).toBe('big answer');
    expect(sent).toHaveLength(1);
    expect(wire()).toContain('two plus two');
    expect(wire()).not.toMatch(/physics|14 January|about rain/);
  });
});

const NEMO = 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free';
describe('jobs in Smart: Ollama first', () => {
  const WISH = 'Write a text file and put it on my desktop';
  const local = (...calls) => stub.state.agentScript.push(...calls.map(([name, args]) => ({ tool_calls: [toolCall(name, args)] })));
  const finish = (name, more = {}) => ['finish', { status: 'done', summary: 'A small text.', changed_files: name ? [name] : [], evidence: [], verification: 'ran it', ...more }];
  const rows = () => app.locals.db.all('SELECT kind, brain, ok, source FROM brain_scores ORDER BY id');
  const final = (r) => JSON.parse(app.locals.runs.get(r.done.runId).steps.filter((s) => s.kind === 'final').at(-1).result_json);
  const bigDoesIt = (name) => answers.push(call('write_file', { path: name, content: 'hello\n' }), call('save_to', { path: name, place: 'desktop' }), text('{"ok": true, "problems": []}'), call(...finish(name)));

  it('the laptop does the job alone: nothing leaves, and the table counts it', async () => {
    await brain({ cloud: true, off: BRAINS.filter((b) => b.id !== 'nemotron').map((b) => b.id) });
    answers.push(text('{"ok": true, "problems": []}'));
    local(['write_file', { path: 's1.txt', content: 'hello\n' }], ['save_to', { path: 's1.txt', place: 'desktop' }], finish('s1.txt'));
    const r = await say(WISH);
    expect(r.reply).toContain('s1.txt is on your Desktop.');
    expect(r.done.brain).toMatchObject({ id: 'local', layer: 1 });
    expect(final(r)).toMatchObject({ brains: [{ id: 'local', steps: 3 }] });
    expect(final(r).up).toBeUndefined();
    expect(rows()).toEqual([{ kind: 'files', brain: 'local', ok: 1, source: 'work' }]);
  });
  it('the laptop gives up: a bigger brain finishes it and gets what was found out, not an empty page', async () => {
    await brain({ cloud: true });
    local(['write_file', { path: 'draft.txt', content: 'half a text\n' }], finish('', { status: 'blocked', summary: 'I do not know how to go on' }));
    bigDoesIt('s2.txt');
    const r = await say(WISH);
    expect(r.reply).toContain('s2.txt is on your Desktop.');
    expect(r.done).toMatchObject({ brain: { id: 'nemotron', layer: 2 } });
    expect(r.events.some((e) => e.event === 'phase' && e.data.text === 'A bigger brain goes on')).toBe(true);
    expect(sent[0].body).toContain('half a text');
    expect(sent[0].body).toMatch(/could not finish this: it gave up/);
    expect(final(r).up).toEqual([{ why: expect.stringContaining('do not know how'), step: 2 }]);
    expect(rows()).toEqual([{ kind: 'files', brain: 'local', ok: 0, source: 'work' }, { kind: 'files', brain: 'nemotron', ok: 1, source: 'work' }]);
  });
  it.each([[true, 's3.txt is on your Desktop.'], [false, 'too hard for me']])('never asked: the job waits for the one card; %s', async (yes, words) => {
    local(finish('', { status: 'blocked', summary: 'too hard for me' }));
    if (yes) bigDoesIt('s3.txt');
    const click = setInterval(async () => {
      const waits = app.locals.db.get("SELECT id FROM runs WHERE status = 'running'");
      if (waits && app.locals.runs.get(waits.id).phase.text === 'Waiting for your Yes or No') { clearInterval(click); await brain({ cloud: yes }); }
    }, 20);
    const r = await say(WISH).finally(() => clearInterval(click));
    expect(r.events.filter((e) => e.event === 'ask_brain')).toHaveLength(1);
    expect(r.reply).toContain(words);
    if (!yes) expect(sent).toHaveLength(0);
  });
  it('Offline: the job ends where the laptop ends', async () => {
    await brain({ cloud: true, mode: 'offline' });
    local(finish('', { status: 'blocked', summary: 'too hard for me' }));
    const r = await say(WISH);
    expect(r.done.brain.id).toBe('local');
    expect(sent).toHaveLength(0);
  });
});

describe('jobs', () => {
  beforeEach(() => brain(FREE));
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
