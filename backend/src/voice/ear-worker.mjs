// Part 5: the ear as a process of its own (its library and Kokoro's cannot live in one). The desktop app starts it and owns the microphone.
//   in : frames [length u32][kind u8][body]. Kind 0 = sound, 16 kHz, 16 bit. Kind 1 = one word: "go" (the talk is over, wait for the name),
//        "hold" (somebody else listens), "strict" / "normal" (he speaks himself: only a loud clear voice counts).
//   out: one JSON line for each event: ready, wake, start, said { audio: base64, 16 kHz 16 bit }, nothing, error.
// It opens no port, asks no address and writes no file.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createEar } from './ear.js';
import { createFrames } from './frames.js';
import { createWake, RATE } from './wake.js';

const dir = process.argv[2] || 'D:\\sherpa';
const say = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
const quit = (error) => { say({ type: 'error', error }); process.exitCode = 1; };

// 0.45 s of silence ends a sentence (people stop shortly after "Jarvis,"). Two detectors: the normal one, and a strict one for while he speaks himself.
export function createVoice(model, { silence = 0.45, threads = 1, normal = 0.4, hard = 0.75 } = {}) {
  const { Vad } = createRequire(import.meta.url)('sherpa-onnx-node');
  const make = (threshold, least) => new Vad({ sileroVad: { model, threshold, minSilenceDuration: silence, minSpeechDuration: least, windowSize: 512, maxSpeechDuration: 20 }, sampleRate: RATE, numThreads: threads, provider: 'cpu', debug: 0 }, 30);
  const both = [make(normal, 0.2), make(hard, 0.3)];
  let vad = both[0];
  let begun = 0; // where this detector began, in samples since reset()
  let fed = 0;
  let rest = new Float32Array(0);
  const fresh = () => { vad.reset(); begun = fed; };
  return {
    feed(samples) {
      const list = new Float32Array(rest.length + samples.length);
      list.set(rest);
      list.set(samples, rest.length);
      let at = 0;
      for (; at + 512 <= list.length; at += 512) vad.acceptWaveform(list.slice(at, at + 512));
      rest = list.slice(at);
      fed += at;
      const done = [];
      while (!vad.isEmpty()) { const s = vad.front(false); vad.pop(); done.push({ start: begun + s.start, end: begun + s.start + s.samples.length }); }
      return done;
    },
    speaking: () => vad.isDetected(),
    reset() { fed = 0; rest = new Float32Array(0); fresh(); },
    strict(yes) { const next = both[yes ? 1 : 0]; if (next !== vad) { vad = next; fresh(); } },
  };
}

if (process.argv[1]?.endsWith('ear-worker.mjs')) {
  const words = path.join(dir, 'kws-zh-en');
  const voiceModel = path.join(dir, 'silero_vad.onnx');
  if (!fs.existsSync(path.join(words, 'tokens.txt')) || !fs.existsSync(voiceModel)) quit('no-model');
  else {
    const ear = createEar({
      detector: createWake({ dir: words }), voice: createVoice(voiceModel),
      send: (e) => say(e.type === 'said' ? { type: 'said', audio: Buffer.from(Int16Array.from(e.samples, (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)))).buffer).toString('base64') } : e),
    });
    process.stdin.on('data', createFrames((kind, body) => {
      if (kind === 1) { const word = body.toString(); if (word === 'go') ear.go(); else if (word === 'hold') ear.hold(); else ear.strict(word === 'strict'); return; }
      const samples = new Float32Array(body.length >> 1);
      for (let i = 0; i < samples.length; i++) samples[i] = body.readInt16LE(i * 2) / 32768;
      ear.feed(samples);
    }));
    process.stdin.on('end', () => process.exit(0)); // the app is gone
    say({ type: 'ready' });
  }
}
