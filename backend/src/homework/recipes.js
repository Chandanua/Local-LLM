// MASTER I 1B.8: homework, the real training of the laptop brain. A job it could not do and a bigger brain could becomes a recipe: the wish, the steps
// that worked and the finished files. This file makes a recipe out of a finished run, keeps them, finds the one that fits a new wish and writes it
// down for the laptop brain. A recipe never leaves the laptop.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { proofsOfRun } from '../honesty/proofs.js';
import { otherFiles, sameWords, thingKey } from './alike.js';

const MAX_FILE = 40000; // characters kept of one file ...
const MAX_FILES = 80000; // ... and of all files of a recipe
const MAX_TEXT = 7000; // what the laptop brain is shown of a recipe: about 2,000 tokens
const KEEP = 60; // recipes; the oldest that are not learned go first ...
const KEEP_OWN = 25; // ... and no more than this from the laptop brain itself, so that they never push out what a bigger one has shown it
export const OWN = 'the laptop brain'; // MASTER I 3.11: a job it finished alone, kept as an example
const TRIES = 3; // then a bigger brain keeps doing it
const HOUR = 3600000;

const parse = (json, or = null) => { try { return JSON.parse(json) ?? or; } catch { return or; } };
// a command that only looks at something is no step of the work
const LOOKS = /^\s*(?:ls|dir|cat|head|tail|pwd|echo|printf|find|wc|file|stat|which|tree|less|grep|cd|true|sleep|whoami|date|python3?\s+(?:--version|-V)|pip3?\s+(?:list|show|freeze))\b[^&|;<>]*$/;
const NEEDS_NET = /\b(?:pip3?|uv|npm|npx|apt|apt-get|curl|wget|git\s+clone)\b/;

// run: runs.get(id), ended. -> { runId, wish, kind, place, madeBy, steps, files, results } or null when it cannot be repeated from what is there
export function recipeFrom(run, { wish, kind, place, madeBy, chatId = null }) {
  const { saved, changed, final } = proofsOfRun(run);
  const dir = final.workspace;
  if (!dir || !wish?.trim() || !(saved.length || changed.length)) return null;
  const rel = (p) => path.relative(dir, path.resolve(dir, String(p ?? ''))).split(path.sep).join('/');
  const here = new RegExp(`/[^\\s'"]*/${path.basename(dir)}(?=[/\\s'"]|$)`, 'g'); // the old work folder by its full name
  const steps = []; const files = new Map();
  const after = final.tries?.at(-1)?.step ?? -1; // 3.11: what the tries before did is no part of the way that worked
  for (const row of run.steps ?? []) {
    if (row.kind !== 'tool' || (row.n ?? 0) <= after) continue;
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

// name(wish) -> the kind of thing in a few words (the laptop brain, alike.js). When it does not answer, only the same wish finds its recipe.
export function createRecipes({ store, name = null, now = () => new Date(), log = () => {} }) {
  const open = (r) => (r ? {
    id: r.id, runId: r.run_id, chatId: r.chat_id, kind: r.kind, wish: r.wish, thing: r.thing, place: r.place, madeBy: r.made_by, steps: parse(r.steps, []), files: parse(r.files, []), results: parse(r.results, []),
    status: r.status, tries: r.tries, note: r.note, used: r.used, createdAt: r.created_at, triedAt: r.tried_at, learnedAt: r.learned_at,
  } : null);
  const get = (id) => open(store.get('SELECT * FROM recipes WHERE id = ?', id));
  const at = () => now().toISOString();
  const set = (id, fields) => { const keys = Object.keys(fields); return store.run(`UPDATE recipes SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => fields[k]), id).changes > 0; };
  const nameOf = async (wish) => { try { return (await name?.(wish)) ?? ''; } catch (err) { log(`[homework] no name for the job: ${err?.message ?? err}`); return ''; } };

  return {
    get,
    list: () => store.all('SELECT * FROM recipes ORDER BY created_at DESC, id').map(open),
    // -> the id. The same wish again: the new way takes the place of the old one.
    async add(recipe) {
      const same = store.all('SELECT id, wish FROM recipes').find((r) => sameWords(r.wish, recipe.wish))?.id;
      const id = same ?? randomUUID();
      if (same) store.run('DELETE FROM recipes WHERE id = ?', same);
      store.run('INSERT INTO recipes (id, run_id, chat_id, kind, wish, place, made_by, steps, files, results, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, recipe.runId, recipe.chatId ?? null, recipe.kind, recipe.wish, recipe.place, recipe.madeBy, JSON.stringify(recipe.steps), JSON.stringify(recipe.files), JSON.stringify(recipe.results), at());
      const extra = store.get('SELECT COUNT(*) AS n FROM recipes').n - KEEP;
      if (extra > 0) store.run("DELETE FROM recipes WHERE id IN (SELECT id FROM recipes WHERE id <> ? ORDER BY status = 'learned', created_at LIMIT ?)", id, extra);
      const own = store.get('SELECT COUNT(*) AS n FROM recipes WHERE made_by = ?', OWN).n - KEEP_OWN;
      if (own > 0) store.run('DELETE FROM recipes WHERE id IN (SELECT id FROM recipes WHERE made_by = ? AND id <> ? ORDER BY used > 0, created_at LIMIT ?)', OWN, id, own);
      set(id, { thing: await nameOf(recipe.wish) });
      return id;
    },
    // The recipe for a job like this one, or null. Only a recipe whose files worked again in the box.
    async match(wish) {
      const rows = store.all("SELECT * FROM recipes WHERE status IN ('ready', 'learned', 'not_yet') ORDER BY status = 'learned' DESC, created_at DESC");
      if (!rows.length) return null;
      const same = rows.find((r) => sameWords(r.wish, wish));
      if (same) return open(same);
      const key = thingKey(await nameOf(wish));
      return open(key ? rows.find((r) => thingKey(r.thing) === key && !otherFiles(r.wish, wish)) : null);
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
    // he undid that job, or said that it was not what he meant: nothing to learn from
    forgetRun: (runId) => (runId ? store.run('DELETE FROM recipes WHERE run_id = ?', runId).changes > 0 : false),
  };
}
