// "Rename these photos by the date they were taken", "find the 10 biggest files in this folder and any duplicates": files of his that are looked through or
// renamed where they are, by code. The photos are made here (a JPEG with only the date in it), the folders are made up.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseFolderLook, parseRename } from '../src/chat/folder-wish.js';
import { onlyOnline, sameFiles } from '../src/files/same.js';
import { dateInName, takenIn } from '../src/files/taken.js';
import { createUndo } from '../src/files/undo.js';
import { checkReply } from '../src/honesty/check.js';
import { askAbout } from '../src/permissions/question.js';
import { linesOf } from '../src/permissions/switches.js';
import { createRename } from '../src/tools/rename.js';
import { FINISH, toolCall, world } from './control/world.js';

let tmp; let n = 0;
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-folder-'))); });
afterAll(() => { vi.restoreAllMocks(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
beforeEach(() => { n += 1; });

// A JPEG that holds nothing but its dates. big: the other order of bytes; first: the date of the last change (DateTime), taken: DateTimeOriginal
function jpeg({ taken = null, first = null, big = false, broken = false } = {}) {
  const u16 = (v) => { const b = Buffer.alloc(2); if (big) b.writeUInt16BE(v); else b.writeUInt16LE(v); return b; }; const u32 = (v) => { const b = Buffer.alloc(4); if (big) b.writeUInt32BE(v); else b.writeUInt32LE(v); return b; };
  const entry = (tag, type, count, value) => Buffer.concat([u16(tag), u16(type), u32(count), u32(value)]); const text = (t) => Buffer.from(`${t}\0`, 'latin1');
  const zero = [first ? 1 : 0, taken ? 1 : 0].reduce((a, b) => a + b); const ifd0 = 8; const after0 = ifd0 + 2 + zero * 12 + 4; const sub = after0 + (first ? 20 : 0); const afterSub = sub + 2 + 12 + 4;
  const tiff = Buffer.concat([Buffer.from(big ? 'MM\0*' : 'II*\0', 'latin1'), u32(ifd0), u16(zero), ...(first ? [entry(0x0132, 2, 20, after0)] : []), ...(taken ? [entry(0x8769, 4, 1, broken ? 0x7fffffff : sub)] : []), u32(0), ...(first ? [text(first)] : []), ...(taken ? [u16(1), entry(0x9003, 2, 20, afterSub), u32(0), text(taken)] : [])]);
  const app = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]); const len = Buffer.alloc(2); len.writeUInt16BE(app.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, app, Buffer.from([0xff, 0xd9])]);
}

describe('when a photo was taken', () => {
  const at = (buf, name = 'IMG_1.jpg') => { const p = path.join(tmp, `t${n}-${name}`); fs.writeFileSync(p, buf); return takenIn(p); };
  it('from inside the photo, in both orders of bytes, and the day it was taken before the day it was changed', async () => {
    expect(await at(jpeg({ taken: '2024:08:15 09:12:30' }))).toEqual({ date: '2024-08-15', time: '09-12-30' }); expect(await at(jpeg({ taken: '2023:03:19 17:45:10', big: true }))).toEqual({ date: '2023-03-19', time: '17-45-10' });
    expect(await at(jpeg({ taken: '2024:08:15 09:12:30', first: '2026:01:02 03:04:05' }))).toEqual({ date: '2024-08-15', time: '09-12-30' }); expect(await at(jpeg({ first: '2022:05:06 07:08:09' }))).toEqual({ date: '2022-05-06', time: '07-08-09' });
  });
  it('nothing is made up: no date, an impossible one, a broken file', async () => {
    expect(await at(jpeg())).toBeNull(); expect(await at(jpeg({ taken: '0000:00:00 00:00:00' }))).toBeNull(); expect(await at(jpeg({ taken: '2024:13:45 09:12:30' }))).toBeNull(); expect(await at(jpeg({ taken: '2024:08:15 09:12:30', broken: true }))).toBeNull();
    expect(await at(Buffer.from('no photo at all'))).toBeNull(); expect(await at(Buffer.alloc(0))).toBeNull(); expect(await takenIn(path.join(tmp, 'nowhere.jpg'))).toBeNull();
  });
  it('from its name, as phones and WhatsApp write it', () => {
    for (const [name, date, time] of [['IMG_20240815_091230.jpg', '2024-08-15', '09-12-30'], ['IMG-20240815-WA0001.jpg', '2024-08-15', null], ['Screenshot_2024-08-15-09-12-30-123_com.app.png', '2024-08-15', '09-12-30'], ['PXL_20240815_091230123.jpg', '2024-08-15', '09-12-30'], ['WhatsApp Image 2024-08-15 at 9.12.30 PM.jpeg', '2024-08-15', '21-12-30'], ['2024-08-15 trip.jpg', '2024-08-15', null]]) expect(dateInName(name), name).toEqual({ date, time });
    for (const name of ['IMG_4821.jpg', 'scan-19991399.jpg', 'a 12345678901234.jpg', '1234-56-78.png', '20241532.jpg']) expect(dateInName(name), name).toBeNull();
  });
});

describe('files with the same content', () => {
  const folder = (files) => { const root = path.join(tmp, `s${n}`); for (const [rel, data] of Object.entries(files)) { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); } return { root, list: Object.entries(files).map(([rel, data]) => ({ rel, size: data.length })) }; };
  const big = (last) => Buffer.concat([Buffer.alloc(200_000, 7), Buffer.from(last)]);
  it('whatever they are called; the same size alone is not the same', async () => {
    const { root, list } = folder({ 'a.jpg': 'one', 'sub/b.jpg': 'one', 'c.txt': 'two', 'big1.bin': big('x'), 'sub/big2.bin': big('x'), 'big3.bin': big('y'), 'empty1': '', 'empty2': '', 'copy of a.jpg': 'one' });
    const r = await sameFiles(root, list); expect(r.groups.map((g) => g.map((f) => f.rel).sort())).toEqual([['big1.bin', 'sub/big2.bin'], ['a.jpg', 'copy of a.jpg', 'sub/b.jpg']]); expect(r).toMatchObject({ left: 0, more: false });
  });
  it('what is only online is never fetched for it, and what cannot be read is counted', async () => {
    expect([onlyOnline({ size: 900_000, blocks: 0 }), onlyOnline({ size: 300, blocks: 0 }), onlyOnline({ size: 900_000, blocks: 1760 })]).toEqual([true, false, false]);
    const { root, list } = folder({ 'a.jpg': 'one', 'b.jpg': 'one' }); const r = await sameFiles(root, [...list, { rel: 'gone.jpg', size: 3 }]); expect(r.groups).toHaveLength(1); expect(r.left).toBe(1);
  });
  it('it ends in time, and on Stop', async () => { const { root, list } = folder({ 'a.bin': big('x'), 'b.bin': big('x') }); expect(await sameFiles(root, list, { untilMs: -1 })).toMatchObject({ groups: [], more: true }); await expect(sameFiles(root, list, { signal: AbortSignal.abort(new Error('stop')) })).rejects.toThrow('stop'); });
});

describe.runIf(process.platform === 'win32')('rename_files', () => {
  let root; let undo; let tool; let locked;
  const file = (name, data = name) => { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); return p; }; const tree = () => fs.readdirSync(root).sort();
  beforeEach(() => { root = path.join(tmp, `r${n}`, 'Trip'); fs.mkdirSync(root, { recursive: true }); locked = () => null; undo = createUndo({ dir: path.join(tmp, `undo${n}`) }); tool = createRename({ lock: (p, o) => locked(p, o), knownFolders: { get: async () => ({ downloads: root }) }, undo }); });
  const go = async (args) => { const a = { path: 'downloads', try: false, ...args }; const facts = await tool.facts(a, {}); return { facts, r: facts.problem ? { error: facts.problem } : await tool.execute(a, { facts, runId: 'run-1', wish: 'rename' }) }; };
  it('photos by the day they were taken: never two with one name, what has no date keeps its name, and Undo', async () => {
    file('IMG_1.jpg', jpeg({ taken: '2024:08:15 09:12:30' })); file('IMG_2.JPG', jpeg({ taken: '2024:08:15 09:12:30', big: true })); file('IMG_3.jpg', jpeg({ taken: '2025:01:26 08:05:00' })); file('IMG-20231128-WA0007.jpg', jpeg()); file('sunset.jpg', jpeg()); file('notes.txt'); const before = tree();
    const look = await go({ to: '{date}_{time}', try: true }); expect(look.r).toMatchObject({ wouldRename: 4, noDate: ['sunset.jpg'] }); expect(tree()).toEqual(before);
    const { r } = await go({ to: '{date}_{time}' }); expect(r).toMatchObject({ renamed: 4, dateFromName: 1, noDate: ['sunset.jpg'] });
    expect(tree()).toEqual(['2023-11-28.jpg', '2024-08-15_09-12-30 (2).JPG', '2024-08-15_09-12-30.jpg', '2025-01-26_08-05-00.jpg', 'notes.txt', 'sunset.jpg']);
    const u = await undo.undo('run-1'); expect(u.failed).toEqual([]); expect(tree()).toEqual(before); expect(fs.readFileSync(path.join(root, 'IMG_2.JPG')).equals(jpeg({ taken: '2024:08:15 09:12:30', big: true }))).toBe(true);
  });
  it('numbers, his own words, a part taken out, and names one by one', async () => {
    for (let i = 1; i <= 11; i += 1) file(`x${i}.png`); await go({ only: '*.png', to: 'Goa trip {n}' }); expect(tree()).toEqual(Array.from({ length: 11 }, (_, i) => `Goa trip ${String(i + 1).padStart(2, '0')}.png`)); expect(fs.readFileSync(path.join(root, 'Goa trip 02.png'), 'utf8')).toBe('x2.png'); expect(fs.readFileSync(path.join(root, 'Goa trip 10.png'), 'utf8')).toBe('x10.png');
    expect((await go({ replace: 'Goa trip ', with: '' })).r.renamed).toBe(11); expect(tree()).toContain('07.png'); expect((await go({ names: { '07.png': 'Beach', '08.png': 'Fort.png', 'nope.png': 'X' } })).r).toMatchObject({ renamed: 2, notThere: ['nope.png'] }); expect(tree()).toEqual(expect.arrayContaining(['Beach.png', 'Fort.png']));
    expect((await go({ only: 'photos', to: '{name}_old' })).r.renamed).toBe(11); expect(tree()).toContain('Beach_old.png');
  });
  it('numbers again after a new photo came or one is gone, two that swap their names, and Undo of all of it', async () => {
    for (const f of ['Goa 1.jpg', 'Goa 2.jpg', 'Goa 4.jpg', 'Goa 5.jpg', 'A new one.jpg']) file(f); const before = tree(); const now = () => tree().map((f) => `${f}=${fs.readFileSync(path.join(root, f), 'utf8')}`);
    expect((await go({ to: 'Goa {n}' })).r).toMatchObject({ renamed: 3, already: 2 });
    expect(now()).toEqual(['Goa 1.jpg=A new one.jpg', 'Goa 2.jpg=Goa 1.jpg', 'Goa 3.jpg=Goa 2.jpg', 'Goa 4.jpg=Goa 4.jpg', 'Goa 5.jpg=Goa 5.jpg']);
    const u = await undo.undo('run-1'); expect(u.failed).toEqual([]); expect(now()).toEqual(before.map((f) => `${f}=${f}`));
  });
  it('one after the other moves up; a circle goes through a name in between', async () => {
    for (const f of ['Goa 2.jpg', 'Goa 3.jpg', 'Goa 4.jpg']) file(f); const now = () => tree().map((f) => `${f}=${fs.readFileSync(path.join(root, f), 'utf8')}`);
    expect((await go({ to: 'Goa {n}' })).r).toMatchObject({ renamed: 3 }); expect(now()).toEqual(['Goa 1.jpg=Goa 2.jpg', 'Goa 2.jpg=Goa 3.jpg', 'Goa 3.jpg=Goa 4.jpg']); await undo.undo('run-1'); expect(now()).toEqual(['Goa 2.jpg=Goa 2.jpg', 'Goa 3.jpg=Goa 3.jpg', 'Goa 4.jpg=Goa 4.jpg']);
    const a = { path: 'downloads', try: false, names: { 'Goa 2.jpg': 'Goa 3', 'Goa 3.jpg': 'Goa 2' } }; const facts = await tool.facts(a, {}); expect(facts.names).toEqual(['Goa 2.jpg -> Goa 3.jpg', 'Goa 3.jpg -> Goa 2.jpg']);
    expect(await tool.execute(a, { facts, runId: 'run-2', wish: 'swap' })).toMatchObject({ renamed: 2 }); expect(now()).toEqual(['Goa 2.jpg=Goa 3.jpg', 'Goa 3.jpg=Goa 2.jpg', 'Goa 4.jpg=Goa 4.jpg']); { const u = await undo.undo('run-2'); expect(u.failed).toEqual([]); expect(u.undone.sort()).toEqual(['Goa 2.jpg', 'Goa 3.jpg']); } expect(now()).toEqual(['Goa 2.jpg=Goa 2.jpg', 'Goa 3.jpg=Goa 3.jpg', 'Goa 4.jpg=Goa 4.jpg']);
    const half = await tool.facts(a, {}); fs.appendFileSync(path.join(root, 'Goa 3.jpg'), '!'); expect(await tool.execute(a, { facts: half, runId: 'run-3', wish: 'swap' })).toMatchObject({ renamed: 0, notRenamedCount: 2 }); expect(tree()).toEqual(['Goa 2.jpg', 'Goa 3.jpg', 'Goa 4.jpg']); // one of them changed just now: both keep their names
  });
  it('nothing to rename is no question for him', async () => {
    file('sunset.jpg', jpeg()); const { facts, r } = await go({ to: '{date}' }); expect(facts.plan).toEqual([]); expect(r).toMatchObject({ renamed: 0, noDate: ['sunset.jpg'] }); expect(linesOf({ name: 'rename_files', args: { path: root, to: '{date}' } }, {}, facts)).toEqual(['pc']);
  });
  it('a file that is there is never replaced; one that has the name already is left alone', async () => {
    file('a.txt'); file('b.txt'); file('Report 1.txt', 'his'); const { r } = await go({ names: { 'a.txt': 'Report 1', 'b.txt': 'b' } }); expect(r).toMatchObject({ renamed: 1, already: 1 }); expect(fs.readFileSync(path.join(root, 'Report 1.txt'), 'utf8')).toBe('his'); expect(fs.readFileSync(path.join(root, 'Report 1 (2).txt'), 'utf8')).toBe('a.txt');
  });
  it('what cannot work is said before he is asked', async () => {
    for (const f of ['a.png', 'b.png']) file(f); const code = async (args) => (await go(args)).r.error?.code;
    expect(await code({ to: 'Goa' })).toBe('SAME_NAME'); expect(await code({ to: '{day-of-week} {n}' })).toBe('BAD_PATTERN'); expect(await code({ to: 'a/b {n}' })).toBe('BAD_NAME'); expect(await code({ to: '..\\{n}' })).toBe('BAD_NAME'); expect(await code({ to: 'what? {n}' })).toBe('BAD_NAME'); expect(await code({})).toBe('BAD_PATTERN'); expect(await code({ to: 'x {n}', replace: 'a' })).toBe('BAD_PATTERN');
    expect(await code({ names: { 'a.png': '..\\..\\evil' } })).toBe('BAD_NAME'); expect(await code({ names: { '..\\x.png': 'b' } })).toBe('BAD_NAME'); expect(await code({ to: 'x {n}', path: root.slice(0, 3) })).toBeTruthy(); file('package.json', '{}'); expect(await code({ to: 'x {n}' })).toBe('A_PROJECT');
  });
  it('secrets, locked ones, half downloads and shortcuts keep their names', async () => { for (const f of ['.env', 'id_rsa', 'k.png', 'half.crdownload', 'app.lnk', 'desktop.ini', 'fine.png']) file(f); locked = (p) => (/k\.png$/.test(p) ? { reason: 'closed' } : null); expect((await go({ to: 'x {n}' })).r).toMatchObject({ renamed: 1, left: 6 }); expect(tree()).toContain('x 1.png'); });
  it('its line of Control, its question, and what may be said afterwards', async () => {
    file('a.png'); file('b.png'); const { facts, r } = await go({ to: 'Goa {n}' }); const call = (t) => ({ name: 'rename_files', args: { path: root, to: 'Goa {n}', try: t } });
    expect([linesOf(call(true), {}, facts), linesOf(call(false), {}, facts), linesOf(call(true), {}, { ...facts, chosen: true }), linesOf(call(false), {}, { ...facts, chosen: true })]).toEqual([['pc'], ['any'], [], ['edit']]);
    expect(askAbout('any', call(false), { facts })).toMatchObject({ question: 'Rename 2 files in Trip?', details: 'a.png -> Goa 1.png\nb.png -> Goa 2.png' }); expect(r.renamed).toBe(2);
    expect([checkReply('I renamed 2 photos.', { renamed: 2 }).ok, checkReply('I renamed 2 photos.', { renamed: 0 }).ok]).toEqual([true, false]);
  });
});

describe('wishes about a folder that code understands completely', () => {
  it('looking: the biggest, the newest, the same ones, how many', () => {
    expect(parseFolderLook('Find the 10 biggest files in this folder and any duplicate files.')).toEqual({ top: { by: 'size', n: 10 }, same: true }); expect(parseFolderLook('What are the biggest files in my Downloads?')).toEqual({ top: { by: 'size', n: 10 } });
    expect(parseFolderLook('show me the 5 newest files in E:\\My stuff')).toEqual({ top: { by: 'date', n: 5 } }); expect(parseFolderLook('Find duplicate photos in my Downloads')).toEqual({ same: true, only: 'photos' }); expect(parseFolderLook('Are there any duplicates in this folder?')).toEqual({ same: true });
    expect(parseFolderLook('Find the 10 biggest files in this folder and any duplicate files. (The files are in E:\\Old stuff\\x.)')).toEqual({ top: { by: 'size', n: 10 }, same: true }); expect(parseFolderLook('How many files are in my Downloads?')).toEqual({ count: true }); expect(parseFolderLook('how big is my Downloads folder')).toEqual({ count: true });
    expect(parseFolderLook('list the three largest pdfs in my documents folder')).toEqual({ top: { by: 'size', n: 3 }, only: '*.pdf' });
  });
  it('one is one, and other words for the same', () => {
    expect(parseFolderLook('Show the newest PDF in my Downloads')).toEqual({ top: { by: 'date', n: 1 }, only: '*.pdf' }); expect(parseFolderLook('Find the biggest file in E:\\Old')).toEqual({ top: { by: 'size', n: 1 } });
    for (const w of ['Which files in my Downloads are the biggest?', "What's taking up the most space in my Downloads?", 'what takes the most space in this folder']) expect(parseFolderLook(w), w).toEqual({ top: { by: 'size', n: 10 } });
  });
  it('anything more is for the brain', () => {
    for (const w of ['Find the 10 biggest files in this folder and delete them', 'Find duplicate files in this folder and remove the older ones', 'Find the biggest number in this folder', 'Find the biggest files', 'What are the biggest cities in India?', 'How many pages are in my report', 'Which file in my Downloads is about solar energy?', 'Find the newest version of Node', 'Make a list of the 10 biggest files in my Downloads in Excel', 'how big is the moon', 'Find the 3 biggest files in my Downloads that I have not used this year']) expect(parseFolderLook(w), w).toBeNull();
  });
  it('renaming by the date', () => {
    for (const w of ['Rename these photos by the date they were taken.', 'rename the pictures in my Downloads by date', 'Rename all photos in E:\\Trip by the date and time they were taken', 'Please rename my photos to the date taken (they are in E:\\Trip)', 'name these images after the day they were shot. The files are in E:\\Trip']) expect(parseRename(w), w).toEqual({ only: 'photos', to: '{date}_{time}' });
    expect(parseRename('Rename the videos in this folder by date')).toEqual({ only: 'videos', to: '{date}_{time}' });
    for (const w of ['Rename these photos to Goa trip 1, 2, 3', 'Rename the function in my project', 'Rename these photos by the place they were taken', 'Sort these photos by the date they were taken', 'Rename these photos by date and put them on my Desktop', 'How do I rename photos by date?', 'Write a script that renames photos by date', 'Rename the blurry photos by date']) expect(parseRename(w), w).toBeNull();
  });
});

describe.runIf(process.platform === 'win32')('in the chat', () => {
  let w; let app; let dir;
  beforeAll(async () => { w = await world('folder-wishes'); });
  afterAll(() => w.close());
  beforeEach(async () => {
    const at = path.join(fs.realpathSync.native(w.base), `pc${n}`); dir = path.join(at, 'E', 'Trip'); fs.mkdirSync(dir, { recursive: true });
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: path.join(at, 'Desktop') }) }, drives: () => [path.join(at, 'E')] }, { AGENT_MODEL: 'test-model' }); await w.serious(); w.stub.requests.length = 0; w.stub.state.agentScript.length = 0;
  });
  const brains = () => w.stub.requests.filter((r) => r.path === '/api/chat'); const cards = [];
  const ask = async (text, decision = 'allow', chat = null) => {
    cards.length = 0; let over = false; const id = chat ?? await w.newChat();
    const watching = (async () => { while (!over) { for (const a of (await w.get('/api/approvals/pending')).body.approvals) if (!cards.some((c) => c.approvalId === a.approvalId)) { cards.push(a); await w.post(`/api/runs/${a.runId}/approve`, { approvalId: a.approvalId, decision }); } await new Promise((r) => { setTimeout(r, 25); }); } })();
    const out = await w.chat(id, text).finally(() => { over = true; }); await watching; let reply = ''; for (const e of out.events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.t ?? e.data.text ?? reply; } return { id, reply };
  };
  const photos = () => { fs.writeFileSync(path.join(dir, 'IMG_1.jpg'), jpeg({ taken: '2024:08:15 09:12:30' })); fs.writeFileSync(path.join(dir, 'IMG_2.jpg'), jpeg({ taken: '2023:03:19 17:45:10' })); fs.writeFileSync(path.join(dir, 'sunset.jpg'), jpeg()); };
  it('photos by the date they were taken, and "Undo that."', async () => {
    photos(); const r = await ask(`Rename these photos by the date they were taken. (The files are in ${dir}.)`); expect(brains()).toEqual([]); expect(fs.readdirSync(dir).sort()).toEqual(['2023-03-19_17-45-10.jpg', '2024-08-15_09-12-30.jpg', 'sunset.jpg']);
    expect(r.reply).toMatch(/^Renamed 2 photos in Trip by the date they were taken, for example IMG_1\.jpg is now 2024-08-15_09-12-30\.jpg\./); expect(r.reply).toMatch(/sunset\.jpg/); expect(r.reply).toMatch(/undo that/);
    expect((await ask('Undo that.', 'allow', r.id)).reply).toMatch(/^Undone/); expect(fs.readdirSync(dir).sort()).toEqual(['IMG_1.jpg', 'IMG_2.jpg', 'sunset.jpg']);
  });
  it('the biggest and the same ones, with every name', async () => {
    fs.mkdirSync(path.join(dir, 'sub')); for (let i = 1; i <= 12; i += 1) fs.writeFileSync(path.join(dir, `f${i}.bin`), Buffer.alloc(i * 3000, i)); for (const f of ['x.pdf', 'sub/y.pdf']) fs.writeFileSync(path.join(dir, f), 'the same');
    const { reply } = await ask(`Find the 10 biggest files in this folder and any duplicate files. (The files are in ${dir}.)`); expect(brains()).toEqual([]); expect(cards).toEqual([]);
    expect(reply.split('\n').filter((l) => /^\d+\. /.test(l)).map((l) => l.replace(/^\d+\. (\S+).*/, '$1'))).toEqual(['f12.bin', 'f11.bin', 'f10.bin', 'f9.bin', 'f8.bin', 'f7.bin', 'f6.bin', 'f5.bin', 'f4.bin', 'f3.bin']); expect(reply).toMatch(/duplicate/i); expect(reply).toMatch(/sub\/y\.pdf.*x\.pdf|x\.pdf.*sub\/y\.pdf/);
    expect((await ask(`How many files are in ${dir}?`)).reply).toMatch(/14 files.*13 of them directly/); expect((await ask(`Find duplicate photos in ${dir}`)).reply).toBe('There are no photos in Trip.'); fs.rmSync(path.join(dir, 'x.pdf')); expect((await ask(`Are there any duplicates in ${dir}`)).reply).toBe('There are no duplicate files in Trip.'); expect((await ask('Find duplicate files in this folder')).reply).toMatch(/^Which folder/);
  });
  it('other names are a job for the brain: with one tool, and the folder is not copied', async () => {
    photos(); w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, summary: 'I renamed 3 photos.' })] }, { tool_calls: [toolCall('rename_files', { path: dir, to: 'Goa {n}', try: false })] }, { tool_calls: [toolCall('finish', { ...FINISH, summary: 'I renamed the 3 photos to Goa 1, Goa 2 and Goa 3.' })] });
    const r = await ask(`Rename these photos to Goa 1, Goa 2, Goa 3. (The files are in ${dir}.)`); expect(fs.readdirSync(dir).sort()).toEqual(['Goa 1.jpg', 'Goa 2.jpg', 'Goa 3.jpg']); expect(r.reply).toMatch(/renamed the 3 photos/);
    const first = brains()[0].body; expect(first.tools.map((t) => t.function.name)).toContain('rename_files'); expect(JSON.stringify(first.messages)).toMatch(/not copied/); expect(JSON.stringify(brains()[1].body.messages)).toMatch(/not done yet/);
    expect((await ask('undo that', 'allow', r.id)).reply).toMatch(/^Undone/); expect(app.locals.registry.has?.('rename_files') ?? true).toBe(true);
  });
  it('look_in_folder with same: the brain gets the groups', async () => {
    for (const f of ['a.txt', 'b.txt']) fs.writeFileSync(path.join(dir, f), 'the same'); const r = await app.locals.runs.runTool({ goal: 'x', name: 'look_in_folder', args: { path: dir, same: true, find: 'documents' }, asked: true }); expect(r.result).toMatchObject({ fileCount: 2, same: [{ size: '8 B', files: ['a.txt', 'b.txt'] }] });
  });
});
