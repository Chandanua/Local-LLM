// P3.3 (book 8.3.1, 9.5): the plan is a small JSON object made with format set to this schema, so it parses.
import { jsonrepair } from 'jsonrepair';
import { z } from 'zod';
import { agentPrompt } from './prompts.js';

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    goal: { type: 'string' },
    assumptions: { type: 'array', items: { type: 'string' } },
    steps: {
      type: 'array',
      minItems: 1,
      maxItems: 7,
      items: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          action: { type: 'string' },
          tool: { type: 'string' },
          expected: { type: 'string' },
          verify: { type: 'string' },
        },
        required: ['id', 'action', 'expected', 'verify'],
      },
    },
    done_when: { type: 'array', items: { type: 'string' } },
    risks: { type: 'array', items: { type: 'string' } },
  },
  required: ['goal', 'steps', 'done_when'],
};

const planShape = z.object({
  goal: z.string(),
  assumptions: z.array(z.string()).default([]),
  steps: z.array(z.object({
    id: z.number().int(),
    action: z.string(),
    tool: z.string().optional(),
    expected: z.string(),
    verify: z.string(),
  })).min(1).max(7),
  done_when: z.array(z.string()),
  risks: z.array(z.string()).default([]),
});

export function parsePlan(content) {
  let value;
  try {
    value = JSON.parse(content);
  } catch {
    value = JSON.parse(jsonrepair(String(content ?? '')));
  }
  const parsed = planShape.safeParse(value);
  if (!parsed.success) {
    throw new Error(`the plan does not match the schema: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}

// A new plan, or a revised one when oldPlan and reason are given (book 8.3.2).
export async function makePlan(llm, { goal, workspace, context = 'nothing yet', oldPlan, reason, seed, signal }) {
  let content = agentPrompt('planner.md', { goal, workspace, context });
  if (oldPlan) content += `\n\nThe current plan needs revising.\nOld plan: ${JSON.stringify(oldPlan)}\nWhat happened: ${reason}`;
  const reply = await llm.chat({ messages: [{ role: 'user', content }], format: PLAN_SCHEMA, seed, signal });
  return { plan: parsePlan(reply.message?.content), reply };
}
