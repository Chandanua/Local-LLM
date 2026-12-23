// MASTER I 3.5: a private copy, only changed files go back, one Undo per job, and no path that is spelled to get somewhere else.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bringMore, makeCopy, whatChanged } from '../src/files/copy.js';
import { asBranch } from '../src/files/branch.js';
import { createFinder, namesIn } from '../src/files/find.js';
import { insidePlace, plainPath, realPlace } from '../src/files/place.js';
import { createUndo } from '../src/files/undo.js';
import { createLocks } from '../src/permissions/locks.js';

const win = process.platform === 'win32';
describe.runIf(win)('his folders', () => {
  let base; let n = 0; let his; let copy; let undo; let undoDir;
  beforeAll(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-files-'))); });
  afterAll(() => { fs.rmSync(base, { recursive: true, force: true }); });
  beforeEach(() => { n += 1; his = path.join(base, `his${n}`); copy = path.join(base, `copy${n}`); undoDir = path.join(base, `undo${n}`); fs.mkdirSync(his); undo = createUndo({ dir: undoDir }); });
  const put = (root, files) => { for (const [rel, data] of Object.entries(files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } };
  const photo = (root) => { const out = {}; const walk = (d) => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) { const r = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { out[`${r}/`] = 'folder'; walk(r); } else out[r] = `${fs.readFileSync(path.join(root, r)).toString('base64')} ${Math.round(fs.statSync(path.join(root, r)).mtimeMs)}`; } }; walk(''); return out; };

  describe('paths', () => {
    it.each(['..\\x', 'C:x', '\\\\server\\share\\x', '//server/share', '\\\\?\\C:\\x', '\\\\.\\C:', 'C:\\a\\..\\b', 'C:\\a\\.\\b', 'C:\\a\\...\\b', 'C:\\x.txt:hidden', 'C:\\x::$DATA', 'C:\\CON', 'C:\\a\\nul.txt', 'C:\\a\\com1', 'C:\\a\\LPT9.log', 'C:\\a\\COM\u00b9', 'C:\\a.\\b', 'C:\\a \\b', 'C:\\b.txt.', 'C:\\b.txt ..', 'C:\\a*b', 'C:\\a?b', 'C:\\a|b', 'C:\\a\u202etxt.exe', 'C:\\a\nb', 'file:///C:/x', 'relative\\x', '', '   ', null, 7])('%j is refused', (p) => { expect(() => plainPath(p)).toThrow(); });
    it('ordinary ones pass', () => { expect(plainPath('e:/Projects/My App/read me.txt')).toBe('E:\\Projects\\My App\\read me.txt'); expect(plainPath('C:\\Übung\\एक.txt')).toBe('C:\\Übung\\एक.txt'); });
    it('a junction, a short name, his keys and Windows itself are refused', () => {
      put(his, { 'secret/a.txt': 'x', 'a long folder name/b.txt': 'y' }); const link = path.join(base, `link${n}`); fs.symlinkSync(path.join(his, 'secret'), link, 'junction');
      expect(() => realPlace(link)).toThrow(/link/); expect(() => realPlace(path.join(link, 'a.txt'))).toThrow(/link/); expect(() => insidePlace(base, `link${n}/new.txt`)).toThrow(/link/); for (const rel of ['../x', 'a/../../x', './x', 'a\\..\\..\\x', 'x:y', 'nul', 'a./b', '']) expect(() => insidePlace(his, rel), rel).toThrow();
      const short = execFileSync('cmd', ['/d', '/c', 'for %I in (.) do @echo %~sI'], { cwd: path.join(his, 'a long folder name'), encoding: 'utf8' }).trim(); if (/~\d/.test(short)) expect(() => realPlace(short)).toThrow();
      const locks = createLocks({ dataDirs: [path.join(his, 'secret')] }); const lock = (p, o) => locks.path(p, o);
      expect(() => realPlace(path.join(his, 'secret', 'a.txt'), { lock })).toThrow(expect.objectContaining({ code: 'LOCKED' })); expect(() => realPlace('C:\\Windows\\System32', { lock })).toThrow(expect.objectContaining({ code: 'LOCKED' }));
      expect(realPlace(his, { lock, write: true })).toMatchObject({ path: his, isFolder: true }); expect(() => realPlace(path.join(his, 'nothing'))).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }));
    });
  });

  describe('the copy', () => {
    it('has his newest files, not node_modules, git, keys, links or huge ones', async () => {
      put(his, { 'a.txt': 'new', 'src/b.js': 'b', 'node_modules/x/i.js': 'x', '.git/HEAD': 'x', '.env': 'KEY=1', 'big.bin': Buffer.alloc(3000), 'sub/.venv/x.py': 'x' }); put(base, { [`out${n}/o.txt`]: 'outside' }); fs.symlinkSync(path.join(base, `out${n}`), path.join(his, 'link'), 'junction');
      const r = await makeCopy(his, copy, { limits: { files: 100, bytes: 1e6, oneFile: 2000, lookMs: 5000 } });
      expect([...r.base.keys()].sort()).toEqual(['a.txt', 'src/b.js']); expect(r.left).toMatchObject({ secret: ['.env'], huge: ['big.bin'], later: 0 }); expect(Object.keys(photo(copy))).toEqual(['a.txt', 'src/', 'src/b.js']);
    });
    it('a big folder: what his words name comes first, the rest when it is needed', async () => {
      const files = {}; for (let i = 0; i < 60; i += 1) files[`f${i}.txt`] = `${i}`; files['deep/down/invoice march.txt'] = 'x'; put(his, files);
      const r = await makeCopy(his, copy, { wish: 'fix the total in my march invoice', limits: { files: 10, bytes: 1e6, oneFile: 1e6, lookMs: 5000 } }); expect(r.base.has('deep/down/invoice march.txt')).toBe(true); expect(r.base.size).toBe(10); expect(r.left.later).toBe(51);
      const missing = Object.keys(files).filter((f) => !r.base.has(f)).slice(0, 2); expect(await bringMore(his, copy, r.base, missing)).toEqual(missing); expect(r.base.size).toBe(12);
    });
  });

  const work = async (change) => { const { base: was } = await makeCopy(his, copy); change(); const changes = await whatChanged(copy, was); return { was, changes, back: (id = 'job1') => undo.bringBack({ id, root: his, copy, base: was, changes }) }; };
  describe('back, and Undo', () => {
    const KINDS = {
      code: { 'package.json': '{}\r\n', 'src/a.js': 'let a = 1;\n', 'src/deep/b.js': 'b' },
      'odd names': { 'read me (1).txt': 'x', 'Übung/एक दो.txt': 'hindi', '#1 %temp% & co.txt': 'y' },
      bytes: { 'a.bin': Buffer.from([0, 255, 13, 10, 0]), 'bom.txt': Buffer.from([0xEF, 0xBB, 0xBF, 65]), 'utf16.txt': Buffer.from('hi', 'utf16le'), 'empty.txt': '' },
      photos: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`IMG_${i}.jpg`, Buffer.from(`photo ${i}`)])),
      mixed: { 'a.txt': 'one', '.env': 'KEY=1', 'node_modules/m/i.js': 'm', 'long/way/down/to/the/file.md': '# hi' },
    };
    it.each(Object.keys(KINDS))('%s: after Undo every byte, name and time is as before', async (kind) => {
      put(his, KINDS[kind]); const before = photo(his); const names = Object.keys(KINDS[kind]).filter((f) => !/\.env|node_modules/.test(f));
      const w = await work(() => { names.forEach((f, i) => { const p = path.join(copy, f); if (i % 3 === 0) fs.writeFileSync(p, `changed ${i}`); else if (i % 3 === 1 && fs.statSync(p).size) { fs.mkdirSync(path.join(copy, 'new place'), { recursive: true }); fs.renameSync(p, path.join(copy, 'new place', `n${i}${path.extname(f)}`)); } }); put(copy, { 'made/by/jarvis.txt': 'hello' }); });
      const r = await w.back(); expect(r.failed).toEqual([]); expect(r.both).toEqual([]); expect(photo(his)).not.toEqual(before); expect(fs.readFileSync(path.join(his, 'made/by/jarvis.txt'), 'utf8')).toBe('hello'); expect(undo.info('job1')).toMatchObject({ state: 'done', roots: [his] });
      const u = await undo.undo('job1'); expect(u.failed).toEqual([]); expect(photo(his)).toEqual(before); expect(undo.info('job1').state).toBe('undone'); expect(await undo.undo('job1')).toBeNull();
    });
    it('what he changed meanwhile is never written over: both versions stay', async () => {
      put(his, { 'a.txt': 'old', 'b.txt': 'old b' }); const w = await work(() => { put(copy, { 'a.txt': 'from Jarvis', 'b.txt': 'b2', 'c.txt': 'c from Jarvis' }); }); put(his, { 'a.txt': 'his own words', 'c.txt': 'his c' });
      const r = await w.back(); expect(r.both.map((b) => b.mine).sort()).toEqual(['a (Jarvis).txt', 'c (Jarvis).txt']); const t = (f) => fs.readFileSync(path.join(his, f), 'utf8'); expect([t('a.txt'), t('a (Jarvis).txt'), t('b.txt'), t('c.txt')]).toEqual(['his own words', 'from Jarvis', 'b2', 'his c']);
      put(his, { 'b.txt': 'he went on writing' }); const u = await undo.undo('job1'); expect(u.both).toEqual([{ rel: 'b.txt', old: 'b (before).txt' }]); expect([t('a.txt'), t('b.txt'), t('b (before).txt'), t('c.txt')]).toEqual(['his own words', 'he went on writing', 'old b', 'his c']); expect(fs.existsSync(path.join(his, 'a (Jarvis).txt'))).toBe(false);
    });
    it('a file the job deleted stays in his folder; keys and git are never written', async () => {
      put(his, { 'a.txt': 'a', 'b.txt': 'b', '.git/HEAD': 'ref' }); const w = await work(() => { fs.unlinkSync(path.join(copy, 'a.txt')); put(copy, { '.env': 'X=1', '.git/hooks/pre-commit': 'evil', '.git/HEAD': 'evil' }); });
      expect(w.changes.removed).toEqual(['a.txt']); const r = await w.back(); expect(r.done).toEqual([]); expect(r.failed.map((f) => f.rel)).toEqual(['.env']); expect(Object.keys(photo(his)).sort()).toEqual(['.git/', '.git/HEAD', 'a.txt', 'b.txt']); expect(fs.readFileSync(path.join(his, '.git/HEAD'), 'utf8')).toBe('ref');
    });
    it('a folder swapped for a link in the last moment: nothing goes through it', async () => {
      put(his, { 'sub/a.txt': 'a' }); const out = path.join(base, `away${n}`); put(out, { 'a.txt': 'a' }); const w = await work(() => { put(copy, { 'sub/a.txt': 'changed', 'sub/new.txt': 'n' }); }); fs.renameSync(path.join(his, 'sub'), path.join(his, 'sub2')); fs.symlinkSync(out, path.join(his, 'sub'), 'junction');
      const r = await w.back(); expect(r.done).toEqual([]); expect(r.failed).toHaveLength(2); expect(fs.readdirSync(out)).toEqual(['a.txt']); expect(fs.readFileSync(path.join(out, 'a.txt'), 'utf8')).toBe('a');
    });
    it('a read-only file: says so, the others go back; one job brings back once', async () => {
      put(his, { 'a.txt': 'a', 'b.txt': 'b' }); fs.chmodSync(path.join(his, 'a.txt'), 0o444); const w = await work(() => { put(copy, { 'a.txt': 'a2', 'b.txt': 'b2' }); }); const r = await w.back(); fs.chmodSync(path.join(his, 'a.txt'), 0o666);
      expect(r.failed).toMatchObject([{ rel: 'a.txt', why: expect.stringMatching(/read-only/) }]); expect(r.done.map((d) => d.rel)).toEqual(['b.txt']); expect(fs.readFileSync(path.join(his, 'a.txt'), 'utf8')).toBe('a'); await expect(w.back()).rejects.toThrow(/already/); await expect(w.back('../x')).rejects.toThrow(/bad id/);
      await undo.undo('job1'); expect(fs.readFileSync(path.join(his, 'b.txt'), 'utf8')).toBe('b');
    });
    it('two folders and a new file on the Desktop: one Undo for all', async () => {
      put(his, { 'one/a.txt': 'a', 'two/b.txt': 'b', 'desk/x.txt': 'his' }); const before = photo(his);
      for (const d of ['one', 'two']) { const to = path.join(copy, d); const { base: was } = await makeCopy(path.join(his, d), to); put(to, { 'new.txt': d }); await undo.bringBack({ id: 'job1', chatId: 'c1', root: path.join(his, d), copy: to, base: was, changes: await whatChanged(to, was) }); }
      put(his, { 'desk/qr.png': 'png' }); await undo.noteNew({ id: 'job1', files: [path.join(his, 'desk', 'qr.png')] }); expect(undo.info('job1')).toMatchObject({ files: 3, chatId: 'c1' });
      expect((await undo.undo('job1')).undone.sort()).toEqual(['new.txt', 'new.txt', 'qr.png']); expect(photo(his)).toEqual(before);
    });
    it('a cut in the middle can be undone', async () => {
      put(his, { 'a.txt': 'a', 'b.txt': 'b' }); const before = photo(his); const w = await work(() => { put(copy, { 'a.txt': 'a2', 'b.txt': 'b2', 'c.txt': 'c' }); }); await w.back(); fs.writeFileSync(path.join(his, 'b.txt'), 'b'); fs.utimesSync(path.join(his, 'b.txt'), new Date(), new Date(Number(before['b.txt'].split(' ')[1]))); fs.unlinkSync(path.join(his, 'c.txt')); // as if only a.txt had been written
      const u = await undo.undo('job1'); expect(u).toMatchObject({ undone: ['a.txt'], failed: [] }); expect(Object.keys(photo(his))).toEqual(['a.txt', 'b.txt']); expect(photo(his)['a.txt']).toBe(before['a.txt']);
    });
    it('30 days and the size limit: the oldest go, nothing else in that folder', async () => {
      let t = 0; const u = createUndo({ dir: undoDir, now: () => t, keep: { days: 30, bytes: 10_000 } }); put(undoDir, { 'his own.txt': 'x', 'other/x.txt': 'x' }); put(his, { 'a.txt': 'a'.repeat(4000) });
      for (const [i, id] of ['j1', 'j2', 'j3', 'j4'].entries()) { t = (i + 1) * 86_400_000; const to = path.join(base, `c${n}-${i}`); const { base: was } = await makeCopy(his, to); put(to, { 'a.txt': String(i).repeat(4000) }); await u.bringBack({ id, root: his, copy: to, base: was, changes: await whatChanged(to, was) }); }
      expect(await u.tidy()).toEqual(['j2', 'j1']); t = 33.5 * 86_400_000; expect(await u.tidy()).toEqual(['j3']); expect(fs.readdirSync(undoDir).sort()).toEqual(['his own.txt', 'j4', 'other']);
    });
  });
});

describe('what his words name', () => {
  it.each([
    ['fix the typo in my report on E:', { doc: 'report', drive: 'E' }], ['work in my StayNet folder and add a README', { folder: 'StayNet' }], ['Shorten "leave letter.docx"', { file: 'leave letter.docx' }],
    ['how many PDFs are in my Downloads?', { known: 'downloads', file: null, folder: null }], ['sort the files in E:\\Photos\\2025 by month', { paths: ['E:\\Photos\\2025 by month'] }], ['rename the photos in the folder called "Goa trip"', { folder: 'Goa trip' }],
    ['update budget.xlsx on my desktop', { file: 'budget.xlsx', known: 'desktop' }], ['What is the capital of France?', { paths: [], file: null, folder: null, doc: null, known: null, drive: null }], ['make a new folder for my project', { folder: null }], ['summarize my mail', { doc: null }], ['Explain node.js to me', { file: 'node.js' }],
  ])('%s', (text, want) => { expect(namesIn(text)).toMatchObject(want); });
});

describe.runIf(win)('finding it', () => {
  let base; let known; let drive;
  beforeAll(() => {
    base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-find-'))); known = Object.fromEntries(['desktop', 'documents', 'downloads'].map((k) => [k, path.join(base, 'me', k)])); drive = path.join(base, 'drive');
    const put = (rel, at) => { const p = path.join(base, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); fs.utimesSync(p, at, at); };
    put('me/desktop/budget.xlsx', 1000); put('me/documents/uni/lab report.docx', 1000); put('me/documents/lab report old.docx', 9000); put('me/downloads/a.pdf', 1000); put('drive/Projects/StayNet/a.js', 1000); put('drive/Projects/StayNet-old/a.js', 1000); put('drive/x/plan.md', 1000); put('drive/y/plan.md', 5000); put('drive/shut/secret plan.txt', 1000); put('drive/node_modules/deep.txt', 1);
  });
  afterAll(() => { fs.rmSync(base, { recursive: true, force: true }); });
  const find = (text, more = {}) => createFinder({ knownFolders: { get: async () => known }, drives: () => [drive], lock: (p) => (/\\shut(\\|$)/.test(p) ? { reason: 'closed' } : null), ...more })(text);
  it('by name, by place, by path; two alike: the newest, and the other one is told', async () => {
    expect(await find('update budget.xlsx')).toMatchObject({ path: path.join(known.desktop, 'budget.xlsx'), isFolder: false, others: [] }); expect((await find('fix my lab report')).path).toBe(path.join(known.documents, 'uni', 'lab report.docx'));
    expect(await find('work in my staynet folder')).toMatchObject({ path: path.join(drive, 'Projects', 'StayNet'), isFolder: true }); expect(await find('read plan.md')).toMatchObject({ path: path.join(drive, 'y', 'plan.md'), others: [path.join(drive, 'x', 'plan.md')] });
    expect(await find('how many files are in my Downloads')).toMatchObject({ path: known.downloads, isFolder: true }); expect(await find(`Sort ${path.join(drive, 'Projects')} by name`)).toMatchObject({ path: path.join(drive, 'Projects'), isFolder: true });
  });
  it('several files, and a project he used before by its bare name', async () => { expect(await find('compare budget.xlsx and plan.md')).toMatchObject({ path: path.join(known.desktop, 'budget.xlsx'), more: [path.join(drive, 'y', 'plan.md')] }); expect(await find('compare budget.xlsx and nope.md')).toEqual({ missing: 'nope.md' }); const recents = () => [path.join(drive, 'Projects', 'StayNet')]; expect((await find('add dark mode to StayNet', { recents })).path).toBe(recents()[0]); expect(await find('add dark mode to StayNets', { recents })).toBeNull(); });
  it('not there, shut, or no place at all', async () => { expect(await find('open nothing.pdf')).toEqual({ missing: 'nothing.pdf' }); expect(await find(`read ${path.join(drive, 'shut', 'secret plan.txt')}`)).toMatchObject({ refused: 'closed' }); expect(await find('read "secret plan.txt"')).toEqual({ missing: 'secret plan.txt' }); expect(await find('write a poem')).toBeNull(); expect(await find('read deep.txt')).toEqual({ missing: 'deep.txt' }); expect(await find('read \\\\server\\x\\a.txt').then((r) => r === null || Boolean(r.missing))).toBe(true); });
  it('a branch of his own source: his files, his index and his branch stay as they are', async () => {
    const repo = path.join(base, 'repo'); fs.mkdirSync(path.join(repo, 'src'), { recursive: true }); const g = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(repo, 'src/a.js'), 'one\n'); fs.writeFileSync(path.join(repo, 'b.txt'), 'b\n'); g('init', '-q', '-b', 'main'); g('add', '.'); g('commit', '-q', '-m', 'first'); fs.writeFileSync(path.join(repo, 'b.txt'), 'not committed\n'); g('add', 'b.txt'); const was = [g('rev-parse', 'HEAD'), g('status', '--porcelain'), g('branch', '--show-current')];
    const copy = path.join(base, 'work', 'copy'); const { base: b } = await makeCopy(repo, copy); fs.writeFileSync(path.join(copy, 'src/a.js'), 'two\n'); fs.writeFileSync(path.join(copy, 'new.js'), 'n\n');
    const r = await asBranch({ id: 'abcdef1234', root: repo, copy, changes: await whatChanged(copy, b), title: 'Fix it' }); expect(r).toMatchObject({ branch: 'jarvis/abcdef12' });
    expect([g('rev-parse', 'HEAD'), g('status', '--porcelain'), g('branch', '--show-current')]).toEqual(was); expect(fs.readFileSync(path.join(repo, 'src/a.js'), 'utf8')).toBe('one\n'); expect(g('diff', '--name-only', 'main', r.branch).split('\n').sort()).toEqual(['new.js', 'src/a.js']); expect(g('show', `${r.branch}:src/a.js`)).toBe('two'); await expect(asBranch({ id: 'abcdef1234', root: repo, copy, changes: await whatChanged(copy, b), title: 'x' })).rejects.toThrow();
  });
});
