// MASTER I 3.5: his own folders. look_in_folder lists any folder of the PC, work_on brings a private copy of a folder or file into the job's work folder. When the
// job is finished, code (never the model) brings back what was changed: change_file, or offer_branch for Jarvis's own source. All four pass the same gate.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { asBranch } from '../files/branch.js';
import { copyOne, listFiles, makeCopy, sha, whatChanged } from '../files/copy.js';
import { kindNamed, kindOf } from '../files/kinds.js';
import { hisPlace } from '../files/his-place.js';
import { insidePlace, PlaceError } from '../files/place.js';
import { sameFiles } from '../files/same.js';
import { isSecretPath } from '../permissions/secret-names.js';
import { placeWord } from '../sandbox/known-folders.js';
import { defineTool, errorResult } from './registry.js';
import { resolveInWorkspace } from './workspace.js';

const ROWS = 60;
const NEW_NAME = /\brenam\w*\b|\b(?:give|gave)\b[^.]{0,60}\bname\b|\bchange the (?:file ?)?name\b/i; // he wants another name for his file
const inside = (root, p) => { const r = path.relative(root, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const day = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', ' '); // his own clock
const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`);
const matcher = (find) => { const t = String(find ?? '').trim().toLowerCase(); if (!t) return () => true; const kind = kindNamed(t); if (kind) return (n) => kindOf(n) === kind || n.toLowerCase().includes(t); if (!/[*?]/.test(t)) return (n) => n.toLowerCase().includes(t); const parts = t.split(/([*?])/).map((p) => (p === '*' ? '.*' : p === '?' ? '.' : p.replace(/[^\p{L}\p{N}]/gu, '\\$&'))); const r = new RegExp(`^${parts.join('')}$`, 'isu'); return (n) => r.test(n.toLowerCase()); };
// Copies of a job, by its work folder. root: his folder; dir: the copy; only: the files when he named files and not a folder.
export function createFolders({ lock = () => null, knownFolders, undo, ownCode = [], chosen = () => false, limits }) {
  const jobs = new Map();
  const of = (workspace) => jobs.get(workspace) ?? [];
  const isOwn = (p) => ownCode.some((d) => inside(d.toLowerCase(), p.toLowerCase()));
  // ".", "sub", "sub/report.pdf" or the folder's own name: a place in the job's work folder. -> { path, isFolder, stat, rel }
  const placeInJob = (raw, root) => {
    let rel = raw.replace(/\\/g, '/').replace(/^(?:\.\/)+|\/+$/g, '').replace(/^\.$/, ''); const own = path.basename(root);
    if ((rel === own || rel.startsWith(`${own}/`)) && !fs.existsSync(path.join(root, own))) rel = rel.slice(own.length + 1);
    const at = rel ? insidePlace(root, rel) : root;
    const closed = lock(at, { write: false }); if (closed) throw new PlaceError('LOCKED', closed.reason);
    let stat; try { stat = fs.lstatSync(at); } catch { throw new PlaceError('NOT_HERE', `"${raw}" is not in your work folder. His folders are desktop, documents and downloads (like "downloads/list.csv"), or give a full path like E:\\Photos.`); }
    return { path: at, isFolder: stat.isDirectory(), stat };
  };
  const placeOf = async (raw, workspace) => {
    const text = String(raw ?? '').trim(); const word = placeWord(text); const root = workspace ? fs.realpathSync.native(workspace) : null;
    const his = () => hisPlace(raw, { knownFolders, lock }); let at;
    if (word || !root || !text || /^(?:[a-z]:|[\\/])/i.test(text)) at = await his();
    else try { at = placeInJob(text, root); } catch (err) { if (err.code !== 'NOT_HERE') throw err; at = await his().catch((e) => { throw e.code === 'NOT_FOUND' ? new PlaceError('NOT_FOUND', err.message) : e; }); } // (not in the work folder: "downloads/list.csv" is his)
    return root && inside(root.toLowerCase(), at.path.toLowerCase()) ? { ...at, own: path.relative(root, at.path).split(path.sep).join('/') || '.' } : at;
  };
  const failed = (err) => errorResult(err.code ?? 'NOT_FOUND', err.message);
  const factsOf = async (args, ctx) => { try { const at = await placeOf(args.path, ctx?.workspace); if (at.own) return { real: at.path, isFolder: at.isFolder, own: at.own }; return { real: at.path, isFolder: at.isFolder, chosen: chosen(at.path), folders: [at.isFolder ? at.path : path.dirname(at.path)] }; } catch (err) { return { problem: { code: err.code, message: err.message } }; } };
  const changesOf = async (c) => {
    return whatChanged(c.dir, c.base, c.only, { renames: c.renames });
  };

  const look = defineTool({
    name: 'look_in_folder',
    description: 'List files of any folder on his PC (full path like E:\\Photos, or desktop, documents, downloads). Give find to get only names with that text, a pattern (*.pdf) or a kind (photos, videos), deep to look in subfolders too, order size or date for the biggest or newest first, same to get the files with the same content (duplicates). It returns counts and sizes. To read or change a file, use work_on.',
    inputSchema: z.object({ path: z.string().min(1).max(1000), find: z.string().max(100).nullish(), deep: z.boolean().nullish(), order: z.enum(['name', 'size', 'date']).nullish(), same: z.boolean().nullish() }),
    readOnly: true, risk: 'medium', facts: factsOf,
    execute: async ({ find, deep, order, same }, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem) return failed(f.problem);
      if (!f.isFolder) { const s = fs.statSync(f.real); return { file: f.real, size: size(s.size), changed: day(s.mtimeMs), hint: 'Use work_on with this path to read or change it.' }; }
      const fits = matcher(find); let files; let more = false; let folders = [];
      if (deep || same) ({ files, more } = await listFiles(f.real, { untilMs: 8000 }));
      else {
        const entries = await fs.promises.readdir(f.real, { withFileTypes: true });
        folders = entries.filter((e) => e.isDirectory() && fits(e.name) && !lock(path.join(f.real, e.name))).map((e) => e.name);
        files = (await Promise.all(entries.filter((e) => e.isFile()).map(async (e) => { try { const s = await fs.promises.lstat(path.join(f.real, e.name)); return { rel: e.name, size: s.size, mtimeMs: s.mtimeMs }; } catch { return null; } }))).filter(Boolean);
      }
      files = files.filter((x) => fits(path.posix.basename(x.rel)));
      const alike = same ? await sameFiles(f.real, files.filter((x) => !isSecretPath(x.rel) && !lock(path.join(f.real, x.rel))), { signal: ctx.signal }) : null;
      files.sort(order === 'size' ? (a, b) => b.size - a.size : order === 'date' ? (a, b) => b.mtimeMs - a.mtimeMs : (a, b) => a.rel.localeCompare(b.rel));
      return { folder: f.real, fileCount: files.length, ...(deep || same ? { directly: files.filter((x) => !x.rel.includes('/')).length } : {}), totalSize: size(files.reduce((n, x) => n + x.size, 0)), ...(folders.length ? { folders: folders.slice(0, ROWS), folderCount: folders.length } : {}), files: files.slice(0, ROWS).map((x) => ({ name: x.rel, size: size(x.size), changed: day(x.mtimeMs) })), ...(files.length > ROWS ? { note: `only the first ${ROWS} are listed; the counts are for all` } : {}),
        ...(alike ? { same: alike.groups.slice(0, 40).map((g) => ({ size: size(g[0].size), files: g.map((x) => x.rel).sort((a, b) => a.localeCompare(b)).slice(0, 20) })), sameGroups: alike.groups.length, sameWaste: size(alike.groups.reduce((n, g) => n + g[0].size * (g.length - 1), 0)), ...(alike.left ? { notCompared: `${alike.left} files (only online, or open in another program)` } : {}), ...(alike.more ? { sameNote: 'there was no time to compare all of them' } : {}) } : {}), ...(more ? { incomplete: 'the folder is very big, not everything was looked at' } : {}) };
    },
  });

  const workOn = defineTool({
    name: 'work_on',
    description: 'Get a private copy of one of his folders or files (full path) into your work folder, to read or change it there. What you change in the copy goes back to his folder by itself when you finish; he can undo it.',
    inputSchema: z.object({ path: z.string().min(1).max(1000) }),
    readOnly: true, risk: 'medium', facts: factsOf,
    execute: async (_args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem) return failed(f.problem);
      if (f.own) return { here: f.own, note: 'It is already in your work folder: read or change it right there.' };
      const list = of(ctx.workspace); const root = f.isFolder ? f.real : path.dirname(f.real);
      const around = f.isFolder ? null : list.find((c) => !c.only && inside(c.root.toLowerCase(), f.real.toLowerCase())); const there = around && path.join(around.dir, path.relative(around.root, f.real));
      if (there && fs.existsSync(there)) return { here: `${around.name}/${path.relative(around.root, f.real).split(path.sep).join('/')}`, note: 'You already have it, in your copy of that folder.' };
      const had = list.find((c) => (f.isFolder ? !c.only && c.root === root : c.only?.includes(path.basename(f.real)) && c.root === root));
      if (had) return { here: had.name, note: 'You already have this copy.' };
      if (!f.isFolder && isSecretPath(path.basename(f.real))) return errorResult('SECRET_FILE', `${path.basename(f.real)} may hold secrets and is never read`);
      if (/^[a-z]:\\?$/i.test(root) && f.isFolder) return errorResult('TOO_BIG', 'A whole drive cannot be copied. Use look_in_folder, then work_on for the folder or file you need.');
      let name = path.basename(f.real).replace(/[^\p{L}\p{N}._()-]+/gu, '_');
      let dir = ctx.workspace;
      if (f.isFolder) { for (let n = 2; fs.existsSync(path.join(ctx.workspace, name)); n += 1) name = `${path.basename(root).replace(/[^\p{L}\p{N}._()-]+/gu, '_')}_${n}`; dir = path.join(ctx.workspace, name); } else {
        name = path.basename(f.real);
        if (fs.existsSync(path.join(dir, name))) { dir = path.join(ctx.workspace, `copy_${list.length + 1}`); name = `copy_${list.length + 1}/${name}`; }
      }
      const { base, left } = await makeCopy(root, dir, { wish: ctx.wish ?? '', only: f.isFolder ? null : [path.basename(f.real)], lock, ...(limits ? { limits } : {}) });
      if (!f.isFolder && !base.size) return errorResult('NOT_READ', `${name} could not be read (too big, or open in another program)`);
      list.push({ root, dir, name, only: f.isFolder ? null : [path.basename(f.real)], base, own: isOwn(root), him: f.real, renames: NEW_NAME.test(ctx.wish ?? '') }); jobs.set(ctx.workspace, list);
      if (jobs.size > 40) jobs.delete(jobs.keys().next().value);
      const files = [...base.keys()];
      return {
        copied: files.length, here: name, from: f.real, files: files.slice(0, ROWS),
        ...(files.length > ROWS ? { note: `the first ${ROWS} of ${files.length} files are listed` } : {}),
        ...(left.later || left.more ? { notCopied: `${left.later || 'some'} more files of this big folder; call work_on with the path of a subfolder or file you need` } : {}),
        ...(left.huge.length ? { tooBig: left.huge.slice(0, 10) } : {}), ...(left.secret.length ? { closed: 'files that may hold passwords were left out' } : {}),
        ...(left.unread.length ? { notReadable: left.unread.slice(0, 10) } : {}),
      };
    },
  });

  // The two that only code calls, when the job is finished. path/project: his folder.
  const own = (args, ctx) => of(ctx.workspace).find((c) => c.him === (args.path ?? args.project));
  const backFacts = async (args, ctx) => {
    const c = own(args, ctx); if (!c) return { problem: { code: 'NO_COPY', message: 'there is no copy of that folder in this job' } };
    const ch = await changesOf(c); const names = [...ch.changed, ...ch.added.map((r) => `${r} (new)`), ...ch.renamed.map((r) => `${r.from} -> ${r.to}`)];
    return { root: c.root, changes: ch, count: names.length, names: names.slice(0, 500), chosen: chosen(c.root), folders: [c.root] };
  };
  const changeFile = defineTool({
    name: 'change_file', description: 'Bring the changes of a copy back into his folder.', inputSchema: z.object({ path: z.string() }), readOnly: false, risk: 'medium', byCode: true, facts: backFacts,
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem) return failed(f.problem); const c = own(args, ctx);
      const r = await undo.bringBack({ id: ctx.runId, root: c.root, copy: c.dir, base: c.base, changes: f.changes, title: ctx.wish ?? '', chatId: ctx.chatId ?? null });
      return { folder: c.root, ...r, removed: f.changes.removed };
    },
  });
  const offerBranch = defineTool({
    name: 'offer_branch', description: 'Put the changes of a copy on a branch for him to look at.', inputSchema: z.object({ project: z.string() }), readOnly: false, risk: 'medium', byCode: true, facts: backFacts,
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem) return failed(f.problem); const c = own(args, ctx);
      if ([...f.changes.changed, ...f.changes.added, ...f.changes.renamed.map((r) => r.to)].some(isSecretPath)) return errorResult('SECRET_FILE', 'a file that may hold passwords is never written');
      return { folder: c.root, ...(await asBranch({ id: ctx.runId, root: c.root, copy: c.dir, changes: f.changes, title: ctx.wish ?? '' })) };
    },
  });

  return {
    tools: [look, workOn, changeFile, offerBranch],
    copies: (workspace) => of(workspace).map(({ root, name, only, own: mine, him }) => ({ root, name, only, own: mine, him })),
    // The calls that bring a finished job's changes back: only for copies in which something changed.
    async toBringBack(workspace) { const out = []; for (const c of of(workspace)) { const ch = await changesOf(c); if (ch.changed.length + ch.added.length + ch.renamed.length) out.push(c.own ? { name: 'offer_branch', args: { project: c.him } } : { name: 'change_file', args: { path: c.him } }); } return out; },
    // (what is only gone from the copy is no change: nothing is ever deleted that way)
    changed: async (workspace) => { for (const c of of(workspace)) { const ch = await changesOf(c); if (ch.changed.length + ch.added.length + ch.renamed.length) return true; } return false; },
    // his files that the job has taken out of its copy; in his folder they are still there
    async gone(workspace) { const out = []; for (const c of of(workspace)) for (const rel of (await changesOf(c)).removed) out.push(path.join(c.root, rel)); return out; },
    // Another try of the same job (3.11): every copy is again what it was at the start. aside(name in the work folder) puts away what the failed try made of it.
    // -> the names of the files that are back, or null: his own file has changed meanwhile or cannot be read (nothing was touched then)
    async renew(workspace, aside) {
      const plans = [];
      for (const c of of(workspace)) {
        const ch = await changesOf(c); const lost = [...ch.changed, ...ch.removed, ...ch.renamed.map((r) => r.from)];
        for (const rel of lost) { const now = await fs.promises.readFile(path.join(c.root, rel)).then(sha, () => null); if (now !== c.base.get(rel).hash) return null; }
        plans.push({ c, lost, made: [...ch.changed, ...ch.added, ...ch.renamed.map((r) => r.at ?? r.to)] });
      }
      const back = []; const nameOf = (c, rel) => path.relative(workspace, path.join(c.dir, rel)).split(path.sep).join('/');
      for (const { c, lost, made } of plans) {
        for (const rel of made) aside(nameOf(c, rel));
        for (const rel of lost) {
          const got = await copyOne(path.join(c.root, rel), resolveInWorkspace(workspace, nameOf(c, rel)));
          if (got?.hash !== c.base.get(rel).hash) return null;
          c.base.set(rel, got); back.push(nameOf(c, rel));
        }
      }
      return back;
    },
    // Has this job changed its copy of this folder (or of one in it, or round it)?
    async changedCopy(workspace, dir) { for (const c of of(workspace)) if (inside(c.root.toLowerCase(), dir.toLowerCase()) || inside(dir.toLowerCase(), c.root.toLowerCase())) { const ch = await changesOf(c); if (ch.changed.length + ch.added.length + ch.renamed.length + ch.removed.length) return true; } return false; },
    // Files that lie in the work folder as he gave them: they are not a result.
    untouched(workspace) { const out = new Set(); for (const c of of(workspace)) for (const [rel, b] of c.base) { const p = path.join(c.dir, rel); try { if (fs.statSync(p).mtimeMs === b.copiedAt) out.add(p); } catch { /* gone */ } } return out; },
    // a file of the work folder -> the same file in his folder, or null: it is new
    hisFile(workspace, file) { for (const c of of(workspace)) { const rel = path.relative(c.dir, file).split(path.sep).join('/'); if (c.base.has(rel)) return path.join(c.root, rel); } return null; },
    forget: (workspace) => jobs.delete(workspace),
  };
}
