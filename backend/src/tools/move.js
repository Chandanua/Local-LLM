// "Move all PDFs from Downloads to my College folder", "copy the hall ticket to my Desktop": files of his go to another folder of his. Nothing that is there is written
// over, and the list stands in Undo before the first file moves. To another drive: copied, compared, and only then taken away here.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { carry } from '../files/carry.js';
import { hisPlace } from '../files/his-place.js';
import { fitsName, LEAVE, PROJECT } from '../files/kinds.js';
import { insidePlace } from '../files/place.js';
import { isSecretPath } from '../permissions/secret-names.js';
import { defineTool, errorResult } from './registry.js';

const MOST = 5000;
const FOLDER = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))[^\\/:*?"<>|\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]{1,80}(?<![. ])$/iu;
const fsp = fs.promises; const stop = (code, message) => { throw Object.assign(new Error(message), { code }); };

export function createMove({ lock = () => null, knownFolders, undo, chosen = () => false }) {
  const failed = (p) => errorResult(p.code, p.message); const his = (p) => hisPlace(p, { knownFolders, lock, write: true });
  // where they go: a folder that is there, or one new folder in a folder that is there
  async function target(raw) {
    try { const at = await his(raw); if (!at.isFolder) stop('NOT_A_FOLDER', `${at.path} is a file, not a folder`); return { path: at.path, made: null }; } catch (err) {
      const parts = String(raw).trim().split(/[\\/]+/).filter(Boolean); const name = parts.pop(); if (err.code !== 'NOT_FOUND' || !parts.length || !FOLDER.test(name ?? '')) throw err;
      const top = await his(/^[a-z]:$/i.test(parts.join('\\')) ? `${parts[0]}\\` : parts.join('\\')); if (!top.isFolder) throw err;
      const at = insidePlace(top.path, name); const shut = lock(at, { write: true }); if (shut) stop('LOCKED', shut.reason); return { path: at, made: name };
    }
  }
  async function planOf({ from, to, only, files: given, copy }) {
    const a = await his(from); const b = await target(to); const source = a.isFolder ? a.path : path.dirname(a.path);
    if (a.isFolder && /^[a-z]:\\?$/i.test(a.path)) stop('TOO_BIG', 'The files of a whole drive are never moved. Take one folder.');
    if (source.toLowerCase() === b.path.toLowerCase()) stop('SAME_PLACE', `${a.isFolder ? 'They are' : `${path.basename(a.path)} is`} in that folder already.`);
    const entries = a.isFolder ? await fsp.readdir(source, { withFileTypes: true }) : []; const mark = entries.find((e) => PROJECT.test(e.name));
    if (mark && !copy && !given?.length) stop('A_PROJECT', `This folder is a project (${mark.name}). Moving its files would break it.`);
    const wanted = given?.length ? new Set(given.map((f) => path.basename(String(f)).toLowerCase())) : null; const fits = fitsName(only);
    const names = a.isFolder ? entries.filter((e) => e.isFile() && (wanted ? wanted.has(e.name.toLowerCase()) : fits(e.name))).map((e) => e.name).sort((x, y) => x.localeCompare(y, undefined, { numeric: true })) : [path.basename(a.path)];
    if (names.length > MOST) stop('TOO_MANY', `${names.length} files are too many for one go. Use only, for example *.pdf.`);
    const taken = new Set(); const plan = []; let left = 0;
    for (const name of names) {
      const file = path.join(source, name); let s; try { s = await fsp.lstat(file); } catch { left += 1; continue; }
      if (!s.isFile() || LEAVE.test(name) || isSecretPath(name) || lock(file, { write: !copy })) { left += 1; continue; }
      const { name: stem, ext } = path.parse(name); let rel = name; for (let i = 2; taken.has(rel.toLowerCase()) || fs.existsSync(path.join(b.path, rel)); i += 1) rel = `${stem} (${i})${ext}`;
      if (!b.made) { try { insidePlace(b.path, rel); } catch { left += 1; continue; } } if (lock(path.join(b.path, rel), { write: true })) { left += 1; continue; }
      taken.add(rel.toLowerCase()); plan.push({ from: name, rel, size: s.size, mtimeMs: s.mtimeMs });
    }
    return { root: b.path, source, made: b.made, chosen: chosen(source) && chosen(b.path), folders: [source, b.path], plan, left, names: plan.map((p) => (p.from === p.rel ? p.from : `${p.from} -> ${p.rel}`)), notThere: wanted ? given.filter((f) => !names.some((x) => x.toLowerCase() === path.basename(String(f)).toLowerCase())) : [] };
  }
  const facts = async (args) => { try { return await planOf(args); } catch (err) { return { problem: { code: err.code ?? 'NOT_FOUND', message: err.message } }; } };

  return defineTool({
    name: 'move_files',
    description: 'Move files of his to another folder of his (copy true: copy them, the old ones stay). from: a folder or one file. to: a folder, like "documents/College"; one new folder is made. only: *.pdf or photos. files: names in from. Nothing is written over. Undo brings them back.',
    inputSchema: z.object({ from: z.string().min(1).max(1000), to: z.string().min(1).max(1000), only: z.string().max(100).nullish(), files: z.array(z.string().min(1).max(255)).max(500).nullish(), copy: z.boolean().nullish(), try: z.boolean().nullish().describe('true: only show what would move') }).strict(),
    readOnly: false, risk: 'medium', facts,
    precheck: async (args) => { const f = await facts(args); return f.problem ? failed(f.problem) : null; },
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.plan) return failed(f.problem ?? { code: 'NOT_FOUND', message: 'there is no such folder' });
      const did = args.copy ? 'copied' : 'moved'; const rest = { ...(f.left ? { left: f.left, leftWhy: 'locked, secret, half downloaded or a shortcut' } : {}), ...(f.notThere.length ? { notThere: f.notThere.slice(0, 20) } : {}) };
      if (args.try) return { from: f.source, folder: f.root, [args.copy ? 'wouldCopy' : 'wouldMove']: f.plan.length, examples: f.names.slice(0, 15), ...rest, ...(f.plan.length ? { next: 'If this fits what he wants, call it again with try false.' } : {}) };
      if (!f.plan.length) return { from: f.source, folder: f.root, [did]: 0, ...rest };
      const made = f.made ? [f.root] : [];
      if (undo && ctx.runId) await undo.note({ id: ctx.runId, title: ctx.wish ?? '', chatId: ctx.chatId ?? null, steps: f.plan.map((p) => ({ kind: 'carried', root: f.root, fromRoot: f.source, from: p.from, rel: p.rel, size: p.size, mtimeMs: p.mtimeMs, made, ...(args.copy ? { copied: true } : {}) })) });
      if (f.made) await fsp.mkdir(f.root, { recursive: true }); const done = []; const not = [];
      for (const p of f.plan) {
        if (ctx.signal?.aborted) break; const from = path.join(f.source, p.from); const to = path.join(f.root, p.rel);
        try {
          const s = await fsp.lstat(from); if (s.size !== p.size || s.mtimeMs !== p.mtimeMs) throw new Error('it changed just now');
          if (fs.existsSync(to)) throw new Error('there is a file with this name now');
          await carry(from, to, { copy: Boolean(args.copy) }); done.push(p.rel);
        } catch (err) { not.push({ file: p.from, why: ['EBUSY', 'EPERM', 'EACCES'].includes(err.code) ? 'another program has it open' : err.code === 'ENOSPC' ? 'the disk is full' : err.message }); }
      }
      if (f.made && !done.length) await fsp.rmdir(f.root).catch(() => {});
      return { from: f.source, folder: f.root, ...(f.made ? { made: f.made } : {}), [did]: done.length, files: done.slice(0, 15), ...(not.length ? { notMoved: not.slice(0, 20), notMovedCount: not.length } : {}), ...rest, undo: 'He can have it as it was with Undo.' };
    },
  });
}
