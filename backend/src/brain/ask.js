import { randomUUID } from 'node:crypto';

// MASTER I 1B.5: the one card, "Use big brains on the internet? They see what you ask." A job that needs a bigger brain before he ever answered it
// waits here for his click; everything else goes on without waiting.
export function createCloudAsk({ timeoutMs = 10 * 60000 } = {}) {
  const waiting = new Set();
  return {
    // -> true (Yes) | false (No, no answer in time, or the job was stopped)
    wait: ({ signal } = {}) => new Promise((resolve) => {
      const done = (value) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); waiting.delete(done); resolve(value === true); };
      const stop = () => done(false);
      const timer = setTimeout(stop, timeoutMs);
      timer.unref?.();
      if (signal?.aborted) { done(false); return; }
      signal?.addEventListener('abort', stop, { once: true });
      waiting.add(done);
    }),
    // -> did a job wait for it
    answered: (value) => { const jobs = [...waiting]; for (const done of jobs) done(value); return jobs.length > 0; },
  };
}

// 1B.9: one Yes or No about one thing (what a paid answer may cost). tell(event, data) brings it to the page he is looking at.
export function createQuestions({ timeoutMs = 10 * 60000 } = {}) {
  const open = new Map(); // id -> done
  return {
    ask: ({ text, signal, tell }) => new Promise((resolve) => {
      const id = randomUUID();
      const done = (yes) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); open.delete(id); tell('ask_money_done', { id, yes: yes === true }); resolve(yes === true); };
      const stop = () => done(false);
      const timer = setTimeout(stop, timeoutMs);
      timer.unref?.();
      open.set(id, done);
      if (signal?.aborted) { stop(); return; }
      signal?.addEventListener('abort', stop, { once: true });
      tell('ask_money', { id, text });
    }),
    // -> false when nobody waits for it any more
    answer: (id, yes) => { const done = open.get(id); if (done) done(yes); return Boolean(done); },
  };
}
