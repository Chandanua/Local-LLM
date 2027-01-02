// MASTER I 1B.8: homework. After a job that a bigger brain had to do: keep the way it worked as a recipe and repeat it in the box. In a quiet hour, from
// the next night on, the laptop brain does a job of the same kind alone, with the recipe, and code looks at what came out. It passes: its score goes
// up and jobs like it stay at home. It is only practice: nothing reaches his folders, nobody is asked anything, and it stops the moment he needs the
// laptop. In the same quiet hour it practises what he taught (taught: teach/night.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LOCAL } from '../brain/brains.js';
import { kindOf } from '../brain/kinds.js';
import { jobGoal } from '../chat/do-job.js';
import { parseDoRequest } from '../chat/intent.js';
import { proofsOfRun } from '../honesty/proofs.js';
import { Yielded } from '../lib/foreground.js';
import { filesOpen, repeatRecipe } from './box.js';
import { sameWords } from './alike.js';
import { OWN, recipeFrom, recipeText } from './recipes.js';

const GB = 2 ** 30;
const PER_NIGHT = 4;
const MINUTES = 60; // and no longer than this
export const QUIET = Object.freeze({ nightIdle: 10 * 60, dayIdle: 30 * 60, freeGb: 3 }); // seconds without a key or the mouse

const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const extOf = (name) => path.extname(String(name)).toLowerCase();
const isProgram = (name) => ['.py', '.js', '.mjs'].includes(extOf(name));

// Another wish of the same kind, so that the laptop brain cannot simply copy the old files.
export const variationPrompt = (wish) => `Somebody asked for this:\n"${wish}"\n\nWrite what another person could ask for on another day: the same kind of thing and the same kind of file, but with another topic, other names and other numbers. Keep about the same length. Write only the request itself, one or two sentences, in English.`;
const FILE_WORDS = /\b(?:excel|xlsx|spreadsheet|word|docx|pdf|power ?point|pptx|slides?|csv|html|web ?(?:page|site)|python|png|jpe?g|zip|qr|chart|graph|letter)\b/gi;
export function goodVariation(text, wish) {
  const t = String(text ?? '').trim().replace(/^["'“”]+|["'“”]+$/g, '').replace(/\s+/g, ' ').trim();
  if (t.length < 12 || t.length > Math.max(400, wish.length * 2) || /[`{}<>]|https?:/.test(t) || t.toLowerCase() === wish.trim().toLowerCase()) return null;
  const asked = (s) => new Set((s.match(FILE_WORDS) ?? []).map((x) => x.toLowerCase().replace(/s$/, '')));
  if (![...asked(wish)].every((x) => asked(t).has(x))) return null; // an Excel file stays an Excel file
  return kindOf(t) === kindOf(wish) && Boolean(parseDoRequest(t)) === Boolean(parseDoRequest(wish)) ? t : null;
}

// Did the laptop brain really do it? Code looks, no model. -> null = yes, else why not
export async function judge(run, recipe, { sandbox, signal }) {
  const { saved, changed, final } = proofsOfRun(run);
  if (run.status !== 'finished' || final.finishStatus === 'partial') return final.summary ? `it gave up: ${String(final.summary).slice(0, 160)}` : `it did not finish (${run.status})`;
  if (final.verified?.passed === false) return 'the checks failed';
  const dir = final.workspace;
  const files = (saved.length ? saved.map((s) => s.path) : changed).map((f) => path.relative(dir, f).split(path.sep).join('/'));
  const missing = [...new Set(recipe.results.map(extOf))].find((ext) => !files.some((f) => extOf(f) === ext));
  if (missing) return `no ${missing || 'such'} file came out`;
  const wrong = await filesOpen(files, { sandbox, signal });
  if (wrong) return wrong;
  if (files.some(isProgram)) { // a program counts only when it ran after its last change
    let ran = false;
    for (const s of run.steps.filter((x) => x.kind === 'tool')) {
      const r = parse(s.result_json);
      if (['write_file', 'apply_patch'].includes(s.tool) && r?.ok) ran = false;
      if (s.tool === 'run_shell' && r?.result?.exitCode === 0 && /\b(?:python3?|node|py)\b/.test(parse(s.args_json)?.command ?? '')) ran = true;
    }
    if (!ran) return 'the program was never run after the last change';
  }
  return null;
}

// recipes: createRecipes(). generate(prompt, { signal }) asks the laptop brain. pc() -> { idleSeconds, battery } or null when nobody can tell (the desktop
// app is not open). enabled(): his switch. ownToo (3.11): a job the laptop brain finished alone is kept as an example as well. boxFor(folder): the box of a job in its own folder. soon: a new recipe is repeated in the box right after the job.
export function createHomework({ recipes, runs, scores, foreground, generate, pc, boxFor, jobsRoot, enabled = () => true, ownToo = false, soon = true, taught = null, freeBytes = os.freemem, now = () => new Date(), log = () => {} }) {
  const closing = new AbortController();
  let atWork = null; // { wish, since }: what is practised right now
  let folders = 0;

  async function repeat(recipe, { signal } = {}) {
    const name = `${now().toISOString().slice(0, 10)}-again-${recipe.id.slice(0, 8)}-${Date.now().toString(36)}${folders += 1}`;
    const folder = path.join(jobsRoot, name);
    let r;
    try {
      fs.mkdirSync(folder, { recursive: true });
      r = await repeatRecipe(recipe, { folder, sandbox: boxFor(folder), signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      r = { ok: false, note: String(err?.message ?? err).slice(0, 200) };
    }
    recipes.tested(recipe.id, r);
    if (recipe.madeBy === OWN && recipe.status === 'new') { if (r.ok) recipes.tried(recipe.id, { ok: true }); else recipes.remove(recipe.id); } // it did this one itself: nothing to practise
    return r;
  }

  async function anotherWish(recipe, signal) {
    for (let i = 0; i < 2; i += 1) {
      const wish = goodVariation(await generate(variationPrompt(recipe.wish), { signal }), recipe.wish);
      if (wish && !sameWords(wish, recipe.wish)) return wish;
    }
    return recipe.wish; // no good idea came: then the same job once more
  }

  // One job of the same kind, by the laptop brain alone. -> { ok, note, wish, runId, seconds }
  async function practise(recipe, { signal } = {}) {
    const wish = await anotherWish(recipe, signal);
    signal?.throwIfAborted();
    atWork = { wish, since: now().toISOString() };
    const { runId } = runs.start({ goal: jobGoal(wish, recipe.place), workspace: null, mode: 'auto', planFirst: false, kind: recipe.kind, marks: { localOnly: true }, practice: true, recipe: recipeText(recipe) });
    const stop = () => runs.cancel(runId);
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
    try { await new Promise((resolve) => { runs.subscribe(runId, () => {}, resolve); }); } finally { signal?.removeEventListener('abort', stop); atWork = null; }
    signal?.throwIfAborted();
    const run = runs.get(runId);
    if (run.status === 'cancelled') throw new Yielded('homework'); // a job of his own came
    const { workspace } = proofsOfRun(run).final;
    const why = workspace ? await judge(run, recipe, { sandbox: boxFor(workspace), signal }) : 'the work folder was not made';
    signal?.throwIfAborted();
    const seconds = Math.round((Date.parse(run.ended_at) - Date.parse(run.started_at)) / 1000);
    const first = recipe.tries === 0;
    recipes.tried(recipe.id, { ok: !why, note: why });
    // one hard recipe tried three times is one failure of this kind of job, not three
    if (!why || first) scores.add({ kind: recipe.kind, brain: LOCAL, ok: !why, seconds: why ? undefined : seconds, source: 'homework', ref: runId });
    log(`[homework] ${why ? `not yet (${why})` : 'passed'}: ${wish.slice(0, 80)}`);
    return { ok: !why, note: why, wish, runId, seconds };
  }

  async function quiet() {
    const state = await Promise.resolve(pc?.()).catch(() => null);
    if (!state) return 'nobody can tell whether the PC is in use (the desktop app is not open)';
    const hour = now().getHours();
    if (state.battery) return 'the laptop runs on its battery';
    if (state.idleSeconds < (hour >= 23 || hour < 7 ? QUIET.nightIdle : QUIET.dayIdle)) return 'he is using the PC';
    if (freeBytes() < QUIET.freeGb * GB) return 'too little free memory';
    return null;
  }

  return {
    atWork: () => atWork,
    stop: () => closing.abort(),
    // A finished job of his (runs.js, onResult): did a recipe help, and is there a new one to learn? Never holds the job up.
    learn({ run, status, final }) {
      if (run.practice || !run.wish) return null;
      const brains = final.brains ?? [];
      const outside = brains.filter((b) => b.id !== LOCAL).sort((a, b) => b.steps - a.steps)[0];
      const good = status === 'finished' && final.finishStatus !== 'partial' && final.verified?.passed !== false && !final.review?.open?.length;
      if (run.recipeId && brains.some((b) => b.id === LOCAL) && status !== 'cancelled' && !final.refused) recipes.used(run.recipeId, { ok: good && !final.up?.length });
      if (!good || !enabled()) return null;
      // its own work is an example only when it stands alone: a file he asked for, nothing of his in it, no recipe that helped, and code can see that it is right
      if (!outside && (!ownToo || !run.place || run.his || run.recipeId || run.marks?.private || !brains.length)) return null;
      const done = runs.get(run.id);
      if (!outside && proofsOfRun(done).took.length) return null;
      const recipe = recipeFrom(done, { wish: run.wish, kind: run.kind, place: run.place ?? 'desktop', madeBy: outside?.name ?? OWN, chatId: run.chatId });
      if (!recipe || (!outside && !recipe.steps.some((s) => s.do !== 'save'))) return null;
      return recipes.add(recipe).then((id) => { const r = recipes.get(id); return r && soon && !closing.signal.aborted ? repeat(r, { signal: closing.signal }) : null; })
        .catch((err) => { if (!closing.signal.aborted) log(`[homework] no recipe from ${run.id}: ${err?.message ?? err}`); });
    },
    // The hourly look. force: he pressed "Practise now". -> what happened, for the list of jobs
    async quietHour({ signal, force = false, progress = () => {} } = {}) {
      if (!enabled() && !force) return { skipped: 'switched off' };
      const list = recipes.due(force);
      const skills = !force && taught?.due().length > 0; // "Practise now" on the Brain page is about the recipes; a skill has its own button
      if (!list.length && !skills) return { skipped: 'nothing to practise' };
      const why = force ? null : await quiet();
      if (why) return { skipped: why };
      const until = now().getTime() + MINUTES * 60000;
      const done = [];
      try {
        for (const r of list.slice(0, PER_NIGHT)) {
          if (now().getTime() > until) break;
          progress(done.length, Math.min(list.length, PER_NIGHT), r.wish.slice(0, 80));
          if (r.status === 'new' && !(await repeat(r, { signal })).ok) { done.push({ wish: r.wish.slice(0, 80), ok: false, note: recipes.get(r.id)?.note }); continue; }
          if (r.status === 'new' && r.madeBy === OWN) continue;
          // steps aside at once for a chat answer or a job of his
          const p = await foreground.background('homework', (s) => practise(recipes.get(r.id), { signal: s }), { stop: signal, maxYields: 1 });
          done.push({ wish: p.wish.slice(0, 80), ok: p.ok, note: p.note });
        }
      } catch (err) {
        if (!(err instanceof Yielded)) throw err;
        return { practised: done, stopped: 'he needed the laptop' };
      }
      if (!skills) return { practised: done };
      const more = await taught.run({ signal, quiet, until, progress });
      return { practised: [...done, ...more.done], ...(more.stopped && { stopped: more.stopped }) };
    },
  };
}
