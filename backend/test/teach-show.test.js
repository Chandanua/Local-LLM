// TEACH 3.1b with a stand-in for the box: what comes out of a sample, and what must not
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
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
  const s = t.skills()[0]; expect(s).toMatchObject({ name: 'quotation', makes: 'docx', from: 'shown' }); expect(s.text).toContain('Date: <the date>'); expect(JSON.stringify([s, t.store.read('quotation', 'look.json'), t.store.read('quotation', 'SKILL.md')])).not.toMatch(/Meena|4711/);
  expect(fs.readdirSync(path.join(base, `jobs${n}`))).toEqual([]); const job = t.forJob('Quotation for 10 chairs'); const at = path.join(base, `w${n}`); job.put(at); expect(fs.readdirSync(path.join(at, '.skills'))).toEqual(expect.arrayContaining(['look.json', 'logo.png', 'word.py'])); t.undo(r.undo); expect(t.skills()).toEqual([]);
});
it('his parts stay when he shows a file later; an older logo goes', async () => { t.listen('My lab record is always: aim, tools, result.'); await t.show(said('Make my lab records like this one from now on'), file('x.docx')); expect(t.skills()[0].parts).toEqual(['Aim', 'Tools', 'Result']); expect(t.skills()[0].look.body.font).toBe('Arial'); });
it('no name: from the file or he is asked; a broken file and a picture say so', async () => {
  expect((await t.show({ kind: 'show', thing: null }, file('2026_rent bill_final.docx'))).skill).toBe('rent-bill'); expect((await t.show({ kind: 'show', thing: null }, file('01.docx'))).reply).toMatch(/What do you call/);
  look = null; expect((await t.show(said('Make my bills like this'), file('b.docx'))).reply).toMatch(/could not read/); expect((await t.show(said('Make my bills like this'), file('b.heic'))).reply).toMatch(/Word, PowerPoint, Excel or PDF/); expect(t.skills()).toHaveLength(1);
});
