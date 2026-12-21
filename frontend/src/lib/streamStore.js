// The text of answers that are still being written, one entry per chat. It lives outside React state so
// that a token re-renders only the streaming bubble, not the whole app.
export function createStreamStore() {
  const texts = new Map();
  const approvals = new Map(); // P5.6: a card that asks you something while the answer is being made ("Should I look at your screen?")
  const listeners = new Set();
  const emit = (key) => listeners.forEach((listener) => listener(key));

  return {
    start(key) {
      texts.set(key, '');
      emit(key);
    },
    append(key, piece) {
      texts.set(key, (texts.get(key) ?? '') + piece);
      emit(key);
    },
    text: (key) => texts.get(key) ?? '',
    approval: (key) => approvals.get(key) ?? null,
    setApproval(key, approval) {
      if (approval) approvals.set(key, approval); else approvals.delete(key);
      emit(key);
    },
    clear(key) {
      texts.delete(key);
      approvals.delete(key);
      emit(key);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
