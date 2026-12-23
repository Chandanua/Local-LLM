// The review of I3 (December 2026), the chat: Stop before the work begins, corrections without an answer before them, true sentences about reminders, private
// questions of a running job, planned wishes at a quit or a crash.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findAgain } from '../src/briefing/again.js';
import { createDoJob } from '../src/chat/do-job.js';
import { doneMeans, openPoints } from '../src/honesty/done-means.js';
import { FINISH, fs, http, path, toolCall, TOKEN, world } from './control/world.js';

let w; let desk; let told; let slow; let chat; let n = 0;
const step = (...list) => ({ tool_calls: list.map(([name, args]) => toolCall(name, args)) });
const finish = (summary, more = {}) => step(['finish', { ...FINISH, summary, ...more }]);
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const reply = (r) => r.events.filter((e) => e.event === 'replace').at(-1)?.data.text ?? r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join('');
const say = async (message, id = chat, more = {}) => { const r = await w.chat(id, message, more); return { ...r, reply: reply(r) }; };
const messages = async (id = chat) => (await w.get(`/api/chats/${id}`)).body.messages;
const pending = () => w.app.locals.runs.pendingApprovals();
const agentCalls = () => w.stub.requests.filter((r) => r.path === '/api/chat' && r.body?.tools?.length).length;
const answer = async (decision = 'allow') => { const p = pending()[0]; await w.post(`/api/runs/${p.runId}/approve`, { approvalId: p.approvalId ?? p.id, decision }); };
const make = async (deps = {}, env = {}) => {
  n += 1; told = []; slow = 0; desk = path.join(fs.realpathSync.native(w.base), `pc${n}`, 'Desktop'); fs.mkdirSync(desk, { recursive: true });
  const app = w.make({ omniKey: '', boxFor: () => null, drives: () => [], notify: async (x) => { told.push(x); return { ok: true, method: 'test' }; },
    knownFolders: { get: async () => { if (slow) await wait(slow); return { desktop: desk, documents: desk, downloads: desk }; } }, ...deps }, env);
  await w.serious(); chat = await w.newChat(); return app;
};
// a real connection that can be cut in the middle
const cut = async (body, afterMs) => {
  const server = await new Promise((r) => { const s = w.app.listen(3994, '127.0.0.1', () => r(s)); });
  const req = http.request({ port: 3994, host: '127.0.0.1', path: '/api/chat', method: 'POST', headers: { Host: 'localhost:3994', Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' } }, (res) => res.resume());
  req.on('error', () => {}); req.end(JSON.stringify(body)); await wait(afterMs); req.destroy();
  return async () => { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); };
};
beforeAll(async () => { for (const f of ['log', 'warn', 'error']) vi.spyOn(console, f).mockImplementation(() => {}); w = await world('i3chat'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });

const onWindows = it.runIf(process.platform === 'win32'); // his folders have Windows paths
describe('Stop, before the work has begun', () => {
  beforeEach(async () => { await make(); fs.writeFileSync(path.join(desk, 'notes.txt'), 'old'); });
  const nothing = async () => {
    await wait(700); expect(agentCalls()).toBe(0); expect(w.app.locals.runs.list({ limit: 9 }).filter((r) => r.status === 'finished')).toEqual([]);
    const all = await messages(); expect(all).toHaveLength(1); expect(all[0]).toMatchObject({ role: 'user', meta: { failed: true, errorCode: 'STOPPED' } });
  };
  it('while Jarvis still looks for his file: no job is started (chat-1)', async () => {
    slow = 400; const end = await cut({ chatId: chat, message: 'Fix the spelling in notes.txt on my Desktop' }, 150);
    try { await nothing(); } finally { await end(); }
  });
  it('while a question about a file is looked up (chat-1)', async () => {
    slow = 400; const end = await cut({ chatId: chat, message: 'what does my notes.txt say?' }, 150);
    try { await nothing(); } finally { await end(); }
  });
  it('"Stop everything" reaches a job that is only being prepared (chat-2)', async () => {
    slow = 400; const job = say('Fix the spelling in notes.txt on my Desktop'); job.catch(() => {}); await wait(150);
    expect((await w.post('/api/stop-everything', {})).status).toBe(200); await job; expect(agentCalls()).toBe(0); expect(fs.readFileSync(path.join(desk, 'notes.txt'), 'utf8')).toBe('old');
    expect(w.app.locals.runs.list({ limit: 9 }).filter((r) => r.status === 'finished')).toEqual([]);
  });
  it('a question that was stopped while it was being sorted gets its end, and holds nobody up (chat-10)', async () => {
    w.stub.state.door = 'HANG';
    try {
      const other = w.post('/api/chat', { chatId: chat, message: 'my cousin and that thing with the garden again' }).then((r) => r); await wait(200); const t = Date.now();
      await w.post('/api/stop-everything', {}); const r = await other; expect(Date.now() - t).toBeLessThan(1500); expect(r.status).toBe(409); expect(r.body.error.code).toBe('STOPPED');
      await vi.waitFor(() => expect(w.app.locals.foreground.busy()).toBe(false), 2000);
    } finally { w.stub.state.door = undefined; }
  });
});

describe('"No, I meant ..."', () => {
  beforeEach(async () => { await make(); });
  it('in a chat without an answer before it is a message like any other (chat-3)', async () => {
    const r = await w.post('/api/chat', { chatId: chat, message: 'No, I meant a barcode' }); expect(r.status).toBe(200); expect((await messages()).at(-1).role).toBe('assistant');
  });
  it('while the first job of a chat runs: the job hears it, no older answer is blamed (chat-3)', async () => {
    await say('What is the capital of France?'); const against = vi.spyOn(w.app.locals.scores, 'against'); w.app.locals.control.apply({ id: 'desk', level: 1 });
    w.stub.state.agentScript.push(step(['write_file', { path: 'code.txt', content: 'x' }]), step(['save_to', { path: 'code.txt', place: 'desktop' }])); const job = say('Make a text file code.txt and put it on my Desktop'); job.catch(() => {});
    await vi.waitFor(() => expect(pending()).toHaveLength(1), 4000); expect((await say('No, I meant a barcode')).reply).toBe('Okay, I tell the job.'); expect(against).not.toHaveBeenCalled();
    let saw = ''; w.stub.state.agentScript.push((b) => { saw = JSON.stringify(b.messages); return finish('code.txt is on your Desktop.'); }); await answer(); await job; expect(saw).toContain('No, I meant a barcode');
  });
});

describe('true sentences about what was really kept stay (chat-4)', () => {
  beforeEach(async () => { await make({}, { JOBS: 'true' }); });
  it('a reminder', async () => {
    expect((await say('remind me tomorrow at 17:00 to call Ravi')).reply).toMatch(/call Ravi/i);
    for (const [q, a] of [['thanks', "You're welcome! I will remind you at 17:00."], ['Is my reminder set?', 'Yes, your reminder is set for 17:00.']]) { w.stub.state.chatScript.push(a); const r = await say(q); expect(r.reply).toBe(a); expect((await messages()).at(-1).meta?.flags?.corrected).toBeFalsy(); }
  });
  it('a planned wish', async () => { expect((await say('tomorrow at 9 open WhatsApp')).reply).toMatch(/^Planned/); const a = 'You are welcome! It is scheduled for tomorrow at 9.'; w.stub.state.chatScript.push(a); expect((await say('thanks')).reply).toBe(a); });
  it('a fact he told in this chat', async () => { await say('remember that I park on level 2'); const a = 'Yes, I noted that you park on level 2.'; w.stub.state.chatScript.push(a); expect((await say('Did you note where I park?')).reply).toBe(a); });
  it('and without them it is still put right', async () => { w.stub.state.chatScript.push('I have set a reminder for 17:00.', 'I have set a reminder for 17:00.'); expect((await say('thanks')).reply).not.toMatch(/have set a reminder/); });
});

describe('one time, or again and again (chat-5)', () => {
  it.each(['Remind me tomorrow at 9 to send the weekly report', 'Remind me at 5 to join the daily standup', 'Remind me on Friday at 4 to submit the monthly expenses', 'remind me tonight to check the hourly rate', 'remind me at 8 to read the daily news'])('%s: once', (t) => expect(findAgain(t)).toBeNull());
  it.each([['remind me daily at 7:15 am to stretch', '15 7 * * *'], ['daily at 9 tell me the news', '0 9 * * *'], ['tell me the news daily', '0 9 * * *'], ['remind me weekly to water the plants', '0 9 * * 1'], ['send me the news at 8 daily', '0 8 * * *'], ['remind me monthly to pay the rent', '0 9 1 * *'],
    ['remind me hourly to drink water', '0 * * * *'], ['every week on Friday at 5 send me the news', '0 5 * * 5'], ['every month on the 15th at 10 remind me to pay the rent', '0 10 15 * *'], ['remind me every week on Tuesday to call Ravi', '0 9 * * 2'], ['every day remind me to send the weekly report', '0 9 * * *']])('%s: %s', (t, cron) => expect(findAgain(t)?.cron).toBe(cron));
  it('the label says which day, and the words of the wish stay', () => {
    expect(findAgain('every week on Friday at 5 send me the news')).toEqual({ cron: '0 5 * * 5', label: 'every Friday at 05:00', rest: 'send me the news' });
    expect(findAgain('every month on the 15th at 10 remind me to pay the rent')).toEqual({ cron: '0 10 15 * *', label: 'on the 15th of every month at 10:00', rest: 'remind me to pay the rent' });
    expect(findAgain('every day remind me to send the weekly report').rest).toBe('remind me to send the weekly report');
  });
});

describe('what counts as done (chat-6)', () => {
  const open = (wish, did) => openPoints(doneMeans(wish, null), { did });
  it.each(['Sort these numbers: 5, 3, 9', 'Remove the duplicates from this list: a, a, b', 'Merge these two lists: a,b and c,d', 'Format this JSON: {"a":1}', 'Update me on the election', 'Sort my downloads by size and tell me the top three', 'Add these numbers: 4, 5 and 6', 'Order these cities by size: Pune, Delhi, Surat', 'Clean up this text: helo wrld'])(
    '%s: a tool that found or worked something out is enough', (t) => { expect(open(t, ['run_shell', 'web_search'])).toEqual([]); expect(open(t, [])).toHaveLength(1); });
  it.each([['Lock the door', ['web_search']], ['Pay Kiran 200 rupees', ['run_shell']], ['Delete the old logs', ['look_in_folder']], ['Send this to Ravi: I am late', ['run_shell']], ['Update my drivers', ['web_search']], ['Remove the app VLC', ['run_shell']], ['Rename my photos by date', ['look_in_folder']]])('%s: looking is not enough', (t, did) => expect(open(t, did)).toHaveLength(1));
});

describe('a word in a sentence is no order (chat-7)', () => {
  beforeEach(async () => { await make(); w.stub.state.door = 'control'; }); afterAll(() => { w.stub.state.door = undefined; });
  onWindows('"undo" somewhere in it undoes nothing', async () => {
    w.stub.state.agentScript.push(step(['write_file', { path: 'a.txt', content: 'new' }]), step(['save_to', { path: 'a.txt', place: 'desktop' }]), finish('a.txt is on your Desktop.')); const r = await say('Make a text file a.txt and put it on my Desktop'); expect(r.reply).toMatch(/a\.txt/); const file = path.join(desk, 'a.txt'); expect(fs.existsSync(file)).toBe(true);
    for (const t of ['I pressed undo in Word and lost my text', 'never undo my changes again please', 'the undo button in my app does nothing']) { await say(t); expect(fs.existsSync(file), t).toBe(true); }
    expect(w.app.locals.undo.info(r.done.runId).state).toBe('done'); expect((await say('undo')).reply).toMatch(/^Undone/); expect(fs.existsSync(file)).toBe(false);
  });
  it('an unclear sentence stops no job, a clear one does', async () => {
    w.app.locals.control.apply({ id: 'desk', level: 1 }); w.stub.state.agentScript.push(step(['write_file', { path: 'a.txt', content: 'x' }]), step(['save_to', { path: 'a.txt', place: 'desktop' }])); const job = say('Make a text file a.txt and put it on my Desktop'); job.catch(() => {});
    await vi.waitFor(() => expect(pending()).toHaveLength(1), 4000); await say('my cousin and that thing with the garden again'); expect(pending()).toHaveLength(1);
    expect((await say('stop working on that')).reply).toBe('Stopped.'); expect((await job).reply).toMatch(/^Stopped/);
  });
});

describe('a question of his that has no answer yet (chat-8)', () => {
  const outside = async () => { await make({ omniKey: 'k' }); await w.brain({ cloud: true, mode: 'free' }); };
  onWindows('while the job on his file runs, it is no part of what a brain outside sees', async () => {
    await outside(); fs.writeFileSync(path.join(desk, 'divorce.docx'), 'x'); let go; w.stub.state.agentScript.push(() => new Promise((r) => { go = r; }));
    const job = say('What does my divorce.docx say about the flat?'); job.catch(() => {}); await vi.waitFor(async () => expect((await w.get(`/api/chats/${chat}`)).body.jobs).toHaveLength(1), 4000); w.sent.length = 0;
    const r = await say('Why is the sky blue?'); expect(r.reply).toBeTruthy(); expect(w.sent.length).toBeGreaterThan(0); expect(w.sent.join('\n')).not.toMatch(/divorce/i);
    await say('stop'); go?.(finish('x')); await job;
  });
  it('and also not for good when the answer never came', async () => {
    await outside(); w.app.locals.chatStore.addUserMessage(chat, 'What does my divorce.docx say about the flat?'); w.sent.length = 0;
    await say('Why is the sky blue?'); expect(w.sent.length).toBeGreaterThan(0); expect(w.sent.join('\n')).not.toMatch(/divorce/i);
  });
});

describe('planned wishes (chat-9, chat-11)', () => {
  const rowOf = (id) => w.app.locals.jobs.get(id);
  beforeEach(async () => { await make({}, { JOBS: 'true', DEFAULT_JOBS: 'false' }); });
  const WISH = 'Make a text file a.txt and put it on my Desktop';
  it('the PC stopped while it ran: a wish for one time is not done a second time, and he reads why', async () => {
    const { jobs, db } = w.app.locals; const j = jobs.enqueue('wish', { text: WISH, chatId: chat }, { runAt: new Date(Date.now() + 3600e3).toISOString(), maxAttempts: 1 });
    w.app.locals.chatStore.addUserMessage(chat, WISH, { planned: true }); db.run("UPDATE jobs SET status = 'running', attempts = 1 WHERE id = ?", j.id); jobs.recover();
    expect(rowOf(j.id)).toMatchObject({ status: 'failed' }); expect(rowOf(j.id).lastError).toMatch(/stopped while/i); expect((await messages()).at(-1)).toMatchObject({ role: 'assistant', content: expect.stringMatching(/broke off/i) }); expect(await messages()).toHaveLength(2);
  });
  it('one that repeats goes on at its next time', () => {
    const { jobs, db } = w.app.locals; const j = jobs.enqueue('wish', { text: WISH, chatId: chat }, { cron: '0 8 * * *', maxAttempts: 1 }); db.run("UPDATE jobs SET status = 'running', attempts = 1, run_at = ? WHERE id = ?", new Date(Date.now() - 60000).toISOString(), j.id); jobs.recover();
    expect(rowOf(j.id)).toMatchObject({ status: 'queued', attempts: 0 }); expect(Date.parse(rowOf(j.id).runAt)).toBeGreaterThan(Date.now());
  });
  it('he quits Jarvis while it runs: it is not called done', async () => {
    const { jobs } = w.app.locals; w.stub.state.agentScript.push('HANG'); const j = jobs.enqueue('wish', { text: WISH, chatId: chat }, { maxAttempts: 1 }); await vi.waitFor(() => expect(agentCalls()).toBeGreaterThan(0), 5000);
    await jobs.stop(); expect(rowOf(j.id).status).not.toBe('done'); expect((await messages()).filter((m) => m.role === 'user')).toHaveLength(1);
  });
  it('its chat was deleted: one new chat for all the next times', async () => {
    const { jobs, chatStore } = w.app.locals; const j = jobs.enqueue('wish', { text: WISH, chatId: chat }, { cron: '0 8 * * *', maxAttempts: 1 }); chatStore.remove(chat); const before = chatStore.list().length;
    for (const k of [1, 2]) { w.stub.state.agentScript.push(finish(`Round ${k}.`, { status: 'blocked' })); const at = rowOf(j.id).lastRunAt; jobs.runNow(j.id); await vi.waitFor(() => { expect(rowOf(j.id).lastRunAt).not.toBe(at); expect(rowOf(j.id).running).toBe(false); }, 8000); }
    expect(chatStore.list().length).toBe(before + 1); const id = rowOf(j.id).payload.chatId; expect(id).not.toBe(chat); expect((await messages(id)).filter((m) => m.role === 'assistant')).toHaveLength(2);
  });
});

describe('the files he gets when the brain forgot to hand them over (page-6)', () => {
  const run = async (names, given = []) => {
    const ws = fs.mkdtempSync(path.join(w.base, 'ws-')); const to = fs.mkdtempSync(path.join(w.base, 'desk-')); for (const x of names) fs.writeFileSync(path.join(ws, x), `text of ${x}`);
    const done = { id: 'r1', status: 'finished', steps: [{ kind: 'final', result_json: JSON.stringify({ finishStatus: 'done', summary: 'Done.', workspace: ws, changedFiles: names }) }] };
    const runs = { start: () => ({ runId: 'r1' }), subscribe: (_id, _f, end) => end(), get: () => done, cancel() {}, maySave: async () => 'allow' };
    const r = await createDoJob({ runs, knownFolders: { get: async () => ({ desktop: to }) } })({ message: 'summarise this as a Word file and put it on my Desktop', place: 'desktop', given }); return r.saved.map((s) => s.name);
  };
  const work = ['notes.md', 'text.md', 'slides.md', 'data.json', 'changes.json', 'questions.json', ...Array.from({ length: 9 }, (_, i) => `part_0${i + 1}.txt`)];
  it('the result, not the working files of a skill', async () => { expect(await run([...work, 'Summary.docx'])).toEqual(['Summary.docx']); });
  it('but a file of such a name when there is nothing else', async () => { expect(await run(['notes.md'])).toEqual(['notes.md']); });
});
