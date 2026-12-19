// Owner rule (P4.2): background work (memory extraction, episodes, lessons) never makes a chat answer or an agent
// run wait. Chat answers and runs hold the foreground while they work; background jobs start a model call only
// when nobody holds it, and a call that is in flight is cancelled the moment someone takes the foreground, then
// tried again once it is free. One GPU, one model at a time: whoever the owner is waiting for goes first.

export class Yielded extends Error {
  constructor(label) {
    super(`${label} stepped aside for a chat answer or agent run`);
    this.name = 'Yielded';
  }
}

// settleMs: after the last holder lets go, wait this long and look again before starting. A queued agent run or a
// follow-up chat message usually starts within that gap; without it a job starts a model call that is cancelled
// at once (wasted GPU time, and one more yield counted).
export function createForeground({ settleMs = 250 } = {}) {
  let holders = 0;
  let entries = 0; // every enter() ever: tells a settle pause that someone came and went meanwhile
  const idleWaiters = new Set();
  const enterListeners = new Set();
  const stats = { yielded: 0, waited: 0 };

  // -> release(); calling it more than once is harmless.
  function enter() {
    holders += 1;
    entries += 1;
    for (const fn of [...enterListeners]) fn();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holders -= 1;
      if (holders === 0) for (const fn of [...idleWaiters]) fn();
    };
  }

  // Resolves when nobody holds the foreground (at once if nobody does). Rejects when signal aborts.
  function whenIdle(signal) {
    if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('aborted')); // a listener added now would never fire
    if (holders === 0) return Promise.resolve();
    stats.waited += 1;
    return new Promise((resolve, reject) => {
      const done = () => { idleWaiters.delete(done); signal?.removeEventListener('abort', stop); resolve(); };
      const stop = () => { idleWaiters.delete(done); reject(signal.reason ?? new Error('aborted')); };
      idleWaiters.add(done);
      signal?.addEventListener('abort', stop, { once: true });
    });
  }

  // Runs fn(signal) when the foreground is free. If a chat or run starts meanwhile, signal aborts with Yielded; the
  // call is retried once the foreground is free again (fn must be safe to repeat: model calls with no side effects
  // until they return). Gives up after maxYields so a busy day cannot keep a job spinning forever.
  async function background(label, fn, { maxYields = 20, stop } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      // Wait until nobody is busy; after anyone was busy (or after a yield), stay free for settleMs before starting.
      let settle = attempt > 0 || holders > 0;
      for (;;) {
        stop?.throwIfAborted();
        if (holders > 0) { await whenIdle(stop); settle = true; continue; }
        if (settle && settleMs > 0) {
          const seen = entries;
          await new Promise((r) => setTimeout(r, settleMs));
          settle = entries !== seen; // someone entered during the pause (even if gone again): pause once more
          continue;
        }
        break;
      }
      const controller = new AbortController();
      const onEnter = () => controller.abort(new Yielded(label));
      enterListeners.add(onEnter);
      try {
        stop?.throwIfAborted();
        return await fn(AbortSignal.any([controller.signal, ...(stop ? [stop] : [])]));
      } catch (err) {
        if (!controller.signal.aborted || stop?.aborted) throw err;
        stats.yielded += 1;
        if (attempt + 1 >= maxYields) throw new Yielded(label);
      } finally {
        enterListeners.delete(onEnter);
      }
    }
  }

  return { enter, whenIdle, background, busy: () => holders > 0, stats: () => ({ ...stats, holders }) };
}
