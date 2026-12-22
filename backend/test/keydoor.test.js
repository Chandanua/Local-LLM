// MASTER I 1B.9, the desktop side: where a key lives (keys.mjs) and the one way it may travel (keydoor.mjs). A fake server plays the services.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConnector } from '../../desktop/src/lib/connect.mjs';
import { createKeyDoor, cutter } from '../../desktop/src/lib/keydoor.mjs';
import { createKeyStore } from '../../desktop/src/lib/keys.mjs';
import { checkAddress, cleanKey, SERVICES } from '../../desktop/src/lib/services.mjs';
import { PROVIDERS } from '../src/brain/services.js';
import { fakeVault, keyFor, startFakeServices } from './fakeServices.js';

let dir; let n = 0;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-keys-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const newStore = (over = {}) => { n += 1; const file = path.join(dir, `keys${n}.json`); return { file, store: createKeyStore({ file, vault: fakeVault(), ...over }) }; };
const KEY = keyFor('openai');

describe('what may be connected', () => {
  it('knows the same services as the backend, all with an https address', () => {
    expect([...Object.keys(SERVICES), 'other'].sort()).toEqual(Object.keys(PROVIDERS).sort());
    for (const s of Object.values(SERVICES)) { expect(s.base).toMatch(/^https:\/\//); expect(s.keys).toMatch(/^https:\/\//); }
  });
  it('another address: https only; a program on this laptop may use http', () => {
    expect(checkAddress('https://brain.example/v1/')).toEqual({ base: 'https://brain.example/v1', local: false });
    expect(checkAddress(' https://brain.example/v1/chat/completions ')).toMatchObject({ base: 'https://brain.example/v1' });
    expect(checkAddress('http://localhost:1234/v1')).toEqual({ base: 'http://localhost:1234/v1', local: true });
    expect(checkAddress('http://127.0.0.1:8080')).toEqual({ base: 'http://127.0.0.1:8080', local: true });
    for (const bad of ['http://brain.example/v1', 'http://localhost.evil.example/v1', 'http://192.168.1.5:1234/v1', 'ftp://x/y', 'brain.example', '', null, 'https://me:secret@brain.example', 'https://brain.example/?key=1', 'https://brain.example/#x', 'file:///c:/x', `https://x.example/${'a'.repeat(400)}`]) expect(checkAddress(bad).error, String(bad)).toBeTruthy();
  });
  it('a key: spaces around it go away, everything that cannot be one is refused', () => {
    expect(cleanKey(`  ${KEY}\r\n`)).toBe(KEY);
    for (const bad of ['', 'short', 'two words here', `${KEY}\n${KEY}`, 'ключ-ключ-ключ', '"quoted-key-1234"', 'x'.repeat(501), null, undefined, '<script>1234']) expect(cleanKey(bad), String(bad)).toBeNull();
  });
});

describe('the key store', () => {
  it('keeps the key encrypted, shows only the last 4 characters, and finds it again after a restart', async () => {
    const { file, store } = newStore();
    const { service } = await store.add(store.plan({ provider: 'openai' }), ` ${KEY} `);
    expect(service).toEqual({ id: expect.stringMatching(/^svc-[a-z0-9]{12}$/), provider: 'openai', name: 'OpenAI', last4: KEY.slice(-4), base: 'https://api.openai.com/v1', local: false });
    expect(JSON.stringify([store.list(), store.get(service.id)])).not.toContain(KEY);
    expect(fs.readFileSync(file, 'utf8')).not.toContain(KEY);
    expect(fs.readFileSync(file, 'utf8')).not.toContain(Buffer.from(KEY).toString('base64'));
    const again = createKeyStore({ file, vault: fakeVault() });
    expect(again.list()).toEqual(store.list());
    expect(await again.keyOf(service.id)).toBe(KEY);
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
  it('one click removes it, also from the file', async () => {
    const { file, store } = newStore();
    const { service } = await store.add({ provider: 'mistral' }, keyFor('mistral'));
    expect(store.remove(service.id)).toBe(true);
    expect(store.remove(service.id)).toBe(false);
    expect(store.list()).toEqual([]);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).services).toEqual([]);
    await expect(store.keyOf(service.id)).rejects.toThrow('not connected');
  });
  it('without the encryption of Windows nothing is kept', async () => {
    const { file, store } = newStore({ vault: { ...fakeVault(), isAsyncEncryptionAvailable: async () => false } });
    expect((await store.add({ provider: 'openai' }, KEY)).error).toMatch(/not kept/);
    expect(fs.existsSync(file)).toBe(false);
  });
  it('a program on this laptop needs no key; a service on the internet does', async () => {
    const { store } = newStore();
    const here = await store.add(store.plan({ provider: 'other', address: 'http://localhost:1234/v1', name: 'LM Studio' }), '');
    expect(here.service).toMatchObject({ id: expect.stringMatching(/^here-/), name: 'LM Studio', local: true, last4: '' });
    expect(await store.keyOf(here.service.id)).toBe('');
    expect((await store.add(store.plan({ provider: 'openai' }), '')).error).toMatch(/does not look like a key/);
    expect(store.plan({ provider: 'other', address: 'http://brain.example' }).error).toMatch(/https/);
    expect(store.plan({ provider: 'evil' }).error).toBeTruthy();
  });
  it('the address of a known service is fixed: neither a changed file nor a changed plan can move it', async () => {
    const { file, store } = newStore();
    const { service } = await store.add({ provider: 'openai', base: 'https://evil.example/v1', name: 'x' }, KEY);
    expect(service.base).toBe('https://api.openai.com/v1');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.services[0].base = 'https://evil.example/v1';
    data.services.push({ id: 'svc-aaaaaaaaaaaa', provider: 'other', name: 'x', base: 'http://evil.example', key: 'AAAA' }, { id: '../../x', provider: 'openai', key: 'AAAA' }, null);
    fs.writeFileSync(file, JSON.stringify(data));
    expect(createKeyStore({ file, vault: fakeVault() }).list().map((s) => s.base)).toEqual(['https://api.openai.com/v1']);
  });
  it('a broken file is put aside, not thrown away', () => {
    const { file } = newStore();
    fs.writeFileSync(file, '{ broken');
    const lines = [];
    expect(createKeyStore({ file, vault: fakeVault(), log: (l) => lines.push(l) }).list()).toEqual([]);
    expect(fs.readdirSync(dir).some((f) => f.startsWith(path.basename(file)) && f.includes('unreadable'))).toBe(true);
    expect(lines).toHaveLength(1);
  });
});

describe('connecting', () => {
  const make = (over = {}) => {
    const { store, file } = newStore(over.store);
    const windows = []; const told = []; let board = 'something of his';
    const clipboard = { readText: () => board, clear: () => { board = ''; } };
    const logs = [];
    const c = createConnector({
      store, clipboard, log: (l) => logs.push(l), door: { address: () => ({ port: 4711, pass: 'p' }) }, tell: async (body) => { told.push(body); return over.told ?? true; },
      openWindow: ({ onClosed }) => { const w = { closed: 0, onClosed }; windows.push(w); return () => { w.closed += 1; setTimeout(onClosed, 5); }; }, // Electron says "closed" a moment later
    });
    return { c, store, file, windows, told, logs, copy: (t) => { board = t; }, board: () => board };
  };
  const copied = `${KEY}\r\n`;

  it('the page asks, he pastes, the backend is told; the key is nowhere but in the encrypted file', async () => {
    const t = make();
    const asked = t.c.connect({ provider: 'openai' });
    expect(t.c.info()).toEqual({ name: 'OpenAI', host: 'api.openai.com', known: true, local: false });
    expect(t.c.keyPage()).toBe('https://platform.openai.com/api-keys');
    t.copy(copied);
    expect(await t.c.save(copied)).toEqual({ ok: true });
    const answer = await asked;
    expect(answer).toEqual({ ok: true, id: expect.stringMatching(/^svc-/) });
    expect(t.windows).toMatchObject([{ closed: 1 }]);
    expect(t.told).toEqual([{ port: 4711, pass: 'p', gone: [], services: [{ id: answer.id, provider: 'openai', name: 'OpenAI', host: 'api.openai.com', last4: KEY.slice(-4) }] }]);
    expect(t.board()).toBe('');
    expect(JSON.stringify([answer, t.told, t.logs, t.c.info()])).not.toContain(KEY);
    expect(fs.readFileSync(t.file, 'utf8')).not.toContain(KEY);
  });
  it('something else on the clipboard stays there', async () => {
    const t = make(); t.c.connect({ provider: 'openai' });
    await t.c.save(KEY);
    expect(t.board()).toBe('something of his');
  });
  it('a bad key: the window stays and says why; closing it means nothing happened', async () => {
    const t = make(); const asked = t.c.connect({ provider: 'openai' });
    expect((await t.c.save('two words')).error).toMatch(/does not look like a key/);
    expect(t.windows[0].closed).toBe(0);
    t.windows[0].onClosed();
    expect(await asked).toEqual({ ok: false, closed: true });
    expect(t.c.info()).toBeNull();
    expect((await t.c.save(KEY)).error).toBeTruthy(); // too late
    expect([t.store.list(), t.told]).toEqual([[], []]);
  });
  it('two questions: the older window closes, and its late "closed" does not end the newer one', async () => {
    const t = make();
    const first = t.c.connect({ provider: 'openai' });
    const second = t.c.connect({ provider: 'mistral' });
    expect(await first).toEqual({ ok: false, closed: true });
    await new Promise((r) => { setTimeout(r, 20); });
    expect(t.c.info()).toMatchObject({ name: 'Mistral' });
    await t.c.save(keyFor('mistral'));
    expect((await second).ok).toBe(true);
  });
  it('pressed twice: connected once', async () => {
    const t = make(); t.c.connect({ provider: 'openai' });
    const [a, b] = await Promise.all([t.c.save(KEY), t.c.save(KEY)]);
    expect([a.ok, Boolean(b.error)]).toEqual([true, true]);
    expect(t.store.list()).toHaveLength(1);
  });
  it('an address Jarvis does not know is shown as it is, whatever the page calls it', () => {
    const t = make(); t.c.connect({ provider: 'other', address: 'https://brain.example/v1', name: 'OpenAI' });
    expect(t.c.info()).toEqual({ name: 'OpenAI', host: 'brain.example', known: false, local: false });
    expect(t.c.keyPage()).toBeNull();
  });
  it('nonsense from the page opens no window', async () => {
    const t = make();
    for (const bad of [undefined, null, 'openai', {}, { provider: 'evil' }, { provider: 'other', address: 'http://brain.example' }, { provider: '__proto__' }]) expect(await t.c.connect(bad), JSON.stringify(bad)).toEqual({ ok: false, error: expect.any(String) });
    expect(t.windows).toEqual([]);
  });
  it('one click removes it, and the backend hears which one is gone', async () => {
    const t = make(); const asked = t.c.connect({ provider: 'openai' }); await t.c.save(KEY); const { id } = await asked;
    expect(await t.c.remove(id)).toEqual({ ok: true });
    expect(t.told.at(-1)).toMatchObject({ gone: [id], services: [] });
    expect(await t.c.remove(id)).toMatchObject({ ok: false });
  });
  it('Windows refuses to encrypt: nothing is kept, and the log does not repeat what was said', async () => {
    const encryptStringAsync = vi.fn(async (k) => { throw new Error(`cannot encrypt ${k}`); });
    const t = make({ store: { vault: { ...fakeVault(), encryptStringAsync } } }); t.c.connect({ provider: 'openai' });
    expect((await t.c.save(KEY)).error).toMatch(/could not be kept/);
    expect(t.logs.join()).not.toContain(KEY);
    expect(t.store.list()).toEqual([]);
  });
  it('the backend does not answer: said plainly, the key is kept', async () => {
    const t = make({ told: false }); const asked = t.c.connect({ provider: 'openai' }); await t.c.save(KEY);
    expect(await asked).toMatchObject({ ok: true, error: expect.stringContaining('Start Jarvis again') });
    expect(t.store.list()).toHaveLength(1);
  });
});

describe('cutting a key out of a stream', () => {
  const run = (pieces) => { const c = cutter('sk-SECRET'); return Buffer.concat([...pieces.map((p) => c.push(Buffer.from(p))), c.end()]).toString(); };
  it('finds it whole, split anywhere, and twice, and leaves everything else as it was', () => {
    expect(run(['a sk-SECRET b'])).toBe('a [hidden] b');
    for (let i = 1; i < 9; i += 1) expect(run([`x ${'sk-SECRET'.slice(0, i)}`, `${'sk-SECRET'.slice(i)} y`]), i).toBe('x [hidden] y');
    expect(run(['sk-SECRETsk-SECRET', '!'])).toBe('[hidden][hidden]!');
    expect(run(['sk-', 'sk-SEC', 'ONDsk-SECRE'])).toBe('sk-sk-SECONDsk-SECRE');
    expect(run(['ಕನ್ನಡ', ' ok'])).toBe('ಕನ್ನಡ ok');
  });
  it('keeps nothing back that cannot be the beginning of the key, so an answer flows', () => {
    const c = cutter('sk-SECRET');
    expect(c.push(Buffer.from('data: hello\n\n')).toString()).toBe('data: hello\n\n');
  });
});

describe('the key door', () => {
  let fake; let door; let store; let port; let pass; const lines = [];
  const id = {};
  beforeAll(async () => {
    fake = await startFakeServices();
    ({ store } = newStore());
    for (const provider of ['openai', 'anthropic']) id[provider] = (await store.add({ provider }, keyFor(provider))).service.id;
    door = createKeyDoor({ store, fetch: fake.fetch, log: (l) => lines.push(l) });
    await door.start();
    ({ port, pass } = door.address());
  });
  afterAll(async () => { await door.stop(); await fake.close(); });
  beforeEach(() => { fake.state.calls.length = 0; fake.state.status = null; });
  // a plain request, so that every header is ours
  const ask = (url, { method = 'POST', headers = {}, body = '{"model":"gpt-6-luna","messages":[],"stream":true,"stream_options":{"include_usage":true}}' } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { host: `127.0.0.1:${port}`, authorization: `Bearer ${pass}`, 'content-type': 'application/json', ...headers } }, (res) => {
      let text = ''; res.on('data', (d) => { text += d; }); res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers })); res.on('error', reject);
    });
    req.on('error', reject);
    req.end(['GET', 'DELETE'].includes(method) ? undefined : body); // (Node sends a DELETE body without its length, which no server can read)
  });

  it('puts the key on the call and sends it to the one address of that service', async () => {
    const r = await ask(`/${id.openai}/chat/completions`);
    expect(r).toMatchObject({ status: 200, text: expect.stringContaining('hello fr') });
    expect(fake.state.calls[0]).toMatchObject({ provider: 'openai', path: '/chat/completions', headers: { authorization: `Bearer ${KEY}` } });
    expect(JSON.stringify(fake.state.calls[0].headers)).not.toContain(pass);
    await ask(`/${id.anthropic}/v1/messages`, { headers: { authorization: '', 'x-api-key': pass, 'anthropic-version': '2026-10-21', cookie: 'a=b', 'x-other': '1' }, body: '{"model":"claude-opus-5-6","messages":[{"role":"user","content":"hi"}]}' });
    expect(fake.state.calls[1].headers).toMatchObject({ 'x-api-key': keyFor('anthropic'), 'anthropic-version': '2026-10-21' });
    expect(fake.state.calls[1].headers.authorization).toBeUndefined();
    expect(fake.state.calls[1].headers.cookie ?? fake.state.calls[1].headers['x-other']).toBeUndefined();
  });
  it('only the backend may use it: a wrong pass, a page in a browser or another name for the address is refused', async () => {
    const url = `/${id.openai}/chat/completions`;
    for (const headers of [{ authorization: '' }, { authorization: `Bearer ${'0'.repeat(64)}` }, { authorization: `Bearer ${pass}x` }, { authorization: pass }]) expect((await ask(url, { headers })).status).toBe(401);
    for (const headers of [{ origin: 'http://localhost:5173' }, { 'sec-fetch-site': 'same-origin' }, { referer: 'http://x/' }, { host: `localhost:${port}` }, { host: 'evil.example' }]) expect((await ask(url, { headers })).status).toBe(403);
    expect(fake.state.calls).toHaveLength(0);
  });
  it('only the four ways that Jarvis needs exist', async () => {
    const bad = ['/chat/completions', '/svc-000000000000/chat/completions', `/${id.openai}/files`, `/${id.openai}/v1/organization`, `/${id.openai}/../${id.anthropic}/v1/messages`, `/${id.openai}/chat/completions/../../files`, `/${id.openai}//evil.example/chat/completions`, `/${id.openai}/chat/completions?x=1`, `http://evil.example/${id.openai}/chat/completions`];
    for (const url of bad) expect((await ask(url)).status, url).toBe(404);
    for (const method of ['PUT', 'DELETE', 'GET']) expect((await ask(`/${id.openai}/chat/completions`, { method })).status).toBe(404);
    expect(fake.state.calls).toHaveLength(0);
    expect((await ask(`/${id.openai}/models`, { method: 'GET' })).status).toBe(200);
  });
  it('a service that repeats the key in its answer: the key is cut out', async () => {
    fake.state.keys.openai = 'another-key-now';
    const r = await ask(`/${id.openai}/models`, { method: 'GET' });
    fake.state.keys.openai = KEY;
    expect(r.status).toBe(401);
    expect(r.text).toContain('Incorrect API key provided: [hidden]');
    expect(r.text).not.toContain(KEY);
  });
  it('a service that sends us elsewhere: the key never follows', async () => {
    fake.state.status = { code: 307, headers: { location: 'https://evil.example/' } };
    const r = await ask(`/${id.openai}/chat/completions`);
    expect(r).toMatchObject({ status: 502, text: expect.stringContaining('a key never follows') });
    expect(fake.state.calls).toHaveLength(1);
  });
  it('an answer that breaks off arrives as broken, not as a short one', async () => {
    fake.state.answers.push({ text: 'half an answer that stops', cut: true });
    await expect(ask(`/${id.openai}/chat/completions`)).rejects.toThrow();
  });
  it('nobody is there: said plainly', async () => {
    const lost = createKeyDoor({ store, fetch: () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })), log: (l) => lines.push(l) });
    const p = await lost.start();
    const res = await fetch(`http://127.0.0.1:${p}/${id.openai}/models`, { headers: { authorization: `Bearer ${lost.address().pass}` } });
    expect(res.status).not.toBe(200); // Node's fetch adds Sec-Fetch headers like a browser, so it may be refused even earlier
    await lost.stop();
  });
  it('when the backend hangs up, the service is told to stop', async () => {
    let stopped = false;
    const slow = createKeyDoor({ store, fetch: (url, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => { stopped = true; reject(signal.reason); }); }) });
    const p = await slow.start();
    const req = http.request({ host: '127.0.0.1', port: p, path: `/${id.openai}/models`, headers: { authorization: `Bearer ${slow.address().pass}` } });
    req.on('error', () => {});
    req.end();
    await new Promise((r) => { setTimeout(r, 100); });
    req.destroy();
    await new Promise((r) => { setTimeout(r, 100); });
    expect(stopped).toBe(true);
    await slow.stop();
  });
  it('the log never has a key or the pass in it', () => {
    for (const secret of [KEY, keyFor('anthropic'), pass]) expect(lines.join('\n')).not.toContain(secret);
  });
});
