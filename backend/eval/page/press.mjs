// Part 3: every button of every page, menu and settings tab pressed once. node eval/page/press.mjs [--only home,chat,set-voice] [--port 3012]
// Made-up data, a stub model, a hidden Edge window, no sound, a made-up microphone; files are never really opened (the host is a stand-in).
// Gate (written before the first run): 0 errors in the page and its console, 0 buttons that do nothing.
/* global document, window, MutationObserver, location */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { codeFor } from '../../src/permissions/change-code.js';
import { createHost } from '../../src/sandbox/host.js';
import { openWorld } from './world.mjs';

const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const only = arg('--only', null)?.split(','); const port = Number(arg('--port', 3012));
const log = console.log; console.log = () => {}; console.warn = () => {};
const TOKEN = 'page-test-token-0123456789abcdef-0123456789'; const opened = [];
const still = createHost({ run: async () => ({ code: 0, stdout: '', stderr: '' }), notify: async () => ({ ok: true }) }); // (its own run: no PowerShell, no program)
const host = { ...still, openPath: async ({ target, mine }) => { const t = still.checkTarget(target, { mine }); opened.push(t.path ?? t.href); return { opened: target }; } };
const w = await openWorld({
  port, pagePort: port + 2200, env: { JOBS: 'true' }, args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  deps: { host },
});
const { page } = w; page.setDefaultTimeout(5000); const wait = (ms) => page.waitForTimeout(ms);
const call = async (method, where, body) => { const r = await fetch(`http://127.0.0.1:${port}${where}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'x-jarvis-desktop': '1', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { ok: r.ok, body: await r.json().catch(() => null) }; };

// the stand-in for the desktop app: it holds the line to the backend and signs changes, as the real one does after a click
let secret = ''; let n = 0; let line = null;
await new Promise((resolve, reject) => {
  line = http.get({ host: '127.0.0.1', port, path: '/api/desktop/capture/stream', headers: { Authorization: `Bearer ${TOKEN}`, 'x-jarvis-desktop': '1' } }, (res) => { let all = ''; res.on('data', (d) => { all += d; const got = /"secret":"(\w+)"/.exec(all); if (got) { secret = got[1]; resolve(); } }); });
  line.on('error', reject); setTimeout(() => reject(new Error('no line for the desktop app')), 8000).unref();
});
line.removeAllListeners('error'); line.on('error', () => {});
const signed = (change) => { n += 1; return { n, change, code: codeFor(secret, n, change) }; };
const project = path.join(w.base, 'My project'); fs.mkdirSync(project); fs.writeFileSync(path.join(project, 'README.md'), '# Hello\n');
await page.exposeFunction('standIn', async (what, x) => {
  if (what === 'changeControl') { const r = await call('POST', '/api/desktop/control', signed(x)); return r.ok ? { ok: true, control: r.body } : { ok: false, error: r.body?.error?.message ?? 'no' }; }
  if (what === 'chooseFolder') { const r = await call('POST', '/api/desktop/folder', signed({ folder: project, may: 'edit' })); return r.ok ? { ok: true, folder: r.body.chosen } : { ok: false, error: r.body?.error?.message ?? 'no' }; }
  return { ok: false, closed: true };
});
await page.addInitScript(() => {
  window.happened = []; const say = (x) => window.happened.push(x);
  const ask = (what) => (x) => { say(`app:${what}`); return window.standIn(what, x); };
  window.desktop = { notify() { say('app:notify'); }, openSettings() { say('app:settings'); }, connectBrain: ask('connectBrain'), changeControl: ask('changeControl'), chooseFolder: ask('chooseFolder'), dropFolder: ask('dropFolder'), snip: ask('snip'), removeBrain: ask('removeBrain'), titleColours() {}, canStartBrain: async () => true, startBrain: ask('startBrain') };
  const real = window.fetch; window.fetch = (...a) => { const m = a[1]?.method ?? 'GET'; const u = String(a[0]?.url ?? a[0]); if (m !== 'GET' || !/health|notifications|pending|runs\?|presence/.test(u)) say(`${m} ${u}`); return real(...a); };
  const put = window.navigator.clipboard?.writeText; if (put) window.navigator.clipboard.writeText = async () => { say('copied'); };
  const open = window.open; window.open = (...a) => { say('opened a window'); return a.length > 9 ? open(...a) : null; };
  const play = window.HTMLMediaElement.prototype.play; window.HTMLMediaElement.prototype.play = function go() { say('played'); return play.call(this); };
  for (const e of ['jarvis:control', 'jarvis:painted']) window.addEventListener(e, () => say(e));
  const own = '.fx, canvas, .ring, .spark, .glide'; // what moves by itself on every click does not count
  const watch = () => new MutationObserver((list) => { for (const m of list) { const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!el || el.closest?.(own) || (m.type === 'attributes' && ['style', 'd', 'data-pressed'].includes(m.attributeName) && el.closest('svg, .core'))) continue; if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((x) => x.matches?.(own))) continue; say(`page:${m.type}${m.attributeName ? `:${m.attributeName}` : ''}@${(el.className?.baseVal ?? el.className ?? el.tagName).toString().slice(0, 30)}`); } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.documentElement) watch(); else document.addEventListener('readystatechange', watch, { once: true });
});
const wav = Buffer.alloc(44 + 1600); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 1600, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16000, 24); wav.writeUInt32LE(32000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(1600, 40);
await page.route('**/api/tts', (r) => r.fulfill({ contentType: 'audio/wav', body: wav })); // (a moment of silence in place of the voice)
let more = []; page.on('filechooser', () => more.push('file window')); page.on('download', () => more.push('download')); page.on('popup', (p) => { more.push('popup'); p.close().catch(() => {}); }); page.on('dialog', (d) => { more.push(`DIALOG ${d.message()}`); d.dismiss().catch(() => {}); });

const WHAT = 'button, summary, select, a[href], [role=switch], [role=menuitem], input[type=range], input[type=color], input[type=checkbox], input[type=time]';
// what can be pressed now, in the top window of the page (a menu or dialog first); a key that finds the same one again
const list = (within) => page.evaluate(({ what, where }) => {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (el.checkVisibility?.({ visibilityProperty: true }) ?? true); };
  const roots = where ? [...document.querySelectorAll(where)].filter(shown) : [document.body]; const root = roots.at(-1); if (!root) return [];
  const count = {}; document.querySelectorAll('[data-press]').forEach((x) => x.removeAttribute('data-press'));
  return [...root.querySelectorAll(what)].filter(shown).map((el) => {
    const name = (el.getAttribute('aria-label') || el.textContent || el.title || el.type || '').trim().replace(/\s+/g, ' ').replace(/\d+:\d+|\d+/g, '#').slice(0, 60); const kind = el.tagName.toLowerCase(); count[kind + name] = (count[kind + name] ?? 0) + 1;
    const id = `${kind}|${name}|${count[kind + name]}`; el.setAttribute('data-press', id);
    const chosen = el.getAttribute('aria-pressed') === 'true' && !!el.closest('[role=group], .seg, .dial, .skins'); const here = !!el.getAttribute('aria-current') || (el.getAttribute('aria-selected') === 'true') || (el.getAttribute('aria-checked') === 'true' && /radio/.test(el.getAttribute('role') ?? ''));
    return { id, name, kind, type: el.type, off: el.disabled || el.getAttribute('aria-disabled') === 'true', chosen: chosen || here, menu: el.getAttribute('aria-haspopup') === 'menu' };
  });
}, { what: WHAT, where: within });
const one = (id) => page.locator(`[data-press="${id.replace(/["\\]/g, '\\$&')}"]`).first();

const ids = { chat: null };
const reload = async (hash = '') => { await page.goto(`${w.url}/${hash}`); await page.reload(); await wait(650); };
const nav = (id) => page.locator(`[data-ed="nav-${id}"]`).first().click();
const tab = async (id) => { await page.keyboard.press('Control+,'); await wait(200); await page.locator('dialog.set').getByRole('button').filter({ hasText: new RegExp(`^${id}`, 'i') }).first().click(); await wait(300); };
const PLACES = {
  home: { go: () => reload(), within: null },
  pane: { go: async () => { await reload(); await nav('library'); await wait(450); await page.locator('.main button.plain').first().click(); await wait(500); }, within: '.pane' },
  ...Object.fromEntries(['projects', 'library', 'lectures', 'routines', 'skills', 'control'].map((id) => [id, { go: async () => { await reload(); await nav(id); await wait(450); }, within: '.main' }])),
  ...Object.fromEntries(['appearance', 'customise', 'character', 'voice', 'memory', 'brain', 'alerts', 'kit'].map((id) => [`set-${id}`, { go: async () => { await reload(); await tab(id); }, within: 'dialog.set' }])),
  // (after the Library: its Undo takes the file away)
  chat: { go: async () => { await reload(); await page.locator('.rec .it').filter({ hasText: 'plan my week' }).first().click(); await wait(500); }, within: '.main' },
  search: { go: async () => { await reload(); await page.keyboard.press('Control+k'); await wait(250); }, within: 'dialog, .pal' },
  edit: { go: async () => { await reload(); await tab('customise'); await page.locator('dialog.set').getByRole('button', { name: 'Start editing' }).click(); await wait(300); }, within: '.edbar' },
  quick: { go: async () => { await page.setViewportSize({ width: 640, height: 480 }); await page.goto(`${w.url}/?quick=1`); await wait(650); }, within: null },
};
const LAST = /^(quiet hours|undo|delete|forget|remove|clear)/i; // these take the things of the others away
const results = { pressed: 0, off: [], nothing: [], errors: [] };
const fresh = async () => { await call('PUT', '/api/settings/look', { reset: true }); await call('PUT', '/api/settings/brain', { mode: 'smart' }); await page.evaluate(() => window.localStorage.clear()).catch(() => {}); };
async function press(place, item, open) {
  const at = w.problems.length; more = []; const el = one(item.id);
  const before = await page.evaluate(() => { window.happened.length = 0; window.scrolled = [...document.querySelectorAll('*')].reduce((s, e) => s + e.scrollTop, 0); return { where: location.href }; });
  try {
    if (item.kind === 'select') { const values = await el.locator('option').evaluateAll((o) => o.map((x) => x.value)); const now = await el.inputValue(); const next = values.find((v) => v !== now) ?? now; await el.selectOption(next); await wait(120); if (next !== now && (await el.inputValue().catch(() => '')) === next) more.push('another choice'); }
    else if (item.type === 'range') { await el.focus(); await el.press('ArrowRight'); if (!(await page.evaluate(() => window.happened.length))) await el.press('ArrowLeft'); }
    else if (item.type === 'color') await el.fill('#3366cc');
    else if (item.type === 'time') await el.fill('21:15');
    else await el.click({ timeout: 3000 });
  } catch (e) { results.errors.push(`${place} › ${open ?? ''}${item.name}: could not be pressed: ${e.message.split('\n').find((l) => /intercepts|not visible|outside|detached|not stable/.test(l)) ?? e.message.slice(0, 120)}`); return; }
  await wait(280); results.pressed += 1;
  const after = await page.evaluate(() => ({ what: window.happened, where: location.href, scrolled: [...document.querySelectorAll('*')].reduce((s, e) => s + e.scrollTop, 0) !== window.scrolled, focus: /^(input|textarea)$/i.test(document.activeElement?.tagName ?? '') })).catch(() => ({ what: ['new page'] }));
  const did = [...after.what, ...more, ...(after.where !== before.where ? ['address'] : []), ...(after.scrolled ? ['scrolled'] : []), ...(after.focus && item.kind === 'button' ? ['focus'] : [])].filter((x) => !/^page:attributes:(data-press|title)/.test(x));
  if (process.argv.includes('--show')) log(`  ${place} › ${open ?? ''}${item.name}: ${[...new Set(did)].slice(0, 5).join(' | ')}`);
  if (!did.length) results.nothing.push(`${place} › ${open ?? ''}${item.name}`);
  const back = page.locator('.toast button'); if (await back.count()) { await back.first().click({ timeout: 1500 }).catch((e) => results.errors.push(`${place} › ${open ?? ''}${item.name}: its undo could not be pressed: ${e.message.slice(0, 90)}`)); await wait(250); } // (so the next ones find the same things again)
  for (const p of w.problems.slice(at)) results.errors.push(`${place} › ${open ?? ''}${item.name}: ${p}`);
}
// made-up things, so that the rows and their buttons are there
async function furnish() {
  await page.goto(w.url); await wait(1200); const ask = page.getByPlaceholder(/./).last();
  const say = async (text, ms = 1800) => { await ask.fill(text); await ask.press('Enter'); await wait(ms); };
  w.stub.state.chatScript.push('Here is the plan.\n\n```js\nconst a = 1;\n```\n\nThat is **all** of it. See https://example.com for more.');
  await say('How do I plan my week?', 2500);
  w.script(['write_file', { path: 'one.txt', content: 'x' }], ['save_to', { path: 'one.txt', place: 'desktop' }], ['finish', w.FINISH]); await say('Make a text file one.txt and put it on my Desktop', 4000);
  await say('From now on put my name on every PDF'); await say('Remember that I like green tea');
  await call('POST', '/api/desktop/folder', signed({ folder: project, may: 'edit' }));
  await call('POST', '/api/jobs', { type: 'reminder', title: 'Drink water', payload: { text: 'Drink water' }, runAt: new Date(Date.now() + 864e5).toISOString() }).then((r) => { if (!r.ok) results.errors.push(`furnish: ${JSON.stringify(r.body)}`); });
}
try {
  await furnish(); ids.chat = 1; const base = w.problems.length; for (const p of w.problems) results.errors.push(`furnish: ${p}`);
  for (const [place, { go, within }] of Object.entries(PLACES)) {
    if (only && !only.includes(place)) continue;
    await fresh(); await go(); const items = (await list(within)).sort((a, b) => LAST.test(a.name) - LAST.test(b.name)); const start = Date.now(); if (!items.length) { results.errors.push(`${place}: nothing to press`); continue; }
    for (const item of items) {
      if (item.off) { results.off.push(`${place} › ${item.name}`); continue; } if (item.chosen) continue;
      await fresh(); await go(); await list(within); if (!(await one(item.id).count())) { results.errors.push(`${place} › ${item.name}: gone after a reload`); continue; }
      await press(place, item); if (!item.menu) continue;
      const inside = await list('.menu'); for (const sub of inside) { if (sub.off) { results.off.push(`${place} › ${item.name} › ${sub.name}`); continue; } if (sub.chosen) continue; await fresh(); await go(); await list(within); await one(item.id).click().catch(() => {}); await wait(200); await list('.menu'); if (!(await one(sub.id).count())) { results.errors.push(`${place} › ${item.name} › ${sub.name}: gone`); continue; } await press(place, sub, `${item.name} › `); }
    }
    log(`${place}: ${items.length} things, ${Math.round((Date.now() - start) / 1000)} s`);
  }
  void base;
} catch (e) { results.errors.push(`stopped: ${e.message.slice(0, 500)}`); } finally { line.destroy(); await w.close().catch(() => {}); }
log(`pressed ${results.pressed}, do nothing ${results.nothing.length}, errors ${results.errors.length}, switched off ${results.off.length}, files opened (stand-in) ${opened.length}`);
for (const k of ['nothing', 'errors', 'off']) for (const x of [...new Set(results[k])]) log(`${k}: ${x}`.slice(0, 330));
process.exit(results.nothing.length || results.errors.length ? 1 : 0);
