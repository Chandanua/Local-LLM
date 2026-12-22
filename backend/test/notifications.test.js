// P5.4: the notification feed for the desktop app: the hub, GET /api/notifications/stream, POST /api/notifications, and the rule that the
// Windows toast is used only when no desktop app is listening.
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { createNotificationHub } from '../src/notify/hub.js';
import { startStubOllama } from './stubOllama.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';

describe('notification hub', () => {
  it('cleans what it is given, numbers it, and hands it to every listener', () => {
    const hub = createNotificationHub({ now: () => 5 });
    const a = []; const b = [];
    const stopA = hub.subscribe((i) => a.push(i));
    hub.subscribe((i) => b.push(i));
    expect(hub.listeners).toBe(2);
    const item = hub.publish({ title: 'Hi\nthere', body: 'x'.repeat(500), chatId: ID.toUpperCase(), runId: 'nope' });
    expect(item).toEqual({ id: 5000, at: 5, title: 'Hi there', body: 'x'.repeat(240), chatId: ID }); // ids start at the start time (ms) x 1000
    expect(a).toEqual([item]);
    expect(b).toEqual([item]);
    stopA();
    hub.publish({ body: 'two' });
    expect(a.length).toBe(1);
    expect(b.at(-1)).toMatchObject({ id: 5001, title: 'Jarvis', body: 'two' });
    expect(hub.listeners).toBe(1);
  });
  it('replays what a reconnecting listener missed, and survives a listener that throws', () => {
    const hub = createNotificationHub();
    const first = hub.publish({ body: 'one' }); hub.publish({ body: 'two' }); const shown = hub.publish({ body: 'three' });
    shown.toasted = false;
    hub.publish({ body: 'toasted' }).toasted = true; // had nobody listening: shown as a Windows toast already
    const got = [];
    hub.subscribe((i) => got.push(i.body), { after: first.id });
    expect(got).toEqual(['two', 'three']);
    hub.subscribe(() => { throw new Error('closed'); });
    const ok = [];
    hub.subscribe((i) => ok.push(i.body));
    hub.publish({ body: 'four' });
    expect(ok).toEqual(['four']);
  });
  it('ids of a restarted hub are larger than those of the one before, so a client that kept the last id still gets the new ones', () => {
    const before = createNotificationHub({ now: () => 1000 });
    const last = before.publish({ body: 'a' }).id;
    const after = createNotificationHub({ now: () => 2000 });
    after.publish({ body: 'b' });
    const got = [];
    after.subscribe((i) => got.push(i.body), { after: last });
    expect(got).toEqual(['b']);
  });
  it('keeps only the last 50', () => {
    const hub = createNotificationHub({ now: () => 0 });
    for (let i = 0; i < 80; i += 1) hub.publish({ body: String(i) });
    const got = [];
    hub.subscribe((i) => got.push(i.id), { after: -1 });
    expect(got.length).toBe(50);
    expect(got[0]).toBe(30);
  });
});

describe('notification routes', () => {
  const TOKEN = 'n'.repeat(40);
  const PORT = 3995;
  const HOST = `127.0.0.1:${PORT}`;
  let stub; let dataDir; let app; let server; let url; const toasts = [];
  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-notify-'));
    app = createApp(loadConfig({ API_TOKEN: TOKEN, PORT: String(PORT), DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', JOBS: 'true', JOBS_POLL_SECONDS: '3600' }),
      { notify: async (n) => { toasts.push(n); return { ok: true, method: 'balloon' }; } });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    url = `http://127.0.0.1:${server.address().port}`;
    await as(request(app).put('/api/settings/character')).send({ level: 'serious' }); // the way a notification travels is checked here, his jokes in character.test.js
  });
  afterAll(async () => {
    await new Promise((r) => server.close(r));
    await app.locals.shutdown();
    await stub.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });
  const as = (r) => r.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);

  // Opens the stream with a plain http client (supertest waits for the end, a stream has none). -> { events, close, until(n) }
  const openStream = (headers = {}) => new Promise((resolve, reject) => {
    const events = [];
    let buf = '';
    const waiting = [];
    const req = http.request(`${url}/api/notifications/stream`, { headers: { Host: HOST, Authorization: `Bearer ${TOKEN}`, ...headers } }, (res) => {
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        for (let i = buf.indexOf('\n\n'); i !== -1; i = buf.indexOf('\n\n')) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const [e, d] = block.split('\n');
          if (e?.startsWith('event:')) events.push({ event: e.slice(7), data: JSON.parse(d.slice(6)) });
        }
        for (const w of [...waiting]) if (events.length >= w.n) { waiting.splice(waiting.indexOf(w), 1); w.resolve(); }
      });
      resolve({ status: res.statusCode, type: res.headers['content-type'], events, close: () => req.destroy(),
        until: (n) => (events.length >= n ? Promise.resolve() : new Promise((r) => { waiting.push({ n, resolve: r }); })) });
    });
    req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
    req.end();
  });

  it('needs the token, checks its input, and delivers a posted notification to an open stream', async () => {
    expect((await request(app).get('/api/notifications/stream').set('Host', HOST)).status).toBe(401);
    expect((await request(app).post('/api/notifications').set('Host', HOST).send({ body: 'x' })).status).toBe(401);
    expect((await as(request(app).post('/api/notifications')).send({})).status).toBe(400);
    expect((await as(request(app).post('/api/notifications')).send({ body: '  ' })).status).toBe(400);
    expect((await as(request(app).post('/api/notifications')).send({ body: 5 })).status).toBe(400);

    const s = await openStream();
    expect(s.status).toBe(200);
    expect(s.type).toMatch(/text\/event-stream/);
    await s.until(1);
    expect(s.events[0].event).toBe('ready');
    const posted = await as(request(app).post('/api/notifications')).send({ title: 'T', body: 'hello', chatId: ID });
    expect(posted.status).toBe(201);
    expect(posted.body.delivered).toBe(1);
    await s.until(2);
    expect(s.events[1]).toMatchObject({ event: 'notification', data: { title: 'T', body: 'hello', chatId: ID } });
    s.close();
  });

  it('a reminder job reaches the desktop stream and the Windows toast stays quiet; with nobody listening the toast is the fallback', async () => {
    const later = new Date(Date.now() + 3600 * 1000).toISOString();
    const run = async (text) => {
      const made = await as(request(app).post('/api/jobs')).send({ type: 'reminder', payload: { text }, runAt: later });
      expect(made.status).toBe(201);
      expect((await as(request(app).post(`/api/jobs/${made.body.jobId}/run-now`))).status).toBe(200);
      await app.locals.jobs.idle();
      await new Promise((r) => setTimeout(r, 50));
      await app.locals.jobs.idle();
      return made.body.jobId;
    };
    const s = await openStream();
    await s.until(1);
    await run('watch me');
    await s.until(2);
    expect(s.events[1]).toMatchObject({ event: 'notification', data: { title: 'Reminder', body: 'watch me' } });
    expect(toasts.map((t) => t.body)).not.toContain('watch me');
    s.close();
    await new Promise((r) => setTimeout(r, 100)); // the server notices the closed stream
    await run('nobody listens');
    expect(toasts.map((t) => t.body)).toContain('nobody listens');
  });

  it('refuses a foreign Origin on the new routes, and a closed stream stops counting as a listener (so the Windows toast is used again)', async () => {
    expect((await as(request(app).post('/api/notifications')).set('Origin', 'https://evil.example').send({ body: 'x' })).status).toBe(403);
    const a = await openStream(); const b = await openStream();
    await a.until(1); await b.until(1);
    expect((await as(request(app).post('/api/notifications')).send({ body: 'two listeners' })).body.delivered).toBe(2);
    a.close(); b.close();
    await new Promise((r) => setTimeout(r, 150));
    expect((await as(request(app).post('/api/notifications')).send({ body: 'none left' })).body.delivered).toBe(0);
  });

  it('a stream that reconnects with Last-Event-ID gets what it missed', async () => {
    const first = (await as(request(app).post('/api/notifications')).send({ body: 'missed one' })).body.id;
    await as(request(app).post('/api/notifications')).send({ body: 'missed two' });
    const s = await openStream({ 'Last-Event-ID': String(first - 1) });
    await s.until(3);
    expect(s.events.filter((e) => e.event === 'notification').map((e) => e.data.body)).toEqual(['missed one', 'missed two']);
    s.close();
  });
});
