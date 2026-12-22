// MASTER I 1B.2: what a finished job says about the brains that did it. Only a result that code could check counts; a Stop, his No or a rule says
// nothing about a brain.
import { LOCAL } from './brains.js';

// final: the stored end of the run (runs.js). seconds: how long the whole job took. -> rows for the score table
export function resultsOf({ runId, kind, status, final, seconds }) {
  if (!kind || status === 'cancelled' || final.refused || !final.brains?.length) return [];
  const rows = [];
  const row = (brain, ok) => rows.push({ kind, brain, ok, seconds: ok ? Math.round(seconds) : undefined, ref: runId });
  const outside = final.brains.filter((b) => b.id !== LOCAL).sort((a, b) => b.steps - a.steps);
  if (final.up?.length && final.brains.some((b) => b.id === LOCAL)) row(LOCAL, false); // it had its try and could not do it
  const made = (final.changedFiles?.length ?? 0) > 0 || (final.saved?.length ?? 0) > 0;
  const good = status === 'finished' && final.finishStatus !== 'partial' && final.verified?.passed !== false && !final.review?.open?.length;
  if (good && !made) return rows; // nothing to check, so nothing to count
  const by = final.up?.length ? outside[0]?.id : [...final.brains].sort((a, b) => b.steps - a.steps)[0].id;
  if (by) row(by, good);
  return rows;
}
