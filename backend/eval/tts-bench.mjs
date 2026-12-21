// P5.2: one variable at a time for speech speed. Usage: node eval/tts-bench.mjs [threads,...]   (0 = library default)
// Builds Kokoro the way kokoro-js does, but with a chosen number of ONNX threads, and reports the median real-time factor
// (time to synthesise / length of the audio; under 1 is faster than speaking). Reads the model from TTS_CACHE_DIR only.
import { applyModelEnv } from '../src/voice/tts-env.js';
import { TTS_DTYPE, TTS_MODEL_ID } from '../src/voice/voices.js';

const cacheDir = process.env.TTS_CACHE_DIR || 'D:\\kokoro';
const arena = process.argv[3] === 'noarena'; // memory arena off (BENCH variable: process memory)
const list = (process.argv[2] ?? '0,4,6').split(',').map(Number);
const S = ['First, write a short summary line that says what the change does.', 'Second, explain why the change was needed, not just what it does.', 'Third, keep each line short so that it is easy to read in a terminal.'];
const { env, StyleTextToSpeech2Model, AutoTokenizer } = await import('@huggingface/transformers');
applyModelEnv(env, { cacheDir });
const { KokoroTTS } = await import('kokoro-js');
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const n of list) {
  const t0 = performance.now();
  const model = await StyleTextToSpeech2Model.from_pretrained(TTS_MODEL_ID, { dtype: TTS_DTYPE, device: 'cpu', session_options: { ...(n ? { intraOpNumThreads: n } : {}), ...(arena ? { enableCpuMemArena: false, enableMemPattern: false } : {}) } });
  const tts = new KokoroTTS(model, await AutoTokenizer.from_pretrained(TTS_MODEL_ID));
  const loadMs = Math.round(performance.now() - t0);
  await tts.generate('Warm up.', { voice: 'af_heart' });
  const cpu0 = process.cpuUsage(); const w0 = performance.now(); const rtf = []; const ms = [];
  for (let r = 0; r < 3; r++) for (const s of S) { const a = performance.now(); const out = await tts.generate(s, { voice: 'af_heart' }); const took = performance.now() - a; ms.push(Math.round(took)); rtf.push(took / ((out.audio.length / out.sampling_rate) * 1000)); }
  const cpu = process.cpuUsage(cpu0); const wall = (performance.now() - w0) / 1000;
  console.log(`threads ${n || 'default'}: load ${loadMs} ms; median ${med(ms)} ms per sentence; RTF median ${med(rtf).toFixed(2)} (min ${Math.min(...rtf).toFixed(2)}, max ${Math.max(...rtf).toFixed(2)}); ${((cpu.user + cpu.system) / 1e6 / wall).toFixed(1)} cores busy; process memory now ${Math.round(process.memoryUsage().rss / 1048576)} MB, peak ${Math.round(process.resourceUsage().maxRSS / 1024)} MB`);
  await model.dispose?.();
  if (list.length > 1) break; // peak memory is only meaningful for one model per process
}
