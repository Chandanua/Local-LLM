// P4.6: the trace of a run. The unit tests give buildTrace stored rows with known times; the route test drives a real run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { loadConfig } from '../src/config/index.js';
import { buildTrace } from '../src/agent/trace.js';
import { startStubOllama, toolCall } from './stubOllama.js';
import { axisTicks, layoutTrace } from '../../frontend/src/lib/trace.js';

const T0 = Date.parse('2026-12-21T10:00:00.000Z');
const iso = (ms) => new Date(T0 + ms).toISOString();
const RUN = { id: 'r1', goal: 'g', mode: 'act', model: 'm', status: 'finished', started_at: iso(0), ended_at: iso(20000), prompt_version: 'p', policy_version: 1 };
let id = 0;
const row = (n, kind, ms, more = {}) => {
  const { result, args, ...rest } = more;
  id += 1;
  return { id, run_id: 'r1', n, kind, created_at: iso(ms), result_json: result === undefined ? null : JSON.stringify(result), args_json: args === undefined ? null : JSON.stringify(args), ...rest };
};
const audit = (callId, more = {}) => ({ id: 1, run_id: 'r1', step_n: 1, tool_call_id: callId, tool: 'write_file', args_json: '{"path":"a.js"}', decision: 'ask', resolution: 'allow', resolved_by: 'user', ...more });

describe('buildTrace', () => {
  const steps = [
    row(0, 'sandbox', 1500, { result: { phase: 'prepare', branch: 'agent/r1', durationMs: 1200 } }),
    row(0, 'plan', 4000, { latency_ms: 2000, tokens_in: 100, tokens_out: 20, model: 'm', result: { steps: [] } }),
    row(1, 'model', 6000, { latency_ms: 1500, tokens_in: 500, tokens_out: 30, valid_call: 0, model: 'm' }),
    row(1, 'approval', 6100, { tool: 'write_file', result: { phase: 'request', approvalId: 'a1', toolCallId: 't1.1', tool: 'write_file' } }),
    row(1, 'approval', 11100, { decision: 'allow', result: { phase: 'resolved', approvalId: 'a1', decision: 'allow', note: 'ok' } }),
    row(1, 'tool', 11300, { tool: 'write_file', decision: 'approved', args: { path: 'a.js', content: 'x'.repeat(5000) }, result: { toolCallId: 't1.1', ok: true, summary: 'wrote', result: { text: 'y'.repeat(9000) } } }),
    row(1, 'reflect', 15300, { result: { passed: true, checks: [{ command: 'npm test --silent', durationMs: 3000 }, { command: 'npm run lint --silent', durationMs: 900 }], note: 'ok' } }),
    row(2, 'tool', 15400, { tool: 'read_file', decision: 'deny', args: { path: '.env' }, result: { toolCallId: 't2.1', ok: false, summary: 'denied', result: { error: 'denied by policy' } } }),
    row(3, 'final', 20000, { result: { status: 'finished', summary: 'done' } }),
  ];
  const trace = buildTrace(RUN, steps, [audit('t1.1', { duration_ms: 150 }), audit('t2.1', { id: 2, tool: 'read_file', decision: 'deny', resolution: null, resolved_by: 'policy', duration_ms: null })]);

  it('puts every activity where it began, with the measured time', () => {
    expect(trace.spans.map((s) => [s.kind, s.startMs, s.durationMs])).toEqual([
      ['checks', 300, 1200], ['model', 2000, 2000], ['model', 4500, 1500], ['waiting', 6100, 5000], ['tool', 11150, 150], ['checks', 11400, 3900],
      ['tool', 15400, null], ['end', 20000, null],
    ]);
  });

  it('adds up: the parts plus "other" are the whole time', () => {
    const { time, totalMs } = trace.totals;
    expect(totalMs).toBe(20000);
    expect(time).toEqual({ model: 3500, tool: 150, checks: 5100, waiting: 5000, other: 6250 });
    expect(trace.totals).toMatchObject({ tokensIn: 600, tokensOut: 50, modelCalls: 2, repaired: 1, toolCalls: 2, toolsFailed: 1, asked: 1, denied: 1 });
  });

  it('"denied" is a no from you, the clock or the rules, not a call that could not work and was never shown', () => {
    const rows = [
      audit('t1', { decision: 'ask', resolution: 'deny', resolved_by: 'user' }), audit('t2', { decision: 'ask', resolution: 'timeout', resolved_by: 'timeout' }),
      audit('t3', { decision: 'deny', resolution: null, resolved_by: 'policy' }),
      audit('t4', { tool: 'apply_patch', decision: 'ask', resolution: 'deny', resolved_by: 'policy', note: 'not asked: hunk 1 does not match a.js' }),
    ];
    expect(buildTrace(RUN, steps, rows).totals.denied).toBe(3);
  });

  it('keeps decisions, and clips long arguments and results', () => {
    const tool = trace.spans.find((s) => s.toolCallId === 't1.1' && s.kind === 'tool');
    expect(tool).toMatchObject({ decision: 'approved', ok: true, summary: 'wrote' });
    expect(tool.args.length).toBeLessThan(1100);
    expect(tool.result.length).toBeLessThan(2100);
    expect(tool.result).toMatch(/more characters\)$/);
    expect(trace.spans.find((s) => s.kind === 'waiting')).toMatchObject({ decision: 'allow', summary: 'ok' });
    expect(trace.audit[0]).toMatchObject({ tool_call_id: 't1.1', args: { path: 'a.js' } });
    expect(trace.audit[0].args_json).toBeUndefined();
  });

  it('a card that is still open counts up; the run is not over', () => {
    const open = buildTrace({ ...RUN, status: 'waiting', ended_at: null }, steps.slice(0, 4), [], { now: T0 + 9100 });
    expect(open.spans.at(-1)).toMatchObject({ kind: 'waiting', startMs: 6100, durationMs: 3000 });
    expect(open.totals.totalMs).toBe(9100);
  });

  it('a delivery days later, or an app that was off all night, does not stretch the run', () => {
    const late = buildTrace(RUN, [...steps, row(4, 'sandbox', 3 * 86400000, { result: { phase: 'deliver', branch: 'agent/r1' } })], []);
    expect(late.totals.totalMs).toBe(20000);
    expect(late.spans.at(-1)).toMatchObject({ afterRun: true, durationMs: null });
    const stopped = buildTrace({ ...RUN, status: 'cancelled', ended_at: iso(8 * 3600000) }, [...steps.slice(0, 4), row(2, 'error', 8 * 3600000, { error: 'the server stopped', result: { code: 'SERVER_STOPPED' } })], []);
    expect(stopped.totals.totalMs).toBe(6100);
    expect(stopped.spans.find((s) => s.kind === 'waiting').durationMs).toBeNull(); // nobody knows how long the card was open
  });

  it('survives a run without rows and rows it cannot read', () => {
    expect(buildTrace(RUN, [], []).totals).toMatchObject({ totalMs: 0, modelCalls: 0 });
    expect(buildTrace(RUN, [{ id: 1, n: 1, kind: 'tool', tool: 'x', args_json: '{cut', result_json: 'not json', created_at: iso(10) }, { id: 2, n: 1, kind: 'new_kind', created_at: iso(20) }], []).spans).toHaveLength(2);
  });
});

describe('the waterfall', () => {
  const span = (kind, startMs, durationMs, more = {}) => ({ id: `${kind}${startMs}`, kind, startMs, durationMs, ...more });
  const trace = { totals: { totalMs: 10000 }, spans: [span('model', 0, 2000), span('waiting', 2000, 6000), span('tool', 8000, 1000), span('tool', 9000, null), span('checks', 99000, null, { afterRun: true })] };

  it('places bars in percent of the whole time; what was not measured has no bar', () => {
    expect(layoutTrace(trace).rows.map((r) => [r.left, r.width])).toEqual([[0, 20], [20, 60], [80, 10], [90, null], [0, null]]);
  });

  it('can leave out the time a card was open', () => {
    const { totalMs, rows } = layoutTrace(trace, { withoutWaiting: true });
    expect(totalMs).toBe(4000);
    expect(rows.map((r) => [r.kind, r.left, r.width])).toEqual([['model', 0, 50], ['tool', 50, 25], ['tool', 75, null], ['checks', 0, null]]);
  });

  it('marks round times, never too many', () => {
    expect(axisTicks(20000)).toEqual([0, 5000, 10000, 15000, 20000]);
    expect(axisTicks(0)).toEqual([0]);
    for (const ms of [1, 90, 700, 4200, 61000, 1234567, 90000000]) expect(axisTicks(ms).length, String(ms)).toBeLessThanOrEqual(6);
  });
});

describe('GET /api/runs/:id/trace', () => {
  const TOKEN = 't'.repeat(40);
  let app; let stub; let base;
  const as = (r) => r.set('Host', '127.0.0.1:3997').set('Authorization', `Bearer ${TOKEN}`);
  beforeAll(async () => {
    stub = await startStubOllama();
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-trace-'));
    const workspace = path.join(base, 'ws');
    fs.mkdirSync(workspace);
    fs.writeFileSync(path.join(workspace, 'a.txt'), 'hello');
    app = createApp(loadConfig({
      API_TOKEN: TOKEN, PORT: '3997', DATA_DIR: path.join(base, 'data'), OLLAMA_HOST: stub.url, CHAT_MODEL: 'test-model', EMBED_MODEL: 'test-embed', WORKSPACES: workspace,
    }));
  });
  afterAll(async () => { await app.locals.shutdown(); await stub.close(); fs.rmSync(base, { recursive: true, force: true, maxRetries: 5 }); });

  it('returns the run, its spans with tokens and time, and the audit rows; unknown ids are 404', async () => {
    stub.state.agentScript.push({ tool_calls: [toolCall('read_file', { path: 'a.txt' })] }, { tool_calls: [toolCall('finish', { status: 'done', summary: 's', changed_files: [], evidence: [], verification: 'n', next_steps: [] })] });
    const { body: { runId } } = await as(request(app).post('/api/runs')).send({ goal: 'read a.txt', mode: 'plan' });
    await app.locals.runs.idle();
    const { status, body } = await as(request(app).get(`/api/runs/${runId}/trace`));
    expect(status).toBe(200);
    expect(body.run).toMatchObject({ id: runId, status: 'finished', active: false });
    expect(body.spans.map((s) => s.label)).toEqual(['Made the plan', 'Step 1: model', 'read_file', 'Step 2: model', 'Ended: finished']);
    const read = body.spans[2];
    expect(read).toMatchObject({ kind: 'tool', decision: 'allow', ok: true, toolCallId: 't1.1' });
    expect(typeof read.durationMs).toBe('number');
    expect(read.result).toContain('hello');
    expect(body.totals.tokensIn).toBeGreaterThan(0);
    const run = (await as(request(app).get(`/api/runs/${runId}`))).body; // the header of the Runs view: the plan's tokens count too
    expect([run.tokens_in, run.tokens_out]).toEqual([body.totals.tokensIn, body.totals.tokensOut]);
    expect(body.audit).toHaveLength(1);
    expect((await as(request(app).get('/api/runs/00000000-0000-4000-8000-000000000000/trace'))).status).toBe(404);
    expect((await as(request(app).get('/api/runs/x/trace'))).status).toBe(404);
  });
});
