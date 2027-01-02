// MASTER I 3.1: words about Jarvis himself. How he answers is changed at once and stays; for his voice, his rights and his memory he says where it is set.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { world } from './control/world.js';
import { readAboutMe, withStyle } from '../src/chat/about-me.js';
import { route } from '../src/chat/router.js';
import { defaultProfile } from '../src/profile.js';
import { buildSystemPrompt } from '../src/llm/prompts/index.js';

const styled = {
  'Make your responses shorter.': 'short answers', 'Please keep your replies brief from now on': 'short answers', 'I prefer short answers': 'short answers', 'your answers are too long': 'short answers', 'always answer in short': 'short answers',
  'give me detailed answers from now on': 'detailed answers', 'explain everything in simple words from now on': 'simple words', "Don't use emojis": 'no emojis', 'stop using bullet points': 'whole sentences, no bullet points',
  'Speak in Hindi from now on.': 'in Hindi', 'Always answer in Kannada': 'in Kannada', 'Talk to me in Kannada please': 'in Kannada', 'keep your answers short and simple': 'short answers; simple words',
};
const told = {
  'Change your voice to a male one.': /Settings, Voice: press “Change voice”/, 'use another voice': /Settings, Voice/, 'talk slower': /cannot talk faster or slower/, 'read your answers aloud': /I read my answers aloud/, 'stop reading your answers aloud': /do not read them aloud/, 'turn off your voice': /do not read them aloud/, 'Stop listening to my microphone.': /microphone is off now/, 'turn on the mic': /Only your own click/,
  'Clear all my personal data.': /Settings, Memory/, 'forget everything about me': /Settings, Memory/, 'delete my chat history': /three dots beside a chat/, "Don't save my chat history.": /stay on this laptop/,
  'Disable your screen reading permissions.': /“Look at my screen” to Off/, 'stop looking at my screen': /“Look at my screen” to Off/, "don't look at my screen": /to Off/, 'never delete files': /“Delete files” to Never/, 'you are not allowed to open my apps': /“Open my apps” to Off/,
  "don't delete anything without asking me": /always needs your yes/, 'give yourself access to my files': /“Read folders anywhere on this PC”/, 'set control to tight': /press “Tight”/, 'change your permissions': /every line there/,
  'Update yourself to the latest version.': /do not update myself/, 'Reset all your settings to default.': /no reset for everything/, 'Increase your creativity level.': /no switch for that/,
};
const others = `Fix your code|Make your last answer shorter|Send your reply to Rohan|Change the voice of the main character to a male one|Increase the volume|Use a professional tone in the mail to my professor|Clear the recycle bin|Delete all my data in this folder|Clear my desktop|Turn off the wifi|Update Python to the latest version|Translate this to Hindi|Explain it in simple words|Answer in short: what is DNS?|Make the answers in this sheet shorter|Reset my password|Reset all settings in Word|Use simple words in the essay|Give me short answers to these questions|Change the file permissions so that you can edit it|Give me permission to access this folder|Don't open Chrome|Stop the video|Don't remember that|Make your summary a PDF|Undo your changes|Save your answer as a PDF|How do I change the voice in WhatsApp?|Delete the messages from Rohan|Make it shorter|Write long answers for question 3|What permissions do you have?|I prefer Python over Java|Never mind|Set a timer for tea|be careful|call me later|I will call you tomorrow|read the answers in key.pdf|close the browser|restart the PC|update Jarvis tomorrow with the new logo|Answer in Hindi|Write the report in English`.split('|');

describe('reading it', () => {
  it.each(Object.entries(styled))('%s', (text, style) => { expect(readAboutMe(text).styles.map((s) => s.text).join('; ')).toBe(style); expect(route(text)).toMatchObject({ door: 'control', sure: true }); });
  it.each(Object.entries(told))('%s', (text, words) => { expect(readAboutMe(text).tell).toMatch(words); expect(route(text)).toMatchObject({ door: 'control', sure: true }); });
  it('leaves everything else alone: his files, his texts, one single answer', () => { expect(others.filter((t) => readAboutMe(t))).toEqual([]); });
  it('a new wish takes the place of the old one of its kind; what he typed by hand stays', () => {
    let style = defaultProfile().style; for (const t of ['make your answers shorter', 'talk to me in Kannada']) style = readAboutMe(t).styles.reduce(withStyle, style);
    expect(style).toBe('short answers; in Kannada');
    expect(readAboutMe('give me detailed answers from now on').styles.reduce(withStyle, style)).toBe('in Kannada; detailed answers');
    expect(readAboutMe('no emojis').styles.reduce(withStyle, 'like a pirate')).toBe('like a pirate; no emojis');
  });
  it('takes no time, also for a long text', () => { const t = performance.now(); for (let i = 0; i < 200; i += 1) for (const x of [...others, 'stop '.repeat(27), 'your '.repeat(27), 'make your answers '.repeat(7)]) readAboutMe(x); expect((performance.now() - t) / (200 * others.length)).toBeLessThan(1); });
});

it('the prompt: a line only when he asked for something; a spoken answer stays in a language the voice can speak', () => {
  const now = new Date('2026-12-24T09:00:00Z'); const p = { ...defaultProfile(), name: 'Chandan', timezone: 'Asia/Kolkata' };
  const plain = buildSystemPrompt(p, now); const styledPrompt = buildSystemPrompt({ ...p, style: 'short answers; in Kannada' }, now);
  expect(plain).not.toMatch(/wants every answer/); expect(styledPrompt).toContain('Chandan wants every answer like this: short answers; in Kannada.');
  expect(styledPrompt.startsWith(plain.slice(0, plain.indexOf('Tone: ')))).toBe(true); // the start stays the same, so the model server need not read it again
  expect(buildSystemPrompt({ ...p, style: 'short answers; in Kannada' }, now, { voice: true })).toContain('like this: short answers.');
  expect(buildSystemPrompt({ ...p, style: 'in Kannada' }, now, { voice: true })).not.toMatch(/wants every answer/);
});

describe('in the chat', () => {
  let w; let app;
  beforeAll(async () => { w = await world('about-me'); app = w.make({}, {}); });
  afterAll(() => w.close());
  const say = async (chat, message) => { const r = await w.chat(chat, message); expect(r.error).toBeFalsy(); return r.events.filter((e) => e.event === 'token').map((e) => e.data.t).join(''); };
  it('is done at once, holds in every chat, and can be taken back; no brain is asked and no job starts', async () => {
    const chat = await w.newChat(); await w.serious();
    expect(await say(chat, 'Make your answers shorter')).toBe('Okay, from now on: short answers. “Answer as before” takes it back.');
    expect((await w.get('/api/profile')).body.style).toBe('short answers');
    expect(w.stub.requests.filter((r) => r.path === '/api/chat')).toEqual([]); expect(app.locals.runs.list({ limit: 5 })).toHaveLength(0);
    const other = await w.newChat(); w.stub.state.chatScript.push('Blue light is scattered most.');
    expect(await say(other, 'Why is the sky blue?')).toContain('scattered');
    const asked = w.stub.requests.filter((r) => r.path === '/api/chat').map((r) => r.body.messages.map((m) => m.content).join('\n')).find((t) => t.includes('Why is the sky blue?'));
    expect(asked).toContain('wants every answer like this: short answers.');
    expect(await say(chat, 'Answer as before')).toBe('Okay, I answer as before.'); expect((await w.get('/api/profile')).body.style).toBe(defaultProfile().style);
  });
  it('his rights are never changed by words', async () => {
    const chat = await w.newChat(); const before = (await w.get('/api/control')).body;
    for (const t of ['stop looking at my screen', 'set control to free', 'give yourself access to my files']) expect(await say(chat, t)).toMatch(/^Only your own click changes what I may do\./);
    expect((await w.get('/api/control')).body).toEqual(before);
  });
});
