// P5.2: the one place that downloads the voice model. Kokoro-82M (q8, about 92 MB, Apache-2.0) goes to TTS_CACHE_DIR, then it is loaded and
// asked to say one sentence, so a broken download is found here and not in the middle of a chat. The backend itself never downloads.
import { loadConfig } from '../src/config/index.js';
import { TTS_DTYPE, TTS_MODEL_ID } from '../src/voice/voices.js';
import { applyModelEnv } from '../src/voice/tts-env.js';
import { existsSync, statSync } from 'node:fs';

const config = loadConfig({ ...process.env, API_TOKEN: process.env.API_TOKEN || 'x'.repeat(32) }); // only the TTS_* settings matter here
const { env } = await import('@huggingface/transformers');
applyModelEnv(env, { cacheDir: config.ttsCacheDir, allowRemote: true });
const { KokoroTTS } = await import('kokoro-js');
console.log(`Downloading ${TTS_MODEL_ID} (${TTS_DTYPE}) into ${config.ttsCacheDir} ...`);
let last = -10;
const tts = await KokoroTTS.from_pretrained(TTS_MODEL_ID, {
  dtype: TTS_DTYPE,
  device: 'cpu',
  progress_callback: (p) => { if (p.status === 'progress' && p.progress - last >= 10) { last = Math.floor(p.progress / 10) * 10; console.log(`  ${p.file} ${last}%`); } },
});
const t0 = performance.now();
const out = await tts.generate('Hello. This is your local assistant, speaking from this computer.', { voice: config.ttsVoice });
console.log(`Spoke ${(out.audio.length / out.sampling_rate).toFixed(1)} s of audio in ${Math.round(performance.now() - t0)} ms with voice ${config.ttsVoice}.`);
const file = config.ttsModelFile;
console.log(existsSync(file) ? `Model file present: ${file} (${Math.round(statSync(file).size / 1048576)} MB)` : `WARNING: expected model file not found at ${file}`);
