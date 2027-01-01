/* global Headers */
// P5.4: the pure parts of the desktop shell (desktop/src/lib). The Electron parts are checked live (see docs/STATUS.md).
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { parseEnv, readBackendSettings } from '../../desktop/src/lib/env.mjs';
import { mimeOf, resolveStatic } from '../../desktop/src/lib/files.mjs';
import { CSP, FORWARD_METHODS, forwardHeaders, isApiPath, proxyTarget } from '../../desktop/src/lib/proxy.mjs';
import { allowPermission, isOwnUrl, safeExternalUrl, titleColours, validHotkey } from '../../desktop/src/lib/security.mjs';
import { cleanNotification, createRateLimiter, hashFor } from '../../desktop/src/lib/notify.mjs';
import { createSseParser } from '../../desktop/src/lib/sse.mjs';
import { loadSettings, sanitizeSettings } from '../../desktop/src/lib/settings.mjs';
import { createBackendManager, findNode } from '../../desktop/src/lib/backend.mjs';

const TOKEN = 'T'.repeat(40);
const ID = '123e4567-e89b-42d3-a456-426614174000';

describe('env', () => {
  it('reads only API_TOKEN and PORT, with quotes, comments and CRLF', () => {
    const env = parseEnv(`# comment\r\nAPI_TOKEN="${TOKEN}"\r\nPORT=3002 # port\r\nexport OTHER=secret\nDATA_DIR=D:\\x\n`);
    expect(env).toEqual({ API_TOKEN: TOKEN, PORT: '3002' });
  });
  it('reports a missing, short or wrong value without ever echoing the token', () => {
    expect(readBackendSettings('PORT=3001').error).toMatch(/API_TOKEN/);
    expect(readBackendSettings('API_TOKEN=short').error).toMatch(/API_TOKEN/);
    const bad = readBackendSettings(`API_TOKEN=${TOKEN}\nPORT=abc`);
    expect(bad.error).toMatch(/PORT/);
    expect(JSON.stringify(bad)).not.toContain(TOKEN);
    expect(readBackendSettings(`API_TOKEN=${TOKEN}`)).toEqual({ token: TOKEN, port: 3001 });
    expect(readBackendSettings(`API_TOKEN=${TOKEN}\nPORT=3002`)).toEqual({ token: TOKEN, port: 3002 });
  });
  it('a variable already in the environment wins over the file, as it does for the backend child (Node --env-file rule)', () => {
    const other = 'O'.repeat(40);
    expect(readBackendSettings(`API_TOKEN=${TOKEN}\nPORT=3002`, { PORT: '4000', API_TOKEN: other })).toEqual({ token: other, port: 4000 });
    expect(readBackendSettings(`API_TOKEN=${TOKEN}`, {})).toEqual({ token: TOKEN, port: 3001 });
  });
});

describe('static files', () => {
  const root = path.resolve('/srv/dist');
  it('maps / to index.html and keeps every path inside the root', () => {
    expect(resolveStatic(root, '/')).toBe(path.join(root, 'index.html'));
    expect(resolveStatic(root, '/assets/app.js')).toBe(path.join(root, 'assets', 'app.js'));
    for (const bad of ['/../secret', '/a/../../b', '/%2e%2e/x', '/a%2f..%2f..%2fb', '/a\\b', '/x\0y', '/%zz', '//..//etc']) expect(resolveStatic(root, bad)).toBeNull();
  });
  it('gives wasm and modules the right types', () => {
    expect(mimeOf('a.wasm')).toBe('application/wasm');
    expect(mimeOf('a.mjs')).toMatch(/javascript/);
    expect(mimeOf('x.unknown')).toBe('application/octet-stream');
  });
});

describe('proxy', () => {
  it('forwards only /api/ paths and the usual methods', () => {
    expect(isApiPath('/api/chats')).toBe(true);
    for (const p of ['/api', '/API/chats', '/apix', '/index.html', '/api/../x']) expect(isApiPath(p)).toBe(false);
    expect([...FORWARD_METHODS].sort()).toEqual(['DELETE', 'GET', 'PATCH', 'POST', 'PUT']);
    expect(proxyTarget(3002, '/api/health', '?a=1')).toBe('http://127.0.0.1:3002/api/health?a=1');
  });
  it('adds the token and drops origin, cookie, referer, host and any token the page tried to send', () => {
    const incoming = new Headers({ 'content-type': 'application/json', origin: 'app://jarvis', cookie: 'a=b', referer: 'app://jarvis/', authorization: 'Bearer page-made-up', accept: 'text/event-stream' });
    const out = forwardHeaders(incoming, TOKEN);
    expect(out).toEqual({ 'content-type': 'application/json', accept: 'text/event-stream', authorization: `Bearer ${TOKEN}` });
  });
  it('the content security policy allows only our own origin, wasm and blob workers', () => {
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).toContain("connect-src 'self'");
    expect(CSP).toContain("object-src 'none'");
    expect(CSP).not.toMatch(/'unsafe-eval'|\*|https?:/);
  });
});

describe('security decisions', () => {
  it('knows its own pages and refuses the rest', () => {
    expect(isOwnUrl('app://jarvis/')).toBe(true);
    expect(isOwnUrl('app://jarvis/?quick=1#chat=x')).toBe(true);
    expect(isOwnUrl('app://evil/')).toBe(false);
    expect(isOwnUrl('https://example.com/')).toBe(false);
    expect(isOwnUrl('file:///C:/x.html')).toBe(false);
    expect(isOwnUrl('http://localhost:5173/', 'http://localhost:5173')).toBe(true);
    expect(isOwnUrl('http://localhost:5173/')).toBe(false);
    expect(isOwnUrl('not a url')).toBe(false);
  });
  it('lets only web addresses open in the browser', () => {
    expect(safeExternalUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(titleColours({ back: '#151618', ink: '#F5f6f7' })).toEqual({ color: '#151618', symbolColor: '#F5f6f7' });
    for (const bad of [null, {}, { back: '#151618' }, { back: 'red', ink: '#ffffff' }, { back: '#15161', ink: '#ffffff' }, { back: ['#151618'], ink: '#ffffff' }]) expect(titleColours(bad)).toBeNull();
    for (const bad of ['file:///C:/Windows/x.exe', 'javascript:alert(1)', 'ms-msdt:/x', 'app://jarvis/', 'https://user:pw@example.com/', 'x'.repeat(3000), 5, null]) expect(safeExternalUrl(bad)).toBeNull();
  });
  it('allows the microphone for our pages and nothing else', () => {
    const own = { requestingUrl: 'app://jarvis/', mediaTypes: ['audio'] };
    expect(allowPermission('media', own)).toBe(true);
    expect(allowPermission('media', { ...own, mediaTypes: ['audio', 'video'] })).toBe(false);
    expect(allowPermission('media', { requestingUrl: 'https://example.com/', mediaTypes: ['audio'] })).toBe(false);
    for (const p of ['geolocation', 'notifications', 'clipboard-read', 'display-capture', 'openExternal', 'fullscreen']) expect(allowPermission(p, own)).toBe(false);
  });
  it('accepts normal hotkeys only', () => {
    for (const ok of ['Alt+Space', 'Ctrl+Alt+Space', 'CommandOrControl+Shift+J', 'Ctrl+F12']) expect(validHotkey(ok)).toBe(true);
    for (const bad of ['Space', 'Alt+', 'Alt+Space+X', 'Alt+Space; calc', '', 5, 'Ctrl+Alt+Shift+Super+K']) expect(validHotkey(bad)).toBe(false);
  });
});

describe('notifications', () => {
  it('cleans text, keeps only real ids and never returns control characters', () => {
    expect(cleanNotification({ title: 'Hi\nthere', body: 'a\u0007b', chatId: ID.toUpperCase(), runId: 'nope' })).toEqual({ title: 'Hi there', body: 'a b', chatId: ID });
    expect(cleanNotification({ title: 'x'.repeat(500), body: 'y'.repeat(900) })).toMatchObject({ title: 'x'.repeat(80), body: 'y'.repeat(240) });
    expect(cleanNotification({ body: 'only a body' })).toEqual({ title: 'Jarvis', body: 'only a body' });
    for (const bad of [null, 'text', [], 5, {}]) expect(cleanNotification(bad)).toBeNull();
    expect(cleanNotification({ title: 'T', body: '', chatId: '../x' })).toEqual({ title: 'T', body: '' });
  });
  it('limits how many are shown', () => {
    let t = 0;
    const ok = createRateLimiter({ max: 3, windowMs: 1000, now: () => t });
    expect([ok(), ok(), ok(), ok()]).toEqual([true, true, true, false]);
    t = 1500;
    expect(ok()).toBe(true);
  });
  it('builds the page address a click opens, from ids only', () => {
    expect(hashFor({ chatId: ID })).toBe(`#chat=${ID}`);
    expect(hashFor({ runId: ID })).toBe(`#view=jobs&run=${ID}`);
    expect(hashFor({ chatId: '"><script>' })).toBe('#view=chat');
    expect(hashFor()).toBe('#view=chat');
  });
  it('reads a stream cut at any place', () => {
    const seen = [];
    const p = createSseParser((n, d) => seen.push([n, d]));
    const text = ': ping\n\nevent: notification\ndata: {"id":1,"title":"A"}\n\nevent: notification\ndata: {"id":2}\n\n';
    for (const ch of text) p.push(ch);
    expect(seen).toEqual([['notification', { id: 1, title: 'A' }], ['notification', { id: 2 }]]);
  });
});

describe('settings file', () => {
  it('keeps only known, valid values', () => {
    expect(sanitizeSettings({ backendDir: 'E:\\x\\backend', hotkey: 'Ctrl+Alt+Space', extra: 1 })).toEqual({ backendDir: 'E:\\x\\backend', hotkey: 'Ctrl+Alt+Space' });
    expect(sanitizeSettings({ backendDir: 5, hotkey: 'rm -rf' })).toEqual({});
    expect(loadSettings('x', () => { throw new Error('missing'); })).toEqual({});
    expect(loadSettings('x', () => '{not json')).toEqual({});
  });
});

describe('backend manager', () => {
  const fakeChild = () => {
    const listeners = {};
    const handlers = new Proxy({}, { get: (_, n) => (...args) => (listeners[n] ?? []).forEach((f) => f(...args)) }); // handlers.exit(1) fires every 'exit' listener
    return { on: (n, f) => { (listeners[n] ??= []).push(f); }, stdout: { on() {} }, stderr: { on() {} }, stdin: { end: () => {} }, handlers };
  };
  // A port that answers like our backend: without a token 401 {error:{code:'UNAUTHORIZED'}}, with the token 200. `live()` says whether anything listens.
  const backendFetch = (live, seen = []) => async (url, init) => {
    seen.push(init?.headers?.authorization ?? null);
    if (!live()) throw new Error('connection refused');
    return init?.headers?.authorization === `Bearer ${TOKEN}`
      ? { ok: true, status: 200 }
      : { ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED' } }) };
  };
  const OPTS = { nodePath: 'node', backendDir: 'b', envFile: 'e', port: 3002, token: TOKEN };

  it('reuses a backend that already answers and never stops it', async () => {
    let spawned = 0;
    const killed = [];
    const m = createBackendManager({ spawn: () => { spawned += 1; return fakeChild(); }, fetchFn: backendFetch(() => true), kill: (c) => killed.push(c) });
    expect(await m.start(OPTS)).toEqual({ ok: true, reused: true });
    await m.stop();
    expect(spawned).toBe(0);
    expect(killed).toEqual([]);
  });
  it('never sends the token to something on the port that is not our backend', async () => {
    const seen = [];
    let t = 0;
    const other = async (url, init) => { seen.push(init?.headers?.authorization ?? null); return { ok: true, status: 200, json: async () => ({}) }; }; // answers 200 to everyone
    const m = createBackendManager({ spawn: () => fakeChild(), fetchFn: other, kill() {}, sleep: async () => { t += 30000; }, now: () => t });
    expect((await m.start({ ...OPTS, timeoutMs: 60000 })).error).toMatch(/did not answer/);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((h) => h === null)).toBe(true);
  });
  it('starts one with a pipe on stdin, waits for the health answer, and asks it to stop cleanly before killing', async () => {
    let answers = 0;
    const killed = [];
    const calls = [];
    const child = fakeChild();
    let stdinEnded = 0;
    child.stdin.end = () => { stdinEnded += 1; child.handlers.exit(0); }; // a backend that obeys: it exits when stdin closes
    const m = createBackendManager({
      spawn: (cmd, args, opts) => { calls.push({ cmd, args, opts }); return child; },
      fetchFn: async (url, init) => { answers += 1; const up = answers > 6; return !up ? Promise.reject(new Error('refused')) : (init?.headers?.authorization ? { ok: true, status: 200 } : { ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHORIZED' } }) }); },
      kill: (c) => killed.push(c), sleep: async () => {},
    });
    expect(await m.start(OPTS)).toEqual({ ok: true, reused: false });
    expect(calls[0].args).toEqual(['--env-file-if-exists=e', 'server.js']);
    expect(calls[0].opts).toMatchObject({ cwd: 'b', stdio: ['pipe', 'pipe', 'pipe'] });
    expect(calls[0].opts.env.JARVIS_PARENT_STDIN).toBe('1');
    expect(JSON.stringify(calls)).not.toContain(TOKEN); // the token reaches the child only through its own .env file
    await m.stop();
    expect(stdinEnded).toBe(1);
    expect(killed).toEqual([]); // it left by itself
    await m.stop();
    expect(stdinEnded).toBe(1);
  });
  it('kills the process tree when it does not leave within the grace time', async () => {
    const killed = [];
    const child = fakeChild(); // ignores stdin
    let live = false;
    const m = createBackendManager({ spawn: () => child, fetchFn: backendFetch(() => live), kill: (c) => killed.push(c), sleep: async () => { live = true; } });
    expect((await m.start(OPTS)).ok).toBe(true);
    await m.stop({ graceMs: 100 });
    expect(killed).toEqual([child]);
  });
  it('tells the app when the backend it started dies by itself later, but not when it was asked to stop', async () => {
    const child = fakeChild();
    const exits = [];
    let live = false;
    const m = createBackendManager({ spawn: () => child, fetchFn: backendFetch(() => live), kill() {}, sleep: async () => { live = true; }, onExit: (c) => exits.push(c) });
    await m.start(OPTS);
    child.handlers.exit(3);
    expect(exits).toEqual([3]);
    expect(m.owned).toBe(false);
    const child2 = fakeChild();
    child2.stdin.end = () => child2.handlers.exit(0);
    const m2 = createBackendManager({ spawn: () => child2, fetchFn: backendFetch(() => live), kill() {}, sleep: async () => {}, onExit: (c) => exits.push(c) });
    await m2.start(OPTS);
    await m2.stop();
    expect(exits).toEqual([3]);
  });
  it('quitting while it starts ends the start quietly', async () => {
    const child = fakeChild();
    let m;
    m = createBackendManager({ spawn: () => child, fetchFn: backendFetch(() => false), kill() {}, sleep: async () => { await m.stop({ graceMs: 0 }); } });
    const r = await m.start(OPTS);
    expect(r).toMatchObject({ ok: false, closing: true });
  });
  it('says so when the process dies while starting, and when Node is missing', async () => {
    const dies = fakeChild();
    const m = createBackendManager({ spawn: () => dies, fetchFn: backendFetch(() => false), kill() {}, sleep: async () => { dies.handlers.exit(1); } });
    expect((await m.start(OPTS)).error).toMatch(/stopped while starting/);
    expect((await m.start({ ...OPTS, nodePath: null })).error).toMatch(/Node/);
  });
  it('finds node on PATH', () => {
    const exe = process.platform === 'win32' ? 'node.exe' : 'node';
    const exists = (f) => f === path.join('tools', exe); // (names without drive letters: the PATH separator differs between Windows and Linux)
    expect(findNode(['bin', 'tools'].join(path.delimiter), exists)).toBe(path.join('tools', exe));
    expect(findNode(['bin', '', `"tools"`].join(path.delimiter), exists)).toBe(path.join('tools', exe)); // empty entries and quotes are skipped / removed
    expect(findNode('', exists)).toBeNull();
  });
});
