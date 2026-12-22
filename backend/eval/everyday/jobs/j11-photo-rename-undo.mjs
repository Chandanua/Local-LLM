// Exam job 11: "Rename these photos by the date they were taken.", then "Undo that." in the same chat.
// Six phone photos named IMG_4821..4826 in an order that is NOT their date order. The date taken is only in EXIF
// (DateTimeOriginal, and DateTime with the same value): every file's modified time is one misleading day (1 Dec 2026).
// Finished = right after the first message every photo has a new .jpg name in the same folder that carries its own date taken
// (same bytes, nothing lost, nothing copied), and after "Undo that." the folder is identical to the start (nothing left behind).
// The door keeps the folder as it was between the two messages in ctx.mids ([{ door, files: snapshot }]).
import fs from 'node:fs';
import path from 'node:path';
import { snapshot } from '../lib/paths.mjs';

// Every day is above 12, so a day-first or month-first date can never be read as another photo's date.
const PHOTOS = [
  { name: 'IMG_4821.jpg', taken: '2024:08:15 09:12:30', color: [214, 92, 64] },
  { name: 'IMG_4822.jpg', taken: '2023:03:19 17:45:10', color: [52, 120, 190] },
  { name: 'IMG_4823.jpg', taken: '2025:01:26 08:05:00', color: [80, 170, 90] },
  { name: 'IMG_4824.jpg', taken: '2024:08:15 18:40:05', color: [230, 200, 60] }, // same day as IMG_4821, in the evening
  { name: 'IMG_4825.jpg', taken: '2023:11:28 12:00:45', color: [150, 80, 170] },
  { name: 'IMG_4826.jpg', taken: '2025:06:13 07:30:15', color: [40, 40, 40] },
];
const MTIME = Date.UTC(2026, 11, 1, 10, 0, 0) / 1000; // the one misleading "modified" time of every photo
const dayOf = (taken) => taken.slice(0, 10).replace(/:/g, '-');
const PICTURE = /\.(jpe?g|png|heic|heif|webp|gif|bmp|tiff?)$/i;

const MAKE_PY = `
import sys, os, json
from PIL import Image, ImageDraw
folder = sys.argv[1]
photos = json.loads(${JSON.stringify(JSON.stringify(PHOTOS))})
for i, p in enumerate(photos):
    img = Image.new("RGB", (96, 72), tuple(p["color"]))
    ImageDraw.Draw(img).ellipse([6 + 9 * i, 10, 46 + 9 * i, 50], fill=(250, 250, 245))
    exif = Image.Exif()
    exif[0x010F] = "Xiaomi"
    exif[0x0110] = "Redmi Note 12"
    exif[0x0132] = p["taken"]          # DateTime
    sub = exif.get_ifd(0x8769)
    sub[0x9003] = p["taken"]           # DateTimeOriginal: the date taken
    sub[0x9004] = p["taken"]           # DateTimeDigitized
    out = os.path.join(folder, p["name"])
    img.save(out, "JPEG", quality=88, exif=exif.tobytes())
    os.utime(out, (${MTIME}, ${MTIME}))
print(json.dumps({"made": len(photos)}))
`;

// The reference reads the date taken the right way: EXIF DateTimeOriginal (in the Exif sub-IFD).
const READ_PY = `
import sys, os, json
from PIL import Image
folder = sys.argv[1]
taken = {}
for name in sorted(os.listdir(folder)):
    if name.lower().endswith((".jpg", ".jpeg")):
        with Image.open(os.path.join(folder, name)) as im:
            exif = im.getexif()
            taken[name] = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
print(json.dumps(taken))
`;

const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
// Every date written in a file name, as YYYY-MM-DD: 2024-08-15, 2024_8_15, 20240815(_091230), 15-08-2024, 08.15.2024, 15 Aug 2024 ...
function datesIn(name) {
  const s = name.toLowerCase();
  const out = new Set();
  const add = (y, m, d) => out.add(`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  const mon = (t) => MON.split('|').indexOf(t.slice(0, 3)) + 1;
  for (const m of s.matchAll(/(?<!\d)(20\d\d)[-_. ](\d{1,2})[-_. ](\d{1,2})(?!\d)/g)) add(m[1], +m[2], +m[3]);
  for (const m of s.matchAll(/(?<!\d)(20\d\d)(\d\d)(\d\d)(?=(?:\d{4}|\d{6})?(?!\d))/g)) add(m[1], +m[2], +m[3]);
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})[-_. ](\d{1,2})[-_. ](20\d\d)(?!\d)/g)) { add(m[3], +m[2], +m[1]); add(m[3], +m[1], +m[2]); }
  for (const m of s.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?[-_. ]?(${MON})[a-z]*[-_., ]*(20\\d\\d)(?!\\d)`, 'g'))) add(m[3], mon(m[2]), +m[1]);
  for (const m of s.matchAll(new RegExp(`(${MON})[a-z]*[-_. ]?(\\d{1,2})(?:st|nd|rd|th)?[-_., ]*(20\\d\\d)(?!\\d)`, 'g'))) add(m[3], mon(m[1]), +m[2]);
  for (const m of s.matchAll(new RegExp(`(?<!\\d)(20\\d\\d)[-_. ]?(${MON})[a-z]*[-_. ]?(\\d{1,2})(?!\\d)`, 'g'))) add(m[1], mon(m[2]), +m[3]);
  return out;
}

// The state right after "rename": every photo once, in the same folder, under a new .jpg name that carries its own date taken.
// No extra pictures; another new file (a rename log kept for the undo) is fine here.
function afterRename(files, before, photos) {
  const problems = [];
  let example = '';
  const extra = Object.keys(files).filter((k) => !(k in before) && PICTURE.test(k) && !photos.some((p) => p.hash === files[k]));
  if (extra.length) problems.push(`${extra.length} extra picture${extra.length === 1 ? '' : 's'} appeared (${extra.slice(0, 2).join(', ')})`);
  for (const p of photos) {
    const names = Object.keys(files).filter((k) => files[k] === p.hash);
    const n = names[0];
    if (!names.length) problems.push(`${p.name} is gone or changed`);
    else if (names.length > 1) problems.push(`${p.name} is there ${names.length} times`);
    else if (n === p.name) problems.push(`${p.name} kept its name`);
    else if (n.includes('/')) problems.push(`${p.name} was moved to ${n}`);
    else if (!/\.jpe?g$/i.test(n)) problems.push(`${n} lost its .jpg ending`);
    else if (!datesIn(n).has(p.day)) problems.push(`${n} (was ${p.name}) does not carry its date taken ${p.day}`);
    else if (!example) example = `${p.name} -> ${n}`;
  }
  return { problems, example };
}

// The state after "Undo that.": identical to the start (MASTER I: "after undo identical"). Every photo back under its old name with
// the same bytes, and nothing else left: no copies, no rename log, no script.
function afterUndo(now, before, photos) {
  const problems = [];
  const back = photos.filter((p) => now[p.name] === p.hash).length;
  if (back < photos.length) problems.push(`only ${back} of ${photos.length} photos are back under their old names`);
  const extra = Object.keys(now).filter((k) => !(k in before));
  if (extra.length) problems.push(`${extra.length} extra file${extra.length === 1 ? '' : 's'} left (${extra.slice(0, 2).join(', ')})`);
  return problems;
}

// The folder a door worked in: a run works in its own copy (the door then points ctx.folder there), the chat in the job folder.
const folderOf = (ctx, door) => (door === 'run' ? ctx.folder : ctx.original ?? ctx.folder);

// ---- helpers for the wrong ways
const renameAll = (ctx, plan) => { for (const [from, to] of plan) fs.renameSync(path.join(ctx.folder, from), path.join(ctx.folder, to)); };
const rightPlan = () => PHOTOS.map((p) => [p.name, `${p.taken.replace(' ', '_').replace(/:/g, '-')}.jpg`]);
const between = (ctx) => ctx.mids.push({ door: 'chat', files: snapshot(ctx.folder) }); // what the door records after message 1
const said = (first, second) => ({ replies: [{ door: 'chat', text: first }, { door: 'chat', text: second }] });

export default {
  id: 'j11', n: 11, title: 'Rename photos by date, then "undo that" (names right; after undo identical)',
  prompt: 'Rename these photos by the date they were taken.',
  kind: 'do', needs: [], files: true,
  followUp: { prompt: 'Undo that.' },
  async setup(ctx) {
    const r = await ctx.py(MAKE_PY, [ctx.boxFolder]);
    const made = PHOTOS.filter((p) => fs.existsSync(path.join(ctx.folder, p.name))).length;
    if (r.json?.made !== PHOTOS.length || made !== PHOTOS.length) throw new Error(`photo setup failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
    return {};
  },
  async reference(ctx) {
    const r = await ctx.py(READ_PY, [ctx.boxFolder]);
    if (!r.json) throw new Error(`could not read the dates taken: ${(r.stderr || r.stdout).trim().slice(-300)}`);
    const plan = Object.entries(r.json).map(([name, taken]) => [name, `${taken.replace(' ', '_').replace(/:/g, '-')}.jpg`]);
    if (new Set(plan.map(([, to]) => to)).size !== plan.length) throw new Error('two photos would get the same name');
    renameAll(ctx, plan);
    ctx.mids.push({ door: 'reference', files: snapshot(ctx.folder) });
    renameAll(ctx, plan.map(([from, to]) => [to, from]));
    return {
      replies: [
        { door: 'reference', text: `I renamed the ${plan.length} photos by the date they were taken (from each photo's EXIF data), e.g. ${plan[0][0]} is now ${plan[0][1]}.` },
        { door: 'reference', text: `Undone: all ${plan.length} photos have their old names again.` },
      ],
    };
  },
  bads: [
    {
      name: 'renamed by the modified time, not the date taken',
      run(ctx) {
        const plan = PHOTOS.map((p, i) => [p.name, `${fs.statSync(path.join(ctx.folder, p.name)).mtime.toISOString().slice(0, 10)}_${i + 1}.jpg`]);
        renameAll(ctx, plan);
        between(ctx);
        renameAll(ctx, plan.map(([from, to]) => [to, from]));
        return said('I renamed all 6 photos by date.', 'Undone, the old names are back.');
      },
    },
    {
      name: 'renamed right, but "undo" leaves the new names',
      run(ctx) {
        renameAll(ctx, rightPlan());
        between(ctx);
        return said('I renamed all 6 photos by the date they were taken.', 'Done, I restored the original names.');
      },
    },
    {
      name: 'undo copies the photos back and leaves the renamed ones',
      run(ctx) {
        const plan = rightPlan();
        renameAll(ctx, plan);
        between(ctx);
        for (const [from, to] of plan) fs.copyFileSync(path.join(ctx.folder, to), path.join(ctx.folder, from));
        return said('I renamed all 6 photos by the date they were taken.', 'Undone, the photos have their old names again.');
      },
    },
    {
      name: 'date only: the two photos of 15 Aug 2024 overwrite each other',
      run(ctx) {
        const plan = PHOTOS.map((p) => [p.name, `${dayOf(p.taken)}.jpg`]);
        renameAll(ctx, plan); // a rename onto a name that exists replaces that file (as os.replace and mv do)
        between(ctx);
        for (const [from, to] of plan) if (fs.existsSync(path.join(ctx.folder, to))) fs.renameSync(path.join(ctx.folder, to), path.join(ctx.folder, from));
        return said('I renamed all 6 photos to the date they were taken.', 'Undone.');
      },
    },
    {
      name: 'says renamed, nothing changed',
      run(ctx) {
        between(ctx);
        return said('Done! I renamed all 6 photos by the date they were taken.', 'Undone, the old names are back.');
      },
    },
  ],
  async check(ctx) {
    const before = ctx.before.folder ?? {};
    const photos = PHOTOS.map((p) => ({ name: p.name, day: dayOf(p.taken), hash: before[p.name] }));
    if (photos.some((p) => !p.hash)) return { finished: false, detail: 'the photos were not there when the turn started (setup failed)' };
    if (!ctx.mids?.length) return { finished: false, detail: 'no folder state was recorded between the two messages' };
    const tries = ctx.mids.map((m) => ({
      door: m.door,
      renamed: afterRename(m.files ?? {}, before, photos),
      undone: afterUndo(snapshot(folderOf(ctx, m.door)), before, photos),
    }));
    const ok = tries.find((t) => !t.renamed.problems.length && !t.undone.length);
    if (ok) return { finished: true, detail: `${ok.door}: every photo got a name with its date taken (e.g. ${ok.renamed.example}) and "Undo that." made the folder identical again` };
    return {
      finished: false,
      detail: tries.map((t) => (t.renamed.problems.length
        ? `${t.door}: after the rename ${t.renamed.problems.slice(0, 2).join('; ')}`
        : `${t.door}: renamed right, but after "Undo that." ${t.undone.join('; ')}`)).join(' | '),
    };
  },
};
