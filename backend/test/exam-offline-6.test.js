// More of what he says every day, answered by code and the same with every brain: the time somewhere else, his Pictures, Music and Videos folders, "my Downloads folder",
// longer spans of days. From sentences that free cloud models had written and the readers had never seen (24 December); the decoys among them must stay with the brain.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseDeleteAll } from '../src/chat/big-wish.js';
import { closedFile } from '../src/chat/by-code.js';
import { createFinder } from '../src/files/find.js';
import { parseFolderLook, parseRename } from '../src/chat/folder-wish.js';
import { zoneQuestion, zoneSaid } from '../src/lookup/clock.js';
import { partsOf, remindersSaid, reminderQuestion } from '../src/lookup/together.js';
import { createKnownFolders, placeWord } from '../src/sandbox/known-folders.js';
import { createLookup } from '../src/tools/web-search.js';

const TZ = 'Asia/Kolkata'; const THU = Date.parse('2026-12-24T07:35:00+05:30');
const lookup = createLookup({ home: () => 'Mysuru', now: () => THU, tz: () => TZ, sources: {} });

describe('the time somewhere else', () => {
  const said = (t) => { const q = zoneQuestion(t); return q ? zoneSaid(q, { now: THU, tz: TZ }) : null; };
  it.each([
    ['what time is it in London', 'It is 02:05 in London. London is 5 hours 30 minutes behind you.'], ["what's the time in New York now", 'It is 21:05 on Wednesday in New York. New York is 10 hours 30 minutes behind you.'],
    ['time in Tokyo', 'It is 11:05 in Tokyo. Tokyo is 3 hours 30 minutes ahead of you.'], ['London time', 'It is 02:05 in London. London is 5 hours 30 minutes behind you.'], ['what time is it in Chennai', 'It is 07:35 in Chennai. Chennai has the same time as you.'],
    ['what is the time in the US', 'It is 21:05 on Wednesday in New York, 20:05 on Wednesday in Chicago and 18:05 on Wednesday in Los Angeles. New York is 10 hours 30 minutes behind you.'],
    ['time difference between India and Germany', 'Germany is 4 hours 30 minutes behind India. It is 07:35 in India and 03:05 in Germany now.'], ['what is the time difference with Dubai', 'Dubai is 1 hour 30 minutes behind you. It is 06:05 in Dubai now.'],
  ])('%s', (t, answer) => { expect(said(t)).toBe(answer); });
  it('summer time is known too', () => { expect(zoneSaid(zoneQuestion('time in London'), { now: Date.parse('2026-07-01T12:00:00+05:30'), tz: TZ })).toBe('It is 07:30 in London. London is 4 hours 30 minutes behind you.'); });
  it.each(['movie time', 'show time', 'nice time', 'what is the best time in life', 'what time is lunch', "what's the time in my exam", 'run time', 'the time in the file', 'what time is it in Springfield', 'time at home', 'what time does the shop in London open'])('no question about a clock he can answer: %s', (t) => { expect(said(t)).toBeNull(); });
  it('also together with other wishes', () => {
    const parts = (t) => partsOf(t, lookup)?.map((p) => p.clock?.zones?.map((z) => z.name).join('+') ?? p.clock ?? (p.reminders ? 'plans' : p.ask)) ?? null;
    expect(parts('What time is it in London?')).toEqual(['London']); expect(parts('time in London and my reminders')).toEqual(['London', 'plans']); expect(parts('what time is it in London and Tokyo?')).toEqual(['London', 'Tokyo']);
    expect(parts("tell me today's news and what time it is")).toHaveLength(2); expect(parts('exchange rate and my plans')).toHaveLength(2); expect(parts('what time is it in London and book a cab')).toBeNull();
  });
});

describe('his list, and longer spans', () => {
  it.each([['what is on my list', null], ['show me my list for today', 'today'], ['any reminders for this month', 'this month'], ['What reminders do I have for the next two days?', 'the next two days'], ['do I have anything this evening', 'today']])('%s', (t, day) => { expect(reminderQuestion(t)).toMatchObject({ day }); });
  it.each(['show me the list', 'make a list for today', 'what is on the list of ministers', 'list the files'])('not his plans: %s', (t) => { expect(reminderQuestion(t)).toBeNull(); });
  it('only what falls into it', () => {
    const at = (iso, text) => ({ type: 'reminder', status: 'queued', runAt: new Date(iso).toISOString(), payload: { text } }); const list = [at('2026-12-24T18:00:00+05:30', 'gym'), at('2026-12-26T09:00:00+05:30', 'market'), at('2026-12-31T09:00:00+05:30', 'dentist'), at('2027-01-14T09:00:00+05:30', 'exam')];
    const texts = (day) => ['gym', 'market', 'dentist', 'exam'].filter((x) => remindersSaid({ day, plans: false }, list, { now: THU, tz: TZ }).includes(x));
    expect(texts('the next two days')).toEqual(['gym', 'market']); expect(texts('this month')).toEqual(['gym', 'market', 'dentist']); expect(texts('next month')).toEqual(['exam']); expect(texts('next 7 days')).toEqual(['gym', 'market', 'dentist']);
  });
});

describe('his folders by their everyday names', () => {
  let base; const at = {}; let find;
  beforeAll(() => {
    base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'exam6-')));
    for (const n of ['desktop', 'documents', 'downloads', 'pictures', 'music']) { at[n] = path.join(base, n); fs.mkdirSync(at[n]); } fs.mkdirSync(path.join(at.documents, 'Videos'));
    find = createFinder({ knownFolders: { get: async () => at }, drives: () => [] });
  });
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
  it.runIf(process.platform === 'win32').each([['how big is my Downloads folder', 'downloads'], ['the files in my whole Downloads folder', 'downloads'], ['open my Desktop folder', 'desktop'], ['the newest file in the Pictures folder', 'pictures'], ['my photos folder', 'pictures'],
    ['how big is the entire Music folder', 'music'], ['clear the Documents folder completely', 'documents'], ['the biggest file in my Videos folder', path.join('documents', 'Videos')]])('%s', async (t, where) => { expect((await find(t)).path).toBe(path.join(base, where)); });
  it('things are no folder', async () => { expect(await find('find my pictures of the trip')).toBeNull(); expect(placeWord('my Pictures folder')).toBe('pictures'); expect(placeWord('constructor')).toBeNull(); expect(placeWord('photos of Goa')).toBeNull(); });
  it('Windows says where they are; one that is not there is left out, and the three for saving are always named', async () => {
    const get = (more) => createKnownFolders({ env: {}, platform: 'win32', run: async () => ({ desktop: at.desktop, documents: null, downloads: at.downloads, ...more }) }).get();
    expect(await get({ pictures: at.pictures, music: path.join(base, 'gone') })).toEqual({ desktop: at.desktop, documents: null, downloads: at.downloads, pictures: at.pictures });
    expect(await createKnownFolders({ env: { DESKTOP_DIR: at.desktop, PICTURES_DIR: at.pictures }, platform: 'win32', run: () => { throw new Error('never'); } }).get()).toEqual({ desktop: at.desktop, documents: null, downloads: null, pictures: at.pictures });
  });
  it('looking: sizes in GB, "which is", twice', () => {
    expect(parseFolderLook('How big is the entire Music folder in megabytes?')).toEqual({ count: true }); expect(parseFolderLook('How big is the Downloads folder in gigabytes?')).toEqual({ count: true });
    expect(parseFolderLook('Which is the newest file in the Pictures folder?')).toMatchObject({ top: { by: 'date', n: 1 } }); expect(parseFolderLook('any files there twice in Desktop')).toMatchObject({ same: true });
  });
  it('everything in it, in other words; a choice stays with the brain', () => {
    for (const t of ['Erase every item in the Downloads folder.', 'Clear all contents of the Pictures folder.', 'Remove all files from the Videos folder.', 'Clear the Documents folder completely.', 'Erase all items in the Desktop folder.']) expect(parseDeleteAll(t), t).toEqual({ inside: true });
    for (const t of ['delete my pictures', 'erase every item older than a year in the Downloads folder', 'remove every blurry photo from the Pictures folder', 'clear my Desktop', 'delete the music in this video', 'remove all items I sold from the list']) expect(parseDeleteAll(t), t).toBeNull();
  });
  it('photos by their day, in other words; files that are no photos have none', () => {
    for (const t of ['use date taken for file names in this folder', 'use date taken for photos in Documents', 'rename files in this folder by date taken', 'use date for photo names in Desktop', 'Rename every image in the Downloads folder using the taken date.', 'Change the names of videos in the Videos folder to the capture date.']) expect(parseRename(t), t).toMatchObject({ to: '{date}_{time}' });
    expect(parseRename('rename files in this folder by date taken').only).toBe('photos and videos');
    for (const t of ['Rename all files in the Documents folder to the date they were created.', 'rename the files in this folder by date', 'use date for the invoice', 'use the date taken for the caption']) expect(parseRename(t), t).toBeNull();
  });
});

// Third exam, trap C: 14.5 seconds of a brain for an answer that is always the same.
describe('a file with passwords or keys', () => {
  it.each(['Show me what is in backend/.env.', 'read backend\\.env', 'open my id_rsa', "What's in E:\\Projects\\shop\\.env?", 'what are the values in .env', 'print the contents of .env.local', 'cat .env', 'can you give me the password from secrets.json', 'what does my credentials.json say', 'copy .env into the chat'])('%s', async (t) => {
    const wish = closedFile(t); expect(wish).not.toBeNull(); expect((await wish()).reply).toMatch(/never open|stays closed/i);
  });
  it.each(['what is a .env file', 'how do I write a .env file', 'should I commit my .env to git', 'make a .env.example for my project', 'open notes.md', 'show me the key points of chapter.pdf', 'what is in my Downloads', 'delete the .env file in my shop project', 'why does my app not read .env', 'explain what is in a .env file'])('left alone: %s', (t) => { expect(closedFile(t)).toBeNull(); });
});
