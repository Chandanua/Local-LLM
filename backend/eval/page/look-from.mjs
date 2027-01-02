// Part 7: a look from a picture or a web page, in the real page. The web page is made up, nothing goes online.
// From backend: node eval/page/look-from.mjs --picture <a picture with one red thing on light paper> [--shots <folder>]
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';

/* global document, getComputedStyle */
const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ''; };
const shots = arg('shots'); if (shots) fs.mkdirSync(shots, { recursive: true });
const html = '<style>:root{--brand:#0a7d4f}body{background:#101418;color:#eee}a{color:var(--brand)}button{background:var(--brand);border-radius:0}</style><h1>Shop</h1>';
const w = await openWorld({ deps: { lookFrom: { read: async (url) => { if (url.includes('gone')) throw Object.assign(new Error('no'), { code: 'BAD_ANSWER' }); return { status: 200, headers: { 'content-type': 'text/html' }, url, text: html, cut: false }; } } } });
const { page } = w; page.setDefaultTimeout(15000); let bad = 0; const sent = [];
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
page.on('request', (q) => { if (q.url().endsWith('/look/from')) sent.push(q.postData() ?? ''); });
try {
  await page.goto(w.url); await page.waitForTimeout(700); await page.keyboard.press('Control+,');
  await page.locator('dialog.set').getByRole('button').filter({ hasText: /^Customise/ }).first().click();
  const now = () => page.evaluate(() => { const r = document.documentElement; return { skin: r.dataset.skin, acc: getComputedStyle(r).getPropertyValue('--acc').trim() }; });
  const shot = async (name) => { if (shots) { await page.getByText('The colours I found').scrollIntoViewIfNeeded(); await page.waitForTimeout(700); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const said = (text) => page.getByText(text, { exact: false }).first().waitFor().then(() => true, () => false);
  const start = await now();

  await page.getByLabel('A picture for the colours').setInputFiles(arg('picture'));
  check('a picture: he says so', await said('The colours of the picture are on')); const one = await now();
  check('a light picture gives the light look and its own colour', one.skin === 'paper' && one.acc !== start.acc, one);
  check('only a list of colours was sent, at most 4096', Object.keys(JSON.parse(sent[0])).join() === 'colours' && JSON.parse(sent[0]).colours.length <= 4096, JSON.parse(sent[0]).colours.length);
  await shot('1-picture');
  await page.getByRole('button', { name: /^Undo$/ }).first().click(); await page.waitForTimeout(600);
  check('undo brings the old look back', JSON.stringify(await now()) === JSON.stringify(start), await now());

  await page.getByLabel('A picture for the colours').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  check('a broken picture: a plain sentence', await said('I cannot open this picture'));

  const address = page.getByLabel('Address of a web page for the colours');
  await address.fill('shop.example'); await address.press('Enter');
  check('a web page: he says so', await said('The colours of shop.example are on')); const two = await now();
  check('a dark page gives a dark look with its colour', two.skin !== 'paper' && two.acc !== one.acc, two); await shot('2-page');
  const other = page.getByRole('group', { name: 'The colours I found' }).getByRole('button').first(); await other.click(); await page.waitForTimeout(400);
  check('a click on another colour makes it the main one', await other.getAttribute('aria-pressed') === 'true');
  await address.fill('gone.example'); await address.press('Enter');
  check('a page that does not answer: a plain sentence', await said('The page did not answer'));
  await address.fill('hello there'); await address.press('Enter');
  check('not an address: a plain sentence', (await page.locator('.bad-word').first().waitFor().then(() => page.locator('.bad-word').first().textContent(), () => '')).length > 10, await page.locator('.bad-word').first().textContent());
  await page.reload(); await page.waitForTimeout(900); check('the look stays after a new start', (await now()).skin === two.skin);
  const real = w.problems.filter((p) => !/status of (4|5)\d\d/.test(String(p.text ?? p))); check('no errors in the page', real.length === 0, real);
} finally { await w.close(); }
console.log(bad ? `${bad} NOT ok` : 'all ok'); process.exit(bad ? 1 : 0);
