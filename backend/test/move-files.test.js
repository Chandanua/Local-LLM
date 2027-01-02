// "Move all PDFs from Downloads to my College folder", "copy the hall ticket to the Desktop": files of his go to another folder of his, by code, and one Undo brings them back.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createUndo } from '../src/files/undo.js';
import { askAbout } from '../src/permissions/question.js';
import { linesOf } from '../src/permissions/switches.js';
import { createMove } from '../src/tools/move.js';

const win = process.platform === 'win32'; let tmp; let n = 0; let known; let undo; let tool;
beforeAll(() => { tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-move-'))); });
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const put = (rel, text = rel) => { const p = path.join(tmp, String(n), rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
const at = (rel) => path.join(tmp, String(n), rel); const names = (rel) => fs.readdirSync(at(rel)).sort();
beforeEach(() => {
  n += 1; for (const f of ['Downloads/a.pdf', 'Downloads/b.pdf', 'Downloads/c.txt', 'Downloads/old/deep.pdf', 'Documents/College/b.pdf']) put(f); fs.mkdirSync(at('Desktop'));
  known = { desktop: at('Desktop'), documents: at('Documents'), downloads: at('Downloads') }; const lock = (p) => (/Locked/.test(p) ? { reason: 'this place is closed' } : null);
  undo = createUndo({ dir: at('undo'), lock }); tool = createMove({ knownFolders: { get: async () => known }, lock, undo });
});
const run = async (args, id = `r${n}`) => { const facts = await tool.facts(args); const no = await tool.precheck(args); return no ?? tool.execute(args, { facts, runId: id, wish: 'move them', chatId: null }); };

describe.runIf(win)('move_files', () => {
  it('a kind of files from one folder to another; what lies deeper stays, and nothing there is written over', async () => {
    const r = await run({ from: 'downloads', to: 'documents/College', only: '*.pdf' });
    expect(r).toMatchObject({ moved: 2, folder: at('Documents/College'), from: at('Downloads') }); expect(r.files).toEqual(['a.pdf', 'b (2).pdf']);
    expect(names('Downloads')).toEqual(['c.txt', 'old']); expect(names('Documents/College')).toEqual(['a.pdf', 'b (2).pdf', 'b.pdf']); expect(fs.readFileSync(at('Documents/College/b.pdf'), 'utf8')).toBe('Documents/College/b.pdf');
    const back = await undo.undo(`r${n}`); expect(back.failed).toEqual([]); expect(names('Downloads')).toEqual(['a.pdf', 'b.pdf', 'c.txt', 'old']); expect(names('Documents/College')).toEqual(['b.pdf']);
  });
  it('one file, to a folder that is made for it; Undo takes the empty folder away again', async () => {
    const r = await run({ from: at('Downloads/c.txt'), to: 'documents/Bills' }); expect(r).toMatchObject({ moved: 1, made: 'Bills' }); expect(names('Documents/Bills')).toEqual(['c.txt']);
    expect((await undo.undo(`r${n}`)).undone).toEqual(['c.txt']); expect(names('Downloads')).toContain('c.txt'); expect(fs.existsSync(at('Documents/Bills'))).toBe(false);
  });
  it('several by name, as copies: the old ones stay, and Undo takes only the copies away', async () => {
    const r = await run({ from: 'downloads', to: 'desktop', files: ['a.pdf', 'c.txt', 'nope.txt'], copy: true }); expect(r).toMatchObject({ copied: 2, notThere: ['nope.txt'] }); expect(names('Desktop')).toEqual(['a.pdf', 'c.txt']); expect(names('Downloads')).toContain('a.pdf');
    await undo.undo(`r${n}`); expect(names('Desktop')).toEqual([]); expect(names('Downloads')).toContain('a.pdf');
  });
  it('a copy he has changed since stays at Undo, and a file that is back already is not written over', async () => {
    await run({ from: 'downloads', to: 'desktop', files: ['a.pdf'], copy: true }); fs.writeFileSync(at('Desktop/a.pdf'), 'his own words now'); const back = await undo.undo(`r${n}`); expect(back.failed[0]).toMatchObject({ rel: 'a.pdf' }); expect(names('Desktop')).toEqual(['a.pdf']);
    n += 0; await run({ from: 'downloads', to: 'documents', files: ['c.txt'] }, 'again'); put('Downloads/c.txt', 'a new one'); const b2 = await undo.undo('again'); expect(b2.failed[0].why).toMatch(/old name/); expect(fs.readFileSync(at('Downloads/c.txt'), 'utf8')).toBe('a new one'); expect(names('Documents')).toContain('c.txt');
  });
  it('try shows it and moves nothing; the same folder, a closed place, a project and a whole drive are refused', async () => {
    expect(await run({ from: 'downloads', to: 'desktop', only: '*.pdf', try: true })).toMatchObject({ wouldMove: 2, examples: ['a.pdf', 'b.pdf'] }); expect(names('Desktop')).toEqual([]);
    expect((await run({ from: 'downloads', to: 'downloads' })).error.code).toBe('SAME_PLACE'); put('Downloads/Locked/x.txt'); expect((await run({ from: 'downloads', to: 'downloads/Locked' })).error.message).toMatch(/closed/);
    put('Downloads/app/package.json', '{}'); put('Downloads/app/index.js'); expect((await run({ from: 'downloads/app', to: 'desktop' })).error.code).toBe('A_PROJECT'); expect((await run({ from: 'C:\\', to: 'desktop' })).error.code).toBe('TOO_BIG');
    expect((await run({ from: 'downloads', to: 'documents/nowhere/deeper' })).error.code).toBe('NOT_FOUND'); expect((await run({ from: 'downloads', to: 'documents/a:b' })).error).toBeTruthy(); expect((await run({ from: 'downloads', to: at('Documents/College/b.pdf') })).error.code).toBe('NOT_A_FOLDER');
  });
  it('files that hold passwords, shortcuts and half downloads stay where they are', async () => {
    put('Downloads/.env'); put('Downloads/passwords.txt'); put('Downloads/film.crdownload'); put('Downloads/x.lnk'); const r = await run({ from: 'downloads', to: 'desktop' });
    expect(r.moved).toBe(3); expect(r.left).toBeGreaterThanOrEqual(3); expect(names('Desktop')).toEqual(['a.pdf', 'b.pdf', 'c.txt']);
  });
});
it('the card and the switch: like sorting, and the sentence says how many, from where and to where', () => {
  const call = { name: 'move_files', args: { from: 'D:\\Me\\Downloads', to: 'D:\\Me\\Documents\\College' } }; const facts = { root: 'D:\\Me\\Documents\\College', source: 'D:\\Me\\Downloads', plan: [{}, {}], names: ['a.pdf', 'b.pdf'] };
  expect(linesOf(call, {}, facts)).toEqual(['any']); expect(linesOf({ ...call, args: { ...call.args, try: true } }, {}, facts)).toEqual(['pc']);
  expect(askAbout('any', call, { facts })).toMatchObject({ question: 'Move 2 files from Downloads to College?', details: 'a.pdf\nb.pdf' }); expect(askAbout('any', { ...call, args: { ...call.args, copy: true } }, { facts }).question).toBe('Copy 2 files from Downloads to College?');
});
