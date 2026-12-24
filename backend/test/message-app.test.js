// MASTER I 2.2 and 3.6: "Tell Amma on WhatsApp that ...", from his words to the message, through the real chat route with a made-up chat app. (Using apps exists on Windows only.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINISH, toolCall, world } from './control/world.js';
import { createHost, TEMPLATES } from '../src/sandbox/host.js';
import { chatApp } from './madeUpChat.js';

const win = process.platform === 'win32';
describe.runIf(win)('a message from the chat', () => {
  let w; let app; let chats; let chat; let opened; let program;
  // his mail program and his browser are made up too: what they would open is only written down
  const windows = async (script, env) => { if (script === TEMPLATES.open_path) opened.push(env.JARVIS_TARGET); if (script === TEMPLATES.copy_files) chats.clip = JSON.parse(env.JARVIS_FILES); return script === TEMPLATES.mail_program ? { with: program } : script === TEMPLATES.list_windows ? { windows: [] } : {}; };
  const host = createHost({ run: windows, platform: () => true, blockedDomains: ['mybank.example'] });
  const start = async (options = {}) => { chats = chatApp(options); opened = []; program = 'Outlook.URL.mailto.15'; const hands = { ...chats.hands, onStop() {}, running: () => true, close() {} }; app = w.make({ omniKey: '', boxFor: () => null, hands, host, message: { pause: () => Promise.resolve() }, mail: { pause: () => Promise.resolve(), seconds: 1 }, notify: async () => ({ ok: true, method: 'test' }) }, { JOBS: 'true', DEFAULT_JOBS: 'false' }); await w.serious(); chat = await w.newChat(); };
  // does it (says something to him), answers every card with yes or no, and gives back what he reads and which cards came
  const answering = async (done, yes) => {
    const cards = []; let over = false; done.finally(() => { over = true; }).catch(() => {});
    while (!over) { const [card] = app.locals.runs.pendingApprovals(); if (card && !cards.some((c) => c.approvalId === card.approvalId)) { cards.push({ ...card, touched: chats.log.filter(([op]) => op !== 'end').length }); await w.post(`/api/runs/${card.runId}/approve`, { approvalId: card.approvalId, decision: yes ? 'allow' : 'deny' }); } await new Promise((r) => { setTimeout(r, 15); }); }
    return { r: await done, cards };
  };
  const say = async (message, yes = true) => { const { r, cards } = await answering(w.chat(chat, message), yes); const of = (n) => r.events.filter((e) => e.event === n).map((e) => e.data); return { reply: of('replace').at(-1)?.text ?? of('token').map((d) => d.t).join(''), cards }; };
  beforeAll(async () => { w = await world('message'); }, 30000); afterAll(async () => { await w.close(); }); beforeEach(async () => { await start(); });

  it('one card with the name of the app and the exact words; yes sends it, no brain is asked', async () => {
    const r = await say('Send a WhatsApp message to amma saying I will be 10 minutes late'); expect(r.cards.map((c) => c.question)).toEqual(['Send “I will be 10 minutes late” to Amma ❤?']); expect(r.cards[0].card.details).toContain('To: Amma ❤ (WhatsApp)');
    expect(r.reply).toBe('Sent to Amma ❤ in WhatsApp: “I will be 10 minutes late”'); expect(chats.chats['Amma ❤']).toEqual(['I will be 10 minutes late']); expect(w.stub.requests.filter((q) => q.path === '/api/chat')).toEqual([]);
  });
  it('No: nothing is sent, and nothing is left in his app', async () => { const r = await say('Tell Appa that I got the marks card', false); expect(r.cards).toHaveLength(1); expect(r.reply).toBe('OK, nothing was sent.'); expect(Object.values(chats.chats).flat()).toEqual([]); expect(chats.drafts).toEqual({}); expect(chats.query).toBe(''); expect(chats.open).toBe('Rohan'); });
  it('nobody has that name: no card, one plain sentence', async () => { const r = await say('Text Meghana that the lab is at 5'); expect(r.cards).toEqual([]); expect(r.reply).toBe('I do not see “Meghana” in WhatsApp. Say the name as it stands there.'); });
  it('with everything on "ask" it is still one card; with "use my apps" off nothing is touched', async () => {
    app.locals.control.apply({ dial: 'balanced' }); let r = await say('Send hi to Appa'); expect(r.cards).toHaveLength(1); expect(r.reply).toBe('Sent to Appa in WhatsApp: “Hi”');
    // (the app is touched only after the yes, and a name that only has a heart more is no second question)
    chats.log.length = 0; r = await say('Send ok to amma'); expect(r.cards[0].touched).toBe(0); expect(r.cards.map((c) => c.question)).toEqual(['Send “Ok” to amma?']); expect(r.reply).toBe('Sent to Amma ❤ in WhatsApp: “Ok”'); 
    r = await say('Send ok to amma', false); expect(r.cards).toHaveLength(1); chats.log.length = 0; r = await say('Send ok to appa', false); expect(r.reply).toBe('OK, nothing was sent.'); expect(chats.log.filter(([op]) => op !== 'end')).toEqual([]);
    app.locals.control.apply({ id: 'hand', level: 0 }); chats.log.length = 0; r = await say('Send hi to Appa'); expect(r.cards).toEqual([]); expect(r.reply).toMatch(/^I am not allowed to do that: .*switched off/); expect(chats.log.filter(([op]) => op !== 'end')).toEqual([]);
  });
  it('what needs new words is written by a brain, and still asked with the words that go out', async () => {
    w.stub.state.agentScript.push({ tool_calls: [toolCall('finish', { ...FINISH, summary: 'I asked Rohan.' })] }, { tool_calls: [toolCall('send_message', { to: 'Rohan', text: 'Can you come at 5?', app: 'WhatsApp' })] }, { tool_calls: [toolCall('finish', { ...FINISH, summary: 'I asked Rohan on WhatsApp: “Can you come at 5?”' })] });
    const r = await say('Ask Rohan on WhatsApp if he can come at 5'); expect(r.cards.map((c) => c.question)).toEqual(['Send “Can you come at 5?” to Rohan?']); expect(chats.chats.Rohan).toEqual(['Can you come at 5?']); expect(r.reply).toBe('I asked Rohan on WhatsApp: “Can you come at 5?”');
  });
  it('planned for every morning: each time one card, each time his answer counts; no brain is asked', async () => {
    const plan = await say('Every morning at 8 send good morning to Amma'); expect(plan.cards).toEqual([]); expect(chats.log.filter(([op]) => op !== 'end')).toEqual([]); const job = app.locals.jobs.list().find((j) => j.type === 'wish'); expect(job.cron).toBe('0 8 * * *');
    const answers = () => app.locals.chatStore.load(chat).messages.filter((m) => m.role === 'assistant').map((m) => m.content); const run = async () => { const n = answers().length; app.locals.jobs.runNow(job.id); await vi.waitFor(() => expect(answers().length).toBe(n + 1), 8000); await vi.waitFor(() => expect(app.locals.jobs.get(job.id).status).toBe('queued'), 4000); };
    let due = await answering(run(), true); expect(due.cards.map((c) => c.question)).toEqual(['Send “Good morning” to Amma ❤?']); expect(chats.chats['Amma ❤']).toEqual(['Good morning']);
    due = await answering(run(), false); expect(due.cards).toHaveLength(1); expect(chats.chats['Amma ❤']).toEqual(['Good morning']); expect(answers().slice(-2)).toEqual(['Sent to Amma ❤ in WhatsApp: “Good morning”', 'OK, nothing was sent.']);
    expect(w.stub.requests.filter((q) => q.path === '/api/chat' && !JSON.stringify(q.body).includes('has ended. Write down what happened'))).toEqual([]); // (that one is the diary of the job in the test before)
  });
  it('a mail: one card with the address and the words; what could not be checked is not called sent; no brain is asked', async () => {
    const r = await say('Send an email to rohan@example.com saying I will be late tomorrow'); expect(r.cards).toHaveLength(1); expect(r.cards[0].question).toBe('Send the mail “I will be late…” to rohan@example.com?'); expect(r.cards[0].card.details).toContain('rohan@example.com'); expect(r.cards[0].card.details).toContain('I will be late tomorrow');
    expect(opened).toEqual(['mailto:rohan@example.com?subject=I%20will%20be%20late%20tomorrow&body=I%20will%20be%20late%20tomorrow']); expect(r.reply).toBe('The mail to rohan@example.com is not sent yet: it stands open in your mail program. Look at it and press Send.'); expect(w.stub.requests.filter((q) => q.path === '/api/chat' && !JSON.stringify(q.body).includes('An agent run'))).toEqual([]); // (the diary of the job before may still come)
    opened.length = 0; const no = await say('Send an email to rohan@example.com saying I will be late tomorrow', false); expect(no.reply).toBe('OK, nothing was sent.'); expect(opened).toEqual([]);
  });
  it('signing in: the page opens, he hears that he types the password; a bank stays closed; Offline asks nothing twice', async () => {
    let r = await say('Log me in to GitHub'); expect(opened).toEqual(['https://github.com/login']); expect(r.reply).toBe('The sign-in page of github.com is open in your browser. You type the password: I never do, and I do not look.'); expect(r.cards.length).toBeLessThan(2);
    opened.length = 0; r = await say('Log in to paypal.com'); expect(opened).toEqual([]); expect(r.reply).not.toMatch(/is open/);
    await w.brain({ mode: 'offline' }); r = await say('Send an email to rohan@example.com saying I will be late'); expect(r.cards).toHaveLength(1); expect(opened).toHaveLength(1);
  });
  it('a file with a message, asked for by a brain: one card that names it; the clipboard switched off: it stays here', async () => {
    const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-send-'))); const file = path.join(dir, 'report.pdf'); fs.writeFileSync(file, 'x');
    try {
      const script = () => w.stub.state.agentScript.push({ tool_calls: [toolCall('send_message', { to: 'Rohan', files: [file] })] }, { tool_calls: [toolCall('finish', { ...FINISH, summary: 'Rohan has report.pdf now.' })] });
      script(); let r = await say(`Send ${file} to Rohan on WhatsApp`); expect(r.cards.map((c) => c.question)).toEqual([expect.stringMatching(/report\.pdf.*Rohan\?$/)]); expect(chats.chats.Rohan).toEqual(['report.pdf']);
      app.locals.control.apply({ id: 'clip', level: 0 }); chats.chats.Rohan.length = 0; w.stub.state.agentScript.length = 0; script(); r = await say(`Send ${file} to Rohan on WhatsApp`); expect(chats.chats.Rohan).toEqual([]); expect(r.reply).not.toMatch(/has report\.pdf now/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
