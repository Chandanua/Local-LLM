// P4.2 card item 5: the agent's memory tools. memory_search reads live facts and episodes; memory_remember only
// ever creates a PENDING fact (you confirm it in the Memory panel), and the policy asks you before it runs.
import { z } from 'zod';
import { defineTool } from './registry.js';
import { memoryRefuses, saysRemember } from '../memory/guard.js';

export function createMemoryTools(memoryService) {
  const memorySearch = defineTool({
    name: 'memory_search',
    description: "Search what the user confirmed earlier (facts about them, their projects and machine) and short summaries of earlier chats and runs.",
    inputSchema: z.object({ query: z.string().min(2).max(300) }),
    readOnly: true,
    execute: async ({ query }) => ({ results: await memoryService.search(query, { limit: 8 }) }),
  });

  const memoryRemember = defineTool({
    name: 'memory_remember',
    description: 'Suggest one durable fact about the user, a project or the machine. It is saved only after the user confirms it. Never secrets.',
    inputSchema: z.object({
      subject: z.string().min(1).max(80).describe('"user", "project:<name>" or "machine"'),
      predicate: z.string().min(1).max(60).describe('short snake_case relation, e.g. prefers_package_manager'),
      object: z.string().min(1).max(300),
      kind: z.enum(['profile', 'preference', 'project', 'event']),
    }),
    readOnly: false,
    risk: 'low',
    execute: async (args, ctx) => {
      const never = memoryRefuses(args, { asked: saysRemember(ctx?.wish) }); // I2, 2.3b: passwords and numbers never, health and money only on his word
      if (never) return { saved: false, reason: never };
      const f = await memoryService.remember(args, { runId: ctx?.runId ?? null });
      return f.skipped ? { saved: false, reason: f.skipped } : { saved: 'pending', id: f.id, note: 'The user will confirm or reject it.' };
    },
  });

  return [memorySearch, memoryRemember];
}
