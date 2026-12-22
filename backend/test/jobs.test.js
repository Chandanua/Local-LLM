// P4.3: durable jobs. The scheduler with a fake clock (tick() by hand), the notifier, the handlers, and the API with
// background indexing on the stub model.
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDb } from '../src/db/index.js';
import { createScheduler, MISSED_WINDOW_MS, nextCron } from '../src/jobs/scheduler.js';
import { createNotifier, NOTIFY_SCRIPT } from '../src/jobs/notify.js';
import { createHandlers } from '../src/jobs/handlers.js';
import { createForeground } from '../src/lib/foreground.js';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { startStubOllama } from './stubOllama.js';
import { sseEvents } from '../eval/sse.mjs';

const roots = [];
const freshDb = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-'));
  roots.push(dir);
  return { dir, db: openDb(dir) };
};
afterAll(() => { for (const r of roots) { try { fs.rmSync(r, { recursive: true, force: true }); } catch { /* open db */ } } });
const quiet = { warn: () => {}, log: () => {} };
const MIN = 60 * 1000;

// A clock the test moves; handlers that record calls and can be told to fail or hang.
function rig({ db = freshDb().db, start = Date.parse('2026-12-20T10:00:00Z'), foreground = createForeground({ settleMs: 0 }) } = {}) {
  let t = start;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const calls = [];
  const behaviour = { fail: 0, hang: false };
  const make = (lane) => ({
    lane,
    validate: (p) => (p.bad ? 'payload.bad is not allowed' : null),
    run: (p, ctx) => {
      calls.push({ lane, p, attempt: ctx.attempt, at: t });
      if (behaviour.hang) return new Promise((_, reject) => ctx.signal.addEventListener('abort', () => reject(ctx.signal.reason), { once: true }));
      if (behaviour.fail > 0) { behaviour.fail -= 1; return Promise.reject(new Error('boom')); }
      ctx.progress(1, 1);
      return Promise.resolve({ ok: true, n: calls.length });
    },
  });
  const handlers = { work: make('model'), ping: make('light'), other: make('model') };
  const sched = (opts = {}) => createScheduler({ store: db, handlers, foreground, now: clock.now, log: quiet, ...opts });
  return { db, clock, calls, behaviour, handlers, foreground, sched, s: sched() };
}

describe('a reminder that rings, with his character (1B.12)', () => {
  const ring = async (text, line = 'Your bottle feels ignored.') => {
    const shown = [];
    const say = (event, plain, { serious }) => ({ text: serious ? plain : `${plain}. ${line}`, joke: serious ? '' : line });
    const { reminder } = createHandlers({ notify: async (n) => { shown.push(n.body); return { ok: true, method: 'toast' }; }, say });
    await reminder.run({ text }, { job: { title: 'x' } });
    return shown[0];
  };
  it('one line behind the text; plain for medicine, losses and long texts; the text itself is always whole', async () => {
    expect(await ring('drink water')).toBe('drink water. Your bottle feels ignored.');
    for (const plain of ['take my tablets', 'call the hospital about my results', 'pay the rent, last day', 'visit grandma\'s grave']) expect(await ring(plain), plain).toBe(plain);
    const long = 'a'.repeat(200);
    expect(await ring(long, 'b'.repeat(60))).toBe(long);
  });
});

describe('scheduler (card P4.3)', () => {
  it('checks what it is given', () => {
    const { s } = rig();
    expect(() => s.enqueue('nope', {})).toThrow('unknown job type');
    expect(() => s.enqueue('work', [])).toThrow('payload must be an object');
    expect(() => s.enqueue('work', { bad: 1 })).toThrow('payload.bad is not allowed');
    expect(() => s.enqueue('work', {}, { cron: 'every day' })).toThrow(/cron/);
    expect(() => s.enqueue('work', {}, { runAt: 'tomorrow' })).toThrow('runAt');
    expect(() => s.enqueue('work', {}, { maxAttempts: 0 })).toThrow('maxAttempts');
    expect(() => s.enqueue('work', {}, { title: '   ' })).toThrow('title');
    try { s.enqueue('nope'); } catch (err) { expect(err.status).toBe(400); }
  });

  it('runs a due job once and records the result in the row and in job_runs', async () => {
    const { s, calls } = rig();
    const job = s.enqueue('work', { x: 1 }, { title: 'Work' });
    expect(job).toMatchObject({ status: 'queued', attempts: 0, maxAttempts: 3, title: 'Work' });
    expect(s.tick()).toBe(1);
    await s.idle();
    expect(calls).toHaveLength(1);
    expect(s.get(job.id)).toMatchObject({ status: 'done', attempts: 1, lastResult: { ok: true, n: 1 }, lastError: null, progress: null });
    expect(s.runsOf(job.id)).toMatchObject([{ attempt: 1, status: 'done', result: { ok: true } }]);
    expect(s.tick()).toBe(0); // done jobs do not run again
  });

  it('a job due later waits for its time', async () => {
    const { s, clock, calls } = rig();
    s.enqueue('work', {}, { runAt: new Date(clock.now() + 2 * MIN).toISOString() });
    s.tick();
    clock.advance(MIN);
    s.tick();
    expect(calls).toHaveLength(0);
    clock.advance(MIN);
    s.tick();
    await s.idle();
    expect(calls).toHaveLength(1);
  });

  it('retries with exponential backoff up to max_attempts, then fails (bounded)', async () => {
    const { s, clock, calls, behaviour } = rig();
    behaviour.fail = 5;
    const job = s.enqueue('work', {});
    s.tick(); await s.idle();
    expect(s.get(job.id)).toMatchObject({ status: 'queued', attempts: 1, lastError: 'boom' });
    expect(Date.parse(s.get(job.id).runAt) - clock.now()).toBe(30000);
    clock.advance(29000); s.tick(); await s.idle();
    expect(calls).toHaveLength(1);
    clock.advance(1000); s.tick(); await s.idle();
    expect(Date.parse(s.get(job.id).runAt) - clock.now()).toBe(60000); // doubled
    clock.advance(60000); s.tick(); await s.idle();
    expect(s.get(job.id)).toMatchObject({ status: 'failed', attempts: 3, lastError: 'boom' });
    clock.advance(60 * MIN); s.tick(); await s.idle();
    expect(calls).toHaveLength(3);
    expect(s.runsOf(job.id).map((r) => r.status)).toEqual(['failed', 'failed', 'failed']);
  });

  it('a cron job moves to its next time after a run, and after its attempts run out', async () => {
    const { s, clock, behaviour } = rig({ start: new Date(2026, 11, 21, 8, 29).getTime() }); // Monday 08:29 local
    const job = s.enqueue('work', {}, { cron: '30 8 * * 1-5' });
    expect(Date.parse(job.runAt)).toBe(new Date(2026, 11, 21, 8, 30).getTime());
    clock.advance(MIN);
    s.tick(); await s.idle();
    expect(s.get(job.id)).toMatchObject({ status: 'queued', attempts: 0 });
    expect(Date.parse(s.get(job.id).runAt)).toBe(new Date(2026, 11, 22, 8, 30).getTime());
    behaviour.fail = 3;
    clock.advance(24 * 60 * MIN);
    for (let i = 0; i < 3; i += 1) { s.tick(); await s.idle(); clock.advance(5 * MIN); }
    expect(s.get(job.id)).toMatchObject({ status: 'queued', attempts: 0, lastError: 'boom' });
    expect(Date.parse(s.get(job.id).runAt)).toBe(new Date(2026, 11, 23, 8, 30).getTime());
    expect(nextCron('0 9 * * *', new Date(2026, 11, 21, 9, 0).getTime())).toBe(new Date(2026, 11, 22, 9, 0).getTime());
  });

  it('model jobs wait while a chat answer or run is working and run one at a time; light jobs never wait', async () => {
    const { s, calls, foreground, behaviour } = rig();
    const release = foreground.enter();
    s.enqueue('work', {});
    s.enqueue('ping', {});
    expect(s.tick()).toBe(1);
    await s.idle();
    expect(calls.map((c) => c.lane)).toEqual(['light']);
    release();
    behaviour.hang = true;
    s.enqueue('other', {});
    expect(s.tick()).toBe(1); // one model job only
    s.enqueue('ping', {});
    expect(s.tick()).toBe(1); // a reminder still goes while a model job runs
    expect(calls.map((c) => c.lane)).toEqual(['light', 'model', 'light']);
    await s.stop();
  });

  it('survives a crash: a new process puts the abandoned job back and runs it (attempt not counted)', async () => {
    const { db, s, sched, behaviour, calls } = rig();
    behaviour.hang = true;
    const job = s.enqueue('work', {});
    s.tick(); // process A starts it ... and dies (never stopped)
    expect(db.get('SELECT status FROM jobs WHERE id = ?', job.id).status).toBe('running');
    behaviour.hang = false;
    const b = sched();
    b.recover();
    expect(b.get(job.id)).toMatchObject({ status: 'queued', attempts: 0 });
    expect(b.runsOf(job.id)[0]).toMatchObject({ status: 'interrupted' });
    b.tick(); await b.idle();
    expect(b.get(job.id)).toMatchObject({ status: 'done', attempts: 1 });
    expect(calls).toHaveLength(2);
  });

  it('the card check in small: a reminder for 2 minutes, the backend restarts after 1, it still runs on time, attempts 1', async () => {
    const { s, sched, clock, calls } = rig();
    const job = s.enqueue('ping', { text: 'stretch' }, { runAt: new Date(clock.now() + 2 * MIN).toISOString() });
    clock.advance(MIN);
    s.tick();
    await s.stop(); // backend stops
    const b = sched(); // and starts again
    b.recover();
    b.tick();
    expect(calls).toHaveLength(0);
    clock.advance(MIN);
    b.tick(); await b.idle();
    expect(calls).toHaveLength(1);
    expect(b.get(job.id)).toMatchObject({ status: 'done', attempts: 1 });
  });

  it('missed while the laptop was off: a one-off older than 24 h fails with a note; a cron job older than 24 h skips ahead', async () => {
    const { s, sched, clock, calls } = rig();
    const old = s.enqueue('work', {}, { runAt: new Date(clock.now() + MIN).toISOString() });
    const daily = s.enqueue('work', {}, { cron: '0 9 * * *' });
    await s.stop();
    clock.advance(3 * MISSED_WINDOW_MS); // off for three days
    const b = sched();
    b.recover();
    expect(b.get(old.id).status).toBe('failed');
    expect(b.get(old.id).lastError).toMatch(/more than 24 hours ago/);
    expect(Date.parse(b.get(daily.id).runAt)).toBeGreaterThan(clock.now());
    expect(b.get(daily.id).lastError).toMatch(/missed/);
    b.tick(); await b.idle();
    expect(calls).toHaveLength(0);
  });

  it('a cron job missed by less than 24 h runs once at start, then moves to its next time', async () => {
    const { s, sched, clock, calls } = rig({ start: new Date(2026, 11, 21, 8, 0).getTime() });
    const daily = s.enqueue('work', {}, { cron: '0 9 * * *' });
    await s.stop();
    clock.advance(5 * 60 * MIN); // off from 08:00 to 13:00: missed 09:00
    const b = sched();
    b.recover();
    b.tick(); await b.idle();
    b.tick(); await b.idle();
    expect(calls).toHaveLength(1);
    expect(Date.parse(b.get(daily.id).runAt)).toBe(new Date(2026, 11, 22, 9, 0).getTime());
  });

  it('a job missed by a few hours runs once at start', async () => {
    const { s, sched, clock, calls } = rig();
    const job = s.enqueue('work', {}, { runAt: new Date(clock.now() + MIN).toISOString() });
    await s.stop();
    clock.advance(3 * 60 * MIN);
    const b = sched();
    b.recover();
    b.tick(); await b.idle();
    b.tick(); await b.idle();
    expect(calls).toHaveLength(1);
    expect(b.get(job.id).status).toBe('done');
  });

  it('pause, resume, run now and delete', async () => {
    const { s, calls, clock, behaviour } = rig();
    const job = s.enqueue('work', {}, { runAt: new Date(clock.now() + 60 * MIN).toISOString() });
    expect(s.pause(job.id).status).toBe('paused');
    expect(() => s.pause(job.id)).toThrow('cannot be paused');
    expect(s.runNow(job.id).status).toBe('queued');
    s.tick(); await s.idle();
    expect(calls).toHaveLength(1);
    expect(() => s.resume(job.id)).toThrow('cannot be resumed');
    // a running job: pause takes effect when it ends; delete cancels it
    behaviour.hang = true;
    const long = s.enqueue('work', {});
    s.tick();
    expect(s.pause(long.id).running).toBe(true);
    expect(() => s.runNow(long.id)).toThrow('running now');
    expect(s.remove(long.id)).toBe(true);
    await s.idle();
    expect(s.get(long.id)).toBeNull();
    expect(s.remove(long.id)).toBe(false);
    expect(s.pause('11111111-1111-4111-8111-111111111111')).toBeNull();
  });

  it('stop() cancels a running job and puts it back as queued without counting the attempt', async () => {
    const { s, behaviour } = rig();
    behaviour.hang = true;
    const job = s.enqueue('work', {});
    s.tick();
    await s.stop();
    expect(s.get(job.id)).toMatchObject({ status: 'queued', attempts: 0 });
    expect(s.runsOf(job.id)[0].status).toBe('interrupted');
  });

  it('runs a job at its time even when the regular pass is a minute away (own timer)', async () => {
    const { db } = freshDb();
    const ran = [];
    const s = createScheduler({ store: db, handlers: { ping: { lane: 'light', run: async () => { ran.push(Date.now()); } } }, pollMs: 60000, log: quiet });
    s.start();
    const due = Date.now() + 300;
    s.enqueue('ping', {}, { runAt: new Date(due).toISOString() });
    s.enqueue('ping', {}, { runAt: new Date(due + 60 * MIN).toISOString() }); // a later one does not push the first back
    s.tick();
    await new Promise((r) => setTimeout(r, 900));
    await s.stop();
    expect(ran).toHaveLength(1);
    expect(ran[0] - due).toBeGreaterThanOrEqual(-20);
    expect(ran[0] - due).toBeLessThan(400);
  });

  it('renews the lease while a long job runs (so another worker would not take it)', async () => {
    const { db } = freshDb();
    let finish;
    const handlers = { slow: { lane: 'model', run: () => new Promise((r) => { finish = r; }) } };
    const s = createScheduler({ store: db, handlers, leaseMs: 1500, log: quiet, foreground: createForeground({ settleMs: 0 }) });
    const job = s.enqueue('slow', {});
    s.tick();
    const first = Date.parse(s.get(job.id).leaseUntil);
    await new Promise((r) => setTimeout(r, 1200));
    expect(Date.parse(s.get(job.id).leaseUntil)).toBeGreaterThan(first);
    finish('ok');
    await s.idle();
    expect(s.get(job.id).leaseUntil).toBeNull();
  });
});

describe('notify (book 8.5.3 template)', () => {
  const fakeSpawn = (out, code = 0) => {
    const seen = {};
    const spawn = (cmd, args, opts) => {
      Object.assign(seen, { cmd, args, env: opts.env });
      const handlers = {};
      const stream = (name) => ({ on: (ev, fn) => { handlers[`${name}:${ev}`] = fn; } });
      const child = { stdout: stream('out'), stderr: stream('err'), on: (ev, fn) => { handlers[ev] = fn; }, kill: () => {} };
      setTimeout(() => { handlers['out:data']?.(out); handlers.close?.(code); }, 1);
      return child;
    };
    return { spawn, seen };
  };

  it('the script is fixed text: title and body travel only in environment variables, capped at 200', async () => {
    const { spawn, seen } = fakeSpawn('balloon\n');
    const notify = createNotifier({ spawn, platform: 'win32' });
    const evil = `"; Remove-Item C:\\ -Recurse; $(calc)\n${'x'.repeat(300)}`;
    expect(await notify({ title: 'Reminder', body: evil })).toEqual({ ok: true, method: 'balloon' });
    expect(seen.cmd).toBe('powershell.exe');
    expect(seen.args.at(-1)).toBe(NOTIFY_SCRIPT);
    expect(seen.args.join(' ')).not.toContain('Remove-Item');
    expect(seen.env.LLM_NOTIFY_BODY).toHaveLength(200);
    expect(seen.env.LLM_NOTIFY_BODY).not.toContain('\n');
    expect(seen.env.LLM_NOTIFY_TITLE).toBe('Reminder');
    expect(Object.keys(seen.env).filter((k) => /TOKEN|KEY|SECRET|NODE_ENV|VITEST/i.test(k))).toEqual([]); // a minimal environment
  });

  it('reports a failure instead of throwing; no Windows desktop -> not ok', async () => {
    expect(await createNotifier({ spawn: fakeSpawn('', 1).spawn, platform: 'win32' })({ title: 't', body: 'b' })).toMatchObject({ ok: false });
    expect(await createNotifier({ platform: 'linux', log: quiet })({ title: 't', body: 'b' })).toMatchObject({ ok: false, method: 'none' });
    const { spawn, seen } = fakeSpawn('toast');
    expect(await createNotifier({ spawn, platform: 'win32' })({ title: '', body: '   ' })).toEqual({ ok: true, method: 'toast' });
    expect(seen.env.LLM_NOTIFY_BODY).toBe('(no text)');
  });
});

describe('job handlers', () => {
  const fg = createForeground({ settleMs: 0 });
  const ctx = (extra = {}) => ({ job: { title: 'T' }, signal: new AbortController().signal, attempt: 1, progress: () => {}, ...extra });

  it('reminder: notifies; a notification that fails makes the job fail (so it is retried)', async () => {
    const shown = [];
    const h = createHandlers({ notify: async (n) => { shown.push(n); return { ok: true, method: 'balloon' }; }, resolveWorkspace: () => ({}) });
    expect(h.reminder.validate({ text: '' })).toMatch(/1 to 200/);
    expect(h.reminder.validate({ text: 'x'.repeat(201) })).toMatch(/1 to 200/);
    expect(await h.reminder.run({ text: 'stretch' }, ctx())).toMatchObject({ notified: 'balloon' });
    expect(shown).toEqual([{ title: 'Reminder', body: 'stretch', urgent: true }]);
    const bad = createHandlers({ notify: async () => ({ ok: false, error: 'no desktop' }), resolveWorkspace: () => ({}) });
    await expect(bad.reminder.run({ text: 'x' }, ctx())).rejects.toThrow('no desktop');
  });

  it('agent_run: only plan or act, only a WORKSPACES folder', () => {
    const h = createHandlers({ resolveWorkspace: (w) => (w === 'E:\\ok' || w === undefined ? { workspace: 'E:\\ok' } : { error: 'workspace must be one of the folders in WORKSPACES' }) });
    expect(h.agent_run.validate({ goal: 'g', mode: 'auto' })).toMatch(/plan or act/);
    expect(h.agent_run.validate({ goal: '' })).toMatch(/goal/);
    expect(h.agent_run.validate({ goal: 'g', workspace: 'C:\\Windows' })).toMatch(/WORKSPACES/);
    expect(h.agent_run.validate({ goal: 'g' })).toBeNull();
  });

  it('index_document: embeds the missing vectors batch by batch with progress, then clears the indexing mark', async () => {
    const vectors = new Set();
    const rows = Array.from({ length: 70 }, (_, i) => ({ rowId: i + 1, text: `chunk ${i}`, title: 'big.log' }));
    const marks = [];
    const indexStore = {
      listFiles: () => [{ fileId: 'abc', chunks: 70 }],
      vectorCount: () => vectors.size,
      missingVectors: (c, f, limit) => rows.filter((r) => !vectors.has(r.rowId)).slice(0, limit),
      setVectors: (c, rs, es) => { expect(es).toHaveLength(rs.length); rs.forEach((r) => vectors.add(r.rowId)); },
      setFileExtra: (c, f, patch) => marks.push(patch),
    };
    const batches = [];
    const h = createHandlers({ indexStore, foreground: fg, embedBatch: 32, embedDocs: async (items) => { batches.push(items.length); return items.map(() => [1, 0]); } });
    const progress = [];
    const result = await h.index_document.run({ chatId: '11111111-1111-4111-8111-111111111111', fileId: 'abc', name: 'big.log' }, ctx({ progress: (d, t) => progress.push([d, t]) }));
    expect(batches).toEqual([32, 32, 6]);
    expect(progress).toEqual([[0, 70], [32, 70], [64, 70], [70, 70]]);
    expect(result).toEqual({ chunks: 70, vectors: 70 });
    expect(marks).toEqual([{ indexing: null }]);
    const gone = createHandlers({ indexStore: { ...indexStore, listFiles: () => [] }, foreground: fg, embedDocs: async () => [] });
    expect(await gone.index_document.run({ chatId: '11111111-1111-4111-8111-111111111111', fileId: 'abc' }, ctx())).toEqual({ skipped: 'the file or its chat was removed' });
  });
});

describe('jobs API and background indexing (stub model)', () => {
  const TOKEN = 'j'.repeat(40);
  const HOST = '127.0.0.1:3996';
  let stub;
  let app;
  let dataDir;
  const shown = [];
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobs-api-'));
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3996', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed',
      JOBS: 'true', JOBS_POLL_SECONDS: '3600',
    }), { notify: async (n) => { shown.push(n); return { ok: true, method: 'balloon' }; } });
    await as(request(app).put('/api/settings/character')).send({ level: 'serious' }); // the facts are checked here, his jokes in character.test.js
  });
  afterAll(async () => {
    await app.locals.shutdown();
    await stub.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('creates, lists, shows, pauses, resumes, runs now and deletes jobs; checks its input', async () => {
    const bad = (body) => as(request(app).post('/api/jobs')).send(body);
    expect((await bad({ type: 'index_document', payload: {} })).status).toBe(400); // internal only
    expect((await bad({ type: 'reminder', payload: { text: '' } })).body.error.message).toMatch(/1 to 200/);
    expect((await bad({ type: 'reminder', payload: { text: 'x' }, cron: 'sometimes' })).status).toBe(400);
    expect((await bad({ type: 'reminder', payload: { text: 'x' }, runAt: 'soon' })).status).toBe(400);
    expect((await bad({ type: 'agent_run', payload: { goal: 'g' } })).body.error.message).toMatch(/WORKSPACES/);

    const later = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const made = await bad({ type: 'reminder', payload: { text: 'drink water' }, runAt: later });
    expect(made.status).toBe(201);
    const id = made.body.jobId;
    expect(made.body.job).toMatchObject({ type: 'reminder', title: 'Reminder: drink water', status: 'queued', runAt: later });
    expect((await as(request(app).get('/api/jobs'))).body.jobs.map((j) => j.id)).toContain(id);
    expect((await as(request(app).post(`/api/jobs/${id}/pause`))).body.job.status).toBe('paused');
    expect((await as(request(app).post(`/api/jobs/${id}/pause`))).status).toBe(409);
    expect((await as(request(app).post(`/api/jobs/${id}/resume`))).body.job.status).toBe('queued');
    expect((await as(request(app).post(`/api/jobs/${id}/run-now`))).status).toBe(200);
    await app.locals.jobs.idle();
    await new Promise((r) => setTimeout(r, 50));
    await app.locals.jobs.idle();
    const shownJob = (await as(request(app).get(`/api/jobs/${id}`))).body;
    expect(shownJob.job).toMatchObject({ status: 'done', attempts: 1, lastResult: { notified: 'balloon' } });
    expect(shownJob.runs).toMatchObject([{ attempt: 1, status: 'done' }]);
    expect(shown).toContainEqual({ title: 'Reminder', body: 'drink water', urgent: true });
    expect((await as(request(app).delete(`/api/jobs/${id}`))).status).toBe(204);
    expect((await as(request(app).get(`/api/jobs/${id}`))).status).toBe(404);
    expect((await as(request(app).delete(`/api/jobs/${id}`))).status).toBe(404);
    expect((await as(request(app).post('/api/jobs/nope/pause'))).status).toBe(404);
    expect((await request(app).get('/api/jobs').set('Host', HOST)).status).toBe(401);
  });

  it('decision D5: a big upload answers at once (status indexing, keyword search works), a job embeds it with progress', async () => {
    const chat = (await as(request(app).post('/api/chats'))).body;
    const lines = Array.from({ length: 9000 }, (_, i) => `2026-12-20 10:${String(i % 60).padStart(2, '0')} INFO worker ${i} step ok`);
    lines[4000] = '2026-12-20 10:40 ERROR PGW-4471 payment gateway timed out';
    const big = Buffer.from(lines.join('\n'));
    const up = await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', big, 'big.log');
    expect(up.status).toBe(200);
    const report = up.body.files[0];
    expect(report.status).toBe('indexing');
    expect(report.chunks).toBeGreaterThan(64);
    expect(report.jobId).toBeTruthy();
    // before the job: the chunks are there, no vectors, keyword search finds the error line
    const store = app.locals.indexStore;
    const lexical = store.lexicalSearch(chat.id, 'PGW-4471', 5);
    expect(lexical.length).toBeGreaterThan(0);
    await app.locals.jobs.idle();
    for (let i = 0; i < 50 && app.locals.jobs.get(report.jobId).status !== 'done'; i += 1) {
      await new Promise((r) => setTimeout(r, 50));
      await app.locals.jobs.idle();
    }
    const job = app.locals.jobs.get(report.jobId);
    expect(job).toMatchObject({ type: 'index_document', status: 'done', attempts: 1, lastResult: { chunks: report.chunks, vectors: report.chunks } });
    expect(store.vectorCount(chat.id, report.fileId)).toBe(report.chunks);
    const file = (await as(request(app).get(`/api/documents?chatId=${chat.id}`))).body.files.find((f) => f.fileId === report.fileId);
    expect(file.indexing).toBeUndefined();
    // a small file in the same upload path is still indexed at once
    const small = await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', Buffer.from('a short note about pnpm'), 'note.txt');
    expect(small.body.files[0]).toMatchObject({ status: 'indexed' });
    expect(small.body.files[0].jobId).toBeUndefined();
  });

  it('a question about a file that is still indexing is answered from it (keyword hits count while vectors are missing)', async () => {
    const chat = (await as(request(app).post('/api/chats'))).body;
    const lines = Array.from({ length: 9000 }, (_, i) => `2026-12-20 10:${String(i % 60).padStart(2, '0')} INFO worker ${i} batch processed`);
    lines[5000] = '2026-12-20 11:41 ERROR payment-gateway PGW-4471 upstream timed out; order 88123 left pending';
    const release = app.locals.foreground.enter(); // a chat answer elsewhere holds the model: the index job waits
    try {
      const up = await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', Buffer.from(lines.join('\n')), 'late.log');
      const report = up.body.files[0];
      expect(report.status).toBe('indexing');
      expect(app.locals.indexStore.vectorCount(chat.id, report.fileId)).toBe(0);
      const res = await as(request(app).post('/api/chat')).send({
        chatId: chat.id, message: 'Which order was left pending, and what was the error?', attachments: [report.fileId], ragDebug: true,
      });
      const events = sseEvents(res.text);
      if (!events.some((e) => e.event === 'done')) throw new Error(`no done event: ${res.status} ${res.text.slice(0, 300)}`);
      const done = events.find((e) => e.event === 'done').data;
      expect(done.ragDebug.gate.decision).toBe('cite');
      expect(done.ragDebug.final.filter((c) => c.injected).map((c) => c.text).join(' ')).toContain('88123');
    } finally {
      release();
    }
  });

  // The file of a big upload whose job is gone, failed or was missed: it must not say "indexing" for ever.
  describe('when the index job ends without finishing', () => {
    const fileOf = async (chat, fileId) => (await as(request(app).get(`/api/documents?chatId=${chat.id}`))).body.files.find((f) => f.fileId === fileId);
    const upload = async (chat, name) => {
      const lines = Array.from({ length: 9000 }, (_, i) => `2026-12-20 10:${String(i % 60).padStart(2, '0')} INFO ${name} ${i} batch processed`);
      lines[5000] = '2026-12-20 11:41 ERROR payment-gateway PGW-4471 upstream timed out; order 88123 left pending';
      const file = Buffer.from(lines.join('\n'));
      return { file, report: (await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', file, `${name}.log`)).body.files[0] };
    };
    const settle = async (jobId, done) => {
      for (let i = 0; i < 100 && !done(app.locals.jobs.get(jobId)); i += 1) { await new Promise((r) => setTimeout(r, 30)); await app.locals.jobs.idle(); }
    };

    it('deleted half-way: not "indexing" any more, still answers by keywords, and the same file again finishes the work', async () => {
      const chat = (await as(request(app).post('/api/chats'))).body;
      const release = app.locals.foreground.enter();
      let report; let file;
      try {
        ({ report, file } = await upload(chat, 'deleted'));
        expect((await fileOf(chat, report.fileId)).indexing).toBe(report.jobId);
        expect((await as(request(app).delete(`/api/jobs/${report.jobId}`))).status).toBe(204);
        const after = await fileOf(chat, report.fileId);
        expect(after.indexing).toBeUndefined();
        expect(after.keywordsOnly).toBe(true);
        const res = await as(request(app).post('/api/chat')).send({ chatId: chat.id, message: 'Which order was left pending, and what was the error?', attachments: [report.fileId], ragDebug: true });
        expect(sseEvents(res.text).find((e) => e.event === 'done').data.ragDebug.gate.decision).toBe('cite');
      } finally { release(); }
      const again = (await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', file, 'deleted.log')).body.files[0];
      expect(again).toMatchObject({ status: 'indexing', fileId: report.fileId, chunks: report.chunks });
      expect(again.jobId).not.toBe(report.jobId);
      await settle(again.jobId, (j) => j.status === 'done');
      const end = await fileOf(chat, report.fileId);
      expect([end.indexing, end.keywordsOnly]).toEqual([undefined, undefined]);
      expect(app.locals.indexStore.vectorCount(chat.id, report.fileId)).toBe(report.chunks);
      expect((await as(request(app).post('/api/upload')).field('chatId', chat.id).attach('files', file, 'deleted.log')).body.files[0].warnings).toEqual(['duplicate, skipped']);
    });

    it('failed three times: "indexing" while it is tried again, not after the last try; "run now" brings it back', async () => {
      const chat = (await as(request(app).post('/api/chats'))).body;
      stub.state.embedFails = true;
      let report;
      try {
        ({ report } = await upload(chat, 'failing'));
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          if (attempt > 1) app.locals.jobs.runNow(report.jobId);
          await settle(report.jobId, (j) => !j.running && j.attempts === attempt);
          expect(app.locals.jobs.get(report.jobId)).toMatchObject({ attempts: attempt, status: attempt < 3 ? 'queued' : 'failed' });
          expect((await fileOf(chat, report.fileId)).indexing).toBe(attempt < 3 ? report.jobId : undefined);
        }
        expect((await fileOf(chat, report.fileId)).keywordsOnly).toBe(true);
      } finally { stub.state.embedFails = false; }
      app.locals.jobs.runNow(report.jobId);
      await settle(report.jobId, (j) => j.status === 'done');
      const end = await fileOf(chat, report.fileId);
      expect([end.indexing, end.keywordsOnly]).toEqual([undefined, undefined]);
    });
  });
});
