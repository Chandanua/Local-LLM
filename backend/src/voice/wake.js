// Part 5: the small detector that waits for the name. It knows no words, only how close the last second of sound is to "Jarvis"; a hit is a
// "maybe" that the speech model checks (docs/design/voice.md). Runs in the ear process only: its library and Kokoro's cannot share a process.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export const RATE = 16000;
// Every way the name may sound, spelled for the model (ARPAbet sounds). One line may carry its own weight (:) and threshold (#).
const SOUNDS = ['JH AA1 R V AH0 S', 'JH AA1 R V IH0 S', 'JH AA1 V IH0 S', 'JH AA1 R W IH0 S', 'JH AA1 R V IY0 S'];
const pick = (dir, part) => { const all = fs.readdirSync(dir).filter((f) => f.startsWith(part) && f.endsWith('.onnx') && f.includes('chunk-16')); return path.join(dir, all.find((f) => f.includes('int8')) ?? all[0]); };

export function wakeConfig({ dir, sounds = SOUNDS, score = 1.5, threshold = 0.15, threads = 1, paths = 4 }) {
  return {
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: { transducer: { encoder: pick(dir, 'encoder'), decoder: pick(dir, 'decoder'), joiner: pick(dir, 'joiner') }, tokens: path.join(dir, 'tokens.txt'), numThreads: threads, provider: 'cpu', debug: 0 },
    maxActivePaths: paths, numTrailingBlanks: 1, keywordsScore: score, keywordsThreshold: threshold,
    keywordsBuf: `${sounds.join('\n')}\n`, keywordsBufSize: Buffer.byteLength(`${sounds.join('\n')}\n`),
  };
}

// Two detectors side by side, a hit of either is a "maybe": one knows sounds, the other letters, and they miss different voices. Chosen with
// eval/voice/wake-rate.mjs on half of the voices, judged on the other half: 99.0 of 100 heard, 95.9 with noise (the first alone: 93.8 and 79.0).
// The level comes from "Teach Jarvis my voice": 0 for everybody, 1 and 2 more willing, for a voice it misses too often. The speech model still checks every hit.
export const WILLING = [{ score: 2.5, threshold: 0.07 }, { score: 3, threshold: 0.05 }, { score: 3.5, threshold: 0.03 }];
export const wakeModels = (dir, level = 0) => [
  { dir: path.join(dir, 'kws-zh-en'), ...(WILLING[level] ?? WILLING[0]) },
  { dir: path.join(dir, 'kws-gigaspeech'), sounds: ['▁JA R VI S', '▁JA R V IS'], ...(WILLING[level] ?? WILLING[0]) },
];
export const hasWake = (dir) => wakeModels(dir).every((m) => fs.existsSync(path.join(m.dir, 'tokens.txt')));
export function createBoth(dir, level = 0) {
  const all = wakeModels(dir, level).map(createWake);
  return { feed: (samples) => all.map((w) => w.feed(samples)).some(Boolean), reset() { for (const w of all) w.reset(); } };
}

// -> { feed(samples) -> true when the name may have been said, reset() }
export function createWake(options) {
  const { KeywordSpotter } = createRequire(import.meta.url)('sherpa-onnx-node');
  const spotter = new KeywordSpotter(wakeConfig(options));
  let stream = spotter.createStream();
  return {
    feed(samples) {
      stream.acceptWaveform({ sampleRate: RATE, samples });
      let hit = false;
      while (spotter.isReady(stream)) {
        spotter.decode(stream);
        if (spotter.getResult(stream).keyword) { hit = true; spotter.reset(stream); }
      }
      return hit;
    },
    reset() { stream = spotter.createStream(); },
  };
}
