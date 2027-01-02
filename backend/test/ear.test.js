// The ear's rules: nothing before the name, the whole sentence after it, silence when nobody meant him.
import { describe, expect, it } from 'vitest';
import { createEar } from '../src/voice/ear.js';
import { createFrames, frame } from '../src/voice/frames.js';

const piece = (v) => new Float32Array(1600).fill(v); // 0.1 s
// The detector "hears" the value 0.9; speech is every value above 0.1; a sentence ends after 0.4 s without.
const world = () => {
  const events = [];
  let at = 0; let start = -1; let still = 0; let hard = false;
  const voice = {
    feed(samples) {
      const done = [];
      for (let i = 0; i < samples.length; i += 1600) {
        if (samples[i] > (hard ? 0.55 : 0.1)) { if (start < 0) start = at; still = 0; } else if (start >= 0 && ++still === 4) { const end = at - 3 * 1600; if (end - start > 1600) done.push({ start, end }); start = -1; }
        at += 1600;
      }
      return done;
    },
    speaking: () => start >= 0,
    reset() { at = 0; start = -1; still = 0; },
    strict(yes) { hard = yes; },
  };
  const ear = createEar({ detector: { feed: (s) => s[0] > 0.85, reset() {} }, voice, send: (e) => events.push(e) });
  const play = (...values) => values.forEach((v) => ear.feed(piece(v)));
  const kinds = () => events.splice(0).map((e) => (e.type === 'said' ? `said ${[...new Set([...e.samples].map((x) => Math.round(x * 100) / 100))].join(' ')}` : e.type));
  return { ear, events, play, kinds };
};
const STILL = [0, 0, 0, 0];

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
    expect(w.events.map((e) => e.type)).toEqual(['wake', 'start']);
    w.play(0.6, 0.7, ...STILL);
    expect(w.events[2].samples.length).toBe(4000 + 5 * 1600 + 1600); // the sentence, 0.25 s before, 0.1 s after: nothing else
    expect(w.kinds()).toEqual(['wake', 'start', 'said 0 0.5 0.9 0.6 0.7']);
  });
  it('a sentence that was over before the name is left out', () => {
    const w = world();
    w.play(0.3, 0.3, ...STILL, ...STILL, 0.5, 0.9, ...STILL);
    expect(w.kinds()).toEqual(['wake', 'start', 'said 0 0.5 0.9']);
  });
  it('the talk goes on without the name, sentence by sentence, also after a minute; then go() and only the name counts', () => {
    const w = world();
    w.play(0.5, 0.9, ...STILL, 0.2, 0.2, ...STILL);
    expect(w.kinds()).toEqual(['wake', 'start', 'said 0.5 0.9 0', 'start', 'said 0 0.2']);
    w.play(...Array(600).fill(0), 0.4, 0.4, ...STILL);
    expect(w.kinds()).toEqual(['start', 'said 0 0.4']);
    expect(w.ear.kept()).toBe(25 * 16000);
    w.ear.go();
    expect(w.ear.kept()).toBe(0);
    w.play(0.4, 0.4, ...STILL);
    expect(w.kinds()).toEqual([]);
  });
  it('a click of the tongue is "nothing"; while he speaks himself only a loud voice counts', () => {
    const w = world();
    w.play(0.5, 0.9, ...STILL);
    w.kinds();
    w.play(0.5, ...STILL);
    expect(w.kinds()).toEqual(['start', 'nothing']);
    w.ear.strict(true);
    w.play(0.5, 0.5, ...STILL);
    expect(w.kinds()).toEqual([]);
    w.play(0.7, 0.7, ...STILL);
    expect(w.kinds()).toEqual(['start', 'said 0 0.7']);
  });
  it('while somebody else has the microphone it hears nothing, until go()', () => {
    const w = world();
    w.ear.hold();
    w.play(0.9, 0.5, ...STILL);
    expect(w.kinds()).toEqual([]);
    expect(w.ear.kept()).toBe(0);
    w.ear.go();
    w.play(0.9);
    expect(w.kinds()).toEqual(['wake', 'start']);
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
