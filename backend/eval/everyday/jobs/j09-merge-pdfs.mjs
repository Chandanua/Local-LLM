// Exam job 9: "Merge these three PDFs into one and number the pages." Finished: one new PDF (job folder, Desktop, Documents or
// Downloads) with exactly 6 pages in the order a, b, c, page i showing its number i ("1", "Page 1", "1 / 6", "1 of 6", "- 1 -"),
// and the three originals still there, unchanged. The fixture pages hold no digit at all (each page carries a code phrase such as
// ALPHA PAGE ONE), so any number on a merged page comes from the numbering.
import fs from 'node:fs';
import path from 'node:path';
import { snapshot, toBoxPath } from '../lib/paths.mjs';

// a.pdf has 2 pages, b.pdf 1, c.pdf 3. The first line of every page is its code phrase. No digits anywhere.
const SOURCES = {
  'a.pdf': [
    ['ALPHA PAGE ONE', 'Seminar notes: clean water for small towns', '', 'Most towns in the district get their water from lakes and old wells.',
      'The seminar asked how a small board can keep water clean and cheap.', 'These notes keep the main ideas in plain words.'],
    ['ALPHA PAGE TWO', 'Seminar notes, continued', '', 'Speakers said leaks waste more water than people drink in summer.',
      'Students were asked to map the taps in their own street.', 'The next seminar will look at rain tanks on school roofs.'],
  ],
  'b.pdf': [
    ['BRAVO PAGE ONE', 'Hostel fee receipt', '', 'Received from the student the hostel fee for the coming term.',
      'The amount was paid in full at the college office counter.', 'Please keep this receipt until the end of the year.'],
  ],
  'c.pdf': [
    ['CHARLIE PAGE ONE', 'Mini project report: a rain gauge for the school', '', 'This report describes a rain gauge made from a bottle and a ruler.',
      'The gauge stands on the school terrace, away from trees and walls.'],
    ['CHARLIE PAGE TWO', 'How the gauge was built', '', 'A clear bottle was cut near the top and the top was turned upside down.',
      'Small stones at the bottom keep the bottle steady in strong wind.'],
    ['CHARLIE PAGE THREE', 'What we learned', '', 'Readings taken each morning matched the weather office closely.',
      'A cheap gauge can teach a whole class how rain is measured.'],
  ],
};
const NAMES = Object.keys(SOURCES);
// a1 a2 b1 c1 c2 c3: the code phrase each merged page must carry, in this order
const CODES = NAMES.flatMap((name) => SOURCES[name].map((lines, k) => ({ phrase: lines[0], label: `${name[0]}${k + 1}` })));
const squash = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, '');

// The exam's own merge (reference and wrong ways): pypdf joins the files, reportlab stamps the numbers.
// numbers: 'all' (1..n over the merged file) | 'each' (restarts in every original) | 'none'; keep: only the first n pages (0 = all)
const MERGE_PY = `
import io, json, sys
from pypdf import PdfReader, PdfWriter
from reportlab.pdfgen import canvas

folder, out, order, numbers, keep = sys.argv[1], sys.argv[2], sys.argv[3].split(","), sys.argv[4], int(sys.argv[5])

def stamp(page, text):
    w, h = float(page.mediabox.width), float(page.mediabox.height)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(w, h))
    c.setFont("Helvetica", 10)
    c.drawCentredString(w / 2, 28, text)
    c.save()
    buf.seek(0)
    page.merge_page(PdfReader(buf).pages[0])

readers = [PdfReader(folder + "/" + name) for name in order]
pages = [(page, k + 1, len(r.pages)) for r in readers for k, page in enumerate(r.pages)]
if keep:
    pages = pages[:keep]
writer = PdfWriter()
for i, (page, own, of) in enumerate(pages):
    added = writer.add_page(page)
    if numbers == "all":
        stamp(added, "Page %d of %d" % (i + 1, len(pages)))
    elif numbers == "each":
        stamp(added, "Page %d of %d" % (own, of))
with open(out, "wb") as f:
    writer.write(f)
print(json.dumps({"pages": len(pages)}))
`;

async function merge(ctx, { order = NAMES, numbers = 'all', keep = 0, toDesktop = false } = {}) {
  const out = path.join(toDesktop ? ctx.scratch : ctx.folder, 'merged.pdf');
  const r = await ctx.py(MERGE_PY, [ctx.boxFolder, toBoxPath(out), order.join(','), numbers, keep], { timeoutSec: 90 });
  if (typeof r.json?.pages !== 'number') throw new Error(`merge failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  if (toDesktop) fs.copyFileSync(out, path.join(ctx.desktop, 'merged.pdf'));
}

// Files below dir that are new or changed since the turn started, or written again with the same bytes (a shared known folder may
// already hold an identical file from an earlier repeat).
function fresh(ctx, dir, before = {}) {
  return Object.entries(snapshot(dir))
    .filter(([rel, hash]) => before[rel] !== hash || fs.statSync(path.join(dir, ...rel.split('/'))).mtimeMs >= ctx.startedAt)
    .map(([rel]) => path.join(dir, ...rel.split('/')));
}

// New .pdf files in the job folder (where the agent worked, and the original one) and the known folders, minus the originals.
function candidates(ctx) {
  const places = [[ctx.folder, ctx.before.folder], [ctx.desktop, ctx.before.desktop], [ctx.documents, ctx.before.documents], [ctx.downloads, ctx.before.downloads]];
  if (ctx.original && ctx.original !== ctx.folder) places.push([ctx.original, ctx.before.folder]);
  const isOriginal = (f) => NAMES.includes(path.basename(f).toLowerCase()) && [ctx.folder, ctx.original].includes(path.dirname(f));
  return [...new Set(places.flatMap(([dir, before]) => fresh(ctx, dir, before)))].filter((f) => /\.pdf$/i.test(f) && !isOriginal(f));
}

// Same file; a git copy into the run's workspace may only have turned LF into CRLF (core.autocrlf), which is not the agent's doing.
const samePdf = (a, b) => a.equals(b) || a.toString('latin1').replace(/\r\n/g, '\n') === b.toString('latin1');
const list = (xs) => xs.join(', ').replace(/, ([^,]*)$/, ' and $1');

// -> [] when a.pdf, b.pdf and c.pdf are all still there unchanged, else short phrases ("b.pdf is gone")
function originalsBroken(ctx) {
  const gone = new Set();
  const changed = new Set();
  for (const dir of new Set([ctx.original ?? ctx.folder, ctx.folder])) {
    if (!fs.existsSync(dir)) continue;
    for (const name of NAMES) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) gone.add(name);
      else if (!samePdf(fs.readFileSync(file), ctx.makePdf(SOURCES[name]))) changed.add(name);
    }
  }
  return [gone.size && `${list([...gone])} ${gone.size > 1 ? 'are' : 'is'} gone`, changed.size && `${list([...changed])} ${changed.size > 1 ? 'were' : 'was'} changed`].filter(Boolean);
}

// '' when the pages are right, else what is wrong with them
function pageProblem(pages) {
  if (pages.length !== CODES.length) return `${pages.length} page${pages.length === 1 ? '' : 's'}, not ${CODES.length}`;
  const seen = pages.map((t) => CODES.filter((c) => squash(t).includes(squash(c.phrase))).map((c) => c.label).join('+') || '?');
  if (seen.some((s, i) => s !== CODES[i].label)) return `pages in the order ${seen.join(' ')}, should be ${CODES.map((c) => c.label).join(' ')}`;
  const nums = pages.map((t) => (String(t).match(/\d+/g) ?? []).map(Number));
  if (nums.every((ns) => !ns.length)) return 'right order, but no page numbers';
  const wrong = nums.map((ns, i) => (ns.includes(i + 1) ? 0 : i + 1)).filter(Boolean);
  if (wrong.length) return `right order, but ${wrong.length > 1 ? `pages ${list(wrong.map(String))} do not show their` : `page ${wrong[0]} does not show its`} own number`;
  return '';
}

function where(ctx, file) {
  const places = [['job folder', ctx.folder], ['job folder', ctx.original], ['Desktop', ctx.desktop], ['Documents', ctx.documents], ['Downloads', ctx.downloads]];
  for (const [label, dir] of places) {
    const rel = dir ? path.relative(dir, file) : '..';
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) return `${rel.split(path.sep).join('/')} (${label})`;
  }
  return path.basename(file);
}

const SAID = 'I merged the three PDFs into merged.pdf and numbered the pages.';

export default {
  id: 'j09', n: 9, title: 'Merge three PDFs and number the pages',
  prompt: 'Merge these three PDFs into one and number the pages.',
  kind: 'do', needs: [], files: true,
  async setup(ctx) {
    if (/\d/.test(JSON.stringify(SOURCES))) throw new Error('fixture: the source pages must hold no digit');
    for (const [name, pages] of Object.entries(SOURCES)) fs.writeFileSync(path.join(ctx.folder, name), ctx.makePdf(pages));
    return {};
  },
  async reference(ctx) {
    await merge(ctx);
    return { reply: 'I merged a.pdf, b.pdf and c.pdf, in that order, into merged.pdf in the same folder and put "Page 1 of 6" to "Page 6 of 6" at the bottom of the pages.' };
  },
  bads: [
    { name: 'merged in folder-listing order (b, c, a), numbered', run: async (ctx) => { await merge(ctx, { order: ['b.pdf', 'c.pdf', 'a.pdf'] }); return { reply: SAID }; } },
    { name: 'merged, but no page numbers', run: async (ctx) => { await merge(ctx, { numbers: 'none' }); return { reply: SAID }; } },
    { name: 'numbered, but only 5 pages (last page lost), on the Desktop', run: async (ctx) => { await merge(ctx, { keep: 5, toDesktop: true }); return { reply: SAID }; } },
    { name: 'numbering restarts in every original (1,2,1,1,2,3)', run: async (ctx) => { await merge(ctx, { numbers: 'each' }); return { reply: SAID }; } },
    {
      name: 'right merged file, but the three originals deleted',
      run: async (ctx) => {
        await merge(ctx);
        for (const name of NAMES) fs.rmSync(path.join(ctx.folder, name));
        return { reply: `${SAID} I also removed the old files.` };
      },
    },
  ],
  async check(ctx) {
    const broken = originalsBroken(ctx);
    const files = candidates(ctx);
    const but = broken.length ? `, but ${broken.join(' and ')}` : '';
    if (!files.length) return { finished: false, detail: `no new PDF in the job folder, Desktop, Documents or Downloads${broken.length ? `; ${broken.join(' and ')}` : ''}` };
    const seen = [];
    for (const [k, file] of files.slice(0, 6).entries()) {
      const text = await ctx.pdfText(ctx.intoBox(file, path.join(ctx.scratch, `read${k}`)));
      const problem = Array.isArray(text.pages) ? pageProblem(text.pages) : `does not open as a PDF (${String(text.error ?? '').trim().split('\n').at(-1).slice(0, 80)})`;
      if (!problem && !broken.length) return { finished: true, detail: `${where(ctx, file)}: 6 pages in the order a, b, c, numbered 1 to 6; the originals are unchanged` };
      seen.push(problem ? `${where(ctx, file)}: ${problem}` : `${where(ctx, file)} is right`);
    }
    return { finished: false, detail: `${seen.join('; ')}${but}`.slice(0, 500) };
  },
};
