// MASTER I 3.3: ready before he presses Enter. When the window opens, when he starts typing and when he starts to talk, the laptop brain is loaded (with the
// options of the real calls, or the next call would load it again), and the work box is woken and held for a few minutes, so a job does not wait for either.
import { onCard } from './card.js';

const LEFT_MS = 5 * 60_000; // it stays loaded at least this long: nothing to do
const HOLD_SEC = 300;

// box: () -> { exec } | null. wanted: () -> false while the laptop brain is not the one that thinks.
export function createReady({ ollama, model, numCtx, keepAlive, box = () => null, wanted = () => true, busy = () => false, restMs = 20_000, now = () => Date.now(), log = () => {} }) {
  let last = -Infinity; let working = null; let held = null;
  const stop = new AbortController();
  async function work() {
    const at = await onCard(ollama, model, { signal: AbortSignal.timeout(1500) }); // no server: this throws, and nothing else is started
    if (wanted() && !busy() && !(at && at.until - now() > LEFT_MS)) {
      await (await ollama.chat({ model, messages: [], keep_alive: keepAlive, options: { num_ctx: numCtx } }, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(120_000)]) })).text();
    }
    if (!held && !stop.signal.aborted) {
      const b = box();
      if (b) held = Promise.resolve(b.exec(`exec sleep ${HOLD_SEC}`, { timeoutSec: HOLD_SEC + 10, signal: stop.signal })).catch(() => null).finally(() => { held = null; });
    }
  }
  return {
    // cheap to call on every key: at most one look every 20 seconds
    get() {
      if (stop.signal.aborted || working || now() - last < restMs) return false;
      last = now();
      working = work().catch((err) => { if (!stop.signal.aborted) log(`[ready] ${err?.cause?.code ?? err?.message ?? err}`); }).finally(() => { working = null; });
      return true;
    },
    idle: () => working ?? Promise.resolve(),
    close() { stop.abort(); },
  };
}
