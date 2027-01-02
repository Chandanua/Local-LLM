// Part 3: one screenshot per page and theme. node eval/page/look.mjs --shots <folder> [--only name,name] [--port 3012]; the buttons are pressed by press.mjs
// Made-up data, a stub model, a hidden Edge window. Gate (written before the first run): 0 errors in the page and its console.
/* global window */
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

const arg = (name, or) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : or);
const shots = arg('--shots', null); const only = arg('--only', null)?.split(','); const port = Number(arg('--port', 3012));
const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld({ port, pagePort: port + 2200 }); const { page } = w; page.setDefaultTimeout(8000);
const wait = (ms) => page.waitForTimeout(ms);
const shot = async (name) => { if (!shots || (only && !only.some((o) => name.includes(o)))) return; fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`) }); };
const PAGES = ['projects', 'library', 'lectures', 'routines', 'skills', 'control'];
const TABS = ['appearance', 'customise', 'character', 'voice', 'memory', 'brain', 'alerts', 'kit'];
const LONG = 'Here is the plan.\n\n## Steps\n\n1. Read the file\n2. Make the table\n\n| Day | Work |\n|---|---|\n| Mon | Lab |\n| Tue | Report |\n\n```js\nconst a = 1; // a line of code\nconsole.log(a);\n```\n\nThat is **all** of it.';
const go = async (id) => { await page.evaluate((to) => window.dispatchEvent(new window.CustomEvent('jarvis:go', { detail: to })), id); await wait(350); };
const nav = async (id) => { const b = page.locator(`[data-ed="nav-${id}"]`).first(); if (await b.count()) { await b.click(); await wait(350); } else await go(id); };
const skin = async (id) => { await page.request.put(`${w.url}/api/settings/look`, { data: { skin: id } }); await page.reload(); await wait(900); };
const settings = async (tab) => { await page.keyboard.press('Control+,'); await wait(300); const t = page.getByTestId(`settings-${tab}`); if (!(await t.count())) await page.locator('dialog, [role=dialog]').getByRole('button', { name: new RegExp(`^${tab}`, 'i') }).first().click(); await wait(350); };
const shut = async () => { for (let i = 0; i < 4; i++) { await page.keyboard.press('Escape'); await wait(80); } };
try {
  await page.goto(w.url); await wait(1200);
  const ask = page.getByPlaceholder(/./).last();
  const wanted = (...names) => !only || only.some((o) => names.some((x) => x.includes(o) || o.includes(x)));
  for (const s of ['graphite', 'paper', 'midnight']) {
    if (!wanted(s, 'home', 'set-', ...PAGES)) break;
    await skin(s); await shot(`${s}-home`);
    for (const p of PAGES) { await nav(p); await shot(`${s}-${p}`); }
    for (const t of TABS) { await settings(t); await shot(`${s}-set-${t}`); await shut(); }
  }
  await skin('graphite');
  w.stub.state.chatScript.push(LONG); await ask.fill('How do I plan my week?'); await ask.press('Enter'); await wait(2500); await shot('chat-answer');
  await page.request.post(`${w.url}/api/stop-everything`); // puts him on Tight, so he really asks
  w.script(['write_file', { path: 'one.txt', content: 'x' }], ['save_to', { path: 'one.txt', place: 'desktop' }], ['finish', w.FINISH]);
  await ask.fill('Make a text file one.txt and put it on my Desktop'); await ask.press('Enter'); await wait(3500); await shot('chat-question');
  const yes = page.getByRole('button', { name: /^Yes/ }).first(); if (await yes.count()) { await yes.click(); await wait(2500); } await shot('chat-job-done');
  if (wanted('now-pane')) {
    const html = '<!doctype html><style>body{font-family:sans-serif;padding:40px;background:#fff7ec}h1{font-size:44px}</style><h1>Tea stall</h1><p>Open from 7 to 19.</p><button onclick="alert(1)">Order</button>';
    w.script(['write_file', { path: 'stall.html', content: html }], ['write_file', { path: 'marks.csv', content: 'Name,Maths,Physics\nAsha,78,91\nRavi,64,70\nMeena,88,59' }], ['save_to', { path: 'stall.html', place: 'desktop' }], ['save_to', { path: 'marks.csv', place: 'desktop' }], ['finish', w.FINISH]);
    await ask.fill('Make a web page stall.html and a table marks.csv and put them on my Desktop'); await ask.press('Enter'); await wait(3500);
    for (let i = 0; i < 3; i += 1) { const y = page.getByRole('button', { name: /^Yes/ }).first(); if (await y.count()) { await y.click(); await wait(2000); } }
    const chip = (name) => page.getByTestId('file-chips').getByRole('button', { name }).last();
    await chip('stall.html').click(); await wait(600); await shot('now-pane-page'); await chip('marks.csv').click(); await wait(600); await shot('now-pane-table'); await page.keyboard.press('Escape'); await wait(300);
  }
  // the states one sees only for a moment
  w.script(['write_file', { path: 'two.txt', content: 'x' }], ['read_file', { path: 'two.txt' }]); w.stub.state.agentScript.push('HANG'); await ask.fill('Make a text file two.txt and put it on my Desktop'); await ask.press('Enter'); await wait(2500); await shot('now-working'); await page.keyboard.press('Escape'); await wait(300);
  await page.evaluate(() => window.dispatchEvent(new window.CustomEvent('jarvis:go', { detail: 'home' }))); await page.reload(); await wait(700);
  await page.addInitScript(() => { window.desktop = { notify() {}, openSettings() {}, titleColours() {}, canStartBrain: async () => true, startBrain: async () => ({ ok: true }) }; });
  let sick = true; await page.route('**/api/health', (r) => (sick ? r.fulfill({ json: { ok: false, ollama: { reachable: false }, db: { ok: true } } }) : r.continue()));
  await page.reload(); await wait(900); await shot('now-brain-off');
  await page.getByRole('button', { name: 'Start my brain' }).click(); await wait(400); await shot('now-brain-starting');
  sick = false; await page.evaluate(() => window.dispatchEvent(new window.Event('focus'))); await wait(700); await shot('now-brain-back');
  await settings('customise'); await page.getByRole('button', { name: 'Start editing' }).click(); await wait(300); await page.locator('[data-ed="hi"]').click(); await wait(300); await shot('now-edit'); await shut();
  await page.request.put(`${w.url}/api/settings/look`, { data: { size: 1.3 } }); await page.setViewportSize({ width: 640, height: 480 }); await page.goto(`${w.url}/?quick=1`); await wait(700); await shot('now-quick');
  log(`problems: ${w.problems.length}`); for (const p of [...new Set(w.problems)]) log(`  ${p}`);
} catch (e) { log(`stopped: ${e.message.slice(0, 600)}`); await shot('zz-stopped'); for (const p of [...new Set(w.problems)]) log(`  ${p}`); } finally { await w.close(); }
