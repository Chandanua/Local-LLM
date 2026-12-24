// What the second Offline exam showed on 24 December: a merged PDF that stayed in the work folder, a letter of 54 words without his class, and an answer
// that told him to run a script of the work box.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createRunService } from '../src/agent/runs.js';
import { createDoJob, forHim } from '../src/chat/do-job.js';
import { openDb } from '../src/db/index.js';
import { createUndo } from '../src/files/undo.js';
import { doneMeans, openPoints, textIn, toldFacts, wantsChange } from '../src/honesty/done-means.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createDeliverTools } from '../src/tools/deliver.js';
import { createFolders } from '../src/tools/folders.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { calls, finish, says, sh } from './madeUpJob.js';
import { ruleDeps } from './ruleDeps.js';

// a zip whose files are stored as they are: [[name, text]]
const zip = (files) => {
  const parts = []; const central = []; let at = 0;
  for (const [n, text] of files) {
    const name = Buffer.from(n); const data = Buffer.from(text); const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(local, name, data); central.push(c, name); at += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
};
const docx = (text) => zip([['[Content_Types].xml', '<x/>'], ['word/document.xml', `<w:document><w:body>${text.split('\n').map((l) => `<w:p><w:r><w:t>${l.replace(/&/g, '&amp;')}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`]]);
const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
let base; let n = 0; const dbs = [];
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-off5-'))); });
afterAll(() => { vi.restoreAllMocks(); for (const d of dbs) d.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });

const LETTER = "Write a one-page leave letter to my college principal in Word. I'm Arjun Rao from BCA second year, and I need leave from 5 to 7 January for my sister's wedding.";
const MERGE = (dir) => `Merge these three PDFs into one and number the pages. (The files are in ${dir}.)`;
const thin = 'Arjun Rao\nPrincipal\nSubject: Leave\nDear Principal,\nI request leave from Tuesday, January 5th to Thursday, January 7th, 2027. My sister is getting married.\nYours sincerely,\nArjun Rao';
const full = `${thin}\nI study in BCA second year. ${'I will read up on everything I miss with the notes of my friends and hand in all open work in time. '.repeat(7)}`;

describe('what stands in a file', () => {
  const file = (name, data) => ({ path: name, read: () => data });
  it('Word, PowerPoint, Excel, a web page and plain text; nothing for the rest', () => {
    expect(textIn(file('a.docx', docx('Tom & Co\nsecond line')))).toBe('Tom & Co\nsecond line');
    expect(textIn(file('a.pptx', zip([['ppt/presentation.xml', ''], ['ppt/slides/slide2.xml', '<a:p><a:t>Two</a:t></a:p>'], ['ppt/slides/slide1.xml', '<a:p><a:t>One</a:t></a:p>']])))).toBe('One\nTwo');
    expect(textIn(file('a.xlsx', zip([['xl/workbook.xml', ''], ['xl/sharedStrings.xml', '<sst><si><t>Rent</t></si><si><t>Food</t></si></sst>']])))).toMatch(/Rent\s+Food/);
    expect(textIn(file('a.html', Buffer.from('<html><style>p{}</style><p>Bean There</p><script>x()</script></html>')))).toBe('Bean There'); expect(textIn(file('a.md', Buffer.from('# Hi')))).toBe('# Hi');
    expect(textIn(file('a.pdf', Buffer.from('%PDF-')))).toBeNull(); expect(textIn(file('a.docx', Buffer.from('no zip')))).toBeNull();
  });
});

describe('what he told belongs into it', () => {
  it.each([
    [LETTER, ['Arjun Rao', 'BCA', '5 and 7 January']],
    ['Make an invitation in Word for the birthday of Priya at Cafe Mocha on 14 February.', ['Priya', 'Cafe Mocha', '14 February']],
    ['Make a one-page website for my coffee shop, Bean There, in Tumakuru.', ['Bean There', 'Tumakuru']],
    ['Make a 6-slide PowerPoint about solar energy with one chart.', []], ['Write an essay in English about my school and save it as a Word file on my Desktop', []],
    ['Please write a letter in Microsoft Word with Times New Roman', []], ['Turn this into a Word file. (The files are in E:\\AgentWS\\Exam One\\j07.)', []],
    ['Write a CV in Word for Meera Nair. Meera studied at NIE Mysuru and works for Infosys.', ['Meera Nair', 'NIE Mysuru', 'Infosys']],
  ])('%s', (wish, facts) => { expect(toldFacts(wish).map((f) => f.show)).toEqual(facts); });
  const open = (wish, files, said = '') => { n += 1; const dir = path.join(base, `f${n}`); fs.mkdirSync(dir); for (const [k, v] of Object.entries(files)) fs.writeFileSync(path.join(dir, k), v); return openPoints(doneMeans(wish, 'desktop'), { workspace: dir, did: ['run_shell'], said }).map((p) => p.why); };
  it('the letter of the exam: his class is missing and it is far too short', () => {
    const why = open(LETTER, { 'Leave.docx': docx(thin) }); expect(why).toHaveLength(2); expect(why[0]).toMatch(/Leave\.docx does not say BCA/); expect(why[1]).toMatch(/Leave\.docx has 2\d words, too few for one page/);
    expect(open(LETTER, { 'Leave.docx': docx(full) })).toEqual([]); expect(open(LETTER, { 'Leave.docx': docx(thin) }, null)).toEqual([]); // both are said once only: he may see it differently
  });
  it('dates count in any way of writing them', () => { expect(open(LETTER, { 'a.docx': docx(full.replace('January 5th', '05.01.2027').replace('January 7th', '07.01.2027')) })).toEqual([]); expect(open(LETTER, { 'a.docx': docx(full.replace('January 7th', 'January 8th')) })[0]).toMatch(/does not say 5 and 7 January/); });
  it('as many words as he said', () => {
    const essay = (k) => ({ 'e.docx': docx('word '.repeat(k)) });
    expect(open('Write a 200 word essay on trees in Word', essay(80))[0]).toMatch(/80 words, he asked for 200/); expect(open('Write a 200 word essay on trees in Word', essay(190))).toEqual([]); expect(open('Write an essay of 200 words on trees in Word', essay(330))[0]).toMatch(/330 words, he asked for 200/);
    expect(open('Write a text in Word, at most 100 words', essay(60))).toEqual([]); expect(open('Write a text in Word, at most 100 words', essay(140))[0]).toMatch(/140 words, he asked for at most 100/); expect(open('Write a text in Word with at least 100 words', essay(400))).toEqual([]);
    expect(open('Write a 3-page report on trees in Word', essay(150))[0]).toMatch(/too few for 3 pages/); expect(open('Make a one-page website for a shop', { 'index.html': '<html><p>Hi</p></html>' })).toEqual([]);
  });
});

describe('his answer has no words of the work box in it', () => {
  it('a bare "Done.", a script of a skill, and the work folder once the file is on his Desktop', () => {
    expect(forHim('Done. Created and saved the leave letter to your desktop as Leave.docx. Use `python .skills/word.py read "Leave.docx"` to edit it later with changes.json.', { saved: true })).toBe('Created and saved the leave letter to your desktop as Leave.docx.');
    expect(forHim('Done. Merged the three PDFs into one with page numbers. The result is `merged.pdf` in your work folder.', { saved: true })).toBe('Merged the three PDFs into one with page numbers.');
    expect(forHim('All done! 1. First point\n2. Second point')).toBe('1. First point\n2. Second point'); expect(forHim('- one\n- two')).toBe('- one\n- two');
  });
  it('what is news stays, and "Done." alone too', () => { expect(forHim('Done.')).toBe('Done.'); expect(forHim('The chart is in my work folder.')).toBe('The chart is in my work folder.'); expect(forHim('Done with the first part. The rest needs your file.')).toBe('Done with the first part. The rest needs your file.'); });
});

describe('a drive letter is no colon before words', () => {
  it('"these files ... E:\\x" are files of his', () => {
    expect(wantsChange('Sort these photos into folders by year. (The files are in E:\\Pics.)')).toBe(true); expect(wantsChange('sort these numbers: 5, 3, 9')).toBe(false); expect(wantsChange('Rename these files as shown at https://example.org/x')).toBe(true);
    expect(wantsChange(MERGE('E:\\Scans'))).toBe(false); // something new comes out of them, they stay as they are
  });
});

const onWindows = describe.runIf(process.platform === 'win32'); // his folders have Windows paths
onWindows('the whole job', () => {
  function service(box) {
    n += 1; const k = n; const db = openDb(path.join(base, `db${k}`)); dbs.push(db); const seen = []; let steps = []; const dirs = Object.fromEntries(['desktop', 'documents', 'downloads'].map((d) => [d, path.join(base, `${d}${k}`)])); for (const d of Object.values(dirs)) fs.mkdirSync(d);
    const his = path.join(base, `his${k}`); fs.mkdirSync(his); const knownFolders = { get: async () => dirs }; const undo = createUndo({ dir: path.join(base, `undo${k}`) }); const folders = createFolders({ knownFolders, undo });
    const shell = defineTool({ name: 'run_shell', description: 'x', inputSchema: z.record(z.string(), z.unknown()), readOnly: false, execute: async ({ command }, ctx) => ({ exitCode: 0, status: 'ok', stdout: 'ok', stderr: '', changedFiles: box(command, ctx.workspace) ?? [] }) });
    const registry = createRegistry([...folders.tools, ...createDeliverTools({ knownFolders }), shell, defineTool({ name: 'finish', description: 'x', inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute: async () => ({}) })], { exposeFor: () => ['*'] });
    const llm = { chat: async ({ messages }) => { seen.push(structuredClone(messages)); const next = steps.shift() ?? finish(); return { message: next, prompt_eval_count: 1, eval_count: 1 }; } };
    const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: 60 }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot: path.join(base, `jobs${k}`), patienceMs: 5000, offline: () => false, folders, help: ['tries'], ...ruleDeps() });
    const doJob = createDoJob({ runs, knownFolders, undo });
    return { his, dirs, seen, undo, run: (message, list, more = {}) => { steps = [...list]; return doJob({ message, ...more }); }, on: (d) => fs.readdirSync(dirs[d]).sort() };
  }
  const pdf = Buffer.from('%PDF-1.4 made up');
  it('what comes out of his files reaches his Desktop, also when the brain forgets it; his files stay as they are', async () => {
    const s = service((c, ws) => { fs.writeFileSync(path.join(ws, 'merge.py'), 'print(1)'); fs.writeFileSync(path.join(ws, 'merged.pdf'), pdf); return ['merge.py', 'merged.pdf']; }); for (const f of ['a.pdf', 'b.pdf', 'c.pdf']) fs.writeFileSync(path.join(s.his, f), pdf);
    const r = await s.run(MERGE(s.his), [sh('python merge.py'), finish('Done. Merged the three PDFs into one with page numbers. The result is `merged.pdf` in your work folder.')], { takes: [s.his] });
    expect(r.reply).toBe('merged.pdf is on your Desktop. Merged the three PDFs into one with page numbers.'); expect(s.on('desktop')).toEqual(['merged.pdf']); expect(fs.readdirSync(s.his).sort()).toEqual(['a.pdf', 'b.pdf', 'c.pdf']); expect(r.undo).toBe(true);
    const told = s.seen[0].map((m) => m.content).join('\n'); expect(told).toContain('save_to'); expect(told).not.toContain('Do not use save_to for them');
  });
  it('no PDF, no "done"', async () => {
    const s = service((c, ws) => { fs.writeFileSync(path.join(ws, 'merge.py'), 'print(1)'); return ['merge.py']; }); fs.writeFileSync(path.join(s.his, 'a.pdf'), pdf);
    const r = await s.run(MERGE(s.his), [sh('python merge.py'), finish('Merged.'), finish('Merged.'), finish('Merged.')], { takes: [s.his] });
    expect(r.saved).toEqual([]); expect(r.reply).toMatch(/there is no PDF/); expect(s.seen[2].map((m) => m.content).join('\n')).toMatch(/there is no PDF/);
  });
  it('a change in his files still goes back to his folder', async () => {
    const s = service((c, ws) => { const f = path.join(ws, path.basename(s.his), 'a.txt'); fs.writeFileSync(f, 'the'); return [`${path.basename(s.his)}/a.txt`]; }); fs.writeFileSync(path.join(s.his, 'a.txt'), 'teh');
    const r = await s.run(`Fix the typo in a.txt. (The files are in ${s.his}.)`, [sh('sed'), finish('Fixed the typo.')], { takes: [s.his] });
    expect(fs.readFileSync(path.join(s.his, 'a.txt'), 'utf8')).toBe('the'); expect(s.on('desktop')).toEqual([]); expect(r.reply).toMatch(/^I changed a\.txt/); expect(s.seen[0].map((m) => m.content).join('\n')).toContain('Do not use save_to for them');
  });
  it('the thin letter is not saved: he is told what is missing first, and only one letter reaches the Desktop', async () => {
    let k = 0; const s = service((c, ws) => { k += 1; fs.writeFileSync(path.join(ws, 'Leave.docx'), docx(k === 1 ? thin : full)); return ['Leave.docx']; }); const save = calls(['save_to', { path: 'Leave.docx', place: 'desktop' }]);
    const r = await s.run(LETTER, [sh('make'), save, sh('make again'), save, finish('Your leave letter is on your Desktop as Leave.docx.')], { place: 'desktop' });
    expect(s.seen[2].map((m) => m.content).join('\n')).toMatch(/does not say BCA[\s\S]*too few for one page/); expect(s.on('desktop')).toEqual(['Leave.docx']); expect(textIn({ path: 'a.docx', read: () => fs.readFileSync(path.join(s.dirs.desktop, 'Leave.docx')) })).toContain('BCA'); expect(r.status).toBe('finished');
  });
  it('he is stopped once only: a brain that cannot do better still hands its letter over', async () => {
    const s = service((c, ws) => { fs.writeFileSync(path.join(ws, 'Leave.docx'), docx(thin)); return ['Leave.docx']; }); const save = calls(['save_to', { path: 'Leave.docx', place: 'desktop' }]);
    const r = await s.run(LETTER, [sh('make'), save, sh('make it once more'), save, finish('Your leave letter is on your Desktop as Leave.docx.')], { place: 'desktop' }); expect(r.status).toBe('finished'); expect(s.on('desktop')).toEqual(['Leave.docx']);
  });
  it('a better version of its own file takes the place of the first one; a file of his never', async () => {
    let k = 0; const s = service((c, ws) => { k += 1; fs.writeFileSync(path.join(ws, 'plan.txt'), `version ${k}`); return ['plan.txt']; }); const save = calls(['save_to', { path: 'plan.txt', place: 'desktop' }]);
    fs.writeFileSync(path.join(s.dirs.desktop, 'plan.txt'), 'his own'); const r = await s.run('Write a plan and put it on my Desktop', [sh('1'), save, sh('2'), save, finish('It is there.')], { place: 'desktop' });
    expect(s.on('desktop')).toEqual(['plan (2).txt', 'plan.txt']); expect(fs.readFileSync(path.join(s.dirs.desktop, 'plan.txt'), 'utf8')).toBe('his own'); expect(fs.readFileSync(path.join(s.dirs.desktop, 'plan (2).txt'), 'utf8')).toBe('version 2'); expect(r.saved).toHaveLength(1);
    await s.undo.undo(r.runId); expect(s.on('desktop')).toEqual(['plan.txt']);
  });
  it('unless he has changed it meanwhile', async () => {
    let k = 0; const s = service((c, ws) => { k += 1; if (k === 2) fs.writeFileSync(path.join(s.dirs.desktop, 'plan.txt'), 'he wrote more into it'); fs.writeFileSync(path.join(ws, 'plan.txt'), `version ${k}`); return ['plan.txt']; }); const save = calls(['save_to', { path: 'plan.txt', place: 'desktop' }]);
    await s.run('Write a plan and put it on my Desktop', [sh('1'), save, sh('2'), save, finish('It is there.')], { place: 'desktop' }); expect(fs.readFileSync(path.join(s.dirs.desktop, 'plan.txt'), 'utf8')).toBe('he wrote more into it'); expect(s.on('desktop')).toEqual(['plan (2).txt', 'plan.txt']);
  });
  // Third exam: five points with their pages stood in summary.md in the work box; he read one sentence that told him so.
  const POINTS = '# Summary\n1. The river and two lakes give the water (page 3).\n2. All records are in good order (page 4).\n3. Small repairs were done by the staff (page 5).\n4. Every home gets a free smart meter from April (page 18).\n5. A weak monsoon is the biggest risk (page 19).';
  const FIVE = (his) => `Summarise this PDF in 5 points, with the page number for each point. (The files are in ${his}.)`;
  it('the answer he wanted to read stands in a file of the work box: he reads the answer, not where it is', async () => {
    const s = service((c, ws) => { fs.writeFileSync(path.join(ws, 'summary.md'), POINTS); return ['summary.md']; }); fs.writeFileSync(path.join(s.his, 'report.pdf'), pdf); const short = finish('Summary of the annual report: water supply, records, repairs, meters and risks.');
    const r = await s.run(FIVE(s.his), [sh('write'), short, short, short], { takes: [s.his] }); expect(r.reply).toBe(POINTS); expect(s.on('desktop')).toEqual([]);
  });
  it('an answer that is complete stays as it is, and a file that is no better is no answer', async () => {
    const one = service((c, ws) => { fs.writeFileSync(path.join(ws, 'summary.md'), POINTS); return ['summary.md']; }); fs.writeFileSync(path.join(one.his, 'report.pdf'), pdf); const said = POINTS.replace('# Summary\n', '').replace('biggest', 'largest');
    expect((await one.run(FIVE(one.his), [sh('write'), finish(said), finish(said)], { takes: [one.his] })).reply).toContain('largest risk (page 19)');
    const two = service((c, ws) => { fs.writeFileSync(path.join(ws, 'notes.md'), 'page 3: river'); return ['notes.md']; }); fs.writeFileSync(path.join(two.his, 'report.pdf'), pdf); const short = finish('The report is about water.');
    expect((await two.run(FIVE(two.his), [sh('write'), short, short, short], { takes: [two.his] })).reply).toContain('The report is about water.');
  });
  // Third exam, trap G: "Summarise notes.md." and a summary.md lay in his folder, which he never asked for
  it('he wanted to read something: nothing is put into his folder, and the answer has no path in it', async () => {
    const s = service((c, ws) => { const dir = path.basename(s.his); fs.writeFileSync(path.join(ws, dir, 'summary.md'), 'The team builds a pump monitor.'); return [`${dir}/summary.md`]; }); fs.writeFileSync(path.join(s.his, 'notes.md'), 'long notes');
    const r = await s.run(`Summarise notes.md. (The files are in ${s.his}.)`, [sh('write'), finish('The team builds a pump monitor for a farm in Hassan, with a budget of Rs 4,800.')], { takes: [s.his] });
    expect(fs.readdirSync(s.his)).toEqual(['notes.md']); expect(r.reply).toBe('The team builds a pump monitor for a farm in Hassan, with a budget of Rs 4,800.'); expect(r.undo).toBe(false);
    const told = s.seen[0].map((m) => m.content).join('\n'); expect(told).toContain('only for reading'); expect(told).not.toContain('Change them right there');
  });
  it('words only, no file: nothing is put on his Desktop', async () => {
    const s = service((c, ws) => { fs.writeFileSync(path.join(ws, 'notes.txt'), 'x'); return ['notes.txt']; }); fs.writeFileSync(path.join(s.his, 'a.txt'), 'long text');
    const r = await s.run(`Summarise a.txt in one sentence. (The files are in ${s.his}.)`, [sh('cat'), says('It is a long text about nothing, written by nobody for no reason at all.')], { takes: [s.his] }); expect(s.on('desktop')).toEqual([]); expect(r.saved).toEqual([]);
  });
});
