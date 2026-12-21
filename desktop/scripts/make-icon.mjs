// Draws assets/icon.png (256 x 256): a cyan orb with a dark core, no image libraries. Run once: npm run icon.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const N = 256;
const px = Buffer.alloc(N * N * 4);
const mix = (a, b, t) => a + (b - a) * t;
for (let y = 0; y < N; y += 1) {
  for (let x = 0; x < N; x += 1) {
    const dx = x + 0.5 - N / 2; const dy = y + 0.5 - N / 2;
    const r = Math.hypot(dx, dy) / (N / 2);
    let rgba = [0, 0, 0, 0];
    if (r <= 1) {
      const edge = Math.min(1, (1 - r) * 40); // soft outer edge
      if (r > 0.72) rgba = [34, 211, 238, 255 * edge]; // ring: cyan
      else if (r > 0.64) rgba = [14, 116, 144, 255 * edge]; // thin darker ring
      else { const t = r / 0.64; rgba = [mix(8, 11, t), mix(20, 60, t), mix(32, 90, t), 255 * edge]; } // dark core, lighter to the rim
      const glow = Math.max(0, 1 - Math.hypot(dx + 38, dy + 44) / 60); // small highlight
      if (r <= 0.64) { rgba[0] += 60 * glow; rgba[1] += 150 * glow; rgba[2] += 170 * glow; }
    }
    const i = (y * N + x) * 4;
    px[i] = Math.min(255, rgba[0]); px[i + 1] = Math.min(255, rgba[1]); px[i + 2] = Math.min(255, rgba[2]); px[i + 3] = Math.min(255, rgba[3]);
  }
}
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y += 1) { raw[y * (N * 4 + 1)] = 0; px.copy(raw, y * (N * 4 + 1) + 1, y * N * 4, (y + 1) * N * 4); }
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icon.png');
fs.writeFileSync(out, png);
console.log(`wrote ${out} (${png.length} bytes)`);
