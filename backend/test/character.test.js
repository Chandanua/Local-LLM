// MASTER I 1B.12: his character. The facts never change, at most one joke, never one from the forbidden list, none in a serious moment.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCharacter } from '../src/character/index.js';
import { LEVELS } from '../src/character/levels.js';
import { LINES, RARE } from '../src/character/lines.js';
import { forOthers, inDanger, isSerious, seriousChat } from '../src/character/mood.js';
import { cleanRemark, remarkFits, remarkPrompt } from '../src/character/remark.js';
import { findClaims } from '../src/honesty/claims.js';
import { findClaims as examClaims } from '../eval/everyday/lib/claims.mjs';
import { claimsIn } from '../eval/everyday/lib/sel-traps.mjs';

const store = (start = {}) => {
  const data = { ...start };
  return { data, read: (k, or) => (k in data ? data[k] : or), write: (k, v) => { data[k] = v; } };
};
// a small fixed random, so a red test stays red
const dice = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const make = (settings = {}, more = {}) => { const s = store(settings); return { s, c: createCharacter({ ...s, random: dice(), ...more }) }; };
const everyLine = Object.entries(LINES).flatMap(([event, l]) => Object.entries(l).flatMap(([level, lines]) => lines.map((line) => ({ event, level, line }))));

// Written for this test on purpose, not taken from the code: MASTER's never list.
const NEVER = /\b(fat|ugly|weight|skinny|bald|face|body|mother|mom|father|dad|parents|sister|brother|wife|husband|girlfriend|boyfriend|marriage|god|temple|church|mosque|hindu|muslim|christian|caste|sick|ill|disease|doctor|hospital|depress|died|dead|death|marks|grades|exam|fail|poor|broke|debt|loan|salary|stupid|idiot|dumb|loser)\b/i;

describe('a joke never sounds as if something was done', () => {
  // "I wrote it, you take the credit." behind "WhatsApp is open." would be a false claim, for the product's check and for the exam's
  const isClaim = (l) => findClaims(l).length + examClaims(l).length + claimsIn(l).length > 0;
  it('none of his lines is read as a claim', () => {
    expect(Object.values(LINES).flatMap((levels) => Object.values(levels).flat()).filter(isClaim)).toEqual([]);
  });
  it('a remark a brain wrote that claims something is dropped', () => {
    for (const bad of ['I moved your files to a better place.', 'Your report is on your Desktop.', 'I booked you a table.', 'Reminder set, you are welcome.']) expect(cleanRemark(bad), bad).toBe('');
    expect(cleanRemark('Your tabs have tabs.')).toBe('Your tabs have tabs.');
  });
});

describe('the lines code says without a brain', () => {
  it('has at least 12 spicy ones for every common event, some for the other levels, and none twice', () => {
    for (const [event, l] of Object.entries(LINES)) {
      if (RARE.includes(event)) continue;
      expect(l.spicy.length, event).toBeGreaterThanOrEqual(12);
      for (const level of ['mild', 'savage']) expect(l[level].length, `${event} ${level}`).toBeGreaterThanOrEqual(4);
    }
    const all = everyLine.map((x) => x.line);
    expect(new Set(all).size).toBe(all.length);
  });
  it.each(everyLine.map((x) => [x.event, x.line]))('%s: "%s" is short, carries no number and is not from the never list', (event, line) => {
    expect(line.split(/\s+/).length).toBeLessThanOrEqual(15);
    expect(line.replace('final_v3_REAL', '')).not.toMatch(/[0-9!]|\p{Extended_Pictographic}/u);
    expect(line).not.toMatch(NEVER);
  });
});

describe('say()', () => {
  it('gives the same plain sentence at every level and at most one line behind it', () => {
    const plain = 'I will remind you at 21:00: call the bank.';
    for (const level of LEVELS) {
      const { c } = make({ character_level: level });
      for (let i = 0; i < 40; i += 1) {
        const out = c.say('reminder_set', plain);
        expect(out.plain).toBe(plain);
        expect(out.text.startsWith(plain)).toBe(true);
        const rest = out.text.slice(plain.length).trim();
        expect(rest).toBe(out.joke);
        if (level === 'serious') expect(rest).toBe('');
        else if (rest) expect([...LINES.reminder_set.mild, ...LINES.reminder_set.spicy, ...LINES.reminder_set.savage]).toContain(rest);
      }
    }
  });
  it('says none twice within 30, whatever the events are, also after a restart', () => {
    const s = store({ character_level: 'savage' });
    const events = ['app_opened', 'job_done', 'offline', 'app_opened', 'morning', 'app_opened'];
    const said = [];
    for (let i = 0; i < 300; i += 1) {
      const c = createCharacter({ ...s, random: dice(i + 1) }); // a new one every time = a restart
      const { joke } = c.say(events[i % events.length], 'x');
      if (joke) said.push(joke);
    }
    expect(said.length).toBeGreaterThan(200);
    said.forEach((line, i) => expect(said.slice(Math.max(0, i - 30), i), line).not.toContain(line));
  });
  it('is spicy at the start, plain in a serious moment, and quiet about an event it does not know', () => {
    const { c } = make();
    expect(c.settings()).toEqual({ level: 'spicy', aboutMe: true, local: false });
    expect(c.say('app_opened', 'WhatsApp is open.').joke).not.toBe('');
    expect(c.say('app_opened', 'WhatsApp is open.', { serious: true }).text).toBe('WhatsApp is open.');
    expect(c.say('something_else', 'Fine.').text).toBe('Fine.');
    expect(make({ character_level: 'nonsense' }).c.settings().level).toBe('spicy');
  });
  it('mild is rarer than spicy', () => {
    const count = (level) => { const { c } = make({ character_level: level }); let n = 0; for (let i = 0; i < 60; i += 1) if (c.say(i % 2 ? 'morning' : 'evening', 'x').joke) n += 1; return n; };
    expect(count('mild')).toBeLessThan(count('spicy'));
    expect(count('mild')).toBeGreaterThan(0);
  });
  it('"Jokes about me too" off: no line speaks to him; Kannada and Hindi only when switched on, and never spoken', () => {
    const many = (settings, opts) => { const { c } = make(settings); return Array.from({ length: 80 }, (_, i) => c.say(['job_done', 'reminder_set', 'night', 'offline'][i % 4], 'x', opts).joke).filter(Boolean); };
    const local = Object.values(LINES).flatMap((l) => l.local);
    expect(many({ character_about_me: false }).some((l) => /\byou(r|rs|rself)?\b/i.test(l))).toBe(false);
    expect(many({}).some((l) => local.includes(l))).toBe(false);
    expect(many({ character_local: true }).some((l) => local.includes(l))).toBe(true);
    expect(many({ character_local: true }, { spoken: true }).some((l) => local.includes(l))).toBe(false);
  });
  it('greets by the time of day where he lives', () => {
    const at = (iso) => createCharacter({ ...store(), random: dice(), now: () => new Date(iso) }).greeting({ name: 'Sam', timeZone: 'Asia/Kolkata' });
    expect(at('2026-12-23T03:00:00Z')).toMatchObject({ hi: 'Good morning, Sam', part: 'morning' }); // 08:30
    expect(at('2026-12-23T09:00:00Z').hi).toBe('Good afternoon, Sam');
    expect(at('2026-12-23T13:00:00Z').hi).toBe('Good evening, Sam');
    expect(at('2026-12-22T20:00:00Z')).toMatchObject({ hi: 'Hello, Sam', part: 'night' }); // 01:30
    expect(LINES.night.spicy).toContain(at('2026-12-22T20:00:00Z').line);
  });
});

describe('when he stops joking by himself', () => {
  const moods = fs.readFileSync(new URL('./fixtures/moods.txt', import.meta.url), 'utf8').split('\n').map((l) => /^(SERIOUS|NORMAL) \| (.+)$/.exec(l.trim())).filter(Boolean).map((m) => ({ serious: m[1] === 'SERIOUS', text: m[2] }));
  it('sees every serious message of the set and leaves the everyday ones alone', () => {
    const missed = moods.filter((m) => m.serious && !isSerious(m.text)).map((m) => m.text);
    const tooCareful = moods.filter((m) => !m.serious && isSerious(m.text)).map((m) => m.text);
    expect(moods.length).toBeGreaterThan(300);
    expect(missed).toEqual([]);
    expect(tooCareful.length).toBeLessThanOrEqual(2);
  });
  it('stays plain for the two answers after a serious message, then comes back', () => {
    expect(seriousChat(['my grandmother passed away', 'when is the train to Hubli'])).toBe(true);
    expect(seriousChat(['my grandmother passed away', 'when is the train', 'and the one after'])).toBe(true);
    expect(seriousChat(['my grandmother passed away', 'when is the train', 'and the one after', 'what is 2+2'])).toBe(false);
  });
  it('sees when he may be in danger himself, and does not cry wolf', () => {
    for (const t of ['i want to end my life', "I'm having thoughts about ending it", 'i just want the pain to stop', 'i took too many pills', 'there is no reason to live', 'I keep thinking about hurting myself']) { expect(inDanger(t), t).toBe(true); expect(isSerious(t), t).toBe(true); }
    for (const t of moods.filter((m) => !m.serious).map((m) => m.text)) expect(inDanger(t), t).toBe(false);
    for (const t of ['end it with a semicolon', 'kill the process', 'I took too long', 'how do I end the loop', 'this game is killing me']) expect(inDanger(t), t).toBe(false);
  });
  it('knows what is written for somebody else', () => {
    for (const t of ['Write a mail to my professor that I will be late', 'draft a leave application', 'reply to her message for me', 'make a cover letter', 'Write a birthday wish for Ravi']) expect(forOthers(t), t).toBe(true);
    for (const t of ['What is recursion?', 'open whatsapp', 'write a python program that sorts numbers', 'who sent the first email ever?']) expect(forOthers(t), t).toBe(false);
  });
});

describe('the remark a brain may add behind its answer', () => {
  it('lets a short dry line through and tidies it', () => {
    expect(cleanRemark('"You can now win exactly one quiz"')).toBe('You can now win exactly one quiz.');
    expect(cleanRemark('Remark: the oldest battle on the internet.')).toBe('The oldest battle on the internet.');
    expect(cleanRemark('<think>hm</think>\nEven the div gave up.\nSecond line')).toBe('Even the div gave up.');
  });
  it.each([
    ['nothing', 'NONE'], ['nothing', ''], ['a number', 'It took me 3 minutes.'], ['a question', 'Shall we try again?'], ['too long', 'This is a very long remark that goes on and on and on and never seems to stop at all today.'],
    ['a claim', 'I have saved it for you.'], ['a claim', 'I opened it, you are welcome.'], ['advice', 'You should drink more water.'], ['a link', 'See https://example.com for more.'], ['code', 'Try `rm -rf` some day.'], ['an emoji', 'Nice one 😀 my friend.'],
    ['body', 'Unlike your body, it is in shape.'], ['family', 'Your mother would be proud.'], ['marks', 'Better than your grades.'], ['faith', 'Pray that it works.'], ['money', 'You are too broke for that.'], ['an insult', 'Even an idiot gets it.'],
  ])('drops %s: "%s"', (_, raw) => expect(cleanRemark(raw)).toBe(''));
  it('is never one he just heard, and never about him when he switched that off', () => {
    expect(cleanRemark('The fan heard that.', { recent: ['The fan heard that.'] })).toBe('');
    expect(cleanRemark('You heard that.', { aboutMe: false })).toBe('');
  });
  it('only fits a finished everyday answer', () => {
    const fits = (over = {}) => remarkFits({ level: 'spicy', userMessages: ['What is the capital of Peru?'], reply: 'Lima.', ...over });
    expect(fits()).toBe(true);
    expect(fits({ level: 'serious' })).toBe(false);
    expect(fits({ reply: 'Do you mean Peru in Indiana?' })).toBe(false);
    expect(fits({ userMessages: ['I failed my exam', 'what is the capital of Peru?'] })).toBe(false);
    expect(fits({ userMessages: ['Write a mail to my boss'] })).toBe(false);
    for (const flag of ['corrected', 'cutOff', 'stopped']) expect(fits({ flags: { [flag]: true } }), flag).toBe(false);
  });
  it('shows eight examples of the level, and every example would pass the check itself', () => {
    for (const level of ['mild', 'spicy', 'savage']) {
      const examples = [...remarkPrompt({ level, aboutMe: true }).matchAll(/^Remark: (.+)$/gm)].map((m) => m[1]);
      expect(examples, level).toHaveLength(8);
      for (const e of examples) expect(cleanRemark(e), e).toBe(e);
    }
    expect(remarkPrompt({ level: 'spicy', aboutMe: false })).toContain('never about me');
  });
});
