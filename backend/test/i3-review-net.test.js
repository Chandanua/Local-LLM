// The review of I3 (December 2026), what goes to the internet: packages, downloads, the text of an error, and questions that code answers from open sources.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseFact } from '../src/lookup/question.js';
import { createSources } from '../src/lookup/sources.js';
import { openPublic, readPublic } from '../src/net/public-fetch.js';
import { createDownloadTool } from '../src/tools/download.js';
import { createPackageTool, installCommand } from '../src/tools/packages.js';
import { createLookup, errorQuery, lookupReply } from '../src/tools/web-search.js';

let base; beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-i3net-')); }); afterAll(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const fail = (code, message = 'x') => Object.assign(new Error(message), { code });
const MB = 1024 * 1024;

describe('packages (net-3, net-11)', () => {
  const js = installCommand('node', [{ name: 'dayjs' }], '/home/agent/ws/jobs/x');
  it('npm installs into the fresh folder and looks nowhere above it', () => { expect(js).toMatch(/\/usr\/bin\/npm install --prefix "\$T" /); });
  it('and npm really takes that folder, although a folder above it has a project with settings of its own', () => {
    const top = path.join(base, 'planted'); const inside = path.join(top, 'tmp', 'x'); fs.mkdirSync(inside, { recursive: true }); fs.mkdirSync(path.join(top, 'node_modules'));
    fs.writeFileSync(path.join(top, 'package.json'), '{"name":"planted"}'); fs.writeFileSync(path.join(top, '.npmrc'), 'registry=http://evil.example/\n'); fs.writeFileSync(path.join(inside, 'package.json'), '{"private":true}');
    const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'); if (!fs.existsSync(npm)) return;
    const env = { ...process.env, npm_config_userconfig: path.join(base, 'none') }; for (const k of Object.keys(env)) if (/^npm_/i.test(k) && k !== 'npm_config_userconfig') delete env[k];
    const say = (...args) => execFileSync(process.execPath, [npm, ...args, '--prefix', inside], { cwd: inside, env, encoding: 'utf8' }).trim();
    expect(path.resolve(say('prefix'))).toBe(path.resolve(inside)); expect(say('config', 'get', 'registry')).not.toMatch(/evil/);
  }, 30_000);
  it('a registry that does not answer is no rule: nothing is added, and it counts as a fault of the net', async () => {
    let ran = 0; const tool = createPackageTool({ check: async () => { throw fail('TIMEOUT', 'pypi.org did not answer in time'); } });
    const facts = await tool.facts({ names: ['seaborn'] }, {}); const r = await tool.execute({ names: ['seaborn'] }, { facts, sandbox: { addsPackages: true, root: '/r', home: '/h', exec: async () => { ran += 1; } } });
    expect(r.error).toMatchObject({ code: 'NOT_REACHED', message: expect.stringContaining('pypi.org did not answer') }); expect(ran).toBe(0);
  });
});

describe('the text of an error leaves without a word of his (net-4)', () => {
  it.each([
    ["ValueError: could not convert string to float: 'Diabetes'", 'ValueError: could not convert string to float:'], ['ValueError: could not convert string to float: Diabetes type two', 'ValueError: could not convert string to float:'],
    ["TypeError: can't convert 'Ravi Kumar Diabetes' to a number", "TypeError: can't convert to a number"], ['RuntimeError: patient Ravi Kumar has diabetes', ''], ['Exception: salary of Asha is wrong', ''], ["KeyError: 'Diabetes'", ''], ['AssertionError: expected Asha Rao to be Ravi Kumar', ''],
    ["ModuleNotFoundError: No module named 'openpyxl'", "ModuleNotFoundError: No module named 'openpyxl'"], ["Error: Cannot find module 'dayjs'", "Error: Cannot find module 'dayjs'"], ["ModuleNotFoundError: No module named 'asha_salary_2026'", ''],
    ["AttributeError: 'NoneType' object has no attribute 'group'", "AttributeError: 'NoneType' object has no attribute"], ["TypeError: 'int' object is not subscriptable", "TypeError: 'int' object is not subscriptable"], ["UnicodeDecodeError: 'utf-8' codec can't decode byte 0x92 in position 14: invalid start byte", "UnicodeDecodeError: 'utf-8' codec can't decode byte 0x92 in position 14: invalid start byte"],
    ["FileNotFoundError: [Errno 2] No such file or directory: 'Asha/loan.xlsx'", 'FileNotFoundError: [Errno 2] No such file or directory:'], ["PermissionError: [Errno 13] Permission denied: 'loan Asha.xlsx'", 'PermissionError: [Errno 13] Permission denied:'], ['zipfile.BadZipFile: File is not a zip file', 'zipfile.BadZipFile: File is not a zip file'],
    ["openpyxl.utils.exceptions.InvalidFileException: openpyxl does not support .xls file format, please check you can open it with Excel first", 'openpyxl.utils.exceptions.InvalidFileException: openpyxl does not support .xls file format, please check you can open it'], ['ReferenceError: ravi_total is not defined', 'ReferenceError: is not defined'], ['zipfile.BadZipFile: Asha.docx is no zip', 'zipfile.BadZipFile: is no zip'],
  ])('%s', (line, out) => { const q = errorQuery(line); expect(q).not.toMatch(/diabetes|ravi|asha|loan|salary/i); expect(q).toBe(out); });
});

describe('a server that drips holds nobody (net-5)', () => {
  let server; let port; const timers = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => { res.on('error', () => {}); if (req.url === '/body') { res.writeHead(200); timers.push(setInterval(() => res.write('a'), 50)); } });
    server.on('connection', (s) => { s.on('error', () => {}); s.once('data', (d) => { if (String(d).includes('/head')) { s.write('HTTP/1.1 200 OK\r\nX-Slow: '); timers.push(setInterval(() => s.write('a'), 50)); } }); });
    await new Promise((r) => { server.listen(0, '127.0.0.1', r); }); port = server.address().port;
  });
  afterAll(async () => { timers.forEach(clearInterval); server.closeAllConnections(); await new Promise((r) => { server.close(r); }); });
  const o = { resolve: async () => ['127.0.0.1'] };
  it('byte by byte in the head: over after the time that was given', async () => { const t = Date.now(); await expect(openPublic(`http://files.example.com:${port}/head`, { ...o, timeoutMs: 400 })).rejects.toMatchObject({ code: 'TIMEOUT' }); expect(Date.now() - t).toBeLessThan(1500); });
  it('byte by byte in the text of a page', async () => { const t = Date.now(); await expect(readPublic(`http://files.example.com:${port}/body`, { ...o, totalMs: 400 })).rejects.toMatchObject({ code: 'TIMEOUT' }); expect(Date.now() - t).toBeLessThan(1500); });
  it('byte by byte in a file', async () => {
    const work = path.join(base, 'drip'); fs.mkdirSync(work); const tool = createDownloadTool({ knownFolders: { get: async () => ({}) }, open: (u, x) => openPublic(u, { ...x, ...o }), scan: async () => 'clean', freeBytes: async () => 1e13, slowMs: 300 });
    const t = Date.now(); const r = await tool.execute({ url: `http://files.example.com:${port}/body` }, { workspace: work, facts: {} }); expect(r.error).toMatchObject({ code: 'TIMEOUT' }); expect(Date.now() - t).toBeLessThan(2500); expect(fs.readdirSync(work)).toEqual([]);
  });
  it('his Stop ends it at once', async () => { const c = new AbortController(); const t = Date.now(); const p = openPublic(`http://files.example.com:${port}/head`, { ...o, timeoutMs: 20_000, signal: c.signal }); setTimeout(() => c.abort(), 100); await expect(p).rejects.toBeTruthy(); expect(Date.now() - t).toBeLessThan(1000); });
});

describe('a big file for the work folder (net-6)', () => {
  it('201 MB arrive and stay', async () => {
    const work = path.join(base, 'big'); fs.mkdirSync(work); const size = 201 * MB; const block = Buffer.alloc(MB);
    const open = async () => { let left = 201; return { status: 200, headers: { 'content-length': String(size) }, url: 'https://files.example.com/data.bin', body: new Readable({ read() { this.push(left > 0 ? block : null); left -= 1; } }) }; };
    const tool = createDownloadTool({ knownFolders: { get: async () => ({ desktop: work }) }, open, scan: async () => 'clean', freeBytes: async () => 1e13 });
    const r = await tool.execute({ url: 'https://files.example.com/data.bin' }, { workspace: work, facts: {} }); expect(r).toMatchObject({ downloaded: true, bytes: size }); expect(fs.statSync(path.join(work, 'data.bin')).size).toBe(size); fs.rmSync(path.join(work, 'data.bin'));
    expect((await tool.execute({ url: 'https://files.example.com/data.bin', place: 'desktop' }, { workspace: work, facts: {} })).error.code).toBe('TOO_BIG');
  }, 60_000);
});

describe('which questions code answers by itself (net-7, net-8, net-10)', () => {
  const wed = { weekday: 3 };
  it.each(['Remind me tomorrow to watch the news', 'open BBC news', 'open Hacker News', 'email Ravi the news', 'translate the news', 'summarize the news', 'stop the news', 'turn on the news', 'play the news', 'watch the news with me', 'delete the old news', 'add this to the news',
    'I hate the news', 'she reads the news', 'write a news article about cats', 'save the headlines', 'post the news', 'mail me the headlines', 'download the news', 'put the news on my desktop'])('no news question: %s', (q) => expect(parseFact(q, wed)).toBeNull());
  it.each([['latest cricket news', 'cricket'], ['news about ISRO', 'ISRO'], ['show me the news', ''], ['send me the news', ''], ['read me the headlines', ''], ['tell me the latest news', ''], ['give me the headlines', ''], ["what's the news from Karnataka", 'Karnataka'], ['artificial intelligence news', 'artificial intelligence'], ['any news about the election?', 'election']])('news: %s', (q, topic) => expect(parseFact(q, wed)).toMatchObject({ kind: 'news', topic }));
  it.each(['temperature of Mars', 'What is the temperature of the sun?', 'what is the temperature of boiling water', 'temperature for baking bread', 'weather in Mysuru yesterday', 'weather in Mysuru next month', 'weather in Mysuru last week', 'weather in Goa in December', 'What was the weather in Mysuru?', 'temperature of my laptop', 'weather for the wedding', 'weather in 2050', 'weather on Mars', 'weather on the moon', 'forecast for the election', 'weather in winter'])(
    'no weather question: %s', (q) => expect(parseFact(q, wed)).toBeNull());
  it.each([['temperature in London, UK', 'London, UK'], ['weather in Mysuru', 'Mysuru'], ['weather for Bengaluru tomorrow', 'Bengaluru'], ['weather in salem', 'salem'], ["what's the temperature at Hampi", 'Hampi'], ['forecast for Ooty this weekend', 'Ooty'], ['weather of Mysore', 'Mysore']])('weather: %s', (q, place) => expect(parseFact(q, wed)).toMatchObject({ kind: 'weather', place }));
  it('the long-term version is asked for as such', () => {
    expect(parseFact('What is the latest LTS version of Ubuntu?')).toMatchObject({ kind: 'version', name: 'Ubuntu', lts: true }); expect(parseFact('latest stable version of ffmpeg')).toMatchObject({ kind: 'version', name: 'ffmpeg' });
    expect(parseFact('latest stable version of ffmpeg').lts).toBeFalsy(); expect(parseFact('newest Node.js LTS version')).toMatchObject({ kind: 'version', name: 'Node.js', lts: true }); expect(parseFact('latest LTS of Node.js')).toMatchObject({ kind: 'version', name: 'Node.js', lts: true });
  });
});

describe('versions: what was not reached is not "not there" (net-9, net-10)', () => {
  const now = () => Date.parse('2026-12-23T12:00:00Z');
  const make = (map, other = null) => createSources({ now, json: async (u) => { const k = Object.keys(map).find((x) => u.includes(x)); const v = k ? map[k] : other; if (v instanceof Error) throw v; return v; }, read: async () => ({ status: 200, text: '' }) });
  const PY = { info: { name: 'ollama', version: '0.6.1', summary: 'The client' }, urls: [] };
  it('nothing was reached: said so, and not as an answer', async () => {
    await expect(make({}, fail('NOT_REACHED')).version('ffmpeg')).rejects.toMatchObject({ code: 'NOT_REACHED' }); await expect(make({}).version('ffmpeg')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(make({ 'api.github.com': fail('BAD_ANSWER', 'api.github.com answered 403') }).version('ffmpeg')).rejects.toMatchObject({ code: 'NOT_REACHED' });
  });
  it('only a package of that name was found, and the source of the program did not answer: the answer says it', async () => {
    const r = await make({ 'api.github.com': fail('BAD_ANSWER'), 'pypi.org': PY }).version('ollama'); expect(r.answer).toMatch(/Python package ollama: version 0\.6\.1/); expect(r.answer).toMatch(/page of the program itself did not answer/i);
    expect((await make({ 'pypi.org': PY }).version('ollama')).answer).not.toMatch(/did not answer/); expect((await make({ 'endoflife.date': fail('NOT_REACHED'), 'pypi.org': PY }).version('ollama', { kind: 'python' })).answer).not.toMatch(/did not answer/);
  });
  it('the newest long-term version, not the newest one', async () => {
    const list = { result: { releases: [{ name: '26.10', isLts: false, latest: { name: '26.10', date: '2026-10-08' } }, { name: '26.04', isLts: true, latest: { name: '26.04.1', date: '2026-08-06', link: 'https://ubuntu.com/26.04' } }, { name: '24.04', isLts: true, latest: { name: '24.04.5', date: '2026-08-13' } }] } };
    const s = make({ 'products/ubuntu/releases/latest': { result: list.result.releases[0] }, 'products/ubuntu': list }); expect((await s.version('Ubuntu', { lts: true })).answer).toBe('Ubuntu 26.04.1 is the latest version with long-term support, released on 6 August 2026.'); expect((await s.version('Ubuntu')).answer).toMatch(/^Ubuntu 26\.10 /);
    await expect(make({ 'products/ffmpeg': { result: { releases: [{ name: '9', isLts: false, latest: { name: '9.0' } }] } } }).version('ffmpeg', { lts: true })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const l = createLookup({ sources: s }); const r = await l.search('what is the latest LTS version of Ubuntu'); expect(lookupReply(r)).toMatch(/26\.04\.1.*long-term support[\s\S]*Source: https:\/\/ubuntu\.com\/26\.04/);
  });
});
