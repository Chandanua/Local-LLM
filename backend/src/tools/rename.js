// He wants other names for the files in one of his folders ("by the date they were taken", "Goa 1, Goa 2", "without the IMG_"). They are renamed where they are and
// never copied. The list is written down before the first one, so one Undo brings every old name back.
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { fitsName, kindOf, LEAVE, PROJECT } from '../files/kinds.js';
import { insidePlace, realPlace } from '../files/place.js';
import { dateInName, takenIn } from '../files/taken.js';
import { isSecretPath } from '../permissions/secret-names.js';
import { PLACES } from '../sandbox/known-folders.js';
import { defineTool, errorResult } from './registry.js';

const MOST = 5000;
const PARTS = ['date', 'time', 'year', 'month', 'day', 'n', 'name'];
const NAME = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$))(?![. ])[^\\/:*?"<>|\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]{1,180}(?<![. ])$/iu;
const two = (n) => String(n).padStart(2, '0');
const changedOn = (ms) => { const d = new Date(ms); return { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}` }; };
const given = (x) => x !== undefined && x !== null && x !== '';
const stop = (code, message) => { throw Object.assign(new Error(message), { code }); };
const low = (s) => s.toLowerCase();
// Who holds a name that another file is to get goes first. Files that swap their names in a circle: one of them waits under a name in between.
function inOrder(plan, there) {
  const open = new Map(plan.map((p) => [low(p.from), p])); const steps = []; const last = [];
  while (open.size) {
    const p = [...open.values()].find((x) => low(x.rel) === low(x.from) || !open.has(low(x.rel)));
    if (p) { open.delete(low(p.from)); steps.push(p); continue; }
    const [first] = open.values(); let wait = first.from; for (let i = 1; there.has(low(wait)); i += 1) wait = `~${i} ${first.from}`; there.add(low(wait));
    open.delete(low(first.from)); steps.push({ ...first, rel: wait, waits: true }); last.push({ ...first, from: wait, waited: true });
  }
  return [...steps, ...last];
}
const PATTERN = 'to is a new name with {date}, {time}, {n} (1, 2, 3) or {name} (the old name) in it, like "{date}_{time}" or "Goa {n}".';

export function createRename({ lock = () => null, knownFolders, undo, chosen = () => false }) {
  const failed = (p) => errorResult(p.code, p.message);
  const seen = new Map(); // a photo is read once, though the list is made again after his yes
  const taken = async (file, s) => { const key = `${file}|${s.size}|${s.mtimeMs}`; if (!seen.has(key)) { if (seen.size > 20_000) seen.clear(); seen.set(key, await takenIn(file)); } return seen.get(key); };

  async function planOf({ path: raw, only, to, replace, with: by, names }) {
    if ([to, replace, names].filter(given).length !== 1) stop('BAD_PATTERN', `Give exactly one of to, replace and names. ${PATTERN}`);
    const word = String(raw ?? '').trim().toLowerCase().replace(/^my /, '');
    const at = realPlace(PLACES.includes(word) ? (await knownFolders.get())?.[word] : raw, { lock, write: true });
    if (!at.isFolder) stop('NOT_A_FOLDER', 'that is a file: give the folder it is in, and names with the old and the new name');
    if (/^[a-z]:\\?$/i.test(at.path)) stop('TOO_BIG', 'The files of a whole drive are never renamed. Take one folder.');
    const pattern = given(to) ? String(to).trim().replace(/\.([a-z0-9]{2,5})$/i, (end) => (kindOf(`x${end}`) === 'Other' ? end : '')) : null;
    if (pattern !== null) {
      const unknown = [...pattern.matchAll(/\{([^{}]*)\}/g)].find((m) => !PARTS.includes(m[1])); if (unknown) stop('BAD_PATTERN', `${unknown[0]} is not known. ${PATTERN}`);
      if (!NAME.test(pattern.replace(/\{\w+\}/g, 'x'))) stop('BAD_NAME', `"${to}" cannot be a file name`);
    }
    for (const [old, now] of Object.entries(names ?? {})) { if (/[\\/]/.test(old) || !NAME.test(String(now))) stop('BAD_NAME', `"${/[\\/]/.test(old) ? old : now}" cannot be the name of a file in that folder`); }
    const entries = await fs.promises.readdir(at.path, { withFileTypes: true });
    const mark = entries.find((e) => PROJECT.test(e.name)); if (mark) stop('A_PROJECT', `This folder is a project (${mark.name}). Other names for its files would break it.`);
    const all = entries.filter((e) => e.isFile()); const wanted = names && new Map(Object.entries(names).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const dated = pattern !== null && /\{(?:date|time|year|month|day)\}/.test(pattern); const pictures = (e) => ['Pictures', 'Videos'].includes(kindOf(e.name));
    const files = (wanted ? all.filter((e) => wanted.has(e.name.toLowerCase())) : all.filter((e) => fitsName(only)(e.name) && (given(only) || !dated || !all.some(pictures) || pictures(e))))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (files.length > MOST) stop('TOO_MANY', `${files.length} files are too many for one go. Use only, for example *.jpg.`);
    if (pattern !== null && files.length > 1 && !/\{\w+\}/.test(pattern)) stop('SAME_NAME', `${files.length} files cannot all be called "${to}". ${PATTERN}`);
    const out = { root: at.path, chosen: chosen(at.path), folders: [at.path], plan: [], left: 0, already: 0, noDate: [], dateFromName: 0, notThere: wanted ? Object.keys(names).filter((k) => !files.some((e) => e.name.toLowerCase() === k.toLowerCase())) : [] };
    const want = []; let count = 0; const width = String(files.length).length;
    for (const e of files) {
      const from = path.join(at.path, e.name); let s; try { s = await fs.promises.lstat(from); } catch { out.left += 1; continue; }
      if (!s.isFile() || LEAVE.test(e.name) || isSecretPath(e.name) || lock(from, { write: true })) { out.left += 1; continue; }
      const { name: old, ext } = path.parse(e.name); let base;
      if (wanted) { const v = wanted.get(e.name.toLowerCase()); base = v.toLowerCase().endsWith(ext.toLowerCase()) ? v.slice(0, v.length - ext.length) : v; } else if (given(replace)) {
        base = old.replace(new RegExp(String(replace).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), () => String(by ?? '')).trim(); if (base === old) continue;
      } else {
        let day = null;
        if (dated && pictures(e)) { day = await taken(from, s); if (!day) { day = dateInName(e.name); if (day) out.dateFromName += 1; } if (!day) { out.noDate.push(e.name); continue; } } else if (dated) day = changedOn(s.mtimeMs);
        const [year, month, d] = (day?.date ?? '').split('-'); const parts = { date: day?.date, time: day?.time, year, month, day: d, n: String(count += 1).padStart(width, '0'), name: old };
        base = (day && !day.time ? pattern.replace(/[ _.-]*\{time\}/g, '') : pattern).replace(/\{(\w+)\}/g, (_, k) => parts[k]).trim();
      }
      if (!NAME.test(base)) { out.left += 1; continue; }
      const rel = `${base}${ext}`; if (rel === e.name) { out.already += 1; continue; }
      // a link with that name leads out of his folder
      try { insidePlace(at.path, rel); } catch { out.left += 1; continue; }
      if (isSecretPath(rel) || lock(path.join(at.path, rel), { write: true })) { out.left += 1; continue; }
      want.push({ from: e.name, base, ext, size: s.size, mtimeMs: s.mtimeMs });
    }
    // names that are free afterwards: all but those of the files that keep theirs
    const there = new Set(entries.map((e) => low(e.name))); const used = new Set(there); for (const w of want) used.delete(low(w.from));
    for (const { base, ext, ...w } of want) { let rel = `${base}${ext}`; for (let i = 2; used.has(low(rel)); i += 1) rel = `${base} (${i})${ext}`; used.add(low(rel)); if (rel !== w.from) out.plan.push({ ...w, rel }); }
    return { ...out, steps: inOrder(out.plan, there), names: out.plan.map((p) => `${p.from} -> ${p.rel}`) };
  }
  const facts = async (args) => { try { return await planOf(args); } catch (err) { return { problem: { code: err.code ?? 'NOT_FOUND', message: err.message } }; } };

  return defineTool({
    name: 'rename_files',
    description: `Give the files that lie directly in one of his folders new names, right there. ${PATTERN} {date} and {time} are when a photo was taken (read from the photo). Or replace and with: take a part out of every name. Or names: old name to new name, one by one. only: *.jpg or photos. The ending stays. Undo brings the old names back.`,
    inputSchema: z.object({
      path: z.string().min(1).max(1000), to: z.string().max(180).nullish(), only: z.string().max(100).nullish(), replace: z.string().max(100).nullish(), with: z.string().max(100).nullish(),
      names: z.record(z.string().min(1).max(255), z.string().min(1).max(180)).nullish(), try: z.boolean().nullish().describe('true: only show the new names'),
    }).strict(),
    readOnly: false, risk: 'medium', facts,
    precheck: async (args) => { const f = await facts(args); return f.problem ? failed(f.problem) : null; },
    execute: async (args, ctx) => {
      const f = ctx.facts ?? {}; if (f.problem || !f.plan) return failed(f.problem ?? { code: 'NOT_FOUND', message: 'there is no such folder' });
      const rest = {
        ...(f.noDate.length ? { noDate: f.noDate.slice(0, 10), noDateCount: f.noDate.length } : {}), ...(f.dateFromName ? { dateFromName: f.dateFromName } : {}), ...(f.already ? { already: f.already } : {}), ...(f.notThere.length ? { notThere: f.notThere.slice(0, 20) } : {}),
        ...(f.left ? { left: f.left, leftWhy: 'locked, secret, half downloaded or a shortcut' } : {}),
      };
      if (args.try) return { folder: f.root, wouldRename: f.plan.length, examples: f.names.slice(0, 15), ...rest, ...(f.plan.length ? { next: 'If this fits what he wants, call it again with try false.' } : {}) };
      if (!f.plan.length) return { folder: f.root, renamed: 0, ...rest };
      if (undo && ctx.runId) await undo.note({ id: ctx.runId, title: ctx.wish ?? '', chatId: ctx.chatId ?? null, steps: f.steps.map((p) => ({ kind: 'moved', root: f.root, from: p.from, rel: p.rel, size: p.size, mtimeMs: p.mtimeMs, made: [], ...(p.waited ? { quiet: true } : {}) })) });
      const done = []; const not = []; const waiting = new Map(); // the name in between -> the old one
      for (const p of f.steps) {
        const from = path.join(f.root, p.from); const to = path.join(f.root, p.rel); const old = waiting.get(p.from);
        if (!old && (p.waited || ctx.signal?.aborted)) continue;
        try {
          const s = await fs.promises.lstat(from); if (s.size !== p.size || s.mtimeMs !== p.mtimeMs) throw new Error('it changed just now');
          if (fs.existsSync(to) && from.toLowerCase() !== to.toLowerCase()) throw new Error('there is a file with this name now');
          await fs.promises.rename(from, to); if (p.waits) waiting.set(p.rel, p.from); else { waiting.delete(p.from); done.push(`${old ?? p.from} -> ${p.rel}`); }
        } catch (err) { not.push({ file: old ?? p.from, why: ['EBUSY', 'EPERM', 'EACCES'].includes(err.code) ? 'another program has it open' : err.message }); }
      }
      for (const [name, old] of waiting) { const back = path.join(f.root, old); if (!fs.existsSync(back)) await fs.promises.rename(path.join(f.root, name), back).catch(() => {}); } // its new name was not free after all
      return { folder: f.root, renamed: done.length, examples: done.slice(0, 15), ...(not.length ? { notRenamed: not.slice(0, 20), notRenamedCount: not.length } : {}), ...rest, undo: 'He can have the old names back with Undo.' };
    },
  });
}
