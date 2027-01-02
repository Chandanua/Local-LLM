// "see hall ticket", "my marks", "what class do I have on Wednesday": files of his, found by the words he says instead of their exact names. Only names are read here, never
// what is in the files: Desktop, Documents and Downloads, four folders deep. Locked places, secret names and program folders stay out.
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { PLACES, placeWord } from '../sandbox/known-folders.js';
import { SKIP_FOLDERS } from './copy.js';
import { LEAVE, PROJECT } from './kinds.js';

const fsp = fs.promises;
// "expenses" and "expense", "classes" and "class" are one word
const one = (w) => (w.length < 4 ? w : /ies$/.test(w) ? `${w.slice(0, -3)}y` : /(?:x|z|ch|sh|ss)es$/.test(w) ? w.slice(0, -2) : /[^su]s$/.test(w) ? w.slice(0, -1) : w);
const split = (t) => String(t).normalize('NFKC').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const set = (words) => new Set(words.split(' '));
const EMPTY = set('a an the of to and or for in on at by with from my your our his her is are was be it this that me i file files document documents doc docs folder please');
const LOOSE = set('final new latest old version v copy edited updated draft full scan scanned img image whatsapp screenshot download downloaded'); // in a name these may be there or not
const TYPE = { pdf: 'pdf', csv: 'csv', excel: 'xlsx xls csv', sheet: 'xlsx xls csv', spreadsheet: 'xlsx xls csv', xlsx: 'xlsx', word: 'docx doc', docx: 'docx', ppt: 'pptx ppt', pptx: 'pptx', powerpoint: 'pptx ppt', presentation: 'pptx ppt', slide: 'pptx ppt', txt: 'txt', text: 'txt md', photo: 'jpg jpeg png heic webp', picture: 'jpg jpeg png heic webp', pic: 'jpg jpeg png heic webp', image: 'jpg jpeg png heic webp', zip: 'zip', html: 'html htm' };
// words that stand for a paper of his: one of them makes "dbms notes" a file, and "my marks" the newest one of that kind
const PAPER = set('note assignment ticket report letter resume mark timetable schedule expense invoice bill receipt list syllabus certificate form record plan budget statement payslip homework idea todo pass card');
// what he says -> what such a file is called. Two words in one string: both have to be in the name.
const ALSO = { score: 'mark', grade: 'mark', result: 'mark', marksheet: 'mark', got: 'mark', get: 'mark', class: 'timetable|class schedule', lecture: 'timetable|class schedule', period: 'timetable|class schedule', lab: 'timetable|class schedule', schedule: 'timetable', spend: 'expense', spent: 'expense', spending: 'expense', cv: 'resume', biodata: 'resume', exam: 'hall ticket|admit card|exam timetable|exam schedule', test: 'hall ticket|admit card|exam timetable', bill: 'invoice|receipt', invoice: 'bill', receipt: 'bill', task: 'todo', homework: 'assignment' };
const NEEDS_ME = set('got get class lecture period lab exam test spend spent spending score grade result task'); // everyday words: they name a file only in a question about himself
const ME = /\b(?:i|my|mine|we|our)\b/i; const ASKING = /^(?:what|which|who|whose|where|when|how|is|are|am|was|were|do|does|did|have|has|tell|show|check|see|look|read|find|say|give)\b|\?\s*$|\bcheck\b/i;
const MAKES = /^(?:make|create|write|generate|build|design|draw|prepare|draft|compose|plan|develop|code|start|play|sing|learn)\b/i;
// behind these words stands what he dictates, not what he talks about
const DICTATED = /\b(?:saying|that says|with the text|with text|called|named|titled)\b[\s\S]*$|["“][^"”]*["”]/gi;

const copyMark = (stem) => / ?\((\d{1,2})\)$| ?- copy(?: \(\d+\))?$|^copy of |[ _-]copy$/i.test(stem);
const entryOf = (place, dir, name) => {
  const ext = path.extname(name); const bare = name.slice(0, name.length - ext.length); const copy = copyMark(bare); const words = split(bare.replace(/ ?\(\d{1,2}\)$| ?- copy(?: \(\d+\))?$|^copy of |[ _-]copy$/gi, '')).map(one);
  const must = [...new Set(words.filter((w) => w.length > 1 && !EMPTY.has(w) && !LOOSE.has(w) && !/^\d+$/.test(w)))]; const may = [...new Set(words.filter((w) => !must.includes(w) && !EMPTY.has(w)))];
  return { path: path.join(dir, name), name, place, ext: ext.slice(1).toLowerCase(), copy, must, may };
};

export function createByWords({ knownFolders, lock = () => null, ms = 900, keep = 15_000, depth = 4, now = Date.now }) {
  let held = null;
  async function walk() {
    const known = (await Promise.resolve(knownFolders.get()).catch(() => null)) ?? {}; const end = now() + ms; const out = []; const seen = new Set();
    let level = PLACES.filter((p) => known[p]).map((p) => ({ place: p, dir: known[p], d: 0 }));
    while (level.length && now() < end) {
      const next = [];
      for (let i = 0; i < level.length && now() < end; i += 16) {
        await Promise.all(level.slice(i, i + 16).map(async ({ place, dir, d }) => {
          const key = dir.toLowerCase(); if (seen.has(key)) return; seen.add(key);
          let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
          if (d && entries.some((e) => PROJECT.test(e.name))) return; // the files of a program have names that mean nothing to him
          for (const e of entries) {
            if (/^[.$~]/.test(e.name)) continue; const full = path.join(dir, e.name);
            if (e.isDirectory()) { if (d + 1 < depth && !SKIP_FOLDERS.has(e.name.toLowerCase()) && !lock(full)) next.push({ place, dir: full, d: d + 1 }); } else if (e.isFile() && !LEAVE.test(e.name) && !isSecretPath(e.name)) out.push(entryOf(place, dir, e.name));
          }
        }));
      }
      level = next;
    }
    return out;
  }
  const list = async () => { if (!held || now() - held.at > keep) held = { at: now(), files: walk().catch(() => []) }; return held.files; };
  const timed = async (hits) => (await Promise.all(hits.map(async (h) => { try { if (lock(h.path)) return null; const s = await fsp.lstat(h.path); return s.isFile() ? { ...h, size: s.size, mtimeMs: s.mtimeMs } : null; } catch { return null; } }))).filter(Boolean);
  const newest = (a, b) => b.mtimeMs - a.mtimeMs;

  // his whole message -> null | { files: [{ path, name, place }], others: [full paths with the same words] }
  async function find(message) {
    const text = String(message ?? '').replace(DICTATED, ' '); const words = split(text); if (!words.length || words.length > 120) return null;
    const flat = words.map(one); const me = ME.test(text); const asking = ASKING.test(text.trim()); const making = MAKES.test(text.trim());
    const at = new Map(); const put = (w, i) => { if (!at.has(w)) at.set(w, []); at.get(w).push(i); }; flat.forEach(put);
    for (let i = 0; i + 1 < flat.length; i += 1) { const both = words[i] + words[i + 1]; if (both === 'timetable' || (both === 'todo' && (['my', 'the'].includes(words[i - 1]) || ['list', 'file', 'note', 'notes'].includes(words[i + 2])))) put(both, i); }
    if (!(me || flat.some((w) => PAPER.has(w) || Object.hasOwn(TYPE, w)) || at.size > 1)) return null;
    const also = new Map(); // a word of a name -> where he said something that stands for it
    for (const [i, w] of flat.entries()) for (const group of (Object.hasOwn(ALSO, w) && !(NEEDS_ME.has(w) && !(me && asking)) ? ALSO[w].split('|') : [])) { const parts = group.split(' '); also.set(group, { i, parts }); }
    const before = (i) => words[i - 1] ?? ''; const named = PLACES.find((p) => new RegExp(`\\b(?:in|on|from|of|inside)\\s+(?:my |the )?${p}\\b`, 'i').test(text)) ?? null;
    const hits = [];
    for (const f of await list()) {
      if (!f.must.length) continue; const spots = new Map(); let word = 0;
      for (const w of f.must) { if (at.has(w)) { spots.set(w, at.get(w)); word += 1; } }
      for (const { i, parts } of also.values()) if (parts.every((p) => f.must.includes(p)) && !parts.every((p) => spots.has(p))) for (const p of parts) if (!spots.has(p)) spots.set(p, [i]);
      if (!spots.size) continue;
      const all = spots.size === f.must.length; const more = f.may.filter((w) => at.has(w)); const first = [...spots.values()].flat();
      // the words as near to each other as he said them
      const near = first.map((s) => [...spots.values()].map((l) => l.reduce((a, b) => (Math.abs(b - s) < Math.abs(a - s) ? b : a)))).sort((a, b) => (Math.max(...a) - Math.min(...a)) - (Math.max(...b) - Math.min(...b)))[0];
      const from = Math.min(...near); const to = Math.max(...near); const wide = to - from + 1; const close = wide <= spots.size + 2;
      const type = [from - 1, from - 2, to + 1].some((i) => Object.hasOwn(TYPE, flat[i] ?? '') && TYPE[flat[i]].split(' ').includes(f.ext));
      const mark = ['my', 'the', 'see', 'from', 'using', 'open', 'read', 'check'].includes(before(from)) || type; const aNew = ['a', 'an', 'another', 'new', 'some'].includes(before(from)) || (words[from - 2] === 'a' && !mark);
      const real = [...spots.keys()].filter((w) => at.has(w)); const paper = real.some((w) => PAPER.has(w)); let score = 0;
      if (all && real.length >= 2 && close && !aNew && !(making && !mark && !/\b(?:from|of|using|out of|based on|with)\s+(?:my |the )?$/i.test(words.slice(0, from).join(' ')))) score = 100;
      else if (all && f.must.length === 1 && real.length === 1 && !aNew && f.must[0].length > 3 && (before(from) === 'my' || type || (paper && mark && !making))) score = 90;
      else if (!all && real.length >= 2 && close && !aNew && (paper || more.length) && (mark || !making)) score = 50 + Math.round((20 * spots.size) / f.must.length);
      else if (all && !real.length && before(from) === 'my') score = 85; // "my cv"
      else if (spots.size > real.length && me && asking && !making) score = all ? 40 : 30; // "how much did I spend on food": the newest file of that kind
      else if (!all && paper && me && real.some((w) => PAPER.has(w) && ['my', 'our'].includes(before(at.get(w)[0]))) && !making) score = 20;
      if (!score) continue;
      hits.push({ ...f, score: score + 4 * real.length + more.length + (type ? 3 : 0) + (named === f.place ? 2 : 0), spots: new Set(near), all });
    }
    if (!hits.length) return null;
    const wantsCopies = /\b(?:duplicates?|copy|copies|twice|both|double)\b/i.test(text); const good = (await timed(hits)).filter((h) => wantsCopies || !h.copy || !hits.some((x) => !x.copy && x.must.join() === h.must.join() && x.ext === h.ext)).sort((a, b) => b.score - a.score || newest(a, b));
    const files = []; const others = [];
    for (const h of good) {
      const same = files.find((f) => [...h.spots].some((i) => f.spots.has(i)));
      if (!same) { if (!files.length || (h.all && h.score >= 90) || (h.score >= 50 && files[0].score < 100)) files.push(h); continue; }
      if (wantsCopies && h.must.join() === same.must.join()) files.push(h); else if (h.score === same.score) others.push(h.path);
    }
    return { files: files.slice(0, 8).map(({ path: p, name, place }) => ({ path: p, name, place })), others: others.slice(0, 5) };
  }

  // the words for one thing ("the os assignment", "hall ticket (1).pdf") -> the files whose names have all of them, the ones with the fewest other words
  const matching = async (phrase, { whole = true } = {}) => {
    const text = String(phrase ?? '').replace(new RegExp(`\\s+(?:in|on|from|of|inside)\\s+(?:my |the )?(?:${PLACES.join('|')})(?: folder)?\\b`, 'gi'), ' ').replace(/["“”]/g, ' ').trim(); const place = placeWord(/\b(?:in|on|from|of|inside)\s+(?:my |the )?(desktop|documents|downloads)\b/i.exec(phrase ?? '')?.[1]);
    const exact = !whole ? [] : (await list()).filter((f) => f.name.toLowerCase() === text.toLowerCase() || f.name.slice(0, -f.ext.length - 1).toLowerCase() === text.replace(/^(?:the|my) /i, '').toLowerCase()); if (exact.length) return timed(exact);
    const words = split(text).map(one); const type = words.filter((w) => Object.hasOwn(TYPE, w)); const want = [...new Set(words.filter((w) => !EMPTY.has(w) && !type.includes(w)))]; if (!want.some((w) => w.length > 1)) return [];
    const fits = (f) => want.every((w) => f.must.includes(w) || f.may.includes(w) || (Object.hasOwn(ALSO, w) && ALSO[w].split('|').some((g) => g.split(' ').every((p) => f.must.includes(p)))));
    let hits = (await list()).filter((f) => fits(f) && (!type.length || type.some((t) => TYPE[t].split(' ').includes(f.ext)))); if (!hits.length && type.length) hits = (await list()).filter(fits);
    if (place && hits.some((f) => f.place === place)) hits = hits.filter((f) => f.place === place);
    return timed(hits);
  };
  const named = async (phrase) => { const hits = await matching(phrase); const plain = /\(\d+\)|\bcopy\b|\bduplicate\b/i.test(phrase) ? hits : hits.filter((h) => !h.copy || !hits.some((x) => !x.copy && x.must.join() === h.must.join() && x.ext === h.ext)); const few = Math.min(...plain.map((h) => h.must.length)); const close = plain.filter((h) => h.must.length === few); return (close.length === 1 ? close : plain).sort(newest); };
  const copies = async (phrase) => { const hits = await matching(String(phrase).replace(/\b(?:duplicates?|copy|copies|extra|double|second)\b(?: of)?/gi, ' '), { whole: false }); const few = Math.min(...hits.map((h) => h.must.length)); const close = hits.filter((h) => h.must.length === few); const key = (h) => `${h.must.join()}.${h.ext}`; return close.filter((h) => key(h) === key(close[0])).sort((a, b) => a.copy - b.copy || a.mtimeMs - b.mtimeMs); };
  return { find, named, copies, list, forget: () => { held = null; } };
}
