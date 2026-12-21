// P5.1: the voice activity detector runs in the browser and loads its model and WebAssembly from our own server
// (public/vad), so voice works with no network. Run before dev and build; the copies are not committed.
import { copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const vad = path.join(root, 'node_modules', '@ricky0123', 'vad-web', 'dist');
const ort = path.join(root, 'node_modules', 'onnxruntime-web', 'dist');
const out = path.join(root, 'public', 'vad');
mkdirSync(out, { recursive: true });
for (const [dir, name] of [[vad, 'vad.worklet.bundle.min.js'], [vad, 'silero_vad_v5.onnx'], [ort, 'ort-wasm-simd-threaded.wasm'], [ort, 'ort-wasm-simd-threaded.mjs']]) {
  copyFileSync(path.join(dir, name), path.join(out, name));
}
console.log(`[voice] VAD files copied to ${path.relative(root, out)}`);
