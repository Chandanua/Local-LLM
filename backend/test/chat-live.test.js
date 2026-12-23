// MASTER I 3.1: while a job runs, a new message is a note for that job, a new job in the queue, or "stop"; a quick question is answered between two steps.
// A job does not depend on the window that started it.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isNote } from '../src/chat/note.js';
import { createKnownFolders } from '../src/sandbox/known-folders.js';
import { FINISH, fs, http, path, toolCall, TOKEN, world } from './control/world.js';

describe('is it about the job that runs?', () => {
  it.each(['make it blue', 'also add a logo', 'Use red instead', 'no, in Hindi please', 'and put the date at the top', 'the title should be bigger', 'without the chart', 'actually call it menu.txt', 'not so long please', 'please use my name in it', 'change the colour to green', 'wait, only three pages'])('%s: a note', (t) => { expect(isNote(t)).toBe(true); });
  it.each(['Make a QR code maker', 'What is the capital of France?', 'Open WhatsApp', 'stop', 'why is the sky blue?', 'Create an Excel sheet for my budget', 'thanks', 'how long will it take?', 'What does it do?', 'tell me a joke', 'and what is 5 plus 5?', 'also open WhatsApp', 'Make a text file two.txt and put it on my Desktop', 'write a text file about cats', 'and then make a website for my shop'])('%s: not a note', (t) => { expect(isNote(t)).toBe(false); });
});

let w; let desktop; let told; let chat; let opened;
const step = (...list) => ({ tool_calls: list.map(([name, args]) => toolCall(name, args)) });
const reply = (res) => { const of = (n) => res.events.filter((e) => e.event === n).map((e) => e.data); return of('replace').at(-1)?.text ?? of('token').map((d) => d.t).join(''); };
const say = async (message) => { const r = await w.chat(chat, message); return { ...r, reply: reply(r) }; };
const pending = () => w.app.locals.runs.pendingApprovals();
const messages = async () => (await w.get(`/api/chats/${chat}`)).body.messages;
// a job that has written its file and waits for his Yes to save it
const waiting = (name) => { w.stub.state.agentScript.push(step(['write_file', { path: name, content: 'hi\n' }]), step(['save_to', { path: name, place: 'desktop' }])); };
const yes = async (n = 0) => { const p = pending()[n]; const r = await w.post(`/api/runs/${p.runId}/approve`, { approvalId: p.approvalId ?? p.id, decision: 'allow' }); expect(r.status).toBe(200); };
beforeAll(async () => { for (const f of ['log', 'warn', 'error']) vi.spyOn(console, f).mockImplementation(() => {}); w = await world('live'); desktop = path.join(w.base, 'Desktop'); });
afterAll(async () => { await w.close(); vi.restoreAllMocks(); });
beforeEach(async () => {
  fs.rmSync(desktop, { recursive: true, force: true }); fs.mkdirSync(desktop); told = []; opened = [];
  const host = { appNames: () => [], canOpenApps: () => true, checkTarget: () => ({}), checkApp: () => ({}), resolveApp: async (name) => ({ source: 'start', name }), openApp: async ({ name }) => { opened.push(name); return { opened: true, name, title: name, ms: 1 }; } };
  w.make({ omniKey: '', host, boxFor: () => null, notify: async (n) => { told.push(n); return { ok: true }; }, knownFolders: createKnownFolders({ env: { DESKTOP_DIR: desktop } }) });
  w.app.locals.control.apply({ id: 'desk', level: 1 });
  await w.as((await import('supertest')).default(w.app).put('/api/settings/character')).send({ level: 'serious' });
  // (at night "Job finished" waits for the morning: these tests have to pass at any time of the day)
  expect((await w.as((await import('supertest')).default(w.app).put('/api/settings/notifications')).send({ quietHours: { enabled: false } })).status).toBe(200);
  chat = await w.newChat();
});

describe('while a job runs', () => {
  const start = async (name = 'one.txt') => { waiting(name); const job = say(`Make a text file ${name} and put it on my Desktop`); job.catch(() => {}); await vi.waitFor(() => expect(pending()).toHaveLength(1), 4000); return { job }; };
  it('the page learns which run it is, and the chat lists it as long as it runs', async () => {
    const { job } = await start();
    const { body } = await w.get(`/api/chats/${chat}`);
    expect(body.jobs).toMatchObject([{ runId: pending()[0].runId, messageId: body.messages[0].id }]);
    w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }])); await yes();
    const r = await job; expect(r.events.find((e) => e.event === 'job').data.runId).toBe(r.done.runId);
    expect((await w.get(`/api/chats/${chat}`)).body.jobs).toEqual([]);
  });
  it('a quick question is answered at once, and an app opens at once', async () => {
    const { job } = await start();
    expect((await say('What is the capital of France?')).reply).toBe('stub reply');
    expect((await say('Open WhatsApp')).reply).toBe('WhatsApp is open.'); expect(opened).toEqual(['WhatsApp']);
    expect(pending()).toHaveLength(1);
    w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }])); await yes(); expect((await job).reply).toBe('one.txt is on your Desktop.');
  });
  it('a note reaches the job before its next step', async () => {
    const { job } = await start();
    expect((await say('also write the date into it')).reply).toBe('Okay, I tell the job.');
    let saw; w.stub.state.agentScript.push((body) => { saw = JSON.stringify(body.messages); return step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }]); });
    await yes(); await job;
    expect(saw).toContain('also write the date into it'); expect(w.app.locals.runs.list({ limit: 9 })).toHaveLength(1);
  });
  it('a note that comes while it finishes is not lost: "finish" waits until it was read', async () => {
    const { job } = await start(); const { runId } = pending()[0]; let steps = 0;
    w.stub.state.agentScript.push(() => { steps += 1; w.app.locals.runs.note(runId, 'make it blue'); return step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }]); },
      (body) => { steps += 1; expect(JSON.stringify(body.messages)).toContain('make it blue'); return step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }]); });
    await yes(); await job; expect(steps).toBe(2); expect(w.app.locals.runs.note(runId, 'too late')).toBe(false);
  });
  it('another wish waits in the queue and is done after it', async () => {
    const { job } = await start();
    const second = say('Make a text file two.txt and put it on my Desktop'); second.catch(() => {});
    await vi.waitFor(async () => expect((await w.get(`/api/chats/${chat}`)).body.jobs).toHaveLength(2), 3000);
    w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }])); waiting('two.txt'); await yes(); await job;
    await vi.waitFor(() => expect(pending()).toHaveLength(1), 4000);
    w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'two.txt is on your Desktop.' }])); await yes();
    const r = await second; expect(r.reply).toBe('two.txt is on your Desktop.');
    expect(r.events.filter((e) => e.event === 'phase').map((e) => e.data.text)).toContain('Waiting for another job to finish');
    expect(fs.readdirSync(desktop).sort()).toEqual(['one.txt', 'two.txt']);
  });
  it('a job in the queue stops at once, not when the one before it is done', async () => {
    const { job } = await start(); const second = say('Make a text file two.txt and put it on my Desktop'); second.catch(() => {});
    let two; await vi.waitFor(async () => { [, two] = (await w.get(`/api/chats/${chat}`)).body.jobs; expect(two).toBeTruthy(); }, 3000);
    await w.post(`/api/runs/${two.runId}/cancel`, {}); expect((await second).reply).toBe('Stopped. Nothing was saved.'); expect(pending()).toHaveLength(1);
    w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }])); await yes(); expect((await job).reply).toBe('one.txt is on your Desktop.');
  });
  it('"stop" ends the jobs of this chat, and both answers say so', async () => {
    const { job } = await start();
    expect((await say('stop')).reply).toBe('Stopped.'); expect((await job).reply).toBe('Stopped. Nothing was saved.'); expect(fs.readdirSync(desktop)).toEqual([]);
  });
  it('the window is closed: the job goes on, he gets a sign, and the answer is in the chat', async () => {
    const server = await new Promise((r) => { const s = w.app.listen(3994, '127.0.0.1', () => r(s)); });
    try {
      waiting('one.txt');
      const req = http.request({ port: 3994, host: '127.0.0.1', path: '/api/chat', method: 'POST', headers: { Host: 'localhost:3994', Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' } }, (res) => res.resume());
      req.on('error', () => {}); req.end(JSON.stringify({ chatId: chat, message: 'Make a text file and put it on my Desktop' }));
      await vi.waitFor(() => expect(pending()).toHaveLength(1), 4000);
      req.destroy(); await new Promise((r) => { setTimeout(r, 100); });
      expect(pending()).toHaveLength(1);
      w.stub.state.agentScript.push(step(['finish', { ...FINISH, summary: 'one.txt is on your Desktop.' }])); await yes();
      await vi.waitFor(async () => expect((await messages()).at(-1)).toMatchObject({ role: 'assistant', content: 'one.txt is on your Desktop.' }), 4000);
      expect(told.map((t) => t.title)).toEqual(['Job finished']); expect((await messages())[0].failed ?? false).toBe(false);
    } finally { server.closeAllConnections(); await new Promise((r) => { server.close(r); }); }
  });
  it('a deleted chat takes its jobs with it', async () => {
    const { job } = await start(); await w.as((await import('supertest')).default(w.app).delete(`/api/chats/${chat}`)); await job;
    expect(pending()).toHaveLength(0); expect(fs.readdirSync(desktop)).toEqual([]);
  });
});
