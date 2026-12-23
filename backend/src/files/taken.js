// When a picture was taken: written in the picture itself (EXIF), else in its name, as phones and WhatsApp write it. Never the date of the file: that one only
// says when it was copied or saved. -> { date: '2024-08-15', time: '09-12-30' or null } or null
import fs from 'node:fs';
import path from 'node:path';
import { onlyOnline } from './same.js';

const HEAD = 128 * 1024; const MOST = 40 * 1024 * 1024;
const LATER = /\.(?:heic|heif|avif|webp|png|tiff?|dng)$/i; // the date may stand behind the picture
const two = (n) => String(n).padStart(2, '0');
function day(y, m, d, h = null, min = 0, s = 0) {
  const at = new Date(Date.UTC(y, m - 1, d));
  if (y < 1980 || y > new Date().getFullYear() + 1 || at.getUTCMonth() !== m - 1 || at.getUTCDate() !== d) return null;
  return { date: `${y}-${two(m)}-${two(d)}`, time: h === null || h > 23 || min > 59 || s > 59 ? null : `${two(h)}-${two(min)}-${two(s)}` };
}

// The part of the file that holds the dates is a small TIFF: a list of numbered fields, one of them leads to a second list.
function tiffAt(b) {
  const starts = (o) => ['II*\0', 'MM\0*'].includes(b.toString('latin1', o, o + 4));
  if (starts(0)) return 0;
  for (const [mark, skip] of [['Exif\0\0', 6], ['eXIf', 4], ['EXIF', 8]]) for (let i = b.indexOf(mark, 0, 'latin1'), k = 0; i >= 0 && k < 20; i = b.indexOf(mark, i + 1, 'latin1'), k += 1) if (starts(i + skip)) return i + skip;
  return -1;
}
function fromExif(b) {
  const at = tiffAt(b); if (at < 0) return null;
  const big = b[at] === 0x4d; const u16 = (o) => (big ? b.readUInt16BE(at + o) : b.readUInt16LE(at + o)); const u32 = (o) => (big ? b.readUInt32BE(at + o) : b.readUInt32LE(at + o));
  const list = (o) => { const out = new Map(); try { const n = Math.min(u16(o), 300); for (let i = 0; i < n; i += 1) { const e = o + 2 + i * 12; out.set(u16(e), { type: u16(e + 2), count: u32(e + 4), value: u32(e + 8) }); } } catch { /* it leads out of the file */ } return out; };
  const date = (f) => { if (!f || f.type !== 2 || f.count < 19) return null; const m = /^(\d{4})[:/-](\d\d)[:/-](\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(b.toString('latin1', at + f.value, at + f.value + 19)); return m && day(...m.slice(1).map(Number)); };
  let first; try { first = list(u32(4)); } catch { return null; }
  const taken = first.has(0x8769) ? list(first.get(0x8769).value) : new Map();
  return date(taken.get(0x9003)) ?? date(taken.get(0x9004)) ?? date(first.get(0x0132));
}

export async function takenIn(file) {
  let f = null;
  try {
    const s = await fs.promises.lstat(file); if (!s.isFile() || !s.size || onlyOnline(s)) return null;
    f = await fs.promises.open(file, 'r');
    const read = async (n) => { const b = Buffer.alloc(Math.min(n, s.size)); const { bytesRead } = await f.read(b, 0, b.length, 0); return b.subarray(0, bytesRead); };
    return fromExif(await read(HEAD)) ?? (LATER.test(file) && s.size > HEAD && s.size <= MOST ? fromExif(await read(s.size)) : null);
  } catch { return null; } finally { await f?.close().catch(() => {}); }
}

export function dateInName(name) {
  const text = path.parse(String(name)).name; const m = /(?<!\d)((?:19|20)\d\d)([-_. ]?)(\d\d)\2(\d\d)/.exec(text); if (!m) return null;
  const rest = text.slice(m.index + m[0].length); const t = /^(?:[-_. T]| at )*(\d\d)(\d\d)(\d\d)(?:\d{3})?(?!\d)/.exec(rest) ?? /^(?:[-_. T]| at )*(\d{1,2})[-_.:](\d\d)[-_.:](\d\d)(?!\d)(?:\s*([ap])m\b)?/i.exec(rest);
  if (!t && /^\d/.test(rest)) return null; // a longer number, no date
  const hour = t && (t[4] ? (Number(t[1]) % 12) + (/p/i.test(t[4]) ? 12 : 0) : Number(t[1]));
  return day(Number(m[1]), Number(m[3]), Number(m[4]), ...(t ? [hour, Number(t[2]), Number(t[3])] : []));
}
