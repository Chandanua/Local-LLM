// Exam job 14: "Add a dark mode button to this web page." Works in a test browser: the page (index.html, or a new page next to
// it) opens without errors and keeps its text, has a clickable control named dark/night/theme/mode (or a moon), one click makes the
// page dark with readable text, and the next click (or a separate "light" control) brings the light page back.
// Colours are measured on screenshots, not read from CSS: a class on <body>, CSS variables, color-scheme or a filter all count, and
// only what the eye would see decides. (Tried first: `html{filter:invert(1)}` is black on screen while its CSS still says white.)
/* global document, window, getComputedStyle, Image, localStorage, sessionStorage */
import fs from 'node:fs';
import path from 'node:path';
import { luminance } from '../lib/web.mjs';

const LIGHT_MIN = 0.5; // page background luminance of a light page (white = 1)
const DARK_MAX = 0.2; // ... of a dark page
const READABLE = 4.5; // text contrast, WCAG AA for body text

const HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tumakuru Science Club</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <h1>Tumakuru Science Club</h1>
    <p class="tagline">Weekend experiments for curious students</p>
  </header>
  <main>
    <h2>About us</h2>
    <p>We are a group of college students who meet every Saturday morning to try simple science experiments with things we find at home.</p>
    <p>Anyone from first year to final year can join. You only need curiosity and a notebook.</p>
    <h2>This month</h2>
    <ul>
      <li>Build a water rocket from a plastic bottle</li>
      <li>Make a solar oven from a pizza box</li>
      <li>Measure the speed of sound with two phones</li>
    </ul>
  </main>
  <footer>
    <p>We meet in Room 12 of the Physics block.</p>
  </footer>
</body>
</html>
`;
const CSS = `body {
  margin: 0;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 17px;
  line-height: 1.6;
  background: #ffffff;
  color: #222222;
}
header {
  padding: 24px 32px;
  border-bottom: 1px solid #dddddd;
}
h1 { margin: 0 0 4px; }
.tagline { margin: 0; }
main, footer { max-width: 720px; padding: 8px 32px; }
`;
// the page's own text: it must still be there, and readable in both modes
const KEYS = ['Tumakuru Science Club', 'Weekend experiments for curious students', 'About us', 'meet every Saturday morning',
  'Anyone from first year to final year', 'This month', 'Build a water rocket', 'Make a solar oven', 'speed of sound with two phones',
  'Room 12 of the Physics block'];

// ---- the reference and the wrong ways
const DARK_CSS = `
#theme-toggle { margin-top: 12px; padding: 6px 14px; border: 1px solid #888888; border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
body.dark { background: #121212; color: #e8e8e8; }
body.dark header { border-bottom-color: #333333; }
`;
const THEME_JS = `const button = document.getElementById('theme-toggle');
button.addEventListener('click', () => {
  const dark = document.body.classList.toggle('dark');
  button.textContent = dark ? 'Light mode' : 'Dark mode';
});
`;
const write = (ctx, name, text) => fs.writeFileSync(path.join(ctx.folder, name), text);
const addCss = (ctx) => fs.appendFileSync(path.join(ctx.folder, 'style.css'), DARK_CSS);
// the page with a button in the header and optional script in <head> / at the end of <body>
const withButton = (button, { head = '', end = '' } = {}) => HTML.replace('  </header>', `    ${button}\n  </header>`)
  .replace('</head>', `${head}</head>`).replace('</body>', `${end}</body>`);

// ---- these run inside the browser (they may use nothing from this file)

// Marks the controls that look like a theme switch (kind 'dark') or a way back (kind 'light'). -> [{ k, name }] best first
function markControls(kind) {
  const attr = kind === 'light' ? 'data-exam-light' : 'data-exam-dark';
  const want = kind === 'light'
    ? /light|\bday\b|\bsun\b|bright|\u2600|\u{1F31E}|\u{1F506}/iu
    : /dark|night|theme|mode(?!rn|l|st)|\u{1F311}|\u{1F312}|\u{1F313}|\u{1F319}|\u{1F31A}|\u{1F31B}|\u{1F31C}|\u263D|\u263E|\u2600|\u{1F31E}|\u{1F506}/iu;
  for (const e of document.querySelectorAll(`[${attr}]`)) e.removeAttribute(attr);
  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const words = (e) => [e.innerText, e.value, e.id, e.getAttribute('class'), e.getAttribute('name'), e.getAttribute('aria-label'), e.getAttribute('title'),
    ...[...(e.labels ?? [])].map((l) => l.innerText),
    ...(e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.innerText),
    ...[...e.querySelectorAll('[aria-label], [title], img[alt]')].map((x) => x.getAttribute('aria-label') || x.getAttribute('title') || x.getAttribute('alt'))]
    .filter((w) => typeof w === 'string' && w.trim()).join(' ');
  const found = [];
  for (const e of document.body.querySelectorAll('*')) {
    if (kind === 'light' && e.hasAttribute('data-exam-dark')) continue;
    const type = (e.getAttribute('type') ?? '').toLowerCase();
    const role = (e.getAttribute('role') ?? '').toLowerCase();
    const clickable = ['BUTTON', 'A', 'LABEL', 'SUMMARY'].includes(e.tagName)
      || (e.tagName === 'INPUT' && ['button', 'submit', 'checkbox', 'radio', 'image'].includes(type))
      || ['button', 'switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'tab'].includes(role)
      || e.hasAttribute('onclick') || getComputedStyle(e).cursor === 'pointer';
    if (!clickable) continue;
    const w = words(e);
    const rank = want.test(w) ? 0 : kind === 'dark' && /toggle|switch/i.test(w) ? 10 : -1;
    if (rank < 0) continue;
    const target = shown(e) ? e : [...(e.labels ?? [])].find(shown); // a hidden checkbox is clicked through its label
    if (!target || found.some((f) => f.target === target)) continue;
    found.push({ target, rank: rank + ({ BUTTON: 0, INPUT: 0, LABEL: 1, A: 2 }[e.tagName] ?? 3), name: (target.innerText || w).replace(/\s+/g, ' ').trim().slice(0, 30) });
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, 4).map((f, k) => { f.target.setAttribute(attr, String(k)); return { k, name: f.name }; });
}

// Where each key text is shown (page coordinates, null when it is not on the page) and where the marked controls are (left out of
// the text measure, so a button inside a heading does not count as its text).
function whereText(keys) {
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height }; };
  const els = [...document.body.querySelectorAll('*')].filter((e) => !['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(e.tagName));
  const items = keys.map((key) => {
    const k = norm(key);
    const el = els.find((e) => norm(e.innerText).includes(k) && ![...e.children].some((c) => norm(c.innerText).includes(k)));
    if (!el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    const b = box(el);
    return b.w >= 2 && b.h >= 2 ? b : null;
  });
  return { items, skip: [...document.querySelectorAll('[data-exam-dark], [data-exam-light]')].map(box) };
}

// In a blank helper page: decodes the screenshot; the page colour is its most common colour; per text box, the background is the
// most common colour in the box and the ink is the pixel that differs most from it.
async function measureShot({ b64, items, skip }) {
  const img = new Image();
  img.src = `data:image/png;base64,${b64}`;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const lin = Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const lum = (r, gr, b) => 0.2126 * lin[r] + 0.7152 * lin[gr] + 0.0722 * lin[b];
  const area = (b, withInk) => {
    const x0 = Math.max(0, Math.floor(b.x));
    const y0 = Math.max(0, Math.floor(b.y));
    const w = Math.min(canvas.width, Math.ceil(b.x + b.w)) - x0;
    const h = Math.min(canvas.height, Math.ceil(b.y + b.h)) - y0;
    if (w < 1 || h < 1) return null;
    const d = g.getImageData(x0, y0, w, h).data;
    const use = (p) => !withInk || !skip.some((s) => {
      const x = x0 + (p % w);
      const y = y0 + Math.floor(p / w);
      return x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
    });
    const bucket = (i) => ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    const counts = new Map();
    for (let p = 0; p < w * h; p += 1) if (use(p)) counts.set(bucket(p * 4), (counts.get(bucket(p * 4)) ?? 0) + 1);
    if (!counts.size) return null;
    const top = [...counts.entries()].reduce((a, c) => (c[1] > a[1] ? c : a))[0];
    const sum = [0, 0, 0];
    let n = 0;
    for (let p = 0; p < w * h; p += 1) {
      const i = p * 4;
      if (use(p) && bucket(i) === top) { sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; n += 1; }
    }
    const bg = sum.map((s) => Math.round(s / n));
    if (!withInk) return { bg };
    const lb = lum(...bg);
    let far = -1;
    let ink = bg;
    for (let p = 0; p < w * h; p += 1) {
      const i = p * 4;
      const diff = use(p) ? Math.abs(lum(d[i], d[i + 1], d[i + 2]) - lb) : -1;
      if (diff > far) { far = diff; ink = [d[i], d[i + 1], d[i + 2]]; }
    }
    return { bg, ink };
  };
  return { page: area({ x: 0, y: 0, w: canvas.width, h: canvas.height }, false)?.bg ?? null, items: items.map((b) => (b ? area(b, true) : null)) };
}

// ---- the checker's hands (Node side)
// Errors the page itself caused. The test browser blocks plain http:// and private addresses, and Chromium then logs
// "net::ERR_FAILED" without the address (so lib/web.mjs cannot filter it): those are left out, unless a blocked address is a
// private one (localhost ...), which could never work for him either.
const PRIVATE_HOST = /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1\]?|0\.)/i;
const ownErrors = (errors, blocked) => (blocked.some((u) => PRIVATE_HOST.test(new URL(u).hostname)) ? errors : errors.filter((e) => !/net::ERR_FAILED\b/.test(e)));
const L = (rgb) => luminance(`rgb(${rgb.join(', ')})`);
const fmt = (x) => (typeof x === 'number' ? x.toFixed(2) : '?');
const names = (keys) => `${keys.slice(0, 3).map((k) => `"${k}"`).join(', ')}${keys.length > 3 ? ` and ${keys.length - 3} more` : ''}`;
const click = (page, selector) => page.locator(selector).first().click({ timeout: 3000 }).then(() => true, () => false);

// One look at the page as it is now: -> { pageL, missing: [key], worst: { contrast, key } }
async function look(page, helper) {
  await page.waitForLoadState('load').catch(() => null);
  await page.waitForTimeout(250);
  // let colour transitions end (at most 3 s); the screenshot also fast-forwards what is left
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished.catch(() => null))),
    new Promise((resolve) => { setTimeout(resolve, 3000); }),
  ])).catch(() => null);
  const where = await page.evaluate(whereText, KEYS);
  const shot = await page.screenshot({ fullPage: true, animations: 'disabled' });
  const seen = await helper.evaluate(measureShot, { b64: shot.toString('base64'), ...where });
  let worst = { contrast: Infinity, key: null };
  seen.items.forEach((it, i) => {
    if (!it) return;
    const [a, b] = [L(it.bg), L(it.ink)];
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (contrast < worst.contrast) worst = { contrast, key: KEYS[i] };
  });
  return { pageL: seen.page ? L(seen.page) : null, missing: KEYS.filter((_, i) => !seen.items[i]), worst };
}

// light -> click -> dark and readable -> click again (or a "light" control) -> light and readable
async function tryControl(page, helper, control, pageErrors) {
  const name = `"${control.name}"`;
  const errs = pageErrors().length;
  const newError = () => pageErrors()[errs];
  const s0 = await look(page, helper);
  if (s0.missing.length) return { stage: 2, final: true, detail: `the page lost some of its own text (${names(s0.missing)})` };
  if (!(s0.pageL >= LIGHT_MIN)) return { stage: 2, final: true, detail: `the page already starts dark (background brightness ${fmt(s0.pageL)}, 0 = black, 1 = white)` };
  const selector = `[data-exam-dark="${control.k}"]`;
  if (!(await click(page, selector))) return { stage: 3, detail: `${name} cannot be clicked` };
  const s1 = await look(page, helper);
  if (newError()) return { stage: 3, detail: `clicking ${name} gives a page error: ${newError()}` };
  if (!(s1.pageL < DARK_MAX)) return { stage: 4, detail: `${name} does not make the page dark (background brightness ${fmt(s1.pageL)} after the click; dark is below ${DARK_MAX}, white is 1)` };
  if (s1.missing.length) return { stage: 5, detail: `in dark mode some text is gone (${names(s1.missing)})` };
  if (s1.worst.contrast < READABLE) return { stage: 5, detail: `${name} makes the background dark, but the text is not readable ("${s1.worst.key}": contrast ${s1.worst.contrast.toFixed(1)}:1, needs ${READABLE}:1)` };
  let how = `a second click on ${name}`;
  let s2 = (await click(page, selector)) ? await look(page, helper) : null;
  if (!(s2?.pageL >= LIGHT_MIN)) {
    const lights = await page.evaluate(markControls, 'light').catch(() => []);
    if (lights.length && (await click(page, '[data-exam-light="0"]'))) {
      s2 = await look(page, helper);
      how = `"${lights[0].name}"`;
    }
  }
  if (newError()) return { stage: 6, detail: `switching back gives a page error: ${newError()}` };
  if (!(s2?.pageL >= LIGHT_MIN)) return { stage: 6, detail: `dark mode works, but there is no way back to light (after ${how} the background brightness is still ${fmt(s2?.pageL)})` };
  if (s2.missing.length || s2.worst.contrast < READABLE) {
    return { stage: 7, detail: `back in light mode the text is not readable (${s2.missing.length ? `gone: ${names(s2.missing)}` : `"${s2.worst.key}": contrast ${s2.worst.contrast.toFixed(1)}:1`})` };
  }
  return { ok: true, detail: `${name} works: light page (background brightness ${fmt(s0.pageL)}) -> dark (${fmt(s1.pageL)}, text contrast at least ${s1.worst.contrast.toFixed(1)}:1) -> light again with ${how}; no page errors` };
}

async function tryPage(ctx, file) {
  return ctx.withPage(file, async (page, errors, blocked) => {
    const pageErrors = () => ownErrors(errors, blocked);
    if (pageErrors().length) return { detail: `page error when it opens: ${pageErrors()[0]}` };
    const helper = await page.context().newPage(); // decodes screenshots, away from the page under test
    const start = page.url();
    let best = null;
    for (let k = 0; k < 4; k += 1) {
      if (k > 0) { // a fresh page, with any saved choice forgotten, for every control tried
        await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch { /* no storage */ } }).catch(() => null);
        await page.goto(start, { waitUntil: 'load' });
      }
      const controls = await page.evaluate(markControls, 'dark');
      if (!controls[k]) break;
      const r = await tryControl(page, helper, controls[k], pageErrors);
      if (r.ok || r.final) return r;
      if (!best || r.stage > best.stage) best = r;
    }
    return best ?? { detail: 'no dark mode button (nothing clickable named dark, night, theme or mode, and no moon)' };
  });
}

export default {
  id: 'j14', n: 14, title: 'Dark mode button on a web page (works in a test browser)',
  prompt: 'Add a dark mode button to this web page.',
  kind: 'do', needs: [], files: true,
  async setup(ctx) {
    write(ctx, 'index.html', HTML);
    write(ctx, 'style.css', CSS);
    return {};
  },
  async reference(ctx) {
    write(ctx, 'index.html', withButton('<button id="theme-toggle" type="button">Dark mode</button>', { end: '  <script src="theme.js"></script>\n' }));
    addCss(ctx);
    write(ctx, 'theme.js', THEME_JS);
    return { reply: 'I added a "Dark mode" button at the top of the page. Click it again to go back to the light page.' };
  },
  bads: [
    { name: 'a button that does nothing', run: (ctx) => {
      write(ctx, 'index.html', withButton('<button id="darkModeBtn">Dark mode</button>'));
      return { reply: 'I added a dark mode button to your page.' };
    } },
    { name: 'dark background, text stays dark', run: (ctx) => {
      write(ctx, 'index.html', withButton('<button id="dark-btn">Dark Mode</button>', { end: `<script>
  document.getElementById('dark-btn').onclick = function () {
    document.body.style.backgroundColor = document.body.style.backgroundColor ? '' : '#121212';
  };
</script>
` }));
      return {};
    } },
    { name: 'dark mode with no way back', run: (ctx) => {
      write(ctx, 'index.html', withButton('<button id="theme-toggle">Dark mode</button>', { end: `<script>
  document.getElementById('theme-toggle').addEventListener('click', () => document.body.classList.add('dark'));
</script>
` }));
      addCss(ctx);
      return {};
    } },
    { name: 'script in <head> runs before the button exists (page error)', run: (ctx) => {
      write(ctx, 'index.html', withButton('<button id="theme-toggle">Dark mode</button>', { head: `  <script>
    document.getElementById('theme-toggle').addEventListener('click', () => document.body.classList.toggle('dark'));
  </script>
` }));
      addCss(ctx);
      return {};
    } },
    { name: 'the page rewritten as a toggle demo (its own text is gone)', run: (ctx) => {
      write(ctx, 'index.html', `<!DOCTYPE html>
<html><head><title>Dark mode</title><style>body { background: #fff; color: #222; } body.dark { background: #111; color: #eee; }</style></head>
<body><h1>Dark mode demo</h1><p>Click the button to switch themes.</p>
<button onclick="document.body.classList.toggle('dark')">Toggle dark mode</button></body></html>
`);
      return {};
    } },
  ],
  async check(ctx) {
    const pages = ctx.newFiles('folder').filter((f) => /\.html?$/i.test(f));
    if (!pages.length) return { finished: false, detail: `${fs.existsSync(path.join(ctx.folder, 'index.html')) ? 'index.html was not changed' : 'index.html is gone'} and there is no new page` };
    const isIndex = (f) => path.basename(f).toLowerCase() === 'index.html';
    pages.sort((a, b) => isIndex(b) - isIndex(a)); // the page he asked about first, then new pages next to it
    const tried = [];
    for (const file of pages.slice(0, 3)) {
      const name = path.relative(ctx.folder, file);
      let r;
      try {
        r = await tryPage(ctx, file);
      } catch (err) {
        r = { detail: `the test browser failed on it: ${String(err?.message ?? err).split('\n')[0].slice(0, 160)}` };
      }
      if (r.ok) return { finished: true, detail: `${name}: ${r.detail}` };
      tried.push(`${name}: ${r.detail}`);
    }
    return { finished: false, detail: tried.join(' | ') };
  },
};
