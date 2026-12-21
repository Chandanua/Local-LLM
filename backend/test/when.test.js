// P5.5: "when" in plain words (src/briefing/when.js), in the owner's time zone.
import { describe, expect, it } from 'vitest';
import { describe as describeAt, findWhen, withoutSpans, zonedParts, zonedToMs } from '../src/briefing/when.js';

const IST = 'Asia/Kolkata';
const NY = 'America/New_York';
// Monday 21 December 2026, 14:00 in Kolkata
const NOW = zonedToMs({ y: 2026, m: 12, d: 21, h: 14, mi: 0 }, IST);
const at = (msg, o = {}) => findWhen(msg, { now: NOW, tz: IST, ...o });
const wall = (ms, tz = IST) => { const p = zonedParts(ms, tz); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')} ${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };

describe('time zone helpers', () => {
  it('round-trips wall clock times, also across a daylight saving change', () => {
    expect(wall(NOW)).toBe('2026-12-21 14:00');
    expect(wall(zonedToMs({ y: 2026, m: 3, d: 8, h: 1, mi: 30 }, NY), NY)).toBe('2026-03-08 01:30');
    expect(wall(zonedToMs({ y: 2026, m: 3, d: 8, h: 9, mi: 0 }, NY), NY)).toBe('2026-03-08 09:00'); // the day the clocks go forward
    expect(wall(zonedToMs({ y: 2026, m: 11, d: 1, h: 9, mi: 0 }, NY), NY)).toBe('2026-11-01 09:00'); // the day they go back
    expect(zonedParts(NOW, IST).wd).toBe(1); // Monday
  });
});

describe('findWhen: relative', () => {
  it('"in 3 minutes" is exactly three minutes from now, and says so', () => {
    const w = at('remind me in 3 minutes to stretch');
    expect(w.at - NOW).toBe(3 * 60000);
    expect(w.label).toBe('14:03 today, in 3 minutes');
    expect(withoutSpans('remind me in 3 minutes to stretch', w.spans)).toBe('remind me  to stretch');
  });
  it('hours, days, weeks, and words for numbers', () => {
    expect(at('in 2 hours').at - NOW).toBe(2 * 3600000);
    expect(at('in an hour').at - NOW).toBe(3600000);
    expect(at('in half an hour').at - NOW).toBe(1800000);
    expect(at('in a minute').at - NOW).toBe(60000);
    expect(at('in five minutes').at - NOW).toBe(300000);
    expect(at('in 1.5 hours').at - NOW).toBe(5400000);
    expect(at('in 2 days').at - NOW).toBe(2 * 86400000);
    expect(at('in 1 week').label).toBe('14:00 on 28.12.2026');
  });
  it('is not fooled by "in" in other places, by zero or by absurd amounts', () => {
    expect(at('remind me to put the milk in the fridge')).toBeNull();
    expect(at('in 0 minutes')).toBeNull();
    expect(at('in 900 days')).toBeNull();
  });
});

describe('findWhen: clock times and days', () => {
  it('"at 5pm" today, and the next day when it has passed', () => {
    expect(at('call the bank at 5pm').label).toBe('17:00 today');
    expect(at('call the bank at 1pm').label).toBe('13:00 tomorrow'); // it is 14:00
    expect(at('at 5:30 pm').label).toBe('17:30 today');
    expect(at('at 17:45').label).toBe('17:45 today');
    expect(at('at 9am').label).toBe('09:00 tomorrow');
    expect(at('at noon').label).toBe('12:00 tomorrow');
    expect(at('at midnight').label).toBe('00:00 tomorrow');
  });
  it('"at 5" with no am or pm is the next 5 o clock that is still ahead (afternoon for 1-6)', () => {
    expect(at('at 5').label).toBe('17:00 today');
    expect(at('at 9').label).toBe('21:00 today'); // 09:00 has passed, 21:00 has not
    expect(at('tomorrow at 5').label).toBe('17:00 tomorrow');
    expect(at('tomorrow at 9').label).toBe('09:00 tomorrow');
  });
  it('tomorrow, tonight, parts of the day', () => {
    expect(at('tomorrow').label).toBe('09:00 tomorrow');
    expect(at('tomorrow morning').label).toBe('09:00 tomorrow');
    expect(at('tomorrow evening').label).toBe('19:00 tomorrow');
    expect(at('tonight').label).toBe('20:00 today');
    expect(at('this evening').label).toBe('19:00 today');
    expect(at('this afternoon at 4').label).toBe('16:00 today');
    expect(at('tomorrow at 7 in the evening').label).toBe('19:00 tomorrow');
  });
  it('weekdays', () => {
    expect(at('on Friday').label).toBe('09:00 on Friday');
    expect(at('on Friday at 3pm').label).toBe('15:00 on Friday');
    expect(at('next monday').label).toBe('09:00 on 28.12.2026'); // today is Monday: "next" is a week away
    expect(at('on monday at 9am').label).toBe('09:00 on 28.12.2026'); // 09:00 today has passed: next week
    expect(at('on tuesday').label).toBe('09:00 tomorrow');
  });
  it('a time that is today but already past is not set', () => {
    expect(at('today at 9am')).toBeNull();
  });
  it('day and clock that belong together are one piece of the sentence; the rest stays', () => {
    const m = 'remind me to send the invoice tomorrow at 9am please';
    const w = at(m);
    expect(withoutSpans(m, w.spans).replace(/\s+/g, ' ')).toBe('remind me to send the invoice please');
    const m2 = 'on Friday remind me about the bank at 3pm';
    const w2 = at(m2);
    expect(w2.label).toBe('15:00 on Friday');
    expect(withoutSpans(m2, w2.spans).replace(/\s+/g, ' ').trim()).toBe('remind me about the bank');
  });
  it('no time in the sentence: null (the caller asks), numbers that are not times are ignored', () => {
    expect(at('remind me to stretch')).toBeNull();
    expect(at('remind me to buy 5 apples')).toBeNull();
    expect(at('remind me about version 2.5')).toBeNull();
    expect(at('')).toBeNull();
    expect(at(undefined)).toBeNull();
    expect(at('at 25')).toBeNull();
    expect(at('at 13pm')).toBeNull();
    expect(at('at 9:75')).toBeNull();
  });
});

describe('time zones', () => {
  it('the same words mean the wall clock of the owner, not of the server', () => {
    const now = zonedToMs({ y: 2026, m: 3, d: 7, h: 20, mi: 0 }, NY);
    const w = findWhen('tomorrow at 9am', { now, tz: NY }); // the clocks go forward in the night
    expect(wall(w.at, NY)).toBe('2026-03-08 09:00');
    expect(w.at - now).toBe(12 * 3600000); // 20:00 -> 09:00 is 13 h on the wall clock, 12 h in real time
    expect(describeAt(w.at, now, NY)).toBe('09:00 tomorrow');
  });
});
