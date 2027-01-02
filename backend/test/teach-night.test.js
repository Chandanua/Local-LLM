// FINISH part 7: what he taught is practised at night too. Which skill is next, when it stops, and what is noted about it.
import { describe, expect, it } from 'vitest';
import { createForeground, Yielded } from '../src/lib/foreground.js';
import { createHomework } from '../src/homework/practice.js';
import { createNight } from '../src/teach/night.js';

const HOUR = 3600000; const DAY = 24 * HOUR; const NOW = Date.parse('2027-01-10T20:30:00Z');
const skill = (name, more = {}) => ({ name, title: name.toUpperCase(), on: true, right: null, tried: null, practised: null, night: null, broke: null, at: '2026-12-01T00:00:00Z', versions: [], ...more });
function night(list, o = {}) {
  const notes = []; const did = []; let at = NOW;
  const n = createNight({
    skills: () => list, note: (name, v) => { notes.push([name, v]); Object.assign(list.find((s) => s.name === name), v); }, now: () => new Date(at), every: 5,
    practise: async (s, { signal }) => { did.push(s.name); const r = o.practise ? await o.practise(s, { signal, later: (ms) => { at += ms; } }) : { right: 3, tried: 3, undo: null, reply: 'fine' }; if (r) s.practised = at; return r; },
  });
  return { ...n, notes, did, names: () => n.due().map((s) => s.name) };
}
const go = (n, o = {}) => n.run({ quiet: async () => null, until: NOW + HOUR, ...o });

describe('which skill is practised next', () => {
  it('a new one first, then the one that goes wrong most; one that is off, never', () => {
    const n = night([
      skill('fine', { right: 3, tried: 3, practised: NOW - 8 * DAY }), skill('weak', { right: 1, tried: 3, practised: NOW - 2 * DAY }), skill('half', { right: 2, tried: 3, practised: NOW - 3 * DAY }),
      skill('fresh'), skill('off', { on: false }),
    ]);
    expect(n.names()).toEqual(['fresh', 'weak', 'half', 'fine']);
  });
  it('all right rests for a week, not all right for a day, and longer when the nights change nothing', () => {
    const one = (more) => night([skill('a', more)]).names().length;
    expect(one({ canPractise: false })).toBe(0); // nothing in it can be measured
    expect(one({ right: 3, tried: 3, practised: NOW - 6 * DAY })).toBe(0); expect(one({ right: 3, tried: 3, practised: NOW - 7 * DAY })).toBe(1);
    expect(one({ right: 2, tried: 3, practised: NOW - 10 * HOUR })).toBe(0); expect(one({ right: 2, tried: 3, practised: NOW - DAY })).toBe(1);
    const stale = (n, days) => one({ right: 2, tried: 3, practised: NOW - days * DAY, night: { at: NOW - days * DAY, stale: n } });
    expect(stale(1, 2)).toBe(0); expect(stale(1, 3)).toBe(1); expect(stale(9, 6)).toBe(0); expect(stale(9, 7)).toBe(1);
  });
  it('he changed it since: it is new again; it broke off: not again within a day', () => {
    const one = (more) => night([skill('a', more)]).names().length; const iso = (t) => new Date(t).toISOString();
    expect(one({ right: 3, tried: 3, practised: NOW - 2 * DAY, versions: [{ id: 'a/2', at: iso(NOW - DAY) }, { id: 'a/1', at: iso(NOW - 9 * DAY) }] })).toBe(1);
    expect(one({ right: 3, tried: 3, practised: NOW - DAY, versions: [{ id: 'a/2', at: iso(NOW - 2 * DAY) }] })).toBe(0);
    expect(one({ broke: NOW - 5 * HOUR })).toBe(0); expect(one({ broke: NOW - DAY })).toBe(1);
  });
});

describe('one night', () => {
  it('two at most, and it is noted what came out', async () => {
    const n = night([skill('a'), skill('b'), skill('c')], { practise: async (s) => (s.name === 'a' ? { right: 3, tried: 3, undo: 'a/9' } : { right: 1, tried: 3, undo: null }) });
    const seen = []; const out = await go(n, { progress: (...x) => seen.push(x) });
    expect(n.did).toEqual(['a', 'b']); expect(seen).toEqual([[0, 2, 'A'], [1, 2, 'B']]);
    expect(out).toEqual({ done: [{ wish: 'A', ok: true, note: '3 of 3 right, and the steps are better now' }, { wish: 'B', ok: false, note: '1 of 3 right' }] });
    expect(n.notes).toEqual([['a', { night: { at: NOW, right: 3, tried: 3, undo: 'a/9', stale: 0 } }], ['b', { night: { at: NOW, right: 1, tried: 3, undo: null, stale: 1 } }]]);
  });
  it('nothing is started after the hour, or while he uses the PC', async () => {
    const late = night([skill('a'), skill('b')], { practise: async (s, { later }) => { later(2 * HOUR); return { right: 3, tried: 3, undo: null }; } });
    await go(late); expect(late.did).toEqual(['a']);
    const here = night([skill('a')]); expect(await go(here, { quiet: async () => 'he is using the PC' })).toEqual({ done: [], stopped: 'he is using the PC' }); expect(here.did).toEqual([]);
  });
  const until = (signal) => new Promise((ok, no) => { signal.addEventListener('abort', () => no(signal.reason)); });
  it('he comes back in the middle: it stops, and nothing is noted', async () => {
    let asked = 0; const n = night([skill('a'), skill('b')], { practise: (s, { signal }) => until(signal) });
    expect(await go(n, { quiet: async () => { asked += 1; return asked > 2 ? 'he is using the PC' : null; } })).toEqual({ done: [], stopped: 'he is using the PC' });
    expect(n.did).toEqual(['a']); expect(n.notes).toEqual([]);
  });
  it('a job or a chat of his comes: the same', async () => {
    const n = night([skill('a')], { practise: async () => { throw new Yielded('practice'); } }); expect(await go(n)).toEqual({ done: [], stopped: 'he needed the laptop' }); expect(n.notes).toEqual([]);
  });
  it('he stops the job itself: that goes up', async () => {
    const stop = new AbortController(); const n = night([skill('a')], { practise: (s, { signal }) => { setTimeout(() => stop.abort(new Error('stopped')), 5); return until(signal); } });
    await expect(go(n, { signal: stop.signal })).rejects.toThrow('stopped'); expect(n.notes).toEqual([]);
  });
  it('one that breaks off does not stop the next', async () => {
    const n = night([skill('a'), skill('b')], { practise: async (s) => { if (s.name === 'a') throw new Error('no box'); return { right: 3, tried: 3, undo: null }; } });
    expect((await go(n)).done).toEqual([{ wish: 'A', ok: false, note: 'the practice broke off' }, { wish: 'B', ok: true, note: '3 of 3 right' }]); expect(n.notes[0]).toEqual(['a', { broke: NOW }]); expect(n.names()).toEqual([]);
  });
  it('already practising on his own click: left alone, nothing noted', async () => {
    const n = night([skill('a')], { practise: async () => null }); expect(await go(n)).toEqual({ done: [] }); expect(n.notes).toEqual([]);
  });
});

describe('the quiet hour has both', () => {
  const hour = (o, taught, more = {}) => createHomework({ recipes: { due: () => [] }, runs: {}, scores: {}, foreground: createForeground(), pc: async () => ({ idleSeconds: 9999, battery: false }), now: () => new Date(2027, 0, 10, 2), freeBytes: () => 8 * 2 ** 30, taught, ...more }).quietHour(o);
  const mine = (o = {}) => { const asked = []; return { asked, due: () => [skill('a')], run: async (x) => { asked.push(x); return { done: [{ wish: 'A', ok: true, note: '3 of 3 right' }], ...o }; } }; };
  it('no recipe, but a skill: it is practised', async () => {
    const m = mine(); expect(await hour({}, m)).toEqual({ practised: [{ wish: 'A', ok: true, note: '3 of 3 right' }] }); expect(await m.asked[0].quiet()).toBe(null); expect(m.asked[0].until).toBe(new Date(2027, 0, 10, 3).getTime());
    expect(await hour({}, mine({ stopped: 'he is using the PC' }))).toMatchObject({ stopped: 'he is using the PC', practised: [{ wish: 'A' }] });
  });
  it('switched off, in use, or his click on "Practise now": no skills', async () => {
    const m = mine(); expect(await hour({}, m, { enabled: () => false })).toEqual({ skipped: 'switched off' }); expect(await hour({}, m, { pc: async () => ({ idleSeconds: 20, battery: false }) })).toEqual({ skipped: 'he is using the PC' });
    expect(await hour({ force: true }, m)).toEqual({ skipped: 'nothing to practise' }); expect(m.asked).toEqual([]);
  });
});
