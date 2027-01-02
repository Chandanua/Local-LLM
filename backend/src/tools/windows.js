// MASTER I 3.6: hands on Windows itself. Deleting goes to the Recycle Bin, a change of Windows needs his yes and is written down with the way back, looking is free.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { listFiles } from '../files/copy.js';
import { hisPlace } from '../files/his-place.js';
import { createBin } from '../windows/bin.js';
import { describe, wayBack } from '../windows/change.js';
import { createLevels } from '../windows/levels.js';
import { readLook } from '../windows/look.js';
import { createOffice, kindOfFile } from '../windows/office.js';
import { createPrograms } from '../windows/programs.js';
import { fromOutside, parseRun, programOfRun, runProgram } from '../windows/projects.js';
import { createCommands } from '../windows/run.js';
import { defineTool, errorResult } from './registry.js';
import { relativeTo, resolveInWorkspace } from './workspace.js';

const MOST = 500; // files on one card that he can still look through
const INSTEAD = { pc: 'Files are read with look_in_folder and work_on.', del: 'Use delete_files: it goes to the Recycle Bin.', inst: 'Use install_program or remove_program.', pow: 'Use the tool power.', dl: 'Use the tool download.', any: 'Do not write files with a command. Use write_file and save_to.', web: 'Use the browser tools.', clip: 'Use clipboard_read.' };
const ADMIN = /access(?: to .{1,200})? (?:is |was )?denied|requires elevation|administrator|not have (?:sufficient|enough) (?:privileges|rights)/i;

export function createWindowsTools({ lock = () => null, knownFolders = null, closed = () => null, undo = null, bin = createBin(), command = createCommands(), levels = createLevels(), programs = createPrograms(), toPdf = createOffice(), runs = runProgram, mayEdit = () => false, ownCode = [], copied = async () => false, platform = process.platform } = {}) {
  if (platform !== 'win32') return [];
  const note = (ctx, steps) => (undo && ctx.runId ? undo.note({ id: ctx.runId, title: ctx.wish ?? '', chatId: ctx.chatId ?? null, steps }) : null);

  const deleteFiles = defineTool({
    name: 'delete_files',
    description: 'Move files or folders of his PC to the Recycle Bin (full paths, from look_in_folder). He is asked once with the whole list, so give all of them in one call.',
    inputSchema: z.object({ paths: z.array(z.string().min(3).max(1000)).min(1).max(MOST) }).strict(),
    readOnly: false, risk: 'high',
    facts: async ({ paths }) => {
      const files = []; const names = []; let count = 0; let size = 0;
      for (const raw of [...new Set(paths)]) {
        try {
          const at = await hisPlace(raw, { knownFolders, lock, write: true });
          if (files.some((f) => at.path === f.path || at.path.toLowerCase().startsWith(`${f.path.toLowerCase()}\\`))) continue;
          if (!at.isFolder) { files.push({ path: at.path, size: at.stat.size }); count += 1; size += at.stat.size; names.push(at.path); continue; }
          const { files: inIt, more } = await listFiles(at.path, { untilMs: 8000, all: true });
          if (more) return { problem: { code: 'TOO_MANY', message: `${at.path} is too big to count. Take a smaller part of it.` } };
          const bytes = inIt.reduce((n, f) => n + f.size, 0); files.push({ path: at.path, size: bytes }); count += Math.max(1, inIt.length); size += bytes; names.push(`${at.path}\\ (folder with ${inIt.length} files)`);
        } catch (err) { return { problem: { code: err.code ?? 'NOT_FOUND', message: `${raw}: ${err.message}` } }; }
      }
      return { files, count, size, names, folders: [...new Set(files.map((f) => path.dirname(f.path)))] };
    },
    precheck: async (args) => { const f = await deleteFiles.facts(args); return f.problem ? errorResult(f.problem.code, f.problem.message) : null; },
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.files) return errorResult(f.problem?.code ?? 'NOT_FOUND', f.problem?.message ?? 'nothing to delete');
      const { gone, failed } = await bin.put(f.files, { signal: ctx.signal });
      const kept = gone.filter((g) => g.kept);
      if (kept.length) await note(ctx, kept.map((g) => ({ kind: 'bin', root: path.dirname(g.path), rel: path.basename(g.path), kept: g.kept })));
      if (!gone.length) return errorResult('NOT_DELETED', failed.map((x) => `${path.basename(x.path)}: ${x.why}`).slice(0, 5).join('; ') || 'nothing was deleted');
      return { deleted: gone.map((g) => path.basename(g.path)), where: 'Recycle Bin', ...(failed.length ? { notDeleted: failed.slice(0, 20).map((x) => ({ name: path.basename(x.path), why: x.why })) } : {}) };
    },
  });

  const noLook = ({ command: text }, ctx) => { const r = readLook(text, { wish: ctx?.wish }); return r.ok ? null : errorResult('CHANGES', `This is not only looking: ${r.why}. ${r.files ? 'For files and folders use look_in_folder and work_on.' : 'Use simple Get-… commands here, and change_windows for a change.'}`); };
  const look = defineTool({
    name: 'look_at_windows',
    description: 'Look something up on this PC with simple PowerShell commands that only read, joined with |: processes, disks, battery, services, network, event log, settings. Example: Get-Process | Sort-Object WS -Descending | Select-Object -First 5 Name, WS. No $variables of your own and no files here (look_in_folder is for files).',
    inputSchema: z.object({ command: z.string().min(2).max(2000) }).strict(),
    readOnly: true, risk: 'medium',
    online: (args) => readLook(args?.command).reaches, factsOnline: false,
    precheck: async (args, ctx) => noLook(args, ctx),
    execute: async (args, ctx) => {
      const not = noLook(args, ctx); if (not) return not;
      const r = await command(args.command, { signal: ctx.signal });
      if (!r.ok && !r.out) return errorResult('FAILED', r.errors.join(' '));
      return { output: r.out || '(nothing)', ...(r.more ? { cut: 'only the beginning is shown' } : {}), ...(r.errors.length ? { errors: r.errors } : {}) };
    },
  });

  const wrong = (text) => {
    const d = describe(text);
    if (d.unreadable) return errorResult('UNREADABLE', 'This command cannot be read for sure. Write it plainly: one or two PowerShell commands, no variables that hold commands, no code in text.');
    if (d.looks) return errorResult('ONLY_LOOKS', 'This only looks. Use look_at_windows.');
    const other = d.lines.find((l) => l !== 'win'); // also his files: what they say would come back as the answer of a change
    return other ? errorResult('OTHER_TOOL', INSTEAD[other] ?? 'This is not a change of Windows. Use the tool made for it.') : null;
  };
  const change = defineTool({
    name: 'change_windows',
    description: 'Change a setting of Windows with one short PowerShell command (for example Set-ItemProperty on HKCU, powercfg, Stop-Process, Set-Service). He is asked first. Give undo: the command that puts it back, or leave it out if there is none. Look first with look_at_windows how it is now.',
    inputSchema: z.object({ command: z.string().min(2).max(2000), undo: z.string().max(2000).nullish() }).strict(),
    readOnly: false, risk: 'high',
    facts: async (args) => ({ say: describe(args.command).say }),
    precheck: async (args) => wrong(args.command) ?? (args.undo && wrong(args.undo) ? errorResult('BAD_UNDO', 'The command for undo is not a plain change of Windows. Leave it out or write it plainly.') : null),
    execute: async (args, ctx) => {
      const no = wrong(args.command); if (no) return no;
      const what = describe(args.command).say ?? 'the command ran';
      const { back, stays } = await wayBack(args.command, (c) => command(c, { signal: ctx.signal })).catch(() => ({ back: [], stays: [what] }));
      ctx.signal?.throwIfAborted();
      // It broke off (an error, the time limit, his Stop): what is different by then gets its Undo all the same.
      const half = async () => {
        const now = back.length ? await wayBack(args.command, (c) => command(c, { timeoutMs: 20000 })).catch(() => null) : null; const moved = back.filter((c) => !now?.back.includes(c));
        if (moved.length) await note(ctx, [{ kind: 'command', back: moved }]);
        return moved.length > 0;
      };
      let r; try { r = await command(args.command, { signal: ctx.signal, timeoutMs: 120000, max: 1500 }); } catch (err) { await half(); throw err; }
      if (!r.ok) {
        const admin = ADMIN.test(r.errors.join(' ')); const part = await half() ? ' A part of it was changed before that; his Undo puts it back.' : '';
        return errorResult(admin ? 'NEEDS_ADMIN' : 'FAILED', `${admin ? 'Windows wants admin rights for this. That is for him to do himself: tell him where to click.' : r.errors.join(' ').slice(0, 600)}${part}`);
      }
      // What code cannot look up is put back by the command the brain gave for it; what code knows for sure comes after that and wins.
      const whole = stays.length && args.undo && !wrong(args.undo) && !closed(args.undo) ? { back: [args.undo, ...back] } : { back, ...(stays.length ? { stays } : {}) };
      if (whole.back.length) await note(ctx, [{ kind: 'command', ...whole }]);
      // what it printed is not given back: a brain on the internet may see the answer of a change, and never what a look shows
      return { changed: true, what, canUndo: whole.back.length > 0 && !whole.stays, ...(whole.back.length && whole.stays ? { onlyPartly: `Undo does not put this back: ${whole.stays.join('; ')}` } : {}) };
    },
  });

  const power = defineTool({
    name: 'power',
    description: 'Shut down, restart, put to sleep or lock this PC, now or at a time (24 h, "23:30"). cancel stops a planned shutdown.',
    inputSchema: z.object({ action: z.enum(['shutdown', 'restart', 'sleep', 'lock', 'cancel']), at: z.string().regex(/^(?:[01]?\d|2[0-3]):[0-5]\d$/).nullish() }).strict(),
    readOnly: false, risk: 'high',
    precheck: async ({ action, at }) => (at && !['shutdown', 'restart'].includes(action) ? errorResult('NOT_AT_A_TIME', 'Only shutdown and restart can be planned for a time.') : null),
    execute: async ({ action, at }, ctx) => (at && !['shutdown', 'restart'].includes(action) ? errorResult('NOT_AT_A_TIME', 'Only shutdown and restart can be planned for a time.') : levels.power(action, at ?? null, { signal: ctx.signal })),
  });

  const setLevel = defineTool({
    name: 'set_level',
    description: 'Set the volume (0 to 100), mute, or the screen brightness (0 to 100). Without any value it only tells how they are now, and the battery.',
    inputSchema: z.object({ volume: z.number().int().min(0).max(100).nullish(), mute: z.boolean().nullish(), brightness: z.number().int().min(0).max(100).nullish() }).strict(),
    readOnly: false, risk: 'low',
    execute: async ({ volume, mute, brightness }, ctx) => {
      const o = { signal: ctx.signal }; const out = {}; const ask = volume == null && mute == null && brightness == null;
      if (ask || volume != null || mute != null) { const r = await levels.sound({ volume: volume ?? undefined, mute: mute ?? undefined }, o); Object.assign(out, { volume: r.volume, muted: r.muted }); if (volume != null && Math.abs(r.volume - volume) > 2) return errorResult('NOT_SET', `the volume is ${r.volume}, not ${volume}`); }
      if (ask || brightness != null) { const r = await levels.brightness(brightness ?? undefined, o).catch((err) => { if (ask) return null; throw err; }); if (r) out.brightness = r.brightness; if (brightness != null && Math.abs(r.brightness - brightness) > 5) return errorResult('NOT_SET', `the brightness is ${r.brightness}, not ${brightness}`); }
      if (ask) { const b = await levels.battery(o).catch(() => null); if (b?.there) Object.assign(out, { battery: b.percent, charging: b.charging, ...(b.minutes && !b.charging ? { minutesLeft: b.minutes } : {}) }); }
      return { ...out, ...(ask ? {} : { set: true }) };
    },
  });

  const about = (p) => [p.name, `Id: ${p.id}`, `Version: ${p.version}`, p.publisher && `Publisher: ${p.publisher}`, p.licence && `Licence: ${p.licence}${p.licenceUrl ? ` (${p.licenceUrl})` : ''}`, p.home && `Page: ${p.home}`, 'Your yes also accepts its licence. If Windows asks for admin rights, that click is yours.'].filter(Boolean).join('\n');
  const problemOf = (f) => (f?.problem ? errorResult('WHICH_ONE', f.problem, f.offers?.length ? { choose: f.offers } : {}) : null);
  const install = defineTool({
    name: 'install_program',
    description: 'Install a program on this PC from the Windows program list (winget), by its exact name or id. He is asked first.',
    inputSchema: z.object({ name: z.string().min(2).max(100) }).strict(),
    readOnly: false, risk: 'high', online: true,
    facts: async ({ name }) => { const p = await programs.find(name); return p.problem ? p : { ...p, details: about(p) }; },
    precheck: async ({ name }) => problemOf(await programs.find(name)),
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; const no = problemOf(f); if (no || !f.id) return no ?? errorResult('NOT_FOUND', 'no such program');
      const r = await programs.install(f.id, { signal: ctx.signal, version: f.version }); const why = r.said || `code ${r.code}`;
      return r.ok ? { installed: f.name, id: f.id, version: r.there ?? f.version } : errorResult('NOT_INSTALLED', r.there ? `${f.name} ${r.there} is still there as before; version ${f.version} was not installed: ${why}` : `${f.name} is not installed: ${why}`);
    },
  });
  const remove = defineTool({
    name: 'remove_program',
    description: 'Remove an installed program from this PC, by its exact name. He is asked first.',
    inputSchema: z.object({ name: z.string().min(2).max(100) }).strict(),
    readOnly: false, risk: 'high',
    facts: async ({ name }) => { const p = await programs.installed(name); return p.problem ? p : { ...p, details: `${p.name}\nId: ${p.id}\nVersion: ${p.version}` }; },
    precheck: async ({ name }) => problemOf(await programs.installed(name)),
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; const no = problemOf(f); if (no || !f.id) return no ?? errorResult('NOT_FOUND', 'no such program');
      const r = await programs.remove(f.id, { signal: ctx.signal });
      return r.ok ? { uninstalled: f.name, id: f.id } : errorResult('NOT_REMOVED', `${f.name} is still there: ${r.said || `code ${r.code}`}`);
    },
  });
  const pdf = defineTool({
    name: 'to_pdf',
    description: 'Turn a Word, Excel or PowerPoint file of your work folder into a PDF next to it, with the Office he has installed.',
    inputSchema: z.object({ path: z.string().min(1).max(400).describe('The file in your work folder, for example "letter.docx"') }).strict(),
    pathArgs: ['path'], readOnly: false, risk: 'low',
    precheck: async ({ path: p }) => (kindOfFile(p) ? null : errorResult('NOT_OFFICE', 'Only Word, Excel and PowerPoint files can be turned into a PDF with this.')),
    execute: async ({ path: p }, ctx) => {
      if (!kindOfFile(p)) return errorResult('NOT_OFFICE', 'Only Word, Excel and PowerPoint files can be turned into a PDF with this.');
      const from = resolveInWorkspace(ctx.workspace, p); if (!fs.statSync(from, { throwIfNoEntry: false })?.isFile()) return errorResult('NOT_FOUND', `there is no file ${p} in the work folder`);
      const stem = from.slice(0, -path.extname(from).length); let to = `${stem}.pdf`; for (let n = 2; fs.existsSync(to) && n < 100; n += 1) to = `${stem} (${n}).pdf`;
      const r = await toPdf(from, to, { signal: ctx.signal }); if (!r.ok) return errorResult('NO_PDF', `No PDF was made: ${r.why}`);
      const rel = relativeTo(ctx.workspace, to); return { made: rel, changedFiles: [rel] };
    },
  });

  // His own projects, on Windows itself. What Jarvis changed there is run after one question per job: he wrote it, not the owner.
  const project = async ({ path: raw, run }, ctx) => {
    const r = parseRun(run); if (r.problem) return { problem: r.problem, code: 'NOT_THIS_COMMAND' };
    let at; try { at = await hisPlace(raw, { knownFolders, lock, write: true }); } catch (err) { return { problem: err.message, code: err.code ?? 'NOT_FOUND' }; }
    if (!at.isFolder) return { problem: 'Give the folder of the project.', code: 'NOT_A_FOLDER' };
    const inBox = 'Use work_on and run it with run_shell in the box.';
    if (!mayEdit(at.path)) return { problem: `He has not opened this folder for editing (“+”, Work in a folder, Read and edit). ${inBox}`, code: 'NOT_OPENED' };
    if (ownCode.some((d) => !path.relative(d.toLowerCase(), at.path.toLowerCase()).startsWith('..'))) return { problem: 'Jarvis never runs his own program from here.', code: 'OWN_CODE' };
    const why = fromOutside(at.path, { mine: ownCode }); if (why) return { problem: `This project runs only in the box: ${why}. ${inBox}`, code: 'ONLY_IN_THE_BOX' };
    if (r.kind === 'npm') { let pack; try { pack = JSON.parse(fs.readFileSync(path.join(at.path, 'package.json'), 'utf8')); } catch { return { problem: 'There is no readable package.json in this folder.', code: 'NOT_FOUND' }; } if (r.script && typeof pack.scripts?.[r.script] !== 'string') return { problem: `package.json has no script “${r.script}”. It has: ${Object.keys(pack.scripts ?? {}).slice(0, 20).join(', ') || 'none'}.`, code: 'NO_SCRIPT' }; } else if (!fs.statSync(path.join(at.path, r.file), { throwIfNoEntry: false })?.isFile()) return { problem: `There is no file ${r.file} in this folder.`, code: 'NOT_FOUND' };
    if (await copied(ctx?.workspace, at.path)) return { problem: 'You changed this project in your copy, and his folder does not have that yet. Test the copy with run_shell.', code: 'CHANGED_COPY' };
    const program = programOfRun(r, at.path); if (!program) return { problem: `${r.kind === 'npm' ? 'Node' : 'Python'} is not installed on this PC.`, code: 'NOT_INSTALLED' };
    const low = at.path.toLowerCase(); const touched = undo?.all().some((u) => u.state === 'done' && u.roots.some((d) => { const x = d.toLowerCase(); return x === low || x.startsWith(`${low}\\`) || low.startsWith(`${x}\\`); }));
    return { dir: at.path, folders: [at.path], program, say: `run “${String(run).trim().split(/\s+/).slice(0, 4).join(' ')}” in ${path.basename(at.path).slice(0, 40)}, outside my safe box`, ...(touched ? { mustAsk: true } : {}) };
  };
  const runInProject = defineTool({
    name: 'run_in_project',
    description: 'Run a command of his own project on Windows itself, in a folder he opened for editing: npm install, npm test, npm run <script>, or py <file>. For everything else, and for your changed copy, use run_shell.',
    inputSchema: z.object({ path: z.string().min(3).max(1000).describe('The full path of the project folder'), run: z.string().min(2).max(300).describe('npm install, npm test, npm run build, py main.py') }).strict(),
    readOnly: false, risk: 'high', online: (args) => parseRun(args?.run).net === true, factsOnline: false,
    facts: project,
    precheck: async (args, ctx) => { const f = await project(args, ctx); return f.problem ? errorResult(f.code, f.problem) : null; },
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.program) return errorResult(f.code ?? 'NOT_FOUND', f.problem ?? 'nothing to run');
      const r = await runs(f.program, f.dir, { signal: ctx.signal });
      return { exitCode: r.exitCode, ...(r.timedOut ? { stopped: 'it was still running after 5 minutes' } : {}), ...(r.stillRuns ? { stillRuns: 'a program that it started runs on in the background on his PC' } : {}), output: r.output || '(nothing)', ...(r.more ? { cut: 'only the end is shown' } : {}) };
    },
  });

  return [deleteFiles, look, change, power, setLevel, install, remove, pdf, runInProject];
}
