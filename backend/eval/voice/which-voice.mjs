#!/usr/bin/env node
// Which of the four calm British men speaks most clearly? The real way to a spoken answer (words as said, Kokoro, studio treatment) for 24 sentences as Jarvis says
// them, then whisper writes down what it hears, clean and with a noisy room. Also: is every sentence equally loud, and how long are the stops inside an answer?
//   node eval/voice/which-voice.mjs [--voices bm_george,bm_daniel,bm_lewis,bm_fable] [--keep <folder>] [--only-stops] > result.json      (nothing is played; --keep writes one answer per voice)
// Gates (I6): the chosen voice has at least 95 of 100 words right in a quiet room; 90% of the stops between two sentences at most 0.6 s; every sentence within 3 dB.
import fs from 'node:fs';
import path from 'node:path';
import { createFullSpeed } from '../../src/voice/fullspeed.js';
import { createSentenceChunker } from '../../src/voice/sentences.js';
import { createStt } from '../../src/voice/stt.js';
import { createTts } from '../../src/voice/tts.js';
import { makeWav } from '../../src/voice/wav.js';
import { to16k } from './made-up.mjs';
import { withNoise } from './wake-rate.mjs';

const arg = (name, other) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? other : process.argv[i + 1]; };
const voices = arg('voices', 'bm_george,bm_daniel,bm_lewis,bm_fable').split(','); const keep = arg('keep', ''); const onlyStops = process.argv.includes('--only-stops');
// one answer = sentences that follow each other
const ANSWERS = [
  ['The notes are on your desktop.', 'I made four pages from the lecture, with a short summary at the top.', 'Shall I send them to the printer as well?'],
  ['You have two things today.', 'The seminar begins at ten in the morning, and the lab record is due before five.', 'I can remind you half an hour earlier.'],
  ['That folder holds ninety photographs and three videos.', 'Nothing was deleted.', 'I sorted them by month, so the newest pictures come first.', 'Say undo to take it back.'],
  ['The battery is at forty percent and it is not charging.', 'At this speed it lasts about two more hours.'],
  ['I could not open that page, because the internet is not there.', 'Please look at the cable or the wireless switch.', 'I will try again in five minutes.'],
  ['Photosynthesis turns light, water and carbon dioxide into sugar and oxygen.', 'It happens in the green parts of a plant.', 'Most of the work is done in the morning.'],
  ['The meeting was moved from Tuesday to Thursday.', 'Everybody except the treasurer has already answered.', 'Shall I write a short message to ask?'],
  ['Your computer is fine.', 'The disk has plenty of room, and the last update was installed on Sunday.', 'There is nothing you need to do.'],
];
const words = (t) => t.toLowerCase().replace(/(\d+)\s*%/g, '$1 percent').replace(/co2/g, 'carbon dioxide').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => ({ 2: 'two', 3: 'three', 4: 'four', 5: 'five', 10: 'ten', 40: 'forty', 90: 'ninety' })[w] ?? w);
function wrongWords(a, b) { // how many words were added, lost or changed
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}
const QUIET = 0.005; const db = (v) => 20 * Math.log10(v || 1e-9); const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n; const sorted = (list) => [...list].sort((a, b) => a - b); const part = (list, p) => sorted(list)[Math.min(list.length - 1, Math.floor(list.length * p))];

const tts = createTts({ cacheDir: 'D:\\kokoro', modelFile: 'D:\\kokoro\\onnx-community\\Kokoro-82M-v1.0-ONNX\\onnx\\model_quantized.onnx', threads: 4, fullSpeed: createFullSpeed({ log() {} }), log() {} });
const stt = createStt({ url: 'http://127.0.0.1:8099', bin: 'D:\\whisper\\Release\\whisper-server.exe', model: arg('model', 'D:\\whisper\\models\\ggml-small.en.bin'), threads: 8, log: { log() {}, warn() {}, error() {} } });
const hear = async (x) => (await stt.transcribe(makeWav(Int16Array.from(x, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)))), 16000))).text;
const out = {}; const misses = [];
try {
  await tts.synthesize('Yes.');
  for (const voice of voices) {
    const r = { words: 0, wrong: 0, wrongNoisy: 0, loud: [], stops: [], speed: [] }; const all = [];
    for (const answer of ANSWERS) {
      let clock = 0; let endsAt = null; const made = [];
      const pieces = []; const cut = createSentenceChunker((p) => pieces.push(p)); cut.push(answer.join(' ')); cut.end(); // cut as the app cuts it: a very short sentence goes with the next one
      for (const text of pieces) { // as in the app: the next sentence is made while this one is heard
        const one = await tts.synthesize(text, { voice }); const pcm = one.wav.subarray(44); const x = Float32Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2) / 32768);
        let a = 0; while (a < x.length && Math.abs(x[a]) < QUIET) a += 1; let b = x.length - 1; while (b > a && Math.abs(x[b]) < QUIET) b -= 1;
        clock += one.ms; r.speed.push(one.ms / one.audioMs); const starts = endsAt === null ? clock : Math.max(endsAt.file, clock);
        if (endsAt !== null) r.stops.push(starts + a / one.rate * 1000 - endsAt.voice);
        endsAt = { file: starts + one.audioMs, voice: starts + b / one.rate * 1000 };
        let sum = 0; let n = 0; for (let i = a; i <= b; i += 1) if (Math.abs(x[i]) > QUIET) { sum += x[i] ** 2; n += 1; } r.loud.push(db(Math.sqrt(sum / n)));
        made.push({ text, x: to16k(x, one.rate) }); for (const v of x) all.push(v);
      }
      for (const { text, x } of onlyStops ? [] : made) { const want = words(text); r.words += want.length; const quiet = await hear(x); const q = wrongWords(want, words(quiet)); r.wrong += q; if (q) misses.push(`${voice} | ${text} | ${quiet}`); r.wrongNoisy += wrongWords(want, words(await hear(withNoise(x, 5, 11)))); }
    }
    if (keep) { fs.mkdirSync(keep, { recursive: true }); fs.writeFileSync(path.join(keep, `${voice}.wav`), makeWav(Int16Array.from(all, (v) => Math.round(v * 32767)), 24000)); }
    out[voice] = { rightQuiet: round(100 * (1 - r.wrong / r.words)), rightNoisyRoom: round(100 * (1 - r.wrongNoisy / r.words)), loudSpreadDb: round(Math.max(...r.loud) - Math.min(...r.loud)), stopMs50: Math.round(part(r.stops, 0.5)), stopMs90: Math.round(part(r.stops, 0.9)), stopsUnder600: round(100 * r.stops.filter((v) => v <= 600).length / r.stops.length), makeTimePerSecond: round(part(r.speed, 0.5), 2) };
    console.error(voice, JSON.stringify(out[voice]));
  }
} finally { await tts.stop?.(); await stt.stop?.(); }
console.error(misses.join('\n')); console.log(JSON.stringify({ sentences: ANSWERS.flat().length, voices: out }, null, 1)); process.exit(0);
