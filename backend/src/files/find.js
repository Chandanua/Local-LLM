// MASTER I 3.5: "fix the typo in my report on E:", "work in my StayNet folder": a name or a path in his own words is enough. Fixed rules find the place; nothing
// here opens a file. Two equally good ones: the one changed last, and he is told which one it was.
import fs from 'node:fs';
import path from 'node:path';
import { isSecretPath } from '../permissions/secret-names.js';
import { placeWord } from '../sandbox/known-folders.js';
import { SKIP_FOLDERS } from './copy.js';
import { realPlace } from './place.js';

const fsp = fs.promises;
const flat = (t) => String(t).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const EXT = 'txt|md|docx?|xlsx?|pptx?|pdf|csv|json|ya?ml|xml|html?|css|jsx?|tsx?|mjs|py|ipynb|java|kt|c|cc|cpp|h|cs|go|rs|rb|php|sh|bat|ps1|sql|toml|ini|log|png|jpe?g|gif|webp|svg|mp3|wav|mp4|mkv|mov|zip|srt|tex|rtf|odt|epub';
// a path ends where the next one begins ("compare E:\a.csv and E:\b.csv")
const FULL = /(["'“‘]?)(?<![a-z0-9])([a-z]:[\\/](?:(?!\s["'“‘]?[a-z]:[\\/])[^"'”’<>|?*\n])*)/gi;
// an address on the web names nothing on this PC ("https://…/a.pdf" is no drive s: and no file of his)
const WEB = /\b(?:https?|ftp):\/\/[^\s"'<>]+|\bwww\.[^\s"'<>]+|\b[\w-]+\.(?:org|com|in|net|io|dev|gov|edu)\/[^\s"'<>]+/gi;
const NAMED_FILES = new RegExp(`(?:["'“‘]([^"'”’\\\\/:]{1,120}\\.(?:${EXT}))["'”’])|((?:[\\p{L}\\p{N}_()\\[\\]&+#@-][\\p{L}\\p{N}_.()\\[\\]&+#@-]*)\\.(?:${EXT}))(?![\\w])`, 'giu');
const FOLDER = /^[\s\S]*\b(?:my|the|in|into|from|inside)\s+["'“‘]?([\p{L}\p{N}][\p{L}\p{N} _.&+#-]{0,60}?)["'”’]?\s+(?:folder|directory|project|repo(?:sitory)?)\b/iu;
const FOLDER_CALLED = /\b(?:folder|directory|project|repo(?:sitory)?)\s+(?:called\s+|named\s+)?["'“‘]([^"'”’\\/:]{1,80})["'”’]|\b(?:folder|directory|project|repo(?:sitory)?)\s+(?:called|named)\s+([\p{L}\p{N}][\p{L}\p{N}_.&+#-]{0,60})/iu;
const PROJECT = /\b(?:[Pp]roject|[Rr]epo|[Ff]older)\s+([A-Z][\w.&+#-]{1,60})/;
const KNOWN = /\b(?:my|the)\s+(?:(?:entire|whole|complete|full)\s+)?(desktop|documents|downloads)\b|\b(?:my|the|in|from|of)\s+(?:(?:entire|whole|complete|full)\s+)?(pictures|photos|music|videos)\s+folder\b/i;
const DOC = /\b(?:in|of|from|on|at|open|read|fix|edit|update|change|improve|shorten|translate|summari[sz]e|check|correct|proofread|rename|rewrite|sort)\s+(?:the\s+\w+\s+(?:in|of)\s+)?my\s+([\p{L}\p{N}][\p{L}\p{N} _-]{0,50}?)(?:\s+(?:file|document|doc|sheet|spreadsheet|presentation|slides|pdf|notes?))?(?=\s+(?:on|in|from|to|into|and|so|by|with|for)\b|[.,!?]|$)/iu;
const DRIVE = /\b(?:on|in|from|at)\s+(?:my\s+|the\s+)?(?:drive\s+)?([c-z])(?::(?![\\/]\w)|\s+drive\b)/i;
const NOT_A_NAME = /^(?:own|new|other|same|whole|entire|complete|full|current|work|safe|work ?space|recycle|this|that|it|desktop|documents|downloads|mail|e-?mail|inbox|calendar|screen|clipboard|memory|computer|laptop|pc|phone|life|name|day|head|friend|mom|dad|boss)$/i;

const plainQuotes = (t) => String(t ?? '').replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'");
// What his words name. -> { paths: [text], files, folder, doc, known, drive }
export function namesIn(message) {
  const text = plainQuotes(message).replace(WEB, ' ');
  const paths = [...text.matchAll(FULL)].map((m) => m[2]);
  const rest = text.replace(FULL, ' ');
  const folder = (FOLDER_CALLED.exec(rest)?.slice(1).find(Boolean) ?? FOLDER.exec(rest)?.[1] ?? PROJECT.exec(rest)?.[1])?.replace(/^(?:(?:my|the|entire|whole|complete|full)\s+)+/i, '').trim();
  const named = [...new Set([...rest.matchAll(NAMED_FILES)].map((m) => m[1] ?? m[2]))].slice(0, 8); const doc = DOC.exec(rest)?.[1]?.trim();
  // "make hello.txt", "save it as b.pdf", "convert a.docx to b.pdf": that one is to be made, not to be found
  const toMake = (f) => { const at = rest.indexOf(f); return /(?:\b(?:called|named|as|to|into)|^\W*(?:please\s+)?(?:make|create|write|generate|build|save|draw)(?:\s+(?:me|a|an|the|new|file|empty|small|short|simple))*)\s+["']?$/i.test(rest.slice(0, at)); };
  const files = named.filter((f) => !toMake(f));
  const ok = (n) => (n && !NOT_A_NAME.test(n) ? n : null);
  const isPlace = (d) => / (?:folder|directory)$/i.test(d ?? '') || placeWord(d); // ("in my Downloads folder" names no document)
  return { paths, files, file: files[0] ?? null, folder: ok(folder), doc: isPlace(doc) ? null : ok(doc), known: placeWord(KNOWN.exec(rest)?.slice(1).find(Boolean)), drive: DRIVE.exec(rest)?.[1].toUpperCase() ?? null };
}

// "E:\My Files\report.docx and make it shorter": the longest beginning that is really there. Only words behind the last \ are left out: a shorter folder
// would be another place ("C:\Users\Some Name\x" is not "C:\Users\Some").
function longestThere(raw, open) {
  let t = raw.trim();
  for (let i = 0; i < 60 && t.length > 3; i += 1) {
    const clean = t.replace(/[\s.,;:!?)]+$/, '');
    try { return open(clean); } catch (err) { if (['LOCKED', 'LINK'].includes(err.code)) throw err; }
    const cut = clean.replace(/[\s,;:]+[^\s,;:\\/]*$/, '');
    if (cut === clean) break;
    t = cut;
  }
  return null;
}

// Walks a few starting folders from the top down, for a short time. want(entry name, isFolder) -> 0 no, 1 similar, 2 exactly
async function walk(starts, want, { ms, depth, closed }) {
  const end = Date.now() + ms; const hits = []; let level = starts.map((p) => ({ p, d: 0 })); const seen = new Set();
  while (level.length && Date.now() < end) {
    const next = [];
    for (let i = 0; i < level.length && Date.now() < end; i += 16) {
      await Promise.all(level.slice(i, i + 16).map(async ({ p, d }) => {
        const key = p.toLowerCase(); if (seen.has(key)) return; seen.add(key);
        let entries; try { entries = await fsp.readdir(p, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          const dir = e.isDirectory(); if ((!dir && !e.isFile()) || /^[.$~]/.test(e.name)) continue;
          const full = path.join(p, e.name); if (dir && (SKIP_FOLDERS.has(e.name.toLowerCase()) || closed(full))) continue;
          const good = want(e.name, dir); if (good && !isSecretPath(e.name)) hits.push({ path: full, good, d });
          if (dir && d + 1 < depth) next.push({ p: full, d: d + 1 });
        }
      }));
    }
    level = next;
  }
  return hits;
}

const SYSTEM = /^[a-z]:\\(?:windows|program files(?: \(x86\))?|programdata|perflogs|recovery|msocache|users\\[^\\]+\\appdata)(?:\\|$)/i;

// knownFolders.get(), drives(): ['C:\\', ...], recents(): folders he used before, lock(path, { write }).
export function createFinder({ knownFolders, drives, recents = () => [], lock = () => null, ms = 2500 }) {
  // -> null (his words name no place) | { path, isFolder, others } | { missing: name } | { refused: reason }
  // Several files ("compare a.csv and b.csv"): the first one, and the paths of the rest in more.
  return async function find(message) {
    const n = namesIn(message);
    const first = await one(n, message);
    const rest = n.paths.length ? n.paths.slice(1, 8).map((p) => ({ ...n, paths: [p] })) : n.files.slice(1).map((file) => ({ ...n, file }));
    if (!first?.path || !rest.length) return first;
    const more = [];
    for (const x of rest) {
      const r = await one(x, message);
      // "convert E:\a.docx to E:\b.pdf": the second one is still to be made
      if (!r?.path && x.paths.length && r?.missing && /\b(?:as|to|into|called|named)\s+["']?$/i.test(plainQuotes(message).split(x.paths[0])[0])) continue;
      if (!r?.path) return r; if (r.path !== first.path && !more.includes(r.path)) more.push(r.path);
    }
    return more.length ? { ...first, more } : first;
  };
  async function one(n, message) {
    const open = (p) => realPlace(p, { lock });
    if (n.paths.length) {
      try { const at = longestThere(n.paths[0], open); return at ? { path: at.path, isFolder: at.isFolder, others: [] } : { missing: n.paths[0].trim() }; } catch (err) { return { refused: err.message }; }
    }
    const named = n.file ?? n.folder ?? n.doc;
    // a folder he has used before needs only its name ("add dark mode to StayNet")
    if (!n.file) { const r = recents().find((p) => flat(path.basename(p)).length > 3 && new RegExp(`(?<![\\p{L}\\p{N}])${path.basename(p).replace(/[^\p{L}\p{N}]+/gu, '[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu').test(message)); if (r) { try { return { path: open(r).path, isFolder: true, others: [] }; } catch { /* gone */ } } }
    const known = (await knownFolders.get().catch(() => null)) ?? {};
    if (n.known && known[n.known] && (!named || (!n.file && placeWord(n.folder) === n.known))) return { path: known[n.known], isFolder: true, others: [], known: n.known }; // ("my Pictures folder" is Windows' own one)
    if (!named) return null;
    const there = known[n.known]; const near = [there, ...recents(), known.desktop, known.documents, known.downloads].filter(Boolean);
    const all = n.drive ? [`${n.drive}:\\`] : drives();
    const target = flat(named); if (target.length < 2) return null;
    const stem = (name) => flat(name.replace(/\.[^.]*$/, ''));
    const want = n.file ? (name, dir) => (!dir && flat(name) === target ? 2 : 0)
      : n.folder ? (name, dir) => (!dir ? 0 : flat(name) === target ? 2 : target.length > 3 && flat(name).startsWith(target) ? 1 : 0)
        : (name, dir) => (dir ? 0 : stem(name) === target ? 2 : target.length > 3 && stem(name).includes(target) ? 1 : 0);
    const starts = [...near, ...all];
    const closed = (p) => (SYSTEM.test(p) && !starts.some((s) => SYSTEM.test(s) && p.startsWith(s))) || Boolean(lock(p));
    const pick = async (hits) => {
    const best = hits.filter((h) => h.good === Math.max(...hits.map((x) => x.good))); const timed = [];
      for (const h of best.slice(0, 200)) { try { const at = open(h.path); timed.push({ path: at.path, isFolder: at.isFolder, at: at.stat.mtimeMs }); } catch { /* a link, or shut */ } }
      timed.sort((a, b) => b.at - a.at);
      return timed.length ? { path: timed[0].path, isFolder: timed[0].isFolder, others: timed.slice(1, 6).map((t) => t.path) } : null;
    };
    if (n.folder) { const r = recents().find((p) => flat(path.basename(p)) === target); if (r) { try { return { path: open(r).path, isFolder: true, others: [] }; } catch { /* gone */ } } }
    const inPlace = n.drive ? [] : there ? [there] : near;
    const first = inPlace.length ? await pick(await walk(inPlace, want, { ms: ms / 2, depth: 4, closed })) : null;
    if (first || there) return first ?? { missing: named };
    // the word "my report" alone is no sure sign of a file: without a drive or a hit near him it is left to the job
    const far = await pick(await walk(all, want, { ms, depth: 5, closed }));
    return far ?? (n.file || n.folder || n.drive ? { missing: named } : null);
  }
}

export function drivesHere() {
  if (process.platform !== 'win32') return [];
  return 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((d) => `${d}:\\`).filter((d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } });
}
