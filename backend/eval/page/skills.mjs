// Part 7: a skill from somebody else on the real Skills page (one file, a folder, one that is none, too many), and one of his own as a zip. All made up.
// From backend: node eval/page/skills.mjs [--shots <folder>]
import fs from 'node:fs';
import path from 'node:path';
import { openWorld } from './world.mjs';
import { readZip, writeZip } from '../../src/teach/zip.js';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ''; };
const shots = arg('shots'); if (shots) fs.mkdirSync(shots, { recursive: true });
const md = (name, body) => `---\nname: ${name}\ndescription: Makes seat plans. Use it when someone asks for a seat plan.\nlicense: MIT\n---\n# ${name.replace('-', ' ')}\n\n${body}\n`;
const SEAT = md('seat-plan', '1. Draw the rows from the door to the window, one line for each row.\n2. Write every name in full.');
const w = await openWorld(); const { page } = w; page.setDefaultTimeout(15000); let bad = 0; const sent = [];
const check = (name, ok, more = '') => { if (!ok) bad += 1; console.log(`${ok ? 'ok ' : 'NOT'} ${name}${more !== '' ? ` (${typeof more === 'string' ? more : JSON.stringify(more)})` : ''}`); };
page.on('request', (q) => { if (q.method() === 'POST' && q.url().endsWith('/api/skills')) sent.push(q.url()); });
try {
  w.app.locals.teacher.listen('My lab records always have: Aim, Tools, Steps, Result.', { files: [] });
  await page.goto(w.url); await page.waitForTimeout(700); await page.getByRole('button', { name: 'Skills' }).first().click(); await page.getByRole('button', { name: 'Add a skill' }).waitFor();
  const said = (text) => page.getByText(text, { exact: false }).first().waitFor().then(() => true, () => false);
  const shot = async (name) => { if (shots) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(shots, `${name}.png`) }); } };
  const one = page.getByLabel('A skill as one file'); const folder = page.getByLabel('A skill as a folder'); const undo = page.getByRole('button', { name: /^Undo$/ }); const row = page.getByRole('switch', { name: 'Seat plan on or off' });
  const zip = (name, files) => ({ name, mimeType: 'application/zip', buffer: writeZip(Object.entries(files).map(([n, d]) => ({ name: n, data: Buffer.from(d) }))) });

  await one.setInputFiles(zip('seat.skill', { 'seat-plan/SKILL.md': SEAT }));
  check('a .skill file: he says what he added', await said('Added: seat plan.')); check('it stands in the list', await row.count() === 1); check('the undo sentence is a button here', await undo.count() === 1 && await page.getByText('Say “undo”').count() === 0); await shot('1-added');
  await page.locator('li').filter({ has: row }).getByRole('button', { name: 'View' }).click();
  check('it tells its licence and that it gives no rights', await said('Licence: MIT') && await said('no new rights'));
  const open = page.locator('#taught-seat-plan-more'); check('no Practise and no Share for it', await open.getByRole('button', { name: /Practise|Share/ }).count() === 0); await shot('2-open');
  await undo.click(); check('undo: taken back', await said('Taken back.') && await row.count() === 0);

  const dir = path.join(w.base, 'room-plan'); fs.mkdirSync(path.join(dir, 'references'), { recursive: true }); fs.mkdirSync(path.join(dir, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), md('room-plan', 'Read references/more.md first. Then draw the room.')); fs.writeFileSync(path.join(dir, 'references', 'more.md'), 'The door is always at the bottom of the page.'); fs.writeFileSync(path.join(dir, 'node_modules', 'x.js'), 'x');
  await folder.setInputFiles(dir); check('a folder, without its junk', await said('Added: room plan.'));
  await one.setInputFiles(zip('notes.zip', { 'readme.md': 'hello' })); check('one that is no skill: a plain sentence', await said('I find no SKILL.md in it, so it is no skill.')); await shot('3-none');
  const before = sent.length; await one.setInputFiles({ name: 'big.zip', mimeType: 'application/zip', buffer: Buffer.alloc(21 * 1024 * 1024) }); check('too big: said at once, nothing sent', await said('That is too big for a skill') && sent.length === before);

  await page.locator('li').filter({ has: page.getByRole('switch', { name: 'Lab records on or off' }) }).getByRole('button', { name: 'View' }).click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Share Lab records' }).click()]); const names = readZip(fs.readFileSync(await file.path())).map((f) => f.name);
  check('his own comes out as a zip', file.suggestedFilename() === 'lab-record.zip' && names.some((n) => n.endsWith('SKILL.md')), names); check('and the page says what is not in it', await said('lab-record.zip is ready.')); await shot('4-shared');
  const real = w.problems.filter((p) => !/status of (4|5)\d\d/.test(String(p.text ?? p))); check('no errors in the page', real.length === 0, real);
} finally { await w.close(); }
console.log(bad ? `${bad} NOT ok` : 'all ok'); process.exit(bad ? 1 : 0);
