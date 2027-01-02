// MASTER I 3.5: only what a job changed goes back into his folder, and one Undo per job takes it out again. Before anything is written, the old bytes and a list of
// every step lie in the undo folder, so also a power cut in the middle can be undone. What he changed himself meanwhile is never written over: both versions stay.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { carry } from './carry.js';
import { sha } from './copy.js';
import { copyInternetMark } from './internet-mark.js';
import { insidePlace, realPlace } from './place.js';

const fsp = fs.promises;
const DAY = 86_400_000;
export const KEEP = Object.freeze({ days: 30, bytes: 5 * 1024 ** 3 });
const ID = /^[\w-]{1,64}$/;
const read = async (p) => { try { return await fsp.readFile(p); } catch (err) { if (err.code === 'ENOENT') return null; throw err; } };
const hashOf = async (p) => { const d = await read(p); return d === null ? null : sha(d); };
const why = (err) => ({ EBUSY: 'another program has it open', EPERM: 'Windows does not allow it (read-only or open in another program)', EACCES: 'Windows does not allow it', ENOSPC: 'the disk is full' }[err.code] ?? err.message);

// In place, so that the rights and marks of his file stay. Checked afterwards; the caller holds the old bytes.
async function writeOver(file, data) {
  const h = await fsp.open(file, 'r+');
  try { let at = 0; while (at < data.length) at += (await h.write(data, at, data.length - at, at)).bytesWritten; await h.truncate(data.length); await h.sync(); } finally { await h.close(); }
  if (await hashOf(file) !== sha(data)) throw new Error('what was written is not what is there now');
}
async function writeNew(file, data) {
  const h = await fsp.open(file, 'wx');
  try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
}
// The folders that had to be made for a file, from the outside in.
async function makeFolders(root, dir) {
  const made = []; const missing = [];
  for (let at = dir; at.length > root.length && !fs.existsSync(at); at = path.dirname(at)) missing.unshift(at);
  for (const m of missing) { await fsp.mkdir(m); made.push(m); }
  return made;
}
const freeName = (file) => { const { dir, name, ext } = path.parse(file); for (let n = 2; n < 1000; n += 1) { const p = path.join(dir, `${name} (${n})${ext}`); if (!fs.existsSync(p)) return p; } throw new Error('no free name'); };

export function createUndo({ dir, lock = () => null, now = Date.now, keep = KEEP, bin = null, command = null }) {
  const folderOf = (id) => { if (!ID.test(String(id))) throw new Error('bad id'); return path.join(dir, String(id)); };
  const listOf = (id) => path.join(folderOf(id), 'steps.json');
  const load = (id) => { try { return JSON.parse(fs.readFileSync(listOf(id), 'utf8')); } catch { return null; } };
  async function save(id, list) { const tmp = `${listOf(id)}.${randomUUID()}.tmp`; await fsp.writeFile(tmp, JSON.stringify(list)); await fsp.rename(tmp, listOf(id)); }
  const target = (root, rel) => { const p = insidePlace(root, rel); const l = lock(p, { write: true }); if (l) throw new Error(l.reason); return p; };

  // changes: { changed, added, renamed } from whatChanged. base: what his files were when the copy was made.
  // -> { done: [{ kind, rel, from? }], both: [{ rel, mine }], failed: [{ rel, why }] }. mine: where Jarvis's version lies beside his.
  // One job can have several folders: each is one call, and all of them are one Undo.
  async function bringBack({ id, root, copy, base, changes, title = '', chatId = null }) {
    const place = realPlace(root, { lock, write: true }).path;
    const out = { done: [], both: [], failed: [] };
    const list = load(id) ?? { id, title, chatId, at: now(), state: 'done', steps: [] };
    // Two named files of one folder are two calls with the same root; the same file never goes back twice.
    const before = new Set(list.steps.filter((s) => s.root === place && ['changed', 'added', 'renamed', 'both'].includes(s.kind)).flatMap((s) => [s.rel, s.from ?? s.rel]));
    const news = [...changes.changed, ...changes.added, ...changes.renamed.map((r) => r.to)]; const again = news.filter((rel) => before.has(rel));
    if (list.state !== 'done' || (before.size && again.length === news.length)) throw new Error('this job has already brought its changes back');
    const first = list.steps.length; const steps = [];
    const add = async (rel, make) => { try { if (before.has(rel)) throw new Error('this job has changed it already'); if (isSecretPath(rel)) throw new Error('a file that may hold passwords is never written'); const s = await make(); if (s) steps.push({ root: place, rel, ...s }); } catch (err) { out.failed.push({ rel, why: why(err) }); } };
    await fsp.mkdir(folderOf(id), { recursive: true });
    for (const rel of changes.changed) {
      await add(rel, async () => {
        const file = target(place, rel); const old = await read(file); const mine = await fsp.readFile(path.join(copy, rel)); const after = sha(mine);
        if (old !== null && sha(old) === after) return null; // he made the same change himself
        if (old === null || sha(old) !== base.get(rel)?.hash) return { kind: 'both', after };
        const kept = `${first + steps.length}.old`; const st = await fsp.stat(file);
        await writeNew(path.join(folderOf(id), kept), old);
        return { kind: 'changed', before: sha(old), after, kept, times: [st.atimeMs, st.mtimeMs] };
      });
    }
    for (const rel of changes.added) {
      await add(rel, async () => { const file = target(place, rel); const after = sha(await fsp.readFile(path.join(copy, rel))); const there = await hashOf(file); return there === after ? null : there === null ? { kind: 'added', after } : { kind: 'both', after, there: true }; });
    }
    for (const { from, to } of changes.renamed) {
      await add(to, async () => {
        const a = target(place, from); const b = target(place, to); const hash = await hashOf(a);
        if (hash !== base.get(from)?.hash) throw new Error('you changed it meanwhile, so it keeps its name');
        if (a.toLowerCase() !== b.toLowerCase() && fs.existsSync(b)) throw new Error('there is already a file with the new name');
        return { kind: 'renamed', from, after: hash };
      });
    }
    // a version of mine beside his: its name is chosen now, so the list is complete before the first write
    const taken = new Set();
    for (const s of steps) if (s.kind === 'both') { const file = target(place, s.rel); const { dir: d, name, ext } = path.parse(file); let p = path.join(d, `${name} (Jarvis)${ext}`); if (fs.existsSync(p) || taken.has(p.toLowerCase())) p = freeName(p); taken.add(p.toLowerCase()); s.mine = path.relative(place, p).split(path.sep).join('/'); }
    if (!steps.length) return out;
    list.steps.push(...steps);
    await save(id, list);
    for (const s of steps) {
      try {
        const rel = s.mine ?? s.rel; const file = target(place, rel);
        if (s.kind === 'renamed') { if (s.from.toLowerCase() !== s.rel.toLowerCase() && fs.existsSync(file)) throw new Error('there is already a file with the new name'); s.made = await makeFolders(place, path.dirname(file)); await fsp.rename(target(place, s.from), file); out.done.push({ kind: s.kind, rel: s.rel, from: s.from }); continue; }
        const data = await fsp.readFile(path.join(copy, s.rel));
        if (sha(data) !== s.after) throw new Error('the copy changed while it was brought back');
        if (s.kind === 'changed') {
          if (await hashOf(file) !== s.before) throw new Error('you changed it in this moment, so I left it');
          try { await writeOver(file, data); } catch (err) { if (await hashOf(file) !== s.before) await writeOver(file, await fsp.readFile(path.join(folderOf(id), s.kept))); throw err; }
          out.done.push({ kind: s.kind, rel: s.rel });
        } else {
          s.made = await makeFolders(place, path.dirname(file)); await writeNew(file, data); await copyInternetMark(path.join(copy, s.rel), file);
          if (s.kind === 'both') out.both.push({ rel: s.rel, mine: s.mine, ...(s.there ? { there: true } : {}) }); else out.done.push({ kind: s.kind, rel: s.rel });
        }
      } catch (err) { s.failed = true; out.failed.push({ rel: s.rel, why: why(err) }); }
    }
    await save(id, list);
    return out;
  }

  // Files the job already put into his folders as new ones (Desktop ...): Undo takes them away again, if he has not changed them.
  async function noteNew({ id, files, title = '', chatId = null }) {
    const list = load(id) ?? { id, title, chatId, at: now(), state: 'done', steps: [] };
    if (list.state !== 'done') return;
    for (const p of files) { const after = await hashOf(p); if (after && !list.steps.some((s) => s.kind === 'new' && path.join(s.root, s.rel) === p)) list.steps.push({ root: path.dirname(p), rel: path.basename(p), kind: 'new', after }); }
    if (!list.steps.length) return;
    await fsp.mkdir(folderOf(id), { recursive: true }); await save(id, list);
  }

  // What was not a file of the copy (MASTER I 3.6): { kind: 'bin', root, rel, kept } lies in the Recycle Bin; { kind: 'command', back: [commands], stays? } was a change of Windows
  // (stays: the parts of it for which nobody knows how it was before).
  async function note({ id, title = '', chatId = null, steps }) {
    const list = load(id) ?? { id, title, chatId, at: now(), state: 'done', steps: [] };
    if (list.state !== 'done') return;
    list.steps.push(...steps.map((s) => ({ root: '', rel: 'what I changed in Windows', ...s })));
    await fsp.mkdir(folderOf(id), { recursive: true }); await save(id, list);
  }

  // -> { undone: [rel], both: [{ rel, old }], failed: [{ rel, why }] } or null when there is nothing to undo.
  async function undo(id) {
    const list = load(id);
    if (!list || list.state !== 'done') return null;
    const out = { undone: [], both: [], failed: [] };
    for (const s of [...list.steps].reverse()) {
      if (s.undone) continue;
      try {
        if (s.kind === 'bin') { await bin.back({ path: target(realPlace(s.root, { lock, write: true }).path, s.rel), kept: s.kept }); s.undone = true; out.undone.push(s.rel); continue; }
        if (s.kind === 'command') {
          for (const c of s.back) await command(c);
          s.undone = true; const what = s.stays?.length ? 'a part of what I changed in Windows' : s.rel; if (!out.undone.includes(what)) out.undone.push(what);
          for (const x of s.stays ?? []) out.failed.push({ rel: `“${x}”`, why: 'I do not know how that was before' });
          continue;
        }
        const place = realPlace(s.root, { lock, write: true }).path;
        if (s.kind === 'moved') { // tidy_folder, rename_files: known by size and time, for files can be huge. The step was written down before the move, so it may never have happened.
          const it = target(place, s.rel); const back = target(place, s.from);
          if (!fs.existsSync(it)) { if (!fs.existsSync(back)) throw new Error('it is not there any more'); s.undone = true; continue; }
          if (back.toLowerCase() !== it.toLowerCase() && fs.existsSync(back)) throw new Error('there is a file with the old name again');
          const st = await fsp.lstat(it); if (!st.isFile() || (st.size !== s.size && st.mtimeMs === s.mtimeMs)) throw new Error('it is another file now');
          await fsp.rename(it, back); if (!s.quiet) out.undone.push(s.from); // quiet: a name in between, he never saw it
          for (const d of [...(s.made ?? [])].reverse()) { try { await fsp.rmdir(insidePlace(place, path.relative(place, d))); } catch { /* something is still in it */ } }
          s.undone = true; continue;
        }
        if (s.kind === 'carried') { // move_files: from one of his folders to another; of a copy the old one is still there
          const it = target(place, s.rel); const home = realPlace(s.fromRoot, { lock, write: true }).path; const back = target(home, s.from);
          if (!fs.existsSync(it)) { if (!s.copied && !fs.existsSync(back)) throw new Error('it is not there any more'); s.undone = true; continue; }
          const st = await fsp.lstat(it); if (!st.isFile() || st.size !== s.size || Math.abs(st.mtimeMs - s.mtimeMs) > 2) { if (s.copied || st.size !== s.size) throw new Error(s.copied ? 'you changed it afterwards, so it stays' : 'it is another file now'); }
          if (s.copied) await fsp.unlink(it); else { if (fs.existsSync(back)) throw new Error('there is a file with the old name again'); await carry(it, back); } out.undone.push(s.from);
          for (const d of s.made ?? []) { try { await fsp.rmdir(d); } catch { /* something is still in it */ } }
          s.undone = true; continue;
        }
        const rel = s.mine ?? s.rel; const file = target(place, rel); const is = await hashOf(file);
        if (s.kind === 'changed') {
          if (is === s.before) { s.undone = true; continue; }
          const old = await fsp.readFile(path.join(folderOf(id), s.kept));
          if (sha(old) !== s.before) throw new Error('the kept old version is damaged');
          if (is === s.after) { await writeOver(file, old); await fsp.utimes(file, s.times[0] / 1000, s.times[1] / 1000); out.undone.push(s.rel); } else if (is === null) { await makeFolders(place, path.dirname(file)); await writeNew(file, old); out.undone.push(s.rel); } else { const { dir: d, name, ext } = path.parse(file); let p = path.join(d, `${name} (before)${ext}`); if (fs.existsSync(p)) p = freeName(p); await writeNew(p, old); out.both.push({ rel: s.rel, old: path.relative(place, p).split(path.sep).join('/') }); }
        } else if (s.kind === 'renamed') {
          const back = target(place, s.from);
          if (is === null) { if (await hashOf(back) === null) throw new Error('it is not there any more'); s.undone = true; continue; }
          if (back.toLowerCase() !== file.toLowerCase() && fs.existsSync(back)) throw new Error('there is a file with the old name again');
          await makeFolders(place, path.dirname(back)); await fsp.rename(file, back); out.undone.push(s.from);
        } else {
          if (is === null) { s.undone = true; continue; }
          if (is !== s.after) throw new Error('you changed it afterwards, so it stays');
          await fsp.copyFile(file, path.join(folderOf(id), `${list.steps.indexOf(s)}.new`)); await fsp.unlink(file); out.undone.push(rel);
        }
        for (const d of [...(s.made ?? [])].reverse()) { try { await fsp.rmdir(d); } catch { /* something of his is in it now */ } }
        s.undone = true;
      } catch (err) { out.failed.push({ rel: s.rel, why: why(err) }); }
    }
    if (list.steps.every((s) => s.undone || s.failed)) list.state = 'undone';
    list.undoneAt = now(); await save(id, list);
    return out;
  }

  function info(id) { const l = load(id); return l ? { id, title: l.title, chatId: l.chatId ?? null, roots: [...new Set(l.steps.map((s) => s.root).filter(Boolean))], at: l.at, state: l.state, ...(l.undoneAt ? { undoneAt: l.undoneAt } : {}), files: l.steps.filter((s) => !s.failed).length } : null; }
  function all() { let ids = []; try { ids = fs.readdirSync(dir).filter((n) => ID.test(n)); } catch { /* none yet */ } return ids.map(info).filter(Boolean).sort((a, b) => b.at - a.at); }

  // Everything he made or changed, for the Library: one entry per job, with where each file lies now.
  const MADE = new Set(['new', 'added', 'changed', 'both', 'renamed', 'moved', 'carried']);
  function library() {
    return all().map(({ id }) => {
      const l = load(id); const seen = new Set();
      const files = l.steps.filter((s) => MADE.has(s.kind) && !s.failed && s.root && s.rel).map((s) => ({ path: path.join(s.root, s.mine ?? s.rel), kind: s.kind === 'both' || s.kind === 'added' || s.copied ? 'new' : s.kind === 'carried' ? 'moved' : s.kind }))
        .filter((f) => !seen.has(f.path.toLowerCase()) && seen.add(f.path.toLowerCase())).map((f) => ({ ...f, name: path.basename(f.path), there: l.state === 'done' && fs.existsSync(f.path) }));
      return { id, title: l.title, chatId: l.chatId ?? null, at: l.at, state: l.state, files };
    }).filter((l) => l.files.length);
  }

  // 30 days, 5 GB: the oldest go first. Only folders this file made itself (they have a list of steps).
  async function tidy() {
    let sum = 0; const gone = [];
    for (const one of all()) {
      const f = folderOf(one.id); const size = (await Promise.all((await fsp.readdir(f)).map(async (n) => (await fsp.stat(path.join(f, n))).size))).reduce((a, b) => a + b, 0);
      sum += size;
      if (now() - one.at > keep.days * DAY || sum > keep.bytes) { await fsp.rm(f, { recursive: true }); gone.push(one.id); }
    }
    return gone;
  }
  return { bringBack, noteNew, note, undo, info, all, library, tidy };
}
