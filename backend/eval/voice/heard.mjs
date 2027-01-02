// What he really understands: made-up clip -> the real ear process -> the speech model with his words -> his name taken off -> the right command? No speakers, no microphone, no model on the graphics card.
//   node eval/voice/heard.mjs [--model D:\whisper\models\ggml-base.en.bin] [--noise] [--every 2] [--wrong <file>] [--label X]
// Gate (words.mjs, written before the first run): at least 18 of 20 commands right = 90 of 100 clips; words that only sound like the name: at most 2 of 100 get through both checks.
// The app names are those of this PC's Start menu, as in the app. They stay on the screen of this run: the result file holds only numbers.
import fs from 'node:fs';
import path from 'node:path';
import { appSaid, callOf, hisWords } from '../../src/voice/name.js';
import { createStt } from '../../src/voice/stt.js';
import { makeWav } from '../../src/voice/wav.js';
import { createStartApps } from '../../src/sandbox/start-apps.js';
import { RATE, openEar, readWav } from './ear-run.mjs';
import { withNoise } from './wake-rate.mjs';
import { COMMANDS } from './words.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const CLIPS = arg('dir', 'D:\\sherpa\\test\\made-up'); const model = arg('model', 'D:\\whisper\\models\\ggml-base.en.bin'); const noise = process.argv.includes('--noise'); const every = Number(arg('every', 1));
const apps = (await createStartApps().list()).map((a) => ({ name: a.name })); const names = ['Jarvis']; const prompt = process.argv.includes('--no-prompt') ? '' : hisWords({ names, apps: apps.map((a) => a.name) });
const stt = createStt({ url: 'http://127.0.0.1:8099', bin: 'D:\\whisper\\Release\\whisper-server.exe', model, threads: Number(arg('threads', 8)), log: { log() {}, warn() {}, error() {} } });
const ear = await openEar(); const wrong = []; const ms = [];
const per = COMMANDS.map(() => ({ right: 0, maybe: 0, all: 0 })); const sum = { cmd: 0, woke: 0, named: 0, right: 0, maybe: 0, near: 0, nearWoke: 0, nearNamed: 0, name: 0, nameOk: 0 };
const fits = (text, want) => want.every((group) => group.some((w) => text.toLowerCase().includes(w)));
const files = fs.readdirSync(CLIPS).filter((f) => f.endsWith('.wav')).filter((f, i) => i % every === 0);
await stt.transcribe(makeWav(new Float32Array(RATE)), {}).catch(() => {}); // warm
for (const [i, f] of files.entries()) {
  const [, kind, nn] = f.match(/^(\w+?)-(\d+)-(\w+)\.wav$/); const s = readWav(path.join(CLIPS, f));
  let x = new Float32Array(s.length + RATE * 2); for (let j = 0; j < s.length; j += 1) x[j + RATE / 4] = s[j] / 32768; if (noise) x = withNoise(x, 15, i + 1);
  const events = await ear.play(Int16Array.from(x, (v) => Math.round(v * 32767)), { more: 200, wait: 1500 });
  const woke = events.some((e) => e.type === 'wake'); let named = false; let text = ''; let maybe = null;
  for (const [n, e] of events.filter((e2) => e2.type === 'said').entries()) {
    const t0 = performance.now(); const pcm = Buffer.from(e.audio, 'base64'); const out = await stt.transcribe(makeWav(Int16Array.from({ length: pcm.length >> 1 }, (_, k) => pcm.readInt16LE(k * 2))), { prompt }); ms.push(performance.now() - t0);
    let t = out.text; if (n === 0) { const call = callOf(t, names); named = call.named; if (!named) { text = t; break; } t = call.text; }
    const said = appSaid(t, apps); text = `${text} ${said.text}`.trim(); maybe ??= said.maybe;
  }
  sum[kind] += 1;
  if (kind === 'near') { sum.nearWoke += woke ? 1 : 0; sum.nearNamed += named ? 1 : 0; if (woke) wrong.push(`${f}\t${named ? 'THROUGH' : 'stopped'}\t${text}`); continue; }
  if (kind === 'name') { if (named && !text) sum.nameOk += 1; else wrong.push(`${f}\t${woke ? 'woke' : 'asleep'}\t${text}`); continue; }
  const c = per[Number(nn)] ?? per[0]; const want = COMMANDS[Number(nn)].want; const ok = named && fits(text, want); const asked = named && !ok && maybe && fits(maybe.text, want);
  sum.woke += woke ? 1 : 0; sum.named += named ? 1 : 0; c.all += 1; if (ok) { c.right += 1; sum.right += 1; } else if (asked) { c.maybe += 1; sum.maybe += 1; }
  if (!ok) wrong.push(`${f}\t${!woke ? 'asleep' : named ? (asked ? 'asks' : 'wrong') : 'no name'}\t${COMMANDS[Number(nn)].say}\t${text}`);
}
await ear.close(); stt.stop(); ms.sort((a, b) => a - b);
const pct = (a, b) => Number(((100 * a) / Math.max(1, b)).toFixed(1)); const good = per.filter((c) => c.all && c.right + c.maybe >= 0.8 * c.all).length;
const result = { model: path.basename(model), noise, prompt: Boolean(prompt), clips: files.length, woke: pct(sum.woke, sum.cmd), named: pct(sum.named, sum.cmd), right: pct(sum.right, sum.cmd), asks: pct(sum.maybe, sum.cmd), commandsGood: `${good} of ${per.length}`, onlyName: `${sum.nameOk} of ${sum.name}`, nearThroughFirst: `${sum.nearWoke} of ${sum.near}`, nearThroughBoth: `${sum.nearNamed} of ${sum.near}`, msMedian: Math.round(ms[ms.length >> 1]), ms95: Math.round(ms[Math.floor(ms.length * 0.95)]), perCommand: Object.fromEntries(COMMANDS.map((c, i) => [c.say, `${per[i].right}+${per[i].maybe} of ${per[i].all}`])) };
console.log(JSON.stringify(result, null, 1)); if (arg('wrong')) fs.writeFileSync(arg('wrong'), wrong.join('\n'));
if (arg('label')) fs.writeFileSync(new URL(`../results/${arg('label')}.json`, import.meta.url), JSON.stringify(result, null, 1));
process.exit(0);
