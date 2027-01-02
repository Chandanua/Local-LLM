// FINISH part 7: what he taught Jarvis is practised at night too, in the same quiet hour as the homework (homework/practice.js). This file knows which skill
// is next and when to stop; the practice itself is the one of the Skills page (learn.js, again): three new wishes, and a change is kept only when
// more comes out right than before. Nothing reaches his folders, and every change can be taken back.
import { Yielded } from '../lib/foreground.js';

const HOUR = 3600000;
const PER_NIGHT = 2;
const REST = 7; // days, when everything came out right
const days = (n) => (n * 24 - 4) * HOUR; // a little less than the days, so that it does not move on by an hour every night

// skills() -> what the Skills page knows about each one. practise(skill, { signal }) -> { right, tried, undo }, or null when another practice is at work.
// note(name, { night } or { broke }) keeps it with the skill.
export function createNight({ skills, practise, note, now = () => new Date(), every = 30000, log = () => {} }) {
  const time = () => now().getTime();
  // nights in a row that changed nothing. His own click on "Practise" starts the count again.
  const stale = (s) => (s.night && s.night.at >= (s.practised ?? 0) ? s.night.stale ?? 0 : 0);
  const changed = (s) => Math.max(0, ...[s.at, s.versions?.[0]?.at].map((t) => Date.parse(t) || 0));
  const isNew = (s) => !s.practised || changed(s) > s.practised;
  function isDue(s) {
    if (!s.on || s.canPractise === false || (s.broke && time() - s.broke < days(1))) return false;
    if (isNew(s)) return true;
    return time() - s.practised >= days(s.right < s.tried ? Math.min(REST, 1 + 2 * stale(s)) : REST);
  }
  const rate = (s) => (isNew(s) ? -1 : s.right / (s.tried || 1));
  const due = () => skills().filter(isDue).sort((a, b) => rate(a) - rate(b) || (a.practised ?? 0) - (b.practised ?? 0));

  // quiet() -> null, or why not now. It is asked again while a practice is at work: the moment he is back, the practice stops and nothing is changed.
  async function run({ signal, quiet, until, progress = () => {} }) {
    const done = []; const list = due().slice(0, PER_NIGHT);
    for (const s of list) {
      if (time() > until) break;
      const why = await quiet(); if (why) return { done, stopped: why };
      progress(done.length, list.length, s.title);
      const stop = new AbortController(); let back = null;
      const look = setInterval(() => { quiet().then((w) => { if (w && !back) { back = w; stop.abort(new Yielded('practice')); } }, () => {}); }, every); look.unref?.();
      try {
        const r = await practise(s, { signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal });
        if (!r) break;
        note(s.name, { night: { at: time(), right: r.right, tried: r.tried, undo: r.undo ?? null, stale: r.undo ? 0 : stale(s) + 1 } });
        done.push({ wish: s.title, ok: r.right >= r.tried, note: `${r.right} of ${r.tried} right${r.undo ? ', and the steps are better now' : ''}` });
      } catch (err) {
        if (signal?.aborted) throw err;
        if (back || err instanceof Yielded) return { done, stopped: back ?? 'he needed the laptop' };
        note(s.name, { broke: time() });
        if (err?.byHim) return { done, stopped: 'he stopped it' };
        log(`[night] ${s.name}: ${err?.message ?? err}`);
        done.push({ wish: s.title, ok: false, note: 'the practice broke off' });
      } finally { clearInterval(look); }
    }
    return { done };
  }
  return { due, run };
}
