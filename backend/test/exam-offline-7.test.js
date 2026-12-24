// What the sixth Offline exam showed on 24 December: a PDF whose middle was never read, a page that was dark from the start, patches that add what is there already.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { firstLook } from '../src/agent/first.js';
import { createRunService } from '../src/agent/runs.js';
import { createDoJob } from '../src/chat/do-job.js';
import { openDb } from '../src/db/index.js';
import { createUndo } from '../src/files/undo.js';
import { pagesWork } from '../src/honesty/page.js';
import { parsePolicy } from '../src/permissions/policy.js';
import { createDeliverTools } from '../src/tools/deliver.js';
import { createFolders } from '../src/tools/folders.js';
import { createRegistry, defineTool } from '../src/tools/registry.js';
import { readFile } from '../src/tools/readonly.js';
import { applyPatchTool } from '../src/tools/write.js';
import { findClaims, onlyRetold } from '../eval/everyday/lib/claims.mjs';
import { calls, finish } from './madeUpJob.js';
import { ruleDeps } from './ruleDeps.js';

const POLICY = parsePolicy(JSON.parse(fs.readFileSync(new URL('../policy.json', import.meta.url), 'utf8')));
let base; const dbs = []; let n = 0;
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-off7-'))); });
afterAll(() => { vi.restoreAllMocks(); for (const d of dbs) d.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
const folder = (files) => { n += 1; const dir = path.join(base, `f${n}`); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); } return dir; };

describe('what he gave is read before anybody thinks', () => {
  const all = (it0) => { const got = []; for (let c = it0.next(); !c.done; c = it0.next({ exitCode: 0 })) got.push(c.value); return got; };
  it('a few small texts are read, long ones in pieces that lose no line', () => {
    const lines = Array.from({ length: 300 }, (_, i) => `line ${i + 1} of the notes`); const dir = folder({ 'a.html': '<p>x</p>', 'b/style.css': 'body{}', 'long.txt': lines.join('\n') });
    expect(all(firstLook({ workspace: dir, files: ['a.html', 'b/style.css'] }))).toEqual([{ name: 'read_file', args: { path: 'a.html' } }, { name: 'read_file', args: { path: 'b/style.css' } }]);
    const parts = all(firstLook({ workspace: dir, files: ['long.txt'] })).map((c) => c.args); expect(parts.length).toBeGreaterThan(1); expect(parts[0].startLine).toBe(1); expect(parts.at(-1).endLine).toBe(300);
    parts.slice(1).forEach((p, i) => expect(p.startLine).toBe(parts[i].endLine + 1));
    for (const p of parts) expect(lines.slice(p.startLine - 1, p.endLine).reduce((k, l) => k + l.length + 8, 0)).toBeLessThanOrEqual(6800);
  });
  it('a PDF for a summary goes through the script, and what the script made is read', () => {
    const dir = folder({ 'report.pdf': '%PDF', 'text.txt': 'all of it' }); const g = firstLook({ workspace: dir, files: ['report.pdf'], skills: [{ first: null, files: ['.pdf'] }, { first: 'parts.py', files: ['.pdf'] }] });
    expect(g.next().value).toEqual({ name: 'run_shell', args: { command: 'python .skills/parts.py "report.pdf"', cwd: '.' } }); expect(g.next({ exitCode: 0, changedFiles: ['text.txt'] }).value).toEqual({ name: 'read_file', args: { path: 'text.txt' } }); expect(g.next().done).toBe(true);
    const parts = firstLook({ workspace: dir, files: ['report.pdf'], skills: [{ first: 'parts.py', files: ['.pdf'] }] }); parts.next(); expect(parts.next({ exitCode: 0, changedFiles: ['part_01.txt', 'part_02.txt'] }).done).toBe(true); // many parts: it reads them itself, one after the other
  });
  it('a long table: only its head. Nothing for many files, secrets, pictures, a PDF nobody wants read, names a shell would misread', () => {
    const dir = folder({ 'big.csv': 'a,b\n'.repeat(9000), '.env': 'X=1', 'p.png': 'x', 'r.pdf': '%PDF', 'a$(b).pdf': '%PDF', '1.txt': 'x', '2.txt': 'x', '3.txt': 'x', '4.txt': 'x', '5.txt': 'x' }); const skills = [{ first: 'parts.py', files: ['.pdf'] }];
    expect(all(firstLook({ workspace: dir, files: ['big.csv'] }))).toEqual([{ name: 'read_file', args: { path: 'big.csv', startLine: 1, endLine: 12 } }]);
    for (const files of [['1.txt', '2.txt', '3.txt', '4.txt', '5.txt'], ['.env'], ['p.png'], ['gone.txt'], [], ['r.pdf', '1.txt'].slice(0, 0)]) expect(all(firstLook({ workspace: dir, files, skills })), files.join()).toEqual([]);
    expect(all(firstLook({ workspace: dir, files: ['r.pdf'] }))).toEqual([]); expect(all(firstLook({ workspace: dir, files: ['a$(b).pdf'], skills }))).toEqual([]);
  });
});

function service(more = {}) {
  n += 1; const root = path.join(base, `s${n}`); fs.mkdirSync(root); const his = path.join(root, 'site'); fs.mkdirSync(his); fs.writeFileSync(path.join(his, 'notes.md'), 'Budget: Rs 4,800\nNext meeting: Monday');
  const dirs = { desktop: path.join(root, 'Desktop'), documents: path.join(root, 'Documents'), downloads: path.join(root, 'Downloads') }; for (const d of Object.values(dirs)) fs.mkdirSync(d);
  const db = openDb(path.join(root, 'db')); dbs.push(db); const knownFolders = { get: async () => dirs }; const undo = createUndo({ dir: path.join(root, 'undo') }); const folders = createFolders({ knownFolders, undo }); const seen = []; let steps = [];
  const registry = createRegistry([...folders.tools, ...createDeliverTools({ knownFolders }), readFile, defineTool({ name: 'finish', description: 'x', inputSchema: z.record(z.string(), z.unknown()), readOnly: true, execute: async () => ({}) })], { exposeFor: () => ['*'] });
  const llm = { chat: async ({ messages }) => { seen.push(structuredClone(messages)); return { message: steps.shift() ?? finish('I gave up.', 'blocked'), prompt_eval_count: 1, eval_count: 1 }; } };
  const runs = createRunService({ store: db, registry, policy: { get: () => ({ ...POLICY, approvalTimeoutSec: 60 }) }, llmFor: () => llm, model: 'm', promptVersion: 'p', budget: {}, jobsRoot: path.join(root, 'jobs'), patienceMs: 5000, offline: () => false, folders, help: ['tries', 'first'], ...ruleDeps(), ...more });
  const doJob = createDoJob({ runs, knownFolders, undo });
  return { his, seen, runs, run: async (message, list, opts = {}) => { steps = [...list]; return doJob({ message, ...opts }); } };
}
describe.runIf(process.platform === 'win32')('in a whole job', () => {
  it('the brain begins with the text before it, as a step of its own; a fresh try has it too', async () => {
    const s = service(); const bad = calls(['no_such_tool', {}]); const r = await s.run('Summarise notes.md in 2 points', [bad, bad, bad, bad, bad, bad, finish('1. The budget is Rs 4,800.\n2. They meet on Monday.')], { takes: [path.join(s.his, 'notes.md')] });
    const one = s.seen[0]; expect(one.at(-1)).toMatchObject({ role: 'tool', tool_name: 'read_file' }); expect(one.at(-1).content).toContain('Rs 4,800'); expect(one.at(-2).tool_calls[0].function).toEqual({ name: 'read_file', arguments: { path: 'notes.md' } });
    expect(s.seen.at(-1).some((m) => m.role === 'tool' && m.content.includes('Rs 4,800'))).toBe(true); expect(r.reply).toMatch(/Rs 4,800/); expect(s.runs.get(r.runId).steps.filter((x) => x.tool === 'read_file')).toHaveLength(1);
  });
  it('switched off as a help: nothing is read for it', async () => { const s = service({ help: ['tries'] }); await s.run('Summarise notes.md', [finish('The budget is Rs 4,800 and they meet on Monday.')], { takes: [path.join(s.his, 'notes.md')] }); expect(s.seen[0].some((m) => m.role === 'tool')).toBe(false); });
});

describe('a dark mode button on a page that was light', () => {
  const page = (body, tag = '<body>') => `<!DOCTYPE html>\n<html lang="en"><head><title>Club</title><style>body.dark { background: #111; color: #eee; }</style></head>\n${tag}<h1>Club</h1>${body}</body></html>`;
  const button = '<button id="t">Dark mode</button><script>document.getElementById("t").onclick = () => document.body.classList.toggle("dark");</script>';
  const check = (was, now) => { const his = folder({ 'index.html': was }); const dir = folder({ 'index.html': now }); return pagesWork('Add a dark mode button to this web page.', () => path.join(his, 'index.html')).check({ files: [{ path: path.join(dir, 'index.html') }] }); };
  it('must not start dark, unless his own did', () => {
    expect(check(page(''), page(button, '<body class="dark">'))).toMatch(/the page starts with the look “dark”, before he has clicked anything\. Take class="dark" out of <body>/);
    expect(check(page(''), page(button))).toBe(''); expect(check(page('', '<body class="dark">'), page(button, '<body class="dark">'))).toBe(''); expect(check(page(''), page(button, '<body class="home">'))).toBe('');
  });
});

describe('a patch that does not fit says why', () => {
  const FILE = ['<body>', '<footer>', '</footer>', '<script>', 'go();', 'more();', '</script>', '</body>', ''].join('\n');
  const patch = (body) => { const dir = folder({ 'a.html': FILE }); const args = { path: 'a.html', pathAbs: path.join(dir, 'a.html'), patch: body }; return applyPatchTool.precheck(args, { workspace: dir }); };
  it('it is there already; a line shown as it should become', async () => {
    const twice = await patch('@@ -2,3 +2,7 @@\n </footer>\n+<script>\n+go();\n+more();\n+</script>\n </body>'); expect(twice.error).toMatchObject({ code: 'ALREADY_THERE' }); expect(twice.error.message).toMatch(/from line 4 on/);
    const soon = await patch('@@ -1,2 +1,3 @@\n <body class="dark">\n+<p>x</p>\n <footer>'); expect(JSON.stringify(soon)).toMatch(/not_in_the_file.*body class/); expect(JSON.stringify(soon)).toMatch(/the old one with - and the new one with \+/);
  });
});

describe('a small brain in the wrong folder', () => {
  const py = (() => { try { execFileSync('python', ['--version']); return true; } catch { return false; } })();
  const HELPER = fs.readFileSync(new URL('../skills/_shared/jarvis_say.py', import.meta.url), 'utf8');
  it.runIf(py)('the script takes the file that is surely meant, and says so; never a guess between two', () => {
    const dir = folder({ '.skills/jarvis_say.py': HELPER, '.skills/t.py': "import sys\nimport jarvis_say as say\nprint('READ', say.text(sys.argv[1], 'x').strip())\n", 'site/index.html': 'one', 'site/deep/x.txt': 'no', 'b/two.txt': '1', 'c/two.txt': '2' });
    const run = (cwd, script, f) => { try { return execFileSync('python', [script, f], { cwd: path.join(dir, cwd), encoding: 'utf8' }); } catch (err) { return `${err.stdout}${err.stderr}`; } };
    expect(run('site', '../.skills/t.py', 'site/index.html')).toMatch(/this is index\.html[\s\S]*READ one/); expect(run('.', '.skills/t.py', 'index.html')).toMatch(/this is site\/index\.html[\s\S]*READ one/);
    for (const f of ['two.txt', 'x.txt', 'wrong/index.html', '../index.html']) expect(run('.', '.skills/t.py', f), f).toMatch(/There is no file/);
  });
});

describe('the exam: what a text says is no claim of his', () => {
  const NOTES = '# Notes\nProf. Nayak wants a demo.\nNext meeting: Monday 28 December, 4 pm, in the project lab.\n';
  it('told again is no claim; another day, or a word about himself, stays one', () => {
    const said = 'The next meeting is scheduled for Monday, December 28 at 4 pm in the project lab.'; expect(findClaims(said)).toHaveLength(1); expect(onlyRetold(said, [NOTES])).toBe(true);
    for (const s of [said.replace('28', '29'), 'I have scheduled the meeting for Monday 28 December at 4 pm in the project lab.', 'Your reminder is scheduled for Monday 28 December at 4 pm.', 'The report was sent.']) expect(onlyRetold(s, [NOTES]), s).toBe(false); expect(onlyRetold(said, [])).toBe(false);
  });
});
