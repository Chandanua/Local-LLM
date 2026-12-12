// The text of answers that are still being written, one entry per chat. It lives outside React state so
// that a token re-renders only the streaming bubble, not the whole app.
export function createStreamStore() {
  const texts = new Map();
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
    clear(key) {
      texts.delete(key);
      emit(key);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
