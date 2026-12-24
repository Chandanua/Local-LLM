// MASTER I 3.7: skills. Three example wishes for each skill choose it, everyday wishes choose none, his switch and his text count, and a folder is tidied and comes back whole.
// The scripts themselves are tried in the real work box: node eval/skills/run.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { hideSecrets, mayHoldSecret } from '../src/brain/outgoing.js';
import { createUndo } from '../src/files/undo.js';
import { checkReply } from '../src/honesty/check.js';
import { askAbout } from '../src/permissions/question.js';
import { linesOf } from '../src/permissions/switches.js';
import { createSkills, MAX_TOKENS, parseSkill, tokensOf } from '../src/skills/skills.js';
import { createTidy } from '../src/tools/tidy.js';

const DIR = fileURLToPath(new URL('../skills', import.meta.url));
const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'skills-')));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let kept; let skills; let own; let n = 0;
beforeEach(() => { kept = {}; n += 1; own = path.join(tmp, `own${n}`); skills = createSkills({ dir: DIR, own, state: { get: () => kept, set: (v) => { kept = v; } }, log: (m) => { throw new Error(m); } }); });
const names = (wish, files) => skills.match(wish, { files }).map((s) => s.name);

describe('which skill fits', () => {
  it.each([
    ['word', 'write a leave letter to my HOD for two days'], ['word', 'make my resume in Word'], ['word', 'change the date in application.docx to 5 January'],
    ['excel', 'make an excel sheet with my monthly expenses'], ['excel', 'an expense tracker for the hostel'], ['excel', 'add a total row to marks.xlsx'],
    ['powerpoint', 'make 6 slides about solar energy'], ['powerpoint', 'I need a presentation on operating systems'], ['powerpoint', 'ppt for my seminar on 5G'],
    ['pdf', 'merge these two pdfs'], ['pdf', 'take pages 3 to 7 out of notes.pdf'], ['pdf', 'make one PDF of my scans'],
    ['pictures', 'make a QR code for my github page'], ['pictures', 'resize this photo to passport size'], ['pictures', 'make photo.jpg smaller than 200 KB'],
    ['charts', 'draw a pie chart of my spending'], ['charts', 'plot the marks of the class'], ['charts', 'a line graph of the temperature this week'],
    ['web-page', 'make a small website for my cousin’s bakery'], ['web-page', 'build a tip calculator as an html file'], ['web-page', 'a landing page for our college fest'],
    ['python-tool', 'write a python script that renames files'], ['python-tool', 'a small tool that counts words'], ['python-tool', 'automate the renaming of my scans'],
    ['tidy-folder', 'tidy up my downloads folder'], ['tidy-folder', 'organize my desktop'], ['tidy-folder', 'sort my photos by month'],
    ['web-research', 'research the best phone under 20000'], ['web-research', 'compare the price of the iPhone 17 and the S26'], ['web-research', 'look up the latest news about ISRO'],
    ['long-summary', 'summarise this pdf'], ['long-summary', 'give me the key points of lecture4.docx'], ['long-summary', 'sum up the chapter'],
    ['translate', 'translate this letter to Kannada'], ['translate', 'put notes.docx into English'], ['translate', 'a Hindi translation of my speech'],
    ['study-helper', 'make a quiz from my notes'], ['study-helper', 'flashcards for unit 2'], ['study-helper', '20 MCQs from os.pdf'],
    ['fix-code', 'fix the bug in main.py'], ['fix-code', 'this traceback, what is wrong in my code'], ['fix-code', 'debug my login page'],
  ])('%s: %s', (want, wish) => expect(names(wish)).toContain(want));
  it.each(['open WhatsApp', 'what time is it', 'remind me at 5 to call home', 'turn the volume to 30', 'delete the old installers', 'how much free space is on D', 'install VLC', 'play some music', 'what is on my screen', 'find the biggest files on my PC', 'shut down at 11', 'tell Amma I am late', 'is my wifi working', 'move notes.txt to Documents', 'what did I do yesterday'])('none for: %s', (wish) => expect(names(wish)).toEqual([]));
  it('never more than two, the best first', () => { expect(names('make a python script and an excel sheet and a pdf and a pie chart').length).toBe(2); expect(names('translate this letter to Kannada')[0]).toBe('translate'); });
  it('a file he attached decides when his words say little', () => { expect(names('change the second name in this document')).toEqual([]); expect(names('change the second name in this document', ['Form.docx'])).toEqual(['word']); });
});

describe('the skills themselves', () => {
  it('fourteen, each with a head, and all fit into the room', () => { const all = skills.list(); expect(all).toHaveLength(14); for (const s of all) { expect(tokensOf(s.text)).toBeLessThanOrEqual(MAX_TOKENS); expect(s).toMatchObject({ on: true, used: 0, edited: false }); } });
  it('every script a text names is really given, and none is forgotten', () => {
    for (const s of skills.list()) { const ws = path.join(tmp, `ws-${s.name}-${n}`); fs.mkdirSync(ws); const text = skills.give([s.name], ws); const there = (fs.existsSync(path.join(ws, '.skills')) ? fs.readdirSync(path.join(ws, '.skills')) : []).filter((f) => f.endsWith('.py') && !['jarvis_say.py', 'look.py'].includes(f)); /* the helper and the time zone are not named */ const named = [...new Set([...text.matchAll(/\.skills\/(\w+\.py)/g)].map((m) => m[1]))]; expect(there.sort()).toEqual(named.sort()); }
    expect(skills.list().every((s) => s.used === 1)).toBe(true);
  });
  it('no text looks like a secret: it would keep every such job away from a big brain', () => { for (const s of skills.list()) { const ws = path.join(tmp, `q-${s.name}-${n}`); fs.mkdirSync(ws); const text = skills.give([s.name], ws); expect(hideSecrets(text), s.name).toEqual({ text, hidden: 0 }); expect(mayHoldSecret(text), s.name).toBe(false); } });
  it('practice does not count as used', () => { const ws = path.join(tmp, `p${n}`); fs.mkdirSync(ws); skills.give(['word'], ws, { counts: false }); expect(kept).toEqual({}); });
  it('switched off: not chosen; his text: used; too long or empty: refused; null: the original', () => {
    expect(skills.set('word', { on: false }).on).toBe(false); expect(names('make my resume in Word')).toEqual([]); skills.set('word', { on: true });
    const old = skills.list().find((s) => s.name === 'word').text; expect(skills.set('word', { text: 'Always use Arial.' })).toMatchObject({ edited: true, text: 'Always use Arial.' });
    const ws = path.join(tmp, `h${n}`); fs.mkdirSync(ws); expect(skills.give(['word'], ws)).toContain('Always use Arial.');
    expect(skills.set('word', { text: 'x'.repeat(9000) }).problem).toMatch(/too long/); expect(skills.set('word', { text: ' ' }).problem).toMatch(/empty/); expect(skills.set('../x', { on: true })).toBeNull();
    expect(skills.set('word', { text: null })).toMatchObject({ edited: false, text: old }); expect(skills.set('word', { text: old }).edited).toBe(false);
  });
  it('a skill without a head is refused', () => expect(() => parseSkill('hello')).toThrow());
});

describe.runIf(process.platform === 'win32')('tidy_folder', () => {
  const OLD = new Date('2026-11-05T10:00:00'); let root; let undo; let tool; let locked;
  const file = (name, text = name, at = OLD) => { const p = path.join(root, name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); fs.utimesSync(p, at, at); return p; };
  const tree = () => fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort();
  beforeEach(() => { root = path.join(tmp, `t${n}`, 'Downloads'); fs.mkdirSync(root, { recursive: true }); locked = () => null; undo = createUndo({ dir: path.join(tmp, `undo${n}`) }); tool = createTidy({ lock: (p, o) => locked(p, o), knownFolders: { get: async () => ({ downloads: root }) }, undo, now: () => Date.now() + 7200000 }); });
  const go = async (args) => { const a = { path: 'downloads', try: false, ...args }; const facts = await tool.facts(a, {}); return { facts, r: facts.problem ? { error: facts.problem } : await tool.execute(a, { facts, runId: 'run-1', wish: 'tidy' }) }; };
  it('shows first, then moves, and Undo brings every file back', async () => {
    for (const f of ['a.jpg', 'b.PDF', 'c.zip', 'strange', 'half.crdownload', 'app.lnk', 'desktop.ini', 'sub/x.txt']) file(f); const before = tree();
    const look = await go({ by: 'kind', try: true }); expect(look.r).toMatchObject({ wouldMove: 4, into: { Pictures: 1, Documents: 1, Archives: 1, Other: 1 } }); expect(tree()).toEqual(before);
    const { r } = await go({ by: 'kind' }); expect(r.moved).toBe(4); expect(tree()).toEqual(['Archives/c.zip', 'Documents/b.PDF', 'Other/strange', 'Pictures/a.jpg', 'app.lnk', 'desktop.ini', 'half.crdownload', 'sub/x.txt']);
    const u = await undo.undo('run-1'); expect(u.failed).toEqual([]); expect(tree()).toEqual(before); expect(fs.existsSync(path.join(root, 'Pictures'))).toBe(false); expect(fs.statSync(path.join(root, 'a.jpg')).mtimeMs).toBe(OLD.getTime());
  });
  it('never over a file that is there; month; his own rule', async () => {
    file('a.jpg'); file('Pictures/a.jpg', 'other'); file('bill1.pdf'); file('x.pdf');
    expect((await go({ only: 'bill*.pdf', into: 'Bills' })).r).toMatchObject({ moved: 1, into: { Bills: 1 } }); expect((await go({ by: 'kind_month', only: '*.pdf' })).r.into).toEqual({ 'Documents/2026-11': 1 });
    await go({ by: 'kind' }); expect(fs.readFileSync(path.join(root, 'Pictures', 'a.jpg'), 'utf8')).toBe('other'); expect(fs.readFileSync(path.join(root, 'Pictures', 'a (2).jpg'), 'utf8')).toBe('a.jpg');
  });
  it('what is fresh, secret or locked stays; a project, a file, a bad name is refused', async () => {
    file('new.jpg', 'x', new Date(Date.now() + 7000000)); file('.env'); file('id_rsa'); file('k.jpg'); locked = (p) => (/k\.jpg$/.test(p) ? { reason: 'closed' } : null); expect((await go({ by: 'kind' })).r).toMatchObject({ moved: 0 });
    expect((await go({ into: '../out' })).r.error.code).toBe('BAD_NAME'); expect((await go({ into: 'CON' })).r.error.code).toBe('BAD_NAME'); file('package.json'); expect((await go({ by: 'kind' })).r.error.code).toBe('A_PROJECT'); expect((await go({ path: path.join(root, 'k.jpg') })).r.error).toBeTruthy();
  });
  it('Undo leaves what is there now: his new file with the old name, and a file he moved away', async () => {
    file('a.jpg'); file('b.jpg'); await go({ by: 'kind' }); file('a.jpg', 'his new one'); fs.renameSync(path.join(root, 'Pictures', 'b.jpg'), path.join(root, 'elsewhere.jpg'));
    const u = await undo.undo('run-1'); expect(u.failed.map((f) => f.rel).sort()).toEqual(['Pictures/a.jpg', 'Pictures/b.jpg']); expect(fs.readFileSync(path.join(root, 'a.jpg'), 'utf8')).toBe('his new one'); expect(fs.existsSync(path.join(root, 'Pictures', 'a.jpg'))).toBe(true);
  });
  it('a file that changed after the question stays', async () => { file('a.jpg'); const a = { path: 'downloads', by: 'kind', try: false }; const facts = await tool.facts(a, {}); file('a.jpg', 'longer than before', new Date()); expect(await tool.execute(a, { facts, runId: 'r2' })).toMatchObject({ moved: 0, notMovedCount: 1 }); });
  it('its line of Control, its question, and what may be said afterwards', async () => {
    file('a.jpg'); file('b.pdf'); const { facts, r } = await go({ by: 'kind' }); const call = (t) => ({ name: 'tidy_folder', args: { path: root, try: t } });
    expect([linesOf(call(true), {}, facts), linesOf(call(false), {}, facts), linesOf(call(true), {}, { ...facts, chosen: true }), linesOf(call(false), {}, { ...facts, chosen: true })]).toEqual([['pc'], ['any'], [], ['edit']]);
    expect(askAbout('any', call(false), { facts })).toMatchObject({ question: 'Sort 2 files in Downloads into folders?', details: 'a.jpg -> Pictures/a.jpg\nb.pdf -> Documents/b.pdf' });
    const proofs = { movedTo: Object.keys(r.into).map((d) => path.join(root, d)) }; const ok = (t, p = proofs) => checkReply(t, p).ok; expect([ok('I sorted the files into folders.'), ok('I moved b.pdf into the folder Documents.'), ok('I moved taxes.pdf into the folder Documents.'), ok('I sorted the files into folders.', {})]).toEqual([true, true, false, false]);
  });
});

// What the first exam with the small brain showed: a program that was wanted got the skill that does the thing, and examples were copied word for word.
describe('words that rule a skill out', () => {
  it.each([
    ['pictures', 'make a QR code maker in Python'], ['pictures', 'write a program that makes a QR code for a link'], ['pictures', 'a python script to resize photos'],
    ['pictures', 'build a QR code generator'], ['pictures', 'make a tool to compress the pictures in a folder'], ['pictures', 'make a QR code in python'],
    ['pdf', 'write a python program that makes a pdf of my notes'], ['pdf', 'a script to merge pdf files'], ['charts', 'make a chart maker in Python'],
    ['charts', 'write a script that draws a pie chart'], ['excel', 'write a program that fills an excel sheet'], ['powerpoint', 'a tool to turn text into slides'],
    ['word', 'a script that renames all my word files'], ['study-helper', 'make a quiz game in python'],
  ])('not %s: %s', (skill, wish) => expect(names(wish)).not.toContain(skill));
  it.each([
    ['pictures', 'make a QR code for my python project page'], ['pictures', 'make a QR code for the link to my script'], ['pictures', 'resize the photo of our sports program'],
    ['pictures', 'a QR code that links to the python tutorial'], ['charts', 'draw a bar chart of how long each script took'], ['pdf', 'merge the two pdfs about the training program'],
    ['powerpoint', 'make slides about python programming'], ['word', 'write a letter about the scholarship program'], ['excel', 'make an excel sheet for the workout program'],
    ['study-helper', 'make a quiz about python'],
  ])('still %s: %s', (skill, wish) => expect(names(wish)).toContain(skill));
  it('the program gets the program skill', () => expect(names('make a QR code maker in Python')).toEqual(['python-tool']));
  it('the head line is read, and a skill without it has no such words', () => {
    expect(parseSkill('---\ntitle: t\nabout: a\nwhen: x\nnot: In Python, maker\n---\nbody').not).toEqual(['in python', 'maker']);
    expect(parseSkill('---\ntitle: t\nabout: a\nwhen: x\n---\nbody').not).toEqual([]);
  });
});

describe('what a small brain copies', () => {
  const text = (name) => skills.list().find((s) => s.name === name).text;
  const all = () => skills.list().map((s) => [s.name, s.text]);
  it('no example holds words of a job: nothing that could end up in his file', () => {
    for (const [name, t] of all()) expect(t, name).not.toMatch(/solar|electricity|seminar|sales went up|leave letter|expense list|qr(?: code)? maker|semaphore|asha|ravi|kiran|physics|operating system/i);
  });
  it('a text with placeholders says to replace them, and each placeholder is at least two words', () => {
    for (const [name, t] of all()) {
      const holders = [...t.matchAll(/(?<![\w<])<(?![\s/!?])([^<>=@"{}|;*\n]+?)>/g)].map((m) => m[1]).filter((h) => h.includes(' ') && !/^meta |^html |^!doctype/.test(h));
      if (holders.length) expect(t, name).toContain('Replace everything in <...>');
    }
  });
  it('a condition is written as one: never "He wants ...:"', () => { for (const [name, t] of all()) expect(t, name).not.toMatch(/^[-*\s]*He (wants|gave|named|asks|is)\b/m); });
  it('the first lines are the numbered steps for the most common wish', () => {
    for (const [name, t] of all()) expect(t.split('\n').slice(0, 4).join('\n'), name).toMatch(/^1\. |\n1\. /);
    expect(text('excel')).toContain('.skills/excel.py from'); expect(text('excel').indexOf('excel.py from')).toBeLessThan(text('excel').indexOf('excel.py make'));
    expect(text('charts')).toContain('<what the numbers are>'); expect(text('word')).toMatch(/<today>[\s\S]*Subject: <[\s\S]*Yours </);
  });
  it('all stay well under the room', () => { for (const [name, t] of all()) expect(tokensOf(t), name).toBeLessThanOrEqual(600); });
  it('the scripts get the helper they share and the time of his PC', () => {
    const ws = path.join(tmp, `tz${n}`); fs.mkdirSync(ws); skills.give(['word'], ws, { now: Date.parse('2026-12-23T21:00:00Z') });
    expect(fs.readdirSync(path.join(ws, '.skills')).sort()).toEqual(['jarvis_say.py', 'look.py', 'tz.txt', 'word.py']);
    expect(fs.readFileSync(path.join(ws, '.skills', 'tz.txt'), 'utf8')).toBe(String(-new Date('2026-12-23T21:00:00Z').getTimezoneOffset()));
  });
});
