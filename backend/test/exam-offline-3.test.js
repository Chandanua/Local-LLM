// What the first full Offline exam with the laptop brain showed, third part: wishes that are joined by "and" and that code can answer completely, his reminders,
// his town, days without a year, and totals that stay right. Each test failed before its fix. The names in brackets are the exam's jobs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { daysSaid } from '../src/briefing/days-said.js';
import { doneMeans, openPoints, zipText } from '../src/honesty/done-means.js';
import { partsOf, reminderQuestion } from '../src/lookup/together.js';
import { townIn } from '../src/lookup/town.js';
import { createSources } from '../src/lookup/sources.js';
import { createLookup } from '../src/tools/web-search.js';
import { FINISH, toolCall, world } from './control/world.js';

const THU = Date.parse('2026-12-24T10:00:00+05:30'); const TZ = 'Asia/Kolkata';

describe('wishes joined by "and" (j05)', () => {
  const lookup = createLookup({ home: () => 'Mysuru', now: () => THU, tz: () => TZ, sources: {} }); const parts = (t) => partsOf(t, lookup)?.map((p) => p.ask ?? p.reminders ?? null) ?? null;
  it('every part must be one that code can answer completely', () => {
    expect(parts('Tell me the weather and my reminders')).toEqual(['the weather', { day: null, plans: false }]); expect(parts('the weather today, my reminders for today and the news')).toEqual(['the weather today', { day: 'today', plans: false }, 'the news']);
    expect(parts("what's the weather in Tumakuru and the dollar rate?")).toEqual(["what's the weather in Tumakuru", 'the dollar rate']); expect(parts('weather in Mysuru and Tumakuru')).toEqual(['weather in Mysuru', 'weather in Tumakuru']);
    expect(parts('weather in Hampi today and tomorrow')).toEqual(['weather in Hampi today', 'weather in Hampi tomorrow']); expect(parts('What is the weather, and what are my reminders?')).toHaveLength(2); expect(parts('read out my reminders')).toHaveLength(1);
    for (const t of ['tell me the weather and open WhatsApp', 'tell me the weather and call mum', 'the weather and a poem about rain', 'the news about war and peace', 'the weather', 'my reminders and delete them', 'read my notes and my reminders', 'weather in mysuru and sleep', 'what is the capital of India and the weather']) expect(parts(t), t).toBeNull();
  });
  it('a greeting before it, and the time and the date', () => {
    expect(parts('Good morning! Tell me the weather and my reminders')).toHaveLength(2); expect(parts('Good evening Jarvis, the news and the weather please')).toHaveLength(2); const at = (t) => partsOf(t, lookup)?.map((p) => p.clock ?? null) ?? null;
    for (const t of ['What time is it?', "what's the time", 'time?', 'tell me the time', 'what is the time now']) expect(at(t), t).toEqual(['time']); for (const t of ['What day is it today?', "what's the date", "what's today's date?", 'which day is today']) expect(at(t), t).toEqual(['date']);
    expect(at('tell me the date and the weather')).toEqual(['date', null]); for (const t of ['what time is it in Springfield', 'what is the time complexity', 'time flies', 'what day is my exam', 'the date of the exam', 'good morning', 'set the time']) expect(at(t), t).toBeNull();
  });
  it('his reminders alone are one, too', () => {
    for (const t of ['What are my reminders?', 'show me my reminders', 'my reminders', 'do I have any reminders?', 'What reminders do I have', 'list all my reminders', 'read me my reminders please', 'which reminders are set?', 'tell me my reminders']) expect(reminderQuestion(t), t).toEqual({ day: null, plans: false });
    for (const [t, day] of [['my reminders for today', 'today'], ['do I have any reminders today?', 'today'], ['what are my reminders for tomorrow', 'tomorrow'], ["today's reminders", 'today']]) expect(reminderQuestion(t), t).toEqual({ day, plans: false });
    for (const t of ['What is planned?', 'what have you planned for me', 'show my planned jobs', 'which jobs are planned']) expect(reminderQuestion(t), t).toEqual({ day: null, plans: true });
    for (const t of ['what do I have to do today?', "what's on my list today", 'Do I have anything planned for today?', "what's on for today", 'what is planned today', 'what do I have today', "what's on my agenda for today"]) expect(reminderQuestion(t), t).toEqual({ day: 'today', plans: true });
    for (const t of ['read out my reminders', 'read my reminders out', 'any reminders?', 'reminders?']) expect(reminderQuestion(t)?.plans, t).toBe(false);
    for (const t of ['delete my reminders', 'how do reminders work', 'set a reminder', 'what is planned for the new bridge in Mumbai', 'remind me of my reminders tomorrow', 'my reminders are useless', 'what do I have to do to get a passport', 'what do I have to do', 'what are good reminders for students']) expect(reminderQuestion(t), t).toBeNull();
  });
});

describe('days without a year (j07)', () => {
  const said = (t) => daysSaid(t, { now: THU, tz: TZ });
  it('the next one that comes, with its weekday', () => {
    expect(said('I need leave from 5 to 7 January for a wedding')).toEqual(['5 to 7 January is Tuesday, 5 January 2027 to Thursday, 7 January 2027']); expect(said('The exam is on January 14th.')).toEqual(['January 14th is Thursday, 14 January 2027']);
    expect(said('from 28 December to 3 January')).toEqual(['28 December to 3 January is Monday, 28 December 2026 to Sunday, 3 January 2027']); expect(said('the 24th of December')).toEqual(['24th of December is Thursday, 24 December 2026']); expect(said('5-7 Jan')).toEqual(['5-7 Jan is Tuesday, 5 January 2027 to Thursday, 7 January 2027']);
    expect(said('meet on 15 August 2027')).toEqual(['15 August 2027 is Sunday, 15 August 2027']); expect(said('tomorrow and next Monday')).toEqual(['tomorrow is Friday, 25 December 2026', 'next Monday is Monday, 28 December 2026']);
  });
  it('nothing is made up', () => {
    for (const t of ['I was born on 5 January', 'the photos of 3 March last year', 'on 31 February', 'may 5 people come?', '5 mayonnaise jars', 'Make a poster', 'What happened on 26 January 1950 and why', 'what did I do on 12 December', '']) expect(said(t).filter((x) => !/1950/.test(x)), t).toEqual([]);
    expect(said(Array.from({ length: 9 }, (_, i) => `${i + 1} March`).join(', '))).toHaveLength(4);
  });
});

describe('his town', () => {
  it('is read from what he said', () => {
    for (const [t, town] of [['I live in Tumakuru', 'Tumakuru'], ['i live in tumakuru', 'Tumakuru'], ['I live in New Delhi with my parents', 'New Delhi'], ['I am living in Mysuru since 2020', 'Mysuru'], ['my town is Hassan', 'Hassan'], ['I stay in Navi Mumbai.', 'Navi Mumbai'], ['I moved to Bengaluru', 'Bengaluru'], ['We live in Tumkur', 'Tumkur']]) expect(townIn(t), t).toBe(town);
    for (const t of ['I live in a small house', 'I live in the city', 'I live in hope', 'fish live in water', 'I want to live in peace', 'my brother lives in Pune', 'I live in Python']) expect([null, 'Python'], t).toContain(townIn(t));
  });
  it('is guessed only when nobody knows it, and he hears that it is a guess', async () => {
    const asked = []; let here = { city: 'Bengaluru', country_code: 'IN', accuracy: 20 };
    const sources = createSources({ now: () => THU, tz: () => TZ, json: async (url) => { asked.push(url); if (/geojs/.test(url)) { if (here instanceof Error) throw here; return here; } if (/geocoding/.test(url)) return { results: [{ name: decodeURIComponent(/name=([^&]+)/.exec(url)[1]), latitude: 13, longitude: 77, country: 'India', country_code: 'IN', feature_code: 'PPL', population: 1e6 }] };
      return { current: { temperature_2m: 23.4, apparent_temperature: 24, weather_code: 2, wind_speed_10m: 5 }, daily: { time: ['2026-12-24', '2026-12-25'], weather_code: [2, 2], temperature_2m_max: [28, 28], temperature_2m_min: [17, 17], precipitation_probability_max: [0, 0], precipitation_sum: [0, 0] } }; } });
    let home = null; const lookup = createLookup({ sources, home: () => home, now: () => THU, tz: () => TZ });
    const r = await lookup.search('the weather'); expect(r.answer).toMatch(/^Bengaluru, India: 23 °C now/); expect(r.answer).toMatch(/guess.*I live in/s); await lookup.search('the weather'); expect(asked.filter((u) => /geojs/.test(u))).toHaveLength(1); // once is enough
    home = 'Tumakuru'; const mine = await lookup.search('the weather'); expect(mine.answer).toMatch(/^Tumakuru/); expect(mine.answer).not.toMatch(/guess/); expect((await lookup.search('weather in Hampi')).answer).not.toMatch(/guess/);
    for (const bad of [{ country_code: 'IN', accuracy: 1000 }, { city: 'Delhi', country_code: 'IN', accuracy: 900 }, new Error('down'), null, { city: '<b>x', accuracy: 5 }]) { here = bad; const l = createLookup({ sources: createSources({ now: () => THU, tz: () => TZ, json: async (u) => { if (/geojs/.test(u)) { if (bad instanceof Error) throw bad; return bad; } throw new Error('never'); } }), home: () => null, now: () => THU, tz: () => TZ }); await expect(l.search('the weather'), JSON.stringify(bad)).rejects.toMatchObject({ code: 'NO_PLACE' }); }
  });
});

describe('totals in Excel (j06)', () => {
  const zipOf = (files) => { const parts = []; const heads = []; let at = 0; for (const [name, text] of Object.entries(files)) { const n = Buffer.from(name); const raw = Buffer.from(text); const data = zlib.deflateRawSync(raw); const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26); const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42); parts.push(l, n, data); heads.push(c, n); at += 30 + n.length + data.length; }
    const mid = Buffer.concat(heads); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(heads.length / 2, 8); end.writeUInt16LE(heads.length / 2, 10); end.writeUInt32LE(mid.length, 12); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, mid, end]); };
  const book = (cells) => zipOf({ '[Content_Types].xml': '<x/>', 'xl/workbook.xml': '<workbook/>', 'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${cells}</row></sheetData></worksheet>` });
  let dir; let k = 0; const left = (wish, buf, said = 'Done.') => { dir = path.join(w.base, `x${k += 1}`); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'e.xlsx'), buf); return openPoints(doneMeans(wish, 'desktop'), { workspace: dir, did: ['run_command'], said }); };
  const WISH = 'Make an Excel sheet from this expense list with the total for each category.';
  it('typed in as numbers: he is sent back once, with what to do', () => {
    expect(zipText(book('<c r="A1"><v>5</v></c>'), 'xl/worksheets/sheet1.xml')).toMatch(/<v>5<\/v>/); expect(zipText(book(''), 'nothing.xml')).toBeNull();
    const [p] = left(WISH, book('<c r="A1"><v>5</v></c>')); expect(p.soft).toBe(true); expect(p.why).toMatch(/formula/); expect(p.why).toMatch(/=SUM/);
    expect(left(WISH, book('<c r="A1"><f>SUM(B2:B9)</f><v>5</v></c>'))).toEqual([]); expect(left('Make an Excel sheet of my friends', book('<c r="A1"><v>5</v></c>'))).toEqual([]);
  });
});

let w; let app; let told;
beforeAll(async () => { vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); w = await world('exam3'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
describe('in the chat', () => {
  let home; let sources;
  beforeEach(async () => {
    home = undefined; told = []; sources = { weather: async (place, o) => ({ kind: 'weather', answer: `${place}: 23 °C now${o.day === 1 ? ' (tomorrow)' : ''}.`, results: [{ link: 'https://open-meteo.com/' }] }), here: async () => 'Bengaluru' };
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: w.base, documents: w.base, downloads: w.base }) }, drives: () => [], lookup: { sources, ...(home ? { home: () => home } : {}) }, notify: async (n) => { told.push(n); return { ok: true, method: 'test' }; } }, { JOBS: 'true', DEFAULT_JOBS: 'false' });
    await w.serious(); w.stub.requests.length = 0;
  });
  const brains = () => w.stub.requests.filter((r) => r.path === '/api/chat');
  const say = async (text, chat = null) => { const id = chat ?? await w.newChat(); const out = await w.chat(id, text); let reply = ''; for (const e of out.events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.t ?? e.data.text ?? reply; } return { id, reply }; };
  it('his reminders, by code: none, one, and only those of the day he asks for', async () => {
    expect((await say('What are my reminders?')).reply).toBe('You have no reminders.'); expect((await say('Remind me tomorrow at 9:30 am to pay the hostel fee')).reply).toMatch(/^Reminder set/);
    expect((await say('What are my reminders?')).reply).toBe('Your reminders:\n- 09:30 tomorrow: pay the hostel fee'); expect((await say('do I have any reminders today?')).reply).toBe('You have no reminders today. The next one: 09:30 tomorrow, pay the hostel fee.');
    expect((await say('What do I have to do today?')).reply).toBe('Nothing is planned today. The next one: 09:30 tomorrow, pay the hostel fee.'); expect((await say('What time is it?')).reply).toMatch(/^It is \d\d:\d\d\.$/); expect((await say("what's the date?")).reply).toMatch(/^It is \w+day, \d+ \w+ 20\d\d\.$/);
    await say('Every monday at 7, remind me to water the plants'); expect((await say('show me my reminders')).reply).toMatch(/- .*07:00.*: water the plants \(every Monday at 07:00\)/); expect(brains()).toEqual([]);
  });
  it('the weather and his reminders, planned for every weekday: no brain is asked, and his town is asked for once', async () => {
    await say('Remind me tomorrow at 9:30 am to pay the hostel fee'); const plan = await say('Every weekday at 8 in the morning, tell me the weather and my reminders.');
    expect(plan.reply).toMatch(/^Planned, every weekday at 08:00: tell me the weather and my reminders\./); expect(plan.reply).toMatch(/I live in/);
    const job = app.locals.jobs.list().find((j) => j.type === 'wish'); expect(job.cron).toBe('0 8 * * 1-5'); await app.locals.jobs.runNow(job.id);
    await vi.waitFor(async () => { const all = JSON.stringify((await w.get(`/api/chats/${plan.id}`)).body); expect(all).toContain('Bengaluru: 23 °C now.'); expect(all).toContain('pay the hostel fee'); expect(all).toMatch(/guess/); }, 4000); expect(brains()).toEqual([]);
    expect((await say('I live in Tumakuru')).reply).toBe('I will remember: you live in Tumakuru.'); expect((await say('tell me the weather and my reminders')).reply).toMatch(/^Tumakuru: 23 °C now\.\n\nSource: https:\/\/open-meteo\.com\/\n\nYour reminders:\n- 09:30 tomorrow: pay the hostel fee$/);
    expect((await say('Every sunday at 9, tell me the weather')).reply).not.toMatch(/I live in/); expect(brains()).toEqual([]);
  });
  it('offline: what needs the internet is said, the rest still comes', async () => {
    await w.brain({ mode: 'offline' }); const said = say('tell me the weather and my reminders'); const [card] = await vi.waitFor(async () => { const { approvals } = (await w.get('/api/approvals/pending')).body; expect(approvals).toHaveLength(1); return approvals; }, 3000); await w.post(`/api/runs/${card.runId}/approve`, { approvalId: card.approvalId, decision: 'deny' }); const { reply } = await said; expect(reply).toMatch(/offline/i); expect(reply).toMatch(/You have no reminders\./);
  });
  it('a job hears which days he means', async () => {
    w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, summary: 'x' })] }); await say('Write a one-page leave letter to my college principal in Word. I need leave from 5 to 7 January.');
    const first = brains().find((r) => r.body.tools?.length); expect(JSON.stringify(first.body.messages)).toMatch(/5 to 7 January is \w+day, 5 January 20\d\d to \w+day, 7 January 20\d\d/);
  });
});
