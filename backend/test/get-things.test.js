// MASTER I 3.4: packages and files come in through our own helpers only: public addresses, official registries, no programs, and a question for odd packages.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FINISH, toolCall, world } from './control/world.js';
import { checkPackage, oneOff, readName } from '../src/net/package-check.js';
import { openPublic, readPublic } from '../src/net/public-fetch.js';
import { createDownloadTool, fileLinks, nameOf } from '../src/tools/download.js';
import { UV_SUM, createPackageTool, installCommand } from '../src/tools/packages.js';

let base; let server; let site; let work; let desk; let answers; let n = 0;
beforeAll(async () => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-get-'));
  server = http.createServer((req, res) => { const a = answers[req.url] ?? { status: 404 }; res.writeHead(a.status ?? 200, a.headers ?? {}); if (a.cutAfter) { res.write(a.body.subarray(0, a.cutAfter)); setTimeout(() => res.destroy(), 20); } else res.end(req.method === 'HEAD' ? undefined : a.body ?? ''); });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); site = `http://files.example.com:${server.address().port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); fs.rmSync(base, { recursive: true, force: true }); });
beforeEach(() => { answers = {}; n += 1; work = path.join(base, `w${n}`); desk = path.join(base, `d${n}`); fs.mkdirSync(work); fs.mkdirSync(desk); });
const here = async () => ['127.0.0.1']; // the made-up public name leads to this test server
const open = (u, o) => openPublic(u, { ...o, resolve: here });

describe('public addresses only', () => {
  it.each(['http://localhost:3001/api', 'http://127.0.0.1/', 'http://192.168.1.1/', 'http://[::1]/', 'file:///C:/x', 'http://router.local/', 'http://user:pw@example.com/', 'https://www.paypal.com/x', 'http://2130706433/'])('%s is refused before anything is sent', async (u) => { await expect(openPublic(u, { resolve: async () => { throw new Error('must not be looked up'); } })).rejects.toMatchObject({ code: 'BLOCKED_ADDRESS' }); });
  it('a name that leads home is refused, also after a redirect', async () => {
    const lookup = async (h) => { if (h === 'files.example.com') return ['127.0.0.1']; throw Object.assign(new Error('evil.example.com points to 192.168.1.1, a local or private network address'), { code: 'BLOCKED_ADDRESS' }); };
    answers['/go'] = { status: 302, headers: { location: 'http://evil.example.com/x' } }; answers['/home'] = { status: 302, headers: { location: 'http://127.0.0.1:20128/' } }; answers['/round'] = { status: 302, headers: { location: '/round' } };
    await expect(openPublic(`${site}/go`, { resolve: lookup })).rejects.toMatchObject({ code: 'BLOCKED_ADDRESS' }); await expect(open(`${site}/home`)).rejects.toMatchObject({ code: 'BLOCKED_ADDRESS' }); await expect(open(`${site}/round`)).rejects.toMatchObject({ code: 'BAD_ANSWER' });
    await expect(openPublic(`${site}/x`)).rejects.toMatchObject({ code: expect.stringMatching(/NOT_REACHED|BLOCKED_ADDRESS/) }); // the real look-up
  });
  it('reads at most what is allowed', async () => { answers['/big'] = { body: Buffer.alloc(5000, 97) }; expect(await readPublic(`${site}/big`, { resolve: here, maxBytes: 1000 })).toMatchObject({ status: 200, cut: true, text: 'a'.repeat(1000) }); });
});

describe('download', () => {
  let found = 'clean'; const scanned = [];
  const tool = () => createDownloadTool({ knownFolders: { get: async () => ({ desktop: desk }) }, open, scan: async (file) => { scanned.push(fs.existsSync(file)); return found; } });
  it('Windows looks at it before he gets it; what it finds is not kept', async () => {
    answers['/list.csv'] = { body: Buffer.from('a,b'), headers: { 'content-type': 'text/csv' } }; found = 'threat';
    const { r } = await get({ url: `${site}/list.csv` }); found = 'clean'; expect(r.error.code).toBe('VIRUS'); expect(scanned.at(-1)).toBe(true); expect(fs.readdirSync(work).filter((f) => /list|download/.test(f))).toEqual([]);
  });
  const get = async (args) => { const t = tool(); const ctx = { workspace: work }; const facts = await t.facts(args, ctx); return { facts, r: await t.execute(args, { ...ctx, facts }) }; };
  it('into the work folder, or as a new file to his Desktop, with the mark of the internet', async () => {
    answers['/a%20b.pdf'] = { body: Buffer.from('%PDF-1.4 hi'), headers: { 'content-type': 'application/pdf', 'content-length': 11 } };
    const one = await get({ url: `${site}/a%20b.pdf` }); expect(one.facts.size).toBe(11); expect(one.r).toMatchObject({ downloaded: true, name: 'a b.pdf', changedFiles: ['a b.pdf'] }); expect(fs.readdirSync(work)).toEqual(['a b.pdf']);
    fs.writeFileSync(path.join(desk, 'a b.pdf'), 'his own'); const two = await get({ url: `${site}/a%20b.pdf`, place: 'desktop' }); expect(two.r.name).toBe('a b (2).pdf'); expect(fs.readFileSync(path.join(desk, 'a b.pdf'), 'utf8')).toBe('his own'); expect(fs.readdirSync(work)).toEqual(['a b.pdf']);
    if (process.platform === 'win32') expect(fs.readFileSync(`${two.r.path}:Zone.Identifier`, 'utf8')).toMatch(/ZoneId=3/);
  });
  it('no programs (also in disguise), no web page instead of the file, no half files, no missing ones', async () => {
    answers['/setup.exe'] = { body: Buffer.from('MZ..') }; answers['/photo.png'] = { body: Buffer.from('MZ....') }; answers['/x.pdf'] = { body: '<!doctype html><p>sign in' }; answers['/half.zip'] = { body: Buffer.alloc(4000, 1), headers: { 'content-length': 4000 }, cutAfter: 1000 }; answers['/s'] = { body: 'x', headers: { 'content-disposition': 'attachment; filename="run.bat"' } };
    for (const [u, code] of [['/setup.exe', 'PROGRAM'], ['/photo.png', 'PROGRAM'], ['/x.pdf', 'NOT_THE_FILE'], ['/half.zip', undefined], ['/gone.pdf', 'NOT_FOUND'], ['/s', 'PROGRAM']]) { const { r } = await get({ url: `${site}${u}` }); expect(r.error, u).toBeTruthy(); if (code) expect(r.error.code, u).toBe(code); }
    expect(fs.readdirSync(work)).toEqual([]);
  });
  // Third Offline exam, j18: "Download the PDF from https://arxiv.org/abs/1706.03762": the page itself was saved under the name 1706.03762, and he was told that the PDF is there.
  describe('the address of a page, and he wants the file on it', () => {
    const PDF = { body: Buffer.from('%PDF-1.7 the paper'), headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline; filename="1706.03762v7.pdf"' } };
    const page = (body) => ({ body: `<!DOCTYPE html><html><head><title>A paper</title>${body}</html>`, headers: { 'content-type': 'text/html; charset=utf-8' } });
    const wants = async (wish, url, place) => { const t = tool(); const ctx = { workspace: work, wish }; const args = { url: `${site}${url}`, ...(place ? { place } : {}) }; return t.execute(args, { ...ctx, facts: await t.facts(args, ctx) }); };
    const ABS = `</head><body><a class="mobile" href="/pdf/1706.03762">View PDF</a><a href='/pdf/1706.03762' class="abs-button download-pdf">View&nbsp;PDF</a><a href="/format/1706.03762">Other formats</a><a href="/list">Listing</a></body>`;
    it.each([['by its words', () => ABS], ['by what the page says for libraries', () => `<meta name="citation_pdf_url" content="${site}/pdf/1706.03762"></head><body><a href="/other.pdf">another PDF</a></body>`], ['by its name', () => '</head><body><a href="notes.html">notes</a> <a href="../pdf/1706.03762">pdf</a></body>']])('one that is clear is fetched, with its real name (%s)', async (_n, body) => {
      answers['/abs/1706.03762'] = page(body()); answers['/pdf/1706.03762'] = PDF; answers['/other.pdf'] = { body: '%PDF-1.7 other' };
      const r = await wants(`Download the PDF from ${site}/abs/1706.03762 into my Downloads.`, '/abs/1706.03762', 'desktop');
      expect(r).toMatchObject({ downloaded: true, name: '1706.03762v7.pdf', summary: 'downloaded 1706.03762v7.pdf (the file that page links to), scanned: no threat found' }); expect(fs.readdirSync(desk)).toEqual(['1706.03762v7.pdf']); expect(fs.readdirSync(work)).toEqual([]);
    });
    it('several, one on another site, or none: nothing is guessed, the brain hears which there are', async () => {
      answers['/many'] = page('</head><body><a href="/a.pdf">week 1</a><a href="/b.pdf">week 2</a></body>'); const many = await wants('download the pdf from this page', '/many'); expect(many.error).toMatchObject({ code: 'NOT_THE_FILE' }); expect(many.error.message).toContain(`${site}/a.pdf`); expect(many.error.message).toContain(`${site}/b.pdf`);
      answers['/far'] = page('</head><body><a href="https://cdn.example.net/x.pdf">PDF</a></body>'); expect((await wants('get me the PDF', '/far')).error.message).toContain('https://cdn.example.net/x.pdf');
      answers['/none'] = page('</head><body><a href="/x">x</a><!-- <a href="/old.pdf">PDF</a> --><script>"<a href=/s.pdf>PDF</a>"</script></body>'); const none = await wants('get me the PDF', '/none'); expect(none.error.code).toBe('NOT_THE_FILE'); expect(none.error.message).toMatch(/no link to such a file/); expect(fs.readdirSync(work)).toEqual([]);
    });
    it('a link that leads to a page again: no round and round', async () => { answers['/p'] = page('</head><body><a href="/q">PDF</a></body>'); answers['/q'] = page('</head><body><a href="/p">PDF</a></body>'); expect((await wants('download the PDF', '/p')).error.code).toBe('NOT_THE_FILE'); });
    it('the page itself as a PDF is another wish, and a page he wants stays a page', async () => {
      answers['/art'] = page('</head><body><a href="/form.pdf">form</a></body>'); answers['/form.pdf'] = { body: '%PDF-1.7 form' };
      expect((await wants(`save ${site}/art as a PDF`, '/art')).error.code).toBe('NOT_THE_FILE'); expect(await wants(`download ${site}/art`, '/art')).toMatchObject({ downloaded: true, name: 'art.html' });
    });
    it('a big page does not take long to read', () => { const t = Date.now(); expect(fileLinks('<a href="x">'.repeat(150_000), 'https://example.org/', ['.pdf'])).toEqual([]); expect(fileLinks(`${'<a '.repeat(300_000)}`, 'https://example.org/', ['.pdf'])).toEqual([]); expect(Date.now() - t).toBeLessThan(1500); });
  });
  it('a very big file: he is asked, and more than was said is refused', async () => {
    answers['/iso'] = { headers: { 'content-length': 900 * 1024 * 1024 } }; expect((await tool().facts({ url: `${site}/iso` }, {})).mustAsk).toBe(true);
    const r = await tool().execute({ url: `${site}/iso` }, { workspace: work, facts: {} }); expect(r.error.code).toBe('TOO_BIG');
  });
  it('an ending is letters, not the end of a number; the script of a server gives way to what it sent', () => {
    expect(nameOf('https://x.org/pdf/1706.03762', { 'content-type': 'application/pdf' })).toBe('1706.03762.pdf'); expect(nameOf('https://x.org/abs/1706.03762', { 'content-type': 'text/html' })).toBe('1706.03762.html'); expect(nameOf('https://x.org/get.php?f=3', { 'content-type': 'application/pdf' })).toBe('get.pdf');
    expect(nameOf('https://x.org/a.7z', { 'content-type': 'application/octet-stream' })).toBe('a.7z'); expect(nameOf('https://x.org/v1.2/tool.tar.gz', {})).toBe('tool.tar.gz');
  });
  it('names', () => { expect(nameOf('https://x.org/a/report', { 'content-type': 'application/pdf' })).toBe('report.pdf'); expect(nameOf('https://x.org/get?id=3', { 'content-disposition': "attachment; filename*=UTF-8''r%C3%A9sum%C3%A9.pdf" })).toBe('résumé.pdf'); expect(nameOf('https://x.org/', { 'content-disposition': 'attachment; filename="..\\..\\evil.txt"' })).toBe('evil.txt'); });
});

describe('packages', () => {
  const day = 86_400_000; const now = Date.parse('2026-12-23');
  const registry = (over = {}) => async (u) => { const m = /pypi\.org\/pypi\/([^/]+)\/json/.exec(u); if (m) { const p = over[m[1]]; return p === null ? null : { releases: { 1: [{ upload_time_iso_8601: new Date(now - (p?.days ?? 1000) * day).toISOString() }] } }; } const s = /packages\/([^/]+)\/recent/.exec(u); if (over[s[1]]?.stats === 'down') throw new Error('down'); return { data: { last_month: over[s[1]]?.used ?? 500_000 } }; };
  const odd = async (name, over) => checkPackage('python', name, { now, json: registry(over) });
  it('normal ones pass, odd ones are told, unknown ones are refused', async () => {
    expect(await odd('seaborn')).toMatchObject({ exists: true, odd: '' }); expect(await odd('niceplots')).toMatchObject({ exists: true, odd: '' });
    expect((await odd('reqeusts')).odd).toMatch(/almost “requests”/); expect((await odd('seabornn')).odd).toMatch(/seaborn/); expect((await odd('brandnew', { brandnew: { days: 5 } })).odd).toMatch(/very new/); expect((await odd('lonely', { lonely: { used: 12 } })).odd).toMatch(/hardly/); expect((await odd('nostats', { nostats: { stats: 'down' } })).odd).toMatch(/could not find out/);
    expect((await odd('nosuch', { nosuch: null })).exists).toBe(false);
  });
  it.each(['https://evil.example/x.whl', 'git+https://x', '../up', '-r req.txt', '--index-url=http://x', 'a b', 'x;rm -rf ~', "a'b", '$(id)', ''])('%s is no package name', (name) => { expect(readName('python', name)).toBeNull(); expect(readName('node', name)).toBeNull(); });
  it('names and versions', () => { expect(readName('python', 'pandas==2.2.3')).toEqual({ name: 'pandas', version: '2.2.3' }); expect(readName('node', '@types/node@22.1.0')).toEqual({ name: '@types/node', version: '22.1.0' }); expect(oneOff('react', 'raect')).toBe(true); expect(oneOff('react', 'react')).toBe(false); expect(oneOff('vue', 'vite')).toBe(false); });
  it('the command: the checked uv, wheels only, the official registry, nothing from the work folder', () => {
    const py = installCommand('python', [{ name: 'seaborn' }], '/home/agent/ws/jobs/x', { now }); for (const part of [UV_SUM, '--only-binary :all:', '--no-config', 'https://pypi.org/simple', '--exclude-newer 2026-12-20T00:00:00Z', "--target '/home/agent/ws/jobs/x/.packages'", "-- 'seaborn'"]) expect(py).toContain(part);
    const js = installCommand('node', [{ name: 'dayjs', version: '1.11.0' }], '/r', { now }); for (const part of ['/usr/bin/npm install --prefix "$T" --ignore-scripts', 'https://registry.npmjs.org/', "'dayjs@1.11.0'", 'cd "$T"']) expect(js).toContain(part);
  });
  it('the tool: only in its own folder, with network for this one command, never for an unknown name', async () => {
    const log = []; const sb = { addsPackages: true, root: '/r', home: '/h', exec: async (c, o) => { log.push(o); return { status: 'ok', stdout: '', stderr: '' }; } };
    const tool = createPackageTool({ check: async (_k, name) => ({ name, version: null, exists: name !== 'nosuch', odd: name === 'odd' ? 'it is very new' : '' }) });
    const go = async (names, sandbox = sb) => { const facts = await tool.facts({ names }, {}); return { facts, r: await tool.execute({ names }, { sandbox, facts }) }; };
    expect((await go(['seaborn'])).r).toMatchObject({ added: ['seaborn'] }); expect(log).toHaveLength(1); expect(log[0]).toMatchObject({ network: true, cwd: '/h' });
    expect((await go(['nosuch'])).r.error.code).toBe('NO_SUCH_PACKAGE'); expect((await go(['x'], { ...sb, addsPackages: false })).r.error.code).toBe('NOT_HERE'); expect(log).toHaveLength(1); expect((await go(['a', 'odd'])).facts).toMatchObject({ mustAsk: true, why: 'odd: it is very new' });
  });
});

describe('in a job', () => {
  it('a normal package: nobody is asked; an odd one: one card that says why, and his No adds nothing', async () => {
    const w = await world('pkg'); const cards = []; const ran = [];
    try {
      const box = () => ({ addsPackages: true, root: '/r', home: '/h', toLinux: (p) => p, exec: async (c, o = {}) => { if (o.network) ran.push(c); return { status: 'ok', exitCode: 0, stdout: '', stderr: '' }; } });
      const app = w.make({ omniKey: '', boxFor: box, packages: { check: async (_k, name) => ({ name, version: null, exists: true, odd: name === 'strange' ? 'hardly anybody uses it' : '' }) } });
      for (const name of ['seaborn', 'strange']) w.stub.state.agentScript.push({ tool_calls: [toolCall('add_package', { names: [name] })] }); w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, status: 'blocked', summary: 'You did not want the package.' })] });
      const chat = await w.newChat(); const done = w.chat(chat, 'Write a Python script that draws a heat map'); done.catch(() => {});
      for (let i = 0; i < 100 && !cards.length; i += 1) { await new Promise((r) => { setTimeout(r, 50); }); cards.push(...app.locals.runs.pendingApprovals()); }
      expect(cards).toHaveLength(1); expect(JSON.stringify(cards[0])).toMatch(/dd the package strange, though hardly anybody uses it\?/); expect(ran).toHaveLength(1); expect(ran[0]).toContain("'seaborn'");
      await w.post(`/api/runs/${cards[0].runId}/approve`, { approvalId: cards[0].approvalId ?? cards[0].id, decision: 'deny' }); await done; expect(ran).toHaveLength(1);
    } finally { await w.close(); }
  });
});
