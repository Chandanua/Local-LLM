// Runs one job at a time, each with its own time limit.
// First draft by a free cloud worker from a plain-language spec; Claude fixed the order on timeout
// (onTimeout must run before the next job starts, or it would tear down what that job is using).
export function createJobQueue({ timeoutMs, onTimeout }) {
  if (!(timeoutMs > 0)) throw new Error('timeoutMs must be a positive number');
  let tail = Promise.resolve();

  const runOne = (job) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          onTimeout?.();
        } finally {
          reject(Object.assign(new Error(`Job took longer than ${timeoutMs} ms`), { name: 'TimeoutError' }));
        }
      }, timeoutMs);
      // A job that settles after its timeout is ignored: the promise is already rejected.
      Promise.resolve()
        .then(job)
        .then(resolve, reject)
        .finally(() => clearTimeout(timer));
    });

  return {
    run(job) {
      const result = tail.then(() => runOne(job));
      tail = result.catch(() => {}); // a failed job must not stop the next one
      return result;
    },
  };
}
