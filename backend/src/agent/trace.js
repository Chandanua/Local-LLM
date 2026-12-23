// P4.6: the trace of one run, for looking at it afterwards: what happened when, how long it took, how many tokens it
// used, and every decision. Built from the rows that are stored anyway (steps, audit); nothing extra is recorded.
//
// A row is written when its activity ENDS, so a bar starts at created_at minus the measured time. What was not measured
// has durationMs null and gets no bar: the time between the bars is shown as "other", never guessed.
const RESULT_CHARS = 2000;
const ARGS_CHARS = 1000;
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const clip = (value, max) => {
  if (value === undefined || value === null) return null;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > max ? `${text.slice(0, max)}… (${text.length - max} more characters)` : text;
};
const sum = (list, of) => list.reduce((n, x) => n + (of(x) ?? 0), 0);

export const auditRow = ({ args_json: args, ...row }) => ({ ...row, args: parse(args) ?? {} });

export function buildTrace(run, steps, audit, { now = Date.now() } = {}) {
  const t0 = Date.parse(run.started_at);
  const active = !run.ended_at;
  const decisions = audit.map(auditRow);
  const byCall = new Map(decisions.map((a) => [a.tool_call_id, a]));
  const at = (iso) => Date.parse(iso) - t0;
  const spans = [];
  const waiting = new Map(); // approvalId -> its span, until the answer row comes

  const add = (row, kind, label, durationMs, more = {}) => {
    const end = at(row.created_at);
    const measured = typeof durationMs === 'number';
    const span = {
      id: row.id, stepN: row.n, kind, label, startMs: Math.max(0, end - (measured ? durationMs : 0)), durationMs: measured ? durationMs : null,
      tokensIn: row.tokens_in ?? null, tokensOut: row.tokens_out ?? null, error: row.error ?? null, ...more,
    };
    spans.push(span);
    return span;
  };

  for (const row of steps) {
    const data = parse(row.result_json) ?? {};
    switch (row.kind) {
      case 'plan':
        add(row, 'model', 'Made the plan', row.latency_ms, { model: row.model, result: clip(data, RESULT_CHARS) });
        break;
      case 'model':
        add(row, 'model', data.kind === 'compact' ? 'Shortened the history' : `Step ${row.n}: model`, row.latency_ms, {
          model: row.model, doneReason: row.done_reason, repaired: row.valid_call === 0,
        });
        break;
      case 'tool': {
        const ran = byCall.get(data.toolCallId);
        add(row, 'tool', row.tool, ran?.duration_ms, {
          toolCallId: data.toolCallId ?? null, decision: row.decision, ok: data.ok ?? null, summary: clip(data.summary, 300),
          args: clip(parse(row.args_json), ARGS_CHARS), result: clip(data.result, RESULT_CHARS),
        });
        break;
      }
      case 'approval': {
        if (data.phase !== 'resolved') {
          waiting.set(data.approvalId, add(row, 'waiting', `Waited for your OK: ${row.tool ?? data.tool ?? 'a tool'}`, undefined, { toolCallId: data.toolCallId ?? null, decision: null }));
          break;
        }
        const span = waiting.get(data.approvalId);
        waiting.delete(data.approvalId);
        if (span) { span.durationMs = Math.max(0, at(row.created_at) - span.startMs); span.decision = data.decision ?? row.decision; span.summary = data.note ?? null; }
        break;
      }
      case 'reflect': {
        const checks = data.checks ?? [];
        add(row, 'checks', checks.length ? `Checks: ${checks.map((c) => c.command).join(', ')}` : 'Checks', checks.length ? sum(checks, (c) => c.durationMs) : undefined, {
          ok: data.passed ?? null, summary: clip(data.note, 300), result: clip(checks, RESULT_CHARS),
        });
        break;
      }
      case 'sandbox':
        // "deliver" is your click after the run, maybe days later: listed, but not part of the run's time
        add(row, 'checks', data.phase === 'deliver' ? 'Delivered the branch (your click)' : data.phase === 'folder' ? 'Made the work folder' : data.phase === 'again' ? 'Your files as you gave them, for another try' : 'Got the sandbox ready', data.durationMs, {
          ok: !data.error, summary: clip(data.error ?? data.branch ?? data.workspace, 300), ...(data.phase === 'deliver' ? { afterRun: true } : {}),
        });
        break;
      case 'final':
        add(row, 'end', `Ended: ${data.status ?? run.status}`, undefined, { summary: clip(data.error ?? data.summary, 300) });
        break;
      case 'error': // the server stopped; this row was written at its next start
        add(row, 'end', 'Stopped with the app', undefined, { afterRun: data.code === 'SERVER_STOPPED' });
        break;
      default:
        add(row, 'end', row.kind, undefined);
    }
  }
  // A card nobody has answered yet: still counting while the run is active, unknown when the app stopped meanwhile.
  if (active) for (const span of waiting.values()) span.durationMs = Math.max(0, now - t0 - span.startMs);

  const inRun = spans.filter((s) => !s.afterRun);
  const totalMs = active ? Math.max(0, now - t0) : Math.max(0, ...inRun.map((s) => s.startMs + (s.durationMs ?? 0)));
  const ms = (kind) => sum(inRun.filter((s) => s.kind === kind), (s) => s.durationMs);
  const time = { model: ms('model'), tool: ms('tool'), checks: ms('checks'), waiting: ms('waiting') };
  const tools = spans.filter((s) => s.kind === 'tool');
  const models = spans.filter((s) => s.kind === 'model');
  return {
    run: {
      id: run.id, goal: run.goal, mode: run.mode, model: run.model, status: run.status, active, startedAt: run.started_at, endedAt: run.ended_at ?? null,
      promptVersion: run.prompt_version, policyVersion: run.policy_version,
    },
    totals: {
      totalMs, time: { ...time, other: Math.max(0, totalMs - time.model - time.tool - time.checks - time.waiting) },
      tokensIn: sum(models, (s) => s.tokensIn), tokensOut: sum(models, (s) => s.tokensOut),
      modelCalls: models.length, repaired: models.filter((s) => s.repaired).length,
      toolCalls: tools.length, toolsFailed: tools.filter((s) => s.ok === false).length,
      asked: spans.filter((s) => s.kind === 'waiting').length,
      // a call that could not work (a patch that does not fit) is turned back without asking: a failed call, not a no
      denied: decisions.filter((d) => d.decision === 'deny' || (['deny', 'timeout'].includes(d.resolution) && d.resolved_by !== 'policy')).length,
    },
    spans,
    audit: decisions,
  };
}
