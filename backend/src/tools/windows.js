// MASTER I 3.6: hands on Windows itself. Deleting goes to the Recycle Bin, a change of Windows needs his yes and is written down with the way back, looking is free.
import path from 'node:path';
import { z } from 'zod';
import { listFiles } from '../files/copy.js';
import { realPlace } from '../files/place.js';
import { simpleCommands } from '../permissions/commands.js';
import { createBin } from '../windows/bin.js';
import { describe, wayBack } from '../windows/change.js';
import { createLevels } from '../windows/levels.js';
import { createPrograms } from '../windows/programs.js';
import { createCommands } from '../windows/run.js';
import { defineTool, errorResult } from './registry.js';

const MOST = 500; // files on one card that he can still look through
const INSTEAD = { del: 'Use delete_files: it goes to the Recycle Bin.', inst: 'Use install_program or remove_program.', pow: 'Use the tool power.', dl: 'Use the tool download.', any: 'Do not write files with a command. Use write_file and save_to.', web: 'Use the browser tools.', clip: 'Use clipboard_read.' };
const ADMIN = /access(?: to .{1,200})? (?:is |was )?denied|requires elevation|administrator|not have (?:sufficient|enough) (?:privileges|rights)/i;

export function createWindowsTools({ lock = () => null, closed = () => null, undo = null, bin = createBin(), command = createCommands(), levels = createLevels(), programs = createPrograms(), platform = process.platform } = {}) {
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
          const at = realPlace(raw, { lock, write: true });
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

  const look = defineTool({
    name: 'look_at_windows',
    description: 'Look something up on this PC with a PowerShell command that only reads: processes, disks, settings, services, event log, network state. Example: Get-Process | Sort-Object WS -Descending | Select-Object -First 5 Name, WS. Commands that change anything are refused here.',
    inputSchema: z.object({ command: z.string().min(2).max(2000) }).strict(),
    readOnly: true, risk: 'medium',
    facts: async (args) => { const { commands } = simpleCommands(args.command, { windows: true }); return { folders: commands.flatMap((c) => c.words.slice(1)).filter((w) => /^[a-z]:[\\/]/i.test(w)).map((w) => path.win32.resolve(w)) }; },
    precheck: async (args) => (describe(args.command).looks ? null : errorResult('CHANGES', 'This command does more than look, or it cannot be read for sure. Use simple Get-… commands here, and change_windows for a change.')),
    execute: async (args, ctx) => {
      if (!describe(args.command).looks) return errorResult('CHANGES', 'This command does more than look, or it cannot be read for sure. Use simple Get-… commands here, and change_windows for a change.');
      const r = await command(args.command, { signal: ctx.signal });
      if (!r.ok && !r.out) return errorResult('FAILED', r.errors.join(' '));
      return { output: r.out || '(nothing)', ...(r.more ? { cut: 'only the beginning is shown' } : {}), ...(r.errors.length ? { errors: r.errors } : {}) };
    },
  });

  const wrong = (text) => {
    const d = describe(text);
    if (d.unreadable) return errorResult('UNREADABLE', 'This command cannot be read for sure. Write it plainly: one or two PowerShell commands, no variables that hold commands, no code in text.');
    if (d.looks) return errorResult('ONLY_LOOKS', 'This only looks. Use look_at_windows.');
    const other = d.lines.find((l) => l !== 'win' && l !== 'pc');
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
      let back = await wayBack(args.command, (c) => command(c, { signal: ctx.signal })).catch(() => []);
      if (!back.length && args.undo && !wrong(args.undo) && !closed(args.undo)) back = [args.undo];
      const r = await command(args.command, { signal: ctx.signal, timeoutMs: 120000, max: 1500 });
      if (!r.ok) return errorResult(ADMIN.test(r.errors.join(' ')) ? 'NEEDS_ADMIN' : 'FAILED', ADMIN.test(r.errors.join(' ')) ? 'Windows wants admin rights for this. That is for him to do himself: tell him where to click.' : r.errors.join(' ').slice(0, 600));
      if (back.length) await note(ctx, [{ kind: 'command', back }]);
      return { changed: true, what: describe(args.command).say ?? 'the command ran', canUndo: back.length > 0, ...(r.out ? { output: r.out } : {}) };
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
      const r = await programs.install(f.id, { signal: ctx.signal });
      return r.ok ? { installed: f.name, id: f.id, version: f.version } : errorResult('NOT_INSTALLED', `${f.name} is not installed: ${r.said || `code ${r.code}`}`);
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
  return [deleteFiles, look, change, power, setLevel, install, remove];
}
