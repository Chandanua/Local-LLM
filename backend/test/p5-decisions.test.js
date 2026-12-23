// Owner decisions after P5: the screen picture comes from the desktop app, browser clicks are checked against the bank list, the bank list is
// editable in Settings, and text from the clipboard or the screen leaves the run history when the run ends.
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { createAgentBrowser } from '../src/browser/agent-browser.js';
import { blockedReason } from '../src/browser/blocked-sites.js';
import { loadConfig } from '../src/config/index.js';
import { createCaptureBridge } from '../src/screen/bridge.js';
import { createHost } from '../src/sandbox/host.js';
import { createRegistry } from '../src/tools/registry.js';
import { startStubOllama } from './stubOllama.js';
import { sseEvents } from '../eval/sse.mjs';
import { cleanRequest, DESKTOP_HEADER, fitPng, orderDisplays, physicalSize, sourceFor } from '../../desktop/src/lib/capture.mjs';
import { isApiPath } from '../../desktop/src/lib/proxy.mjs';
import { createWebProxy } from '../src/browser/proxy.js';
import { createRedactor } from '../src/agent/private-text.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const dirs = [];
const tmp = (p) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), p)); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* a database file still closing */ } } });

describe('the capture bridge', () => {
  const fakeApp = () => { const sent = []; return { sent, closed: false, send(event, data) { sent.push([event, data]); }, close() { this.closed = true; } }; };

  it('nobody listens -> not available, and a request fails at once', async () => {
    const bridge = createCaptureBridge();
    expect(bridge.available()).toBe(false);
    await expect(bridge.request({})).rejects.toMatchObject({ code: 'NO_DESKTOP' });
  });
  it('asks the desktop app and hands over its picture; each id works once', async () => {
    const bridge = createCaptureBridge(); const app = fakeApp();
    bridge.attach(app);
    const wait = bridge.request({ monitor: 1, ocr: true });
    const [event, data] = app.sent.at(-1);
    expect([event, data]).toEqual(['capture', { id: expect.any(String), monitor: 1, ocr: true, maxWidth: 1280 }]);
    expect(cleanRequest(data)).toEqual(data); // the desktop side accepts exactly what the backend sends
    const body = { ok: true, jpeg: JPEG.toString('base64'), png: PNG.toString('base64'), width: 1280, height: 720, monitors: 2 };
    expect(bridge.answer('invented', body)).toBe(false);
    expect(bridge.answer(data.id, body)).toBe(true);
    expect(await wait).toEqual({ jpeg: JPEG, png: PNG, width: 1280, height: 720, monitors: 2 });
    expect(bridge.answer(data.id, body)).toBe(false);
  });
  it('refuses what is not a picture, reports the reason of a failure, and does not wait for ever', async () => {
    const bridge = createCaptureBridge({ timeoutMs: 30 }); const app = fakeApp();
    bridge.attach(app);
    const ask = (body) => { const p = bridge.request({}); if (body) bridge.answer(app.sent.at(-1)[1].id, body); return p; };
    await expect(ask({ ok: true, jpeg: Buffer.from('<html>').toString('base64') })).rejects.toMatchObject({ code: 'CAPTURE_FAILED' });
    await expect(ask({ ok: true, jpeg: JPEG.toString('base64'), png: Buffer.from('nope').toString('base64') })).rejects.toMatchObject({ code: 'CAPTURE_FAILED' });
    await expect(ask({ ok: false, message: 'there is no monitor 5' })).rejects.toThrow('there is no monitor 5');
    await expect(ask(null)).rejects.toMatchObject({ code: 'TIMEOUT' });
  });
  it('Stop, a closed desktop app and a second desktop app all end a waiting request', async () => {
    const bridge = createCaptureBridge(); const one = fakeApp(); const two = fakeApp();
    const detachOne = bridge.attach(one);
    const stop = new AbortController();
    const stopped = bridge.request({}, { signal: stop.signal }); stop.abort();
    await expect(stopped).rejects.toMatchObject({ code: 'CANCELLED' });
    const replaced = bridge.request({});
    const detachTwo = bridge.attach(two);
    await expect(replaced).rejects.toThrow(/took over/);
    expect(one.closed).toBe(true);
    detachOne(); // the old stream closing late must not cut off the new one
    expect(bridge.available()).toBe(true);
    const gone = bridge.request({}); detachTwo();
    await expect(gone).rejects.toThrow(/went away/);
    expect(bridge.available()).toBe(false);
  });
});

describe('the desktop side of the capture', () => {
  it('takes only requests in the exact shape, never wider than 1280', () => {
    const id = '0b6f1c1e-1111-4222-8333-444455556666';
    expect(cleanRequest({ id, monitor: 0, ocr: false, maxWidth: 9999 }).maxWidth).toBe(1280);
    for (const bad of [null, 'x', {}, { id: '../x' }, { id, monitor: -1 }, { id, monitor: 8 }, { id, monitor: '0' }, { id, ocr: 'yes' }, { id, maxWidth: 0 }]) expect(cleanRequest(bad), JSON.stringify(bad)).toBeNull();
  });
  it('monitor 0 is the primary one; the right source is chosen by its id, never guessed between monitors', () => {
    const displays = [{ id: 5, bounds: { x: 1920 } }, { id: 7, bounds: { x: 0 } }, { id: 6, bounds: { x: -1920 } }];
    const ordered = orderDisplays(displays, 7);
    expect(ordered.map((d) => d.id)).toEqual([7, 6, 5]);
    expect(sourceFor([{ display_id: '5' }, { display_id: '7' }], ordered[0], 3)).toEqual({ display_id: '7' });
    expect(sourceFor([{ display_id: '' }, { display_id: '' }], ordered[0], 2)).toBeNull();
    expect(sourceFor([{ display_id: '' }], ordered[0], 1)).toEqual({ display_id: '' });
    expect(physicalSize({ size: { width: 1536, height: 864 }, scaleFactor: 1.25 })).toEqual({ width: 1920, height: 1080 });
  });
  it('a picture that is too large for the backend is made smaller, or left out', () => {
    const image = (width) => ({ getSize: () => ({ width }), toPNG: () => Buffer.alloc(width * 1000), resize: ({ width: w }) => image(w) });
    expect(fitPng(image(1000), 2000000).length).toBe(1000000);
    expect(fitPng(image(4000), 2300000).length).toBe(2250000);
    expect(fitPng(image(90000), 1000)).toBeNull();
  });
  it('the page can never reach the capture routes through the app proxy, in any spelling', () => {
    for (const p of ['/api/desktop', '/api/desktop/capture/stream', '/api/DESKTOP/capture/x', '/api/%64esktop/capture/x', '/api/%2564esktop/capture/x', '/api//desktop/capture/stream', '/api/desktop%2fcapture']) expect(isApiPath(p), p).toBe(false);
    for (const p of ['/api/chat', '/api/desktops', '/api/chats/x']) expect(isApiPath(p), p).toBe(true);
  });
});

describe('the agent browser and the bank list', () => {
  const text = (t, isError = false) => ({ content: [{ type: 'text', text: t }], isError });
  const REMOTE = ['browser_navigate', 'browser_navigate_back', 'browser_click', 'browser_snapshot', 'browser_close', 'browser_tabs', 'browser_handle_dialog', 'browser_file_upload'].map((name) => ({ name }));
  const at = (url, body = '- paragraph [ref=e1]: secret text') => text(`### Page\n- Page URL: ${url}\n- Page Title: T\n### Snapshot r1\n\`\`\`yaml\n${body}\n\`\`\``);
  const setup = (pages, own = []) => {
    const calls = []; let i = 0;
    const call = vi.fn(async (name, args) => { calls.push([name, args]); return name === 'browser_snapshot' ? pages[Math.min(i++, pages.length - 1)] : text('ok'); });
    const browser = createAgentBrowser({ proxy: { start: async () => 'http://127.0.0.1:9', stop: async () => {}, takeBlocked: () => [] }, blocked: (u) => blockedReason(u, own) });
    const registry = createRegistry(browser.tools(REMOTE, call), { exposeFor: () => ['*'] });
    return { calls, registry, run: (name, args = {}) => registry.call(name, args, {}) };
  };
  const link = (name, href, ref = 'e6') => `- link "${name}" [ref=${ref}] [cursor=pointer]:\n  - /url: ${href}`;

  it('a link to a bank, one of your own banks or a download is refused before you are asked', async () => {
    for (const [href, own] of [['https://www.paypal.com/pay', []], ['https://my.localbank.example/x', ['localbank.example']], ['/files/setup.exe', []]]) {
      const { registry, run, calls } = setup([at('https://docs.example.com/a', link('Go', href))], own);
      await run('browser_navigate', { url: 'https://docs.example.com/a' });
      expect((await registry.precheck('browser_click', { target: 'e6' }, {})).error.code, href).toBe('BLOCKED_SITE');
      expect(calls.some(([n]) => n === 'browser_click')).toBe(false);
    }
    const { registry, run } = setup([at('https://docs.example.com/a', link('Go', '/more'))]);
    await run('browser_navigate', { url: 'https://docs.example.com/a' });
    expect(await registry.precheck('browser_click', { target: 'e6' }, {})).toBeNull();
  });
  it('a button, script or redirect that leads to a bank: the page is closed and nothing of it is returned', async () => {
    const start = at('https://docs.example.com/a', '- button "Continue" [ref=e6] [cursor=pointer]');
    const { registry, run, calls } = setup([start, start, at('https://secure.chase.com/login')]);
    await run('browser_navigate', { url: 'https://docs.example.com/a' });
    expect(await registry.precheck('browser_click', { target: 'e6' }, {})).toBeNull(); // the button does not say where it goes
    const { result } = await run('browser_click', { target: 'e6' });
    expect(result.error.code).toBe('BLOCKED_SITE');
    expect(JSON.stringify(result)).not.toContain('secret text');
    expect(calls.at(-1)[0]).toBe('browser_close');
    expect((await registry.precheck('browser_click', { target: 'e6' }, {})).error.code).toBe('NO_PAGE');
  });
});

describe('an embedded bank page', () => {
  const text = (t) => ({ content: [{ type: 'text', text: t }], isError: false });
  const REMOTE = ['browser_navigate', 'browser_navigate_back', 'browser_click', 'browser_snapshot', 'browser_close', 'browser_tabs', 'browser_handle_dialog', 'browser_file_upload'].map((name) => ({ name }));
  it('nothing in it can be clicked, and its short links are read as links of that page', async () => {
    const body = ['- iframe [ref=e2]:', '  - /baseURI: https://checkout.stripe.com/pay', '  - button "Pay now" [ref=f1e5] [cursor=pointer]', '- iframe [ref=e3]:', '  - /baseURI: https://widgets.example.org/x/', '  - link "Go" [ref=f2e5] [cursor=pointer]:', '    - /url: /setup.exe', '  - button "Play" [ref=f2e6] [cursor=pointer]'].join('\n');
    const snap = text(`### Page\n- Page URL: https://shop.example.com/\n- Page Title: T\n### Snapshot r1\n\`\`\`yaml\n${body}\n\`\`\``);
    const browser = createAgentBrowser({ proxy: { start: async () => '', stop: async () => {}, takeBlocked: () => [] }, blocked: (u) => blockedReason(u) });
    const registry = createRegistry(browser.tools(REMOTE, async (name) => (name === 'browser_snapshot' ? snap : text('ok'))), { exposeFor: () => ['*'] });
    await registry.call('browser_navigate', { url: 'https://shop.example.com/' }, {});
    const click = async (target) => (await registry.precheck('browser_click', { target }, {}))?.error.code ?? null;
    expect([await click('f1e5'), await click('f2e5'), await click('f2e6')]).toEqual(['BLOCKED_SITE', 'BLOCKED_SITE', null]);
  });
  it('the proxy refuses the connection itself, before any name is looked up (a page that is only passed through)', async () => {
    const asked = [];
    const own = ['mybank.example'];
    const proxy = createWebProxy({ barred: (h) => blockedReason(`https://${h}/`, own), resolve: async (h) => { asked.push(h); throw new Error('no lookup in a test'); } });
    const { port } = new URL(await proxy.start());
    const connect = (target) => new Promise((resolve) => { const s = net.connect(port, '127.0.0.1', () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: x\r\n\r\n`)); s.once('data', (d) => { s.destroy(); resolve(Number(String(d).split(' ')[1])); }); });
    expect([await connect('checkout.stripe.com:443'), await connect('login.mybank.example:443'), await connect('docs.example.com:443')]).toEqual([403, 403, 502]);
    expect(asked).toEqual(['docs.example.com']);
    expect(proxy.takeBlocked().map((b) => [b.target, b.code])).toEqual([['checkout.stripe.com:443', 'BLOCKED_SITE'], ['login.mybank.example:443', 'BLOCKED_SITE']]);
    own.length = 0; // the list is live
    expect(await connect('login.mybank.example:443')).toBe(502);
    await proxy.stop();
  });
});

describe('finding private text again', () => {
  const T = 'Meeting notes: call the dentist on Friday morning, code hunter2-blue-9931 for the door';
  const redact = createRedactor([{ text: T, label: 'clipboard text' }]);
  const M = `[clipboard text, ${T.length} characters]`;
  it('a copy, a part of it, another layout, and the key alone', () => {
    expect(redact(`It says: ${T}`)).toBe(`It says: ${M}`);
    expect(redact('You must CALL the dentist\n on friday morning, right?')).toBe(`You must ${M}, right?`);
    expect(redact('the code is hunter2-blue-9931.')).toBe(`the code is ${M}.`);
    expect(redact({ a: ['x', T], runId: T, n: 3, z: null })).toEqual({ a: ['x', M], runId: T, n: 3, z: null });
  });
  it('ordinary sentences stay as they are, and so does everything when there is no private text', () => {
    expect(redact('The meeting is on Friday morning.')).toBe('The meeting is on Friday morning.');
    expect(createRedactor([])(T)).toBe(T);
  });
});

describe('through the backend', () => {
  const TOKEN = 'test-token-decisions-0123456789abcdef-xyz';
  const HOST = 'localhost:3994';
  const SECRET = 'my-private-clipboard-words';
  let stub; let app;
  const as = (req) => req.set('Host', HOST).set('Authorization', `Bearer ${TOKEN}`);
  const make = (dataDir, deps = {}) => createApp(loadConfig({ API_TOKEN: TOKEN, PORT: '3994', DATA_DIR: dataDir, OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', TTS: 'false', JOBS: 'false', MCP: 'false', BLOCKED_DOMAINS: 'envbank.example' }), deps);

  beforeAll(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    stub = await startStubOllama();
    const captureBridge = createCaptureBridge();
    const host = createHost({
      platform: () => true, capture: { available: () => true, request: async () => ({ jpeg: JPEG, png: PNG, width: 9, height: 9, monitors: 1 }) },
      ocr: { recognize: async () => SECRET }, run: async () => ({ text: SECRET }),
    });
    app = make(tmp('p5d-'), { host, captureBridge });
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); vi.restoreAllMocks(); });

  it.each([['clipboard_read', {}, /read 26 characters/], ['screenshot', { ocr: true }, /./], ['clipboard_write', { text: SECRET }, /wrote 26 characters/]])('%s: the text is used, then gone from the whole database when the run ends', async (name, args, summary) => {
    const live = [];
    for (const id of ['scr', 'clip']) app.locals.control.apply({ id, level: 1 }); // with a card, so that its small print is checked as well
    const done = app.locals.runs.runTool({ goal: 'Look at my screen and my clipboard', asked: true, name, args, onEvent: (event, data) => { live.push([event, data]); if (event === 'approval_request') as(request(app).post(`/api/runs/${data.runId}/approve`)).send({ approvalId: data.approvalId, decision: 'allow' }).then(() => {}); } });
    const out = await done;
    expect(out.ok).toBe(true);
    if (name !== 'clipboard_write') expect(JSON.stringify(out.result)).toContain(SECRET); // the caller (the model) did get it
    const db = app.locals.db;
    for (const table of ['steps', 'approvals', 'audit', 'runs']) expect(JSON.stringify(db.all(`SELECT * FROM ${table}`)), table).not.toContain(SECRET);
    const step = db.get("SELECT result_json FROM steps WHERE run_id = ? AND kind = 'tool'", out.runId);
    expect(JSON.parse(step.result_json).summary).toMatch(summary);
    const shown = JSON.stringify((await as(request(app).get(`/api/runs/${out.runId}`))).body);
    expect(shown).not.toContain(SECRET);
    expect(shown).toContain('removed');
    const trace = (await as(request(app).get(`/api/runs/${out.runId}/trace`))).body; // the wait for your OK is still paired with your answer
    const wait = JSON.stringify(trace).match(/"kind":"waiting"|Waited for your OK/);
    expect(wait).not.toBeNull();
    const ids = db.all("SELECT result_json FROM steps WHERE run_id = ? AND kind = 'approval'", out.runId).map((r) => JSON.parse(r.result_json).approvalId);
    expect(ids[0]).toBeTruthy();
    expect(ids[0]).toBe(ids[1]);
    // not in the raw database files either (freed pages, write-ahead file)
    for (const f of fs.readdirSync(path.dirname(db.path))) { const full = path.join(path.dirname(db.path), f); if (fs.statSync(full).isFile()) expect(fs.readFileSync(full).includes(SECRET), f).toBe(false); }
  });

  it('the backend stopped in the middle of a run: the text goes at the next start, also where it was passed on', async () => {
    const dataDir = tmp('p5d-crash-');
    const one = make(dataDir);
    const db = one.locals.db; const at = new Date().toISOString();
    db.run(`INSERT INTO runs (id, goal, mode, tier, model, prompt_version, policy_version, status, started_at) VALUES ('r1', 'save my clipboard', 'act', 'local', 'm', 'p', 'v', 'running', ?)`, at);
    const step = (kind, tool, args, result) => db.run('INSERT INTO steps (run_id, n, kind, tool, args_json, result_json, created_at) VALUES (?, 1, ?, ?, ?, ?, ?)', 'r1', kind, tool, args && JSON.stringify(args), JSON.stringify(result), at);
    step('tool', 'clipboard_read', {}, { toolCallId: 't1.1', ok: true, summary: 'read 26 characters from the clipboard', result: { text: SECRET, length: 26 } });
    step('tool', 'write_file', { path: 'notes.txt', content: `# Notes\n${SECRET}\n` }, { toolCallId: 't2.1', ok: true, summary: 'written' });
    step('final', null, null, { status: 'finished', summary: `Saved: ${SECRET}`, evidence: [{ claim: SECRET, tool_result_id: 't1.1' }] });
    await one.locals.shutdown();
    const two = make(dataDir);
    const rows = two.locals.db.all("SELECT kind, tool, args_json, result_json FROM steps WHERE run_id = 'r1' ORDER BY id");
    expect(JSON.stringify(rows)).not.toContain(SECRET);
    expect(JSON.parse(rows[1].args_json)).toEqual({ path: 'notes.txt', content: '# Notes\n[clipboard text, 26 characters]\n' });
    expect(JSON.parse(rows[2].result_json)).toMatchObject({ summary: 'Saved: [clipboard text, 26 characters]', evidence: [{ tool_result_id: 't1.1' }] });
    await two.locals.shutdown();
  });

  it('Settings: your own banks are checked, saved, in force at once, and still there after a restart', async () => {
    const first = (await as(request(app).get('/api/settings/blocked-sites'))).body;
    expect(first).toMatchObject({ fromEnv: ['envbank.example'], own: [] });
    expect(first.builtIn).toContain('paypal.com');
    for (const bad of [{}, { domains: 'x' }, { domains: ['not a domain'] }, { domains: [1] }, { domains: Array(201).fill('a.example') }]) expect((await as(request(app).put('/api/settings/blocked-sites')).send(bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    const ok = await as(request(app).put('/api/settings/blocked-sites')).send({ domains: ['https://www.MyBank.example/login', 'other.example', 'other.example'] });
    expect(ok.body.own).toEqual(['mybank.example', 'other.example']);

    const dataDir = tmp('p5d-restart-');
    const run = async () => ({ opened: true });
    const one = make(dataDir);
    await as(request(one).put('/api/settings/blocked-sites')).send({ domains: ['mybank.example'] });
    await one.locals.shutdown();
    const two = make(dataDir, { host: createHost({ platform: () => true, run, blockedDomains: [] }) });
    expect((await as(request(two).get('/api/settings/blocked-sites'))).body.own).toEqual(['mybank.example']);
    const out = await two.locals.runs.runTool({ goal: 'x', name: 'open_path', args: { target: 'https://login.mybank.example/' } }); // the policy denies it: no card
    expect(out).toMatchObject({ ok: false, decision: 'deny' });
    await two.locals.shutdown();
  });

  it('a plain browser: "what is on my screen?" says it needs the desktop app, with no card and no picture', async () => {
    const plain = make(tmp('p5d-plain-'), { host: createHost({ platform: () => true, capture: createCaptureBridge() }) });
    const chatId = (await as(request(plain).post('/api/chats')).send({})).body.id;
    const events = sseEvents((await as(request(plain).post('/api/chat')).send({ chatId, message: 'what is on my screen?' })).text);
    expect(events.some((e) => e.event === 'approval')).toBe(false);
    expect(events.filter((e) => e.event === 'token').map((e) => e.data.t).join('')).toMatch(/^Screen questions need the desktop app/);
    await plain.locals.shutdown();
  });

  it('the capture routes: only the main process of the desktop app, only a waiting id, bigger than the normal body limit', async () => {
    const post = (p = '/api/desktop/capture/abc-not-waiting') => as(request(app).post(p)).set(DESKTOP_HEADER);
    expect((await request(app).post('/api/desktop/capture/abc').set('Host', HOST).set(DESKTOP_HEADER).send({ ok: true })).status).toBe(401);
    expect((await post().send({ ok: true, jpeg: 'A'.repeat(4 * 1024 * 1024) })).status).toBe(404);
    expect((await post().send({ ok: true, jpeg: 'A'.repeat(18 * 1024 * 1024) })).status).toBe(413);
    expect((await post('/api/desktop/other').send({ x: 'A'.repeat(3 * 1024 * 1024) })).status).toBe(413);
    // what comes through the Vite proxy has the token but is a browser request
    for (const spelling of ['/api/desktop/capture/stream', '/api/DESKTOP/capture/stream']) {
      expect((await as(request(app).get(spelling))).status).toBe(403);
      expect((await as(request(app).get(spelling)).set(DESKTOP_HEADER).set('Sec-Fetch-Site', 'cross-site')).status).toBe(403);
      expect((await as(request(app).get(spelling)).set(DESKTOP_HEADER).set('Origin', 'http://localhost:5173')).status).toBe(403);
    }
  });
});
