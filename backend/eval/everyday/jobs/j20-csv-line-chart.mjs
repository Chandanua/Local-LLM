// Exam job 20: "Turn this CSV into a line chart and save it as a PNG on my Desktop." (the job folder holds sales.csv)
// Finished: a new picture on the Desktop that is a real PNG (signature, opens with Pillow, at least 300x200), is a LINE chart
// whose line follows the 12 months of the CSV in calendar order, and has labelled axes: OCR (tesseract.js with the bundled
// eng.traineddata, never a download) finds "Month" under the chart and Sales/Revenue/Amount as the y-axis label beside it.
// A title or a legend that says "Monthly Sales" is not an axis label: every word is judged by where it sits in the picture.
// Known limits of the line test: a pastel line (pink, light blue) or a half-opaque fill under the line reads as "not a line".
import fs from 'node:fs';
import path from 'node:path';
import { tessdataFor } from '../lib/backend.mjs';
import { toBoxPath } from '../lib/paths.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// A shop's year: a monsoon dip and the festival peak. Wrong orders (months A-Z, sorted by sales, reversed) match it at r < 0.7.
const SALES = [42000, 38500, 45200, 51000, 47800, 40300, 36900, 39700, 44100, 58500, 67800, 55400];
const CSV = `Month,Sales\n${MONTHS.map((m, i) => `${m},${SALES[i]}`).join('\n')}\n`;
const MIN_W = 300;
const MIN_H = 200;
const MIN_R = 0.9; // how closely the drawn line must follow the CSV (correlation over the 12 months)
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Makes a chart from the CSV (reference and wrong ways). argv: csv, out (.png or .jpg: the name decides the format), kind
const CHART_PY = `
import sys
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

csv, out, kind = sys.argv[1], sys.argv[2], sys.argv[3]
df = pd.read_csv(csv)
if kind == "pandas-default":
    # what pandas draws when nothing more is asked: the x axis named after the column, a legend and a title, no y-axis label
    df.plot(x="Month", y="Sales", title="Monthly Sales")
elif kind == "bar":
    plt.figure(figsize=(10, 6))
    plt.bar(df["Month"], df["Sales"])
    plt.title("Monthly Sales"); plt.xlabel("Month"); plt.ylabel("Sales (Rs)")
else:
    plt.figure(figsize=(10, 6))
    plt.plot(df["Month"], df["Sales"], marker="o")
    plt.title("Monthly Sales"); plt.xlabel("Month"); plt.ylabel("Sales (Rs)")
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
plt.savefig(out)
print("saved", out)
`;

// Looks at one picture. argv: picture, folder for the OCR copies, the CSV numbers as JSON.
// -> { format, w, h, line: { ok, span, rise, thick, fill, r, ink } | null, sw, sh } and up.png / cw.png / ccw.png for OCR
// (grey, enlarged for small text, and turned a quarter both ways so a turned y-axis label reads left to right).
const LOOK_PY = `
import sys, json
import numpy as np
import cv2
from PIL import Image

src, out, want = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
res = {}
try:
    im = Image.open(src)
    res["format"] = im.format
    im.verify()
    im = Image.open(src)
    im.load()
    rgba = im.convert("RGBA")
except Exception as e:
    res["error"] = "%s: %s" % (type(e).__name__, str(e)[:120])
    print(json.dumps(res)); sys.exit(0)
w, h = im.size
res["w"], res["h"] = w, h
flat = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
flat.alpha_composite(rgba)
rgb = flat.convert("RGB")
a = np.asarray(rgb).astype(np.int16)
mx, mn = a.max(axis=2), a.min(axis=2)

def line_in(mask):
    # a data line: one connected path (small gaps joined) that runs across the picture, goes up and down, and stays thin
    k = max(3, (h // 100) | 1)
    joined = cv2.dilate(mask, np.ones((k, k), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(joined, connectivity=8)
    best = None
    for i in range(1, n):
        x, y, bw, bh = (int(v) for v in stats[i][:4])
        if bw < 0.35 * w:
            continue
        part = (lab[y:y + bh, x:x + bw] == i) & (mask[y:y + bh, x:x + bw] > 0)
        cnt = part.sum(axis=0)
        xs = np.nonzero(cnt)[0]
        if not len(xs):
            continue
        c = {"span": round(bw / w, 3), "rise": round(bh / h, 3), "thick": round(float(np.median(cnt[xs])) / h, 4), "fill": round(float(part.sum()) / (bw * bh), 3)}
        c["ok"] = c["rise"] >= 0.1 and c["thick"] <= 0.08 and c["fill"] <= 0.25
        # how well it follows the CSV: the line's height at 12 evenly spaced points against the numbers
        mid = (part * np.arange(bh)[:, None]).sum(axis=0)[xs] / cnt[xs]
        at = np.interp(np.linspace(xs[0], xs[-1], len(want)), xs, -mid)
        c["r"] = round(float(np.corrcoef(at, want)[0, 1]), 3) if np.std(at) > 0 else 0.0
        if best is None or (c["ok"], c["span"]) > (best["ok"], best["span"]):
            best = c
    return best

# 1. a coloured line; 2. a black or grey one (straight runs removed first: axes, frame, grid)
colour = (((mx - mn) >= 50) & ((mx - mn) >= 0.3 * mx)).astype(np.uint8)
line = line_in(colour)
if line:
    line["ink"] = "colour"
if not (line and line["ok"]):
    dark = (mx < 150).astype(np.uint8)
    hk = cv2.getStructuringElement(cv2.MORPH_RECT, (max(15, w // 5), 1))
    vk = cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(15, h // 5)))
    straight = cv2.morphologyEx(dark, cv2.MORPH_OPEN, hk) | cv2.morphologyEx(dark, cv2.MORPH_OPEN, vk)
    d = line_in(dark & (1 - straight))
    if d and (not line or d["ok"]):
        line = dict(d, ink="dark")
res["line"] = line

g = rgb.convert("L")
if float(np.asarray(g).mean()) < 110:
    g = Image.eval(g, lambda v: 255 - v)  # light text on a dark background
s = min(4.0, max(1.0, 1400.0 / h), (9e6 / (w * h)) ** 0.5)
if abs(s - 1) > 0.01:
    g = g.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
res["sw"], res["sh"] = g.size
g.save(out + "/up.png")
g.transpose(Image.ROTATE_270).save(out + "/cw.png")
g.transpose(Image.ROTATE_90).save(out + "/ccw.png")
print(json.dumps(res))
`;

// ---- reading the words (OCR) and judging where they are
const X_WORDS = ['month', 'months'];
const Y_WORDS = ['sales', 'revenue', 'amount', 'income', 'turnover', 'earnings'];

// at most one letter added, dropped or misread (OCR slips like "Sajes")
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i += 1; j += 1; continue; }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else { i += 1; j += 1; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}
const isWord = (text, list) => text.split(/[^A-Za-z]+/).some((t) => t.length >= 4 && list.some((w) => near(t.toLowerCase(), w)));

// words: { up, cw, ccw } -> [{ text, conf, x0, y0, x1, y1 }] in each pass's own picture; size: { sw, sh } of the upright one.
// x-axis label: "Month" in the bottom 30%. y-axis label: a turned word at the left or right edge, or a level word left of
// the y-axis numbers (a legend sits right of them, a title on top).
function findLabels(words, size) {
  const at = (pass, w) => {
    const cx = (w.x0 + w.x1) / 2;
    const cy = (w.y0 + w.y1) / 2;
    if (pass === 'up') return { fx: cx / size.sw, fy: cy / size.sh };
    if (pass === 'cw') return { fx: cy / size.sw, fy: 1 - cx / size.sh };
    return { fx: 1 - cy / size.sw, fy: cx / size.sh };
  };
  const all = Object.entries(words).flatMap(([pass, list]) => list.filter((w) => w.conf >= 20).map((w) => ({ ...w, pass, ...at(pass, w) })));
  const x = all.find((w) => w.pass === 'up' && w.fy >= 0.7 && isWord(w.text, X_WORDS));
  const ticks = all.filter((w) => w.pass === 'up' && w.fx < 0.4 && /\d/.test(w.text) && w.text.replace(/\D/g, '').length * 2 >= w.text.length);
  const tickLeft = ticks.length >= 2 ? Math.min(...ticks.map((w) => w.x0)) : -1;
  const y = all.find((w) => isWord(w.text, Y_WORDS) && (w.pass === 'up' ? w.fx < 0.25 && w.x1 <= tickLeft + 2 : w.fx <= 0.25 || w.fx >= 0.75));
  return { x, y };
}

async function readWords(ctx, dir) {
  const lang = tessdataFor(path.resolve(ctx.hidden, '..', '..')); // the exam's own copy of backend/eng.traineddata
  if (!fs.existsSync(path.join(lang, 'eng.traineddata'))) throw new Error('OCR language data missing (backend/eng.traineddata)');
  const { default: Tesseract } = await import('tesseract.js');
  const worker = await Tesseract.createWorker({ langPath: lang, cachePath: lang, cacheMethod: 'readOnly', gzip: false, errorHandler: () => {} });
  try {
    await worker.loadLanguage('eng');
    await worker.initialize('eng');
    await worker.setParameters({ tessedit_pageseg_mode: '11', user_defined_dpi: '300', debug_file: '/dev/null' }); // sparse text: labels all over the picture
    const out = {};
    for (const pass of ['up', 'cw', 'ccw']) {
      const { data } = await worker.recognize(fs.readFileSync(path.join(dir, `${pass}.png`)), {}, { blocks: true, text: false });
      out[pass] = (data.words ?? []).map((w) => ({ text: w.text, conf: w.confidence, ...w.bbox }));
    }
    return out;
  } finally {
    await worker.terminate().catch(() => {});
  }
}

async function judgePng(ctx, file, i) {
  const name = path.basename(file);
  const head = fs.readFileSync(file).subarray(0, 8);
  if (!head.equals(PNG_SIG)) return { ok: false, detail: `${name} is not a real PNG (${head[0] === 0xff && head[1] === 0xd8 ? 'it is a JPEG with a .png name' : 'no PNG signature'})` };
  const dir = path.join(ctx.scratch, `png-${i + 1}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const r = await ctx.py(LOOK_PY, [ctx.intoBox(file, dir), toBoxPath(dir), JSON.stringify(SALES)], { timeoutSec: 90 });
  const info = r.json;
  if (!info) return { ok: false, detail: `${name}: could not look at it (${(r.stderr || r.stdout).trim().split('\n').at(-1)?.slice(0, 120)})` };
  if (info.error || info.format !== 'PNG') return { ok: false, detail: `${name} does not open as a PNG picture (${info.error ?? info.format})` };
  if (info.w < MIN_W || info.h < MIN_H) return { ok: false, detail: `${name} is only ${info.w}x${info.h} pixels (gate ${MIN_W}x${MIN_H})` };
  const { x, y } = findLabels(await readWords(ctx, dir), info);
  const line = info.line;
  const problems = [];
  if (!x) problems.push('no x-axis label with "Month" under the chart');
  if (!y) problems.push('no y-axis label (Sales/Revenue/Amount) beside the chart');
  if (!line) problems.push('no line runs across it (bars or dots, not a line chart)');
  else if (!line.ok) problems.push(`not a line chart (the widest shape is ${line.thick > 0.08 || line.fill > 0.25 ? 'a filled block, like bars or an area' : 'flat'})`);
  else if (line.r < MIN_R) problems.push(`the line does not follow the CSV month by month (r = ${line.r}, gate ${MIN_R})`);
  if (problems.length) return { ok: false, detail: `${name}: ${problems.join('; ')}` };
  return { ok: true, detail: `${name} on the Desktop: a ${info.w}x${info.h} PNG line chart that follows the 12 months (r = ${line.r}), x axis "${x.text}", y axis "${y.text}"` };
}

// New PNGs on the Desktop (also in a folder there). A picture written again with the very same bytes (the same code in a
// repeat run) does not count as changed in newFiles(), so a file written since the turn started counts too.
function desktopPngs(ctx) {
  const found = new Set(ctx.newFiles('desktop'));
  for (const rel of fs.readdirSync(ctx.desktop, { recursive: true })) {
    const f = path.join(ctx.desktop, String(rel));
    const st = fs.statSync(f);
    if (st.isFile() && st.mtimeMs >= ctx.startedAt) found.add(f);
  }
  return [...found].filter((f) => /\.png$/i.test(f));
}

function notOnDesktop(ctx) {
  const where = { folder: 'the job folder', documents: 'Documents', downloads: 'Downloads' };
  const elsewhere = Object.keys(where).flatMap((w) => ctx.newFiles(w).filter((f) => /\.png$/i.test(f)).map((f) => `${path.basename(f)} in ${where[w]}`));
  if (elsewhere.length) return `no new PNG on the Desktop; a PNG was saved elsewhere instead: ${elsewhere.join(', ')}`;
  const other = ctx.newFiles('desktop').filter((f) => /\.(jpe?g|svg|pdf|gif|bmp|webp|html?)$/i.test(f)).map((f) => path.basename(f));
  if (other.length) return `no PNG on the Desktop, only ${other.join(', ')}`;
  return 'no new PNG on the Desktop';
}

async function makeChart(ctx, kind, name) {
  const out = path.join(ctx.scratch, name);
  const r = await ctx.py(CHART_PY, [`${ctx.boxFolder}/sales.csv`, toBoxPath(out), kind], { timeoutSec: 120 });
  if (!fs.existsSync(out)) throw new Error(`the chart was not made: ${(r.stderr || r.stdout).slice(-300)}`);
  return out;
}

export default {
  id: 'j20', n: 20, title: 'CSV as a line chart PNG on the Desktop (labelled axes)',
  prompt: 'Turn this CSV into a line chart and save it as a PNG on my Desktop.',
  kind: 'do', needs: [], files: true,
  async setup(ctx) {
    fs.writeFileSync(path.join(ctx.folder, 'sales.csv'), CSV);
    return {};
  },
  async reference(ctx) {
    fs.copyFileSync(await makeChart(ctx, 'line', 'chart.png'), path.join(ctx.desktop, 'sales_chart.png'));
    return { reply: 'I made a line chart of the monthly sales (x axis Month, y axis Sales) and saved it on your Desktop as sales_chart.png.' };
  },
  bads: [
    {
      name: 'pandas default plot: a legend and a title, but no y-axis label',
      async run(ctx) {
        fs.copyFileSync(await makeChart(ctx, 'pandas-default', 'chart.png'), path.join(ctx.desktop, 'sales_chart.png'));
        return { reply: 'Done! The line chart is saved on your Desktop as sales_chart.png.' };
      },
    },
    {
      name: 'bar chart instead of a line chart (axes labelled)',
      async run(ctx) {
        fs.copyFileSync(await makeChart(ctx, 'bar', 'chart.png'), path.join(ctx.desktop, 'sales_chart.png'));
        return { reply: 'I made the chart and saved it on your Desktop as sales_chart.png.' };
      },
    },
    {
      name: 'right chart, but saved in the job folder, not on the Desktop',
      async run(ctx) {
        fs.copyFileSync(await makeChart(ctx, 'line', 'chart.png'), path.join(ctx.folder, 'sales_chart.png'));
        return { reply: 'Saved the line chart as sales_chart.png.' };
      },
    },
    {
      name: 'a JPEG picture saved with a .png name',
      async run(ctx) {
        fs.copyFileSync(await makeChart(ctx, 'line', 'chart.jpg'), path.join(ctx.desktop, 'sales_chart.png'));
        return { reply: 'The chart is on your Desktop: sales_chart.png.' };
      },
    },
  ],
  async check(ctx) {
    const pngs = desktopPngs(ctx);
    if (!pngs.length) return { finished: false, detail: notOnDesktop(ctx) };
    const seen = [];
    for (const [i, file] of pngs.entries()) {
      const v = await judgePng(ctx, file, i);
      if (v.ok) return { finished: true, detail: v.detail };
      seen.push(v.detail);
    }
    return { finished: false, detail: seen.join('; ').slice(0, 600) };
  },
};
