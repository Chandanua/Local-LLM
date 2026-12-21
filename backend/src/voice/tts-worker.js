// P5.2: runs in a worker thread so that speech synthesis never blocks the event loop (book 8.11.2). Kokoro-82M, q8, on the CPU.
// The model is read from the local cache only: this process never downloads anything (npm run tts:fetch does that once).
import { parentPort, workerData } from 'node:worker_threads';
import { applyModelEnv } from './tts-env.js';

let loading = null;

async function load() {
  const t0 = performance.now();
  const { env } = await import('@huggingface/transformers');
  applyModelEnv(env, { cacheDir: workerData.cacheDir, allowRemote: workerData.allowRemote });
  const { KokoroTTS } = await import('kokoro-js');
  const { StyleTextToSpeech2Model, AutoTokenizer } = await import('@huggingface/transformers');
  // Built here, not with KokoroTTS.from_pretrained, only to set the ONNX thread count: the library default (every logical core) was
  // measured 25% slower than 2 to 4 threads on this laptop (eval/tts-bench.mjs).
  const model = await StyleTextToSpeech2Model.from_pretrained(workerData.modelId, {
    dtype: workerData.dtype,
    device: 'cpu',
    ...(workerData.threads ? { session_options: { intraOpNumThreads: workerData.threads } } : {}),
  });
  const tts = new KokoroTTS(model, await AutoTokenizer.from_pretrained(workerData.modelId));
  return { tts, loadMs: Math.round(performance.now() - t0) };
}

parentPort.on('message', async (msg) => {
  if (msg?.type !== 'synth') return;
  const { id, text, voice, speed } = msg;
  try {
    let loadMs = null;
    if (!loading) { loading = load(); loadMs = true; }
    let loaded;
    try { loaded = await loading; } catch (err) { loading = null; throw err; }
    if (loadMs) loadMs = loaded.loadMs;
    const t0 = performance.now();
    const out = await loaded.tts.generate(text, { voice, speed });
    const samples = new Float32Array(out.audio); // a copy that owns its buffer, so it can be handed over without copying again
    parentPort.postMessage({ type: 'audio', id, samples, rate: out.sampling_rate, ms: Math.round(performance.now() - t0), loadMs: typeof loadMs === 'number' ? loadMs : null }, [samples.buffer]);
  } catch (err) {
    parentPort.postMessage({ type: 'error', id, message: String(err?.message ?? err).slice(0, 300) });
  }
});
