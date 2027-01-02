/* global atob, btoa, OfflineAudioContext */
// How often other people's speech wakes him: LibriSpeech test-clean (CC BY 4.0, 5.4 hours of read English, 40 speakers) -> both detectors -> only where they say "maybe" the real ear process and the speech model with his words.
//   node eval/voice/false-wakes.mjs [--model D:\whisper\models\ggml-base.en.bin] [--label X]       No speakers, no microphone. The sound files are unpacked beside the archive, never in the project.
// Gate (written before the first run): at most 1 false wake in 8 hours after both checks.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createStartApps } from '../../src/sandbox/start-apps.js';
import { callOf, hisWords } from '../../src/voice/name.js';
import { createStt } from '../../src/voice/stt.js';
import { createBoth } from '../../src/voice/wake.js';
import { makeWav } from '../../src/voice/wav.js';
import { RATE, openEar } from './ear-run.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const ROOT = 'D:\\sherpa\\test\\libri'; const RAW = path.join(ROOT, 'files'); const PCM = path.join(ROOT, 'pcm'); const model = arg('model', 'D:\\whisper\\models\\ggml-base.en.bin');
if (!fs.existsSync(RAW)) { fs.mkdirSync(RAW); execFileSync('C:\\Windows\\System32\\tar.exe', ['-xzf', path.join(ROOT, 'test-clean.tar.gz'), '-C', RAW]); }
const flacs = fs.readdirSync(RAW, { recursive: true }).filter((f) => f.endsWith('.flac')).sort();
fs.mkdirSync(PCM, { recursive: true });
const todo = flacs.filter((f) => !fs.existsSync(path.join(PCM, path.basename(f, '.flac'))));
if (todo.length) { // this PC has no FLAC reader: the browser that is here anyway can read them
  const browser = await chromium.launch({ channel: 'msedge', headless: true }); const page = await browser.newPage();
  for (const f of todo) {
    const out = await page.evaluate(async (b64) => {
      const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer; const x = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf)).getChannelData(0);
      const bytes = new Uint8Array(Int16Array.from(x, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768)))).buffer); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s);
    }, fs.readFileSync(path.join(RAW, f)).toString('base64'));
    fs.writeFileSync(path.join(PCM, path.basename(f, '.flac')), Buffer.from(out, 'base64'));
  }
  await browser.close();
}
const read = (f) => { const b = fs.readFileSync(path.join(PCM, f)); return Int16Array.from({ length: b.length >> 1 }, (_, i) => b.readInt16LE(i * 2)); };
const [part, parts] = (arg('part') || '1/1').split('/').map(Number); const all = fs.readdirSync(PCM).sort(); const files = all.filter((_, i) => Math.floor((i * parts) / all.length) === part - 1); // --part 2/6: one piece at a time, the last one adds up
const wake = createBoth('D:\\sherpa'); const maybe = []; let secs = 0;
for (const f of files) { // one long stream, as in a room: the detectors are only reset after they spoke up
  const s = read(f); secs += s.length / RATE; const x = Float32Array.from(s, (v) => v / 32768);
  for (let i = 0; i < x.length; i += 1600) if (wake.feed(x.subarray(i, i + 1600))) { maybe.push({ f, at: i }); wake.reset(); }
}
const apps = (await createStartApps().list()).map((a) => a.name); const prompt = hisWords({ names: ['Jarvis'], apps });
const stt = createStt({ url: 'http://127.0.0.1:8099', bin: 'D:\\whisper\\Release\\whisper-server.exe', model, log: { log() {}, warn() {}, error() {} } });
const ear = await openEar(); let woke = 0; const through = []; const heard = [];
for (const { f, at } of maybe) { // from 4 s before the place to 20 s after it, with a second of silence at the end
  const s = read(f); const from = Math.max(0, at - 4 * RATE); const cut = s.subarray(from, at + 20 * RATE); const x = new Int16Array(cut.length + RATE * 1.5); x.set(cut);
  const events = await ear.play(x, { wait: 3000 }); if (!events.some((e) => e.type === 'wake')) continue;
  woke += 1; const said = events.find((e) => e.type === 'said'); if (!said) continue; const pcm = Buffer.from(said.audio, 'base64');
  const { text } = await stt.transcribe(makeWav(Int16Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2))), { prompt }); const call = callOf(text, ['Jarvis']);
  heard.push(`${call.named ? 'THROUGH' : 'stopped'} ${f} ${text}`); if (call.named) through.push(f);
}
await ear.close(); stt.stop();
const mine = { secs, clips: files.length, maybe: maybe.length, woke, through, heard }; const pieceOf = (k) => path.join(ROOT, `piece-${arg('label')}-${k}-of-${parts}.json`);
if (parts > 1) { fs.writeFileSync(pieceOf(part), JSON.stringify(mine)); const there = Array.from({ length: parts }, (_, k) => pieceOf(k + 1)).filter((f) => fs.existsSync(f)); console.log(JSON.stringify({ part, clips: mine.clips, maybe: mine.maybe, woke, through: through.length })); if (there.length < parts) process.exit(0); const p = there.map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))); const sum = (k) => p.reduce((n, x) => n + x[k], 0); Object.assign(mine, { secs: sum('secs'), clips: sum('clips'), maybe: sum('maybe'), woke: sum('woke'), through: p.flatMap((x) => x.through), heard: p.flatMap((x) => x.heard) }); }
const hours = mine.secs / 3600; const result = { model: path.basename(model), hours: Number(hours.toFixed(2)), clips: mine.clips, maybe: mine.maybe, woke: mine.woke, through: mine.through.length, per8Hours: Number(((8 * mine.through.length) / hours).toFixed(2)) };
console.log(mine.heard.join('\n')); console.log(JSON.stringify(result)); if (arg('label')) fs.writeFileSync(new URL(`../results/${arg('label')}.json`, import.meta.url), JSON.stringify(result, null, 1));
process.exit(0);
