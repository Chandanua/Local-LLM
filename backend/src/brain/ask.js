import { randomUUID } from 'node:crypto';

// MASTER I 1B.5: the one card, "Use big brains on the internet? They see what you ask." A job that needs a bigger brain before he ever answered it
// waits here for his click; everything else goes on without waiting. Each question has its own id, so a yes goes to the job that asked.
export function createCloudAsk({ timeoutMs = 10 * 60000 } = {}) {
  const waiting = new Map(); // id -> { done, once }
  return {
    // once: his answer counts for this job only, else for all. tell(event, data) shows the card and takes it away again.
    // -> true (Yes) | false (No, no answer in time, or the job was stopped)
    wait: ({ signal, once = false, tell = () => {}, run = null } = {}) => new Promise((resolve) => {
      const id = randomUUID();
      const done = (value) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); waiting.delete(id); tell('ask_brain_done', { id }); resolve(value === true); };
      const stop = () => done(false);
      const timer = setTimeout(stop, timeoutMs);
      timer.unref?.();
      if (signal?.aborted) { done(false); return; }
      signal?.addEventListener('abort', stop, { once: true });
      waiting.set(id, { done, once, run });
      tell('ask_brain', { id });
    }),
    // -> { once } or null when nobody waits for it any more
    find: (id) => { const q = waiting.get(id); return q ? { once: q.once } : null; },
    ofRun: (run) => [...waiting].filter(([, q]) => q.run === run).map(([id]) => ({ id })),
    answer: (id, value) => waiting.get(id)?.done(value),
    // his answer for all jobs: those that asked for less than that (once) keep waiting for their own
    answerAll: (value) => { for (const q of [...waiting.values()]) if (!q.once) q.done(value); },
  };
}

// 1B.9: one Yes or No about one thing (what a paid answer may cost). tell(event, data) brings it to the page he is looking at.
export function createQuestions({ timeoutMs = 10 * 60000 } = {}) {
  const open = new Map(); // id -> done
  const about = new Map(); // id -> { id, text, run }
  return {
    ofRun: (run) => [...about.values()].filter((q) => q.run === run).map(({ id, text }) => ({ id, text })),
    ask: ({ text, signal, tell, run = null, picture = null }) => new Promise((resolve) => {
      const id = randomUUID();
      const done = (yes) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); open.delete(id); about.delete(id); tell('ask_money_done', { id, yes: yes === true }); resolve(yes === true); };
      const stop = () => done(false);
      const timer = setTimeout(stop, timeoutMs);
      timer.unref?.();
      open.set(id, done);
      about.set(id, { id, text, run });
      if (signal?.aborted) { stop(); return; }
      signal?.addEventListener('abort', stop, { once: true });
      tell('ask_money', { id, text, ...(picture ? { picture } : {}) }); // picture: a small one, as a data address
    }),
    // -> false when nobody waits for it any more
    answer: (id, yes) => { const done = open.get(id); if (done) done(yes); return Boolean(done); },
  };
}
