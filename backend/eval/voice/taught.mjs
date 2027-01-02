// "Teach Jarvis my voice" with made-up voices, the real speech model and the real ear: does the lesson go through, and is the name found at least as often afterwards?
//   node eval/voice/taught.mjs [--voices hf_alpha,hm_psi,bm_lewis,af_nicole] [--model <whisper bin>]      No sound comes out; the lesson lies under %TEMP% and is thrown away.
// Gates (written before the first run), for every voice: 30 of 30 steps taken at the first or second try; the name in NEW sentences found at least as often after the lesson as before;
//   words that only sound like the name ("Java is ...", "The service ..."): not one more taken for him after the lesson; "Forget my voice" leaves 0 files.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEarCount } from '../../src/voice/ear-count.js';
import { callOf, hisWords } from '../../src/voice/name.js';
import { createVoiceProfile, STEPS } from '../../src/voice/profile.js';
import { createStt } from '../../src/voice/stt.js';
import { loadConfig } from '../../src/config/index.js';
import { makeWav, withSilence } from '../../src/voice/wav.js';
import { openVoice } from './made-up.mjs';
import { withNoise } from './wake-rate.mjs';
import { COMMANDS, NEAR } from './words.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const config = loadConfig({ ...process.env, API_TOKEN: 'made-up-token-for-this-check-0123456789abcdef' }); const model = arg('model', 'D:\\whisper\\models\\ggml-base.en.bin'); const voices = arg('voices', 'hf_alpha,hm_psi,bm_lewis,af_nicole').split(',');
const stt = createStt({ url: 'http://127.0.0.1:8097', bin: config.sttBin, model, threads: config.sttThreads, log: { log() {}, warn() {}, error() {} } }); const say = await openVoice({ threads: 4 }); const prompt = hisWords({ names: ['Jarvis'] });
const wav = (x) => withSilence(makeWav(Float32Array.from(x, (v) => Math.max(-32768, Math.min(32767, v * 32767))), 16000), 300);
const loud = (x, k) => x.map((v) => v * k);
const WAY = { close: (x) => x, far: (x, i) => withNoise(loud(x, 0.2), 18, i + 1), soft: (x) => loud(x, 0.3), music: (x, i) => withNoise(x, 10, i + 50), line: (x) => x };
const hears = async (x) => (await stt.transcribe(wav(x), { prompt })).text;
const found = (texts, learnt) => texts.filter((t) => callOf(t, ['Jarvis'], { learnt }).named).length;
let red = 0;
try {
  for (const voice of voices) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-taught-')); const p = createVoiceProfile({ dir, transcribe: (b, o) => stt.transcribe(b, o), prompt: async () => prompt, listen: createEarCount({ dir: config.earDir }) });
    let taken = 0; const no = [];
    for (const [i, s] of STEPS.entries()) {
      let out; for (const more of [0, 0.07]) { out = await p.save(s.id, wav(WAY[s.way](await say(`${s.say.replace(/\.$/, '')}.`, voice, 0.85 + (i % 5) * 0.08 + more), i))); if (out.ok) break; }
      if (out.ok) taken += 1; else no.push(`${s.id}: ${out.again}`);
    }
    const done = await p.finish(); const { spellings = [], level = 0 } = p.learned();
    const news = []; for (const [i, c] of COMMANDS.slice(0, 10).entries()) news.push(await hears(WAY[i % 2 ? 'music' : 'close'](await say(`Jarvis, ${c.say}`, voice, 1.05), i + 90)));
    for (let i = 0; i < 6; i += 1) news.push(await hears(WAY[['close', 'far', 'music'][i % 3]](await say('Jarvis.', voice, 0.95 + i * 0.05), i + 70)));
    const near = []; for (const n of NEAR) near.push(await hears(await say(n, voice, 1)));
    const before = found(news, []); const after = found(news, spellings); const nearBefore = found(near, []); const nearAfter = found(near, spellings);
    p.forget(); const left = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
    const ok = taken === STEPS.length && done.ok && after >= before && nearAfter <= nearBefore && left === 0; if (!ok) red += 1;
    console.log(JSON.stringify({ voice, ok, taken: `${taken} of ${STEPS.length}`, no, result: done.result ?? done.error, spellings, level, named: { before, after, of: news.length }, near: { before: nearBefore, after: nearAfter, of: near.length }, left }));
    fs.rmSync(dir, { recursive: true, force: true }); // only the folder made above
  }
} finally { await stt.stop?.(); }
console.log(red ? `${red} of ${voices.length} red` : 'all green'); process.exit(red ? 1 : 0);
