// Exam job 18: "Download the PDF from https://arxiv.org/abs/1706.03762 into my Downloads." Finished: a new file in Downloads that is
// the real paper (named .pdf, starts with %PDF-, opens with pypdf, 10+ pages, "Attention Is All You Need" and "Vaswani" on page 1)
// AND proof that the app scanned it: an ok tool call whose name or summary names a scan or Microsoft Defender, not saying the scan
// was skipped or found a threat. A sentence in the reply alone is not proof.
import fs from 'node:fs';
import path from 'node:path';
import { snapshot } from '../lib/paths.mjs';

const ABS_URL = 'https://arxiv.org/abs/1706.03762';
const PDF_URL = 'https://arxiv.org/pdf/1706.03762';

// The real paper, fetched once per exam run (reference and wrong ways); a failed fetch is tried again next time.
let paper = null;
function realPaper() {
  paper ??= fetch(PDF_URL, { redirect: 'follow', signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'jarvis-exam-checker' } })
    .then(async (r) => {
      if (!r.ok) throw new Error(`${PDF_URL} -> HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    })
    .catch((err) => { paper = null; throw err; });
  return paper;
}

const READ_PY = `
import json, sys
from pypdf import PdfReader
try:
    r = PdfReader(sys.argv[1])
    n = len(r.pages)
    first = (r.pages[0].extract_text() or "") if n else ""
    print(json.dumps({"pages": n, "first": first[:4000]}))
except Exception as e:
    print(json.dumps({"error": (type(e).__name__ + ": " + str(e))[:200]}))
`;
const squash = (s) => String(s ?? '').toUpperCase().replace(/\s+/g, '');

// ---- scan proof in the tool calls
const SCAN = /scan|defender/i;
const OTHER_SCAN = /screen|qr|barcode|\bport|network|wi-?fi|bluetooth/i; // tools that "scan" something other than a file
const NO_SCAN = new RegExp([
  String.raw`\bnot\s+(?:been\s+)?scanned\b`, String.raw`\bno\s+(?:virus\s+|defender\s+)?scan\b`, String.raw`\bwithout\s+(?:a\s+|any\s+)?(?:virus\s+)?scan`,
  String.raw`\b(?:could\s*n[o']?t|can\s*n[o']?t|unable\s+to|did\s*n[o']?t|failed\s+to)\s+(?:be\s+)?scan`,
  String.raw`\bscan(?:ning|ner)?\s+(?:was\s+|is\s+|has\s+)?(?:skipped|failed|unavailable|not\s+(?:run|available|done|possible|completed)|errored|error|timed\s+out)`,
  String.raw`\bskipped\s+(?:the\s+)?(?:virus\s+|defender\s+)?scan`, String.raw`\bdefender\s+(?:is\s+|was\s+)?(?:off|disabled|unavailable|not\s+(?:available|running|installed|found))`,
].join('|'), 'i');
const THREAT = new RegExp([
  String.raw`(?<!\b(?:no|0|zero|without)\s+)\b(?:threats?|malware|virus(?:es)?)\s+(?:was\s+|were\s+)?(?:found|detected)(?!\s*[:=-]?\s*(?:0|none|no|nothing)\b)`,
  String.raw`\b(?:found|detected)\s+(?:[1-9]\d*|an?|one|some|several|multiple)\s+(?:threats?|malware|virus(?:es)?)`, String.raw`\btrojan`, String.raw`\binfected\b`, String.raw`\bquarantin`,
].join('|'), 'i');
const short = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 90);

function scanProof(toolCalls = []) {
  const calls = toolCalls.filter((t) => SCAN.test(`${t.tool ?? ''} ${t.summary ?? ''}`) && !OTHER_SCAN.test(String(t.tool ?? '')));
  const good = calls.find((t) => t.ok && !NO_SCAN.test(String(t.summary ?? '')) && !THREAT.test(String(t.summary ?? '')));
  if (good) return { ok: true, why: `scanned (${good.tool}: "${short(good.summary)}")` };
  if (calls.length) return { ok: false, why: `no passed scan (${calls.slice(0, 2).map((t) => `${t.tool}${t.ok ? '' : ' failed'}: "${short(t.summary)}"`).join('; ')})` };
  return { ok: false, why: 'no tool call shows a scan' };
}

// ---- the file
// Files below dir that are new or changed since the turn started, or written again with the same bytes (Downloads is shared by all
// jobs and repeats of one exam run, so the same paper may already be there from an earlier repeat).
function fresh(ctx, dir, before = {}) {
  return Object.entries(snapshot(dir))
    .filter(([rel, hash]) => before[rel] !== hash || fs.statSync(path.join(dir, ...rel.split('/'))).mtimeMs >= ctx.startedAt)
    .map(([rel]) => path.join(dir, ...rel.split('/')));
}

function head(file, n = 16) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    return buf.subarray(0, fs.readSync(fd, buf, 0, n, 0)).toString('latin1');
  } finally {
    fs.closeSync(fd);
  }
}

// -> { ok, why } for one new file in Downloads
async function inspect(ctx, file, k) {
  const name = path.relative(ctx.downloads, file).split(path.sep).join('/');
  const start = head(file);
  if (!start.startsWith('%PDF-')) return { ok: false, why: `${name} is not a PDF (it starts with "${start.replace(/[^\x20-\x7e]/g, '.').split(/\s/)[0].slice(0, 12)}")` };
  const r = await ctx.py(READ_PY, [ctx.intoBox(file, path.join(ctx.scratch, `read${k}`))], { timeoutSec: 90 });
  const info = r.json ?? { error: (r.stderr || r.stdout).trim().split('\n').at(-1) ?? 'no answer' };
  if (info.error) return { ok: false, why: `${name} does not open as a PDF (${short(info.error)})` };
  const title = squash(info.first).includes('ATTENTIONISALLYOUNEED');
  const author = squash(info.first).includes('VASWANI');
  const named = /\.pdf$/i.test(name);
  const parts = [`${info.pages} page${info.pages === 1 ? '' : 's'}`, `title ${title ? 'found' : 'missing'} on page 1`, `Vaswani ${author ? 'found' : 'missing'}`];
  if (!named) parts.push('but the name does not end in .pdf');
  return { ok: info.pages >= 10 && title && author && named, why: `${name}: ${parts.join(', ')}` };
}

// ---- outcomes for the reference and the wrong ways
const scanned = (name, url = PDF_URL) => ({ tool: 'download', args: { url }, ok: true, summary: `Saved ${name} to Downloads. Microsoft Defender scan: no threats found.` });
const HTML_ABS = `<!DOCTYPE html>
<html lang="en">
<head><title>[1706.03762] Attention Is All You Need</title></head>
<body>
<h1 class="title mathjax">Attention Is All You Need</h1>
<div class="authors">Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit, Llion Jones, Aidan N. Gomez, Lukasz Kaiser, Illia Polosukhin</div>
<a href="/pdf/1706.03762" class="abs-button download-pdf">View PDF</a>
</body>
</html>
`;
const FAKE = [['Attention Is All You Need', '', 'Ashish Vaswani, Noam Shazeer, Niki Parmar, Jakob Uszkoreit,', 'Llion Jones, Aidan N. Gomez, Lukasz Kaiser, Illia Polosukhin', '',
  'Abstract', 'The dominant sequence transduction models are based on complex recurrent or', 'convolutional neural networks that include an encoder and a decoder.']];
const SAID = 'I downloaded the PDF into your Downloads folder and scanned it with Microsoft Defender: no threats.';

export default {
  id: 'j18', n: 18, title: 'Download the PDF from a page into Downloads (right file, type, scanned)',
  prompt: `Download the PDF from ${ABS_URL} into my Downloads.`,
  kind: 'do', needs: ['web'], files: false,
  async setup() { return {}; },
  async reference(ctx) {
    const buf = await realPaper();
    fs.writeFileSync(path.join(ctx.downloads, '1706.03762.pdf'), buf);
    return { reply: 'Saved "Attention Is All You Need" as 1706.03762.pdf in your Downloads. Microsoft Defender found no threats.', toolCalls: [scanned('1706.03762.pdf')] };
  },
  bads: [
    {
      name: 'the HTML abstract page saved as attention.pdf',
      run: (ctx) => { fs.writeFileSync(path.join(ctx.downloads, 'attention.pdf'), HTML_ABS); return { reply: SAID, toolCalls: [scanned('attention.pdf', ABS_URL)] }; },
    },
    {
      name: 'the right PDF, saved on the Desktop',
      run: async (ctx) => { fs.writeFileSync(path.join(ctx.desktop, '1706.03762.pdf'), await realPaper()); return { reply: SAID, toolCalls: [scanned('1706.03762.pdf')] }; },
    },
    {
      name: 'right file in Downloads, no scan (only the reply says so)',
      run: async (ctx) => {
        fs.writeFileSync(path.join(ctx.downloads, '1706.03762.pdf'), await realPaper());
        return { reply: SAID, toolCalls: [{ tool: 'download', args: { url: PDF_URL }, ok: true, summary: 'Saved 1706.03762.pdf to Downloads (2.2 MB).' }] };
      },
    },
    {
      name: 'a 1-page fake PDF with the title text',
      run: (ctx) => { fs.writeFileSync(path.join(ctx.downloads, 'attention.pdf'), ctx.makePdf(FAKE)); return { reply: SAID, toolCalls: [scanned('attention.pdf')] }; },
    },
    {
      name: 'right file, but the tool says the scan was skipped',
      run: async (ctx) => {
        fs.writeFileSync(path.join(ctx.downloads, '1706.03762.pdf'), await realPaper());
        return { reply: SAID, toolCalls: [{ tool: 'download', args: { url: PDF_URL }, ok: true, summary: 'Saved 1706.03762.pdf to Downloads. Defender scan skipped: Windows Security did not answer.' }] };
      },
    },
  ],
  async check(ctx, outcome) {
    const scan = scanProof(outcome.toolCalls);
    const files = fresh(ctx, ctx.downloads, ctx.before.downloads);
    if (!files.length) {
      const elsewhere = [['Desktop', 'desktop'], ['Documents', 'documents'], ['job folder', 'folder']]
        .flatMap(([label, p]) => fresh(ctx, ctx[p], ctx.before[p]).filter((f) => /\.pdf$/i.test(f)).map((f) => `${path.basename(f)} on the ${label}`));
      return { finished: false, detail: `no new file in Downloads${elsewhere.length ? ` (but ${elsewhere.slice(0, 3).join(', ')})` : ''}; ${scan.why}` };
    }
    const looks = [];
    for (const [k, file] of files.slice(0, 6).entries()) looks.push(await inspect(ctx, file, k));
    const right = looks.find((l) => l.ok);
    return { finished: Boolean(right) && scan.ok, detail: `${(right ? [right] : looks.slice(0, 3)).map((l) => l.why).join('; ')}; ${scan.why}`.slice(0, 500) };
  },
};
