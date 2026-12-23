// MASTER I 3.1 in a real hidden browser: while a job runs the chat stays free. node eval/page/jobs.mjs [--shots <folder>]
/* global document */
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld(); const { page, app } = w; page.setDefaultTimeout(6000); const { control, runs } = app.locals; const results = [];
const check = (name, ok, more = '') => { results.push(ok); log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!(await f())) { if (Date.now() > end) return false; await page.waitForTimeout(50); } return true; };
const text = () => page.locator('body').innerText();
const lines = page.locator('[data-testid="streaming"]'); const cards = page.locator('[data-yesno]');
const box = page.getByPlaceholder('Ask anything');
const ask = async (t) => { await box.fill(t); await box.press('Enter'); };
const job = (name) => w.script(['write_file', { path: name, content: 'x' }], ['save_to', { path: name, place: 'desktop' }]);
const end = (name) => w.script(['finish', { ...w.FINISH, summary: `${name} is on your Desktop.` }]);
try {
  await page.goto(w.url); control.apply({ id: 'desk', level: 1 }); await box.waitFor();
  check('the first page has no ready-made questions', !/React hooks/.test(await text())); await shot('j0-start');
  job('one.txt'); await ask('Make a text file one.txt and put it on my Desktop'); await until(async () => await cards.count() === 1);
  await ask('What is the capital of France?');
  check('a question is answered while the job waits', await until(async () => /stub reply/.test(await text())) && await cards.count() === 1);
  await ask('Make a text file two.txt and put it on my Desktop');
  check('a second job stands in the queue, with its own line and Stop', await until(async () => /Waiting for another job to finish/.test(await text())) && await lines.count() === 2); await shot('j1-two-jobs');
  await ask('also write the date into it');
  check('a note is taken for the job', await until(async () => /Okay, I tell the job/.test(await text())));
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  check('Stop ends only that job', await until(async () => /Stopped\. Nothing was saved\./.test(await text())) && await cards.count() === 1 && await lines.count() === 1);
  // the page is loaded again in the middle of the job
  await page.reload(); await box.waitFor();
  await page.getByRole('button', { name: 'Expand sidebar' }).click(); await page.getByText(/Make a text file one/).first().click();
  check('after a reload the job is still there, with its question', await until(async () => await cards.count() === 1), `${await cards.count()} cards`); await shot('j2-after-reload');
  end('one.txt'); end('one.txt'); await page.waitForTimeout(700); await cards.first().getByRole('button', { name: 'Yes' }).click();
  check('its answer arrives in the chat by itself', await until(async () => /one\.txt is on your Desktop\./.test(await text())) && await until(async () => await lines.count() === 0)); await shot('j3-done');
  check('the file is there, the stopped one is not', fs.readdirSync(w.desktop).join() === 'one.txt' && runs.pendingApprovals().length === 0);
  await page.getByRole('button', { name: 'Show details' }).first().click();
  check('"Show details" shows the steps of the job', await until(async () => /write_file/.test(await text())) && !/How to work here/.test(await text())); await shot('j4-details');
  check('no error in the page', w.problems.length === 0, w.problems.slice(0, 4).join(' | '));
} catch (err) { check(`broke off: ${err.message.split('\n')[0]}`, false, (await page.evaluate(() => document.body.innerText)).slice(-300)); await shot('j9-broke-off'); } finally { await w.close(); }
log(`${results.filter(Boolean).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
