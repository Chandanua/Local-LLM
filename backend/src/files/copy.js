// MASTER I 3.5: Jarvis works on a private copy of his folder. It has his newest versions (also what he has not committed), but not node_modules, git's own folder,
// links, files that may hold passwords, and huge files. A big folder is copied only as far as needed: the files his words name first, then from the top down.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { copyInternetMark } from './internet-mark.js';

const fsp = fs.promises;
const MB = 1024 * 1024;
export const SKIP_FOLDERS = new Set(['node_modules', '.git', '.hg', '.svn', '.venv', 'venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.cache', '.packages', '.tries', '.next', '.gradle', '$recycle.bin', 'system volume information']);
const JUNK = /(?:^|\/)(?:thumbs\.db|desktop\.ini|\.ds_store|~\$[^/]*)$|\.(?:pyc|pyo|tmp|crdownload|part)$/i;
export const LIMITS = Object.freeze({ files: 3000, bytes: 300 * MB, oneFile: 60 * MB, lookMs: 2500 });
export const sha = (data) => createHash('sha256').update(data).digest('hex');
const skipFolder = (name) => SKIP_FOLDERS.has(name.toLowerCase());

// Every file below a folder, from the top down. Never through a link. -> { files: [{ rel, size, mtimeMs }], more: true when it stopped early }
export async function listFiles(root, { most = 200_000, untilMs = Infinity, stats = true, all = false } = {}) {
  const files = []; let level = ['']; const end = Date.now() + untilMs; let more = false;
  while (level.length && !more) {
    const next = [];
    for (let i = 0; i < level.length && !more; i += 16) {
      const batch = await Promise.all(level.slice(i, i + 16).map(async (dir) => {
        let entries = [];
        try { entries = await fsp.readdir(path.join(root, dir), { withFileTypes: true }); } catch { return []; } // a folder that he may not open himself
        const rel = (e) => (dir ? `${dir}/${e.name}` : e.name);
        next.push(...entries.filter((e) => e.isDirectory() && (all || !skipFolder(e.name))).map(rel));
        const found = entries.filter((e) => e.isFile() && (all || !JUNK.test(e.name))).map(rel);
        if (!stats) return found.map((r) => ({ rel: r }));
        const out = [];
        for (let k = 0; k < found.length; k += 64) out.push(...await Promise.all(found.slice(k, k + 64).map(async (r) => { try { const s = await fsp.lstat(path.join(root, r)); return s.isFile() ? { rel: r, size: s.size, mtimeMs: s.mtimeMs } : null; } catch { return null; } })));
        return out.filter(Boolean);
      }));
      files.push(...batch.flat());
      more = files.length >= most || Date.now() > end;
    }
    level = next;
    if (more && !level.length) more = files.length >= most;
  }
  return { files, more };
}

const wordsOf = (t) => new Set(String(t ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
const namedIn = (rel, wish, words) => { const base = path.posix.basename(rel).toLowerCase(); return String(wish ?? '').toLowerCase().includes(base) ? 2 : [...wordsOf(base.replace(/\.[^.]*$/, ''))].some((w) => words.has(w)) ? 1 : 0; };

// One file of his into the copy. -> { size, mtimeMs, hash } or null (gone, a link, locked by another program)
export async function copyOne(from, to) {
  try {
    const st = await fsp.lstat(from);
    if (!st.isFile()) return null;
    const data = await fsp.readFile(from);
    await fsp.mkdir(path.dirname(to), { recursive: true });
    await fsp.writeFile(to, data, { flag: 'wx' });
    await copyInternetMark(from, to);
    return { size: data.length, mtimeMs: st.mtimeMs, hash: sha(data), copiedAt: (await fsp.stat(to)).mtimeMs };
  } catch { return null; }
}

// What stays closed in a folder he named: a folder above a locked one passes the lock, what lies in the locked one does not (browser cookies, saved logins).
const shut = (root, rel) => isSecretPath(rel) || isSecretPath(path.join(root, rel));

// only: [rel] = just these files (he named a file, not a folder). lock: the locks for paths. -> { base: Map(rel -> { size, mtimeMs, hash }), left: { secret, huge, later, unread } }
export async function makeCopy(root, to, { wish = '', only = null, limits = LIMITS, lock = () => null } = {}) {
  const look = only ? { files: await Promise.all(only.map(async (rel) => { const s = await fsp.lstat(path.join(root, rel)); return { rel, size: s.size, mtimeMs: s.mtimeMs }; })), more: false } : await listFiles(root, { untilMs: limits.lookMs, most: 60_000 });
  const words = wordsOf(wish); const left = { secret: [], huge: [], later: 0, unread: [] };
  const want = [];
  for (const f of look.files) {
    if (shut(root, f.rel)) left.secret.push(f.rel); else if (f.size > limits.oneFile) left.huge.push(f.rel); else want.push({ ...f, first: only ? 0 : namedIn(f.rel, wish, words) });
  }
  want.sort((a, b) => b.first - a.first); // stable: from the top down inside each group
  let bytes = 0; const take = [];
  for (const f of want) { if (take.length >= limits.files || bytes + f.size > limits.bytes) left.later += 1; else { take.push(f); bytes += f.size; } }
  const base = new Map();
  await fsp.mkdir(to, { recursive: true });
  for (let i = 0; i < take.length; i += 24) {
    await Promise.all(take.slice(i, i + 24).map(async (f) => { if (lock(path.join(root, f.rel))) { left.secret.push(f.rel); return; } const got = await copyOne(path.join(root, f.rel), path.join(to, f.rel)); if (got) base.set(f.rel, got); else left.unread.push(f.rel); }));
  }
  return { base, left: { ...left, more: look.more }, bytes };
}

// More files of the same folder, when the job finds out that it needs them.
export async function bringMore(root, to, base, rels, { lock = () => null } = {}) {
  const got = [];
  for (const rel of rels) { if (base.has(rel) || shut(root, rel) || lock(path.join(root, rel))) continue; const one = await copyOne(path.join(root, rel), path.join(to, rel)); if (one) { base.set(rel, one); got.push(rel); } }
  return got;
}

// What the job did in its copy. -> { changed: [rel], added: [rel], renamed: [{ from, to, at? }], removed: [rel] } (at: where the file with the new name lies, when that is not `to`)
// only: he named files, not a folder: the work folder has other things in it, and only these count. renames: he asked for another name, so the same bytes under
// a new name are his file.
export async function whatChanged(copy, base, only = null, { renames = false } = {}) {
  const files = only ? only.filter((rel) => fs.existsSync(path.join(copy, rel))).map((rel) => ({ rel })) : (await listFiles(copy)).files;
  const now = new Map(); const changed = []; const added = [];
  for (const f of files) {
    const was = base.get(f.rel); const hash = sha(await fsp.readFile(path.join(copy, f.rel))); now.set(f.rel, hash);
    if (!was) added.push(f.rel); else if (was.hash !== hash) changed.push(f.rel);
  }
  let removed = [...base.keys()].filter((rel) => !now.has(rel));
  const renamed = [];
  for (const from of [...removed]) {
    const i = added.findIndex((rel) => now.get(rel) === base.get(from).hash && base.get(from).size > 0);
    if (i >= 0) { renamed.push({ from, to: added[i] }); added.splice(i, 1); removed = removed.filter((r) => r !== from); }
  }
  if (only && renames && removed.length) {
    const fresh = (await listFiles(copy)).files.filter((f) => !base.has(f.rel));
    for (const from of [...removed]) {
      const was = base.get(from); let to = null; let at = null;
      for (const f of fresh) if (!to && f.size === was.size && f.size > 0 && sha(await fsp.readFile(path.join(copy, f.rel))) === was.hash) { at = f.rel; to = path.posix.basename(at); }
      if (to && to.toLowerCase() !== from.toLowerCase()) { renamed.push({ from, to, ...(at === to ? {} : { at }) }); removed = removed.filter((r) => r !== from); }
    }
  }
  return { changed, added, renamed, removed };
}
