// MASTER I 2.2 and 3.6: "Tell Amma on WhatsApp that ...", from his words to the message, through the real chat route with a made-up chat app. (Using apps exists on Windows only.)
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FINISH, toolCall, world } from './control/world.js';
import { chatApp } from './madeUpChat.js';

const win = process.platform === 'win32';
describe.runIf(win)('a message from the chat', () => {
  let w; let app; let chats; let chat;
  const start = async (options = {}) => { chats = chatApp(options); const hands = { ...chats.hands, onStop() {}, running: () => true, close() {} }; app = w.make({ omniKey: '', boxFor: () => null, hands, message: { pause: () => Promise.resolve() } }); await w.serious(); chat = await w.newChat(); };
  // says it, answers every card with yes or no, and gives back what he reads and which cards came
  const say = async (message, yes = true) => {
    const cards = []; const done = w.chat(chat, message); let over = false; done.finally(() => { over = true; }).catch(() => {});
    while (!over) { const [card] = app.locals.runs.pendingApprovals(); if (card && !cards.some((c) => c.approvalId === card.approvalId)) { cards.push({ ...card, touched: chats.log.filter(([op]) => op !== 'end').length }); await w.post(`/api/runs/${card.runId}/approve`, { approvalId: card.approvalId, decision: yes ? 'allow' : 'deny' }); } await new Promise((r) => { setTimeout(r, 15); }); }
    const r = await done; const of = (n) => r.events.filter((e) => e.event === n).map((e) => e.data); return { reply: of('replace').at(-1)?.text ?? of('token').map((d) => d.t).join(''), cards };
  };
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
});
