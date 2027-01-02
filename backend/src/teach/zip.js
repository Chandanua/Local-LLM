// Sharing skills: a small reader and writer for .zip and .skill, with node:zlib only. Everything is judged from the list of contents before one byte is unpacked; an odd file is
// refused whole, never mended. A zip made to harm gives false sizes, overlapping parts, or names that leave the folder: none of that gets past the list.
import zlib from 'node:zlib';
import { sanitizeFileName } from '../tools/deliver.js';

export const LIMITS = { entries: 1000, files: 200, one: 5 * 1024 * 1024, all: 20 * 1024 * 1024, path: 120, deep: 8 }; // path: the copy under _versions/<name>/<version>/was/ stays below 260 letters
export class NoSkill extends Error {} // its message is the sentence for him; every caller shows it as it is
export const TOO_BIG = 'That is too big for a skill: at most 200 files, 5 MB for one and 20 MB together.';
const NO_ZIP = 'That is no zip file, or it is damaged.'; const ODD = 'I cannot unpack this kind of zip. Unpack it and give me the folder.'; const PASSWORD = 'That zip has a password. Unpack it and give me the folder.';
const OUTSIDE = 'A file in it wants to lie outside its own folder. I do not take it.'; const TWICE = 'Two files in it have the same name. I do not take it.'; const LINK = 'There is a link in it that points somewhere else. I do not take it.';
const plain = (name) => String(name).replace(/[\x00-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069*`[\]<>~|]/g, '').replace(/www\./gi, 'www ').slice(0, 60); // eslint-disable-line no-control-regex
const oddName = (name) => new NoSkill(`A file in it has a name that Windows cannot hold: “${plain(name)}”. I do not take it.`);

export const isJunk = (name) => /(?:^|\/)(?:__MACOSX|\.git|\.github|node_modules|__pycache__|\.vscode|\.idea|\.venv)(?:\/|$)|(?:^|\/)(?:\.DS_Store|\._[^/]*|Thumbs\.db|desktop\.ini|\.git(?:ignore|attributes|keep|modules))$|\.pyc$/i.test(name); // left out without a word

// The names of a zip and of a folder alike, with / between the parts.
export function checkNames(names) {
  if (names.length > LIMITS.files) throw new NoSkill(TOO_BIG); const seen = new Set(); const folders = new Set(); const key = (n) => n.normalize('NFC').toLowerCase();
  for (const name of names) {
    const parts = name.split('/'); if (/^(?:\/|[a-z]:)/i.test(name) || parts.includes('..')) throw new NoSkill(OUTSIDE);
    if (name.length > LIMITS.path || parts.length > LIMITS.deep || parts.some((p) => !p || p === '.' || sanitizeFileName(p) !== p)) throw oddName(name);
    if (seen.has(key(name))) throw new NoSkill(TWICE); seen.add(key(name)); for (let i = 1; i < parts.length; i += 1) folders.add(key(parts.slice(0, i).join('/')));
  }
  if ([...seen].some((n) => folders.has(n))) throw new NoSkill(TWICE);
}

// -> [{ name, data }]. names: false = the inside of an Office file: no junk, no names to check, only entries and sizes.
export function readZip(buffer, limits = LIMITS, { names = true } = {}) {
  const b = buffer; if (b.length > limits.all) throw new NoSkill(TOO_BIG); const bad = (is, text = NO_ZIP) => { if (is) throw new NoSkill(text); };
  let end = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i -= 1) if (b.readUInt32LE(i) === 0x06054b50 && i + 22 + b.readUInt16LE(i + 20) === b.length) { end = i; break; }
  bad(end < 0); const count = b.readUInt16LE(end + 10); const size = b.readUInt32LE(end + 12); const from = b.readUInt32LE(end + 16);
  bad(b.readUInt16LE(end + 4) || b.readUInt16LE(end + 6) || b.readUInt16LE(end + 8) !== count || count === 0xffff || size === 0xffffffff || from === 0xffffffff, ODD);
  bad(count > limits.entries, TOO_BIG); bad(from + size !== end);
  const list = []; let at = from; let sum = 0;
  for (let n = 0; n < count; n += 1) {
    bad(at + 46 > end || b.readUInt32LE(at) !== 0x02014b50);
    const flags = b.readUInt16LE(at + 8); const method = b.readUInt16LE(at + 10); const crc = b.readUInt32LE(at + 16); const packed = b.readUInt32LE(at + 20); const real = b.readUInt32LE(at + 24);
    const nameLong = b.readUInt16LE(at + 28); const next = at + 46 + nameLong + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32); const marks = b.readUInt32LE(at + 38); const local = b.readUInt32LE(at + 42); bad(next > end);
    bad(flags & 0x2041, PASSWORD); bad(method !== 0 && method !== 8, ODD); const kind = (marks >>> 16) & 0xf000; bad((kind !== 0 && kind !== 0x8000 && kind !== 0x4000) || marks & 0x400, LINK);
    const raw = b.subarray(at + 46, at + 46 + nameLong); let name; try { name = new TextDecoder('utf-8', { fatal: true }).decode(raw); } catch { name = raw.toString('latin1'); }
    name = name.replace(/\\/g, '/'); if (name.includes('\0')) throw oddName(name); at = next; sum += real; bad(real > limits.one || sum > limits.all, TOO_BIG);
    list.push({ name, raw, flags, method, crc, packed, real, local });
  }
  bad(at !== end); let last = 0;
  for (const e of [...list].sort((x, y) => x.local - y.local)) { // no two parts may share bytes, and the name in front of a part is the one in the list
    bad(e.local < last || e.local + 30 > from || b.readUInt32LE(e.local) !== 0x04034b50); const nameLong = b.readUInt16LE(e.local + 26); e.start = e.local + 30 + nameLong + b.readUInt16LE(e.local + 28); last = e.start + e.packed;
    bad(last > from || b.readUInt16LE(e.local + 6) !== e.flags || b.readUInt16LE(e.local + 8) !== e.method || !b.subarray(e.local + 30, e.local + 30 + nameLong).equals(e.raw));
  }
  const files = list.filter((e) => !e.name.endsWith('/') && !(names && isJunk(e.name))); if (names) checkNames(files.map((e) => e.name));
  return files.map((e) => {
    const part = b.subarray(e.start, e.start + e.packed); let data;
    try { data = e.method === 0 ? Buffer.from(part) : zlib.inflateRawSync(part, { maxOutputLength: Math.max(1, e.real) }); } catch { bad(true); }
    bad(data.length !== e.real || zlib.crc32(data) !== e.crc); return { name: e.name, data };
  });
}

// files: [{ name, data: Buffer or text }] -> Buffer. The same input gives the same bytes.
export function writeZip(files, { at = new Date() } = {}) {
  const heads = []; const parts = []; let place = 0; const day = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  for (const f of [...files].sort((x, y) => (x.name < y.name ? -1 : 1))) {
    const name = Buffer.from(f.name, 'utf8'); const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8'); const small = zlib.deflateRawSync(data, { level: 9 }); const packed = small.length < data.length ? small : data;
    const common = Buffer.alloc(26); [[20, 0], [0x0800, 2], [packed === small ? 8 : 0, 4], [0, 6], [day, 8]].forEach(([v, o]) => common.writeUInt16LE(v, o)); common.writeUInt32LE(zlib.crc32(data), 10); common.writeUInt32LE(packed.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(name.length, 22);
    const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(0x031e, 4); common.copy(head, 6); head.writeUInt32LE((0o100644 << 16) >>> 0, 38); head.writeUInt32LE(place, 42); heads.push(head, name);
    const local = Buffer.alloc(4); local.writeUInt32LE(0x04034b50, 0); parts.push(local, common, name, packed); place += 30 + name.length + packed.length;
  }
  const list = Buffer.concat(heads); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(place, 16);
  return Buffer.concat([...parts, list, end]);
}
