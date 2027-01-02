// Draws his icon, a cyan orb with a dark core, without any image library: assets/icon.png (256 x 256, for windows, tray and messages) and assets/icon.ico (every size Windows asks for, each
// drawn by itself, so the small ones are sharp too; for the shortcuts). Run once: npm run icon.   [--look <png>] also puts all sizes side by side on a light and a dark ground.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mix = (a, b, t) => a + (b - a) * t;
const FINE = 4; // each pixel is the average of 4 x 4 points: round edges stay smooth

// one point of the picture, -1..1 in both directions -> [r, g, b] or null outside
function point(x, y, small) {
  const r = Math.hypot(x, y); if (r > 1) return null;
  const core = small ? 0.62 : 0.64; const rim = small ? 0.68 : 0.72; // in small sizes the thin ring would only blur
  if (r > rim) return [34, 211, 238];
  if (r > core) return [14, 116, 144];
  const t = r / core; const glow = Math.max(0, 1 - Math.hypot(x + 0.3, y + 0.345) / 0.47) * (small ? 1.25 : 1);
  return [mix(8, 11, t) + 60 * glow, mix(20, 60, t) + 150 * glow, mix(32, 90, t) + 170 * glow].map((v) => Math.min(255, v));
}
export function draw(n) { // -> RGBA
  const px = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    let hit = 0; const sum = [0, 0, 0];
    for (let b = 0; b < FINE; b += 1) for (let a = 0; a < FINE; a += 1) { const c = point(((x + (a + 0.5) / FINE) / n) * 2 - 1, ((y + (b + 0.5) / FINE) / n) * 2 - 1, n <= 32); if (c) { hit += 1; for (let i = 0; i < 3; i += 1) sum[i] += c[i]; } }
    const at = (y * n + x) * 4; if (hit) { for (let i = 0; i < 3; i += 1) px[at + i] = Math.round(sum[i] / hit); px[at + 3] = Math.round((255 * hit) / (FINE * FINE)); }
  }
  return px;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]); };
function png(px, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y += 1) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function bitmap(px, n) { // the old form Windows reads everywhere: header, rows from the bottom in BGRA, an empty mask
  const head = Buffer.alloc(40); head.writeUInt32LE(40, 0); head.writeInt32LE(n, 4); head.writeInt32LE(n * 2, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14);
  const rows = Buffer.alloc(n * n * 4); for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { const from = ((n - 1 - y) * n + x) * 4; const to = (y * n + x) * 4; rows[to] = px[from + 2]; rows[to + 1] = px[from + 1]; rows[to + 2] = px[from]; rows[to + 3] = px[from + 3]; }
  return Buffer.concat([head, rows, Buffer.alloc((Math.ceil(n / 32) * 4) * n)]);
}
export const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
export function ico(sizes = SIZES) {
  const pics = sizes.map((n) => (n === 256 ? png(draw(n), n, n) : bitmap(draw(n), n))); const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4); let at = head.length;
  sizes.forEach((n, i) => { const e = 6 + 16 * i; head[e] = n % 256; head[e + 1] = n % 256; head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(pics[i].length, e + 8); head.writeUInt32LE(at, e + 12); at += pics[i].length; });
  return Buffer.concat([head, ...pics]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
  for (const [name, data] of [['icon.png', png(draw(256), 256, 256)], ['icon.ico', ico()]]) { fs.writeFileSync(path.join(assets, name), data); console.log(`wrote ${name} (${data.length} bytes)`); }
  const look = process.argv.indexOf('--look');
  if (look > 0) {
    const w = SIZES.reduce((s, n) => s + n + 12, 12); const h = 2 * 280; const sheet = Buffer.alloc(w * h * 4);
    for (const [row, ground] of [[0, [243, 243, 243]], [1, [32, 32, 32]]]) { for (let y = row * 280; y < (row + 1) * 280; y += 1) for (let x = 0; x < w; x += 1) { const i = (y * w + x) * 4; sheet.set([...ground, 255], i); }
      let left = 12; for (const n of SIZES) { const px = draw(n); for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { const from = (y * n + x) * 4; const to = ((row * 280 + 12 + y) * w + left + x) * 4; const a = px[from + 3] / 255; for (let i = 0; i < 3; i += 1) sheet[to + i] = Math.round(mix(sheet[to + i], px[from + i], a)); } left += n + 12; } }
    fs.writeFileSync(process.argv[look + 1], png(sheet, w, h));
  }
}
