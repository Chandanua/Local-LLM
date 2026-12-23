// The Yes/No cards in a real browser (security review of I2: C-M1 to C-M4). node eval/page/questions.mjs [--shots <folder>]
/* global document */
import path from 'node:path';
import fs from 'node:fs';
import { openWorld } from './world.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld(); const { page, app } = w; page.setDefaultTimeout(6000); const { control, runs } = app.locals; const results = [];
const check = (name, ok, more = '') => { results.push(ok); log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const wait = (ms) => page.waitForTimeout(ms);
const cards = page.locator('[data-yesno]');
const open = () => runs.pendingApprovals().length;
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) return false; await wait(50); } return true; };
const saving = (name) => [['write_file', { path: name, content: 'hello' }], ['save_to', { path: name, place: 'desktop' }], ['finish', { ...w.FINISH, summary: `Made ${name}.`, changed_files: [name] }]];
const box = page.getByPlaceholder(/Ask anything|already type/);
const ask = async (text) => { await box.fill(text); await box.press('Enter'); };
try {
  const front = await page.goto(w.url); check('no other page may put it in a frame', front.headers()['x-frame-options'] === 'DENY');
  check('the page server passes nothing on to the desktop routes', (await page.request.post(`${w.url}/api/desktop/control`, { data: {} })).status() === 403 && (await page.request.post(`${w.url}/api/Desktop/control`, { data: {} })).status() === 403);
  control.apply({ id: 'desk', level: 1 });
  await box.waitFor();

  w.script(...saving('one.txt')); await ask('Make a text file with hello and put it on my Desktop');
  check('a job asks with one card', await until(async () => await cards.count() === 1), await cards.first().innerText().catch(() => ''));
  await shot('1-card-in-chat');
  await box.click(); await page.keyboard.type('yes my next idea'); await wait(700);
  check('he can type while an answer is written, and typing "y" answers nothing', await box.inputValue() === 'yes my next idea' && open() === 1, await box.inputValue());
  await box.fill(''); await page.locator('[data-testid="streaming"]').click({ position: { x: 5, y: 5 } }); await page.evaluate(() => document.activeElement?.blur());
  await w.view('Settings'); await wait(800); await page.evaluate(() => document.activeElement?.blur());
  const seen = await cards.evaluateAll((l) => l.filter((e) => e.getClientRects().length).length);
  if (!seen) { await page.keyboard.press('y'); await wait(300); }
  check('in another view the key Y reaches no hidden card', seen === 0 && open() === 1, `${seen} cards to be seen there`);
  await w.view('Chat'); await cards.first().waitFor(); await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('y'); await wait(200);
  check('a card that has just come up ignores a key', open() === 1);
  await wait(700); await page.keyboard.press('n');
  check('then N answers it, and nothing is saved', await until(() => open() === 0) && await until(async () => /you said no/i.test(await page.locator('body').innerText())) && fs.readdirSync(w.desktop).length === 0);
  await shot('2-after-no');

  // one job, two questions behind each other: the second card is another card, and a double click on Yes does not answer it
  const [write, save, end] = saving('two.txt'); w.script(write, ['save_to', { path: 'two.txt', place: 'documents' }], save, end); await ask('Make a text file with hello two and put it on my Desktop');
  await until(async () => await cards.count() === 1); const first = await cards.first().innerText(); await wait(600);
  await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press('y'); await until(async () => await cards.count() === 1 && await cards.first().innerText() !== first);
  await page.keyboard.press('y'); await wait(250);
  check('the next question does not take the second Y of a double press', open() === 1, `${first.split('\n')[0]} -> ${(await cards.first().innerText()).split('\n')[0]}`);
  await cards.first().getByRole('button', { name: 'Yes' }).click();
  check('a click on Yes saves the file', await until(() => fs.readdirSync(w.desktop).join() === 'two.txt') && fs.readdirSync(w.documents).join() === 'two.txt');
  await wait(500); await shot('3-after-yes');
  for (const [view, name] of [['Control', '4-control'], ['Settings', '5-settings']]) { await w.view(view); await wait(500); await shot(name); }
  check('no error in the page', w.problems.length === 0, w.problems.slice(0, 4).join(' | '));
} catch (err) { check(`broke off: ${err.message.split('\n')[0]}`, false, w.problems.slice(0, 4).join(' | ')); await shot('0-broke-off'); } finally { await w.close(); }
log(`${results.filter(Boolean).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
