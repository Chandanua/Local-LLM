// MASTER I 1B.2: the score table. Kind of job by brain: finished %, seconds, cost. One row per result, so it can always be counted again. The exam
// fills it (scores.json, a new version replaces the old exam rows), real life keeps it fresh: a passed check counts for a brain, an Undo or
// "no, I meant ..." against it. An answer nobody checked counts for nothing.
import fs from 'node:fs';
import { LOCAL } from './brains.js';
import { KINDS } from './kinds.js';

// what the everyday exam measured, written by eval/everyday/scores.mjs
export const EXAM_SCORES = JSON.parse(fs.readFileSync(new URL('./scores.json', import.meta.url), 'utf8'));

export const GOOD = 0.8; // "at least 80% finished"
const ENOUGH = 3; // fewer results say nothing
const LAST = 20; // older ones no longer count
export const SOURCES = Object.freeze(['exam', 'work', 'undo', 'meant', 'homework']);
const round = (x) => Math.round(x * 100) / 100;

// model(id): the model behind a brain now. Results belong to a model, so another one starts fresh.
export function createScores({ store, seed = null, now = () => new Date(), model = (id) => id }) {
  const insert = (r) => store.run('INSERT INTO brain_scores (at, kind, brain, model, ok, seconds, cost, source, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', r.at, r.kind, r.brain, r.model, r.ok ? 1 : 0, r.seconds ?? null, r.cost ?? 0, r.source, r.ref ?? null);
  const known = ({ kind, source }) => { if (!KINDS.includes(kind) || !SOURCES.includes(source)) throw new Error(`the score table does not know ${JSON.stringify({ kind, source })}`); };

  if (seed) {
    store.tx(() => {
      const have = store.get("SELECT value FROM app_settings WHERE key = 'brain_scores_seed'")?.value;
      if (have === JSON.stringify(seed.version)) return;
      store.run("DELETE FROM brain_scores WHERE source = 'exam'");
      for (const r of seed.rows) { known({ ...r, source: 'exam' }); insert({ ...r, source: 'exam' }); }
      store.run("INSERT INTO app_settings (key, value) VALUES ('brain_scores_seed', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(seed.version));
    });
  }

  function of(kind, brain) {
    const rows = store.all('SELECT ok, seconds, cost FROM brain_scores WHERE kind = ? AND brain = ? AND model = ? ORDER BY at DESC, id DESC LIMIT ?', kind, brain, model(brain), LAST);
    if (!rows.length) return null;
    const took = rows.filter((r) => r.ok && r.seconds !== null).map((r) => r.seconds).sort((a, b) => a - b);
    return { kind, brain, tries: rows.length, rate: round(rows.filter((r) => r.ok).length / rows.length), seconds: took.length ? took[took.length >> 1] : null, cost: round(rows.reduce((n, r) => n + r.cost, 0) / rows.length) };
  }
  return {
    add({ kind, brain, ok, seconds, cost = 0, source = 'work', ref }) {
      known({ kind, source });
      insert({ at: now().toISOString(), kind, brain, model: model(brain), ok, seconds, cost, source, ref });
    },
    // the owner took it back or meant something else: that result is a failure, however good it looked
    against({ ref, kind, brain, source }) {
      known({ kind, source });
      const hit = store.get('SELECT id FROM brain_scores WHERE ref = ? ORDER BY id DESC LIMIT 1', ref);
      if (hit) store.run('UPDATE brain_scores SET ok = 0, source = ? WHERE id = ?', source, hit.id);
      else insert({ at: now().toISOString(), kind, brain, model: model(brain), ok: false, source, ref });
    },
    of,
    // true | false | null (not enough results to say)
    can(kind, brain = LOCAL) { const s = of(kind, brain); return !s || s.tries < ENOUGH ? null : s.rate >= GOOD; },
    rate(kind, brain) { const s = of(kind, brain); return !s || s.tries < ENOUGH ? null : s.rate; },
    table: () => store.all('SELECT DISTINCT kind, brain FROM brain_scores').map((r) => of(r.kind, r.brain)).filter(Boolean),
  };
}
