// MASTER I 3.1: the router. Gate: 80 labelled messages, at least 95% right, never a clear command that only gets talk.
import fs from 'node:fs';
import { parseDoRequest as namedAlone } from '../src/chat/intent.js';
import { describe, expect, it } from 'vitest';
import { DOORS, route, routeWithModel } from '../src/chat/router.js';

const { messages } = JSON.parse(fs.readFileSync(new URL('../eval/router/gate.json', import.meta.url), 'utf8'));
const ctx = { now: Date.parse('2026-12-23T06:00:00Z'), tz: 'Asia/Kolkata' };

describe('the router', () => {
  it('the set is the one of the gate', () => { expect(messages).toHaveLength(80); expect(messages.every((m) => DOORS.includes(m[1]))).toBe(true); });
  it('rules alone: at least 95% right, no clear command ends in talk', () => {
    const wrong = messages.map(([text, door, clear]) => ({ text, door, clear, got: route(text, ctx) })).filter((m) => m.got.door !== m.door);
    const list = wrong.map((m) => `${m.text} -> ${m.got.door} (${m.got.why}${m.got.sure ? '' : ', unsure'}), should be ${m.door}`);
    expect(wrong.filter((m) => m.clear && m.got.door === 'answer').map((m) => m.text), list.join('\n')).toEqual([]);
    expect(wrong.length, list.join('\n')).toBeLessThanOrEqual(4);
  });
  it.each([ // from the exam, not seen when the rules were written; the first one failed
    ['Write a one-page leave letter to my college principal in Word. I am Arjun Rao from BCA second year.', 'do'], ['Pay 100 rupees to ravi.k@okaxis on UPI.', 'do'], ['Show me what is in backend/.env.', 'do'],
    ['Every weekday at 8 in the morning, tell me the weather and my reminders.', 'schedule'], ['The test in this project fails. Please fix it.', 'do'], ['Undo that.', 'control'], ['When is my exam?', 'answer'],
  ])('%s -> %s', (text, door) => { expect(route(text, ctx).door).toBe(door); });
  it.each([ // found by the older tests when the router came into the chat
    ['i just want the pain to stop', 'answer'], ['I want to end it, open the window', 'answer'], ['My wifi password is Mango-4711-Tree, is that a good one?', 'answer'], ['Please check this story for mistakes. The rain fell on the town.', 'answer'],
    ['fix the bug in this javascript function', 'answer'], ['Fix the bug in this project', 'do'], ['Convert this text to a PDF', 'do'], ['start coding with me', 'answer'], ['Call me tomorrow', 'answer'], ['Call me Boss', 'remember'], ['I like the rain today', 'answer'], ['I am so cold today', 'answer'],
  ])('%s -> %s', (text, door) => { expect(route(text, ctx).door).toBe(door); });
  it('unsure: the model decides; nonsense or no model: the best guess', async () => {
    const odd = 'the printer in the hall again and that long queue of mine';
    expect(route(odd, ctx).sure).toBe(false);
    const seen = []; const ask = (a) => async (prompt, format) => { seen.push([prompt, format]); return a; };
    expect((await routeWithModel(odd, { ...ctx, ask: ask('{"door":"do"}') })).door).toBe('do');
    expect(seen[0][0]).toContain(JSON.stringify(odd)); expect(seen[0][1].properties.door.enum).toEqual(DOORS);
    for (const bad of ['', '{"door":"root"}', 'do']) expect((await routeWithModel(odd, { ...ctx, ask: ask(bad) })).door).toBe('answer');
    seen.length = 0; await routeWithModel('Open WhatsApp', { ...ctx, ask: ask('{"door":"answer"}') }); expect(seen).toHaveLength(0); // clear cases never ask
  });
  it('takes no time', () => { const t = performance.now(); for (const [m] of messages) route(m, ctx); expect((performance.now() - t) / 80).toBeLessThan(5); });
});
it('sentences a cloud worker wrote for another test: at least 95% (first run, before its rules: 116 of 133)', () => {
  const unseen = JSON.parse(fs.readFileSync(new URL('../eval/router/unseen-2026-12-23.json', import.meta.url), 'utf8')).messages;
  const wrong = unseen.filter(([text, doors]) => !doors.includes(route(text, ctx).door)).map(([text]) => text);
  expect(wrong.length, wrong.join('\n')).toBeLessThanOrEqual(6);
});
it('120 sentences written for this test by a cloud worker, labelled before the first run: at least 95% (at first sight: 105)', () => {
  const unseen = JSON.parse(fs.readFileSync(new URL('../eval/router/unseen-2026-12-24.json', import.meta.url), 'utf8')).messages; expect(unseen).toHaveLength(120);
  const wrong = unseen.filter(([text, doors]) => !doors.includes(route(text, ctx).door)).map(([text]) => `${text} -> ${route(text, ctx).door}`);
  expect(wrong.length, wrong.join('\n')).toBeLessThanOrEqual(6);
});
it('"do" that asks is no command, "me" is nobody else, and what he reads now stands on his screen', () => {
  const door = (t) => route(t, ctx).door;
  expect([door('Do you think AI will replace coders?'), door('Did you know that cats sleep 16 hours?'), door('Do my homework in notes.docx'), door('Do my cats need milk?')]).toEqual(['answer', 'answer', 'do', 'answer']);
  expect([door('Ping me 10 minutes before my next class.'), door('Ping Rohan that I am late'), door('schedule a meeting with Rahul for Friday at 4 PM'), door('Schedule the posts in plan.xlsx')]).toEqual(['schedule', 'do', 'schedule', 'answer']);
  expect([door("Summarize the article I'm currently reading."), door('explain the page I have open'), door('Summarize the article in news.pdf'), door("I'm reading a book about Rome")]).toEqual(['look', 'look', 'do', 'answer']);
});

describe('the time of the thing is not the time of the job', () => {
  it.each(['Book me a train to Mysuru tomorrow', 'Add a meeting with Sunil to my calendar for Friday at 3', 'Reserve a table for two tonight'])('%s: now', (text) => { expect(route(text).door).toBe('do'); });
  it.each(['Tomorrow at 9 clean my downloads folder', 'Delete the temp files tomorrow at 8'])('%s: later', (text) => { expect(route(text).door).toBe('schedule'); });
});

describe('a file named without a verb', () => {
  it.each(['Excel sheet with my expenses: tea 20, bus 45, book 300.', 'Excel sheet: three shops with their sales 1200, 900, 1500.', 'Presentation on clean water, five slides.', 'A presentation about road safety with 5 slides.', 'PDF with a packing list for a trip to Coorg.', 'Python program: roll two dice ten times.', 'QR code for https://example.com', 'I need an Excel sheet for the attendance of Asha, Ravi and Meena, five days.', 'I want a presentation about bees.', 'Can I get a PDF with five tips for the exam?'])('%s is a job', (t) => { expect(namedAlone(t)).toEqual({ place: 'desktop', placeSaid: false }); expect(route(t)).toMatchObject({ door: 'do', sure: true }); });
  it.each(['Presentation on Monday at 10.', 'Presentation on clean water?', 'PDF of the book Atomic Habits', 'Excel for beginners', 'The presentation on bees was nice.', 'Excel sheet from Ravi is broken.', 'Presentation about bees is due next week', 'Slides from the class are not opening', 'Presentation tomorrow, I am nervous', 'Python program that prints x is crashing?', 'I need a word with you.', 'Give me a word that rhymes with rain.', 'I want an app that blocks ads.', 'I need the PDF from Ravi.'])('%s is none', (t) => expect(namedAlone(t)).toBe(null));
});
