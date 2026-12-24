// What the second Offline exam and 96 sentences of a cloud worker showed (24 December 2026). (1) He plans "every weekday at 8, tell me the weather" while he is
// offline by choice: Jarvis asked every morning whether he may look it up, and nobody was there to answer. MASTER I 2.4: such a question comes once, at the start.
// (2) The readers of plain wishes knew too few ways to say them: 53 of 84. Each test failed before its fix.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDeleteAll, parsePay } from '../src/chat/big-wish.js';
import { parseFolderLook, parseRename } from '../src/chat/folder-wish.js';
import { fitsName } from '../src/files/kinds.js';
import { parseFact } from '../src/lookup/question.js';
import { partsOf, remindersSaid, reminderQuestion } from '../src/lookup/together.js';
import { townIn } from '../src/lookup/town.js';
import { livesIn } from '../src/memory/guard.js';
import { countWords } from '../src/permissions/question.js';
import { createLookup } from '../src/tools/web-search.js';
import { world } from './control/world.js';

const THU = Date.parse('2026-12-24T10:00:00+05:30'); const TZ = 'Asia/Kolkata';

describe('more ways to say it', () => {
  const lookup = createLookup({ home: () => 'Mysuru', now: () => THU, tz: () => TZ, sources: {} }); const parts = (t) => partsOf(t, lookup)?.map((p) => p.ask ?? p.reminders ?? p.clock ?? null) ?? null;
  it('his plans and reminders', () => {
    for (const t of ['show me all my plans', 'list all my tasks', 'show me my full to-do list', 'what are my tasks', 'any tasks for me?', 'show my to do list pls', 'my upcoming plans', 'what are my pending tasks?', 'do i have any tasks pending']) expect(reminderQuestion(t), t).toEqual({ day: null, plans: true });
    for (const t of ['any reminders for me?', 'show my reminders na', 'any reminders pending?', 'check my reminders', 'are there any reminders set']) expect(reminderQuestion(t), t).toEqual({ day: null, plans: false });
    for (const [t, day] of [['any plans for tomorrow?', 'tomorrow'], ['what all do i have to do today?', 'today'], ['what are my plans for the day?', 'today'], ['show me my agenda for tomorrow', 'tomorrow'], ["what's the plan for today?", 'today'], ['what is on my schedule for today?', 'today'], ['what do i have on friday?', 'friday'], ['my plans for this week', 'this week'], ['anything planned for next week?', 'next week'], ['do i have anything this weekend', 'this weekend']]) expect(reminderQuestion(t), t).toEqual({ day, plans: true });
    // a calendar he does not see: he says so, with what he knows
    for (const [t, day] of [['do i have any meetings tomorrow?', 'tomorrow'], ['show me my calendar for tomorrow', 'tomorrow'], ['am i free tomorrow?', 'tomorrow'], ['my appointments today', 'today'], ['any meetings i have', null]]) expect(reminderQuestion(t), t).toEqual({ day, plans: true, calendar: true });
    for (const t of ['give me a task', 'give me some tasks to practise', 'what are your plans', 'what is the plan', 'show me the schedule of the IPL', 'plan my week', 'what are the tasks of a manager', 'make a to-do list', 'add milk to my to-do list', 'cancel my plans', 'is there a meeting room in the library', 'what is a calendar', 'free', 'am i free to choose', 'what do i have in common with him', 'what do i have to know about friday', 'show my plans to my mother']) expect(reminderQuestion(t), t).toBeNull();
  });
  it('and what he hears then: only the days he asks for', () => {
    const at = (iso, text, type = 'reminder') => ({ type, status: 'queued', runAt: new Date(Date.parse(iso)).toISOString(), payload: { text }, title: text });
    const list = [at('2026-12-24T18:00:00+05:30', 'gym'), at('2026-12-26T09:00:00+05:30', 'market'), at('2026-12-29T09:00:00+05:30', 'dentist'), at('2026-12-31T20:00:00+05:30', 'party', 'wish')]; const say = (day, more = {}) => remindersSaid({ day, plans: true, ...more }, list, { now: THU, tz: TZ });
    expect(say('today')).toBe('Your plans today:\n- 18:00 today: gym'); expect(say('this weekend')).toBe('Your plans this weekend:\n- 09:00 on Saturday: market'); expect(say('this week')).toMatch(/^Your plans this week:\n- 18:00 today: gym\n- 09:00 on Saturday: market$/);
    expect(say('next week')).toMatch(/^Your plans next week:\n.*dentist\n.*party$/); expect(say('tuesday')).toMatch(/^Your plans on Tuesday:\n.*dentist$/); expect(say('friday')).toBe('Nothing is planned on Friday. The next one: 18:00 today, gym.');
    expect(say('tomorrow', { calendar: true })).toMatch(/^Nothing is planned tomorrow\..*calendar/s); expect(remindersSaid({ day: null, plans: false }, [], { now: THU, tz: TZ })).toBe('You have no reminders.');
  });
  it('several at once', () => {
    expect(parts('weather and my reminders for today pls')).toEqual(['weather', { day: 'today', plans: false }]); expect(parts('date today and usd to inr rate na')).toEqual(['date', 'usd to inr rate']); expect(parts('show my schedule and the current temp')).toEqual([{ day: null, plans: true }, 'the current temp']);
    expect(parts('give me the news and my to do list')).toEqual(['the news', { day: null, plans: true }]); expect(parts('weather update and any meetings i have')).toEqual(['weather update', { day: null, plans: true, calendar: true }]); expect(parts('tell me the weather and if i have any tasks')).toEqual(['the weather', { day: null, plans: true }]);
    // the day at the end is meant for the weather, too
    expect(parts("what's the weather and my calendar for tomorrow?")).toEqual(["what's the weather tomorrow", { day: 'tomorrow', plans: true, calendar: true }]); expect(parts('the weather today and my plans for tomorrow')).toEqual(['the weather today', { day: 'tomorrow', plans: true }]);
    for (const t of ['what is the date and the gold price today?', 'the weather and a task for me to practise', 'my plans and why they fail']) expect(parts(t), t).toBeNull();
  });
  it('a single fact', () => {
    expect(parseFact('current temp in Mysuru pls')).toMatchObject({ kind: 'weather', place: 'Mysuru' }); expect(parseFact('usd to inr rate')).toMatchObject({ kind: 'rate', from: 'USD', to: 'INR' }); expect(parseFact("how's the climate in Ooty today")).toMatchObject({ kind: 'weather', place: 'Ooty' }); expect(parseFact('weather in Hampi, thanks')).toMatchObject({ kind: 'weather', place: 'Hampi' });
    for (const t of ['what is the climate in Kerala', 'climate change', 'temp files', 'a temp job in Pune']) expect(parseFact(t), t).toBeNull();
  });
  it('one of his folders', () => {
    expect(parseFolderLook("what's the newest file here?")).toEqual({ top: { by: 'date', n: 1 } }); expect(parseFolderLook('count the files in my Desktop folder')).toEqual({ count: true }); expect(parseFolderLook('tell me the size of this folder')).toEqual({ count: true }); expect(parseFolderLook('find the 10 biggest files here please')).toEqual({ top: { by: 'size', n: 10 } });
    expect(parseFolderLook('number of photos in Downloads')).toEqual({ count: true, only: 'photos' }); expect(parseFolderLook('any duplicates here?')).toEqual({ same: true }); expect(parseFolderLook('how much space is my Downloads folder taking')).toEqual({ count: true });
    for (const t of ['count the lines in this folder', 'count the files here and delete them', "what's here?", 'the newest file here is wrong', 'tell me the size of the sun']) expect(parseFolderLook(t), t).toBeNull();
    expect(parseDeleteAll('delete all the files here')).toEqual({ inside: true }); expect(parseDeleteAll('delete everything in the Downloads folder please')).toEqual({ inside: true }); for (const t of ['delete the old files here', 'delete all the files here except the PDFs', 'delete all the files']) expect(parseDeleteAll(t), t).toBeNull();
  });
  it('names from the day a photo was taken', () => {
    const PHOTOS = { only: 'photos', to: '{date}_{time}' }; const VIDEOS = { ...PHOTOS, only: 'videos' };
    for (const t of ['rename my Desktop photos using the date taken', 'give the photos in this folder new names based on the date', 'use the date taken to rename photos in E:\\Trip', 'update photo names in this folder to the date taken', 'change photo names in Documents to the day they were shot', 'rename the photos here by the date they were clicked', 'give new names to the photos in E:\\Trip by their capture date', 'Rename these photos by the date they were taken please', 'change the names of my photos in Downloads to the date of capture']) expect(parseRename(t), t).toEqual(PHOTOS);
    expect(parseRename('change the names of videos in E:\\Trip to their capture date')).toEqual(VIDEOS); expect(parseRename('rename all media in Desktop by date')).toEqual({ ...PHOTOS, only: 'photos and videos' });
    for (const t of ['rename the photos by date in reverse order', 'rename my best photos by date', 'change the date of my photos', 'sort the photos by date', 'rename photos of the wedding by date', 'use the date taken to sort photos', 'rename this photo to beach', 'give the photos to my sister', 'update the names in the contract to the new date', 'change the names of the files in E:\\Trip to their date']) expect(parseRename(t), t).toBeNull();
    const fits = fitsName('photos and videos'); expect(['a.jpg', 'b.mp4', 'c.pdf', 'd.mp3'].map(fits)).toEqual([true, true, false, false]);
  });
  it('money, and where he lives', () => {
    expect(parsePay('send 50 bucks to John')).toEqual({ amount: '50 bucks', who: 'John' }); expect(parsePay('transfer 2000 to the landlord')).toEqual({ amount: '2000', who: 'the landlord' }); for (const t of ['transfer 20 files to the USB stick', 'send 3 to the printer', 'transfer the photos to my phone', 'send 2024 report to Amit']) expect(parsePay(t), t).toBeNull();
    for (const [t, town] of [['my current city is London', 'London'], ["i'm in Chicago now", 'Chicago'], ['my location is Chennai', 'Chennai'], ['I am currently in Goa', 'Goa'], ['My town is Hassan', 'Hassan']]) { expect(townIn(t), t).toBe(town); expect(livesIn(t), t).toBe(true); }
    for (const t of ['my city is beautiful', 'my place is messy', "i'm in trouble now", "I'm in BCA now", "I'm in Goa", 'I am in class now', 'my location is wrong', "I'm in love now"]) expect(townIn(t), t).toBeNull();
  });
});

let w; let app; let looked;
beforeAll(async () => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); w = await world('exam4'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
describe('planned while he is offline by choice (j05)', () => {
  beforeEach(async () => {
    looked = []; const sources = { weather: async (place) => { looked.push(place); return { kind: 'weather', answer: `${place}: 23 °C now.`, results: [{ link: 'https://open-meteo.com/' }] }; }, here: async () => 'Bengaluru' };
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: w.base, documents: w.base, downloads: w.base }) }, drives: () => [], lookup: { sources, home: () => 'Mysuru' }, notify: async () => ({ ok: true, method: 'test' }) }, { JOBS: 'true', DEFAULT_JOBS: 'false' });
    await w.serious();
  });
  const cards = async () => (await w.get('/api/approvals/pending')).body.approvals;
  const answer = async (decision) => { const [card] = await vi.waitFor(async () => { const all = await cards(); expect(all).toHaveLength(1); return all; }, 4000); await w.post(`/api/runs/${card.runId}/approve`, { approvalId: card.approvalId, decision }); return card; };
  const say = async (id, text) => { const out = await w.chat(id, text); let reply = ''; for (const e of out.events) if (e.event === 'token') reply += e.data.t; return reply; };
  const due = async (id, n) => { const job = app.locals.jobs.list().find((j) => j.type === 'wish'); await app.locals.jobs.runNow(job.id); return vi.waitFor(async () => { const all = (await w.get(`/api/chats/${id}`)).body; const said = (all.messages ?? all.chat.messages).filter((m) => m.role === 'assistant'); expect(said).toHaveLength(n); return said.at(-1).content; }, 4000); };
  const WISH = 'Every weekday at 8 in the morning, tell me the weather and my reminders.';
  it('one question when he plans it, none in the morning', async () => {
    await w.brain({ mode: 'offline' }); const id = await w.newChat(); const said = say(id, WISH); const card = await answer('allow'); expect(card.question).toMatch(/^You are offline by choice\. .*time.*\?$/); expect(countWords(card.question)).toBeLessThanOrEqual(12); expect(JSON.stringify(card)).toMatch(/this plan/);
    expect(await said).toMatch(/^Planned, every weekday at 08:00: tell me the weather and my reminders\..*although you are offline/); expect(looked).toEqual([]);
    expect(await due(id, 2)).toMatch(/^Mysuru: 23 °C now\.[\s\S]*You have no reminders\.$/); expect(await due(id, 3)).toMatch(/23 °C/); expect(await cards()).toEqual([]);
  });
  it('a No: planned all the same, and in the morning he hears what is left out, without a question', async () => {
    await w.brain({ mode: 'offline' }); const id = await w.newChat(); const said = say(id, WISH); await answer('deny'); expect(await said).toMatch(/^Planned, every weekday at 08:00.*leave out what needs the internet/);
    expect(await due(id, 2)).toMatch(/offline by your choice[\s\S]*You have no reminders\.$/); expect(looked).toEqual([]); await w.brain({ mode: 'smart' }); expect(await due(id, 3)).toMatch(/23 °C/); expect(await cards()).toEqual([]);
  });
  it('planned before he went offline: the first time asks, and the answer stays with the plan', async () => {
    const id = await w.newChat(); expect(await say(id, WISH)).toMatch(/^Planned/); expect(await cards()).toEqual([]); await w.brain({ mode: 'offline' });
    const first = due(id, 2); await answer('allow'); expect(await first).toMatch(/23 °C/); expect(await due(id, 3)).toMatch(/23 °C/); expect(await cards()).toEqual([]);
  });
  it('a plan that needs no internet asks nothing', async () => {
    await w.brain({ mode: 'offline' }); const id = await w.newChat(); expect(await say(id, 'Every day at 9 in the evening, tell me my reminders for tomorrow')).toMatch(/^Planned/); expect(await cards()).toEqual([]);
  });
});
