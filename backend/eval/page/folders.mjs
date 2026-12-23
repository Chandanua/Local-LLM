// MASTER I 3.5 in a real hidden browser: a folder found by name, the Undo button, the folder choice. node eval/page/folders.mjs [--shots <folder>]
/* global document, window */
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const log = console.log; console.log = () => {}; console.warn = () => {};
let drive = '';
const w = await openWorld({ deps: { drives: () => [drive] } }); const { page } = w; page.setDefaultTimeout(6000); const results = [];
const check = (name, ok, more = '') => { results.push(ok); log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) return false; await page.waitForTimeout(50); } return true; };
const text = () => page.locator('body').innerText();
const box = page.getByPlaceholder('Ask anything'); const ask = async (t) => { await box.fill(t); await box.press('Enter'); };
drive = path.join(w.base, 'E'); fs.mkdirSync(path.join(drive, 'StayNet'), { recursive: true }); const file = path.join(drive, 'StayNet', 'app.js'); fs.writeFileSync(file, 'red'); const read = () => fs.readFileSync(file, 'utf8');
const plus = page.locator('button:has-text("+")').first();
try {
  await page.addInitScript(() => { window.desktop = { chooseFolder: async () => ({ ok: false, error: 'The backend is not connected. Try again in a moment.' }), notify() {}, openSettings() {} }; });
  await page.goto(w.url); await box.waitFor();
  await plus.click(); check('the menu offers a folder', await until(async () => /Choose a folder…/.test(await text()))); await shot('f0-menu');
  await page.getByRole('button', { name: 'Choose a folder…' }).click(); check('a failed choice says why', await until(async () => /not connected/.test(await text())));
  w.script(['write_file', { path: 'StayNet/app.js', content: 'blue' }], ['finish', { ...w.FINISH, summary: 'The color is blue now.' }]);
  await ask('Change the color to blue in my StayNet folder'); check('the answer says what changed, and where', await until(async () => /I changed app\.js in .*StayNet/.test(await text())) && read() === 'blue'); await shot('f1-changed');
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); check('Undo puts it back and says so', await until(async () => /Undone: app\.js is as before/.test(await text())) && read() === 'red' && await page.getByRole('button', { name: 'Undo', exact: true }).count() === 0); await shot('f2-undone');
  await plus.click(); const row = page.getByRole('menuitemradio', { name: /StayNet/ }); check('the folder is on the list now', await until(async () => await row.count() === 1)); await page.getByRole('button', { name: 'Pin StayNet' }).click(); check('it can be pinned', await until(async () => await page.getByRole('button', { name: 'Unpin StayNet' }).count() === 1)); await shot('f3-list');
  await row.click(); check('it stands over the message box', await page.getByTestId('folder-chip').innerText().then((t) => /Working in StayNet/.test(t))); await shot('f4-chip');
  w.script(['write_file', { path: 'StayNet/app.js', content: 'green' }], ['finish', { ...w.FINISH, summary: 'It is green now.' }]);
  await ask('Change the color to green'); check('a wish without a name works in it', await until(async () => read() === 'green'));
  await page.reload(); await box.waitFor(); await page.getByRole('button', { name: 'Expand sidebar' }).click().catch(() => {}); await page.getByText(/Change the color to blue/).first().click(); await until(async () => await page.getByRole('button', { name: 'Undo', exact: true }).count() > 0);
  await page.getByRole('button', { name: 'Undo', exact: true }).last().click(); check('after a reload Undo still works', await until(async () => read() === 'red'));
  // an attached file (3.5): work on it, the result lies on the Desktop
  await page.locator('input[type=file]').first().setInputFiles({ name: 'letter.txt', mimeType: 'text/plain', buffer: Buffer.from('I will be abesnt.') });
  w.script(['write_file', { path: 'letter.txt', content: 'I will be absent.' }], ['finish', { ...w.FINISH, summary: 'The typo is fixed.' }]); await ask('Fix the typos in this');
  check('an attached file is worked on, the result is on the Desktop', await until(async () => /letter\.txt is on your Desktop\./.test(await text())), (await text()).slice(-200).replace(/\s+/g, ' ')); await shot('f5-attached');
  check('no error in the page', w.problems.length === 0, w.problems.slice(0, 4).join(' | '));
} catch (err) { check(`broke off: ${err.message.split('\n')[0]}`, false, (await page.evaluate(() => document.body.innerText)).slice(-300)); await shot('f9-broke-off'); } finally { await w.close(); }
log(`${results.filter(Boolean).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
