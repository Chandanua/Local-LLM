// The ear's rules: nothing before the name, the whole sentence after it, silence when nobody meant him.
import { describe, expect, it } from 'vitest';
import { createEar } from '../src/voice/ear.js';
import { createFrames, frame } from '../src/voice/frames.js';

const piece = (v) => new Float32Array(1600).fill(v); // 0.1 s
// The detector "hears" the value 0.9; speech is every value above 0.1; a sentence ends after 0.4 s without.
const world = (options = {}) => {
  const events = [];
  let at = 0; let start = -1; let still = 0;
  const voice = {
    feed(samples) {
      const done = [];
      for (let i = 0; i < samples.length; i += 1600) {
        if (samples[i] > 0.1) { if (start < 0) start = at; still = 0; } else if (start >= 0 && ++still === 4) { done.push({ start, end: at - 3 * 1600 }); start = -1; }
        at += 1600;
      }
      return done;
    },
    speaking: () => start >= 0,
    reset() { at = 0; start = -1; still = 0; },
  };
  const ear = createEar({ detector: { feed: (s) => s[0] > 0.85, reset() {} }, voice, send: (e) => events.push(e), ...options });
  const play = (...values) => values.forEach((v) => ear.feed(piece(v)));
  return { ear, events, play };
};

describe('the ear', () => {
  it('keeps two seconds and says nothing while nobody says the name', () => {
    const w = world();
    w.play(...Array(600).fill(0.5));
    expect(w.events).toEqual([]);
    expect(w.ear.kept()).toBe(32000);
  });
  it('the name wakes at once; the sentence comes whole, with the name and a little before it', () => {
    const w = world();
    w.play(...Array(30).fill(0), 0.5, 0.5, 0.9);
    expect(w.events).toEqual([{ type: 'wake' }]);
    w.play(0.6, 0.7, 0, 0, 0, 0);
    expect(w.events[1].type).toBe('said');
    const heard = [...new Set([...w.events[1].samples].map((x) => Math.round(x * 10) / 10))];
    expect(heard).toEqual([0, 0.5, 0.9, 0.6, 0.7]);
    expect(w.events[1].samples.length).toBe(4000 + 5 * 1600 + 1600); // sentence, 0.25 s before, 0.1 s after: nothing else
    expect(w.ear.state()).toBe('hold');
    expect(w.ear.kept()).toBe(0);
  });
  it('a sentence that was over before the name is left out', () => {
    const w = world();
    w.play(0.3, 0.3, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.9, 0, 0, 0, 0);
    expect(w.events.map((e) => e.type)).toEqual(['wake', 'said']);
    expect([...w.events[1].samples].some((x) => Math.abs(x - 0.3) < 0.01)).toBe(false);
  });
  it('while the talk runs elsewhere it hears nothing, until go()', () => {
    const w = world();
    w.play(0.9, 0, 0, 0, 0);
    w.play(0.9, 0, 0, 0, 0);
    expect(w.events.length).toBe(2);
    w.ear.go();
    w.play(0.9);
    expect(w.events.length).toBe(3);
    w.ear.hold();
    w.play(0.9, 0.5, 0, 0, 0, 0);
    expect(w.events.length).toBe(3);
  });
  it('a hit without any speech goes quiet after the wait', () => {
    const w = world({ waitMs: 1000 });
    w.ear.feed(piece(0)); // (the voice model hears no speech at all here)
    const silent = createEar({ detector: { feed: () => true, reset() {} }, voice: { feed: () => [], speaking: () => false, reset() {} }, send: (e) => w.events.push(e), waitMs: 1000 });
    for (let i = 0; i < 12; i++) silent.feed(piece(0));
    expect(w.events.slice(0, 2)).toEqual([{ type: 'wake' }, { type: 'quiet' }]);
  });
  it('messages survive a pipe that cuts anywhere', () => {
    const got = [];
    const take = createFrames((kind, body) => got.push([kind, body.toString()]));
    const all = Buffer.concat([frame(1, Buffer.from('go')), frame(0, Buffer.from('')), frame(1, Buffer.from('hold'))]);
    for (const b of all) take(Buffer.from([b]));
    take(all);
    expect(got).toEqual([[1, 'go'], [0, ''], [1, 'hold'], [1, 'go'], [0, ''], [1, 'hold']]);
    expect(() => take(Buffer.from([255, 255, 255, 255, 0]))).toThrow('too long');
  });
});
