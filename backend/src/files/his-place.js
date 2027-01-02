// A place of his, as he or a brain says it: "downloads", "my Desktop/list.txt", "C:\Users\<him>\Desktop\x" (on this laptop Windows keeps his Desktop in OneDrive), or only a
// name: "hall ticket.pdf". One meaning -> the real place, with every check of place.js. Several -> the names, so the next call can say which one.
import fs from 'node:fs';
import path from 'node:path';
import { inKnown, PLACES, placeWord } from '../sandbox/known-folders.js';
import { PlaceError, realPlace } from './place.js';

const flat = (t) => String(t).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const stem = (n) => n.replace(/\.[a-z0-9]{1,5}$/i, '');
const LIKE = 'His folders are desktop, documents and downloads (like “downloads/list.csv”), or give a full path.';

// Things with this name that lie directly in his Desktop, Documents and Downloads, or one folder deeper.
export function namedHere(name, known) {
  const want = flat(name); if (want.length < 3 || /[\\/:]/.test(name)) return []; const hits = [];
  for (const top of new Set(PLACES.map((p) => known?.[p]).filter(Boolean))) {
    const level = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !/^[.$~]/.test(e.name)); } catch { return []; } };
    const here = level(top); const all = [...here.map((e) => [top, e]), ...here.filter((e) => e.isDirectory()).slice(0, 60).flatMap((e) => level(path.join(top, e.name)).map((x) => [path.join(top, e.name), x]))];
    for (const [dir, e] of all) if (e.isFile() || e.isDirectory()) { const good = flat(e.name) === want ? 2 : e.isFile() && flat(stem(e.name)) === want ? 1 : 0; if (good) hits.push({ path: path.join(dir, e.name), good }); }
  }
  return hits.filter((h) => h.good === Math.max(...hits.map((x) => x.good))).map((h) => h.path);
}

export async function hisPlace(raw, { knownFolders, lock = () => null, write = false, home } = {}) {
  const text = String(raw ?? '').trim(); const open = (p) => realPlace(p, { lock, write });
  const known = (await Promise.resolve(knownFolders?.get?.()).catch(() => null)) ?? {}; const word = placeWord(text); if (word && known[word]) return open(known[word]);
  const there = inKnown(text, known, home ? { home } : {}); if (there && Object.values(known).includes(there)) return open(there); // (the bare folder: Windows' own word for it counts)
  let first; try { return open(raw); } catch (err) { first = err; }
  if (there) try { return open(there); } catch (err) { if (err.code !== 'NOT_FOUND') throw err; first = err; }
  if (/^[a-z]:|^[\\/]{2}/i.test(text)) throw first;
  const hits = there ? [] : namedHere(text, known); if (hits.length === 1) return open(hits[0]);
  if (hits.length) throw new PlaceError('SEVERAL', `“${text}” can be ${hits.slice(0, 6).join(' or ')}. Give the full path of the one he means.`);
  throw first.code === 'BAD_PATH' && text ? new PlaceError('NOT_FOUND', `“${text}” is not there. ${LIKE}`) : first;
}
