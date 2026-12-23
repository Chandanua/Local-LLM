// MASTER I 3.7 in a real hidden browser: the Skills page. node eval/page/skills.mjs [--shots <folder>]
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const log = console.log; console.log = () => {}; console.warn = () => {};
const w = await openWorld({ deps: {} }); const { page } = w; page.setDefaultTimeout(6000); const results = [];
const check = (name, ok, more = '') => { results.push(ok); log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
try {
  await page.goto(w.url); await page.getByRole('button', { name: 'Skills', exact: true }).click(); await page.getByText('Excel tables').waitFor(); check('fourteen skills with a switch', await page.getByRole('switch').count() === 14); await shot('s1-list');
  const sw = page.getByRole('switch', { name: 'Excel tables' }); await sw.click(); await page.waitForTimeout(300); check('a click switches it off', await sw.getAttribute('aria-checked') === 'false');
  await page.reload(); await page.getByRole('button', { name: 'Skills', exact: true }).click(); await sw.waitFor(); check('it stays off after a reload', await sw.getAttribute('aria-checked') === 'false'); await sw.click();
  await page.getByRole('listitem').filter({ hasText: 'Excel tables' }).getByRole('button', { name: 'View and edit' }).click(); const box = page.getByLabel('Text of Excel tables'); check('its text can be read', /excel\.py make/.test(await box.inputValue())); await shot('s2-open');
  await box.fill('x'.repeat(9000)); await page.getByRole('button', { name: 'Save' }).click(); await page.getByRole('alert').waitFor(); check('too long is said in plain words', /too long/.test(await page.getByRole('alert').innerText()));
  await box.fill('Always add a column called Notes.'); await page.getByRole('button', { name: 'Save' }).click(); await page.getByText('with your changes').waitFor(); check('his own text is kept', true); await shot('s3-changed');
  await page.getByRole('button', { name: 'Back to the original' }).click(); await page.getByText('with your changes').waitFor({ state: 'detached' }); check('and the original comes back', /excel\.py make/.test(await box.inputValue()));
  await page.setViewportSize({ width: 420, height: 800 }); await shot('s4-narrow'); check('no error in the page', w.problems.filter((p) => !/400/.test(p)).length === 0, w.problems.slice(0, 4).join(' | '));
} catch (err) { check(`broke off: ${err.message.split('\n')[0]}`, false); await shot('s9-broke-off'); } finally { await w.close(); }
log(`${results.filter(Boolean).length} of ${results.length}`);
process.exit(results.every(Boolean) ? 0 : 1);
