// The bench: how good is the LAPTOP brain alone (MASTER I 1B.8)? Used by contest.mjs to compare models and settings on the build of today. Every job goes
// one way: with files of its own to a run in their folder, all others to the chat. Offline, so no other brain can help, and nobody is asked for one.
import { FULL, loadAgain, onCard } from '../../../src/llm/card.js';
import { createOllama } from '../../../src/llm/ollama.js';
import { createDoor as before } from './before.mjs';

const CAP_MS = 10 * 60000;

// A model that sits partly beside the graphics card is a fifth slower, and that is no fault of the model: before every job it is loaded, and loaded
// again up to three times when a part stayed outside. One that is too big for the card (its share does not grow) is measured as it is.
async function ready(ollama, model, numCtx) {
  const load = { model, numCtx, keepAlive: '30m', signal: AbortSignal.timeout(5 * 60000) };
  await (await ollama.chat({ model, messages: [], keep_alive: load.keepAlive, options: { num_ctx: numCtx } }, { signal: load.signal })).text();
  let at = await onCard(ollama, model);
  for (let i = 0; i < 3 && at && at.share < FULL; i += 1) {
    const then = await loadAgain(ollama, load);
    if (!then || then.share <= at.share) break;
    at = then;
  }
  return at ? Math.round(at.share * 100) / 100 : null;
}

export async function createDoor({ paths, jobs, env = {}, visible = [] }) {
  const door = await before({
    paths, jobs, visible, once: true, chatCapMs: CAP_MS, runCapMs: CAP_MS,
    env: { MCP: 'false', MEMORY_JOBS: 'false', OMNIROUTE_API_KEY: 'bench-no-key', ...env },
    prepare: async (client) => {
      const set = await client.call('/api/settings/brain', { method: 'PUT', body: { cloud: false, mode: 'offline' } });
      if (set.status !== 200) throw new Error(`the bench could not go offline: HTTP ${set.status} ${set.text.slice(0, 200)}`);
      // jokes are extra calls to the model; the contest is about the work
      await client.call('/api/settings/character', { method: 'PUT', body: { level: 'serious' } });
    },
  });
  const ollama = createOllama('http://127.0.0.1:11434');
  const model = env.CHAT_MODEL ?? door.model;
  return {
    ...door, mode: 'offline',
    async perform(job, ctx, tools) {
      const share = await ready(ollama, model, Number(env.NUM_CTX ?? 32768));
      const outcome = await door.perform(job, ctx, tools);
      return { ...outcome, onCard: share };
    },
  };
}
