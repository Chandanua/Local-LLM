// The review of I3 (December 2026), what only a real page can show: page-2, page-3, page-10, page-11. node eval/page/i3-review.mjs [--shots <folder>]
// The desktop app is played by a small stand-in (window.desktop), the microphone by the browser's own test sound.
/* global document, window, DataTransfer, Event */
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); const { page, app } = w; page.setDefaultTimeout(8000); const { control, runs } = app.locals; const results = [];
const check = (name, ok, more = '') => { results.push(ok); log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const shot = async (p, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) return false; await page.waitForTimeout(50); } return true; };
const waiting = (name) => w.script(['write_file', { path: name, content: 'x' }], ['save_to', { path: name, place: 'desktop' }]);
const bridge = () => {
  window.told = []; window.isHidden = false; window.picked = 0;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.isHidden });
  window.desktop = { notify: async (n) => { window.told.push(n); return { ok: true }; }, chooseFolder: async () => { window.picked += 1; return { ok: false, error: 'Only your own click opens this. Try again.' }; }, dropFolder: async () => ({ ok: false }) };
};
const settled = async (p, name) => { const box = p.getByPlaceholder('Ask anything'); await box.waitFor(); waiting(name); await box.fill(`Make a text file ${name} and put it on my Desktop`); await box.press('Enter'); await until(() => runs.pendingApprovals().length === 1); await until(async () => await p.locator('[data-yesno]').count() === 1); };
const running = () => runs.list({ limit: 20 }).filter((r) => ['running', 'waiting', 'waiting_approval', 'queued'].includes(r.status)).length;
try {
  let noVoice = false; page.on('response', (r) => { if (r.status() !== 503) return; if (/\/api\/(?:tts|stt)$/.test(r.url())) noVoice = true; else w.problems.push(`503 from ${r.url()}`); });
  await page.addInitScript(bridge); await page.goto(w.url); control.apply({ id: 'desk', level: 1 });

  // page-2: the voice screen
  await settled(page, 'one.txt'); await page.evaluate(() => window.dispatchEvent(new Event('jarvis:voice-mode')));
  const screen = page.getByTestId('voice-overlay'); const open = await until(async () => await screen.count() === 1, 20000); check('the voice screen is open', open); await shot(page, 'r1-voice');
  await screen.getByRole('button', { name: /^Stop/ }).click();
  check('Stop on the voice screen ends the job', await until(() => runs.pendingApprovals().length === 0 && running() === 0), `${runs.pendingApprovals().length} waiting`);
  check('and says so', await until(async () => /Stopped.*job/.test(await screen.innerText())), (await screen.innerText()).replace(/\s+/g, ' ').slice(0, 160)); check('its question is gone', await until(async () => await screen.locator('[data-yesno]').count() === 0, 3000)); await shot(page, 'r2-stopped');
  await page.getByRole('button', { name: /Leave voice mode/ }).click(); await until(async () => await screen.count() === 0);

  // page-3: the window is hidden in the tray while a job asks
  await page.evaluate(() => { window.isHidden = true; window.told = []; });
  waiting('two.txt'); await page.getByPlaceholder('Ask anything').fill('Make a text file two.txt and put it on my Desktop'); await page.getByPlaceholder('Ask anything').press('Enter');
  await until(() => runs.pendingApprovals().length === 1); const told = async () => page.evaluate(() => window.told);
  check('hidden window: his desktop shows that there is a question, once', await until(async () => (await told()).length > 0, 3000) && (await told()).length === 1 && /question/.test((await told())[0].title) && /^[0-9a-f-]{36}$/.test((await told())[0].chatId), JSON.stringify(await told()));
  await page.evaluate(() => { window.isHidden = false; });
  for (const p of runs.pendingApprovals()) runs.cancel(p.runId);
  await until(() => running() === 0);

  // page-10: an Undo that worked only for some files
  let undone = 0; await page.route('**/api/runs/*/undo', (r) => { undone += 1; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(undone === 1 ? { reply: 'report.docx stays: another program has it open.', state: 'done' } : { reply: 'Everything is back.', state: 'undone' }) }); });
  await page.route('**/api/chat', async (r) => { const { chatId } = r.request().postDataJSON(); const e = (n, d) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`;
    await r.fulfill({ status: 200, contentType: 'text/event-stream', body: e('meta', { chatId, userMessageId: 'm1', model: 'x', sources: [], chat: { id: chatId, title: 'x' } }) + e('token', { t: 'Three files are changed.' }) + e('done', { messageId: '11111111-1111-4111-8111-111111111111', usage: null, flags: {}, runId: '22222222-2222-4222-8222-222222222222', undo: true }) }); });
  await page.getByPlaceholder('Ask anything').fill('Change my three files'); await page.getByPlaceholder('Ask anything').press('Enter');
  const undo = page.getByRole('button', { name: 'Undo', exact: true }).last(); await undo.waitFor(); await undo.click(); await until(async () => /report\.docx stays/.test(await page.locator('body').innerText()));
  check('after a part of an Undo the button is still there', await undo.count() === 1 && await undo.isEnabled()); await shot(page, 'r3-undo');
  if (await undo.count()) await undo.click();
  check('after the whole Undo it is gone', await until(async () => /Everything is back/.test(await page.locator('body').innerText()), 2000) && await page.getByRole('button', { name: 'Undo', exact: true }).count() === 0);
  await page.unroute('**/api/chat');

  // page-11 and page-3: the quick-ask window
  const quick = await page.context().newPage(); quick.setDefaultTimeout(8000); quick.on('pageerror', (e) => w.problems.push(`quick: ${e.message}`)); await quick.addInitScript(bridge); await quick.setViewportSize({ width: 640, height: 420 }); await quick.goto(`${w.url}/?quick=1`); await quick.getByPlaceholder('Ask anything').waitFor();
  await quick.getByRole('button', { name: '+', exact: true }).click(); await quick.getByRole('group', { name: 'Work in a folder' }).waitFor(); await shot(quick, 'r4-quick-menu');
  check('quick-ask offers no folder window that cannot open', await quick.getByRole('button', { name: /Choose a folder/ }).count() === 0); await quick.keyboard.press('Escape');
  await quick.getByPlaceholder('Ask anything').evaluate((el) => { const t = new DataTransfer(); t.items.add(new window.File([''], 'folder')); const e = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: { files: t.files, types: ['Files'], items: [{ kind: 'file', getAsFile: () => new window.File([''], 'folder'), webkitGetAsEntry: () => ({ isDirectory: true }) }] } }); el.dispatchEvent(e); });
  check('a folder dropped there gets an answer', await until(async () => /Open the main window/.test(await quick.locator('body').innerText()), 2000)); await shot(quick, 'r5-quick-drop');
  await settled(quick, 'three.txt'); await quick.evaluate(() => window.dispatchEvent(new Event('jarvis:quick-open'))); await quick.waitForTimeout(500);
  check('opened again while its job asks: the question is still there', await quick.locator('[data-yesno]').count() === 1); await shot(quick, 'r6-quick-again');
  for (const p of runs.pendingApprovals()) runs.cancel(p.runId);
  await until(() => running() === 0); await until(async () => await quick.locator('[data-testid="streaming"]').count() === 0);
  await quick.evaluate(() => window.dispatchEvent(new Event('jarvis:quick-open'))); check('and when it is done: a fresh chat', await until(async () => !/three\.txt/.test(await quick.locator('body').innerText()), 3000));
  const others = w.problems.filter((p) => !(noVoice && /status of 503/.test(p))); // (this world has no voice: nothing can be read aloud here)
  check('no error in the page', others.length === 0, others.slice(0, 4).join(' | '));
} catch (err) { check(`broke off: ${err.message.split('\n')[0]}`, false, (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(-300)); await shot(page, 'r9-broke-off'); } finally { await w.close(); }
log(`${results.filter(Boolean).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
