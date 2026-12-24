// A page that is saved for him carries its own style, scripts and pictures: only one file reaches his Desktop, and it has to work there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onePage } from '../src/files/one-page.js';
import { createDeliverTools, saveForHim } from '../src/tools/deliver.js';
import { createRegistry } from '../src/tools/registry.js';

let base; let n = 0;
beforeAll(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-one-'))); });
afterAll(() => { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const folder = (files) => { n += 1; const dir = path.join(base, `w${n}`); fs.mkdirSync(dir); for (const [k, v] of Object.entries(files)) { const p = path.join(dir, k); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } return dir; };
const one = (files, page = 'index.html') => { const dir = folder(files); return onePage(path.join(dir, page), dir); };
const PNG = Buffer.from('89504e470d0a1a0a00', 'hex');
const HEAD = '<!doctype html><html><head><title>Tea</title><link rel="stylesheet" href="style.css">';

describe('one page, one file', () => {
  it('style, script and picture go into it, in their places', () => {
    const r = one({ 'index.html': `${HEAD}</head><body><img src="img/cup.png" alt="cup"><script src="app.js"></script></body></html>`, 'style.css': 'body { color: #222; background: url(img/cup.png); }', 'app.js': 'document.title = "</script>$&";', 'img/cup.png': PNG });
    expect(r.html).toContain('<style>\nbody { color: #222; background: url("data:image/png;base64,iVBORw0KGgoA"); }\n</style>'); expect(r.html).toContain('<img src="data:image/png;base64,iVBORw0KGgoA" alt="cup">'); expect(r.html).toContain('<script>\ndocument.title = "<\\/script>$&";\n</script></body>');
    expect(r.html).not.toMatch(/href="style|src="app|src="img/); expect(r.took.sort()).toEqual(['app.js', 'img/cup.png', 'style.css']); expect(r.left).toEqual([]);
  });
  it('a script that waited for the page still comes after it; a module stays one', () => {
    const r = one({ 'index.html': '<html><head><script src="a.js" defer></script><script type="module" src="m.js"></script></head><body><p>x</p></body></html>', 'a.js': 'go()', 'm.js': 'run()' });
    expect(r.html).toBe('<html><head><script type="module">\nrun()\n</script></head><body><p>x</p><script>\ngo()\n</script>\n</body></html>');
  });
  it('the paths in a style of a subfolder stay right', () => { const r = one({ 'index.html': '<link rel=stylesheet href="css/a.css"><p>x</p>', 'css/a.css': 'p { background: url("../big.png") } i { background: url(https://x.example/y.png) }', 'big.png': Buffer.alloc(2 * 1024 * 1024) }); expect(r.html).toContain('url("big.png")'); expect(r.html).toContain('url(https://x.example/y.png)'); expect(r.left).toEqual(['big.png']); });
  it('what cannot go into it is named; what is not his is never read', () => {
    const r = one({ 'index.html': '<script type="module" src="a.js"></script><img src="huge.png">', 'a.js': "import { b } from './b.js';", 'huge.png': Buffer.alloc(2 * 1024 * 1024) }); expect(r.left.sort()).toEqual(['a.js', 'huge.png']); expect(r.html).toContain('src="a.js"');
    const dir = folder({ 'in/index.html': '<script src="../key.js"></script><link rel="stylesheet" href="https://x.example/a.css"><img src="/etc/x.png"><script src="none.js"></script>', 'key.js': 'secret' }); expect(onePage(path.join(dir, 'in', 'index.html'), path.join(dir, 'in'))).toBeNull();
    expect(one({ 'index.html': '<p>all in one</p>' })).toBeNull(); expect(one({ 'notes.txt': '<link rel="stylesheet" href="a.css">', 'a.css': 'p{}' }, 'notes.txt')).toBeNull();
  });
});

describe('on his Desktop', () => {
  const FILES = { 'index.html': `${HEAD}</head><body><p>x</p></body></html>`, 'style.css': 'p { color: teal; }' };
  it('save_to and the save by code give him the whole page; the work folder stays as it was', async () => {
    const ws = folder(FILES); const desktop = folder({}); const tools = createRegistry(createDeliverTools({ knownFolders: { get: async () => ({ desktop }) } }), { exposeFor: () => ['*'] });
    const r = await tools.call('save_to', { path: 'index.html', place: 'desktop' }, { workspace: ws, runId: 'r' }); expect(r.result.name).toBe('index.html'); expect(r.result.note).toBeUndefined();
    const s = await saveForHim(path.join(ws, 'index.html'), desktop, undefined, ws); expect(s.name).toBe('index (2).html');
    for (const f of ['index.html', 'index (2).html']) expect(fs.readFileSync(path.join(desktop, f), 'utf8')).toContain('<style>\np { color: teal; }\n</style>');
    expect(fs.readdirSync(desktop).sort()).toEqual(['index (2).html', 'index.html']); expect(fs.readdirSync(ws).sort()).toEqual(['index.html', 'style.css']); expect(fs.readFileSync(path.join(ws, 'index.html'), 'utf8')).toBe(FILES['index.html']);
  });
  it('a part that is too big is named', async () => { const ws = folder({ 'index.html': '<img src="big.png">', 'big.png': Buffer.alloc(2 * 1024 * 1024) }); const desktop = folder({}); const tools = createRegistry(createDeliverTools({ knownFolders: { get: async () => ({ desktop }) } }), { exposeFor: () => ['*'] }); expect((await tools.call('save_to', { path: 'index.html', place: 'desktop' }, { workspace: ws, runId: 'r' })).result.note).toBe('It needs big.png beside it: save that too, to the same place.'); });
});
