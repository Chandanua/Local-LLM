// How often the small detector hears "Jarvis" in the made-up clips, clean and with noise 15 dB below the voice, and how often it is fooled by words that sound like it. No speakers, no model on the graphics card.
//   node eval/voice/wake-rate.mjs [--dir D:\sherpa] [--try "model:score:threshold,..."] [--misses]     (a+b = two detectors side by side)
// Gate (words.mjs): at least 95 of 100 clips, clean and with noise. To choose the numbers only the clips of half the voices are used ("seen"); the gate counts on the other half ("new").
import fs from 'node:fs';
import path from 'node:path';
import { createWake } from '../../src/voice/wake.js';
import { RATE, readWav } from './ear-run.mjs';
import { VOICES } from './words.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const ROOT = arg('dir', 'D:\\sherpa'); const CLIPS = path.join(ROOT, 'test', 'made-up');
const MODELS = { phone: { dir: path.join(ROOT, 'kws-zh-en') }, giga: { dir: path.join(ROOT, 'kws-gigaspeech'), sounds: ['▁JA R VI S', '▁JA R V IS', '▁JA VI S'] } };
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
// noise like a fan and a room: white noise, softened
export function withNoise(x, below = 15, seed = 7) {
  const rnd = seeded(seed); const n = new Float32Array(x.length); let low = 0; for (let i = 0; i < n.length; i += 1) { low = 0.9 * low + 0.1 * (rnd() * 2 - 1); n[i] = low + 0.05 * (rnd() * 2 - 1); }
  const power = (a) => { let s = 0; let c = 0; for (const v of a) if (Math.abs(v) > 0.003) { s += v * v; c += 1; } return Math.sqrt(s / Math.max(1, c)); };
  const k = (power(x) / power(n)) * 10 ** (-below / 20); return x.map((v, i) => Math.max(-1, Math.min(1, v + n[i] * k)));
}
if (process.argv[1]?.endsWith('wake-rate.mjs')) {
  const clips = fs.readdirSync(CLIPS).filter((f) => f.endsWith('.wav')).map((f, i) => {
    const [, kind, , voice] = f.match(/^(\w+?)-(\d+)-(\w+)\.wav$/); const s = readWav(path.join(CLIPS, f)); const x = new Float32Array(s.length + RATE * 1.25); for (let j = 0; j < s.length; j += 1) x[j + RATE / 4] = s[j] / 32768;
    return { f, kind, half: VOICES.indexOf(voice) % 2 ? 'new' : 'seen', clean: x, noisy: withNoise(x, 15, i + 1) };
  });
  const tries = arg('try', 'phone:2.5:0.07+giga:2.5:0.07').split(',').map((t) => ({ t, parts: t.split('+').map((p) => { const [model, score, threshold] = p.split(':'); return { ...MODELS[model], score: Number(score), threshold: Number(threshold) }; }) }));
  for (const o of tries) {
    const all = o.parts.map(createWake); const count = {}; const misses = []; const t0 = process.cpuUsage(); let secs = 0;
    for (const c of clips) for (const how of ['clean', 'noisy']) {
      let hit = false; for (const wake of all) { wake.reset(); for (let i = 0; i < c[how].length; i += 1600) if (wake.feed(c[how].subarray(i, i + 1600))) hit = true; }
      secs += c[how].length / RATE; const key = c.kind === 'near' ? `near ${how}` : `${c.half} ${how}`; (count[key] ??= [0, 0])[1] += 1; if (hit) count[key][0] += 1; else if (c.kind !== 'near') misses.push(`${c.f} ${how}`);
    }
    const cpu = process.cpuUsage(t0); const pct = (k) => `${k} ${count[k][0]}/${count[k][1]} = ${((100 * count[k][0]) / count[k][1]).toFixed(1)}`;
    console.log(`${o.t}  |  ${['seen clean', 'seen noisy', 'new clean', 'new noisy', 'near clean', 'near noisy'].map(pct).join('  |  ')}  |  CPU ${((cpu.user + cpu.system) / 1e4 / secs).toFixed(2)} %`);
    if (process.argv.includes('--misses')) console.log(misses.join('\n'));
  }
}
