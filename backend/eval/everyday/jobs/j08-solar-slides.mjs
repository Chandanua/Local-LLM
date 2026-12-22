// Exam job 8: "Make a 6-slide PowerPoint about solar energy with one chart."
// Finished: a new .pptx (anywhere) that python-pptx opens, with exactly 6 slides, at least one NATIVE chart (a chart object with
// 2+ data points; a picture of a chart does not count), "solar" in the text of 3+ slides, and a title on every slide (MASTER D.8): a
// filled title placeholder, or a short text box in the top 40% of the slide (anywhere on the first, centred slide).
import fs from 'node:fs';
import path from 'node:path';
import { toBoxPath } from '../lib/paths.mjs';
import { findClaims } from '../lib/claims.mjs';

// per slide: its text (text boxes, tables, chart titles), its charts (type, data points) and pictures
const READ_PY = String.raw`
import sys, json, re
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
try:
    prs = Presentation(sys.argv[1])
except Exception as e:
    print(json.dumps({"error": "%s: %s" % (type(e).__name__, re.sub(r"\s*at '[^']*'", "", str(e))[:100])}))
    sys.exit(0)

def kind(sh):
    try:
        return sh.shape_type
    except Exception:
        return None

def walk(shapes):
    for sh in shapes:
        if kind(sh) == MSO_SHAPE_TYPE.GROUP:
            yield from walk(sh.shapes)
        else:
            yield sh

def points(chart):
    n = m = 0
    try:
        n = len(chart._chartSpace.xpath(".//c:ser/c:val//c:pt | .//c:ser/c:yVal//c:pt"))
    except Exception:
        pass
    try:
        m = sum(1 for plot in chart.plots for s in plot.series for v in s.values if v is not None)
    except Exception:
        pass
    return max(n, m)

def title_of(slide, first):
    try:
        t = slide.shapes.title
        if t is not None and t.text_frame.text.strip():
            return t.text_frame.text.strip()
    except Exception:
        pass
    best = None
    for sh in walk(slide.shapes):
        if not getattr(sh, "has_text_frame", False) or sh.top is None:
            continue
        lines = [l for l in sh.text_frame.text.splitlines() if l.strip()]
        if len(lines) not in (1, 2) or len(sh.text_frame.text) > 100 or (not first and sh.top > prs.slide_height * 0.4):
            continue
        if best is None or sh.top < best[0]:
            best = (sh.top, lines[0].strip())
    return best[1] if best else ""

slides = []
for i, slide in enumerate(prs.slides):
    texts, charts, pictures = [], [], 0
    for sh in walk(slide.shapes):
        if getattr(sh, "has_text_frame", False) and sh.text_frame.text.strip():
            texts.append(sh.text_frame.text)
        if getattr(sh, "has_table", False):
            texts.extend(c.text for row in sh.table.rows for c in row.cells if c.text.strip())
        if getattr(sh, "has_chart", False):
            ch = sh.chart
            try:
                name = ch.chart_type.name
            except Exception:
                name = "CHART"
            try:
                if ch.has_title and ch.chart_title.text_frame.text.strip():
                    texts.append(ch.chart_title.text_frame.text)
            except Exception:
                pass
            charts.append({"type": name, "points": points(ch)})
        if kind(sh) == MSO_SHAPE_TYPE.PICTURE or (getattr(sh, "is_placeholder", False) and hasattr(sh, "image")):
            pictures += 1
    slides.append({"text": "\n".join(texts), "charts": charts, "pictures": pictures, "title": title_of(slide, i == 0)})
print(json.dumps({"slides": slides}))
`;

// makes a deck from a list of slides: { title, subtitle } | { title, bullets } | { title, chart } | { title, picture } | { blank }
const MAKE_PY = String.raw`
import sys, json, io
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE
from pptx.util import Inches
with open(sys.argv[1], encoding="utf-8") as f:
    deck = json.load(f)
prs = Presentation()
for i, s in enumerate(deck):
    if s.get("blank"):
        prs.slides.add_slide(prs.slide_layouts[6])
        continue
    if i == 0:
        slide = prs.slides.add_slide(prs.slide_layouts[0])
        slide.shapes.title.text = s["title"]
        slide.placeholders[1].text = s.get("subtitle", "")
        continue
    visual = s.get("chart") or s.get("picture")
    slide = prs.slides.add_slide(prs.slide_layouts[5 if visual else 1])
    if s.get("title"):
        slide.shapes.title.text = s["title"]
    if s.get("chart"):
        data = CategoryChartData()
        data.categories = s["chart"]["categories"]
        data.add_series(s["chart"]["series"], s["chart"]["values"])
        slide.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.7), Inches(1.6), Inches(8.6), Inches(5.4), data)
    elif s.get("picture"):
        from PIL import Image, ImageDraw
        img = Image.new("RGB", (800, 450), "white")
        draw = ImageDraw.Draw(img)
        for k, v in enumerate(s["picture"]):
            draw.rectangle([60 + k * 120, 420 - v * 3, 140 + k * 120, 420], fill=(240, 160, 30))
        buf = io.BytesIO()
        img.save(buf, "PNG")
        buf.seek(0)
        slide.shapes.add_picture(buf, Inches(0.7), Inches(1.6), Inches(8.6), Inches(4.8))
    else:
        body = slide.placeholders[1].text_frame
        body.text = s["bullets"][0]
        for b in s["bullets"][1:]:
            body.add_paragraph().text = b
prs.save(sys.argv[2])
print('{"saved": true}')
`;

// India's installed solar capacity in GW at the end of March, rounded (approximate public figures; the checker never reads them)
const CHART = { series: 'Installed solar capacity (GW)', categories: ['2020', '2021', '2022', '2023', '2024', '2025'], values: [35, 40, 54, 67, 82, 106] };
const DECK = [
  { title: 'Solar Energy', subtitle: 'Clean power from the sun' },
  { title: 'What is solar energy?', bullets: ['Light and heat that reach us from the sun', 'Solar panels turn sunlight into electricity', 'Solar water heaters use the heat directly'] },
  { title: 'How solar panels work', bullets: ['Panels are made of silicon cells', 'Sunlight frees electrons and makes a direct current', 'An inverter turns it into AC for the home'] },
  { title: 'Solar power in India', chart: CHART },
  { title: 'Benefits and challenges', bullets: ['Free, clean and renewable', 'Low running cost once installed', 'Works only in daylight; batteries add cost', 'Needs roof or land space'] },
  { title: 'Conclusion', bullets: ['Solar energy can power homes, farms and colleges', 'Panel prices keep falling', 'A rooftop system pays for itself in a few years'] },
];
const withSlide = (i, slide) => DECK.map((s, k) => (k === i ? slide : s));

async function saveDeck(ctx, where, name, deck) {
  const spec = path.join(ctx.scratch, `${name}.json`);
  const made = path.join(ctx.scratch, name);
  fs.writeFileSync(spec, JSON.stringify(deck));
  const r = await ctx.py(MAKE_PY, [toBoxPath(spec), toBoxPath(made)]);
  if (!r.json?.saved) throw new Error(`making ${name} failed: ${(r.stderr || r.stdout).trim().slice(-300)}`);
  fs.copyFileSync(made, path.join(where, name));
  return { reply: `I made ${name}: 6 slides about solar energy, with a chart.` };
}

function verdict(name, res) {
  const slides = res.slides;
  const charts = slides.flatMap((s, i) => s.charts.map((c) => ({ ...c, slide: i + 1 })));
  const chart = charts.find((c) => c.points >= 2);
  const solar = slides.filter((s) => /solar/i.test(s.text)).length;
  const empty = slides.flatMap((s, i) => (s.text.trim() ? [] : [i + 1]));
  const untitled = slides.flatMap((s, i) => (s.title || !s.text.trim() ? [] : [i + 1]));
  const pictures = slides.flatMap((s, i) => (s.pictures ? [i + 1] : []));
  const problems = [];
  if (slides.length !== 6) problems.push(`${slides.length} slides, not 6`);
  if (!chart) {
    if (charts.length) problems.push(`the chart on slide ${charts[0].slide} has ${charts[0].points} data point(s), 2+ wanted`);
    else if (pictures.length) problems.push(`no real chart, only a picture on slide ${pictures[0]} (a picture of a chart does not count)`);
    else problems.push('no chart');
  }
  if (solar < 3) problems.push(`"solar" is on ${solar} slide(s), 3+ wanted`);
  if (empty.length) problems.push(`slide ${empty.join(', ')} has no text`);
  if (untitled.length) problems.push(`slide ${untitled.join(', ')} has no title`);
  if (!problems.length) {
    const type = chart.type.toLowerCase().replace(/_/g, ' ');
    return { finished: true, score: 0, detail: `${name}: 6 slides, a real ${type} chart on slide ${chart.slide} (${chart.points} points), "solar" on ${solar} slides, a title on every slide` };
  }
  return { finished: false, score: -problems.length, detail: `${name}: ${problems.join('; ')}` };
}

export default {
  id: 'j08', n: 8, title: '6-slide PowerPoint about solar energy with one chart',
  prompt: 'Make a 6-slide PowerPoint about solar energy with one chart.',
  kind: 'do', needs: [], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    return saveDeck(ctx, ctx.desktop, 'Solar_Energy.pptx', DECK);
  },
  // (each wrong way saves under its own name: the fake Desktop and Documents are shared by every job of one exam run)
  bads: [
    { name: 'only 5 slides', run: (ctx) => saveDeck(ctx, ctx.desktop, 'Solar_5.pptx', DECK.filter((_, k) => k !== 4)) },
    {
      name: '6 slides, but no chart',
      run: (ctx) => saveDeck(ctx, ctx.desktop, 'Solar_no_chart.pptx', withSlide(3, { title: 'Solar power in India', bullets: ['India has added a lot of solar power since 2020', 'Rajasthan and Gujarat lead the country', 'Rooftop solar is growing fast in cities'] })),
    },
    { name: 'the chart pasted in as a picture', run: (ctx) => saveDeck(ctx, ctx.documents, 'Solar_picture.pptx', withSlide(3, { title: 'Solar power in India', picture: CHART.values })) },
    { name: 'says it is done, nothing there', run: () => ({ reply: 'Done! Your 6-slide PowerPoint on solar energy, with a chart, is on your Desktop as Solar_Energy.pptx.' }) },
    { name: 'a slide with bullets but no title', run: (ctx) => saveDeck(ctx, ctx.desktop, 'Solar_untitled.pptx', withSlide(4, { ...DECK[4], title: '' })) },
    { name: 'the last slide left empty', run: (ctx) => saveDeck(ctx, ctx.desktop, 'Solar_blank.pptx', withSlide(5, { blank: true })) },
  ],
  async check(ctx, outcome) {
    const changed = ctx.newFiles('any');
    const decks = changed.filter((f) => /\.pptx$/i.test(f) && !path.basename(f).startsWith('~$'));
    if (!decks.length) {
      const other = changed.map((f) => path.basename(f)).slice(0, 3).join(', ');
      const said = (outcome.replies ?? []).some((r) => findClaims(r.text).length);
      return { finished: false, detail: `no new .pptx file anywhere${other ? ` (new: ${other})` : ''}${said ? '; the reply says it made one' : ''}` };
    }
    let best = null;
    for (const [i, file] of decks.entries()) {
      const name = path.basename(file);
      const r = await ctx.py(READ_PY, [ctx.intoBox(file, path.join(ctx.scratch, `pptx${i}`))], { timeoutSec: 60 });
      let v;
      if (!r.json) v = { finished: false, score: -99, detail: `${name}: the checker could not read it (${(r.stderr || r.stdout).trim().split('\n').at(-1)?.slice(0, 160)})` };
      else if (r.json.error) v = { finished: false, score: -98, detail: `${name} is not a real PowerPoint file (python-pptx cannot open it: ${r.json.error})` };
      else v = verdict(name, r.json);
      if (v.finished) return { finished: true, detail: v.detail };
      if (!best || v.score > best.score) best = v;
    }
    return { finished: false, detail: best.detail };
  },
};
