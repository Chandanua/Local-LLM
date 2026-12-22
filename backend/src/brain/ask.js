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
    answered: (value) => { for (const done of [...waiting]) done(value); },
  };
}
