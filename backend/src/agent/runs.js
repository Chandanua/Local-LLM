// P3.3 (book 4.3.5, 8.12.1): runs live in SQLite. Every model call and tool call is a row in steps, every tool
// call also an audit row, and every row is also an SSE event (with runId and stepN). A late subscriber first gets
// the past events rebuilt from the steps table, then the live ones. Runs execute one at a time (one GPU).
import { randomUUID, createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { runAgent } from './loop.js';

const now = () => new Date().toISOString();
const ACTIVE = new Set(['queued', 'planning', 'running']);
const clip = (text, max = 32 * 1024) => (text.length <= max ? text : JSON.stringify({ truncated: true, partial: text.slice(0, max - 60) }));
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

// One line a person can read in the timeline (the full result stays in the trace).
export function summarizeResult(tool, result) {
  if (result?.error) return `${result.error.code}: ${result.error.message}`;
  if (tool === 'list_dir') return `${result.entries?.length ?? 0} of ${result.total ?? 0} entries in ${result.path}`;
  if (tool === 'read_file') return `${result.path} lines ${result.startLine}-${result.endLine} of ${result.totalLines}`;
  if (tool === 'grep') return `${result.results?.length ?? 0} matches in ${result.filesScanned ?? 0} files`;
  return 'done';
}

// One event (or two for a tool row) from a stored step row. seq is the row id: a client that lost its connection
// reconnects with ?after=<last seq> and gets only what it missed (P3.4).
function eventsOf(runId, row) {
  const data = parse(row.result_json) ?? {};
  const base = { runId, stepN: row.n, seq: row.id };
  switch (row.kind) {
    case 'plan': return [['plan', { ...base, plan: data }]];
    case 'model': return [['step', {
      ...base, kind: data.kind ?? 'model', model: row.model, tier: row.tier, tokensIn: row.tokens_in, tokensOut: row.tokens_out,
      latencyMs: row.latency_ms, doneReason: row.done_reason, validCall: row.valid_call, error: row.error ?? undefined,
    }]];
    case 'tool': return [
      ['tool_call', { ...base, toolCallId: data.toolCallId, tool: row.tool, args: parse(row.args_json), decision: row.decision }],
      ['tool_result', { ...base, toolCallId: data.toolCallId, ok: data.ok, summary: data.summary, truncated: Boolean(data.result?.truncated), result: data.result }],
    ];
    case 'final': return [['final', { ...base, ...data }]];
    case 'error': return [['error', { ...base, code: data.code, message: row.error }]];
    default: return [];
  }
}

export function createRunService({ store, registry, llmFor, model, promptVersion, budget, profile }) {
  const emitters = new Map();
  const controllers = new Map();
  let queue = Promise.resolve();

  // A run that was queued or running when the server stopped can never finish: close it with a named reason.
  for (const { id } of store.all(`SELECT id FROM runs WHERE status IN ('queued', 'planning', 'running')`)) {
    const { n } = store.get('SELECT COALESCE(MAX(n), 0) AS n FROM steps WHERE run_id = ?', id);
    store.run(`INSERT INTO steps (run_id, n, kind, result_json, error, created_at) VALUES (?, ?, 'error', ?, ?, ?)`,
      id, n + 1, JSON.stringify({ code: 'SERVER_STOPPED' }), 'the server stopped while this run was active', now());
    store.run(`UPDATE runs SET status = 'cancelled', ended_at = ? WHERE id = ?`, now(), id);
  }

  const emitterOf = (id) => {
    if (!emitters.has(id)) emitters.set(id, new EventEmitter().setMaxListeners(50));
    return emitters.get(id);
  };
  const emit = (id, event, data) => emitterOf(id).emit('event', event, data);

  const insertStep = (runId, n, fields) => {
    const row = {
      run_id: runId, n, kind: fields.kind, model: fields.model ?? null, tier: fields.tier ?? null, tool: fields.tool ?? null,
      args_json: fields.args === undefined ? null : JSON.stringify(fields.args),
      result_json: fields.result === undefined ? null : clip(JSON.stringify(fields.result)),
      decision: fields.decision ?? null, tokens_in: fields.tokensIn ?? null, tokens_out: fields.tokensOut ?? null,
      latency_ms: fields.latencyMs ?? null, done_reason: fields.doneReason ?? null, valid_call: fields.validCall ?? null,
      error: fields.error ?? null, created_at: now(),
    };
    const info = store.run(`INSERT INTO steps (run_id, n, kind, model, tier, tool, args_json, result_json, decision, tokens_in, tokens_out,
      latency_ms, done_reason, valid_call, error, created_at) VALUES (@run_id, @n, @kind, @model, @tier, @tool, @args_json,
      @result_json, @decision, @tokens_in, @tokens_out, @latency_ms, @done_reason, @valid_call, @error, @created_at)`, row);
    row.id = Number(info.lastInsertRowid);
    for (const [event, data] of eventsOf(runId, row)) emit(runId, event, data);
  };

  const setStatus = (id, status, extra = '') => {
    store.run(`UPDATE runs SET status = ?${extra} WHERE id = ?`, status, id);
    emit(id, 'status', { runId: id, status });
  };

  function traceFor(run) {
    let lastStep = 0;
    return {
      status: (status) => setStatus(run.id, status),
      plan: (plan, reply) => insertStep(run.id, 0, {
        kind: 'plan', model, tier: 'local', result: plan, tokensIn: reply?.prompt_eval_count, tokensOut: reply?.eval_count, latencyMs: reply?.latencyMs,
      }),
      model: (step, reply, extra = {}) => {
        lastStep = step;
        insertStep(run.id, step, {
          kind: 'model', model, tier: 'local', tokensIn: reply?.prompt_eval_count, tokensOut: reply?.eval_count, latencyMs: reply?.latencyMs,
          doneReason: reply?.done_reason, validCall: extra.validCall ?? null, error: extra.error, result: extra.kind ? { kind: extra.kind } : undefined,
        });
        store.run('UPDATE runs SET tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?', reply?.prompt_eval_count ?? 0, reply?.eval_count ?? 0, run.id);
      },
      tool: (step, toolCallId, call, outcome) => {
        const summary = summarizeResult(call.name, outcome.result);
        insertStep(run.id, step, { kind: 'tool', tool: call.name, args: call.args, decision: 'allow', result: { toolCallId, ok: outcome.ok && !outcome.result?.error, summary, result: outcome.result } });
        // Read-only tools are allowed by default until the policy file (P3.6); the audit row records that.
        store.run(`INSERT INTO audit (ts, run_id, step_n, tool_call_id, tool, args_json, mode, rule_id, decision, resolved_by, note)
          VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'allow', 'policy', ?)`, now(), run.id, step, toolCallId, call.name, JSON.stringify(outcome.args ?? call.args), run.mode, summary);
      },
      final: (status, details) => {
        const final = {
          status,
          summary: details.summary ?? '',
          changedFiles: details.changed_files ?? [],
          evidence: details.evidence ?? [],
          unknownEvidence: details.unknownEvidence ?? [],
          verification: details.verification ?? (status === 'finished' ? 'read-only run, nothing to verify' : 'not_run'),
          nextSteps: details.next_steps ?? [],
          finishStatus: details.status,
          error: details.error,
          tokens: details.tokens,
        };
        insertStep(run.id, lastStep + 1, { kind: 'final', result: final });
        store.run('UPDATE runs SET status = ?, ended_at = ? WHERE id = ?', status, now(), run.id);
        emit(run.id, 'status', { runId: run.id, status });
        emitterOf(run.id).emit('end');
        emitters.delete(run.id); // later subscribers replay from the steps table
      },
    };
  }

  return {
    // { goal, workspace, mode, chatId } -> { runId, status: 'queued' }; the run starts when the GPU is free.
    start({ goal, workspace, mode, chatId = null }) {
      const id = randomUUID();
      const seed = parseInt(createHash('sha256').update(id).digest('hex').slice(0, 7), 16);
      store.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at)
        VALUES (?, ?, ?, ?, 'local', ?, ?, 0, 'queued', ?)`, id, chatId, goal, mode, model, promptVersion, now());
      const controller = new AbortController();
      controllers.set(id, controller);
      const run = { id, goal, workspace, mode, seed };
      queue = queue.then(async () => {
        if (controller.signal.aborted) return traceFor(run).final('cancelled', {});
        try {
          await runAgent(run, { llm: llmFor(), registry, trace: traceFor(run), budget, signal: controller.signal, profile: profile?.() });
        } catch (err) {
          traceFor(run).final('provider_error', { error: err?.message ?? String(err) });
        } finally {
          controllers.delete(id);
        }
      });
      return { runId: id, status: 'queued' };
    },

    get(id) {
      const run = store.get('SELECT * FROM runs WHERE id = ?', id);
      if (!run) return null;
      return { ...run, steps: store.all('SELECT * FROM steps WHERE run_id = ? ORDER BY id', id) };
    },

    list({ limit = 20, status } = {}) {
      return status
        ? store.all('SELECT * FROM runs WHERE status = ? ORDER BY started_at DESC LIMIT ?', status, limit)
        : store.all('SELECT * FROM runs ORDER BY started_at DESC LIMIT ?', limit);
    },

    // Past events first (rebuilt from the steps table, only rows after `after` when given), then live ones.
    // onEvent(name, data); returns unsubscribe. onEnd() is called once the run has ended (at once if it already had).
    subscribe(id, onEvent, onEnd, { after = 0 } = {}) {
      // Everything here is synchronous (better-sqlite3), so no event can slip in between the replay and the live feed.
      const run = store.get('SELECT status FROM runs WHERE id = ?', id);
      if (!run) return null;
      onEvent('status', { runId: id, status: run.status });
      for (const row of store.all('SELECT * FROM steps WHERE run_id = ? AND id > ? ORDER BY id', id, after)) {
        for (const [name, data] of eventsOf(id, row)) onEvent(name, data);
      }
      if (!ACTIVE.has(run.status)) {
        onEnd?.();
        return () => {};
      }
      const emitter = emitterOf(id);
      const live = (name, data) => onEvent(name, data);
      const ended = () => onEnd?.();
      emitter.on('event', live);
      emitter.once('end', ended);
      return () => { emitter.off('event', live); emitter.off('end', ended); };
    },

    cancel(id) {
      const run = store.get('SELECT status FROM runs WHERE id = ?', id);
      if (!run) return null;
      controllers.get(id)?.abort();
      return { status: ACTIVE.has(run.status) ? 'cancelling' : run.status };
    },

    // Waits for every queued and running run (tests).
    idle: () => queue,

    // Cancels everything and waits until each run has written its final row (before the db closes).
    shutdown() {
      for (const controller of controllers.values()) controller.abort();
      return queue;
    },
  };
}
