// P3.3 (book 8.2): the bounded agent loop. It plans, then calls the model with the mode's tools step by step,
// executes the calls, and feeds the results back until the model calls finish. Every cap ends the run with a
// named status, never with a thrown error that loses state:
// finished | blocked | no_tool_call | step_cap | token_cap | time_cap | format_failure | provider_error | cancelled
import { estimateTokens } from '../llm/budget.js';
import { formatResult } from '../tools/registry.js';
import { makePlan } from './plan.js';
import { agentPrompt } from './prompts.js';
import { parseToolCalls, reaskPrompt, ToolFormatError } from './toolcalls.js';

export const DEFAULT_BUDGET = Object.freeze({
  maxSteps: 25, maxCallsPerStep: 4, maxTokens: 300000, maxMinutes: 20, maxFormatFailures: 3, numCtx: 32768,
});

const NUDGE = 'You did not call a tool. Continue with a tool call, or call finish with your answer and the evidence.';
const usage = (reply) => (reply?.prompt_eval_count ?? 0) + (reply?.eval_count ?? 0);

// Only the fields Ollama needs, so the assistant message is sent back as it was received (book 8.1.4).
const assistantMessage = (m) => ({
  role: 'assistant',
  content: m?.content ?? '',
  ...(m?.thinking ? { thinking: m.thinking } : {}),
  ...(m?.tool_calls?.length ? { tool_calls: m.tool_calls } : {}),
});

// Book 8.2.3: past 70% of num_ctx, everything but the system message and the last 8 messages becomes one note.
async function compactIfNeeded(messages, { llm, budget, goal, signal, trace, step }) {
  const size = estimateTokens(JSON.stringify(messages), 'code');
  if (size < budget.numCtx * 0.7 || messages.length <= 10) return messages;
  const middle = messages.slice(1, -8);
  const transcript = middle.map((m) => {
    if (m.role === 'tool') return `tool ${m.tool_name}: ${String(m.content).slice(0, 300)}`;
    if (m.tool_calls?.length) return `assistant called ${m.tool_calls.map((c) => `${c.function?.name}(${JSON.stringify(c.function?.arguments)})`).join(', ')}`;
    return `${m.role}: ${String(m.content).slice(0, 600)}`;
  }).join('\n');
  const reply = await llm.chat({ messages: [{ role: 'user', content: agentPrompt('compact.md', { goal, transcript }) }], signal });
  trace.model(step, reply, { kind: 'compact', validCall: null });
  return [messages[0], { role: 'user', content: `Progress so far: ${reply.message?.content ?? ''}` }, ...messages.slice(-8)];
}

// run: { id, goal, workspace, mode, seed }. deps: { llm, registry, trace, budget, signal, profile, now, gate }.
// trace: status(s), plan(plan, reply), model(step, reply, extra), tool(step, toolCallId, call, outcome, decision),
// final(status, details). gate({ step, toolCallId, call }) -> { allowed, decision, result?, executed?(outcome, ms) }
// (P3.6; without it every call runs). Returns the final status.
export async function runAgent(run, deps) {
  const { llm, registry, trace, signal } = deps;
  const budget = { ...DEFAULT_BUDGET, ...deps.budget };
  const deadline = Date.now() + budget.maxMinutes * 60000;
  let tokens = 0;
  const written = new Set(); // P3.7: paths the write tools really changed

  const end = (status, details = {}) => {
    trace.final(status, { tokens, writtenFiles: [...written], ...details });
    return status;
  };

  try {
    trace.status('planning');
    let planned;
    try {
      planned = await makePlan(llm, { goal: run.goal, workspace: run.workspace, seed: run.seed, signal });
    } catch (err) {
      if (err?.status || signal?.aborted) throw err; // Ollama errors and cancel are handled below
      return end('format_failure', { error: `planning: ${err.message}` });
    }
    const { plan, reply: planReply } = planned;
    tokens += usage(planReply);
    trace.plan(plan, planReply);
    if (signal?.aborted) return end('cancelled');

    const system = agentPrompt('run_system.md', {
      assistantName: deps.profile?.assistantName || 'Jarvis',
      name: deps.profile?.name || 'the user',
      workspace: run.workspace,
      mode: run.mode,
      date: (deps.now ?? new Date()).toDateString(),
    });
    let messages = [
      { role: 'system', content: system },
      { role: 'user', content: run.goal },
      { role: 'user', content: `Plan accepted:\n${JSON.stringify(plan)}` },
    ];
    const tools = registry.schemas(run.mode);
    const resultIds = new Set();
    let failures = 0;
    let nudged = false;
    trace.status('running');

    for (let step = 1; step <= budget.maxSteps; step += 1) {
      if (signal?.aborted) return end('cancelled');
      if (Date.now() > deadline) return end('time_cap');
      messages = await compactIfNeeded(messages, { llm, budget, goal: run.goal, signal, trace, step });

      let reply = await llm.chat({ messages, tools, seed: run.seed + step, signal });
      tokens += usage(reply);
      const empty = !reply.message?.content?.trim() && !reply.message?.tool_calls?.length;
      if (empty) { // book 8.2.4: retry once with seed + 1
        reply = await llm.chat({ messages, tools, seed: run.seed + step + 1, signal });
        tokens += usage(reply);
      }

      let parsed;
      try {
        parsed = await parseToolCalls(reply, {
          registry,
          mode: run.mode,
          reask: async (problems, bad) => {
            const retry = await llm.chat({
              messages: [...messages, assistantMessage(bad.message), { role: 'user', content: reaskPrompt(problems) }], tools, seed: run.seed + step, signal,
            });
            tokens += usage(retry);
            return retry;
          },
        });
        failures = 0;
      } catch (err) {
        if (!(err instanceof ToolFormatError)) throw err;
        failures += 1;
        trace.model(step, reply, { validCall: 0, error: err.message });
        if (tokens > budget.maxTokens) return end('token_cap');
        if (failures >= budget.maxFormatFailures) return end('format_failure', { error: err.message });
        continue;
      }
      trace.model(step, parsed.reply, { validCall: parsed.valid ? 1 : 0, reasked: parsed.reasked });
      if (tokens > budget.maxTokens) return end('token_cap');
      messages.push(assistantMessage(parsed.reply.message));

      if (!parsed.calls.length) {
        if (!nudged) {
          nudged = true;
          messages.push({ role: 'user', content: NUDGE });
          continue;
        }
        return end('no_tool_call', { summary: parsed.reply.message?.content ?? '' });
      }

      const calls = parsed.calls.slice(0, budget.maxCallsPerStep);
      for (let i = 0; i < calls.length; i += 1) {
        const call = calls[i];
        const toolCallId = `t${step}.${i + 1}`;
        if (call.name === 'finish') {
          const unknownEvidence = call.args.evidence.map((e) => e.tool_result_id).filter((id) => !resultIds.has(id));
          return end(call.args.status === 'blocked' ? 'blocked' : 'finished', { ...call.args, unknownEvidence });
        }
        // P3.6: the policy decides before anything runs; an "ask" waits here for your answer (book 8.4.3).
        const gate = deps.gate ? await deps.gate({ step, toolCallId, call }) : { allowed: true, decision: 'allow' };
        if (signal?.aborted) return end('cancelled');
        let outcome;
        if (gate.allowed) {
          const started = Date.now();
          outcome = await registry.call(call.name, call.args, { workspace: run.workspace, signal });
          gate.executed?.(outcome, Date.now() - started);
          if (registry.isWrite(call.name) && outcome.ok && !outcome.result?.error && outcome.result?.path) written.add(outcome.result.path);
        } else {
          outcome = { ok: false, args: call.args, result: gate.result };
        }
        resultIds.add(toolCallId);
        trace.tool(step, toolCallId, call, outcome, gate.decision);
        messages.push({ role: 'tool', tool_name: call.name, content: formatResult({ tool_result_id: toolCallId, ...outcome.result }) });
      }
      if (parsed.calls.length > calls.length) {
        messages.push({ role: 'user', content: `Only the first ${budget.maxCallsPerStep} tool calls of a step run; repeat the others if still needed.` });
      }
    }
    return end('step_cap');
  } catch (err) {
    if (signal?.aborted) return end('cancelled');
    return end('provider_error', { error: err?.message ?? String(err), code: err?.code });
  }
}
