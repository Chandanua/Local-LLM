// P3.3 (book 8.2.2): malformed tool calls are repaired (jsonrepair), checked against the tool's zod schema,
// re-asked exactly once with the problems named, and a second failure is thrown as a ToolFormatError.
import { jsonrepair } from 'jsonrepair';
import { explain, mend } from './mend.js';
import { agentPrompt } from './prompts.js';

export class ToolFormatError extends Error {}

// A tool call written into the message text instead of being emitted (JSON object, Qwen <tool_call>, fenced).
const PRINTED_CALL = /(<tool_call>|^\s*(```(json)?\s*)?\{[\s\S]*"(name|function)"\s*:)/;

export const reaskPrompt = (problems) => agentPrompt('reask.md', { problems: problems.map((p) => `- ${p}`).join('\n') });

// { calls: [{ name, args, repaired }], problems: [string] } for one reply, without asking the model anything.
// With a mode, a tool the mode does not expose counts as unknown (book 8.4.1).
export function checkCalls(reply, registry, mode) {
  const raw = reply?.message?.tool_calls ?? [];
  const calls = [];
  const problems = [];
  raw.forEach((tc, i) => {
    const name = tc?.function?.name;
    let args = tc?.function?.arguments ?? {};
    let repaired = false;
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args);
      } catch {
        try {
          args = JSON.parse(jsonrepair(args));
          repaired = true;
        } catch {
          problems.push(`call ${i + 1}: the arguments are not JSON`);
          return;
        }
      }
    }
    const tool = registry.get(name);
    if (!tool || (mode && !registry.exposedIn(mode, name))) {
      const names = mode ? registry.schemas(mode).map((s) => s.function.name) : registry.names();
      problems.push(`call ${i + 1}: unknown tool "${name}". Tools: ${names.join(', ')}`);
      return;
    }
    const better = mend(tool, args);
    if (better) { args = better; repaired = true; }
    const parsed = tool.inputSchema.safeParse(args ?? {});
    if (!parsed.success) {
      problems.push(`call ${i + 1} (${name}): ${explain(tool, args, parsed.error.issues)}`);
      return;
    }
    calls.push({ name, args: parsed.data, repaired });
  });
  if (!raw.length && PRINTED_CALL.test(reply?.message?.content ?? '')) {
    problems.push('the tool call was printed as text instead of being emitted as a tool call');
  }
  return { calls, problems };
}

// reask(problems, badReply) sends the re-ask and returns the new reply. Returns { calls, reply, valid, reasked }:
// valid is true only when the first reply was right without repair (book 8.12 first-attempt validity).
export async function parseToolCalls(reply, { registry, reask, mode }) {
  const first = checkCalls(reply, registry, mode);
  if (!first.problems.length) return { calls: first.calls, reply, valid: first.calls.every((c) => !c.repaired), reasked: false };
  const retry = await reask(first.problems, reply);
  const second = checkCalls(retry, registry, mode);
  if (second.problems.length) {
    const err = new ToolFormatError(`tool format failure: ${second.problems.join(' | ')}`);
    err.replies = [reply, retry];
    throw err;
  }
  return { calls: second.calls, reply: retry, valid: false, reasked: true, firstReply: reply };
}
