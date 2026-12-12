// Text cleaning and chunking (book 8.7.2, card P2.8). Pure functions.
// Step 1 groups by meaning: a function or class for code, a heading plus its paragraphs for documents,
// a page for PDFs, a block of lines for OCR. Step 2 caps every unit at 1,600 characters with 200 of overlap
// (capChunks) and merges fragments under 200 characters into a neighbour.
// Every chunk gets a citation label: "<file> L<a>-L<b>" for code, "<file> p.<n>" for PDFs, "<file> #<n>" otherwise.
import crypto from 'node:crypto';

export const CHUNK_LIMITS = Object.freeze({ maxChars: 1600, overlap: 200, minChars: 200 });

export function inferSourceKind(file) {
  const name = (file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (mime.startsWith('image/')) return 'ocr';

  const codeExtensions = [
    '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.cs', '.cpp', '.c', '.go', '.rs', '.rb', '.php',
    '.html', '.css', '.json', '.yml', '.yaml', '.xml', '.sql', '.sh', '.bat',
  ];
  if (codeExtensions.some((ext) => name.endsWith(ext))) return 'code';

  if (['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.md', '.txt'].some((ext) => name.endsWith(ext))) return 'document';

  return 'other';
}

// Normalise raw extracted text for embedding: unify newlines, drop control characters, collapse blank lines
// and runs of spaces. Newlines are kept. Used for PDF pages.
export function cleanExtractedText(text) {
  if (typeof text !== 'string') return '';
  let cleaned = text.replace(/\r\n/g, '\n');
  // eslint-disable-next-line no-control-regex -- matching control characters is the point here
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
  cleaned = cleaned.replace(/[^\S\n]+/g, ' ');
  return cleaned.trim();
}

// Lighter cleaning that keeps the line structure (and so line numbers and indentation).
function normaliseLines(text) {
  // eslint-disable-next-line no-control-regex -- matching control characters is the point here
  return String(text).replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').replace(/[ \t]+$/gm, '');
}

// Book 8.7.2, unchanged: hard cap with overlap, cut at a newline past the midpoint, merge small fragments forward.
// Units are { text, start, end, ...extra }; start/end are character offsets used for labels.
export function capChunks(units, { maxChars = 1600, overlap = 200, minChars = 200 } = {}) {
  const out = [];
  let carry = null;
  for (const u of units) {
    if (carry && carry.text.length < minChars && carry.text.length + u.text.length + 1 <= maxChars) {
      carry = Object.assign({}, carry, { text: `${carry.text}\n${u.text}`, end: u.end });
      continue;
    }
    if (carry) out.push(carry);
    carry = null;
    if (u.text.length <= maxChars) { carry = Object.assign({}, u); continue; }
    let start = 0;
    while (start < u.text.length) {
      let end = Math.min(u.text.length, start + maxChars);
      const cut = u.text.lastIndexOf('\n', end);
      if (end < u.text.length && cut > start + maxChars / 2) end = cut;
      out.push(Object.assign({}, u, { text: u.text.slice(start, end), start: u.start + start, end: u.start + end }));
      if (end >= u.text.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }
  if (carry) out.push(carry);
  return out;
}

// capChunks only merges small fragments forward; a small last fragment is merged backward here.
function mergeSmallTail(chunks, { maxChars, minChars }) {
  if (chunks.length < 2) return chunks;
  const last = chunks[chunks.length - 1];
  const prev = chunks[chunks.length - 2];
  if (last.text.length >= minChars || prev.text.length + 1 + last.text.length > maxChars) return chunks;
  return [...chunks.slice(0, -2), Object.assign({}, prev, { text: `${prev.text}\n${last.text}`, end: last.end })];
}

function cap(units, limits) {
  return mergeSmallTail(capChunks(units, limits), limits)
    .map((c) => Object.assign({}, c, { text: c.text.replace(/^\n+/, '').trimEnd() }))
    .filter((c) => c.text.trim());
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// Offset -> 1-based position (line or page) from a sorted list of start offsets.
function positionOf(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

// ---------- code ----------

// Words that open a block but never name a function (the old detector called "if (a) {" a function, M10).
const NOT_A_NAME = new Set([
  'if', 'for', 'while', 'switch', 'catch', 'else', 'do', 'return', 'with', 'elif', 'try', 'function', 'typeof',
  'new', 'await', 'yield', 'case', 'throw', 'delete', 'void', 'in', 'of', 'super', 'this', 'sizeof', 'foreach',
  'using', 'lock', 'fixed', 'when', 'match', 'loop', 'unless', 'until', 'finally', 'except', 'synchronized',
]);
const ID = '[A-Za-z_$][\\w$]*';
const HEADER_PATTERNS = [
  // function name(  /  export default (async) function name?(  /  function* gen(
  [new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${ID})?\\s*\\(`), 'function'],
  // const name = (...) => / async / function / x => / multi-line parameters
  [new RegExp(`^(?:export\\s+)?(?:const|let|var)\\s+(${ID})\\s*(?::[^=]+)?=\\s*(?:async\\s+)?(?:function\\b|\\([^)]*\\)\\s*(?::[^=]+)?=>|${ID}\\s*=>|\\([^)]*$)`), 'function'],
  // Express-style handlers: app.get('/x', ...), router.post(...)
  [/^(?:app|router|server|api|route)\.(get|post|put|patch|delete|all|use|options|head)\s*\(\s*(?:(['"`])([^'"`]*)\2)?/, 'route'],
  // classes in most languages
  [new RegExp(`^(?:export\\s+)?(?:default\\s+)?(?:(?:public|private|protected|internal|abstract|final|sealed|static|partial|data)\\s+)*class\\s+(${ID})`), 'class'],
  [/^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/, 'function'], // Python
  [/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[([]/, 'function'], // Go
  [/^(?:pub(?:\([^)]*\))?\s+)?(?:(?:async|const|unsafe|extern(?:\s+"[^"]*")?)\s+)*fn\s+([A-Za-z_]\w*)/, 'function'], // Rust
  // class fields holding a function: handleClick = (e) => {
  [new RegExp(`^(?:(?:static|readonly|private|public|protected)\\s+)*(${ID})\\s*=\\s*(?:async\\s+)?(?:\\([^)]*\\)|${ID})\\s*=>`), 'function'],
  // methods: name(...) {  with async/static/get/set; the line must end with {
  [new RegExp(`^(?:(?:async|static|get|set|public|private|protected|override|readonly)\\s+)*\\*?\\s*(${ID})\\s*\\([^)]*\\)\\s*(?::\\s*[^{]+)?\\{\\s*$`), 'method'],
];
// Java / C# style methods with an access modifier: public static int add(int a) {
const ACCESS_METHOD = /^(?:public|private|protected|internal)\s+(?:(?:static|final|async|override|virtual|abstract|synchronized|sealed|extern|unsafe)\s+)*[\w<>[\],.?\s]*?\b([A-Za-z_]\w*)\s*\(/;

export function detectCodeBlockHeader(line) {
  const t = String(line ?? '').trim();
  if (!t || /^(\/\/|\/\*|\*|#(?!\w)|--)/.test(t)) return null; // comments
  for (const [re, type] of HEADER_PATTERNS) {
    const m = t.match(re);
    if (!m) continue;
    if (type === 'route') return { type, name: m[3] !== undefined ? `${m[1].toUpperCase()} ${m[3]}` : m[1] };
    const name = m[1] || 'default';
    if (NOT_A_NAME.has(name)) continue;
    return { type, name };
  }
  const m = t.match(ACCESS_METHOD);
  if (m && !NOT_A_NAME.has(m[1]) && !t.slice(0, t.indexOf('(')).includes('=')) return { type: 'function', name: m[1] };
  return null;
}

// Decorators and comments directly above a header belong to that header's chunk.
const LEAD_IN = /^(@|\/\/|\/\*|\*|#(?!include|define|!))/;

export function chunkCode(rawText, fileName, limits = CHUNK_LIMITS) {
  const text = normaliseLines(rawText);
  const lines = text.split('\n');
  const lineStarts = [];
  let offset = 0;
  for (const line of lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const units = [];
  let cur = null;
  const close = () => {
    if (!cur || !cur.lines.join('').trim()) return;
    const last = cur.from + cur.lines.length - 1;
    units.push({
      text: cur.lines.join('\n'),
      start: lineStarts[cur.from],
      end: lineStarts[last] + lines[last].length,
      functionName: cur.name,
    });
  };

  lines.forEach((line, i) => {
    const header = detectCodeBlockHeader(line);
    if (!header) {
      if (!cur) cur = { from: i, lines: [], name: null };
      cur.lines.push(line);
      return;
    }
    let lead = [];
    if (cur) {
      let k = cur.lines.length;
      while (k > 0 && LEAD_IN.test(cur.lines[k - 1].trim())) k -= 1;
      lead = cur.lines.splice(k);
      close();
    }
    cur = { from: i - lead.length, lines: [...lead, line], name: header.name };
  });
  close();

  // A short preamble merged into the next unit keeps the preamble's empty name, so look for the first header.
  const nameOf = (c) => c.functionName
    ?? c.text.split('\n').map(detectCodeBlockHeader).find(Boolean)?.name
    ?? null;

  return cap(units, limits).map((c) => {
    const from = positionOf(lineStarts, c.start);
    const to = positionOf(lineStarts, Math.max(c.start, c.end - 1));
    return {
      text: c.text,
      functionName: nameOf(c),
      lines: { from, to },
      label: `${fileName} L${from}-L${to}`,
      sha256: sha256(c.text),
    };
  });
}

// ---------- documents ----------

// Blocks: paragraphs (blank-line separated), headings, and fenced (``` or ~~~) or indented code blocks.
// Code blocks keep their newlines and indentation and are never split by this step (L12).
export function splitBlocks(rawText) {
  const lines = normaliseLines(rawText).split('\n');
  const blocks = [];
  let buf = [];
  let bufStart = 0;
  let bufType = 'para';
  let fence = null;
  let offset = 0;

  const flush = () => {
    if (buf.length && buf.join('').trim()) {
      const text = buf.join('\n');
      blocks.push({ type: bufType, text, start: bufStart, end: bufStart + text.length });
    }
    buf = [];
  };
  const open = (type, at) => {
    bufType = type;
    bufStart = at;
  };

  for (const line of lines) {
    const at = offset;
    offset += line.length + 1;
    const t = line.trim();
    if (fence) {
      buf.push(line);
      if (t.startsWith(fence)) {
        flush();
        fence = null;
      }
      continue;
    }
    const opening = t.match(/^(```|~~~)/);
    if (opening) {
      flush();
      open('code', at);
      fence = opening[1];
      buf.push(line);
      continue;
    }
    if (!t) {
      flush();
      continue;
    }
    if (/^#{1,6}\s/.test(t)) {
      flush();
      blocks.push({ type: 'heading', text: t, start: at, end: at + line.length });
      continue;
    }
    const type = /^( {4}|\t)/.test(line) ? 'code' : 'para';
    if (buf.length && type !== bufType) flush();
    if (!buf.length) open(type, at);
    buf.push(type === 'code' ? line : t.replace(/\s+/g, ' '));
  }
  flush(); // an unclosed fence is still one block
  return blocks;
}

// A heading and its blocks, packed into units of at most maxChars. A continuation unit repeats a short heading,
// so every chunk knows which section it came from.
function packSections(blocks, maxChars) {
  const units = [];
  let heading = null;
  let cur = null;
  const push = () => {
    if (cur) units.push({ text: cur.text, start: cur.start, end: cur.end });
    cur = null;
  };
  for (const b of blocks) {
    if (b.type === 'heading') {
      push();
      heading = b;
      cur = { text: b.text, start: b.start, end: b.end, headingOnly: true };
      continue;
    }
    if (cur && (cur.headingOnly || cur.text.length + 2 + b.text.length <= maxChars)) {
      cur = { text: `${cur.text}\n\n${b.text}`, start: cur.start, end: b.end };
      continue;
    }
    push();
    const prefix = heading && heading.text.length <= 120 ? `${heading.text}\n\n` : '';
    cur = { text: `${prefix}${b.text}`, start: b.start, end: b.end };
  }
  push();
  return units;
}

export function chunkDocument(rawText, fileName, limits = CHUNK_LIMITS) {
  const units = packSections(splitBlocks(rawText), limits.maxChars);
  return cap(units, limits).map((c, i) => ({ text: c.text, label: `${fileName} #${i + 1}`, sha256: sha256(c.text) }));
}

// ---------- PDFs ----------

// One unit per page (M25); long pages are split by capChunks, short ones merge with the next page.
export function chunkPdf(pages, fileName, limits = CHUNK_LIMITS) {
  const units = [];
  const pageStarts = [];
  let offset = 0;
  pages.forEach((page) => {
    const text = cleanExtractedText(page);
    pageStarts.push(offset);
    if (text) units.push({ text, start: offset, end: offset + text.length });
    offset += text.length + 2;
  });
  return cap(units, limits).map((c) => {
    const from = positionOf(pageStarts, c.start);
    const to = positionOf(pageStarts, Math.max(c.start, c.end - 1));
    const where = from === to ? `p.${from}` : `p.${from}-${to}`;
    return { text: c.text, page: from, pages: { from, to }, label: `${fileName} ${where}`, sha256: sha256(c.text) };
  });
}

// ---------- OCR ----------

// Keeps short lines that hold a digit ("42") and the line breaks of table-like blocks (L13).
// Table-like = at least half the lines show columns (a pipe, a tab, or a gap of 2+ spaces between words).
export function chunkOcr(rawText, fileName, limits = CHUNK_LIMITS) {
  const blocks = [];
  let lines = [];
  let offset = 0;
  let blockStart = 0;
  const flush = () => {
    if (lines.length) {
      const tableLike = lines.length >= 2
        && lines.filter((l) => /\||\t|\S {2,}\S/.test(l.trim())).length * 2 >= lines.length;
      const text = tableLike
        ? lines.map((l) => l.trim().replace(/[ \t]{3,}/g, '  ')).join('\n')
        : lines.map((l) => l.trim()).join(' ').replace(/\s+/g, ' ');
      blocks.push({ type: 'para', text, start: blockStart, end: offset });
    }
    lines = [];
  };
  for (const raw of normaliseLines(rawText).split('\n')) {
    const at = offset;
    offset += raw.length + 1;
    const t = raw.trim();
    if (!t) {
      flush();
      continue;
    }
    if (!/[A-Za-z0-9]/.test(t)) continue;
    if (t.length <= 2 && !/\d/.test(t)) continue;
    if (!lines.length) blockStart = at;
    lines.push(raw);
  }
  flush();
  const units = packSections(blocks, limits.maxChars);
  return cap(units, limits).map((c, i) => ({ text: c.text, label: `${fileName} #${i + 1}`, sha256: sha256(c.text) }));
}

// ---------- entry point ----------

// pages (optional): the text of each PDF page, in order.
export function chunkBySourceKind(rawText, { sourceKind, fileName, pages } = {}) {
  if (Array.isArray(pages) && pages.some((p) => typeof p === 'string' && p.trim())) return chunkPdf(pages, fileName);
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  if (sourceKind === 'code') return chunkCode(rawText, fileName);
  if (sourceKind === 'ocr') return chunkOcr(rawText, fileName);
  return chunkDocument(rawText, fileName); // documents, logs and other text
}
