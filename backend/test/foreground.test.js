// Owner rule (P4.2): memory jobs never make a chat answer or an agent run wait. They start a model call only when
// no answer or run is working, and a call in flight is cancelled the moment one starts, then redone afterwards.
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createForeground, Yielded } from '../src/lib/foreground.js';
import { openDb } from '../src/db/index.js';
import { createMemoryStore } from '../src/memory/store.js';
import { createMemoryService } from '../src/memory/service.js';
import { createSqlChatStore } from '../src/chat/sql-store.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { startStubOllama } from './stubOllama.js';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
// resolves to 'pending' if p has not settled after ms
const state = (p, ms = 30) => Promise.race([p.then(() => 'resolved', () => 'rejected'), tick(ms).then(() => 'pending')]);

// fn(signal) that only finishes when told to, or rejects when aborted (like an Ollama call)
function controllable() {
  const calls = [];
  const fn = (signal) => new Promise((resolve, reject) => {
    const call = { signal, finish: resolve };
    calls.push(call);
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  return { fn, calls };
}

describe('foreground gate', () => {
  it('runs a background call at once when nobody is busy', async () => {
    const fg = createForeground({ settleMs: 0 });
    expect(await fg.background('x', async () => 42)).toBe(42);
  });

  it('waits while a chat answer holds the foreground, runs after it lets go', async () => {
    const fg = createForeground({ settleMs: 0 });
    const release = fg.enter();
    const seen = vi.fn(async () => 'ok');
    const job = fg.background('facts', seen);
    expect(await state(job)).toBe('pending');
    expect(seen).not.toHaveBeenCalled();
    release();
    expect(await job).toBe('ok');
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('two holders (an answer and a run): waits for both', async () => {
    const fg = createForeground({ settleMs: 0 });
    const a = fg.enter();
    const b = fg.enter();
    const job = fg.background('facts', async () => 'ok');
    a();
    a(); // a second release of the same holder changes nothing
    expect(await state(job)).toBe('pending');
    b();
    expect(await job).toBe('ok');
  });

  it('a call in flight is cancelled the moment someone enters, and redone once they are done', async () => {
    const fg = createForeground({ settleMs: 0 });
    const { fn, calls } = controllable();
    const job = fg.background('facts', fn);
    await tick();
    expect(calls).toHaveLength(1);
    const release = fg.enter();
    expect(calls[0].signal.aborted).toBe(true); // synchronously, before the chat makes its own model call
    expect(calls[0].signal.reason).toBeInstanceOf(Yielded);
    await tick();
    expect(calls).toHaveLength(1); // not retried while busy
    release();
    await tick();
    expect(calls).toHaveLength(2);
    calls[1].finish('second try');
    expect(await job).toBe('second try');
    expect(fg.stats()).toMatchObject({ yielded: 1, holders: 0 });
  });

  it('a real failure is not retried; endless yielding gives up after maxYields; stop ends a waiting job', async () => {
    const fg = createForeground({ settleMs: 0 });
    await expect(fg.background('x', async () => { throw new Error('HTTP 500'); })).rejects.toThrow('HTTP 500');

    const { fn, calls } = controllable();
    const job = fg.background('facts', fn, { maxYields: 2 });
    for (let i = 0; i < 2; i += 1) {
      await tick();
      fg.enter()();
    }
    await expect(job).rejects.toBeInstanceOf(Yielded);
    expect(calls).toHaveLength(2);

    const stop = new AbortController();
    fg.enter(); // held forever
    const waiting = fg.background('facts', async () => 'never', { stop: stop.signal });
    stop.abort(new Error('server stopping'));
    await expect(waiting).rejects.toThrow('server stopping');
    // review fix: a job that starts AFTER stop must not wait for the holder either (shutdown would hang)
    expect(await state(fg.background('embed', async () => 'never', { stop: stop.signal }), 50)).toBe('rejected');
  });

  it('settle pause: a queued run that takes over right after the last one is not interrupted by a job starting in the gap', async () => {
    const fg = createForeground({ settleMs: 40 });
    let release = fg.enter();
    const { fn, calls } = controllable();
    const job = fg.background('lesson', fn);
    for (let i = 0; i < 5; i += 1) { // five runs back to back, the next one entering a few ms after the last ends
      release();
      await tick(5);
      release = fg.enter();
    }
    release();
    await tick(80);
    expect(calls).toHaveLength(1); // started once, after the last run, never cancelled
    calls[0].finish('lesson');
    expect(await job).toBe('lesson');
    expect(fg.stats().yielded).toBe(0);
    // nobody busy at the start: no pause
    const t0 = Date.now();
    await fg.background('x', async () => 1);
    expect(Date.now() - t0).toBeLessThan(30);
  });
});

describe('memory jobs step aside (service)', () => {
  const roots = [];
  afterAll(() => { for (const r of roots) { try { fs.rmSync(r, { recursive: true, force: true }); } catch { /* open db */ } } });
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-'));
    roots.push(dir);
    const db = openDb(dir);
    const memory = createMemoryStore(db, { model: 'e' });
    const chats = createSqlChatStore(db);
    const foreground = createForeground({ settleMs: 0 });
    const gen = controllable();
    const calls = [];
    const embeds = [];
    const embedDoc = (text, opts = {}) => {
      embeds.push({ busy: foreground.busy(), gated: Boolean(opts.signal) });
      return Promise.resolve([1, 0]);
    };
    const generate = (prompt, format, { signal }) => {
      calls.push({ kind: format.required[0], busy: foreground.busy() });
      return gen.fn(signal);
    };
    const service = createMemoryService({
      store: db, memory, profile: { get: () => ({}) }, generate, foreground,
      embedDoc, embedQuery: async () => [1, 0], estimate: (t) => t.length / 4, idleMs: 0,
    });
    const chat = chats.create();
    const t = chats.addUserMessage(chat.id, 'I use pnpm for new projects');
    chats.addReply(chat.id, t.messageId, 'Got it.');
    return { db, memory, chats, service, foreground, gen, calls, embeds, chat };
  };
  const FACTS = JSON.stringify({ facts: [{ subject: 'user', predicate: 'prefers_package_manager', object: 'pnpm', kind: 'preference', confidence: 0.95, quote: 'I use pnpm for new projects' }] });
  const EPISODE = JSON.stringify({ summary: 'Set pnpm.', outcome: 'success', lessons: '' });

  it('extraction started during an answer makes no model call until the answer is done', async () => {
    const { db, service, foreground, gen, calls, embeds, chat } = setup();
    const release = foreground.enter();
    const job = service.extractChat(chat.id, { force: true });
    await tick(30);
    expect(calls).toHaveLength(0);
    release();
    await tick();
    gen.calls[0].finish(FACTS);
    await tick();
    gen.calls[1].finish(EPISODE);
    const done = await job;
    expect(done.facts.map((f) => f.object)).toEqual(['pnpm']);
    expect(calls.every((c) => !c.busy)).toBe(true); // no memory model call ever started while someone was busy
    expect(embeds.length).toBeGreaterThan(0);
    expect(embeds.every((e) => e.gated && !e.busy)).toBe(true); // the job's embedder calls went through the gate too
    db.close();
  });

  it('an answer that starts mid-extraction cancels the call; the redo saves each fact once', async () => {
    const { db, memory, service, foreground, gen, calls, chat } = setup();
    const job = service.extractChat(chat.id, { force: true });
    await tick();
    expect(calls).toHaveLength(1);
    const release = foreground.enter(); // the owner sends a message
    expect(gen.calls[0].signal.aborted).toBe(true);
    await tick(20);
    expect(calls).toHaveLength(1);
    release();
    await tick();
    expect(calls).toHaveLength(2);
    gen.calls[1].finish(FACTS);
    await tick();
    // and again during the episode call
    const again = foreground.enter();
    expect(gen.calls[2].signal.aborted).toBe(true);
    again();
    await tick();
    gen.calls[3].finish(EPISODE);
    const done = await job;
    expect(done.reason).toBe('done');
    expect(done.episode).toBeTruthy();
    expect(memory.listFacts({ status: 'all' }).map((f) => f.object)).toEqual(['pnpm']);
    expect(calls.map((c) => c.kind)).toEqual(['facts', 'facts', 'summary', 'summary']);
    expect(calls.every((c) => !c.busy)).toBe(true);
    db.close();
  });

  it("the owner's own memory work never waits for the gate (no deadlock inside an answer or run)", async () => {
    const { db, memory, service, foreground } = setup();
    const release = foreground.enter();
    const pnpm = memory.confirm(memory.addFact({ subject: 'user', predicate: 'prefers_package_manager', object: 'pnpm', kind: 'preference', confidence: 1 }).id);
    await service.embedItems(memory.missingVectors());
    expect(await state(service.blockFor('package manager?'))).toBe('resolved');
    expect(await state(service.remember({ subject: 'user', predicate: 'editor', object: 'vim', kind: 'preference' }))).toBe('resolved');
    expect(await state(service.lessonsFor('goal'))).toBe('resolved');
    expect((await service.forget('forget that I use pnpm')).fact.id).toBe(pnpm.id);
    release();
    db.close();
  });

  it('embedder calls of a job wait for the foreground too (facts saved, embedding held while an answer runs)', async () => {
    const { db, service, foreground, gen, embeds, chat } = setup();
    const job = service.extractChat(chat.id, { force: true });
    await tick();
    gen.calls[0].finish(FACTS);
    const release = foreground.enter(); // before the facts are embedded
    await tick(30);
    expect(embeds).toHaveLength(0);
    release();
    await tick();
    expect(embeds.length).toBeGreaterThan(0);
    gen.calls[1].finish(EPISODE);
    await job;
    expect(embeds.every((e) => !e.busy)).toBe(true);
    db.close();
  });

  it('an episode call stopped at shutdown leaves the chat unread, so it is redone (review fix)', async () => {
    const { db, memory, service, gen, chat } = setup();
    const before = memory.progress(chat.id);
    const job = service.extractChat(chat.id, { force: true });
    await tick();
    gen.calls[0].finish(FACTS);
    await tick();
    service.stop(); // the episode call is in flight
    await expect(job).rejects.toThrow('memory service stopped');
    expect(memory.progress(chat.id)).toBe(before);
    expect(memory.listFacts({ status: 'all' }).map((f) => f.object)).toEqual(['pnpm']); // kept; the redo skips it
    db.close();
  });

  it("a run's lesson waits for the foreground; a lesson lost at shutdown is made at the next start (review fix)", async () => {
    const { db, memory, service, foreground, calls } = setup();
    const at = new Date().toISOString();
    db.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at, ended_at)
      VALUES ('11111111-1111-4111-8111-111111111111', NULL, 'tidy the README', 'plan', 'local', 'm', 'v', 1, 'finished', ?, ?)`, at, at);
    const run = { id: '11111111-1111-4111-8111-111111111111', goal: 'tidy the README', mode: 'plan' };
    const release = foreground.enter(); // the next run already working
    const job = service.recordRun({ run, status: 'finished', final: {}, notes: [] });
    await tick(30);
    expect(calls).toHaveLength(0);
    service.stop(); // the owner stops the backend
    await expect(job).rejects.toThrow('memory service stopped');
    expect(memory.listEpisodes()).toHaveLength(0); // not written as if done
    release();
    db.close();
  });

  it('catch-up at start makes the missing lesson for a run that ended without an episode', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-'));
    roots.push(dir);
    const db = openDb(dir);
    const memory = createMemoryStore(db, { model: 'e' });
    const at = new Date().toISOString();
    db.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at, ended_at)
      VALUES ('22222222-2222-4222-8222-222222222222', NULL, 'tidy the README', 'plan', 'local', 'm', 'v', 1, 'finished', ?, ?)`, at, at);
    const prompts = [];
    const service = createMemoryService({
      store: db, memory, profile: { get: () => ({}) }, foreground: createForeground({ settleMs: 0 }),
      generate: async (prompt) => { prompts.push(prompt); return JSON.stringify({ summary: 'Tidied it.', outcome: 'success', lesson: 'Read the file first.' }); },
      embedDoc: async () => [1, 0], embedQuery: async () => [1, 0], estimate: (t) => t.length / 4, idleMs: 0,
    });
    expect(await service.catchUp()).toBe(1);
    expect(prompts[0]).toContain('Goal: tidy the README');
    expect(memory.listEpisodes()[0]).toMatchObject({ runId: '22222222-2222-4222-8222-222222222222', lessons: 'Read the file first.' });
    expect(memory.listFacts({ status: 'pending', kind: 'lesson' })).toHaveLength(1);
    expect(await service.catchUp()).toBe(0); // once only
    db.close();
  });

  it('stop() ends a job that is waiting for the foreground instead of hanging shutdown', async () => {
    const { db, service, foreground, chat } = setup();
    foreground.enter();
    const job = service.extractChat(chat.id, { force: true });
    await tick();
    service.stop();
    await expect(job).rejects.toThrow('memory service stopped');
    expect(await state(service.idle())).toBe('resolved');
    db.close();
  });
});

describe('memory jobs step aside (through the API, stub model)', () => {
  const TOKEN = 'f'.repeat(40);
  const HOST = '127.0.0.1:3997';
  let stub;
  let app;
  let server;
  let dataDir;

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-api-'));
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3997', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed' }));
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await app.locals.shutdown();
    await stub.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  // A raw request, so a test can hang up mid-answer (the Stop button). -> { done: Promise<{status, text, ms}>, abort }
  const call = (method, url, body) => {
    const started = Date.now();
    let req;
    const done = new Promise((resolve, reject) => {
      req = http.request({
        host: '127.0.0.1', port: server.address().port, method, path: url,
        headers: { Host: HOST, Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
      }, (res) => {
        let text = '';
        res.on('data', (d) => { text += d; });
        res.on('end', () => resolve({ status: res.statusCode, text, ms: Date.now() - started }));
        res.on('error', () => resolve({ status: 0, text, ms: Date.now() - started })); // we hung up (Stop)
      });
      req.on('error', (err) => (err.code === 'ECONNRESET' ? resolve({ status: 0, text: '', ms: Date.now() - started }) : reject(err)));
      req.end(body ? JSON.stringify(body) : undefined);
    });
    return { done, abort: () => req.destroy() };
  };
  const json = async (method, url, body) => JSON.parse((await call(method, url, body).done).text);
  const memoryCalls = () => stub.requests.filter((r) => r.memory);
  const waitFor = async (cond, ms = 3000) => {
    const end = Date.now() + ms;
    while (!cond()) { if (Date.now() > end) throw new Error('timed out'); await tick(10); }
  };

  it('PROOF: a slow memory call (1.5 s) does not delay a chat answer; it is cancelled at once and redone after', async () => {
    stub.state.memoryDelayMs = 1500;
    stub.state.oneGpu = true; // like Ollama: an answer queues behind a memory call in flight
    stub.state.memoryFacts = { facts: [{ subject: 'user', predicate: 'prefers_package_manager', object: 'pnpm', kind: 'preference', confidence: 0.95, quote: 'I use pnpm for new projects' }] };
    const chat = await json('POST', '/api/chats');
    await call('POST', '/api/chat', { chatId: chat.id, message: 'I use pnpm for new projects' }).done;
    const extract = call('POST', '/api/memory/extract', { chatId: chat.id });
    await waitFor(() => memoryCalls().length === 1);
    const first = memoryCalls()[0];

    const before = stub.requests.length;
    const answer = await call('POST', '/api/chat', { chatId: chat.id, message: 'what should I build today?' }).done;
    const answerCall = stub.requests.slice(before).find((r) => r.path === '/api/chat' && r.body.stream);
    expect(answer.status).toBe(200);
    expect(answer.text).toContain('event: done');
    expect(answer.ms).toBeLessThan(1000); // without the rule it queues behind the 1.5 s memory call (one GPU)
    expect(answerCall.queuedBehindMemory).toBeUndefined();
    expect(first.aborted).toBe(true);
    expect(first.endedAt).toBeLessThanOrEqual(answerCall.at); // cancelled before the answer's model call began
    expect(memoryCalls().filter((r) => r.at < answerCall.at)).toHaveLength(1);

    const done = JSON.parse((await extract.done).text);
    expect(done.reason).toBe('done');
    expect(done.facts.map((f) => f.object)).toEqual(['pnpm']);
    const redo = memoryCalls()[1];
    expect(redo.body.format.properties.facts).toBeTruthy();
    expect(redo.at).toBeGreaterThanOrEqual(answerCall.at);
    expect(redo.aborted).toBe(false);
    expect(app.locals.foreground.stats()).toMatchObject({ holders: 0 });
    expect(app.locals.foreground.stats().yielded).toBeGreaterThanOrEqual(1);
    stub.state.memoryDelayMs = 0;
    stub.state.oneGpu = false;
  });

  it('while an answer is streaming, a memory job makes no model call; Stop lets it go', async () => {
    stub.state.memoryFacts = { facts: [] };
    const chat = await json('POST', '/api/chats');
    await call('POST', '/api/chat', { chatId: chat.id, message: 'hello there' }).done;
    const slow = call('POST', '/api/chat', { chatId: chat.id, message: 'SLOW please' }); // streams until stopped
    await waitFor(() => app.locals.foreground.busy());
    const n = memoryCalls().length;
    const extract = call('POST', '/api/memory/extract', { chatId: chat.id });
    await tick(300);
    expect(memoryCalls().length).toBe(n); // waited
    slow.abort(); // the Stop button
    const done = JSON.parse((await extract.done).text);
    expect(done.reason).toBe('done');
    expect(memoryCalls().length).toBeGreaterThan(n);
    expect(app.locals.foreground.busy()).toBe(false);
  });

  it('an agent run holds the foreground while it works; its lesson call starts only after it ends', async () => {
    const busyDuringRun = [];
    stub.state.agentScript.push(() => { busyDuringRun.push(app.locals.foreground.busy()); return { tool_calls: [{ function: { name: 'finish', arguments: { summary: 'done', status: 'success', evidence: [], next_steps: [] } } }] }; });
    expect(app.locals.foreground.busy()).toBe(false);
    stub.state.lesson = { summary: 'nothing much', outcome: 'success', lesson: '' };
    stub.state.onMemory = (entry) => { entry.busy = app.locals.foreground.busy(); };
    const before = stub.requests.length;
    // no WORKSPACES in this app: drive the run service directly
    const { runId } = app.locals.runs.start({ goal: 'look around', workspace: dataDir, mode: 'plan' });
    await app.locals.runs.idle();
    await waitFor(() => app.locals.memory.listEpisodes().some((e) => e.runId === runId));
    expect(busyDuringRun).toEqual([true]);
    const lessonCall = stub.requests.slice(before).find((r) => r.body?.format?.properties?.lesson);
    const agentCalls = stub.requests.slice(before).filter((r) => r.body?.tools);
    expect(lessonCall.at).toBeGreaterThanOrEqual(Math.max(...agentCalls.map((r) => r.at)));
    expect(lessonCall.busy).toBe(false); // the run had let go when the lesson call reached the model
    expect(app.locals.foreground.busy()).toBe(false);
    stub.state.lesson = undefined;
    stub.state.onMemory = undefined;
  });
});
