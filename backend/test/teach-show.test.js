// TEACH 3.1b with a stand-in for the box: what comes out of a sample, and what must not
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { RULES } from '../eval/teach/things.mjs';
import { fs, os, path } from './control/world.js';
import { hear } from '../src/teach/hear.js';
import { createStore } from '../src/teach/store.js';
import { createTeacher } from '../src/teach/teacher.js';
let base; let n = 0; let t; let look; let ran; let state;
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'teach-show-')); }); afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const LOOK = { kind: 'docx', margins: { left: 18 }, body: { font: 'Arial', size: 10 }, header: 'Green Leaf Traders', logo: true, parts: ['QUOTATION', 'Items', 'For Meena 4711'], outline: [{ part: 'QUOTATION' }, { label: 'Date' }, { part: 'Items' }, { table: ['Item', 'Total'] }, { part: 'For Meena 4711' }, { text: true }] };
beforeEach(() => {
  n += 1; const dir = path.join(base, `d${n}`); look = LOOK; ran = []; state = {};
  const boxFor = (at) => ({ exec: async (cmd) => { ran.push(cmd); if (!look) return { exitCode: 1, stderr: 'broken' }; fs.mkdirSync(path.join(at, 'out')); fs.writeFileSync(path.join(at, 'out', 'look.json'), JSON.stringify(look)); fs.writeFileSync(path.join(at, 'out', 'logo.png'), 'x'); return { exitCode: 0, stdout: '' }; } });
  t = createTeacher({ store: createStore({ dir }), state: { get: () => state, set: (v) => { state = v; } }, script: () => 'code', boxFor, jobsRoot: path.join(base, `jobs${n}`), reserved: ['pdf'] });
});
const file = (name) => { const p = path.join(base, name); fs.writeFileSync(p, 'x'); return { name, path: p }; }; const said = (m) => hear(m, { files: [{}] });
it('a file becomes a skill, its private headings do not, and nothing of the file stays in the work folder', async () => {
  const h = said('This is how my quotations look. Make them like this.'); expect(h).toMatchObject({ kind: 'show', keep: true }); const r = await t.show(h, file('w2.docx')); expect(r.reply).toMatch(/^Learned: quotations, like your file\. I took the letters Arial 10, the margins, the logo and the parts QUOTATION and Items\. Names and numbers in it are not kept\./);
  const s = t.skills()[0]; expect(s).toMatchObject({ name: 'quotation', makes: 'docx', from: 'shown' }); expect(s.text).toContain('Date: <today>'); expect(JSON.stringify([s, t.store.read('quotation', 'look.json'), t.store.read('quotation', 'SKILL.md')])).not.toMatch(/Meena|4711/);
  expect(fs.readdirSync(path.join(base, `jobs${n}`))).toEqual([]); const job = t.forJob('Quotation for 10 chairs'); const at = path.join(base, `w${n}`); job.put(at); expect(fs.readdirSync(path.join(at, '.skills'))).toEqual(expect.arrayContaining(['look.json', 'logo.png', 'word.py'])); t.undo(r.undo); expect(t.skills()).toEqual([]);
});
it('his parts stay when he shows a file later; an older logo goes', async () => { t.listen('My lab record is always: aim, tools, result.'); await t.show(said('Make my lab records like this one from now on'), file('x.docx')); expect(t.skills()[0].parts).toEqual(['Aim', 'Tools', 'Result']); expect(t.skills()[0].look.body.font).toBe('Arial'); });
it('no name: from the file or he is asked; a broken file and a picture say so', async () => {
  expect((await t.show({ kind: 'show', thing: null }, file('2026_rent bill_final.docx'))).skill).toBe('rent-bill'); expect((await t.show({ kind: 'show', thing: null }, file('01.docx'))).reply).toMatch(/What do you call/);
  look = null; expect((await t.show(said('Make my bills like this'), file('b.docx'))).reply).toMatch(/could not read/); expect((await t.show(said('Make my bills like this'), file('b.heic'))).reply).toMatch(/Word, PowerPoint, Excel or PDF/); expect(t.skills()).toHaveLength(1);
});
it('a finished paper is looked at: how it was made, a lost number, a missing part; the same file only once', async () => {
  t.listen('My lab record is always: aim, tools, result.'); const at = path.join(base, `c${n}`); fs.mkdirSync(at, { recursive: true }); const f = path.join(at, 'a.docx'); fs.writeFileSync(f, 'x'); let text = 'Aim\nTools\nThe script .skills/word.py made this. 42\n'; const cmds = [];
  const box = { exec: async (c) => { cmds.push(c); return { exitCode: 0, stdout: c.includes(' text ') ? JSON.stringify([{ name: 'a.docx', text }]) : JSON.stringify({ ok: true, looked: 1, problems: [] }) }; } }; const wish = 'Lab record for 42 and 77'; const look1 = t.checker({ folder: at, wish, skill: t.best(wish) });
  const r = await look1([{ path: f }], box); expect(r.wrong).toHaveLength(3); expect(r.wrong[0]).toMatch(/speaks of "\.skills"/); expect(r.wrong[1]).toMatch(/"Result" is missing/); expect(r.wrong[2]).toMatch(/does not hold 77/); const times = cmds.length; await look1([{ path: f }], box); expect(cmds).toHaveLength(times);
  text = 'Aim\nTools\nResult\n42 77'; fs.writeFileSync(f, 'xy'); expect((await look1([{ path: f }], box)).wrong).toEqual([]);
});
it('a rule about the page makes his letter a Word file; every other letter stays in the chat', () => {
  expect(t.door('Write a letter to the bank about a new passbook.')).toBe(null);
  t.listen('End every letter of mine with "With warm regards".'); expect(t.door('Write a letter to the bank about a new passbook.')).toBe(null);
  t.listen('Always put the date at the top right of my letters.');
  for (const w of RULES.find((r) => r.id === 'date-in-letters').wishes) { expect(t.door(w), w).toBe('do'); expect(t.forJob(w).text, w).toMatch(/Word file \(\.docx\)/); }
  for (const w of ['What does a letter to the bank look like?', 'Write a letter to the bank here in the chat.', 'Write an e-mail to the bank.', 'Make the letter shorter.', 'How do I write a letter?', 'Write a poem about rain.', 'What is the first letter of the Greek alphabet?', 'Write the word letter in Kannada.']) expect(t.door(w), w).toBe(null);
});
it('his own words lie beside the makers, and only when he gave no files', () => {
  t.listen('Weekly report always has done, problems, next week.'); const wish = 'Write my weekly report: I finished the login page'; const at = (o) => { const f = path.join(base, `s${n += 1}`); fs.mkdirSync(f, { recursive: true }); t.forJob(wish).put(f, o); return path.join(f, '.skills', 'said.txt'); };
  expect(fs.readFileSync(at({ told: true }), 'utf8')).toMatch(/^Write my weekly report: I finished the login page\n[\s\S]*Problems/); expect(fs.existsSync(at())).toBe(false);
});
it('a kind of text he taught stays an answer, also with "make"; a file only when he names one; a paper that is not made is told', async () => {
  t.listen('A shop message is always four lines: the offer, the price in rupees with the sign \u20b9, "Till" with the last date, and "See you at the shop!".'); t.listen('My lab record is always: aim, tools, result.');
  expect(t.door('Make a shop message: two pens for 15 rupees, till 12 February.', { file: true })).toBe('answer'); expect(t.door('Make a shop message as a PDF: two pens for 15 rupees.', { file: true })).toBe(null); expect(t.door('Can you do the lab record for adding two matrices?')).toBe('do');
  const at = path.join(base, `m${n += 1}`); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'add.py'), 'x'); const wish = 'lab record for adding'; const check = t.checker({ folder: at, wish, skill: t.best(wish) }); expect(check.makes).toBe('docx');
  expect(await check([{ path: path.join(at, 'add.py') }], { exec: async () => { throw new Error('no'); } })).toEqual({ wrong: [expect.stringMatching(/^the Word file is not made yet: .*word\.py make text\.md/)], files: [] });
});

// 3 January 2027: the work box hung, and a one-line text file waited 23 s for it. A plain text is read by code, the box is for Word, PowerPoint, Excel and PDF.
it('a plain text is read without the work box', async () => {
  const at = path.join(base, `m${n += 1}`); fs.mkdirSync(at, { recursive: true }); fs.writeFileSync(path.join(at, 'to the warden.txt'), '\uFEFFDear Sir,\r\n\r\nthe fan is broken.\r\n\r\nYours\r\nAsha\r\n'); const cmds = [];
  const box = { exec: (c) => { cmds.push(c); return new Promise(() => {}); } }; const { files } = await t.checker({ folder: at, wish: 'write a note' })([{ path: path.join(at, 'to the warden.txt') }], box);
  expect(cmds).toEqual([]); expect(files).toMatchObject([{ name: 'to the warden.txt', kind: '.txt', text: 'Dear Sir,\n\nthe fan is broken.\n\nYours\nAsha\n', last: 'Dear Sir,\nthe fan is broken.\nYours\nAsha', right: [] }]);
});
