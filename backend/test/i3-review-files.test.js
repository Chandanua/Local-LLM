// The review of phase I3 (23 December 2026), his files: files-1 to files-9. Each test failed before its fix. The findings are in eval/results/2026-12-23-i3-review.md.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { backLine } from '../src/chat/do-job.js';
import { bringMore, makeCopy } from '../src/files/copy.js';
import { createFinder } from '../src/files/find.js';
import { createUndo } from '../src/files/undo.js';
import { proofsOfRun } from '../src/honesty/proofs.js';
import { createLocks } from '../src/permissions/locks.js';
import { createMarks } from '../src/permissions/marks.js';
import { createFolders } from '../src/tools/folders.js';
import { createTidy } from '../src/tools/tidy.js';

const win = process.platform === 'win32';
describe.runIf(win)('his files', () => {
  let base; let n = 0; let his; let ws; let undo; let folders; let tool;
  const locks = createLocks({}); const lock = (p, o) => locks.path(p, o);
  beforeAll(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-i3files-'))); });
  afterAll(() => { fs.rmSync(base, { recursive: true, force: true }); });
  beforeEach(() => {
    n += 1; his = path.join(base, `his${n}`); ws = path.join(base, `ws${n}`); fs.mkdirSync(his); fs.mkdirSync(ws); undo = createUndo({ dir: path.join(base, `undo${n}`), lock });
    folders = createFolders({ lock, knownFolders: { get: async () => ({}) }, undo }); tool = (name) => folders.tools.find((t) => t.name === name);
  });
  const put = (root, files) => { for (const [rel, data] of Object.entries(files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } };
  const run = async (name, args, runId = `job${n}`, wish = 'fix it') => { const t = tool(name); const ctx = { workspace: ws, runId, wish }; const facts = await t.facts(args, ctx); return t.execute(args, { ...ctx, facts }); };
  const back = async (runId) => { const out = []; for (const c of await folders.toBringBack(ws)) out.push(await run(c.name, c.args, runId)); return out; };
  const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
  const everything = (dir) => fs.readdirSync(dir, { recursive: true }).map(String);

  it('files-1: a folder above a locked one is copied without what the lock closes', async () => {
    put(his, { 'AppData/Local/Google/Chrome/User Data/Default/Cookies': 'c', 'AppData/Local/Google/x.txt': 'x', 'AppData/Roaming/Mozilla/Firefox/Profiles/a/cookies.sqlite': 'c', 'note.txt': 'n' });
    const google = await run('work_on', { path: path.join(his, 'AppData', 'Local', 'Google') }); expect(google.files).toEqual(['x.txt']); expect(google.closed).toBeTruthy();
    const home = await run('work_on', { path: his }); expect(home.files).toEqual(expect.arrayContaining(['note.txt', 'AppData/Local/Google/x.txt'])); expect(JSON.stringify([home, everything(ws)])).not.toMatch(/cookies/i);
    const { base: got } = await makeCopy(path.join(his, 'AppData'), path.join(ws, 'more'), { limits: { files: 0, bytes: 1e6, oneFile: 1e6, lookMs: 3000 }, lock }); expect(await bringMore(path.join(his, 'AppData'), path.join(ws, 'more'), got, ['Local/Google/Chrome/User Data/Default/Cookies', 'Local/Google/x.txt'], { lock })).toEqual(['Local/Google/x.txt']);
  });

  it('files-2: two named files of one folder both go back, and one Undo takes both out', async () => {
    put(his, { 'a.txt': 'teh a', 'b.txt': 'teh b' }); for (const f of ['a.txt', 'b.txt']) await run('work_on', { path: path.join(his, f) }); put(ws, { 'a.txt': 'the a', 'b.txt': 'the b' });
    const out = await back(); expect(out.map((r) => r.error)).toEqual([undefined, undefined]); expect([read(his, 'a.txt'), read(his, 'b.txt')]).toEqual(['the a', 'the b']);
    await undo.undo(`job${n}`); expect([read(his, 'a.txt'), read(his, 'b.txt')]).toEqual(['teh a', 'teh b']);
  });
  it('files-2: a folder and a file in it: the same file does not go back twice', async () => {
    put(his, { 'a.txt': 'teh a', 'c.txt': 'c' }); await run('work_on', { path: path.join(his, 'a.txt') }); await run('work_on', { path: his }); /* (the other way round the file is taken from the folder's copy) */ put(ws, { [`${path.basename(his)}/c.txt`]: 'cc', 'a.txt': 'the a' });
    await back(); expect([read(his, 'a.txt'), read(his, 'c.txt')]).toEqual(['the a', 'cc']);
  });

  it('files-3: a job that changed hundreds of files is not told as one that did not work', () => {
    const done = Array.from({ length: 700 }, (_, i) => ({ kind: 'renamed', rel: `Holiday/2026-12-23 at the beach ${i}.jpg`, from: `Holiday/IMG_${i}.jpg` })); const text = JSON.stringify({ ok: true, result: { done, both: [], failed: [], count: 700, root: 'E:\\Photos' } });
    const cut = JSON.stringify({ truncated: true, partial: text.slice(0, 1000) }); // rows of older jobs
    const proofs = proofsOfRun({ steps: [{ kind: 'tool', tool: 'change_file', decision: 'allow', result_json: cut }] }); expect(proofs.back[0]?.refused).toBeUndefined();
  });

  it('files-4: a single named file that gets a new name gets it in his folder too', async () => {
    put(his, { 'report.docx': 'r', 'other.txt': 'o' }); await run('work_on', { path: path.join(his, 'report.docx') }, undefined, 'Rename my report.docx to final.docx'); fs.renameSync(path.join(ws, 'report.docx'), path.join(ws, 'final.docx')); put(ws, { 'help.py': 'x' });
    expect(await folders.changed(ws)).toBe(true); await back(); expect(fs.readdirSync(his).sort()).toEqual(['final.docx', 'other.txt']); await undo.undo(`job${n}`); expect(fs.readdirSync(his).sort()).toEqual(['other.txt', 'report.docx']);
  });
  it('files-4: without a wish for a new name, a moved copy never renames his file', async () => { put(his, { 'report.docx': 'r' }); await run('work_on', { path: path.join(his, 'report.docx') }, undefined, 'Put a copy of report.docx on my Desktop'); fs.renameSync(path.join(ws, 'report.docx'), path.join(ws, 'final.docx')); expect(await folders.changed(ws)).toBe(false); expect(await folders.toBringBack(ws)).toEqual([]); });
  it('files-4: files that are only gone from the copy are no change of his folder', async () => { put(his, { 'a.txt': 'a', 'logs/1.log': '1' }); await run('work_on', { path: his }); fs.rmSync(path.join(ws, path.basename(his), 'logs'), { recursive: true }); expect(await folders.changed(ws)).toBe(false); expect(await folders.gone(ws)).toEqual([path.join(his, 'logs', '1.log')]); });

  it('files-5: "came from the internet" stays on the file, in the copy and in his folder', async () => {
    const zone = (p) => { try { return read(`${p}:Zone.Identifier`); } catch { return ''; } };
    put(his, { 'invoice.txt': 'pay', 'mine.txt': 'm' }); fs.writeFileSync(path.join(his, 'invoice.txt:Zone.Identifier'), '[ZoneTransfer]\r\nZoneId=3\r\n'); await run('work_on', { path: his }); const dir = path.join(ws, path.basename(his));
    expect(zone(path.join(dir, 'invoice.txt'))).toMatch(/ZoneId=3/); expect(zone(path.join(dir, 'mine.txt'))).toBe('');
    const marks = createMarks({ wish: 'sum up the invoice', root: () => ws }); marks.noted({ name: 'read_file', args: {}, result: { content: 'pay' }, located: [{ abs: path.join(dir, 'invoice.txt') }] }); expect(marks.before({ name: 'run_in_project', lines: ['cmd'] })).toMatchObject({ ruleId: 'outside' });
    put(dir, { 'loaded.txt': 'l' }); fs.writeFileSync(path.join(dir, 'loaded.txt:Zone.Identifier'), '[ZoneTransfer]\r\nZoneId=3\r\n'); await back(); expect(zone(path.join(his, 'loaded.txt'))).toMatch(/ZoneId=3/);
  });

  it('files-6: two full paths in one wish, with and without quotes', async () => {
    put(his, { 'a.csv': 'a', 'b.csv': 'b', 'my list.csv': 'c' }); const find = createFinder({ knownFolders: { get: async () => ({}) }, drives: () => [], ms: 300 }); const [a, b, c] = ['a.csv', 'b.csv', 'my list.csv'].map((f) => path.join(his, f));
    for (const text of [`Compare ${a} and ${b}`, `Compare "${a}" and "${b}"`, `Compare ${a}, ${b}`]) expect(await find(text), text).toMatchObject({ path: a, more: [b] });
    expect(await find(`Merge ${a}, ${c} and ${b} into one file`)).toMatchObject({ path: a, more: [c, b] }); expect((await find(`Open ${c} and sort it`)).path).toBe(c); expect(await find(`Compare ${a} and ${path.join(his, 'gone.csv')}`)).toMatchObject({ missing: expect.stringContaining('gone.csv') });
  });

  it('files-7: a file that appears under the new name in that moment is not written over', async () => {
    put(his, { 'a.txt': 'a', 'b.txt': 'b' }); const copy = path.join(ws, 'c'); const { base: was } = await makeCopy(his, copy); put(copy, { 'a.txt': 'aa' }); const rename = fs.promises.rename;
    const spy = vi.spyOn(fs.promises, 'rename').mockImplementation(async (from, to) => { const r = await rename(from, to); if (String(to).endsWith('steps.json') && !fs.existsSync(path.join(his, 'c.txt'))) fs.writeFileSync(path.join(his, 'c.txt'), 'his'); return r; });
    try { const out = await undo.bringBack({ id: 'j', root: his, copy, base: was, changes: { changed: ['a.txt'], added: [], renamed: [{ from: 'b.txt', to: 'c.txt' }], removed: [] } }); expect(out.failed).toEqual([{ rel: 'c.txt', why: 'there is already a file with the new name' }]); } finally { spy.mockRestore(); }
    expect([read(his, 'c.txt'), read(his, 'b.txt'), read(his, 'a.txt')]).toEqual(['his', 'b', 'aa']);
  });
  it('files-8: tidying never goes through a link, for Undo would not follow it', async () => {
    put(his, { 'x.jpg': 'j' }); const other = path.join(base, `other${n}`); fs.mkdirSync(other); fs.symlinkSync(other, path.join(his, 'Pictures'), 'junction'); const old = new Date(Date.now() - 9e7); fs.utimesSync(path.join(his, 'x.jpg'), old, old);
    const t = createTidy({ lock, knownFolders: { get: async () => ({}) }, undo, now: () => Date.now() + 9e7 }); const args = { path: his, by: 'kind', try: false }; const r = await t.execute(args, { runId: 'j', facts: await t.facts(args) }); expect(r).toMatchObject({ moved: 0, stays: expect.stringContaining('1 files stay') }); expect(fs.readdirSync(other)).toEqual([]); expect(fs.existsSync(path.join(his, 'x.jpg'))).toBe(true);
  });
  it('files-9: a file that another program holds shut is named, and a new one of that name does not count as his change', async () => {
    put(his, { 'a.txt': 'a', 'budget.xlsx': 'b' }); const readFile = fs.promises.readFile; const spy = vi.spyOn(fs.promises, 'readFile').mockImplementation(async (p, ...a) => { if (String(p) === path.join(his, 'budget.xlsx')) throw Object.assign(new Error('EBUSY'), { code: 'EBUSY' }); return readFile(p, ...a); });
    let r; try { r = await run('work_on', { path: his }); } finally { spy.mockRestore(); } expect(r).toMatchObject({ files: ['a.txt'], notReadable: ['budget.xlsx'] });
    put(ws, { [`${path.basename(his)}/budget.xlsx`]: 'new' }); const [out] = await back(); expect(out.both).toEqual([{ rel: 'budget.xlsx', mine: 'budget (Jarvis).xlsx', there: true }]); expect(backLine([out], ws)).toMatch(/budget\.xlsx was there already/); expect(read(his, 'budget.xlsx')).toBe('b');
  });
  it('files-10: an Undo in which one file had to stay is not the newest one for ever', async () => { put(his, { 'n1.txt': '1', 'n2.txt': '2' }); await undo.noteNew({ id: 'B', chatId: 'c', files: [path.join(his, 'n1.txt'), path.join(his, 'n2.txt')] }); put(his, { 'n2.txt': 'his words' }); expect(undo.info('B').undoneAt).toBeUndefined(); const r = await undo.undo('B'); expect(r).toMatchObject({ undone: ['n1.txt'], failed: [{ rel: 'n2.txt' }] }); expect(undo.info('B')).toMatchObject({ state: 'done', undoneAt: expect.any(Number) }); });
});
