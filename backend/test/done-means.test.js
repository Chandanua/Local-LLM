// MASTER I 3.2: "Done means: ...", one to three points code can check, and a job is not done before they pass.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { doneMeans, openPoints, zipNames } from '../src/honesty/done-means.js';
import { triedAndHelp } from '../src/honesty/tried.js';

// a zip with empty files of these names (what an office file looks like from outside)
export const zip = (names) => {
  const parts = []; const central = []; let at = 0;
  for (const n of names) {
    const name = Buffer.from(n); const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(local, name); central.push(c, name); at += 30 + name.length;
  }
  const dir = Buffer.concat(central); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
};
let base; let n = 0;
beforeAll(() => { base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-done-')); });
afterAll(() => fs.rmSync(base, { recursive: true, force: true }));
const folder = (files) => { n += 1; const dir = path.join(base, String(n)); fs.mkdirSync(dir); for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), data); return dir; };
const slides = (k, more = []) => zip(['[Content_Types].xml', 'ppt/presentation.xml', ...Array.from({ length: k }, (_, i) => `ppt/slides/slide${i + 1}.xml`), ...more]);
const words = (wish, place = 'desktop') => doneMeans(wish, place).map((p) => p.text);

describe('what "done" means, from his words', () => {
  it.each([
    ['Make a 6-slide PowerPoint about solar energy with one chart.', ['a PowerPoint file that opens', 'it has 6 slides', 'there is a chart in it', 'it has 1 chart']],
    ['Create an Excel sheet from this list and save it in my Documents', ['an Excel file that opens']],
    ['Write a one-page leave letter to the principal in Word', ['a Word file that opens', 'it fills one page: 150 to 300 words']], ['Make a QR code maker in Python and put it on my Desktop.', ['a Python program']],
    ['Write a Python script that prints a one', ['a Python program']], ['Make a PDF reader', ['a finished file that is not empty']],
    ['turn this into a 3-slide deck', ['a PowerPoint file that opens', 'it has 3 slides']],
    ['Make a PDF about word games', ['a PDF that opens']], ['Convert this PDF to a Word document', ['a Word file that opens']], ['Draw a bar chart of these numbers', ['a picture or page with it']],
    ['build me a small website for a coffee shop', ['a web page']], ['make a qr code for my wifi', ['a picture or page with it']], ['Make a file called plan.txt and put it on my Desktop', ['a file named plan.txt']],
    ['Write a text and put it on my desktop', ['a finished file that is not empty']], ['Make a deck of five slides on birds', ['a PowerPoint file that opens', 'it has 5 slides']],
  ])('%s', (wish, points) => { expect(words(wish)).toEqual(points); });
  it('no file asked: something was really looked up or done', () => { expect(words('Find the biggest file on my laptop', null)).toEqual(['a tool really did or found something', 'the answer itself stands in the summary, he sees nothing else']); expect(doneMeans('tell me a story', null).filter((p) => !p.soft)).toEqual([]); });
});

describe('the points against the world', () => {
  const open = (wish, files, place = 'desktop', did = ['list_dir'], said = undefined) => openPoints(doneMeans(wish, place), { workspace: folder(files), did, said }).map((p) => p.why);
  it('a real file passes, a wrong, empty or broken one does not', () => {
    const w = 'Make a 3-slide PowerPoint with a chart';
    expect(open(w, { 'a.pptx': slides(3, ['ppt/charts/chart1.xml']) })).toEqual([]);
    expect(open(w, { 'a.pptx': slides(3, ['ppt/media/image1.png']) })).toEqual([]); // a chart as a picture is one too
    expect(open(w, { 'a.pptx': slides(2) })).toEqual(['a.pptx has 2 slides, not 3', 'no chart and no picture in a.pptx']);
    const two = slides(3, ['ppt/charts/chart1.xml', 'ppt/charts/chart2.xml']); expect(open(w, { 'a.pptx': two })).toEqual([]); // "a chart" may be two, "one chart" is one
    expect(open('Make a 3-slide PowerPoint with one chart', { 'a.pptx': two }, 'desktop', ['list_dir'], 'x')).toEqual(['a.pptx has 2 charts, he asked for one']); expect(open('Make a 3-slide PowerPoint with two charts', { 'a.pptx': two }, 'desktop', ['list_dir'], 'x')).toEqual([]);
    expect(open(w, { 'a.pptx': 'I am not a presentation' })).toEqual(['a.pptx cannot be opened as a PowerPoint file']);
    expect(open(w, { 'make.py': 'print(1)' })).toEqual(['there is no PowerPoint file (.pptx) in the work folder']); expect(open(w, { 'a.pptx': '' })).toEqual(['there is no PowerPoint file (.pptx) in the work folder']);
  });
  it('other kinds', () => {
    expect(open('Make a PDF about cats', { 'c.pdf': '%PDF-1.4\n...%%EOF\n' })).toEqual([]); expect(open('Make a PDF about cats', { 'c.pdf': 'hello' })).toHaveLength(1);
    expect(open('Make an Excel sheet of my expenses', { 'e.xlsx': zip(['xl/workbook.xml', 'xl/worksheets/sheet1.xml']) })).toEqual([]); expect(open('Make a QR code for my name', { 'q.png': Buffer.from('89504e470d0a1a0a00', 'hex') })).toEqual([]);
    expect(open('Make a file called plan.txt', { 'plan2.txt': 'x' })).toEqual(['there is no file named plan.txt in the work folder']); expect(open('Make a website for a shop', { 'index.html': '<!doctype html><html></html>' })).toEqual([]);
    expect(open('Find the biggest file on my laptop', {}, null, ['write_file'])).toEqual(['no tool did or found anything yet']); expect(open('Find the biggest file on my laptop', {}, null)).toEqual([]);
    for (const wish of ['Lock the front door', 'please pay 200 rupees to Kiran', 'Turn off the lights', 'Push my project to GitHub']) { expect(open(wish, {}, null, ['list_dir', 'run_shell', 'screenshot', 'browser_navigate']), wish).toHaveLength(1); expect(open(wish, {}, null, ['list_dir', 'use_app']), wish).toEqual([]); }
  });
  it('a file two folders down counts; hidden folders and packages do not', () => {
    const dir = folder({}); fs.mkdirSync(path.join(dir, 'out')); fs.writeFileSync(path.join(dir, 'out', 'a.pptx'), slides(1)); expect(openPoints(doneMeans('Make a PowerPoint about birds', 'desktop'), { workspace: dir, did: [] })).toEqual([]);
    const other = folder({}); fs.mkdirSync(path.join(other, 'node_modules')); fs.writeFileSync(path.join(other, 'node_modules', 'a.pptx'), slides(1)); expect(openPoints(doneMeans('Make a PowerPoint about birds', 'desktop'), { workspace: other, did: [] })).toHaveLength(1);
  });
  it('a broken zip does not break the check', () => { expect(zipNames(Buffer.from('PK\u0003\u0004 nonsense'))).toBeNull(); expect(zipNames(zip(['a', 'b/c']))).toEqual(['a', 'b/c']); });
});

describe('what was tried, and what would help', () => {
  const tool = (name, args, result, ok = true) => ({ kind: 'tool', tool: name, args_json: JSON.stringify(args), result_json: JSON.stringify({ ok, result }) });
  it('names the last real problem, short', () => {
    const steps = [tool('write_file', { path: 'a.py' }, { path: 'a.py' }), tool('run_shell', { command: 'python a.py' }, { exitCode: 1, stderr: 'Traceback (most recent call last):\n  File "a.py", line 1\nModuleNotFoundError: No module named \'foo\'' }), tool('run_shell', { command: 'python a.py' }, { exitCode: 1, stderr: 'Traceback\nModuleNotFoundError: No module named \'foo\'' })];
    expect(triedAndHelp('step_cap', steps)).toBe('I wrote a.py and ran 2 commands. The last problem: ModuleNotFoundError: No module named \'foo\'. What would help: a smaller wish, or “ask the big one: …” with the same words.');
  });
  it('nothing tried: only what would help', () => { expect(triedAndHelp('provider_error', [])).toBe('What would help: look if the model server is running (Docker Desktop), then say it again.'); expect(triedAndHelp('cancelled', [])).toBe(''); });
});
