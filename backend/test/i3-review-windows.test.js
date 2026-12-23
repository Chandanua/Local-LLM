// The review of I3 (December 2026), hands on Windows: windows-6 to windows-12. Made-up hands only: nothing here changes the registry, a program or a setting of this PC.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createUndo } from '../src/files/undo.js';
import { simpleCommands } from '../src/permissions/commands.js';
import { askAbout, countWords } from '../src/permissions/question.js';
import { createAppTools } from '../src/tools/apps.js';
import { createWindowsTools } from '../src/tools/windows.js';
import { createBin } from '../src/windows/bin.js';
import { wayBack } from '../src/windows/change.js';
import { createLevels } from '../src/windows/levels.js';
import { createPrograms } from '../src/windows/programs.js';
import { runProgram } from '../src/windows/projects.js';
import { createCommands } from '../src/windows/run.js';

const win = process.platform === 'win32';
let base; beforeAll(() => { base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'llm-i3win-'))); }); afterAll(() => fs.rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
const words = (command) => simpleCommands(command, { windows: true }).commands[0].words;
const after = (list, name) => list[list.findIndex((w) => w.toLowerCase() === name.toLowerCase()) + 1];

// a registry that is only a Map: "reg query" and Set-ItemProperty as the real ones answer
function madeUp(start = {}) {
  const values = new Map(Object.entries(start)); const ran = [];
  const command = vi.fn(async (text) => {
    ran.push(text); const errors = [];
    for (const { words: w } of simpleCommands(text, { windows: true }).commands) {
      if (/^reg$/i.test(w[0]) && /^query$/i.test(w[1])) { const v = values.get(after(w, '/v')); return v === undefined ? { ok: false, out: '', errors: ['ERROR: The system was unable to find the specified registry key or value.'] } : { ok: true, out: `\r\nHKEY_CURRENT_USER\\Software\\MadeUp\r\n    ${after(w, '/v')}    ${v[0]}    ${v[1]}`.trimEnd(), errors: [] }; }
      if (/^set-itemproperty$/i.test(w[0])) { const name = after(w, '-Name'); if (values.has(name)) values.set(name, ['REG_DWORD', `0x${Number(after(w, '-Value')).toString(16)}`]); else errors.push(`${name} does not exist`); }
      if (/^new-itemproperty$/i.test(w[0])) values.set(after(w, '-Name'), ['REG_DWORD', `0x${Number(after(w, '-Value')).toString(16)}`]);
    }
    return { ok: errors.length === 0, out: '', errors };
  });
  return { command, values, ran };
}

describe('windows-6: the old value comes back exactly as it was', () => {
  const RUN = 'Remove-ItemProperty -Path HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run -Name MadeUp';
  const back = async (line, command = RUN) => (await wayBack(command, async () => ({ ok: true, out: `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\r\n${line}` }))).back[0];
  it.each([
    ['quotes and spaces', '    MadeUp    REG_SZ    "C:\\Program Files\\Made Up\\up.exe" --autostart', 'String', '"C:\\Program Files\\Made Up\\up.exe" --autostart'], ['an apostrophe', "    MadeUp    REG_SZ    it's mine", 'String', "it's mine"], ['nothing in it', '    MadeUp    REG_SZ', 'String', ''],
    ['a path with a place holder', '    MadeUp    REG_EXPAND_SZ    %USERPROFILE%\\x y\\', 'ExpandString', '%USERPROFILE%\\x y\\'], ['a number', '    MadeUp    REG_DWORD    0xffffffff', 'DWord', '4294967295'], ['a long number', '    MadeUp    REG_QWORD    0xffffffffffffffff', 'QWord', '18446744073709551615'],
  ])('%s', async (_n, line, type, value) => { const w = words(await back(line)); expect(w[0]).toBe('New-ItemProperty'); expect(after(w, '-PropertyType')).toBe(type); expect(after(w, '-Value')).toBe(value); expect(after(w, '-LiteralPath')).toBe('Registry::HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'); });
  it('the reader of commands knows PowerShell’s doubled quotes', () => { expect(words("Set-Thing -Value 'it''s mine' \"a \"\"b\"\"\" 'x'")).toEqual(['Set-Thing', '-Value', "it's mine", 'a "b"', 'x']); expect(simpleCommands("echo 'a''b'").commands[0].words).toEqual(['echo', 'ab']); });
  it('bytes and a list of texts', async () => { expect(await back('    MadeUp    REG_BINARY    0102FF')).toContain('-Value ([byte[]](1,2,255))'); expect(await back("    MadeUp    REG_MULTI_SZ    a b\\0it's")).toContain("-Value @('a b','it''s')"); });
  it.runIf(win)('PowerShell reads it as one piece (New-ItemProperty is played by a function here, so nothing is written)', async () => {
    const c = await back('    MadeUp    REG_SZ    "C:\\Program Files\\Made Up\\up.exe" --autostart'); const run = createCommands();
    const r = await run(`function New-ItemProperty { param($LiteralPath, $Name, $PropertyType, $Value, [switch]$Force) "[$Value]" }; ${c}`); expect(r).toMatchObject({ ok: true, out: '["C:\\Program Files\\Made Up\\up.exe" --autostart]' });
  }, 30_000);
  it('a value that was not there is taken away again; what cannot be named for sure has no way back', async () => {
    const none = async () => ({ ok: false, out: '', errors: ['ERROR: The system was unable to find the specified registry key or value.'] });
    expect((await wayBack('Set-ItemProperty -Path HKCU:\\Software\\MadeUp -Name New -Value 1', none)).back).toEqual(["Remove-ItemProperty -LiteralPath 'Registry::HKCU\\Software\\MadeUp' -Name 'New'"]);
    for (const c of ['Set-ItemProperty -Path HKCU:\\Software\\Made* -Name A -Value 1', "Set-ItemProperty -Path HKCU:\\Software\\MadeUp -Name '(default)' -Value x", 'Remove-ItemProperty -Path HKCU:\\Software\\MadeUp -Name A*']) { const r = await wayBack(c, none); expect(r.back, c).toEqual([]); expect(r.stays, c).toHaveLength(1); }
  });
});

describe('windows-7: Undo knows what was really changed', () => {
  const A = 'Set-ItemProperty -Path HKCU:\\Software\\MadeUp -Name A -Value 0'; const NOPE = 'Set-ItemProperty -Path HKCU:\\Software\\MadeUp -Name Nope -Value 0'; const SCREEN = 'powercfg /change monitor-timeout-ac 0';
  const setup = (hands = madeUp({ A: ['REG_DWORD', '0x7'] })) => { const undo = { note: vi.fn(async () => {}), all: () => [] }; const tool = createWindowsTools({ command: hands.command, undo, platform: 'win32' }).find((t) => t.name === 'change_windows'); return { tool, undo, hands, go: (args, ctx = {}) => tool.execute(args, { runId: 'r', ...ctx }) }; };
  const steps = (undo) => undo.note.mock.calls.flatMap(([n]) => n.steps); const BACK_A = expect.stringMatching(/^New-ItemProperty .*-Name 'A' .*-Value 7 -Force$/);
  it('it broke off in the middle: the part that was changed has its Undo, and the answer says so', async () => { const s = setup(); const r = await s.go({ command: `${A}; ${NOPE}` }); expect(r.error).toMatchObject({ code: 'FAILED', message: expect.stringMatching(/part of it was changed/i) }); expect(steps(s.undo)).toEqual([expect.objectContaining({ kind: 'command', back: [BACK_A] })]); });
  it('nothing was changed: no Undo', async () => { const s = setup(); expect((await s.go({ command: NOPE })).error.message).not.toMatch(/part of it/); expect(s.undo.note).not.toHaveBeenCalled(); });
  it('his Stop or the time limit in the middle: the same', async () => {
    const hands = madeUp({ A: ['REG_DWORD', '0x7'] }); const real = hands.command.getMockImplementation(); hands.command.mockImplementation(async (c, o) => { const r = await real(c, o); if (/^Set-/.test(c)) throw new Error('stopped'); return r; });
    const s = setup(hands); await expect(s.go({ command: A })).rejects.toThrow('stopped'); expect(steps(s.undo)).toEqual([expect.objectContaining({ back: [BACK_A] })]);
  });
  it('two parts and only one that code knows: with his brain’s undo both are in it, without it the answer names what stays', async () => {
    const both = setup(); expect(await both.go({ command: `${A}; ${SCREEN}`, undo: 'powercfg /change monitor-timeout-ac 10' })).toMatchObject({ changed: true, canUndo: true }); expect(steps(both.undo)).toEqual([expect.objectContaining({ back: ['powercfg /change monitor-timeout-ac 10', BACK_A] })]);
    const one = setup(); const r = await one.go({ command: `${A}; ${SCREEN}` }); expect(r).toMatchObject({ changed: true, canUndo: false, onlyPartly: expect.stringMatching(/never turn off the screen/) }); expect(steps(one.undo)).toEqual([expect.objectContaining({ back: [BACK_A], stays: ['never turn off the screen when plugged in'] })]);
    const none = setup(); expect(await none.go({ command: SCREEN })).toMatchObject({ canUndo: false }); expect(none.undo.note).not.toHaveBeenCalled();
    const explorer = setup(); expect(await explorer.go({ command: `${A}; Stop-Process -Name explorer -Force` })).toMatchObject({ canUndo: true }); // (Windows starts it again by itself)
  });
  it('and Undo itself says what it could not put back', async () => {
    const ran = []; const undo = createUndo({ dir: path.join(base, 'undo'), command: async (c) => { ran.push(c); } }); const id = '3f0d9d0a-5f0e-4d43-9d3b-0a8d4d6c1f11';
    await undo.note({ id, steps: [{ kind: 'command', back: ['x'], stays: ['never turn off the screen when plugged in'] }] }); const r = await undo.undo(id);
    expect(ran).toEqual(['x']); expect(r.undone).toEqual(['a part of what I changed in Windows']); expect(r.failed).toEqual([{ rel: '“never turn off the screen when plugged in”', why: expect.stringMatching(/do not know how/) }]); expect(undo.info(id).state).toBe('undone');
  });
});

describe('windows-8: files that are in the bin already keep their Undo', () => {
  const LOOK = { sid: 'S-1-5-21-1', fixed: true, off: false, max: 0, size: 1e12 }; const files = Array.from({ length: 70 }, (_, k) => ({ path: path.join('Q:\\', 'made-up', `f${k}.txt`), size: 1 }));
  const bin = (second) => { let n = 0; return createBin({ exists: (p) => { const k = Number(/f(\d+)\.txt$/.exec(p)?.[1]); return k >= 60 || n === 0; }, find: async (_s, p) => `Q:\\$Recycle.Bin\\S-1-5-21-1\\$R${path.basename(p, '.txt').padEnd(6, 'x').slice(0, 6)}.txt`, run: async (_script, env) => { if (env.JARVIS_DRIVE) return LOOK; n += 1; if (n === 1) return { code: 0 }; return second(); } }); };
  it('the second batch ends with the time limit: 60 are gone, 10 are not', async () => { const r = await bin(() => { throw new Error('it took too long'); }).put(files); expect(r.gone).toHaveLength(60); expect(r.failed).toHaveLength(10); expect(r.failed[0].why).toMatch(/stopped|too long/); });
  it('nothing more is tried after that', async () => { let more = 0; await bin(() => { more += 1; throw new Error('stopped'); }).put([...files, ...Array.from({ length: 70 }, (_, k) => ({ path: `Q:\\made-up\\g${k}f${60 + k}.txt`, size: 1 }))]); expect(more).toBe(1); });
  it.runIf(win)('and the tool writes them down', async () => {
    const dir = path.join(base, 'del'); fs.mkdirSync(dir); const own = Array.from({ length: 3 }, (_, k) => path.join(dir, `a${k}.txt`)); for (const p of own) fs.writeFileSync(p, 'x');
    const undo = { note: vi.fn(async () => {}), all: () => [] }; const put = async (list) => ({ gone: list.slice(0, 2).map((f) => ({ path: f.path, kept: 'k' })), failed: [{ path: list[2].path, why: 'it was stopped' }] });
    const tool = createWindowsTools({ bin: { put }, undo, platform: 'win32' }).find((t) => t.name === 'delete_files'); const facts = await tool.facts({ paths: own }); const r = await tool.execute({ paths: own }, { runId: 'r', facts });
    expect(r).toMatchObject({ deleted: ['a0.txt', 'a1.txt'], notDeleted: [{ name: 'a2.txt', why: 'it was stopped' }] }); expect(undo.note.mock.calls[0][0].steps).toHaveLength(2);
  });
});

describe('windows-9: several buttons with one name', () => {
  const elements = [{ id: 1, role: 'Text', name: 'Holiday' }, { id: 2, role: 'Button', name: 'Delete' }, { id: 3, role: 'Text', name: 'Thesis' }, { id: 4, role: 'Button', name: 'Delete' }, { id: 5, role: 'Button', name: 'New' }];
  const hands = { onStop() {}, running: () => true, close() {}, ask: async (op) => (op === 'windows' ? [{ hwnd: 1, pid: 5, app: 'madeup', title: 'MadeUp', front: true }] : { title: 'MadeUp', elements, more: false, nameless: 0 }) };
  const [tool] = createAppTools({ hands, port: 3001, platform: 'win32' }).tools; const facts = (target) => tool.facts({ app: 'madeup', action: 'click', target }, { workspace: 'job' });
  it('by its name: which one, with the numbers and what stands before each', async () => { const f = await facts('Delete'); expect(f.code).toBe('WHICH_ONE'); expect(f.problem).toMatch(/2 Button "Delete" \(at "Holiday"\)/); expect(f.problem).toMatch(/4 Button "Delete" \(at "Thesis"\)/); expect((await facts('New')).element.id).toBe(5); });
  it('by its number: the question says which row it is', async () => {
    const f = await facts('4'); expect(f.element.id).toBe(4); const a = askAbout('del', { name: 'use_app', args: { app: 'madeup', action: 'click', target: '4' } }, { facts: f }); expect(a.question).toBe('Press “Delete” at “Thesis” in madeup?'); expect(countWords(a.question)).toBeLessThanOrEqual(12);
    const n = await facts('5'); expect(askAbout('del', { name: 'use_app', args: { app: 'madeup', action: 'click', target: '5' } }, { facts: n }).question).toBe('Press “New” in madeup?');
  });
});

describe('windows-10: a command that leaves a program in the background', () => {
  const dir = () => { const d = path.join(base, `p${Math.random().toString(36).slice(2, 8)}`); fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'child.mjs'), 'setTimeout(() => {}, 9000);');
    fs.writeFileSync(path.join(d, 'parent.mjs'), "import { spawn } from 'node:child_process'; console.log('hello'); const c = spawn(process.execPath, ['child.mjs'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true }); c.unref(); (await import('node:fs')).writeFileSync('pid', String(c.pid));"); return d; };
  const tidy = (d) => { process.kill(Number(fs.readFileSync(path.join(d, 'pid'), 'utf8'))); }; // the program in the background is this test's own
  const parent = { file: process.execPath, args: ['parent.mjs'] };
  it('the job goes on soon after the command itself has ended, and says that something still runs', async () => { const d = dir(); const t = Date.now(); const r = await runProgram(parent, d, { timeoutMs: 20000 }); const ms = Date.now() - t; tidy(d); expect(ms).toBeLessThan(6000); expect(r).toMatchObject({ exitCode: 0, output: 'hello', timedOut: false, stillRuns: true }); }, 20000);
  it('his Stop ends the waiting', async () => { const c = new AbortController(); setTimeout(() => c.abort(new Error('stopped')), 700); const d = dir(); const t = Date.now(); await expect(runProgram(parent, d, { signal: c.signal })).rejects.toThrow(); const ms = Date.now() - t; tidy(d); expect(ms).toBeLessThan(4500); }, 20000);
  it('an ordinary command: nothing runs on', async () => { const d = dir(); fs.writeFileSync(path.join(d, 'a.mjs'), "console.log('x')"); const r = await runProgram({ file: process.execPath, args: ['a.mjs'] }, d); expect(r).toMatchObject({ exitCode: 0, output: 'x' }); expect(r.stillRuns).toBeFalsy(); });
});

describe('windows-11: installed means the version he said yes to', () => {
  const table = (version) => `Name      Id        Version\r\n---------------------------\r\nMadeUp    Made.Up   ${version}\r\n`; const facts = { id: 'Made.Up', name: 'MadeUp', version: '2.0' };
  const go = async (code, version, said = '') => { const programs = createPrograms({ winget: async (args) => (args[0] === 'install' ? { code, out: said } : { code: version ? 0 : 1, out: version ? table(version) : 'No installed package found' }) }); return createWindowsTools({ programs, platform: 'win32' }).find((t) => t.name === 'install_program').execute({ name: 'MadeUp' }, { facts }); };
  it('it failed and the old one is still there', async () => { const r = await go(2316632067, '1.0', 'Installer failed with exit code: 1602'); expect(r.error).toMatchObject({ code: 'NOT_INSTALLED', message: expect.stringMatching(/1\.0 is still there.*2\.0 was not installed.*1602/) }); });
  it('it worked, or that very version was there already', async () => { expect(await go(0, '2.0')).toMatchObject({ installed: 'MadeUp', version: '2.0' }); expect(await go(2316632107, '2.0', 'No newer version')).toMatchObject({ installed: 'MadeUp', version: '2.0' }); expect(await go(0, '2.0.1')).toMatchObject({ installed: 'MadeUp', version: '2.0.1' }); });
  it('it failed and nothing is there', async () => { expect((await go(1, null, 'No')).error).toMatchObject({ code: 'NOT_INSTALLED', message: expect.stringMatching(/^MadeUp is not installed/) }); });
});

describe('windows-12: a shutdown closes programs without asking', () => {
  const details = (action, at) => askAbout('pow', { name: 'power', args: { action, at } }, {}).details ?? '';
  it('the card says so, for a shutdown and a restart only', () => { expect(details('shutdown', '23:30')).toMatch(/closed without asking.*save your work first/i); expect(details('restart')).toMatch(/closed without asking/i); expect(details('sleep')).toBe(''); });
  it('and so does the answer', async () => { const levels = createLevels({ run: async () => ({ ok: true }) }); expect((await levels.power('shutdown', null)).note).toMatch(/without asking/); });
});
