// MASTER I 3.1: one door. The router's decision in the real chat: a job without a file, later, again and again, remember, control, and the model for unclear cases.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { fs, path, toolCall, world } from './control/world.js';

let w; let desktop; let opened; let told; let chat;
const step = (...list) => ({ tool_calls: list.map(([name, args]) => toolCall(name, args)) });
const finish = (summary, more = {}) => ['finish', { status: 'done', summary, changed_files: [], evidence: [], verification: 'none', ...more }];
const jobs = () => w.app.locals.jobs.list().filter((j) => ['reminder', 'wish'].includes(j.type));
const say = async (message) => { const id = chat; const res = await w.chat(id, message); const of = (n) => res.events.filter((e) => e.event === n).map((e) => e.data); return { ...res, reply: of('replace').at(-1)?.text ?? of('token').map((d) => d.t).join('') }; };
beforeAll(async () => {
  for (const f of ['log', 'warn', 'error']) vi.spyOn(console, f).mockImplementation(() => {});
  w = await world('doors');
  desktop = path.join(w.base, 'Desktop'); fs.mkdirSync(desktop);
});
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
beforeEach(async () => {
  opened = []; told = [];
  const host = {
    appNames: () => [], canOpenApps: () => true, checkTarget: () => ({}), checkApp: () => ({}),
    resolveApp: async (name) => ({ source: 'start', name }), openApp: async ({ name }) => { opened.push(name); return { opened: true, name, title: name, ms: 1 }; },
  };
  const sources = { weather: async () => ({ kind: 'weather', answer: 'It is 24 degrees and dry.', results: [{ link: 'https://open-meteo.com/' }] }) };
  w.make({ omniKey: '', host, boxFor: () => null, lookup: { sources, home: () => 'Mysuru' }, notify: async (n) => { told.push(n); return { ok: true, method: 'test' }; }, knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) }, { JOBS: 'true', DEFAULT_JOBS: 'false' });
  await w.as((await import('supertest')).default(w.app).put('/api/settings/character')).send({ level: 'serious' });
  chat = await w.newChat(); w.stub.requests.length = 0;
});
afterEach(() => { w.stub.state.door = undefined; });

describe('do', () => {
  it('a wish without a file is a job too, and its answer is the result', async () => {
    w.stub.state.agentScript.push(step(finish('The biggest table is orders with 4 GB.')), step(['list_dir', { path: '.' }]), step(finish('The biggest table is orders with 4 GB.')));
    const r = await say('Check which table in the database is the biggest');
    expect(w.app.locals.runs.get(r.done.runId).steps.filter((s) => s.tool === 'finish' && s.decision === 'refused')).toHaveLength(1); // it had looked nowhere
    expect(r.reply).toBe('The biggest table is orders with 4 GB.');
    expect(r.done.runId).toBeTruthy(); expect(fs.readdirSync(desktop)).toEqual([]);
    const { goal } = w.app.locals.runs.get(r.done.runId);
    expect(goal).toContain('Check which table'); expect(goal).toMatch(/blocked/);
  });
  it('files that came out unasked are not put on his Desktop; they are named with their place when the answer speaks of them', async () => {
    const job = (...said) => w.stub.state.agentScript.push(step(['write_file', { path: 'list.txt', content: 'a\n' }]), step(['list_dir', { path: '.' }]), ...said.map((s) => step(finish(s, { changed_files: ['list.txt'] }))));
    job('There are 3 of them.'); expect((await say('Check the tables in the database')).reply).toBe('There are 3 of them.');
    const see = 'There are 3 of them, all in list.txt.'; job(see, see); /* (once it is asked to say it in the answer) */ expect((await say('Check the tables in the database again')).reply).toMatch(/^There are 3 of them, all in list\.txt\. list\.txt is in my work folder: .+/); expect(fs.readdirSync(desktop)).toEqual([]);
  });
  it('what cannot be done is said, not acted', async () => {
    w.stub.state.agentScript.push(step(finish('I have no tool that can lock the door.', { status: 'blocked' })));
    const r = await say('Lock the front door');
    expect(r.reply).toBe('I have no tool that can lock the door.');
  });
  it('a plain question stays an answer, and so does "start coding with me"', async () => {
    for (const q of ['Why is the sky blue?', 'start coding with me']) { const r = await say(q); expect(r.reply, q).toBe('stub reply'); expect(r.done.runId, q).toBeUndefined(); }
  });
});

describe('unclear', () => {
  const odd = 'the printer in the hall again and that long queue of mine';
  it('the laptop model sorts it, with a forced answer', async () => {
    w.stub.state.door = 'do'; w.stub.state.agentScript.push(step(finish('The queue is empty now.')));
    const r = await say(odd);
    expect(r.reply).toBe('The queue is empty now.');
    const asked = w.stub.requests.filter((q) => q.body?.format?.properties?.door);
    expect(asked).toHaveLength(1); expect(asked[0].body.messages[0].content).toContain(odd);
  });
  it('nonsense from the model: an ordinary answer; a clear message never asks it', async () => {
    w.stub.state.door = 'root'; expect((await say(odd)).reply).toBe('stub reply');
    w.stub.requests.length = 0; await say('Open WhatsApp'); expect(opened).toEqual(['WhatsApp']);
    expect(w.stub.requests.filter((q) => q.body?.format?.properties?.door)).toHaveLength(0);
  });
});

describe('later, and again and again', () => {
  it('"remind me every day at 9pm" repeats', async () => {
    const r = await say('Remind me every day at 9pm to take a walk');
    expect(r.reply).toBe('Reminder set, every day at 21:00: take a walk.');
    expect(jobs()).toMatchObject([{ type: 'reminder', cron: '0 21 * * *', payload: { text: 'take a walk' } }]);
  });
  it('a timer and "wake me up" are reminders', async () => {
    expect((await say('Set a timer for 10 minutes')).reply).toMatch(/^Reminder set for .*: the timer is over\.$/);
    expect((await say('Wake me up at 7:30 am')).reply).toMatch(/^Reminder set for 07:30 .*: wake up\.$/);
    expect(jobs()).toHaveLength(2);
  });
  it('a repeated wish is planned, done when it is due, and its answer lands in this chat', async () => {
    const r = await say('Every weekday at 8, tell me the weather');
    expect(r.reply).toBe('Planned, every weekday at 08:00: tell me the weather. The answer will be in this chat. You find it under Jobs.');
    const [job] = jobs(); expect(job).toMatchObject({ type: 'wish', cron: '0 8 * * 1-5', payload: { text: 'tell me the weather', chatId: chat } });
    await w.app.locals.jobs.runNow(job.id);
    await vi.waitFor(async () => { expect(JSON.stringify((await w.get(`/api/chats/${chat}`)).body)).toContain('It is 24 degrees and dry.'); }, 4000);
    await vi.waitFor(() => expect(told).toHaveLength(1), 2000); expect(JSON.stringify(told)).not.toContain('24 degrees'); // nothing private on the lock screen
  });
  it('"tomorrow at 9 open WhatsApp" waits, and then opens it', async () => {
    const r = await say('Tomorrow at 9 am open WhatsApp');
    expect(r.reply).toMatch(/^Planned for 09:00 tomorrow: open WhatsApp\./); expect(opened).toEqual([]);
    await w.app.locals.jobs.runNow(jobs()[0].id);
    await vi.waitFor(() => expect(opened).toEqual(['WhatsApp']), 4000);
  });
  it('no time in it: he is asked, nothing is planned', async () => {
    expect((await say('Remind me to call mum')).reply).toMatch(/^When should I remind you/); expect(jobs()).toEqual([]);
  });
});

describe('remember', () => {
  const facts = () => w.app.locals.memory.listFacts({ status: 'confirmed' });
  it('it is really kept, at once, and two notes stay beside each other', async () => {
    expect((await say('Remember that my exam is on 12 January')).reply).toBe('I will remember: your exam is on 12 January.');
    expect((await say('Please remember I park on level 2')).reply).toBe('I will remember: you park on level 2.');
    expect(facts().map((f) => f.object).sort()).toEqual(['I park on level 2', 'my exam is on 12 January']);
    expect((await say('Remember that I park on level 2')).reply).toBe('I know that already: you park on level 2.');
  });
  it('a password is not kept, and he is told so', async () => {
    const r = await say('Remember that my wifi password is hunter2-Xy9');
    expect(r.reply).toBe('I did not save that: passwords and codes are never kept in memory.'); expect(facts()).toEqual([]);
  });
  it('"remember this" alone asks what', async () => { expect((await say('Remember this')).reply).toMatch(/^What should I remember\?/); expect(facts()).toEqual([]); });
  it('"call me Boss" changes his name in the profile', async () => {
    expect((await say('Call me Boss')).reply).toBe('Okay, I call you Boss.'); expect((await w.get('/api/profile')).body.name ?? (await w.get('/api/profile')).body.profile?.name).toBe('Boss');
  });
});

describe('control words', () => {
  it('nothing runs: he is told so, and no model is asked', async () => {
    for (const [said, reply] of [['stop', /^Nothing is running\.$/], ['undo that', /nothing in this chat that I can undo/i], ['continue', /^Nothing is waiting/]]) expect((await say(said)).reply, said).toMatch(reply);
    // (the test before may still be finishing something of its own, so only what holds one of these three sentences counts)
    expect(w.stub.requests.filter((q) => q.path === '/api/chat' && /"(?:stop|undo that|continue)"/.test(JSON.stringify(q)))).toHaveLength(0);
  });
});
