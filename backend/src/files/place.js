// MASTER I 3.5: a folder or file of his, named by him. What counts is the one real place: a path that is spelled in a way that could mean something else (links,
// "..", other computers, device names, hidden streams, short names, dots at the end) is refused, never repaired.
import fs from 'node:fs';
import path from 'node:path';

export class PlaceError extends Error { constructor(code, message) { super(message); this.code = code; } }
const DEVICE = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])(?:\..*)?$/i;
const no = (message, code = 'BAD_PATH') => { throw new PlaceError(code, message); };

// The words of a path, without looking at the disk. -> the plain path, or throws
export function plainPath(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 1000) no('that is not a path');
  if (/[\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]/u.test(raw)) no('that path has hidden signs in it');
  const text = raw.trim();
  if (/^[\\/]{2}/.test(text)) no('that path leads to another computer or a device');
  if (!/^[a-z]:[\\/]/i.test(text)) no('that is not a full path on this PC');
  if (/[:*?"<>|]/.test(text.slice(2))) no('that path has a sign no file name can have');
  const parts = text.slice(3).split(/[\\/]+/).filter(Boolean);
  for (const p of parts) {
    if (/^\.+$/.test(p)) no('a path with “..” in it is not used');
    if (/[. ]$/.test(p) || /^ /.test(p)) no('a name in that path starts or ends with a dot or a space');
    if (DEVICE.test(p)) no(`“${p}” is a device of Windows, not a file`);
  }
  return `${text[0].toUpperCase()}:\\${parts.join('\\')}`;
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
// His Windows folder is "Ann  B" with two blanks, and a small brain writes one. When a part of the path is not there, and exactly one thing in that folder has the same
// name apart from how many blanks (and which kind), that one is meant. Anything else stays refused.
const blanks = (t) => t.normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();
function butForBlanks(wanted, fsImpl) {
  let at = wanted.slice(0, 3);
  for (const p of wanted.slice(3).split('\\').filter(Boolean)) {
    let names; try { names = fsImpl.readdirSync(at); } catch { return null; }
    const exact = names.find((n) => same(n, p)); const like = exact ? [exact] : names.filter((n) => blanks(n) === blanks(p));
    if (like.length !== 1) return null;
    at = path.win32.join(at, exact ? p : like[0]);
  }
  return at;
}
// -> { path, isFolder, stat }. It exists, and its real place is exactly what the words say: no link, no short name, no other drive behind it. lock(path, { write }) -> null or { reason }
export function realPlace(raw, { lock = () => null, write = false, fsImpl = fs } = {}) {
  let wanted = plainPath(raw);
  const early = lock(wanted, { write }); if (early) no(early.reason, 'LOCKED');
  let stat; let real;
  if (/\s/u.test(wanted) && !fsImpl.existsSync(wanted)) wanted = butForBlanks(wanted, fsImpl) ?? wanted;
  try { stat = fsImpl.lstatSync(wanted); real = fsImpl.realpathSync.native(wanted); } catch (err) { no(err.code === 'ENOENT' || err.code === 'ENOTDIR' ? `${wanted} is not there` : `${wanted} cannot be opened (${err.code ?? err.message})`, 'NOT_FOUND'); }
  if (stat.isSymbolicLink() || !same(real.replace(/\\$/, ''), wanted.replace(/\\$/, ''))) no(`${wanted} is only a link or a short name for another place`, 'LINK');
  const late = lock(real, { write }); if (late) no(late.reason, 'LOCKED');
  if (!stat.isFile() && !stat.isDirectory()) no(`${wanted} is neither a file nor a folder`);
  return { path: real, isFolder: stat.isDirectory(), stat };
}

// A place inside a folder that was checked: every step between the two is a plain folder. Both "/" and "\" part the names. The last part may not exist yet.
export function insidePlace(root, rel, { fsImpl = fs } = {}) {
  const parts = String(rel).split(/[\\/]+/).filter(Boolean);
  if (!parts.length) no('no file name');
  plainPath(`C:\\${parts.join('\\')}`); // before joining: a join would quietly resolve “..”
  const full = plainPath(path.win32.join(root, ...parts));
  if (!same(full, path.win32.join(root, ...parts))) no('that path is spelled in an odd way');
  let at = root;
  for (const [i, p] of parts.entries()) {
    at = path.win32.join(at, p);
    let st = null;
    try { st = fsImpl.lstatSync(at); } catch (err) { if (err.code !== 'ENOENT') throw err; break; }
    if (st.isSymbolicLink()) no(`${at} is a link`, 'LINK');
    if (i < parts.length - 1 && !st.isDirectory()) no(`${at} is not a folder`);
  }
  return full;
}
