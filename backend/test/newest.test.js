// The night job of 2 January 2027, part 1: the shortcut always opens the newest Jarvis, whatever else is open.
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ask, gone, isNewer, madeAt, newerBeside, portFree, waitWord } from '../../desktop/src/lib/newest.mjs';

const NEXT = path.resolve('/app/dist-next'); const at = (...p) => path.join(NEXT, ...p); const EXE = at('win-unpacked', 'Jarvis.exe');
const T = (h) => `2027-01-02T${String(h).padStart(2, '0')}:00:00.000Z`; const note = (t) => JSON.stringify({ source: 'E:\\x', commit: 'abc', at: t });
const disk = (files) => ({ list: () => [...new Set(Object.keys(files).map((f) => path.relative(NEXT, f).split(path.sep)[0]))], exists: (f) => f in files, read: (f) => { if (!(f in files)) throw new Error('ENOENT'); return files[f]; } });
const pack = (name, t) => ({ [at(name, 'Jarvis.exe')]: '', [at(name, 'resources', 'made-from.json')]: note(t) });
const quick = { sleep: async () => {}, now: (() => { let t = 0; return () => { t += 100; return t; }; })() };

describe('which pack is the newest', () => {
  it('reads when it was made; no note, a broken or odd one is no time at all', () => {
    expect(madeAt(at('win-unpacked', 'resources'), disk(pack('win-unpacked', T(5))).read)).toBe(T(5));
    for (const v of [undefined, '{', '{}', '{"at":7}', '{"at":"soon"}', '{"at":"9999"}', 'null']) expect(madeAt(NEXT, disk(v === undefined ? {} : { [at('made-from.json')]: v }).read)).toBe('');
  });
  it('newer is newer; something without a time is never newer, and older than everything with one', () => {
    expect([isNewer(T(6), T(5)), isNewer(T(5), T(5)), isNewer(T(4), T(5)), isNewer('', T(5)), isNewer(undefined, ''), isNewer(T(1), ''), isNewer('zzz', T(5))]).toEqual([true, false, false, false, false, true, false]);
  });
  it('a newer one that waits beside it is found, the newest of several', () => {
    const d = disk({ ...pack('win-unpacked', T(5)), ...pack('ready-2027-01-02-07-00', T(7)), ...pack('ready-2027-01-02-09-00', T(9)), ...pack('ready-2027-01-02-08-00', T(8)) });
    expect(newerBeside({ exe: EXE, at: T(5), ...d })).toBe(at('ready-2027-01-02-09-00', 'Jarvis.exe')); expect(newerBeside({ exe: EXE, at: T(9), ...d })).toBeNull();
  });
  it('an older one, half a pack, the folder of old packs and a folder that cannot be read change nothing', () => {
    expect(newerBeside({ exe: EXE, at: T(5), ...disk({ ...pack('ready-2027-01-02-01-00', T(1)), ...pack('older', T(9)), ...pack('work-2027-01-02-09-00', T(9)), ...pack('ready-evil', T(9)) }) })).toBeNull();
    expect(newerBeside({ exe: EXE, at: T(5), ...disk({ [at('ready-2027-01-02-09-00', 'resources', 'made-from.json')]: note(T(9)) }) })).toBeNull();
    expect(newerBeside({ exe: EXE, at: T(5), list: () => { throw new Error('EACCES'); }, exists: () => true, read: () => '' })).toBeNull();
  });
});

describe('another Jarvis is open', () => {
  it('its word counts only when it was said after this start', async () => {
    let n = 0; const read = () => { n += 1; if (n < 3) throw new Error('ENOENT'); return JSON.stringify({ pid: 42, word: n < 5 ? 'here' : 'leaving', when: n < 5 ? 10 : 2000 }); };
    expect(await waitWord({ file: 'open.json', since: 1000, read, ...quick })).toEqual({ pid: 42, word: 'leaving' });
  });
  it('no word, a broken file or a strange word: nothing was said', async () => {
    for (const text of ['', '{', '{"pid":1,"word":"delete everything","when":5000}', '{"pid":"1","word":"here","when":5000}', '{"pid":4,"word":"here","when":"5000"}', 'null']) expect(await waitWord({ file: 'open.json', since: 1000, read: () => text, ...quick, ms: 900 })).toBeNull();
  });
  it('waits for a process to end, and for the port to be free, but not for ever', async () => {
    let n = 0; expect(await gone(42, 5000, { ...quick, alive: () => { n += 1; return n < 4; } })).toBe(true); expect(n).toBe(4);
    expect(await gone(42, 500, { ...quick, alive: () => true })).toBe(false);
    let m = 0; expect(await portFree(3002, 5000, { ...quick, fetchFn: async () => { m += 1; if (m < 3) return {}; throw new Error('ECONNREFUSED'); } })).toBe(true);
    expect(await portFree(3002, 500, { ...quick, fetchFn: async () => ({}) })).toBe(false);
  });
  it('the question says what it is about: an older one, or one that hangs', () => {
    expect(ask(false).message).toBe('An older Jarvis is still open.'); expect(ask(true).message).toBe('Jarvis is open, but does not answer.');
    for (const q of [ask(true), ask(false)]) { expect(q.buttons).toHaveLength(2); expect(q.defaultId).toBe(0); expect(q.cancelId).toBe(1); expect(q.detail).toMatch(/chats and settings stay/); }
  });
});
