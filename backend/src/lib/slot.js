// One place, first come first served. A job takes it while it works and gives it back while it only waits for his answer (MASTER I, I2 2.4).
export function createSlot() {
  let taken = false;
  const line = [];
  const next = () => { const go = line.shift(); if (go) go(); else taken = false; };
  return {
    busy: () => taken,
    // -> free(); calling it more than once is harmless
    async take() {
      if (taken) await new Promise((go) => { line.push(go); }); else taken = true;
      let mine = true;
      return () => { if (mine) { mine = false; next(); } };
    },
  };
}
