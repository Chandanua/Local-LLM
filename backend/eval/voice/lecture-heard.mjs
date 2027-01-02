// Lecture notes: how many words are written down right when somebody else speaks for a long time? LibriSpeech test-clean (CC BY 4.0), pieces of up to 55 s as the recorder makes them.
//   node eval/voice/lecture-heard.mjs [--pieces 12] [--label lecture-heard]      Needs the sound files of false-wakes.mjs. No speakers, no microphone.
// Gate (written before the first run): small.en has 90 of 100 words right in a room with noise 12 dB below the voice, and writes one minute of speech in less than 30 s (so it never falls behind).
import fs from 'node:fs';
import path from 'node:path';
import { wordsRight } from '../../src/voice/profile.js';
import { createStt } from '../../src/voice/stt.js';
import { makeWav } from '../../src/voice/wav.js';
import { withNoise } from './wake-rate.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }; const ROOT = 'D:\\sherpa\\test\\libri'; const PCM = path.join(ROOT, 'pcm'); const RATE = 16000; const most = Number(arg('pieces', 12));
if (!fs.existsSync(PCM)) { console.log('The speech files are not unpacked yet: run false-wakes.mjs first.'); process.exit(2); }
const words = new Map(); for (const f of fs.readdirSync(path.join(ROOT, 'files'), { recursive: true }).filter((x) => x.endsWith('.trans.txt'))) for (const l of fs.readFileSync(path.join(ROOT, 'files', f), 'utf8').split('\n')) { const at = l.indexOf(' '); if (at > 0) words.set(l.slice(0, at), l.slice(at + 1).trim()); }
const read = (f) => { const b = fs.readFileSync(path.join(PCM, f)); return Array.from({ length: b.length >> 1 }, (_, i) => b.readInt16LE(i * 2) / 32768); };
const byChapter = Map.groupBy(fs.readdirSync(PCM).filter((f) => words.has(f)).sort(), (f) => f.split('-').slice(0, 2).join('-')); const speakers = new Set(); const pieces = [];
for (const [chapter, files] of byChapter) { const who = chapter.split('-')[0]; if (speakers.has(who) || pieces.length >= most) continue; speakers.add(who); let x = []; const said = []; for (const f of files) { const s = read(f); if (x.length + s.length > 55 * RATE) break; x = x.concat(s); said.push(words.get(f)); } if (x.length > 25 * RATE) pieces.push({ chapter, x, said: said.join(' ') }); }
const result = { pieces: pieces.length, minutes: Number((pieces.reduce((n, p) => n + p.x.length, 0) / RATE / 60).toFixed(1)) };
for (const name of ['small.en', 'base.en']) {
  const stt = createStt({ url: 'http://127.0.0.1:8098', bin: 'D:\\whisper\\Release\\whisper-server.exe', model: `D:\\whisper\\models\\ggml-${name}.bin`, log: { log() {}, warn() {}, error() {} } }); await stt.transcribe(makeWav(new Int16Array(RATE)), {}).catch(() => {}); // (the first one loads the model)
  for (const room of ['quiet', 'noisy']) {
    let right = 0; let all = 0; let ms = 0; let least = 1;
    for (const [i, p] of pieces.entries()) { const y = room === 'quiet' ? p.x : withNoise(p.x, 12, i + 1); const wav = makeWav(Int16Array.from(y, (v) => Math.max(-32768, Math.min(32767, v * 32767)))); const t = Date.now(); const { text } = await stt.transcribe(wav, {}); ms += Date.now() - t; const n = p.said.split(' ').length; const r = wordsRight(p.said, text); right += r * n; all += n; least = Math.min(least, r); }
    result[`${name} ${room}`] = { wordsRight: Number(((100 * right) / all).toFixed(1)), worstPiece: Number((100 * least).toFixed(1)), secondsPerMinute: Number((ms / 1000 / result.minutes).toFixed(1)) }; console.log(name, room, JSON.stringify(result[`${name} ${room}`]));
  }
  await stt.stop?.();
}
const g = result['small.en noisy']; result.pass = g.wordsRight >= 90 && g.secondsPerMinute < 30; if (arg('label')) fs.writeFileSync(new URL(`../results/${arg('label')}.json`, import.meta.url), `${JSON.stringify(result, null, 1)}\n`); console.log(result.pass ? 'PASS' : 'NOT'); process.exit(result.pass ? 0 : 1);
