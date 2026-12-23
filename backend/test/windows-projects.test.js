// MASTER I 3.6: Office files to PDF and the commands of his own projects, on Windows itself.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOffice, kindOfFile } from '../src/windows/office.js';
import { fromOutside, parseRun, runProgram } from '../src/windows/projects.js';
import { scanFile } from '../src/windows/scan.js';
import { FINISH, fs, os, path, toolCall, world } from './control/world.js';

const win = process.platform === 'win32';
const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-proj-')));

describe('which commands', () => {
  it.each(['npm install', 'npm ci', 'npm test', 'npm run build', 'npm run test:unit -- --bail', 'py main.py', 'python tools/make.py --n 3'])('%s', (c) => expect(parseRun(c).problem).toBeUndefined());
  it.each(['npm install left-pad', 'npm publish', 'npm exec x', 'npx x', 'npm run dev', 'npm run start', 'node a.js', 'npm test && dir', 'npm test; dir', 'py -c print(1)', 'py ../other/a.py', 'py -m pip install x', 'npm run build | more', 'npm --prefix C:\\x test', 'cmd /c dir', '', 'py main.py $(x)', 'npm run "a b"'])('not: %s', (c) => expect(parseRun(c).problem).toBeTruthy());
});

describe('whose project is it', () => {
  it('another owner on GitHub: the box; his own or none: his', () => {
    const dir = temp(); const mine = path.join(dir, 'mine'); const other = path.join(dir, 'other'); const none = path.join(dir, 'none');
    const git = (d, url) => { fs.mkdirSync(path.join(d, '.git'), { recursive: true }); fs.writeFileSync(path.join(d, '.git', 'config'), `[remote "origin"]\n\turl = ${url}\n`); };
    git(mine, 'https://github.com/Me/app.git'); git(other, 'git@github.com:somebody/tool.git'); fs.mkdirSync(none); const own = path.join(dir, 'own'); git(own, 'git@github.com:me/jarvis.git');
    expect(fromOutside(mine, { mine: [own] })).toBeNull(); expect(fromOutside(none, { mine: [own] })).toBeNull(); expect(fromOutside(other, { mine: [own] })).toMatch(/somebody else/);
    const inside = path.join(other, 'sub'); fs.mkdirSync(inside); expect(fromOutside(inside, { mine: [own] })).toMatch(/somebody else/); fs.rmSync(dir, { recursive: true });
  });
  it.runIf(win)('Windows’ mark of the internet on a file: the box', () => { const dir = temp(); fs.writeFileSync(path.join(dir, 'a.js'), ''); fs.writeFileSync(path.join(dir, 'a.js:Zone.Identifier'), '[ZoneTransfer]\r\nZoneId=3\r\n'); expect(fromOutside(dir)).toMatch(/internet/); fs.rmSync(dir, { recursive: true }); });
});

describe('small helpers', () => {
  it('Office: the kind of a file, and plain words for what went wrong', async () => {
    expect([kindOfFile('a.DOCX'), kindOfFile('b.csv'), kindOfFile('c.pptx'), kindOfFile('d.docm'), kindOfFile('e.pdf')]).toEqual(['word', 'excel', 'powerpoint', null, null]);
    const say = async (why) => (await createOffice({ run: async () => ({ ok: false, why }) })('a.docx', 'a.pdf')).why;
    expect(await say('The password is incorrect.')).toBe('the file has a password'); expect(await say('Retrieving the COM class factory failed: 80040154')).toBe('Word is not installed');
  });
  it('the virus scanner: clean, a find, no answer', async () => { const as = (err) => scanFile('x', { exe: 'scan', run: (_e, _a, _o, cb) => cb(err) }); expect([await as(null), await as({ code: 2 }), await as({ code: 1 }), await scanFile('x', { exe: null })]).toEqual(['clean', 'threat', 'unknown', 'unknown']); });
  it.runIf(win)('a program gets no key of ours, and ends with what it started when the time is over', async () => {
    const dir = temp(); process.env.JARVIS_TEST_KEY = 'made-up-key';
    fs.writeFileSync(path.join(dir, 'a.js'), 'console.log("key:" + process.env.JARVIS_TEST_KEY, process.env.API_TOKEN); process.exitCode = 3;');
    fs.writeFileSync(path.join(dir, 'b.js'), 'const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]); console.log("child", c.pid); setInterval(() => {}, 1000);');
    expect(await runProgram({ file: process.execPath, args: ['a.js'] }, dir)).toMatchObject({ exitCode: 3, output: 'key:undefined undefined', timedOut: false }); delete process.env.JARVIS_TEST_KEY;
    const r = await runProgram({ file: process.execPath, args: ['b.js'] }, dir, { timeoutMs: 1500 }); expect(r.timedOut).toBe(true); const pid = Number(/child (\d+)/.exec(r.output)[1]);
    await new Promise((x) => { setTimeout(x, 300); }); expect(() => process.kill(pid, 0)).toThrow(); fs.rmSync(dir, { recursive: true, maxRetries: 5, retryDelay: 100 });
  }, 20000);
});

describe.runIf(win)('in a job', () => {
  let w; let n = 0; let app; let dir; let ran; let chat;
  beforeAll(async () => { w = await world('proj'); }); afterAll(async () => { await w.close(); });
  beforeEach(async () => {
    n += 1; const at = path.join(fs.realpathSync.native(w.base), `pc${n}`); dir = path.join(at, 'E', 'Marks'); fs.mkdirSync(dir, { recursive: true }); ran = [];
    fs.writeFileSync(path.join(dir, 'package.json'), '{"scripts":{"test":"node t.js"}}'); fs.writeFileSync(path.join(dir, 'main.py'), 'print(1)');
    app = w.make({ omniKey: '', boxFor: () => null, windows: { runs: async (p, d) => { ran.push([p.args.slice(-1)[0], d]); return { exitCode: 0, output: '3 tests passed', more: false, timedOut: false }; }, toPdf: async (from, to) => { fs.writeFileSync(to, `%PDF-${path.basename(from)}`); return { ok: true }; } }, knownFolders: { get: async () => ({ desktop: path.join(at, 'Desktop') }) }, drives: () => [path.join(at, 'E')], ownCode: [path.join(at, 'E', 'Jarvis')] });
    await w.serious(); chat = await w.newChat();
  });
  const open = (may) => app.locals.folders.choose(dir, may);
  const run = async (command, { answer = 'allow', goal = 'Run the tests of Marks' } = {}) => {
    const { runs } = app.locals; let over = false; const cards = [];
    const going = runs.runTool({ goal, name: 'run_in_project', args: { path: dir, run: command }, asked: true, chatId: chat, mode: 'auto' }).finally(() => { over = true; });
    while (!over) { const { body } = await w.get('/api/approvals/pending'); for (const c of Array.isArray(body) ? body : body.approvals ?? []) { cards.push(c.question); await w.post(`/api/runs/${c.runId}/approve`, { approvalId: c.approvalId ?? c.id, decision: answer }); } await new Promise((r) => { setTimeout(r, 10); }); }
    return { r: await going, cards };
  };
  it('a folder he opened for editing: runs by itself, no question', async () => { open('edit'); const { r, cards } = await run('npm test'); expect(cards).toEqual([]); expect(r.result).toMatchObject({ exitCode: 0, output: '3 tests passed' }); expect(ran).toEqual([['test', dir]]); expect((await run('py main.py')).r.ok).toBe(true); });
  it('only read, or not opened at all: not on Windows', async () => { expect((await run('npm test')).r.result.error.code).toBe('NOT_OPENED'); open('read'); expect((await run('npm test')).r.result.error.code).toBe('NOT_OPENED'); expect(ran).toEqual([]); });
  it('from the internet: only in the box', async () => { open('edit'); fs.writeFileSync(path.join(dir, 'package.json:Zone.Identifier'), '[ZoneTransfer]\r\nZoneId=3\r\n'); expect((await run('npm test')).r.result.error.code).toBe('ONLY_IN_THE_BOX'); expect(ran).toEqual([]); });
  it('Jarvis changed something in it: one question, No is No', async () => {
    open('edit'); await app.locals.undo.note({ id: '3f0d9d0a-5f0e-4d43-9d3b-0a8d4d6c1f11', steps: [{ kind: 'new', root: dir, rel: 'x.js', after: 'x' }] });
    const no = await run('npm test', { answer: 'deny' }); expect(no.cards).toEqual(['Run “npm test” in Marks, outside my safe box?']); expect(ran).toEqual([]); const yes = await run('npm test'); expect(yes.cards.length).toBe(1); expect(ran.length).toBe(1);
  });
  it('no such script, another command', async () => { open('edit'); expect((await run('npm run build')).r.result.error.code).toBe('NO_SCRIPT'); expect((await run('npm publish')).r.result.error.code).toBe('NOT_THIS_COMMAND'); expect(ran).toEqual([]); });
  it('a PDF next to the file in the work folder, never over another one', async () => {
    const made = []; const tool = app.locals.registry?.get?.('to_pdf'); expect(tool).toBeTruthy(); const ws = path.join(w.base, `ws${n}`); fs.mkdirSync(ws, { recursive: true }); fs.writeFileSync(path.join(ws, 'letter.docx'), 'x');
    for (let k = 0; k < 2; k += 1) made.push((await tool.execute({ path: 'letter.docx' }, { workspace: ws })).made); expect(made).toEqual(['letter.pdf', 'letter (2).pdf']); expect((await tool.execute({ path: 'letter.txt' }, { workspace: ws })).error.code).toBe('NOT_OFFICE');
  });
});
