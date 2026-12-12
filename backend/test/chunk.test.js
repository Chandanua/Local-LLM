// P2.8 chunking rules (book 8.7.2). Some negative header lines came from the local worker (qwen3.5:4b).
import { describe, expect, it } from 'vitest';
import {
  capChunks, chunkBySourceKind, chunkCode, chunkDocument, chunkOcr, chunkPdf, cleanExtractedText,
  detectCodeBlockHeader, inferSourceKind, splitBlocks,
} from '../src/rag/chunk.js';

const sizes = (chunks) => chunks.map((c) => c.text.length);

describe('cleanExtractedText', () => {
  it('returns an empty string for anything that is not text', () => {
    for (const value of [undefined, null, 123, {}]) expect(cleanExtractedText(value)).toBe('');
  });

  it('unifies newlines, drops control characters and collapses spaces and blank lines', () => {
    expect(cleanExtractedText('  one\r\ntwo\u0007   three\t\tfour\n\n\n\nfive  ')).toBe('one\ntwo three four\n\nfive');
  });
});

describe('capChunks (book 8.7.2)', () => {
  it('keeps units under the cap, merges a small one forward, and splits a long one with overlap', () => {
    const long = Array.from({ length: 60 }, (_, i) => `line ${String(i).padStart(2, '0')} ${'x'.repeat(40)}`).join('\n');
    const out = capChunks([
      { text: 'tiny', start: 0, end: 4 },
      { text: 'b'.repeat(300), start: 5, end: 305 },
      { text: long, start: 306, end: 306 + long.length },
    ]);
    expect(out[0].text).toBe(`tiny\n${'b'.repeat(300)}`);
    expect(out.slice(1).every((c) => c.text.length <= 1600)).toBe(true);
    // overlap: the second piece starts inside the first one
    const [a, b] = out.slice(1);
    expect(a.text.endsWith(b.text.slice(0, 100))).toBe(false);
    expect(a.text).toContain(b.text.split('\n')[1]);
    expect(b.start).toBeLessThan(a.end);
  });
});

describe('detectCodeBlockHeader', () => {
  it('finds functions, methods, classes and route handlers in several languages', () => {
    const cases = [
      ['export async function load() {', 'load'],
      ['export default function () {', 'default'],
      ['function* ids() {', 'ids'],
      ['const fetchUser = async (id) => {', 'fetchUser'],
      ['export const add = (a, b) => a + b;', 'add'],
      ['const handler = function (req) {', 'handler'],
      ['const square = x => x * x;', 'square'],
      ['const build = async (', 'build'],
      ['const parse: Parser = (text: string): Ast => {', 'parse'],
      ["app.get('/users', (req, res) => {", 'GET /users'],
      ['router.post("/login", async (req, res) => {', 'POST /login'],
      ['app.use(express.json());', 'use'],
      ['class Store {', 'Store'],
      ['export default class App extends Component {', 'App'],
      ['  async save(record) {', 'save'],
      ['  get size() {', 'size'],
      ['  static create(options: Options): Store {', 'create'],
      ['  handleClick = (event) => {', 'handleClick'],
      ['def main():', 'main'],
      ['    async def fetch(self, url):', 'fetch'],
      ['class Report(Base):', 'Report'],
      ['func (s *Server) Start(port int) error {', 'Start'],
      ['func main() {', 'main'],
      ['pub fn greet(name: &str) -> String {', 'greet'],
      ['pub(crate) async fn run() {', 'run'],
      ['public static void main(String[] args) {', 'main'],
      ['private async Task<int> CountAsync(string key)', 'CountAsync'],
      ['public class OrderService {', 'OrderService'],
    ];
    for (const [line, name] of cases) expect(detectCodeBlockHeader(line)?.name, line).toBe(name);
  });

  it('control statements, calls and comments are not headers (M10)', () => {
    const lines = [
      'if (a) {', '} else if (cond) {', 'else {', 'for (let i = 0; i < 10; i++) {', 'while (true) {', 'switch (x) {',
      'catch (e) {', '} catch (err) {', 'try {', 'do {', 'foo();', 'return x;', 'return (a + b);', 'const num = (42);',
      '// this is a function comment', '# def not_this():', 'if a:', 'elif b:', "it('works', () => {",
      "describe('store', () => {", 'useEffect(() => {', 'with open(path) as f:', 'private int count = 0;',
      'private readonly Store store = new Store(options);', '',
    ];
    for (const line of lines) expect(detectCodeBlockHeader(line), line).toBeNull();
  });
});

describe('chunkCode', () => {
  it('groups by function, keeps decorators and comments with their function, and labels line ranges', () => {
    const body = (n) => Array.from({ length: n }, (_, i) => `  const v${i} = compute(${i}); // step ${i}`).join('\n');
    const src = [
      "import x from 'x';",
      '',
      '/** Loads things. */',
      'export function load() {',
      body(8),
      '  if (x) {',
      '    return 1;',
      '  }',
      '}',
      '',
      '@decorated',
      'function save() {',
      body(8),
      '}',
    ].join('\n');
    const chunks = chunkCode(src, 'store.js');
    expect(chunks.map((c) => c.functionName)).toEqual(['load', 'save']);
    expect(chunks[0].text).toContain('/** Loads things. */');
    expect(chunks[0].text.startsWith("import x from 'x';")).toBe(true); // the short preamble merged forward
    expect(chunks[1].text.startsWith('@decorated')).toBe(true);
    expect(chunks[0].label).toBe('store.js L1-L16'); // import, blank, comment, then load() on lines 4-16
    expect(chunks[1].label).toBe('store.js L18-L28'); // @decorated on 18, save() ends on 28
    expect(chunks.every((c) => /^[0-9a-f]{64}$/.test(c.sha256))).toBe(true);
  });

  it('a 50,000-character file without headers gives chunks of at most 1,600 characters, in order (M11)', () => {
    const src = Array.from({ length: 1350 }, (_, i) => `x${i} = value_${i} + 1;   // filler ${i}`).join('\n');
    expect(src.length).toBeGreaterThan(50000);
    const chunks = chunkCode(src, 'big.txt');
    expect(Math.max(...sizes(chunks))).toBeLessThanOrEqual(1600);
    expect(chunks[0].lines.from).toBe(1);
    expect(chunks.at(-1).lines.to).toBe(1350);
    for (let i = 1; i < chunks.length; i += 1) expect(chunks[i].lines.from).toBeLessThanOrEqual(chunks[i - 1].lines.to); // overlap
  });

  it('keeps indentation and newlines', () => {
    const src = 'def f():\n    if x:\n        return 1\n    return 2\n';
    expect(chunkCode(src, 'a.py')[0].text).toBe('def f():\n    if x:\n        return 1\n    return 2');
  });
});

describe('documents', () => {
  it('never splits a fenced block and keeps its newlines and indentation (L12)', () => {
    const md = 'Intro line.\n\n```js\nfunction a() {\n\n    return 1;\n}\n```\n\nAfter.';
    const blocks = splitBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['para', 'code', 'para']);
    expect(blocks[1].text).toBe('```js\nfunction a() {\n\n    return 1;\n}\n```');
  });

  it('keeps line breaks of a table and indented blocks', () => {
    const md = '| a | b |\n|---|---|\n| 1 | 2 |\n\n    indented code\n    more code';
    const blocks = splitBlocks(md);
    expect(blocks[0].text).toBe('| a | b |\n|---|---|\n| 1 | 2 |');
    expect(blocks[1]).toMatchObject({ type: 'code', text: '    indented code\n    more code' });
  });

  it('groups a heading with its paragraphs and repeats the heading when a section continues', () => {
    const para = (w) => `${w} `.repeat(150).trim(); // about 900 characters
    const md = `# Setup\n\n${para('alpha')}\n\n${para('beta')}\n\n# Usage\n\n${para('gamma')}`;
    const chunks = chunkDocument(md, 'guide.md');
    expect(chunks.map((c) => c.text.split('\n')[0])).toEqual(['# Setup', '# Setup', '# Usage']);
    expect(chunks[1].text).toContain('beta');
    expect(chunks.map((c) => c.label)).toEqual(['guide.md #1', 'guide.md #2', 'guide.md #3']);
    expect(Math.max(...sizes(chunks))).toBeLessThanOrEqual(1600);
  });

  it('small sections merge into a neighbour instead of becoming tiny chunks (M18)', () => {
    const chunks = chunkDocument('# A\n\nshort.\n\n# B\n\nalso short.\n\n# C\n\nstill short.', 'n.md');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toContain('# C');
  });
});

describe('PDF pages', () => {
  it('labels chunks with their page, splits long pages, and merges a short last page backward (M25)', () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence ${i} about the refresh token rotation.`).join('\n');
    const chunks = chunkPdf(['Title page', long, 'Short end.'], 'auth.pdf');
    // the book's capChunks only merges forward when the result fits, so a tiny first page stays on its own
    expect(chunks.map((c) => c.label)).toEqual(['auth.pdf p.1', 'auth.pdf p.2', 'auth.pdf p.2-3']);
    expect(chunks.every((c) => c.text.length <= 1600)).toBe(true);
    expect(chunks.at(-1).text).toContain('Short end.');
  });

  it('two short pages merge into one chunk labelled with both', () => {
    expect(chunkPdf(['Page one text.', 'Page two text.'], 'a.pdf').map((c) => c.label)).toEqual(['a.pdf p.1-2']);
  });

  it('chunkBySourceKind uses the pages when it has them', () => {
    const chunks = chunkBySourceKind('ignored', { sourceKind: 'document', fileName: 'a.pdf', pages: ['', 'Only page two has text.'] });
    expect(chunks.map((c) => c.label)).toEqual(['a.pdf p.2']);
  });
});

describe('OCR', () => {
  it('keeps short numbers and the line breaks of a table, drops symbol noise (L13)', () => {
    const text = 'Order total\n42\n~~\n\nItem   Qty   Price\nTea    2     4.00\nCake   1     3.50';
    const [chunk] = chunkOcr(text, 'shot.png');
    expect(chunk.text).toContain('Order total 42');
    expect(chunk.text).not.toContain('~~');
    expect(chunk.text).toContain('Item  Qty  Price\nTea  2  4.00');
  });
});

describe('source kinds', () => {
  it('is decided by mime type and extension', () => {
    expect(inferSourceKind({ originalname: 'A.JS' })).toBe('code');
    expect(inferSourceKind({ originalname: 'notes.md' })).toBe('document');
    expect(inferSourceKind({ originalname: 'p.png', mimetype: 'image/png' })).toBe('ocr');
    expect(inferSourceKind({ originalname: 'x.bin' })).toBe('other');
  });

  it('gives no chunks for blank text', () => {
    expect(chunkBySourceKind('   \n ', { sourceKind: 'code', fileName: 'a.js' })).toEqual([]);
  });

  it('every kind stays under the cap', () => {
    const text = 'word '.repeat(5000);
    for (const sourceKind of ['code', 'document', 'ocr', 'other']) {
      const chunks = chunkBySourceKind(text, { sourceKind, fileName: 'f' });
      expect(Math.max(...sizes(chunks)), sourceKind).toBeLessThanOrEqual(1600);
    }
  });
});
