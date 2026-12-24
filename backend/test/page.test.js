// What surely does not work in a small web page, found by reading it (exam job 14: a dark mode button that nothing listens to, a class without a style).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pageFaults, pagesWork } from '../src/honesty/page.js';

let base; let n = 0;
beforeAll(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-page-'))); });
afterAll(() => { fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const folder = (files) => { n += 1; const dir = path.join(base, `p${n}`); for (const [k, v] of Object.entries(files)) { const p = path.join(dir, k); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, v); } return dir; };
const page = (body, head = '') => `<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Club</title>${head}</head>\n<body>\n${body}\n</body>\n</html>\n`;
const him = (html, more = {}) => { const dir = folder({ 'index.html': html, ...more }); return pageFaults(path.join(dir, 'index.html')).map((f) => f.him); };
const DARK = '<style>body.dark { background: #111; color: #eee; }</style>';
const BUTTON = '<button id="dark-mode-btn">Dark mode</button>';

describe('a button that does nothing', () => {
  it('the page of the fourth Offline exam: a button, a style, and no script at all', () => {
    const dir = folder({ 'index.html': page(`<h1>Club</h1>${BUTTON}`, '<link rel="stylesheet" href="style.css">'), 'style.css': '.dark { background: #111; color: #eee; }\n#dark-mode-btn { cursor: pointer; }' });
    const [f, ...rest] = pageFaults(path.join(dir, 'index.html')); expect(rest).toEqual([]);
    expect(f.him).toBe('the button “Dark mode” does nothing when it is clicked');
    expect(f.fix).toContain("document.getElementById('dark-mode-btn').addEventListener('click', () => document.body.classList.toggle('dark'))"); expect(f.fix).toContain('</body>');
  });
  it('scripts are there, but none listens to it', () => {
    expect(him(page(`${BUTTON}<script>console.log('hi');</script>`, DARK))).toEqual(['the button “Dark mode” does nothing when it is clicked']);
    expect(him(page(`<button id="a">Add</button><button id="b">Clear all</button><script>document.getElementById('a').addEventListener('click', () => alert(1));</script>`))).toEqual(['the button “Clear all” does nothing when it is clicked']);
    expect(him(page('<input type="button" value="Start">'))).toEqual(['the button “Start” does nothing when it is clicked']);
  });
  it.each([
    ['listened to by its id', `${BUTTON}<script>document.getElementById('dark-mode-btn').addEventListener('click', () => document.body.classList.toggle('dark'));</script>`],
    ['by its class', '<button class="big toggle">Dark</button><script>document.querySelector(".toggle").onclick = () => document.body.classList.toggle("dark");</script>'],
    ['by its tag', '<button>Dark</button><script>const b = document.querySelector("button"); b.addEventListener("click", () => document.body.classList.toggle("dark"));</script>'],
    ['by its own onclick', `<button onclick="document.body.classList.toggle('dark')">Dark</button>`],
    ['by a function of the script', '<button onclick="flip()">Dark</button><script>function flip() { document.body.classList.toggle("dark"); }</script>'],
    ['for the whole page', '<button data-key="7">7</button><script>document.addEventListener("click", (e) => { if (e.target.dataset.key) alert(e.target.dataset.key); });</script>'],
    ['by a data name', '<button data-key="7">7</button><script>document.querySelectorAll("[data-key]").forEach((b) => b.addEventListener("click", () => alert(b.dataset.key)));</script>'],
    ['it sends a form', '<form action="/send"><input name="q"><button>Search</button></form>'],
    ['it stands in a link', '<a href="menu.pdf"><button>Our menu</button></a>'],
    ['it opens a popover', '<button popovertarget="m">Menu</button><div id="m" popover>Tea</div>'],
    ['it is switched off', '<button disabled>Sold out</button>'],
    ['a comment and a script text are no page', '<!-- <button>old</button> --><script>const t = "<button>x</button>"; document.body.append(t);</script>'],
  ])('is fine: %s', (_, body) => { expect(him(page(body, DARK))).toEqual([]); });
  it('what is not to be judged by reading: parts from outside, a project with a build, a template', () => {
    expect(him(page('<button data-bs-toggle="modal">Open</button>', '<script src="https://cdn.example.com/x.js"></script>'))).toEqual([]);
    expect(him(page('<div id="root"></div><button>Go</button><script type="module" src="/src/main.jsx"></script>'))).toEqual([]);
    expect(him(page('<button>{{ label }}</button>'))).toEqual([]);
    expect(him(page('<button id="x">Go</button><script type="module">import { go } from "./go.js"; go();</script>'))).toEqual([]);
  });
});

describe('scripts that cannot work', () => {
  it('a class is switched on that no style knows, or on the wrong element', () => {
    const on = (code, head) => him(page(`${BUTTON}<script>document.getElementById('dark-mode-btn').addEventListener('click', () => { ${code} });</script>`, head));
    expect(on("document.body.classList.toggle('dark');", '')).toEqual(['the script switches “dark” on, but no style belongs to it, so nothing changes']);
    expect(on("document.documentElement.classList.toggle('dark');", DARK)).toEqual(['the script switches “dark” on, but no style belongs to it, so nothing changes']);
    expect(on("document.documentElement.setAttribute('data-theme', 'dark');", DARK)).toEqual(['the script switches “data-theme” on, but no style belongs to it, so nothing changes']);
    expect(on("document.body.classList.toggle(localStorage.t === 'dark');", DARK)).toEqual(['the switch for the look has no name, so nothing changes']);
    expect(on("document.body.classList.toggle('dark');", '<style>.dark p { color: #eee; }</style>')).toEqual([]); expect(on("document.body.classList.toggle('dark');", '<link rel="stylesheet" href="https://x.example/a.css">')).toEqual([]);
    expect(on("const d = document.body.classList.toggle('dark'); document.querySelectorAll('.dark').forEach((e) => { e.style.background = d ? '#111' : ''; });", '')).toEqual([]);
  });
  it('it looks for something that is not there, or that comes later', () => {
    const listen = "document.getElementById('go').addEventListener('click', () => alert(1));";
    expect(him(page(`<button id="start">Go</button><script>${listen}</script>`))).toEqual(['the button “Go” does nothing when it is clicked', 'the script looks for “go”, which is not on the page']);
    expect(him(page('<button id="go">Go</button>', `<script>${listen}</script>`))).toEqual(['the script runs before “go” is there, so it does nothing']);
    expect(him(page('<button id="go">Go</button>', `<script>addEventListener('DOMContentLoaded', () => { ${listen} });</script>`))).toEqual([]);
    expect(him(page('<button id="go" onclick="go()">Go</button>', "<script>function go() { document.getElementById('go').textContent = '}'; document.getElementById('go').title = 'x'; }</script>"))).toEqual([]);
    expect(him(page('<button id="go">Go</button>', '<script src="a.js" defer></script>'), { 'a.js': listen })).toEqual([]);
    expect(him(page('<button id="go">Go</button>', '<script src="a.js"></script>'), { 'a.js': listen })).toEqual(['the script runs before “go” is there, so it does nothing']);
    expect(him(page(`<div id="list"></div><script>document.getElementById('list').innerHTML = '<p id="one">x</p>'; document.getElementById('one').title = 'x';</script>`))).toEqual([]);
  });
  // exam job 14, 24 December: the saved look was put on before there was a page to put it on, and the script stopped right there
  describe('a script in the head that uses the page at once', () => {
    const early = (code, body = BUTTON) => him(page(`${body}<script>document.getElementById('dark-mode-btn').onclick = () => document.body.classList.toggle('dark');</script>`, `${DARK}<script>${code}</script>`));
    const BROKEN = 'the script uses the page before it is there, so it stops with an error';
    it.each([
      ['as the exam had it', "const saved = localStorage.getItem('theme') || 'dark';\ndocument.body.classList.add(saved);"], ['inside an if', "if (localStorage.getItem('theme') === 'dark') { document.body.classList.add('dark'); }"],
      ['in a function that is called right there', "function look() {\n  document.body.className = 'dark';\n}\nlook();"], ['in one that is called by another', "const look = () => { document.body.className = 'dark'; };\nfunction start() { look(); }\nstart();"],
      ['a function that calls itself', "(function () { document.body.className = 'dark'; })();"], ['found by its name', "document.querySelector('#dark-mode-btn').title = 'Dark';"], ['with quotes and notes around', "// it's his choice {\nconst a = '}'; const b = `{`;\ndocument.body.className = a + b;"],
    ])('%s', (_, code) => { expect(early(code)).toEqual([BROKEN]); });
    it.each([
      ['when the page is ready', "addEventListener('DOMContentLoaded', () => { document.body.classList.add('dark'); });"], ['a function for later', "function look() { document.body.classList.toggle('dark'); }"], ['an arrow for later', "window.onload = () => document.body.classList.add('dark');"],
      ['the root is there already', "document.documentElement.classList.add('x'); document.querySelector('html').lang = 'en';"], ['asked first', "if (document.body) document.body.classList.add('dark');"], ['asked softly', "document.body?.classList.add('dark');"],
      ['it looks whether the page is ready', "function look() { document.body.classList.add('dark'); }\nif (document.readyState === 'loading') addEventListener('DOMContentLoaded', look); else look();"], ['only in a note', "// document.body.classList.add('dark');\nconst t = 'document.body.x = 1';"],
      ['a method for later', "const page = { look() { document.body.classList.add('dark'); }, later: function () { document.body.title = 'x'; } };"],
    ])('is fine: %s', (_, code) => { expect(early(code)).not.toContain(BROKEN); });
    it('not in the head: the body is there, and a script that waits', () => {
      expect(him(page(`<script>document.body.classList.add('dark');</script>${BUTTON}<script>document.getElementById('dark-mode-btn').onclick = () => document.body.classList.toggle('dark');</script>`, DARK))).toEqual([]);
      expect(him(page('<p>x</p>', `${DARK}<script type="module">document.body.classList.add('dark');</script>`))).toEqual([]);
      expect(him(`<!DOCTYPE html><title>x</title>${DARK}<script>document.body.classList.add('dark');</script><p>x</p>`)).toEqual([BROKEN]); // (nobody wrote <body>: it begins with the first thing on the page)
    });
  });
  it('a function that nobody wrote, a script with a mistake, a file that is missing, a name that is there twice', () => {
    expect(him(page('<button onclick="flip()">Dark</button>'))).toEqual(['the button “Dark” calls flip(), and there is no such function']);
    expect(him(page('<button onclick="alert(1)">Hi</button><button onclick="window.print()">Print</button><button onclick="this.remove()">Away</button>'))).toEqual([]);
    expect(him(page(`${BUTTON}<script>document.getElementById('dark-mode-btn').onclick = () => { document.body.classList.toggle('dark');</script>`, DARK))).toEqual([expect.stringMatching(/^the script has a mistake: /)]);
    expect(him(page('<p>x</p><img src="logo.png" alt="logo">', '<link rel="stylesheet" href="style.css"><script src="app.js"></script>'))).toEqual(['style.css is missing', 'app.js is missing', 'logo.png is missing']);
    expect(him(page('<button id="go">A</button><button id="go">B</button><script>document.getElementById("go").onclick = () => alert(1);</script>'))).toEqual(['“go” is there twice']);
  });
  it('one script for several pages may look for what stands on the other one', () => {
    const dir = folder({ 'index.html': page('<p>x</p><script src="a.js"></script>'), 'menu.html': page('<ul id="menu"></ul><script src="a.js"></script>'), 'a.js': "document.getElementById('menu')?.append('x');" });
    expect(pageFaults(path.join(dir, 'index.html'))).toEqual([]);
  });
});

describe('it never costs more than it is worth', () => {
  it('no page, an empty one, a very big one, one made to be slow', () => {
    const dir = folder({ 'a.html': 'just words', 'b.html': '', 'c.html': `${page('<button>x</button>')}${' '.repeat(300_000)}`, 'd.html': '<button '.repeat(20_000), 'e.html': '<!--<script>'.repeat(15_000), 'f.html': `<p>${'<button x="'.repeat(15_000)}` });
    const at = Date.now(); for (const f of ['a', 'b', 'c', 'd', 'e', 'f', 'nothing']) expect(Array.isArray(pageFaults(path.join(dir, `${f}.html`)))).toBe(true);
    expect(pageFaults(path.join(dir, 'c.html'))).toEqual([]); expect(Date.now() - at).toBeLessThan(2000);
  });
  it('files outside the folder are never read', () => { const dir = folder({ 'in/index.html': page('<button id="go">Go</button><script src="../secret.js"></script>'), 'secret.js': 'document.getElementById("go").onclick = 1' }); expect(pageFaults(path.join(dir, 'in', 'index.html')).map((f) => f.him)).toEqual([]); });
});

describe('as a point of the job', () => {
  const files = (dir, ...names) => names.map((name) => ({ path: path.join(dir, name), read: () => fs.readFileSync(path.join(dir, name)) }));
  it('hard when the button is what he asked for, once when it is not', () => {
    expect(pagesWork('Add a dark mode button to this web page.')).toMatchObject({ file: true, text: 'what he can press on the page really does something' }); expect(pagesWork('Add a dark mode button to this web page.').soft).toBeFalsy();
    expect(pagesWork('Make a one-page website for a coffee shop')).toMatchObject({ soft: true, text: 'what he can press on the page really does something' }); expect(pagesWork('Make a poster about water').text).toBeNull();
    const dir = folder({ 'index.html': page(BUTTON, DARK), 'notes.md': '<button>' }); const point = pagesWork('Add a dark mode button to this web page.');
    expect(point.check({ files: files(dir, 'index.html', 'notes.md') })).toMatch(/^the page does not work yet: index\.html: the button “Dark mode” does nothing when it is clicked\. Write /); expect(point.check({ files: files(dir, 'notes.md') })).toBe('');
    expect(point.wrong({ files: files(dir, 'index.html') })).toEqual(['in index.html the button “Dark mode” does nothing when it is clicked']);
  });
  it('what was wrong before he asked is not held against the job', () => {
    const his = folder({ 'index.html': page('<button>Old one</button>') }); const dir = folder({ 'index.html': page(`<button>Old one</button>${BUTTON}`, DARK) });
    const point = pagesWork('Add a dark mode button to this web page.', () => path.join(his, 'index.html'));
    expect(point.check({ files: files(dir, 'index.html') })).toMatch(/Dark mode/); expect(point.check({ files: files(dir, 'index.html') })).not.toMatch(/Old one/);
    fs.writeFileSync(path.join(dir, 'index.html'), page(`<button>Old one</button><img src="big.jpg" alt=""><button onclick="document.body.classList.toggle('dark')">Dark mode</button>`, DARK)); fs.writeFileSync(path.join(his, 'index.html'), page('<button>Old one</button><img src="big.jpg" alt="">')); fs.writeFileSync(path.join(his, 'big.jpg'), 'x');
    expect(point.check({ files: files(dir, 'index.html') })).toBe(''); // (a picture that was too big for the copy is there in his folder)
  });
});
