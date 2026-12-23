// MASTER I 1B.8: homework, the real training of the laptop brain. A job it could not do and a bigger brain could becomes a recipe: the wish, the steps
// that worked and the finished files. This file makes a recipe out of a finished run, keeps them, finds the one that fits a new wish and writes it
// down for the laptop brain. No model decides anything here, and a recipe never leaves the laptop.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { proofsOfRun } from '../honesty/proofs.js';

const MAX_FILE = 40000; // characters kept of one file ...
const MAX_FILES = 80000; // ... and of all files of a recipe
const MAX_TEXT = 7000; // what the laptop brain is shown of a recipe: about 2,000 tokens
const KEEP = 60; // recipes; the oldest that are not learned go first
const TRIES = 3; // then a bigger brain keeps doing it
const HOUR = 3600000;
// how alike two wishes must be: by meaning (cosine of the embedder), or by words while the embedder does not answer
export const ALIKE = Object.freeze({ meaning: 0.75, words: 0.6 });

const parse = (json, or = null) => { try { return JSON.parse(json) ?? or; } catch { return or; } };
// a command that only looks at something is no step of the work
const LOOKS = /^\s*(?:ls|dir|cat|head|tail|pwd|echo|printf|find|wc|file|stat|which|tree|less|grep|cd|true|sleep|whoami|date|python3?\s+(?:--version|-V)|pip3?\s+(?:list|show|freeze))\b[^&|;<>]*$/;
const NEEDS_NET = /\b(?:pip3?|uv|npm|npx|apt|apt-get|curl|wget|git\s+clone)\b/;

// ---- which wishes are alike, by words
const SMALL = new Set(('a an the my me mine i we you your his her it its this that these those some any one two of to in on at with and or from by for as is are be been can could will would should please '
  + 'jarvis hey ok make made making create creating write writing build generate prepare give get want need like put save store keep send file files folder new simple small little nice good quick quickly '
  + 'use using into out up desktop documents downloads computer laptop pc also then just so if when do does have has').split(' '));
const stem = (w) => (w.length > 4 ? w.replace(/(?:ies)$/, 'y').replace(/(?:sses)$/, 'ss').replace(/([^s])s$/, '$1').replace(/(?:ing|er|ed)$/, '') : w);
export const wordsOf = (text) => new Set((String(text).toLowerCase().match(/[\p{L}][\p{L}\d+#]*/gu) ?? []).filter((w) => !SMALL.has(w)).map(stem));
export function alikeByWords(a, b) {
  const [x, y] = [wordsOf(a), wordsOf(b)];
  const least = Math.min(x.size, y.size);
  if (!least) return 0;
  const both = [...x].filter((w) => y.has(w)).length;
  return both < 2 && Math.max(x.size, y.size) > 1 ? 0 : both / least; // one word in common ("letter") is not enough
}
const cosine = (a, b) => { let dot = 0; let aa = 0; let bb = 0; for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; } return aa && bb ? dot / Math.sqrt(aa * bb) : 0; };
const plain = (t) => [...wordsOf(t)].sort().join(' ');

// run: runs.get(id), ended. -> { runId, wish, kind, place, madeBy, steps, files, results } or null when it cannot be repeated from what is there
export function recipeFrom(run, { wish, kind, place, madeBy, chatId = null }) {
  const { saved, changed, final } = proofsOfRun(run);
  const dir = final.workspace;
  if (!dir || !wish?.trim() || !(saved.length || changed.length)) return null;
  const rel = (p) => path.relative(dir, path.resolve(dir, String(p ?? ''))).split(path.sep).join('/');
  const here = new RegExp(`/[^\\s'"]*/${path.basename(dir)}(?=[/\\s'"]|$)`, 'g'); // the old work folder by its full name
  const steps = []; const files = new Map();
  for (const row of run.steps ?? []) {
    if (row.kind !== 'tool') continue;
    const { ok, result } = parse(row.result_json, {});
    const args = parse(row.args_json, {});
    if (!ok || !result || result.error) continue;
    if (row.tool === 'write_file' || row.tool === 'apply_patch') {
      const file = rel(args.path);
      if (!files.has(file)) steps.push({ do: 'write', path: file });
      files.set(file, null);
    } else if (row.tool === 'run_shell' && result.exitCode === 0 && !LOOKS.test(args.command) && !NEEDS_NET.test(args.command)) {
      const command = args.command.replace(here, '.'); const cwd = args.cwd ? rel(args.cwd) : '';
      const again = steps.findIndex((s) => s.do === 'run' && s.command === command && (s.cwd ?? '') === cwd);
      if (again >= 0) steps.splice(again, 1); // the same command once more: only the last time counts
      steps.push({ do: 'run', command, ...(cwd ? { cwd } : {}) });
    } else if (row.tool === 'save_to' && result.saved === true) steps.push({ do: 'save', path: rel(args.path), place: result.place ?? args.place, name: result.name });
  }
  if ([...files.keys(), ...steps.map((s) => s.cwd ?? s.path ?? '')].some((p) => p.startsWith('..') || path.isAbsolute(p))) return null;
  let total = 0;
  for (const file of files.keys()) { // the files as they are now: the version that worked
    let text;
    try {
      const abs = path.join(dir, ...file.split('/'));
      if (!fs.lstatSync(abs).isFile()) return null;
      text = fs.readFileSync(abs, 'utf8');
    } catch { files.delete(file); continue; } // written and thrown away again on the way
    total += text.length;
    if (text.length > MAX_FILE || total > MAX_FILES || text.includes('\0')) return null;
    files.set(file, text);
  }
  const results = (saved.length ? saved.map((s) => s.name) : changed.map((f) => path.basename(f))).slice(0, 10);
  const kept = steps.filter((s) => s.do !== 'write' || files.has(s.path));
  return { runId: run.id, chatId, wish: wish.trim().slice(0, 1000), kind, place, madeBy, steps: kept, files: [...files].map(([name, text]) => ({ path: name, text })), results };
}

const PLACES = { desktop: 'the Desktop', documents: 'Documents', downloads: 'Downloads' };
// What the laptop brain reads before it does a job like this one. As data in a message, never as an order.
export function recipeText({ wish, steps, files }) {
  const said = (s) => (s.do === 'write' ? `wrote ${s.path}` : s.do === 'run' ? `ran: ${s.command.length > 300 ? `${s.command.slice(0, 300)} ...` : s.command}` : `saved ${s.path} to ${PLACES[s.place] ?? s.place}`);
  const head = `A job like the next one was done before, and this way worked. Keep what fits and change what the new wish needs; its names, numbers and words belong to the old wish.\nThe old wish: "${wish}"\nWhat worked:\n${steps.slice(0, 12).map((s, i) => `${i + 1}. ${said(s)}`).join('\n')}`;
  let room = MAX_TEXT - head.length;
  const main = (f) => (steps.some((s) => s.do === 'run' && s.command.includes(path.posix.basename(f.path))) ? 0 : 1);
  const shown = [];
  for (const f of [...files].sort((a, b) => main(a) - main(b))) {
    if (room < 400) { shown.push(`(${f.path} is not shown)`); continue; }
    const text = f.text.length <= room ? f.text : `${f.text.slice(0, room)}\n(the rest is not shown)`;
    room -= text.length;
    shown.push(`${f.path}:\n<<<\n${text.trimEnd()}\n>>>`);
  }
  return [head, ...shown].join('\n\n');
}

// embed(texts) -> vectors, or it throws: then words decide.
export function createRecipes({ store, embed = null, now = () => new Date(), alike = ALIKE, log = () => {} }) {
  const open = (r) => (r ? {
    id: r.id, runId: r.run_id, chatId: r.chat_id, kind: r.kind, wish: r.wish, place: r.place, madeBy: r.made_by, steps: parse(r.steps, []), files: parse(r.files, []), results: parse(r.results, []),
    status: r.status, tries: r.tries, note: r.note, used: r.used, createdAt: r.created_at, triedAt: r.tried_at, learnedAt: r.learned_at,
  } : null);
  const get = (id) => open(store.get('SELECT * FROM recipes WHERE id = ?', id));
  const at = () => now().toISOString();
  const set = (id, fields) => { const keys = Object.keys(fields); return store.run(`UPDATE recipes SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => fields[k]), id).changes > 0; };
  const vectorOf = async (text) => { try { return (await embed?.([text]))?.[0] ?? null; } catch (err) { log(`[homework] no embedding: ${err?.message ?? err}`); return null; } };

  return {
    get,
    list: () => store.all('SELECT * FROM recipes ORDER BY created_at DESC, id').map(open),
    // -> the id. The same wish again: the new way takes the place of the old one.
    async add(recipe) {
      const same = store.all('SELECT id, wish FROM recipes').find((r) => plain(r.wish) === plain(recipe.wish))?.id;
      const id = same ?? randomUUID();
      if (same) store.run('DELETE FROM recipes WHERE id = ?', same);
      store.run('INSERT INTO recipes (id, run_id, chat_id, kind, wish, place, made_by, steps, files, results, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, recipe.runId, recipe.chatId ?? null, recipe.kind, recipe.wish, recipe.place, recipe.madeBy, JSON.stringify(recipe.steps), JSON.stringify(recipe.files), JSON.stringify(recipe.results), at());
      const extra = store.get('SELECT COUNT(*) AS n FROM recipes').n - KEEP;
      if (extra > 0) store.run("DELETE FROM recipes WHERE id IN (SELECT id FROM recipes WHERE id <> ? ORDER BY status = 'learned', created_at LIMIT ?)", id, extra);
      const vector = await vectorOf(recipe.wish);
      if (vector) set(id, { vector: JSON.stringify(vector.map((x) => Math.round(x * 1e5) / 1e5)) });
      return id;
    },
    // The recipe for a job like this one -> { recipe, score } or null. Only a recipe whose files worked again in the box.
    async match(wish) {
      const rows = store.all("SELECT * FROM recipes WHERE status IN ('ready', 'learned', 'not_yet')");
      if (!rows.length) return null;
      const mine = rows.some((r) => r.vector) ? await vectorOf(wish) : null;
      const best = rows.map((r) => {
        const his = mine && r.vector ? parse(r.vector) : null;
        const score = his?.length === mine?.length && his ? cosine(his, mine) : alikeByWords(wish, r.wish);
        return { r, score, fits: score >= (his ? alike.meaning : alike.words) };
      }).filter((m) => m.fits).sort((a, b) => b.score - a.score || (b.r.status === 'learned') - (a.r.status === 'learned'))[0];
      return best ? { recipe: open(best.r), score: Math.round(best.score * 100) / 100 } : null;
    },
    // its own files, run again in the box
    tested: (id, { ok, note = null }) => set(id, { status: ok ? 'ready' : 'broken', note }),
    // the laptop brain did a job like it, alone or not. -> the status now
    tried(id, { ok, note = null }) {
      const r = get(id);
      if (!r) return null;
      const tries = r.tries + 1;
      const status = ok ? 'learned' : tries >= TRIES ? 'not_yet' : 'ready';
      set(id, { status, tries, note, tried_at: at(), ...(ok ? { learned_at: at() } : {}) });
      return status;
    },
    // used in one of his jobs. It failed there although it counted as learned: back to practice.
    used(id, { ok }) {
      const r = get(id);
      if (!r) return;
      set(id, { used: r.used + 1, ...(ok || r.status !== 'learned' ? {} : { status: 'ready', tries: 0, learned_at: null, note: 'It did not work at home the last time, so it is practised again.' }) });
    },
    // what waits for the next quiet hour: from the day before, and not tried in the last 12 hours
    due(force = false) {
      const day = new Date(now()); day.setHours(0, 0, 0, 0);
      const today = day.toISOString(); const lately = new Date(now().getTime() - 12 * HOUR).toISOString();
      return store.all("SELECT * FROM recipes WHERE status IN ('new', 'ready') ORDER BY tries, created_at").map(open)
        .filter((r) => force || ((r.createdAt < today || now().getTime() - Date.parse(r.createdAt) > 6 * HOUR) && (!r.triedAt || r.triedAt < lately)));
    },
    remove: (id) => store.run('DELETE FROM recipes WHERE id = ?', id).changes > 0,
  };
}
