// How a place of his is found in the words of a person or of a small brain: blanks in the name of his Windows folder, the Desktop that lives in OneDrive, "downloads/x",
// only a name. And the fence: a test never reaches his real folders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createWatch } from '../src/agent/stuck.js';
import { hisPlace, namedHere } from '../src/files/his-place.js';
import { realPlace } from '../src/files/place.js';
import { createLocks } from '../src/permissions/locks.js';
import { inKnown, shutInTests } from '../src/sandbox/known-folders.js';

const win = process.platform === 'win32';
const base = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'jarvis-hisplace-'));
afterAll(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));
const put = (rel, text = 'x') => { const p = path.join(base, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
// his user folder "Ann  B" with two blanks; the Desktop is in OneDrive, an old Documents lies beside the real one
put('Ann  B/OneDrive/Desktop/list.txt'); put('Ann  B/OneDrive/Documents/College/timetable.csv'); put('Ann  B/Documents/old game.sav');
put('Ann  B/Downloads/hall ticket.pdf'); put('Ann  B/Downloads/marks sem3.csv'); put('Ann  B/Downloads/two  blanks.txt'); put('Ann  B/Downloads/two blanks.md'); put('Ann  B/OneDrive/Documents/notes.txt'); put('Ann  B/Downloads/notes.md');
const home = path.join(base, 'Ann  B'); const one = (p) => p.replace('Ann  B', 'Ann B');
const known = { desktop: path.join(home, 'OneDrive', 'Desktop'), documents: path.join(home, 'OneDrive', 'Documents'), downloads: path.join(home, 'Downloads') };
const find = (raw, more = {}) => hisPlace(raw, { knownFolders: { get: async () => known }, home, ...more }).then((r) => r.path, (err) => `${err.code}: ${err.message}`);

describe.runIf(win)('a place in his words', () => {
  it('one blank instead of two in the path: the one thing that is meant', () => {
    expect(realPlace(one(path.join(known.downloads, 'hall ticket.pdf'))).path).toBe(path.join(known.downloads, 'hall ticket.pdf'));
    expect(() => realPlace(one(path.join(known.downloads, 'nothing.pdf')))).toThrow('is not there');
    put('Ann   C/x.txt'); put('Ann  C/x.txt'); expect(() => realPlace(path.join(base, 'Ann C', 'x.txt'))).toThrow('is not there'); // (two could be meant)
    expect(() => realPlace(one(path.join(known.downloads, 'hall ticket.pdf')), { lock: (p) => (/hall/.test(p) ? { reason: 'shut' } : null) })).toThrow('shut'); // the rules look at the real place
  });
  it('the words of Windows, with something behind them, and the path a brain guesses', async () => {
    expect(await find('downloads')).toBe(known.downloads); expect(await find('my Desktop')).toBe(known.desktop);
    expect(await find('downloads/marks sem3.csv')).toBe(path.join(known.downloads, 'marks sem3.csv'));
    expect(await find(path.join(home, 'Desktop', 'list.txt'))).toBe(path.join(known.desktop, 'list.txt'));
    expect(await find(one(path.join(home, 'Desktop')))).toBe(known.desktop);
    expect(await find(path.join(home, 'Documents'))).toBe(known.documents); // the real one, not the old one beside it
    expect(await find(path.join(home, 'Documents', 'old game.sav'))).toBe(path.join(home, 'Documents', 'old game.sav')); // (a full path that is there is taken as it stands)
    expect(await find(path.join(home, 'Documents', 'College', 'timetable.csv'))).toBe(path.join(known.documents, 'College', 'timetable.csv'));
    expect(inKnown('downloads/../x', known)).not.toBeNull(); expect(await find('downloads/../x')).toMatch(/^BAD_PATH/); // “..” is never followed
    expect(inKnown('E:\\Desktop', known)).toBeNull(); expect(inKnown('C:\\Users\\Somebody\\Desktop', known, { home: 'C:\\Users\\Ann' })).toBeNull();
  });
  it('only a name: the one file that is called so, also without its ending', async () => {
    expect(await find('hall ticket')).toBe(path.join(known.downloads, 'hall ticket.pdf')); expect(await find('timetable.csv')).toBe(path.join(known.documents, 'College', 'timetable.csv'));
    expect(await find('College')).toBe(path.join(known.documents, 'College')); expect(await find('marks_sem3.csv')).toBe(path.join(known.downloads, 'marks sem3.csv'));
    expect(await find('notes')).toMatch(/^SEVERAL: .*notes\.txt or .*notes\.md|^SEVERAL: .*notes\.md or .*notes\.txt/);
    expect(await find('something else')).toMatch(/^NOT_FOUND: .*desktop, documents and downloads/); expect(namedHere('a/b', known)).toEqual([]); expect(namedHere('..', known)).toEqual([]);
  });
  it('the locks stay: what is shut is not opened by another spelling', async () => {
    const lock = (p) => (p.toLowerCase().includes('marks') ? { reason: 'shut' } : null);
    expect(await find('marks sem3', { lock })).toBe('LOCKED: shut'); expect(await find('downloads/marks sem3.csv', { lock })).toBe('LOCKED: shut');
  });
});

describe('the fence of a test', () => {
  it('made-up folders: his real ones are shut, the made-up ones are not', () => {
    const env = { USERPROFILE: home, DESKTOP_DIR: path.join(home, 'AppData', 'Local', 'Temp', 'try', 'Desktop') };
    const shut = shutInTests(env); expect(shut).toContain(path.join(home, 'Downloads')); expect(shut).toContain(path.join(home, 'OneDrive'));
    expect(shutInTests({ USERPROFILE: home })).toEqual([]); // at his PC nothing is shut
    expect(shutInTests({ USERPROFILE: home }, { test: true }).length).toBeGreaterThan(5);
    expect(shutInTests({ USERPROFILE: home, DOWNLOADS_DIR: path.join(home, 'Downloads', 'try') })).not.toContain(path.join(home, 'Downloads'));
  });
  it.runIf(win)('the lock says it in plain words', () => {
    const locks = createLocks({ shut: [path.join(home, 'Downloads')] }); expect(locks.path(path.join(home, 'Downloads', 'x.pdf'))?.reason).toMatch(/This is a test/); expect(locks.path(path.join(home, 'Else', 'x.pdf'))).toBeNull();
  });
});

describe('the same call again', () => {
  it('a path with the right number of blanks is another call; a command is not', () => {
    const watch = createWatch(); const no = { ok: false, result: { error: { code: 'NOT_FOUND', message: 'is not there' } } };
    const look = (p) => ({ name: 'look_in_folder', args: { path: p } }); const run = (command) => ({ name: 'run_shell', args: { command } });
    watch.note(look('C:\\Users\\Ann B\\Downloads'), no); expect(watch.again(look('C:\\Users\\Ann B\\Downloads'))).not.toBeNull(); expect(watch.again(look('C:\\Users\\Ann  B\\Downloads'))).toBeNull();
    watch.note(run('python  a.py'), { ok: true, result: { exitCode: 1, stderr: 'ValueError: no' } }); expect(watch.again(run('python a.py'))).not.toBeNull();
  });
});
