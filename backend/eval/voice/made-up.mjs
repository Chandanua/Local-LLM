// Makes the test speech with Kokoro (this laptop, files only, no sound): 16 kHz WAV files in D:\sherpa\test\made-up. A file that is there stays.
// node eval/voice/made-up.mjs [--threads 4]
import fs from 'node:fs';
import path from 'node:path';
import { createFullSpeed } from '../../src/voice/fullspeed.js';
import { applyModelEnv } from '../../src/voice/tts-env.js';
import { makeWav } from '../../src/voice/wav.js';
import { COMMANDS, NEAR, VOICES, IN } from './words.mjs';

const arg = (name, or) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
export const OUT = 'D:\\sherpa\\test\\made-up';
const SPEED = [1, 0.9, 1.15];

// 24 kHz -> 16 kHz (windowed sinc). By hand: the detector's library brings its own onnxruntime.dll and cannot be loaded in a process that already has Kokoro's.
export function to16k(x, rate = 24000) {
  const step = rate / 16000;
  const cut = 0.94 / step;
  const half = Math.ceil(16 * step);
  const out = new Float32Array(Math.floor(x.length / step));
  for (let i = 0; i < out.length; i++) {
    const at = i * step;
    let sum = 0;
    for (let k = Math.max(0, Math.ceil(at - half)); k <= Math.min(x.length - 1, Math.floor(at + half)); k++) {
      const d = k - at;
      const s = d === 0 ? cut : Math.sin(Math.PI * cut * d) / (Math.PI * d);
      sum += x[k] * s * (0.5 + 0.5 * Math.cos((Math.PI * d) / half));
    }
    out[i] = sum;
  }
  return out;
}

export async function openVoice({ cacheDir = 'D:\\kokoro', threads = 2 } = {}) {
  const { env, StyleTextToSpeech2Model, AutoTokenizer } = await import('@huggingface/transformers');
  applyModelEnv(env, { cacheDir, allowRemote: false });
  const { KokoroTTS } = await import('kokoro-js');
  const { phonemize } = await import('phonemizer');
  const id = 'onnx-community/Kokoro-82M-v1.0-ONNX';
  const model = await StyleTextToSpeech2Model.from_pretrained(id, { dtype: 'q8', device: 'cpu', session_options: { intraOpNumThreads: threads } });
  const tts = new KokoroTTS(model, await AutoTokenizer.from_pretrained(id));
  // -> Float32Array, 16 kHz. Hindi voices are not in kokoro-js' list, so the sounds are made here and handed to the model directly.
  return async (text, voice, speed = 1) => {
    let out;
    if (IN.includes(voice)) {
      const sounds = (await phonemize(text, 'en')).join(' ').replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l');
      out = await tts.generate_from_ids(tts.tokenizer(sounds, { truncation: true }).input_ids, { voice, speed });
    } else out = await tts.generate(text, { voice, speed });
    return to16k(out.audio, out.sampling_rate);
  };
}

export const wishes = () => {
  const list = [];
  // every voice says 12 of the 20 commands, so that every command is said by 18 voices or more
  VOICES.forEach((voice, v) => { for (let k = 0; k < 12; k++) { const c = (v * 7 + k) % COMMANDS.length; list.push({ kind: 'cmd', c, voice, speed: SPEED[(v + k) % 3], text: `${k % 4 === 3 ? 'Hey Jarvis' : 'Jarvis'}, ${COMMANDS[c].say}` }); } });
  VOICES.forEach((voice, v) => { for (let k = 0; k < 3; k++) { const c = (v + k * 3) % NEAR.length; list.push({ kind: 'near', c, voice, speed: 1, text: NEAR[c] }); } });
  VOICES.forEach((voice) => list.push({ kind: 'name', c: 0, voice, speed: 1, text: 'Jarvis.' }));
  return list.map((w) => ({ ...w, file: path.join(OUT, `${w.kind}-${String(w.c).padStart(2, '0')}-${w.voice}.wav`) }));
};

if (process.argv[1]?.endsWith('made-up.mjs')) {
  fs.mkdirSync(OUT, { recursive: true });
  await createFullSpeed({ log: console.log })(process.pid);
  const say = await openVoice({ threads: Number(arg('threads', 4)) });
  const t0 = Date.now();
  let n = 0;
  for (const w of wishes()) {
    if (fs.existsSync(w.file)) continue;
    fs.writeFileSync(w.file, makeWav(Array.from(await say(w.text, w.voice, w.speed), (s) => s * 32767)));
    if (++n % 50 === 0) console.log(n, Math.round((Date.now() - t0) / 1000), 's');
  }
  console.log('made', n, 'of', wishes().length, 'in', Math.round((Date.now() - t0) / 1000), 's');
}
