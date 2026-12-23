// One place, first come first served. A job takes it while it works and gives it back while it only waits for his answer (MASTER I, I2 2.4).
export function createSlot() {
  let taken = false;
  const line = [];
  const next = () => { const go = line.shift(); if (go) go(); else taken = false; };
  return {
    busy: () => taken,
    // -> free(); calling it more than once is harmless. signal: who is stopped while it stands in line leaves the line at once, without a place.
    async take(signal) {
      let mine = true;
      if (taken) {
        mine = await new Promise((resolve) => {
          const go = () => { signal?.removeEventListener('abort', leave); resolve(true); };
          const leave = () => { const at = line.indexOf(go); if (at >= 0) { line.splice(at, 1); resolve(false); } };
          line.push(go);
          if (signal?.aborted) leave(); else signal?.addEventListener('abort', leave, { once: true });
        });
      } else taken = true;
      return () => { if (mine) { mine = false; next(); } };
    },
  };
}
