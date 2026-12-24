// "Tell Amma on WhatsApp that I'll be late": who, which words, which app, read by code. What needs new words goes to a brain.
import { describe, expect, it } from 'vitest';
import { createMessageWishes, parseSend } from '../src/chat/message-wish.js';

describe('read by code', () => {
  it.each([
    ['Send a WhatsApp message to Amma saying I will be 10 minutes late', 'Amma', 'I will be 10 minutes late', 'WhatsApp'], ['send a message to amma on whatsapp saying i\'ll be late.', 'amma', 'I\'ll be late', 'WhatsApp'], ['Send Amma a message that I reached home', 'Amma', 'I reached home', null],
    ['Text Rohan that the lab is at 5', 'Rohan', 'The lab is at 5', null], ['Message Rohan BCA: bring the ESP32 tomorrow', 'Rohan BCA', 'Bring the ESP32 tomorrow', null], ['WhatsApp Amma: reached home', 'Amma', 'Reached home', 'x'], ['Tell Amma on WhatsApp that I\'ll be late', 'Amma', 'I\'ll be late', 'WhatsApp'],
    ['Tell Appa that I got the marks card', 'Appa', 'I got the marks card', null], ['Send "Happy birthday, Asha!" to Asha on Telegram', 'Asha', 'Happy birthday, Asha!', 'Telegram'], ['send hi to amma', 'amma', 'Hi', null], ['Send good morning to BCA second year on WhatsApp', 'BCA second year', 'Good morning', 'WhatsApp'],
    ['text amma i\'m late', 'amma', 'I\'m late', null], ['Can you please send a message to my sister saying call me?', 'sister', 'Call me', null], ['write a message to Meghana on signal: the meeting moved to 6', 'Meghana', 'The meeting moved to 6', 'Signal'], ['Tell Rohan that they cancelled the class on WhatsApp', 'Rohan', 'They cancelled the class', 'WhatsApp'],
    ['Message Prof. Nayak on WhatsApp: the synopsis is ready', 'Prof. Nayak', 'The synopsis is ready', 'WhatsApp'], ['ಅಮ್ಮ', null],
  ])('%s', (said, to, text, app) => { const r = parseSend(said); if (!to) return expect(r).toBeNull(); expect(r?.to).toBe(to); expect(r.text.replace(/\?$/, '')).toBe(text); if (app !== 'x') expect(r.app).toBe(app); return undefined; });
  it.each([
    'Send the report to Rohan', 'Ask Rohan if he can come at 5', 'Tell Amma that she should call me', 'Tell me that story again', 'Tell me a joke', 'Send an email to anna@example.com saying hello', 'Write a letter to the principal saying I need leave', 'Write a message to my landlord about the broken tap', 'Send 500 rupees to Ravi', 'Text me the summary', 'Tell Jarvis to stop', 'Write a Python script that sends a message to Slack',
    'Write a function to say hello', 'Message queue: how does it work', 'What did Amma say on WhatsApp?', 'Tell him that I am late', 'Say hello', 'Write a text about solar energy', 'Send this file to Amma on WhatsApp', 'Type a note that lists my tasks', 'Tell everyone that the class is off', 'Write a note: buy milk', 'Text to speech: read this',
  ])('left alone: %s', (said) => expect(parseSend(said)).toBeNull());
});

describe('the answer says what happened', () => {
  const say = async (r, message = 'Send hi to Amma') => { const calls = []; const work = createMessageWishes({ runs: { runTool: async (c) => { calls.push(c); return r; } } })(message); return { ...(await work({ chatId: 'c' })), calls }; };
  it.each([
    [{ ok: true, runId: 'r', result: { sent: true, seen: true, to: 'Amma ❤', app: 'WhatsApp' } }, 'Sent to Amma ❤ in WhatsApp: “Hi”'], [{ ok: true, runId: 'r', result: { sent: true, seen: false, to: 'Amma ❤', app: 'WhatsApp' } }, 'I pressed Send in the chat with Amma ❤, but I do not see the message there. Look in WhatsApp before you send it again.'],
    [{ ok: false, decision: 'rejected', result: {} }, 'OK, nothing was sent.'], [{ ok: false, decision: 'allow', result: { error: { code: 'NOT_FOUND', message: 'I do not see “Amma” in WhatsApp. Say the name as it stands there.' } } }, 'I do not see “Amma” in WhatsApp. Say the name as it stands there.'],
  ])('%j', async (r, reply) => { const s = await say(r); expect(s.reply).toBe(reply); expect(s.calls[0]).toMatchObject({ name: 'send_message', args: { to: 'Amma', text: 'Hi' }, asked: true }); });
});
