// The bench: how good is the LAPTOP brain alone (MASTER I 1B.8)? Used by contest.mjs to compare models and settings on the build of today. Every job goes
// one way: with files of its own to a run in their folder, all others to the chat. Offline, so no other brain can help, and nobody is asked for one.
import { createDoor as before } from './before.mjs';

const CAP_MS = 10 * 60000;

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
  return { ...door, mode: 'offline' };
}
