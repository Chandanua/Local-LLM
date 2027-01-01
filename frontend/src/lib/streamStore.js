// The text of answers that are still being written, one entry per chat. It lives outside React state so
// that a token re-renders only the streaming bubble, not the whole app.
const same = (a, b) => a.replace(/\d+/g, '#') === b.replace(/\d+/g, '#'); // "Page 2 of 9" and "Page 3 of 9" are one step
const STEPS_KEPT = 30;

export function createStreamStore() {
  const texts = new Map();
  const approvals = new Map(); // P5.6: a card that asks you something while the answer is being made ("Should I look at your screen?")
  const phases = new Map(); // I1: what Jarvis really does now, { text, since } ("Writing qr_maker.py")
  const past = new Map(); // what it did before that, [{ n, text }]: the ticks of the work card
  const listeners = new Set();
  const emit = (key) => listeners.forEach((listener) => listener(key));

  return {
    start(key) {
      texts.set(key, '');
      past.delete(key);
      emit(key);
    },
    append(key, piece) {
      texts.set(key, (texts.get(key) ?? '') + piece);
      emit(key);
    },
    // The server corrected the answer (a sentence that claimed something nobody did).
    replace(key, text) {
      texts.set(key, text);
      emit(key);
    },
    text: (key) => texts.get(key) ?? '',
    phase: (key) => phases.get(key) ?? null,
    steps: (key) => past.get(key) ?? [],
    setPhase(key, phase) {
      const was = phases.get(key)?.text;
      if (was && phase && !same(was, phase.text)) { const list = past.get(key) ?? []; past.set(key, [...list, { n: (list.at(-1)?.n ?? 0) + 1, text: was }].slice(-STEPS_KEPT)); }
      if (phase) phases.set(key, phase); else phases.delete(key);
      emit(key);
    },
    approval: (key) => approvals.get(key) ?? null,
    setApproval(key, approval) {
      if (approval) approvals.set(key, approval); else approvals.delete(key);
      emit(key);
    },
    clear(key) {
      texts.delete(key);
      approvals.delete(key);
      phases.delete(key);
      past.delete(key);
      emit(key);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
