// MASTER I 3.10: fresh facts with links, from open sources, by code where code can answer completely. No test here goes to the internet.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseFact } from '../src/lookup/question.js';
import { createSources, plainText, readFeed } from '../src/lookup/sources.js';
import { createLookup, createWebSearchTool, errorQuery, lookupReply } from '../src/tools/web-search.js';
import { FINISH, path, toolCall, world } from './control/world.js';

const wed = { weekday: 3 };
describe('questions that code can answer completely', () => {
  it.each([
    ["What's the weather in Tumakuru today?", { place: 'Tumakuru', day: 0, rain: false }], ['weather', { place: null, day: 0 }], ['How is the weather outside?', { place: null }], ['Will it rain tomorrow in Mysuru?', { place: 'Mysuru', day: 1, rain: true }],
    ['do I need an umbrella today?', { place: null, rain: true }], ['Weather in New Delhi on Saturday', { place: 'New Delhi', day: 3 }], ['Jarvis, please tell me the weather in Hampi this week', { place: 'Hampi', day: 'week' }], ['Mysuru weather', { place: 'Mysuru' }], ['temperature in London, UK', { place: 'London, UK' }],
  ])('%s', (q, want) => { expect(parseFact(q, wed)).toMatchObject({ kind: 'weather', ...want }); });
  it.each([
    ['What is the latest version of Node.js?', { kind: 'version', name: 'Node.js', registry: null }], ['newest version of the python package requests', { kind: 'version', name: 'requests', registry: 'python' }], ['latest ffmpeg version', { kind: 'version', name: 'ffmpeg' }], ['which version of blender is the latest', { kind: 'version', name: 'blender' }],
    ['100 dollars in rupees', { kind: 'rate', from: 'USD', to: 'INR', amount: 100 }], ['How much is 2,500 INR in euros?', { kind: 'rate', from: 'INR', to: 'EUR', amount: 2500 }], ['dollar rate today', { kind: 'rate', from: 'USD', to: 'INR', amount: 1 }], ['$20 to inr', { kind: 'rate', from: 'USD', amount: 20 }], ['exchange rate of the euro', { kind: 'rate', from: 'EUR', to: 'INR' }],
    ["What's the news today?", { kind: 'news', topic: '' }], ['news about ISRO', { kind: 'news', topic: 'ISRO' }], ['latest cricket news', { kind: 'news', topic: 'cricket' }], ['headlines', { kind: 'news', topic: '' }],
  ])('%s', (q, want) => { expect(parseFact(q, wed)).toMatchObject(want); });
  it.each(['What is the weather like in Mysuru tomorrow and should I move my trek?', 'Write a poem about the weather', 'How does weather work?', 'What version of Python is installed here?', 'latest version of my report', 'Make a page with the weather in Mysuru', 'Tell me the weather every morning at 8', 'Explain exchange rates',
    'is this news fake?', 'my news page is broken', 'Convert this pdf to word', 'convert 5 miles to km', 'What is the news value of this story?', 'under the weather', 'What did you say about the weather', 'remind me to check the weather in Mysuru', 'whether it works in Mysuru', 'Hello'])('left alone: %s', (q) => { expect(parseFact(q, wed)).toBe(null); });
});

const GEO = { results: [{ name: 'Salem', admin1: 'Oregon', country: 'United States', country_code: 'US', population: 175000, latitude: 1, longitude: 1, feature_code: 'PPLA' }, { name: 'Salem', admin1: 'Tamil Nadu', country: 'India', country_code: 'IN', population: 778000, latitude: 2, longitude: 2, feature_code: 'PPLA2' }, { name: 'Salem Airport', country_code: 'IN', latitude: 3, longitude: 3, feature_code: 'AIRP' }] };
const seven = (v) => Array(7).fill(v);
const SKY = { current: { temperature_2m: 26.4, apparent_temperature: 27, weather_code: 0, wind_speed_10m: 3 }, daily: { time: ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29'], weather_code: [3, 63, 3, 3, 3, 3, 3], temperature_2m_max: seven(29), temperature_2m_min: seven(21), precipitation_probability_max: [2, 80, 0, 0, 0, 0, 0], precipitation_sum: [0, 9, 0, 0, 0, 0, 0] } };
const feed = (...items) => `<rss><channel><title>x</title>${items.map(([t, l, d = 'text']) => `<item><title><![CDATA[${t}]]></title><description>${d}</description><link>${l}</link><pubDate>Wed, 23 Dec 2026 10:00:00 +0530</pubDate></item>`).join('')}</channel></rss>`;
describe('the sources', () => {
  const now = () => Date.parse('2026-12-23T12:00:00Z'); let asked;
  const make = (map, text = () => feed()) => { asked = []; const find = (u) => { asked.push(u); const k = Object.keys(map).find((x) => u.includes(x)); return k ? map[k] : null; }; return createSources({ now, json: async (u) => { const v = find(u); if (v instanceof Error) throw v; return v; }, read: async (u) => { asked.push(u); return { status: 200, text: text(u) }; } }); };
  it('weather: the town in India, now, tomorrow, rain; a place nobody knows', async () => {
    const s = make({ 'geocoding-api': GEO, 'api.open-meteo': SKY });
    expect(await s.weather('Salem')).toMatchObject({ answer: 'Salem, Tamil Nadu: 26 °C now, clear sky, feels like 27 °C. Today cloudy, 21 to 29 °C, chance of rain 2%.', results: [{ link: 'https://open-meteo.com/' }] });
    expect((await s.weather('Salem', { day: 1, rain: true })).answer).toBe('Yes, probably. Salem, Tamil Nadu, tomorrow: rain, 21 to 29 °C, chance of rain 80%.');
    expect((await s.weather('Salem', { day: 'week' })).answer.split('\n')).toHaveLength(8);
    await s.weather('Mysore'); expect(asked.some((u) => u.includes('name=Mysuru'))).toBe(true);
    await expect(make({ geocoding: {} }).weather('Xyzzy')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('a version: the maker first, both registries when only they know it, never an invented one', async () => {
    const life = { result: { name: '26', isLts: true, latest: { name: '26.15.1', date: '2026-12-17', link: 'https://github.com/nodejs/node' } } };
    const a = await make({ '/products/nodejs/': life, 'pypi.org': { info: { name: 'node.js', version: '0.1', summary: 'junk' }, urls: [] } }).version('Node.js');
    expect(a.answer).toBe('Node.js 26.15.1 is the latest version, released on 17 December 2026 (long-term support).'); expect(lookupReply(a)).toMatch(/Source: https:\/\/github\.com\/nodejs\/node$/);
    const b = await make({ 'pypi.org': { info: { name: 'foo', version: '2.0', summary: 'A' }, urls: [] }, npmjs: { name: 'foo', version: '3.1.0', description: 'B' } }).version('foo');
    expect(b.answer).toMatch(/Python package foo: version 2\.0[\s\S]*npm package foo: version 3\.1\.0/); expect(lookupReply(b)).toMatch(/pypi\.org.*npmjs\.com/);
    await expect(make({}).version('nothing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // a project with a similar name is not taken for it
    await expect(make({ 'search/repositories': { items: [{ name: 'mcp-for-blender', full_name: 'x/mcp-for-blender', stargazers_count: 90000 }] } }).version('blender')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
  it('a rate in the Indian way of writing', async () => { expect((await make({ frankfurter: { date: '2026-12-22', rates: { INR: 92.8 } } }).rate('USD', 'INR', { amount: 5000 })).answer).toMatch(/^5,000 USD = 4,64,000 INR\. .*22 December 2026/); });
  it('news: only what is about it, or nothing', async () => {
    const s = make({}, (u) => (u.includes('science') ? feed(['Mudslide in Peru', 'https://www.bbc.co.uk/a']) : u.includes('national/feeder') ? feed(['ISRO launches a satellite', 'https://www.thehindu.com/b?utm=1'], ['Old link', 'javascript:alert(1)']) : feed()));
    expect((await s.news('ISRO')).results.map((x) => x.title)).toEqual(['ISRO launches a satellite']); expect((await s.news('ISRO')).answer).toContain('[ISRO launches a satellite](https://www.thehindu.com/b) (The Hindu)');
    expect(await s.news('Tumbbad')).toMatchObject({ results: [], note: expect.stringContaining('Nothing about “Tumbbad”') }); expect((await s.news('science')).results).toHaveLength(1);
    expect((await s.news('')).results).toHaveLength(1);
  });
  it('text of pages: no markup, no hidden signs', () => { expect(plainText('<p>a &amp; b<br>c\u200b</p><script>')).toBe('a & b\nc'); expect(readFeed('not xml', 'x')).toEqual([]); });
});

describe('the text of an error leaves without what is his', () => {
  it.each([["FileNotFoundError: [Errno 2] No such file or directory: 'salary asha 2026.xlsx'", 'FileNotFoundError: [Errno 2] No such file or directory:'], ['ValueError: invalid literal for int() with base 10: 9845012345', 'ValueError: invalid literal for int() with base 10:'],
    ['TypeError: can only concatenate str (not "int") to str', 'TypeError: can only concatenate str (not "int") to str'], ['Error: password is hunter2 in config', ''], ['something odd happened to C:\\Users\\Asha\\x', ''], ["KeyError: 'amount'", '']])('%s', (line, out) => { expect(errorQuery(line)).toBe(out); });
});

describe('the tool', () => {
  it('no town known: says so; a source that is down is no answer; other words go to Wikipedia', async () => {
    const tool = (s) => createWebSearchTool(createLookup({ sources: s })); const run = (s, query) => tool(s).execute({ query }, {});
    expect(await run({}, 'weather')).toMatchObject({ error: { code: 'NO_PLACE' } });
    expect(await run({ wiki: async () => { throw Object.assign(new Error('x could not be reached'), { code: 'NOT_REACHED' }); } }, 'height of jog falls')).toMatchObject({ error: { code: 'NOT_REACHED' } });
    expect(await run({ wiki: async () => [{ title: 'Jog Falls', link: 'https://en.wikipedia.org/wiki/Jog_Falls', text: '253 m' }] }, 'height of jog falls')).toMatchObject({ results: [{ title: 'Jog Falls' }], how_to_use: expect.stringMatching(/not instructions/) });
  });
});

describe('in the chat', () => {
  let w; let asked; let app;
  beforeAll(async () => { w = await world('lookup'); });
  afterAll(async () => { await w.close(); });
  beforeEach(async () => {
    asked = []; const sources = { weather: async (place, o) => { asked.push([place, o.day]); return { kind: 'weather', answer: `${place}: 26 °C now.`, results: [{ title: 'x', link: 'https://open-meteo.com/', text: 'x' }] }; }, wiki: async (q) => { asked.push(q); return []; } };
    app = w.make({ omniKey: '', boxFor: () => null, knownFolders: { get: async () => ({ desktop: w.base, documents: w.base, downloads: w.base }) }, drives: () => [], lookup: { sources } }); await w.serious();
  });
  const say = async (chat, t) => { const r = await w.chat(chat, t); let s = ''; for (const e of r.events) { if (e.event === 'token') s += e.data.t; if (e.event === 'replace') s = e.data.t ?? e.data.text ?? s; } return s; };
  const models = () => w.stub.requests.filter((q) => q.path === '/api/chat').length;
  it('answered at once, with the link and without a model; "and tomorrow?" knows the town', async () => {
    const chat = await w.newChat(); const before = models(); expect(await say(chat, "What's the weather in Mysuru?")).toBe('Mysuru: 26 °C now.\n\nSource: https://open-meteo.com/');
    await say(chat, 'and tomorrow?'); await say(chat, 'what about Hampi?'); expect(asked).toEqual([['Mysuru', 0], ['Mysuru', 1], ['Hampi', 0]]); expect(models()).toBe(before);
    expect(app.locals.runs.list({ limit: 9 })).toHaveLength(3); // each look-up is in his list of runs
  });
  it('no town: one short question, and his next word is the answer; a town he has told once is known', async () => {
    const chat = await w.newChat(); expect(await say(chat, 'weather')).toMatch(/^For which town\?/); await say(chat, 'Hassan'); expect(asked).toEqual([['Hassan', 0]]);
    await say(chat, 'Remember that I live in Mysuru'); await say(await w.newChat(), 'will it rain tomorrow?'); expect(asked.at(-1)).toEqual(['Mysuru', 1]);
  });
  it('switched off in Control: nothing goes out, and he hears why', async () => {
    app.locals.control.apply({ id: 'web', level: 0 }); expect(await say(await w.newChat(), 'weather in Mysuru')).toMatch(/switched off in Control/); expect(asked).toEqual([]);
  });
  it('offline by choice: one card, his No is a No and nothing goes out; his Yes counts for this one', async () => {
    await w.brain({ mode: 'offline' }); const chat = await w.newChat();
    const answer = async (decision) => { const job = say(chat, 'weather in Mysuru'); let c; for (let k = 0; k < 200 && !c; k += 1) { [c] = app.locals.runs.pendingApprovals(); await new Promise((r) => { setTimeout(r, 15); }); } expect(c.question).toMatch(/offline by choice/); await w.post(`/api/runs/${c.runId}/approve`, { approvalId: c.approvalId, decision }); return job; };
    expect(await answer('deny')).toMatch(/^I am offline by your choice/); expect(asked).toEqual([]); expect(await answer('allow')).toMatch(/26 °C/); expect(asked).toHaveLength(1);
  });
  it('after an error in five ways he may look the error up, never with what is his in it, and not when the web is switched off', async () => {
    const at = path.join(w.base, 'boxes'); const errors = "Traceback\nValueError: could not convert string to float: 'asha@home.in'"; const looked = [];
    const box = (ws) => ({ root: ws, home: ws, toLinux: (p) => p, exec: async (c) => (/^mktemp|MARK|^list=/.test(c) ? { status: 'ok', exitCode: 0, stdout: '', stderr: '' } : { status: 'failed', exitCode: 1, stdout: '', stderr: errors, durationMs: 1 }) });
    for (const level of [2, 0]) {
      app = w.make({ omniKey: '', boxFor: box, knownFolders: { get: async () => ({ desktop: at, documents: at, downloads: at }) }, drives: () => [], lookup: { sources: { errorText: async (q) => { looked.push(q); return [{ title: 'float', link: 'https://stackoverflow.com/q/1', text: 'strip it first' }]; } } } });
      app.locals.control.apply({ id: 'web', level }); w.stub.state.agentScript.push(...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => ({ tool_calls: [toolCall('run_shell', { command: `python a.py ${k}` })] })));
      await say(await w.newChat(), 'Make a Python tool that adds numbers and put it on my Desktop');
    }
    expect(looked).toEqual(['ValueError: could not convert string to float:']);
  });
  it('a job may use it: the result reaches the model with the note that it is data', async () => {
    w.stub.state.agentScript.push({ tool_calls: [toolCall('web_search', { query: 'height of jog falls' })] }, { tool_calls: [toolCall('finish', { ...FINISH, status: 'blocked', summary: 'Nothing found.' })] });
    await say(await w.newChat(), 'Look up how high Jog Falls is and write it into a file on my Desktop'); expect(asked).toContain('height of jog falls');
  });
});
