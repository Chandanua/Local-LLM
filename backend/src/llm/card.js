// Is the laptop brain fully on the graphics card? After a load Ollama now and then leaves a part of it beside the card: its look at the card timed out
// and it used an old number of the free memory (23 December: 1 of 9 loads; 38 instead of 48 tokens a second, until the next load). Nothing tells him why
// Jarvis got slower. So Jarvis looks now and then, and loads the model once more while nobody waits. A model that is too big for the card stays as it is.
export const FULL = 0.97;

// -> { share: 0..1, until: ms } or null when it is not loaded
export async function onCard(ollama, model, { signal = AbortSignal.timeout(5000) } = {}) {
  const res = await ollama.ps({ signal });
  if (!res.ok) return null;
  const m = ((await res.json()).models ?? []).find((x) => x.name === model || x.model === model);
  return m?.size ? { share: (m.size_vram ?? 0) / m.size, until: Date.parse(m.expires_at) || 0 } : null;
}

// Out and in again, with the options of the real calls (other ones would make the next call load it a third time).
export async function loadAgain(ollama, { model, numCtx, keepAlive, signal }) {
  await (await ollama.chat({ model, messages: [], keep_alive: 0 }, { signal })).text();
  for (let i = 0; i < 20 && await onCard(ollama, model); i += 1) await new Promise((r) => { setTimeout(r, 250); });
  await (await ollama.chat({ model, messages: [], keep_alive: keepAlive, options: { num_ctx: numCtx } }, { signal })).text();
  return onCard(ollama, model);
}

// look() -> null (nothing to do) or { before, after }
// kept: what the server keeps of old talks (kept.js); too much of it is the other reason to load the model again
export function createCardWatch({ ollama, models, numCtx, keepAlive, foreground, kept = null, minLeftMs = 10 * 60_000, restMs = 6 * 3600_000, now = () => Date.now(), log = () => {} }) {
  const rest = new Map(); // a model that stayed partly beside the card after a second load -> when to try again
  let looking = null;
  async function work() {
    if (foreground.busy()) return null;
    for (const model of new Set(models)) {
      const at = await onCard(ollama, model);
      // not loaded; fully on it; tried in vain; or he has been away for a while and it goes to sleep soon anyway
      const heavy = at && kept?.many(model) && await kept.tightSoon(model) ? kept.mb(model) : 0;
      if (!at || (!heavy && (at.share >= FULL || now() < (rest.get(model) ?? 0))) || at.until - now() < minLeftMs) continue;
      const after = await foreground.background('card', (signal) => loadAgain(ollama, { model, numCtx, keepAlive, signal }), { maxYields: 1 });
      if (after && after.share < FULL) rest.set(model, now() + restMs);
      if (heavy) { log(`[card] ${model} is loaded again: the server kept about ${heavy} MB of old talks`); return { before: at.share, after: after?.share ?? null, heavy }; }
      log(`[card] ${model} was only ${Math.round(at.share * 100)}% on the graphics card; loaded again: ${after ? `${Math.round(after.share * 100)}%` : 'not loaded'}`);
      return { before: at.share, after: after?.share ?? null };
    }
    return null;
  }
  return { look: () => { looking ??= work().catch((err) => { if (err?.name !== 'Yielded') log(`[card] ${err?.message ?? err}`); return null; }).finally(() => { looking = null; }); return looking; } };
}
