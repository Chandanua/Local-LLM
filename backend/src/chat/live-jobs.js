// MASTER I 3.1: the jobs of the chats that are running now. A job belongs to the chat, not to the window that asked for it: when that connection ends the job goes on.
// start({ chatId, messageId, text, run }) -> job. run({ onEvent, started, signal }) -> the saved answer. listen(job, fn) -> stop listening.
// job.halt(): Stop. It reaches the job at any time: also while his files are still being looked for and no run has begun (signal), and the run itself.
export function createLiveJobs({ runs, onAway }) {
  const live = new Set();
  const of = (chatId) => [...live].filter((j) => j.chatId === chatId);
  const halt = (list) => { for (const j of list) j.halt(); return list.length; };
  return {
    start({ chatId, messageId, text, run, planned = false }) {
      const stop = new AbortController();
      const job = { chatId, messageId, text, planned, runId: null, startedAt: new Date().toISOString(), ears: new Set(), stopped: false, halt() { job.stopped = true; stop.abort(new Error('stopped')); if (job.runId) runs.cancel(job.runId); } };
      live.add(job);
      const tell = (name, data) => { for (const ear of job.ears) ear(name, data); if (!job.ears.size) onAway(job, name, data); };
      job.done = Promise.resolve().then(() => run({ // (a moment later, so that the one who asked can listen from the first word)
        onEvent: tell, signal: stop.signal,
        started: (runId) => { job.runId = runId; tell('job', { runId, messageId }); if (job.stopped) runs.cancel(runId); },
      })).then((out) => { live.delete(job); tell('finished', out); return out; }, (err) => { live.delete(job); tell('broken', err); return null; });
      return job;
    },
    listen(job, fn) { job.ears.add(fn); return () => job.ears.delete(fn); },
    of,
    view: (chatId) => of(chatId).filter((j) => j.runId).map(({ runId, messageId, startedAt }) => ({ runId, messageId, startedAt })),
    // -> how many were stopped
    stop: (chatId) => halt(of(chatId)),
    stopAll: () => halt([...live]),
    // his words for the newest job of this chat that can still hear them -> true when it will read them
    note: (chatId, text) => of(chatId).reverse().some((j) => j.runId && runs.note(j.runId, text)),
    // his words as the answer to a question that a job of this chat is asking (3.9)
    answer: (chatId, text) => of(chatId).reverse().some((j) => j.runId && runs.answerInWords(j.runId, text)),
    idle: () => Promise.allSettled([...live].map((j) => j.done)),
  };
}
