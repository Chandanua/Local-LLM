// "Take a screenshot" in the + menu: node eval/page/snip.mjs   (hidden browser, made-up screen; nothing of the real screen is taken)
// GATE (fixed before the first run): every way ends with something he can see: the next step, the picture, or nothing when he closed the window himself.
import { openWorld } from './world.mjs';

/* global window, document, navigator, DataTransfer, File, ClipboardEvent */
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${JSON.stringify(more)})` : ''}`); };
const w = await openWorld(); const { page } = w; page.setDefaultTimeout(8000);
const press = async () => { await page.getByRole('button', { name: 'Add files' }).first().click(); await page.getByText('Take a screenshot', { exact: true }).click(); await page.waitForTimeout(500); };
const said = () => page.evaluate(() => [...document.querySelectorAll('p.said')].map((p) => p.textContent).join(' | '));
try {
  await page.addInitScript(() => { // ?app=yes / no: inside the app, and whether Windows' tool opens; ?capture=...: a browser
    const q = new URLSearchParams(window.location.search); const inApp = q.get('app'); window.asked = 0;
    if (inApp) window.desktop = new Proxy({ snip: async () => { window.asked += 1; return { ok: inApp === 'yes' }; } }, { get: (o, k) => o[k] ?? (typeof k !== 'string' || k === 'then' ? undefined : /^on[A-Z]/.test(k) ? () => () => {} : async () => null) });
    if (q.get('capture')) navigator.mediaDevices.getDisplayMedia = async () => { window.asked += 1; throw Object.assign(new Error('x'), { name: q.get('capture') }); };
  });
  const open = (q) => page.goto(`${w.url}/?${q}`).then(() => page.waitForTimeout(700));
  await open('app=yes'); await press(); check('in the app: Windows\' tool opens, and the next step stands there', await said() === 'Mark what I should see, then press Ctrl+V here.' && await page.evaluate(() => window.asked) === 1, await said());
  await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(900)], 'image.png', { type: 'image/png' })); document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await page.waitForTimeout(300);
  check('pasted: the picture is there, the sentence is gone', await said() === '' && await page.getByRole('button', { name: /^Remove / }).count() === 1, await said());
  await open('app=no'); await press(); check('the tool does not open: how to do it by hand', /^Press Win\+Shift\+S/.test(await said()), await said());
  await open('capture=NotReadableError'); await press(); check('a browser that cannot: says so, and how else', /^The screen could not be captured\. Press Win\+Shift\+S/.test(await said()), await said());
  await open('capture=NotAllowedError'); await press(); check('he closed the window himself: no word', await said() === '' && await page.evaluate(() => window.asked) === 1, await said());
  const real = w.problems.filter((p) => !/status of (4|5)\d\d/.test(String(p.text ?? p))); check('no errors in the page', real.length === 0, real);
} finally { await w.close(); }
console.log(bad ? `FAIL (${bad})` : 'PASS'); process.exit(bad ? 1 : 0);
