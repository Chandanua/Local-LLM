// Part 5: the light studio treatment of his voice. Made-up tones, no model.
import { describe, expect, it } from 'vitest';
import { studio } from '../src/voice/studio.js';

const RATE = 24000;
const tone = (hz, level, seconds, { lead = 0, tail = 0 } = {}) => { const x = new Float32Array(Math.round((lead + seconds + tail) * RATE)); const at = Math.round(lead * RATE); for (let i = 0; i < seconds * RATE; i += 1) x[at + i] = level * Math.sin((2 * Math.PI * hz * i) / RATE); return x; };
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length); const dB = (v) => 20 * Math.log10(v);
const middle = (x) => x.subarray(Math.round(x.length * 0.4), Math.round(x.length * 0.8));

describe('the studio treatment', () => {
  it('cuts the silence before and after, and leaves the speech its length', () => {
    const out = studio(tone(300, 0.3, 1, { lead: 0.5, tail: 0.7 }), RATE);
    expect(out.length / RATE).toBeGreaterThan(1.18); expect(out.length / RATE).toBeLessThan(1.26);
  });
  it('makes a soft and a loud sentence about equally loud, never over the top', () => {
    const soft = studio(tone(300, 0.1, 1), RATE); const loud = studio(tone(300, 0.9, 1), RATE);
    expect(Math.abs(dB(rms(middle(soft))) - dB(rms(middle(loud))))).toBeLessThan(2);
    for (const x of [soft, loud]) expect(Math.max(...x.map(Math.abs))).toBeLessThanOrEqual(10 ** (-1.5 / 20) + 1e-6);
  });
  it('takes the rumble away and keeps the voice', () => {
    const both = tone(300, 0.2, 1).map((v, i) => v + 0.2 * Math.sin((2 * Math.PI * 25 * i) / RATE));
    const part = (x, hz) => { let a = 0; let b = 0; for (let i = 0; i < x.length; i += 1) { a += x[i] * Math.cos((2 * Math.PI * hz * i) / RATE); b += x[i] * Math.sin((2 * Math.PI * hz * i) / RATE); } return Math.hypot(a, b) / x.length; };
    const out = middle(studio(both, RATE)); expect(dB(part(out, 25) / part(out, 300))).toBeLessThan(-12);
  });
  it('silence stays silence, and the samples given are not changed', () => {
    expect(Math.max(...studio(new Float32Array(2400), RATE))).toBe(0);
    const given = tone(300, 0.3, 0.2); const copy = Float32Array.from(given); studio(given, RATE); expect(given).toEqual(copy);
    expect(studio(new Float32Array(0), RATE).length).toBe(0);
  });
  it('is quick: ten seconds of speech in far less than a second', () => { const t = performance.now(); studio(tone(300, 0.3, 10), RATE); expect(performance.now() - t).toBeLessThan(700); });
});
