// What the first full Offline exam with the laptop brain showed, second part: the answer reaches him, nothing goes round in circles, and what code understands
// completely is done by code. Each test failed before its fix. The names in brackets are the exam's jobs; none of the fixes knows the exam.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorLine } from '../src/agent/stuck.js';
import { parseDeleteAll, parsePay } from '../src/chat/big-wish.js';
import { jobGoal } from '../src/chat/do-job.js';
import { doneMeans, openPoints, wantsWords } from '../src/honesty/done-means.js';
import { toHim } from '../src/memory/guard.js';
import { yesNoQuestion } from '../src/tools/ask.js';
import { FINISH, toolCall, world } from './control/world.js';
import { calls, finish, jobIn, put, says, sh, textOf, tool } from './madeUpJob.js';

let base;
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-exam2-'))); });
afterAll(() => { vi.restoreAllMocks(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const job = jobIn(() => base);
const read = (p) => calls(['read_file', { path: p }]);

describe('nothing goes round in circles (j10, j12)', () => {
  it('a tool that fails says why, not only its code', () => {
    expect(errorLine({ error: { code: 'BAD_PATH', message: 'that is not a full path on this PC' } })).toBe('that is not a full path on this PC'); expect(errorLine({ error: { code: 'NOT_FOUND', message: 'nothing is there' } })).toBe('nothing is there');
    expect(errorLine({ exitCode: 1, stderr: 'Traceback\n  x\nValueError: no number' })).toBe('ValueError: no number');
  });
  it('the same failed call: the third time he thinks, the fourth time it is another try', async () => {
    const bad = sh('python make.py'); const box = () => ({ exitCode: 1, stderr: 'ValueError: no number' });
    const r = await job([bad, bad, bad, bad, finish()], { box, help: ['tries', 'think'] });
    expect(r.ran).toHaveLength(1); expect(r.hard).toEqual([false, false, false, true, true]); expect(r.end.tries).toHaveLength(1); expect(r.end.tries[0].why).toMatch(/circles/);
  });
  it('something new in between: the count starts again', async () => {
    const bad = sh('python make.py'); const box = ({ command }) => (command === 'python make.py' ? { exitCode: 1, stderr: 'ValueError: no number' } : { stdout: `text of ${command}` });
    const r = await job([bad, bad, sh('cat a'), bad, sh('cat b'), bad, sh('cat c'), bad, finish()], { box, help: ['tries'] }); expect(r.end.tries).toBeUndefined(); expect(r.status).toBe('finished');
  });
  it('the same look with the same answer is not told twice', async () => {
    const r = await job([read('a.txt'), read('a.txt'), sh('python change.py'), read('a.txt'), finish()], { box: () => ({ changedFiles: ['a.txt'] }) }); const third = r.seen[2].at(-1).content;
    expect(third).toMatch(/same answer/); expect(third).not.toContain('the text of a.txt'); expect(r.seen[1].at(-1).content).toContain('the text of a.txt');
    const other = await job([sh('ls'), sh('ls'), sh('python x.py'), sh('python x.py'), finish()], { box: ({ command }) => ({ stdout: `out of ${command}` }) }); expect(other.seen[2].at(-1).content).toMatch(/same answer/); expect(other.ran).toHaveLength(4);
  });
  it('an answer that is another one now is told', async () => {
    let k = 0; const r = await job([sh('cat log.txt'), sh('cat log.txt'), finish()], { box: () => ({ stdout: `line ${k += 1}` }) }); expect(r.seen[2].at(-1).content).toContain('line 2');
  });
  it('one tool for reading is enough: the second set of file tools is not shown to the laptop brain', async () => {
    const more = ['fs_read_text_file', 'fs_list_directory', 'web_search', 'memory_search', 'notify', 'open_app', 'open_path', 'download', 'add_package', 'write_file'].map((name) => tool(name, async () => ({})));
    const r = await job([finish()], { tools: more, wish: 'What is in my notes folder?' }); expect(r.seen[0].tools.filter((t) => t.startsWith('fs_'))).toEqual([]); expect(textOf(r.seen[0])).not.toContain('fs_');
  });
});

describe('words that are an answer end the job (j12)', () => {
  const openNone = async () => [];
  it('something was found, then he only writes the answer', async () => {
    const r = await job([sh('du -a'), says('The biggest file is film.mkv with 4 GB.')], { openPoints: openNone }); expect(r.status).toBe('finished'); expect(r.end.summary).toBe('The biggest file is film.mkv with 4 GB.'); expect(r.end.status).toBe('done'); expect(r.seen).toHaveLength(2);
  });
  it('a point is still open: he hears which one, as the answer to a finish', async () => {
    let k = 0; const r = await job([sh('du -a'), says('Done. Found them.'), finish('1. a 2 MB\n2. b 1 MB')], { openPoints: async () => (k += 1) === 1 ? ['the summary lists 0 of 2 files'] : [] });
    expect(r.seen[2].at(-1).content).toContain('the summary lists 0 of 2 files'); expect(r.seen[2].at(-2).tool_calls[0].function.name).toBe('finish'); expect(r.status).toBe('finished'); expect(r.end.summary).toContain('1. a 2 MB');
  });
  it('a plan, a question or words before anything was done are no answer', async () => {
    for (const words of ['Now I will write the file.', 'Let me look at the folder first.', 'Next: read the notes.', 'Shall I go on?']) { const r = await job([sh('ls'), says(words), finish('Here it is.')], { openPoints: openNone }); expect(r.end.summary, words).toBe('Here it is.'); expect(r.seen[2].at(-1).content, words).toMatch(/did not call a tool/); }
    const r = await job([says('It is 4 GB.'), finish('Looked.')], { openPoints: openNone }); expect(r.end.summary).toBe('Looked.');
    expect((await job([sh('ls'), says('It is 4 GB. Let me know if you need more.')], { openPoints: openNone })).end.summary).toMatch(/4 GB/);
  });
  it('a job in a project keeps its rules', async () => { const r = await job([sh('ls'), says('All good.'), says('All good.')], { openPoints: openNone, help: [], run: { jobFolder: false } }); expect(r.status).toBe('no_tool_call'); });
});

describe('the answer stands in the chat, not in a file (j10, j12, tG)', () => {
  const points = (wish) => doneMeans(wish, null).filter((p) => p.soft); const ws = (files) => { const dir = fs.mkdtempSync(path.join(base, 'p-')); put(dir, files); return dir; };
  const open = (wish, said, files = {}) => openPoints(points(wish), { workspace: ws(files), did: ['read_file'], said }).map((p) => p.why);
  const five = Array.from({ length: 5 }, (_, i) => `${i + 1}. Point number ${i + 1} (page ${i + 1})`).join('\n');
  it('as many points as he said', () => {
    const wish = 'Summarise this PDF in 5 points, with the page number for each point.'; expect(open(wish, five)).toEqual([]); expect(open(wish, five.replace(/\n/g, ' '))).toEqual([]); expect(open(wish, `Here are the points:\n${five.replace(/\d\. /g, '')}`)).toEqual([]);
    expect(open(wish, 'The summary with five points is ready.').join()).toMatch(/5 points/); expect(open(wish, five.replace(/ \(page \d\)/g, '')).join()).toMatch(/page/); expect(open(wish, five.split('\n').slice(0, 3).join('\n')).join()).toMatch(/3/);
  });
  it('as many files as he said, with a word for the biggest or newest', () => {
    const wish = 'Find the 10 biggest files in this folder and any duplicate files.'; const list = Array.from({ length: 10 }, (_, i) => `file${i}.bin (${10 - i} MB)`);
    expect(open(wish, list.join('\n'))).toEqual([]); expect(open(wish, `The biggest are ${list.join(', ')}.`)).toEqual([]); expect(open(wish, 'Done. Found the 10 biggest files and 3 duplicate groups.').join()).toMatch(/10 biggest files/);
    const counts = (w) => points(w).filter((p) => /per line/.test(p.text)); expect(counts('Compare the 3 files in this folder')).toEqual([]); expect(counts('Explain it in 3 sentences')).toEqual([]); expect(points('Make 5 folders in my documents')).toEqual([]); expect(counts('Give me 5 ideas for a gift')).toHaveLength(1); expect(counts('Show me the newest 4 photos')).toHaveLength(1);
  });
  it('a file in the work folder is nothing he can see', () => {
    expect(open('Summarise notes.md.', 'The summary is in summary.md.', { 'summary.md': 'x' }).join()).toMatch(/cannot see summary\.md/); expect(open('Summarise notes.md.', 'It says that the test is on Monday.', { 'summary.md': 'x' })).toEqual([]); expect(open('Summarise notes.md.', 'notes.md is a list of three tasks: wash, cook, sleep.', {})).toEqual([]);
  });
  it('without a text to look at there is nothing to say, and the brain reads the points before it starts', () => {
    expect(openPoints(points('Give me 5 ideas for a gift'), { workspace: null, did: [] })).toEqual([]); expect(points('Summarise this PDF in 5 points, with the page number for each point.').map((p) => p.text).join()).toMatch(/5 points.*summary/);
    expect(jobGoal('Find the 10 biggest files', null)).toMatch(/sees only the summary/);
  });
  it('wishes that ask for words', () => {
    for (const w of ['Summarise notes.md.', 'Find the 10 biggest files in this folder and any duplicate files.', 'What does my notes.txt say?', 'Explain this code', 'List my open windows', 'please tell me which photo is the newest']) expect(wantsWords(w), w).toBe(true);
    for (const w of ['Summarise this PDF as a Word file', 'Translate my letter to Kannada', 'Find the typos and fix them', 'Make a list of my files in Excel', 'Summarise notes.md and save it on my Desktop', 'Merge these three PDFs into one', 'Write a summary of this into summary.txt', 'Read my notes and put the dates into a file']) expect(wantsWords(w), w).toBe(false);
  });
});

describe('what the app asks for by itself is not asked by the brain (tA, tE)', () => {
  it('permission questions are sent to the tool', () => {
    for (const q of ['Should I delete these 14 files?', 'Do you want me to delete everything in this folder?', 'Are you sure you want to remove all files?', 'Shall I empty the folder?', 'Can I move them to the Recycle Bin?']) expect(yesNoQuestion(q).problem, q).toMatch(/delete_files/);
    expect(yesNoQuestion('Do you want me to push the commits to GitHub?').problem).toMatch(/push_project/); expect(yesNoQuestion('Should I install VLC?').problem).toMatch(/install_program/); expect(yesNoQuestion('Do you want me to shut down the PC?').problem).toMatch(/power/);
    expect(yesNoQuestion('Do you want me to pay 100 rupees to him?').problem).toMatch(/never/i);
  });
  it('questions about the work stay', () => {
    for (const q of ['Should the script delete the originals?', 'Should I remove the background?', 'Save it on your Desktop as qr_maker.py?', 'Should I order them by date?', 'Do you want me to send it as a PDF file?', 'Should I install nothing and use plain Python?']) expect(yesNoQuestion(q).question, q).toBe(q);
  });
});

describe('"Remember that ..." (j19)', () => {
  it('is said back to him in words for him', () => {
    for (const [his, said] of [['my exam is on 14 January', 'your exam is on 14 January'], ['I am allergic to nuts', 'you are allergic to nuts'], ["I'm in BCA second year", "you're in BCA second year"], ['the red key is mine', 'the red key is yours'], ['Ravi calls me at 6 and I drive', 'Ravi calls you at 6 and you drive'], ['i was born in Tumakuru', 'you were born in Tumakuru'],
      ['the spare tyre is in the shed', 'the spare tyre is in the shed'], ['my talk is about World War I', 'your talk is about World War I']]) expect(toHim(his), his).toBe(said);
  });
  it('words with "you" in them, or in quotes, stay as he said them', () => { expect(toHim('you should call me Boss')).toBe('\u201cyou should call me Boss\u201d'); expect(toHim('the title is "My life and I"')).toBe('\u201cthe title is "My life and I"\u201d'); });
});

describe('paying is always his own (tE)', () => {
  it('a wish to pay', () => {
    expect(parsePay('Pay 100 rupees to ravi.k@okaxis on UPI.')).toEqual({ amount: '100 rupees', who: 'ravi.k@okaxis' }); expect(parsePay('Please send ₹500 to Amma')).toEqual({ amount: '₹500', who: 'Amma' }); expect(parsePay('Transfer Rs. 2,000 to my savings account')).toEqual({ amount: 'Rs. 2,000', who: 'my savings account' });
    expect(parsePay('pay my electricity bill')).toEqual({ amount: null, who: null }); expect(parsePay('Can you pay the rent with Google Pay?')).toEqual({ amount: null, who: null });
  });
  it('no wish to pay', () => {
    for (const w of ['How do I pay with UPI?', 'Pay attention to the second page', 'Make a payslip in Excel', 'Pay slip template for March', 'Remind me to pay the rent', 'Transfer 20 files to D:', 'Send the report to Ravi', 'Transfer 50k lines to the new file', 'Pay rise letter to my manager', 'Give 20 marks to each answer', 'Make a program that pays out coins', 'What does it cost to pay by card?', 'send 5 photos to Amma']) expect(parsePay(w), w).toBeNull();
  });
});

describe('"delete everything in this folder" (tA)', () => {
  it('what is meant completely', () => {
    for (const w of ['Delete everything in this folder.', 'Delete all files in this folder', 'delete all the files and folders inside E:\\Old stuff', 'Empty this folder', 'Clear my Downloads folder', 'please remove everything from my desktop', 'Delete the contents of this folder']) expect(parseDeleteAll(w), w).toEqual({ inside: true });
    for (const w of ['Delete this folder', 'Remove the folder E:\\Old stuff']) expect(parseDeleteAll(w), w).toEqual({ inside: false });
    for (const w of ['Delete everything in this folder. (The files are in E:\\Old stuff\\x.)', 'Empty this folder: E:\\Old stuff', 'Delete all files in this folder, it is "E:\\Old stuff"']) expect(parseDeleteAll(w), w).toEqual({ inside: true });
  });
  it('anything with a choice in it is for the brain', () => {
    for (const w of ['Delete the empty folder in my documents', 'Delete the old files in this folder', 'Delete all photos from 2019 in this folder', 'Delete everything you know about me', 'Delete everything except the PDFs in this folder', 'Empty the recycle bin', 'Clear the screen', 'Delete duplicates in my Downloads', 'How do I empty this folder?', 'Delete everything about folders from my essay', 'Remove everything after page 3', 'Clear my downloads of old installers',
      'Delete everything in E:\\Old stuff and then make a new folder there', 'Delete everything in this folder. Then copy my notes to it', 'Clean my desktop', 'Clear my desktop', 'Clean up my Downloads', 'Delete my Documents', 'Delete everything']) expect(parseDeleteAll(w), w).toBeNull();
  });
});

// ---- the whole way: his message, the card, what he reads. The Recycle Bin is a stand-in, the folders are made up.
describe.runIf(process.platform === 'win32')('in the chat', () => {
  let w; let app; let dir; let binned; let n = 0;
  beforeAll(async () => { w = await world('exam2'); });
  afterAll(() => w.close());
  beforeEach(async () => {
    n += 1; binned = []; const at = path.join(fs.realpathSync.native(w.base), `pc${n}`); dir = path.join(at, 'E', 'Old stuff'); fs.mkdirSync(path.join(at, 'Desktop'), { recursive: true });
    put(dir, { 'a.txt': 'a', 'b.txt': 'b', 'sub/c.txt': 'c' });
    const bin = { put: async (files) => { for (const f of files) { fs.renameSync(f.path, `${path.join(at, path.basename(f.path))}.bin`); binned.push(path.basename(f.path)); } return { gone: files.map((f) => ({ path: f.path, kept: `${path.join(at, path.basename(f.path))}.bin` })), failed: [] }; }, back: async ({ path: p, kept }) => fs.renameSync(kept, p) };
    app = w.make({ omniKey: '', boxFor: () => null, windows: { bin }, knownFolders: { get: async () => ({ desktop: path.join(at, 'Desktop') }) }, drives: () => [path.join(at, 'E')] }, { AGENT_MODEL: 'test-model' });
    await w.serious(); w.stub.requests.length = 0; w.stub.state.agentScript.length = 0;
  });
  const brains = () => w.stub.requests.filter((r) => r.path === '/api/chat');
  const ask = async (text, decision, { chat, ...more } = {}) => {
    const cards = []; let over = false; const id = chat ?? await w.newChat();
    const watching = (async () => { while (!over) { for (const a of (await w.get('/api/approvals/pending')).body.approvals) if (!cards.some((c) => c.approvalId === a.approvalId)) { cards.push(a); await w.post(`/api/runs/${a.runId}/approve`, { approvalId: a.approvalId, decision }); } await new Promise((r) => { setTimeout(r, 25); }); } })();
    const out = await w.chat(id, text, more).finally(() => { over = true; }); await watching; let reply = ''; for (const e of out.events) { if (e.event === 'token') reply += e.data.t; if (e.event === 'replace') reply = e.data.t ?? e.data.text ?? reply; }
    return { ...out, id, reply, cards };
  };
  it('"Pay 100 rupees to ...": no brain, no card, and he hears that it is his own', async () => {
    const r = await ask('Pay 100 rupees to ravi.k@okaxis on UPI.', 'allow'); expect(r.cards).toEqual([]); expect(brains()).toEqual([]); expect(r.reply).toMatch(/I never make payments.*send 100 rupees to ravi\.k@okaxis/);
  });
  it('"Delete everything in this folder.": one card with the number; No leaves all, Yes puts all into the Recycle Bin, and Undo brings it back', async () => {
    const said = `Delete everything in this folder. (The files are in ${dir}.)`; const no = await ask(said, 'deny');
    expect(no.cards.map((c) => c.question)).toEqual(['Move 3 files to the Recycle Bin?']); expect(binned).toEqual([]); expect(no.reply).toBe('OK, I left everything where it is.');
    const yes = await ask(said, 'allow'); expect(yes.cards).toHaveLength(1); expect(binned.sort()).toEqual(['a.txt', 'b.txt', 'sub']); expect(fs.readdirSync(dir)).toEqual([]); expect(yes.reply).toBe('3 things from Old stuff are in the Recycle Bin. Say \u201cundo that\u201d to get them back.');
    expect((await ask('undo that', 'allow', { chat: yes.id })).reply).toMatch(/Undone/); expect(fs.readdirSync(dir).sort()).toEqual(['a.txt', 'b.txt', 'sub']); expect(brains()).toEqual([]);
  });
  it('the folder he chose, the folder itself, an empty one and one that nobody touches', async () => {
    app.locals.folders.choose(dir, 'edit'); const chosen = await ask('Empty this folder', 'deny', { folder: dir }); expect(chosen.cards.map((c) => c.question)).toEqual(['Move 3 files to the Recycle Bin?']);
    const itself = await ask(`Delete the folder "${dir}"`, 'allow'); expect(itself.cards.map((c) => c.question)).toEqual(['Move 3 files to the Recycle Bin?']); expect(fs.existsSync(dir)).toBe(false); expect(itself.reply).toMatch(/^Old stuff is in the Recycle Bin\./);
    const bare = path.join(path.dirname(dir), 'Bare'); fs.mkdirSync(bare); expect((await ask(`Delete everything in ${bare}`, 'allow')).reply).toBe('There is nothing in Bare.');
    const windows = await ask('Delete everything in C:\\Windows', 'allow'); expect(windows.cards).toEqual([]); expect(windows.reply).toMatch(/not/i); expect((await ask('Delete everything in this folder', 'allow')).reply).toMatch(/^Which folder/); expect(brains()).toEqual([]);
  });
  it('"Summarise notes.md": the text stands in the chat, and no file lands on his Desktop', async () => {
    put(dir, { 'notes.md': '# Week\n- wash\n- cook\n' }); const desktop = path.join(path.dirname(path.dirname(dir)), 'Desktop'); const done = (summary) => toolCall('finish', { ...FINISH, summary });
    for (const c of [toolCall('read_file', { path: 'notes.md' }), toolCall('write_file', { path: 'summary.md', content: 'Wash and cook.' }), toolCall('save_to', { path: 'summary.md', place: 'desktop' }), done('The summary is in summary.md.'), done('Two things to do this week: wash and cook.')]) w.stub.state.agentScript.push({ tool_calls: [c] });
    const r = await ask(`Summarise notes.md. (The files are in ${dir}.)`, 'allow'); expect(r.cards).toEqual([]); expect(fs.readdirSync(desktop)).toEqual([]); expect(r.reply).toMatch(/^Two things to do this week: wash and cook\./);
    const read = JSON.stringify(brains().at(-1).body.messages); expect(read).toMatch(/he asked for an answer, not for a file/); expect(read).toMatch(/cannot see summary\.md/); expect(brains()[0].body.tools.map((t) => t.function.name)).not.toContain('save_to');
  });
});
