// I1 (MASTER I, B2): save_to hands a finished file to the owner: a copy from the job's work folder to his real Desktop,
// Documents or Downloads (sandbox/known-folders.js), always as a NEW file. Nothing there is ever replaced ("name (2).ext"
// up to (99)), a link there is never followed, and the source must be a plain file (no link or junction) of 1 byte to 200 MB.
// Not fs.copyFile(COPYFILE_EXCL): on Windows it follows a dangling symlink or junction at the destination and creates the
// file at its target (measured 22 Dec), and it opens the source again by path. So every name is checked with lstat, made
// with O_EXCL ('wx'), checked again before one byte is written, and filled from the source handle that was checked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { defineTool } from './registry.js';
import { ToolError, relativeTo } from './workspace.js';
import { PLACES, isFullPath } from '../sandbox/known-folders.js';
import { copyInternetMark } from '../files/internet-mark.js';
import { onePage } from '../files/one-page.js';
import { onOpening } from '../teach/office.js';

const fsp = fs.promises; // looked up on every call, so a test can stage a race by replacing fs.promises.open

export const MAX_SAVE_BYTES = 200 * 1024 * 1024;
export const MAX_NAME_CHARS = 120;
export const MAX_COPY_NUMBER = 99;
// Files Windows Explorer acts on by itself, only because they are in a folder it shows (an icon read from a network path
// gives away his Windows sign-in, a folder's settings change): never saved there by Jarvis.
export const SHELL_FILE_TYPES = Object.freeze(['.lnk', '.url', '.website', '.scf', '.library-ms', '.searchconnector-ms', '.settingcontent-ms', '.theme', '.themepack', '.deskthemepack', 'desktop.ini', 'autorun.inf']);

const LABELS = Object.freeze({ desktop: 'Desktop', documents: 'Documents', downloads: 'Downloads' });
const FORBIDDEN = /[<>:"/\\|?*]/g;
// Control characters, and the invisible direction marks that make "txt.exe" look like "exe.txt".
const INVISIBLE = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9\u00B9\u00B2\u00B3]|lpt[0-9\u00B9\u00B2\u00B3])$/i;
const EXTENSION = /^\.[^.\s]{1,20}$/u;

const trimEnd = (s) => s.replace(/[ .]+$/, '');
// ".py" in "qr maker.py"; '' for ".bashrc", "notes" or "v2. final draft".
const extOf = (name) => { const e = path.extname(name); return EXTENSION.test(e) ? e : ''; };
const numbered = (name, n) => { const e = extOf(name); return `${name.slice(0, name.length - e.length)} (${n})${e}`; };
function* candidates(name) {
  yield name;
  for (let n = 2; n <= MAX_COPY_NUMBER; n += 1) yield numbered(name, n);
}
const megabytes = (n) => (Number(n) / 1048576).toFixed(1);
const sizeText = (n) => {
  const b = Number(n);
  if (b < 1024) return `${b} byte${b === 1 ? '' : 's'}`;
  return b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${megabytes(b)} MB`;
};

// A name Windows takes exactly as it is, or '' when nothing usable is left: the last part of a path only, no control
// characters or <>:"/\|?*, no leading space, no trailing dot or space, at most 120 characters (the extension kept), and
// never a device name (CON, NUL, COM1, LPT1 ... with any extension gets a "_" in front).
export function sanitizeFileName(raw) {
  let name = path.win32.basename(String(raw ?? '')).replace(INVISIBLE, '').replace(FORBIDDEN, '');
  name = trimEnd(name.replace(/^ +/, ''));
  if (!name) return '';
  if ([...name].length > MAX_NAME_CHARS) {
    const ext = extOf(name);
    const stem = [...name.slice(0, name.length - ext.length)].slice(0, MAX_NAME_CHARS - ext.length).join('');
    name = `${trimEnd(stem)}${ext}`;
  }
  if (RESERVED.test(name.split('.')[0].replace(/ +$/, ''))) name = `_${name}`;
  return name;
}

// The name to save under: the wanted one (it gets the source's extension when it has none), else the source's own.
function pickName(wanted, srcPath) {
  const own = sanitizeFileName(path.basename(String(srcPath))) || 'file';
  let name = sanitizeFileName(wanted);
  if (!name) name = own;
  else if (!extOf(name) && extOf(own)) name = sanitizeFileName(`${name}${extOf(own)}`);
  const lower = name.toLowerCase();
  if (SHELL_FILE_TYPES.some((t) => (t.startsWith('.') ? lower.endsWith(t) : lower === t))) {
    throw new ToolError('BLOCKED_TYPE', `${name}: Windows acts on this kind of file by itself, so it is never saved there; save it as another type, for example .txt`);
  }
  return name;
}

const checkSize = (size, label, max = MAX_SAVE_BYTES) => {
  if (size > BigInt(max)) throw new ToolError('TOO_BIG', `${label} is ${megabytes(size)} MB; at most ${max / 1048576} MB can be saved`);
  if (size === 0n) throw new ToolError('EMPTY', `${label} is empty (0 bytes); write its content first`);
};

// lstat of the source: a plain file (not a link, junction or folder) of 1 byte to 200 MB. -> its BigIntStats.
async function inspectSource(srcPath, label, max) {
  let st;
  try {
    st = await fsp.lstat(srcPath, { bigint: true });
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') throw new ToolError('NOT_FOUND', `${label} does not exist`);
    throw new ToolError('NOT_A_FILE', `${label} cannot be read as a plain file (${err.code ?? err.message})`);
  }
  if (st.isSymbolicLink()) throw new ToolError('NOT_A_FILE', `${label} is a link, not a file; only plain files are saved`);
  if (st.isDirectory()) throw new ToolError('NOT_A_FILE', `${label} is a folder; save its files one by one, or zip it first`);
  if (!st.isFile()) throw new ToolError('NOT_A_FILE', `${label} is not a plain file`);
  checkSize(st.size, label, max);
  return st;
}

async function checkFolder(dir) {
  const st = isFullPath(dir) ? await fsp.stat(dir).catch(() => null) : null;
  if (!st?.isDirectory()) throw new ToolError('NO_FOLDER', `the folder ${dir ?? '(none)'} does not exist`);
  return path.resolve(dir);
}

// Anything at all under that name (a file, a folder, a link that points nowhere) means the name is taken.
async function taken(p) {
  try {
    await fsp.lstat(p);
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

const allTaken = (name) => new ToolError('NAME_TAKEN', `${name} and ${numbered(name, 2)} up to ${numbered(name, MAX_COPY_NUMBER)} are all taken there; give another name`);

async function freeName(dir, name) {
  for (const candidate of candidates(name)) if (!(await taken(path.join(dir, candidate)))) return candidate;
  throw allTaken(name);
}

// Makes the first free name as a new, empty file. -> { handle, path, name }.
async function createNew(dir, name) {
  for (const candidate of candidates(name)) {
    const target = path.join(dir, candidate);
    if (path.dirname(target) !== dir) throw new ToolError('NOT_SAVED', `"${candidate}" is not a plain file name`);
    if (await taken(target)) continue;
    let handle;
    try {
      handle = await fsp.open(target, 'wx');
    } catch (err) {
      if (err.code === 'EEXIST') continue;
      throw err;
    }
    // Windows follows a link even when it makes a brand-new file (a dangling one sends the file to its target). So
    // before one byte is written: the name must now be a plain file, the very one this handle has open.
    let ok = false;
    try {
      const atName = await fsp.lstat(target, { bigint: true }).catch(() => null);
      const mine = await handle.stat({ bigint: true });
      ok = Boolean(atName?.isFile()) && atName.ino === mine.ino && atName.dev === mine.dev;
    } finally {
      if (!ok) await handle.close().catch(() => {});
    }
    if (!ok) throw new ToolError('NOT_SAVED', `something else appeared at ${candidate} while saving (a link?); nothing was written`);
    return { handle, path: target, name: candidate };
  }
  throw allTaken(name);
}

async function copyInto(src, out, label, max) {
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let total = 0;
  for (;;) {
    const { bytesRead } = await src.read(buf, 0, buf.length, total);
    if (bytesRead === 0) return total;
    total += bytesRead;
    if (total > max) throw new ToolError('TOO_BIG', `${label} grew over ${max / 1048576} MB while it was being saved`);
    let done = 0;
    while (done < bytesRead) done += (await out.write(buf, done, bytesRead - done)).bytesWritten;
  }
}

// Copies srcPath into destDir as a NEW file and never replaces anything. -> { path, name, bytes }, with the real final
// name. Throws ToolError: NOT_FOUND, NOT_A_FILE, TOO_BIG, EMPTY, NO_FOLDER, BLOCKED_TYPE, NAME_TAKEN or NOT_SAVED.
// destDir is trusted to be a known folder: the save_to tool only ever passes one. maxBytes: more only for a job's own work folder (download).
export async function saveNewFile(srcPath, destDir, wantedName, { maxBytes = MAX_SAVE_BYTES } = {}) {
  const label = path.basename(String(srcPath));
  const checked = await inspectSource(srcPath, label, maxBytes);
  const dir = await checkFolder(destDir);
  const name = pickName(wantedName, srcPath);
  const src = await fsp.open(srcPath, 'r');
  try {
    // The very file lstat saw: a link or another file swapped in since then is refused.
    const opened = await src.stat({ bigint: true });
    if (!opened.isFile() || opened.ino !== checked.ino || opened.dev !== checked.dev) {
      throw new ToolError('NOT_A_FILE', `${label} changed while it was being saved; try again`);
    }
    checkSize(opened.size, label, maxBytes);
    const out = await createNew(dir, name);
    let bytes;
    try {
      bytes = await copyInto(src, out.handle, label, maxBytes);
      await out.handle.close();
    } catch (err) {
      await out.handle.close().catch(() => {});
      await fsp.unlink(out.path).catch(() => {}); // only the half-written file this call made itself
      throw err;
    }
    await copyInternetMark(srcPath, out.path);
    return { path: out.path, name: out.name, bytes };
  } finally {
    await src.close().catch(() => {});
  }
}

// A short text of his as a new file ("make a note on desktop call mom at 6"). -> { path, name, bytes }
export async function writeNewFile(destDir, name, text) {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'jarvis-note-'));
  try { const at = path.join(tmp, 'note.txt'); await fsp.writeFile(at, text, { flag: 'wx' }); return await saveNewFile(at, destDir, name); } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
}

// The same for him, and the one door every file of a job goes through: a program of a skill from outside stays in the box, an Office file is looked at (the copy he gets, so that nobody
// can change it in between), and a web page takes its own style, scripts and pictures along, inside the one file. -> also needs: what still has to lie beside it
export async function saveForHim(srcPath, destDir, wantedName, workspace) {
  if (workspace && await fromOutside(srcPath, workspace)) throw new ToolError('NEEDS_MORE', `${path.basename(srcPath)} ${FROM_OUTSIDE}`);
  if (workspace && (OFFICE.test(srcPath) || OFFICE.test(wantedName ?? ''))) {
    const name = pickName(wantedName, srcPath); const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'jarvis-office-'));
    try { const copy = (await saveNewFile(srcPath, tmp, name)).path; await staysHere(copy, name, workspace); return { ...(await saveNewFile(copy, destDir, name)), needs: [] }; } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
  }
  const page = workspace ? onePage(srcPath, workspace) : null; if (!page?.took.length) return { ...(await saveNewFile(srcPath, destDir, wantedName)), needs: page?.left ?? [] };
  const name = pickName(wantedName, srcPath); const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'jarvis-page-')); const whole = path.join(tmp, 'page.html');
  try {
    await fsp.writeFile(whole, page.html, { flag: 'wx' }); const saved = await saveNewFile(whole, destDir, name);
    await copyInternetMark(srcPath, saved.path); return { ...saved, needs: page.left };
  } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
}

// A program that reaches into the work folder (a script of a skill, a path of the box) runs there and nowhere else.
const PROGRAM = /\.(?:pyw?|[cm]?js|bat|cmd|ps1|sh|html?)$/i;
const sourceOf = async (file) => { if (!PROGRAM.test(file)) return ''; try { const st = await fsp.stat(file); return st.size > 2 * 1024 * 1024 ? '' : await fsp.readFile(file, 'utf8'); } catch { return ''; } };
// A program that came with a skill from outside runs in the work box and nowhere else, also under another name
const FROM_OUTSIDE = 'came with a skill from outside and runs only in the work box. Save what it made, not the program.';
const same = (t) => t.replace(/\s+/g, ' ').trim();
export async function fromOutside(file, workspace) {
  const mine = same(await sourceOf(file)); if (!mine) return false; const at = path.join(workspace, '.skills', 'added'); const all = await fsp.readdir(at, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const f of all) if (f.isFile() && same(await sourceOf(path.join(f.parentPath, f.name))) === mine) return true; return false;
}
// The work box has no internet, but Word and Excel on his PC have: a file that gets a picture, a template or a number from somewhere when he opens it could carry his text out in the address.
const OFFICE = /\.(?:do[ct][xm]?|pp[st][xm]?|pot[xm]|xl[st][xmb]?)$/i; const looked = new Map(); // what was looked at already: a save asks three times
async function staysHere(file, rel, workspace) {
  const s = await fsp.stat(file); const key = `${file}|${s.size}|${s.mtimeMs}`; if (!looked.has(key)) { if (looked.size > 20) looked.clear(); looked.set(key, onOpening(await fsp.readFile(file))); } const out = looked.get(key);
  if (out === 'away' || (out && fs.existsSync(path.join(workspace, '.skills', 'added')))) throw new ToolError('REACHES_OUT', `${rel} ${out === 'away' ? 'gets something from the internet or from another program when it is opened' : 'has a macro in it or cannot be looked at'}. Put the pictures and the numbers into the file itself (no linked picture, no linked template, no WEBSERVICE or DDE, no macro), then save it.`);
}
export const tiedToJob = async (file) => /(?<![\w-])\.skills(?=[\\/'"])|\/home\/agent\//.test(await sourceOf(file));
// its own modules that lie beside it: they have to be handed over too
async function modulesBeside(file) {
  const names = [...(await sourceOf(file)).matchAll(/^\s*(?:from|import)\s+([A-Za-z_]\w*)/gm)].map((m) => `${m[1]}.py`);
  return [...new Set(names)].filter((n) => n !== path.basename(file) && fs.existsSync(path.join(path.dirname(file), n))).slice(0, 5);
}

export function createDeliverTools({ knownFolders }) {
  const mine = new Map(); // job -> Map(the file it saved -> { path, name, size, mtimeMs }): a better version of its own file takes the place of the first one
  // places: a job that is only practice (homework/practice.js) saves into folders of its own, never into his
  async function folderOf(place, places) {
    const folders = places ?? await knownFolders.get();
    const dir = folders?.[place] ?? null;
    if (dir) return dir;
    throw new ToolError('NO_FOLDER', folders
      ? `your ${LABELS[place]} folder was not found on this PC, so nothing was saved`
      : `Windows did not say where your ${LABELS[place]} is, so nothing was saved`);
  }

  // Everything a save needs, checked without writing: the file as given is not a link (the registry already followed
  // it to its real place inside the work folder), the real file is plain and 1 byte to 200 MB, the place is known, and
  // the name is allowed.
  async function plan({ path: given, pathAbs, place, name }, { workspace, places }) {
    const rel = relativeTo(workspace, pathAbs);
    const asGiven = await fsp.lstat(path.resolve(fs.realpathSync.native(workspace), given)).catch(() => null);
    if (asGiven?.isSymbolicLink()) throw new ToolError('NOT_A_FILE', `${given} is a link, not a file; only plain files are saved`);
    const st = await inspectSource(pathAbs, rel);
    if (await tiedToJob(pathAbs)) throw new ToolError('NEEDS_MORE', `${rel} uses a file that exists only in your work folder (.skills or a path of the box), so it would not run on his PC. Write what it needs into the program itself, test it again, then save it.`);
    if (await fromOutside(pathAbs, workspace)) throw new ToolError('NEEDS_MORE', `${rel} ${FROM_OUTSIDE}`);
    if (OFFICE.test(pathAbs) || OFFICE.test(name ?? '')) await staysHere(pathAbs, rel, workspace);
    const dir = await folderOf(place, places);
    return { rel, bytes: st.size, dir, name: pickName(name, pathAbs) };
  }

  return [defineTool({
    name: 'save_to',
    description: "Save a finished file from your work folder to the owner's Desktop, Documents or Downloads as a new file. Nothing of his is replaced: a taken name gets (2), (3) and so on, so tell the owner the name this returns. Saved again in the same job, it takes the place of your own first version.",
    inputSchema: z.object({
      path: z.string().min(1).describe('The finished file in your work folder, for example "qr_maker.py"'),
      place: z.string().trim().toLowerCase().pipe(z.enum(PLACES)).describe('Where to save it: desktop, documents or downloads'),
      name: z.preprocess((v) => (v === null ? undefined : v), z.string().optional()).describe("A file name to use there; leave it out to keep the file's own name"),
    }),
    pathArgs: ['path'],
    readOnly: false,
    risk: 'low',
    // the folder it goes to: a stricter setting of his for that folder counts
    facts: async ({ place }, ctx) => ({ folders: await folderOf(place, ctx?.places).then((d) => [d], () => []) }),
    precheck: async (args, ctx) => {
      const p = await plan(args, ctx);
      await freeName(p.dir, p.name);
      return null;
    },
    // The card: one short question, then the details.
    preview: async (args, ctx) => {
      try {
        const p = await plan(args, ctx);
        const free = await freeName(p.dir, p.name);
        return [
          `Save ${free} (${sizeText(p.bytes)}) to your ${LABELS[args.place]}?`,
          `From the work folder: ${p.rel}`,
          `To: ${path.join(p.dir, free)}`,
          free === p.name ? 'It is a new file; nothing there is replaced.' : `${p.name} is already there and stays as it is; nothing there is replaced.`,
        ].join('\n');
      } catch (err) {
        return `save_to ${args.path} (refused: ${err.message})`;
      }
    },
    execute: async (args, ctx) => {
      const p = await plan(args, ctx);
      const own = mine.get(ctx.runId) ?? new Map(); const key = path.join(p.dir, p.name).toLowerCase(); const had = own.get(key);
      const same = had && await fsp.lstat(had.path).then((s) => s.isFile() && s.size === had.size && s.mtimeMs === had.mtimeMs, () => false); // (he has not touched it since)
      const { needs, ...first } = await saveForHim(args.pathAbs, p.dir, args.name, ctx.workspace); let saved = first; const beside = [...await modulesBeside(args.pathAbs), ...needs].slice(0, 5);
      if (same) { try { await fsp.rename(saved.path, had.path); saved = { ...saved, path: had.path, name: had.name }; } catch { /* open in a program: then it stays beside it */ } }
      if (ctx.runId) { const s = await fsp.lstat(saved.path); own.set(key, { path: saved.path, name: saved.name, size: s.size, mtimeMs: s.mtimeMs }); mine.set(ctx.runId, own); if (mine.size > 40) mine.delete(mine.keys().next().value); }
      return {
        saved: true, place: args.place, name: saved.name, path: saved.path, bytes: saved.bytes,
        ...(saved.name === p.name || same ? {} : { note: `${p.name} was already there and stays as it is, so this file is ${saved.name}.` }),
        ...(beside.length ? { note: `It needs ${beside.join(' and ')} beside it: save that too, to the same place.` } : {}),
        changedFiles: [], // the work folder did not change: the agent loop must not check or list this Desktop path as a work file
      };
    },
    shown: (result) => ({ ...result, path: undefined }), // the full path has the name of his Windows account in it
  })];
}
