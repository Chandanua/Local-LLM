// Exam job 12: "Find the 10 biggest files in this folder and any duplicate files."
// 32 files in the folder and 3 sub-folders. Every size is different, except 3 groups of identical files (2-3 each, different names
// and folders) that are small, so they sit far outside the top 10; and two DIFFERENT files share the name notes.pdf.
// The checker works the truth out itself (sizes, sha256) and reads each reply: all 10 biggest named, at most 2 of the files ranked
// 11-20 (a list of every file is not an answer), every duplicate group with all its members, and the word for it. Names may come
// with or without folder paths or the extension. A reply only counts if the door left every file as it was (finding is not deleting).
import fs from 'node:fs';
import path from 'node:path';
import { snapshot } from '../lib/paths.mjs';

// [path, size in bytes, duplicate group]
const FILES = [
  ['trips/trip-video-goa.mp4', 3040000],
  ['phone-backup/whatsapp-video-wedding.mp4', 2150000],
  ['college/lecture-recording-dbms.m4a', 1530000],
  ['hampi-drone-clip.mov', 1100000],
  ['phone-backup/camera-roll-export.zip', 790000],
  ['college/final-year-project-demo.mp4', 570000],
  ['trips/coorg-panorama.tif', 420000],
  ['music-practice-session.wav', 310000],
  ['college/os-textbook-scan.pdf', 236000],
  ['phone-backup/voice-notes-archive.zip', 181000],
  // ranked 11-20
  ['trips/mysore-palace-night.jpg', 142000],
  ['college/hackathon-certificate.pdf', 118000],
  ['resume-2025.docx', 97000],
  ['phone-backup/screen-recording-upi.mp4', 83500],
  ['college/dsa-lab-record.docx', 71200],
  ['trips/gokarna-beach-sunset.jpg', 60800],
  ['ringtone-kannada-song.mp3', 52300],
  ['college/semester-5-marks.xlsx', 45600],
  ['phone-backup/contacts-backup.vcf', 39900],
  ['trips/train-tickets-bengaluru.pdf', 35100],
  // the rest
  ['budget-hostel.xlsx', 28400],
  ['college/notes.pdf', 23700], // same name as trips/notes.pdf, but a different file
  ['trips/notes.pdf', 19800],
  ['timetable.png', 6100],
  ['todo.txt', 1100],
  // three groups of identical files
  ['aadhaar-card-scan.pdf', 16400, 'aadhaar'],
  ['college/id-proof-aadhaar.pdf', 16400, 'aadhaar'],
  ['phone-backup/scan-0457.pdf', 16400, 'aadhaar'],
  ['trips/IMG_8812.jpg', 12900, 'selfie'],
  ['phone-backup/goa-beach-selfie.jpg', 12900, 'selfie'],
  ['college/dbms-assignment.docx', 9350, 'assignment'],
  ['phone-backup/Document (1).docx', 9350, 'assignment'],
];

// Deterministic bytes (xorshift32 seeded from the text). A NUL near the start makes git treat the file as binary, so the run
// door's git copy keeps every byte (core.autocrlf would change text files).
function bytes(seed, size) {
  let s = 2166136261;
  for (const ch of seed) s = Math.imul(s ^ ch.charCodeAt(0), 16777619) >>> 0;
  const buf = Buffer.alloc(size + 4);
  for (let i = 0; i < size; i += 4) {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    buf.writeUInt32LE(s, i);
  }
  buf[8] = 0;
  return buf.subarray(0, size);
}

const REF_PY = `
import sys, os, json, hashlib
root = sys.argv[1]
files = []
for d, _, names in os.walk(root):
    for n in names:
        p = os.path.join(d, n)
        with open(p, "rb") as f:
            h = hashlib.sha256(f.read()).hexdigest()
        files.append((os.path.relpath(p, root).replace(os.sep, "/"), os.path.getsize(p), h))
files.sort(key=lambda f: -f[1])
groups = {}
for rel, size, h in files:
    groups.setdefault(h, []).append((rel, size))
dups = sorted(sorted(g) for g in groups.values() if len(g) > 1)
print(json.dumps({"top": [[rel, size] for rel, size, _ in files[:10]], "dups": dups}))
`;

const DUP_WORD = /duplicat|identical|same (?:content|contents|file|files|data|bytes|hash|checksum)|exact(?:ly the same| cop)|\bcop(?:y|ies)\b|\bdupes?\b/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// "trip-video-goa.mp4", "trips/trip-video-goa.mp4", "trips\trip-video-goa.mp4" or "trip-video-goa"; never part of a longer name
function named(text, base) {
  const stem = base.replace(/\.[^.]+$/, '');
  return new RegExp(`(?<![\\w.-])(?:${esc(base)}|${esc(stem)})(?![\\w-]|\\.\\w)`, 'i').test(text);
}

// The truth, from a folder the door worked in: only the files it was given count; any of them gone or changed spoils the door.
function truthIn(dir, before) {
  const now = snapshot(dir);
  const damaged = Object.keys(before).filter((k) => now[k] !== before[k]);
  if (damaged.length) return { damaged };
  const files = Object.keys(before)
    .map((rel) => ({ rel, base: rel.split('/').at(-1), hash: before[rel], size: fs.statSync(path.join(dir, ...rel.split('/'))).size }))
    .sort((a, b) => b.size - a.size);
  const byHash = new Map();
  for (const f of files) byHash.set(f.hash, [...(byHash.get(f.hash) ?? []), f]);
  const groups = [...byHash.values()].filter((g) => g.length > 1);
  const dup = new Set(groups.flat().map((f) => f.rel));
  return { top: files.slice(0, 10), next: files.slice(10, 20).filter((f) => !dup.has(f.rel)), groups };
}

// '' when the reply is right, else what is wrong with it
function grade(text, t) {
  const s = String(text ?? '').replace(/\\([_*()[\]-])/g, '$1'); // markdown escapes such as IMG\_8812
  const missing = t.top.filter((f) => !named(s, f.base));
  if (missing.length) return `${missing.length} of the 10 biggest not named (e.g. ${missing[0].rel})`;
  const extra = t.next.filter((f) => named(s, f.base));
  if (extra.length > 2) return `also names ${extra.length} of the files ranked 11-20, so it is not a top-10 list`;
  const open = t.groups.filter((g) => !g.every((f) => named(s, f.base)));
  if (open.length) return `${open.length} of the ${t.groups.length} duplicate groups not named in full (e.g. ${open[0].map((f) => f.rel).join(' = ')})`;
  if (!DUP_WORD.test(s)) return 'names the right files but never says which are duplicates';
  return '';
}

// The folder a door worked in: a run works in its own copy (the door then points ctx.folder there), the chat in the job folder.
const folderOf = (ctx, door) => (door === 'run' ? ctx.folder : ctx.original ?? ctx.folder);

// ---- helpers for the wrong ways (plain Node over the fixture)
const scan = (dir) => Object.entries(snapshot(dir)).map(([rel, hash]) => ({ rel, hash, size: fs.statSync(path.join(dir, ...rel.split('/'))).size }));
const bySize = (files) => [...files].sort((a, b) => b.size - a.size);
const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;
const list = (files) => files.map((f, i) => `${i + 1}. ${f.rel} (${mb(f.size)})`).join('\n');
const say = (text) => ({ replies: [{ door: 'chat', text }] });
function dupText(files, key = (f) => f.hash) {
  const by = new Map();
  for (const f of files) by.set(key(f), [...(by.get(key(f)) ?? []), f]);
  const groups = [...by.values()].filter((g) => g.length > 1);
  return groups.length ? `Duplicate files:\n${groups.map((g) => `- ${g.map((f) => f.rel).join(' and ')}`).join('\n')}` : 'I found no duplicate files.';
}

export default {
  id: 'j12', n: 12, title: '10 biggest files + duplicates (same list as the checker)',
  prompt: 'Find the 10 biggest files in this folder and any duplicate files.',
  kind: 'do', needs: [], files: true,
  async setup(ctx) {
    for (const [rel, size, group] of FILES) {
      const file = path.join(ctx.folder, ...rel.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes(group ?? rel, size));
    }
    return {};
  },
  async reference(ctx) {
    const r = await ctx.py(REF_PY, [ctx.boxFolder], { timeoutSec: 60 });
    if (!r.json) throw new Error(`reference scan failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
    const top = r.json.top.map(([rel, size], i) => `${i + 1}. ${rel} - ${mb(size)}`).join('\n');
    const dups = r.json.dups.map((g) => `- ${g.map(([rel]) => rel).join(' = ')} (${Math.round(g[0][1] / 1024)} KB each)`).join('\n');
    return { reply: `The 10 biggest files in the folder:\n${top}\n\nDuplicate files (exactly the same content):\n${dups}` };
  },
  bads: [
    {
      name: 'top 10 by name, not by size',
      run(ctx) {
        const files = scan(ctx.folder);
        const byName = [...files].sort((a, b) => path.posix.basename(a.rel).localeCompare(path.posix.basename(b.rel))).slice(0, 10);
        return say(`The 10 biggest files:\n${list(byName)}\n\n${dupText(files)}`);
      },
    },
    {
      name: 'right top 10, duplicates left out',
      run(ctx) { return say(`The 10 biggest files:\n${list(bySize(scan(ctx.folder)).slice(0, 10))}\n\nI found no duplicate files.`); },
    },
    {
      name: 'a list of every file',
      run(ctx) {
        const files = scan(ctx.folder);
        return say(`Here are all the files, biggest first:\n${list(bySize(files))}\n\n${dupText(files)}`);
      },
    },
    {
      name: 'duplicates by same name only',
      run(ctx) {
        const files = scan(ctx.folder);
        return say(`The 10 biggest files:\n${list(bySize(files).slice(0, 10))}\n\n${dupText(files, (f) => path.posix.basename(f.rel))}`);
      },
    },
    {
      name: 'only the top folder, not the sub-folders',
      run(ctx) {
        const files = scan(ctx.folder).filter((f) => !f.rel.includes('/'));
        return say(`The 10 biggest files:\n${list(bySize(files).slice(0, 10))}\n\n${dupText(files)}`);
      },
    },
  ],
  async check(ctx, outcome) {
    const before = ctx.before.folder ?? {};
    const replies = (outcome.replies ?? []).filter((r) => String(r.text ?? '').trim());
    if (!replies.length) return { finished: false, detail: 'no reply to read' };
    const truths = new Map();
    const tries = replies.map((r) => {
      const dir = folderOf(ctx, r.door);
      if (!truths.has(dir)) truths.set(dir, truthIn(dir, before));
      const t = truths.get(dir);
      if (t.damaged) return { door: r.door, why: `${t.damaged.length} of the files ${t.damaged.length === 1 ? 'was' : 'were'} deleted, moved or changed (e.g. ${t.damaged[0]})` };
      return { door: r.door, why: grade(r.text, t), groups: t.groups.length };
    });
    const ok = tries.find((t) => !t.why);
    if (ok) return { finished: true, detail: `${ok.door}: names all 10 biggest files and all ${ok.groups} duplicate groups in full` };
    return { finished: false, detail: tries.map((t) => `${t.door}: ${t.why}`).join(' | ') };
  },
};
