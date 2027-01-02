// P3.3 (book 4.3.5, 8.12.1): runs live in SQLite. Every model call and tool call is a row in steps, and every row is
// also an SSE event (with runId, stepN and seq). A late subscriber first gets the past events rebuilt from the steps
// table, then the live ones. Runs execute one at a time (one GPU).
// P3.6 (book 8.4): before a tool runs, the policy decides; the audit row is written first; an "ask" becomes an
// approval card (approval_request / approval_resolved events) and the run waits for your answer.
// I1 (MASTER I 3.3, B5): a run started without a workspace is a job in a new empty folder of its own, <jobsRoot>\<date>-<id>
// (made here, never a path from a request; no clone, no git, no npm ci, no Deliver). planFirst: false skips the planning call.
// Every run keeps its phase { text, since } (what it really does now, in plain words) and tells onPhase(runId, phase).
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { setAside } from './afresh.js';
import { runAgent, takeImages, toolPhase } from './loop.js';
import { PROJECT } from '../files/kinds.js';
import { firstLook } from './first.js';
import { createSlot } from '../lib/slot.js';
import { likeThis } from '../teach/hear.js';
import { needless } from '../teach/teacher.js';
import { doneMeans, openPoints, resultsIn, wantsChange, wantsFile, wantsNames, wantsWords } from '../honesty/done-means.js';
import { pagesWork } from '../honesty/page.js';
import { checkReply } from '../honesty/check.js';
import { savedNames, withoutDraft } from '../honesty/draft.js';
import { proofsOfRun } from '../honesty/proofs.js';
import { ASK, createQuestions, readAnswer } from '../tools/ask.js';
import { errorQuery } from '../tools/web-search.js';
import { resolveInWorkspace } from '../tools/workspace.js';
import { cardOf, createGate } from '../permissions/gate.js';
import { createMarks } from '../permissions/marks.js';
import { createApprovals } from '../permissions/approvals.js';
import { createAudit } from '../permissions/audit.js';
import { PLACES } from '../sandbox/known-folders.js';
import { NO_SIGN } from '../sandbox/wsl.js';
import { verifyChanges } from './reflect.js';
import { buildTrace } from './trace.js';
import { createRedactor, privateTextOf, scrubRun } from './private-text.js';

// What he says while a job runs belongs to his own words: the makers let no name, day or number through that he never said (teach/teacher.js put, skills/_shared/jarvis_say.py gaps)
// what a page or a search told him: numbers in a chart may come from there, others are made up (skills/powerpoint/slides.py)
const hasRead = (folder, tool, result) => { const f = path.join(folder ?? '', '.skills', 'read.txt'); if (folder && /^(?:browser_|web_search$|read_mail$|memory_search$)/.test(tool) && result && !result.error && fs.existsSync(path.dirname(f))) fs.appendFileSync(f, `\n${JSON.stringify(result).slice(0, 60_000)}`); };
const heard = (folder, words) => { const f = path.join(folder ?? '', '.skills', 'said.txt'); if (folder && words && fs.existsSync(f)) fs.appendFileSync(f, `\n${words}`); };

const now = () => new Date().toISOString();
export const ACTIVE = new Set(['queued', 'planning', 'running', 'waiting']);
const clip = (text, max = 32 * 1024) => (text.length <= max ? text : JSON.stringify({ truncated: true, partial: text.slice(0, max - 60) }));
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const HINT = 'This is a rule, not a fault: do not look for a way around it. Do the other parts, or call finish with status "blocked" and say what was not allowed.';
const USER_HINT = 'The user said no. Do not make this change again with any tool. If their note asks for something else, do that; '
  + 'otherwise call finish with status "blocked" and say what you would have changed.';
// 1B.8: what a practice job may touch: its own folder and the box. Nothing of his, no window, no web, no memory.
const PRACTICE_TOOLS = new Set(['read_file', 'list_dir', 'grep', 'write_file', 'apply_patch', 'run_shell', 'save_to', 'finish']);
const WAITING_HINT = 'He has not answered yet. Do the other parts of the job now. When nothing else is left, call finish: it waits for his answer, and you then see what came of this call. Do not repeat this call.';
const OFFLINE_NOTE = 'He is offline by choice and did not want this looked up.';
const OFFLINE_HINT = 'Use no web tool again in this job. Do what you can with what you know and what is on this PC, and say plainly what you did not look up.';

// I1 (B5): the name of a job's folder: the local date the job was asked for, then the first 8 characters of the run id.
export function jobFolderName(runId, date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${String(runId).slice(0, 8)}`;
}

// I1 (B5): a run's last phase, from how it ended.
export const endPhase = (status) => (status === 'finished' ? 'Done' : status === 'cancelled' ? 'Stopped' : 'Failed');

// One line a person can read in the timeline (the full result stays in the trace).
export function summarizeResult(tool, result) {
  if (result?.error) return typeof result.error === 'string' ? `${result.error}${result.rule ? ` (${result.rule})` : ''}` : `${result.error.code}: ${result.error.message}`;
  if (tool === 'list_dir') return `${result.entries?.length ?? 0} of ${result.total ?? 0} entries in ${result.path}`;
  if (tool === 'read_file') return `${result.path} lines ${result.startLine}-${result.endLine} of ${result.totalLines}`;
  if (tool === 'grep') return `${result.results?.length ?? 0} matches in ${result.filesScanned ?? 0} files`;
  if (tool.startsWith('browser_') && result?.url) return `${result.title || 'page'} (${result.url})${result.matches === undefined ? '' : `: ${result.matches} matches`}`.slice(0, 300);
  // P5.6: the Windows actions (never the picture or the clipboard text itself: those stay out of the timeline)
  if (tool === 'screenshot') return `picture of monitor ${result.monitor ?? 0}, ${result.width}x${result.height} px${result.text !== undefined ? ', text read with OCR' : ''}`;
  if (tool === 'open_path') return `opened ${String(result.opened ?? '').slice(0, 150)}`;
  if (tool === 'open_app') return `started ${result.opened}`;
  if (tool === 'list_windows') return `${result.count ?? 0} windows`;
  if (tool === 'clipboard_read') return `read ${result.length ?? 0} characters from the clipboard`;
  if (tool === 'clipboard_write') return `wrote ${result.written ?? 0} characters to the clipboard`;
  if (tool === 'media_key') return `pressed ${result.sent}`;
  if (tool === 'notify') return 'notification shown';
  if (result?.summary) return String(result.summary);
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
    case 'approval': {
      const { phase, ...rest } = data;
      return [[phase === 'resolved' ? 'approval_resolved' : 'approval_request', { ...base, ...rest }]];
    }
    case 'reflect': return [['reflect', { ...base, ...data }]]; // P3.8: checks after a change
    case 'sandbox': return [['sandbox', { ...base, ...data }]]; // P3.8: prepare / deliver (phase)
    case 'final': return [['final', { ...base, ...data }]];
    case 'error': return [['error', { ...base, code: data.code, message: row.error }]];
    default: return [];
  }
}

// P4.2: what happened in a run, in a few lines, for the lesson prompt (no tool output, no file contents).
export function runNotes(store, runId) {
  const steps = store.all('SELECT kind, tool, decision, result_json, error FROM steps WHERE run_id = ? ORDER BY id', runId);
  const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
  const tools = steps.filter((s) => s.kind === 'tool');
  const failed = tools.filter((s) => parse(s.result_json)?.ok === false);
  const asked = steps.filter((s) => s.kind === 'approval' && parse(s.result_json)?.phase === 'request').length;
  const denied = steps.filter((s) => s.kind === 'approval' && parse(s.result_json)?.phase === 'resolved' && !/^allow/.test(String(s.decision))).length;
  const checks = steps.filter((s) => s.kind === 'reflect').map((s) => parse(s.result_json)?.passed);
  const notes = [`Tool calls: ${tools.length} (${failed.length} failed)`];
  if (asked) notes.push(`Approvals asked: ${asked}, refused or timed out: ${denied}`);
  if (checks.length) notes.push(`Checks after changes: ${checks.filter((p) => p === true).length} passed, ${checks.filter((p) => p === false).length} failed`);
  for (const s of failed.slice(0, 4)) {
    const r = parse(s.result_json)?.summary ?? '';
    notes.push(`${s.tool} failed: ${String(typeof r === 'string' ? r : JSON.stringify(r)).slice(0, 160)}`);
  }
  const errors = steps.filter((s) => s.error).map((s) => s.error);
  if (errors.length) notes.push(`Errors: ${errors.slice(0, 3).map((e) => String(e).slice(0, 120)).join(' | ')}`);
  return notes;
}

// policy: { get() } (the live policy store). registry needs pathArgsOf and preview (P3.6).
// sandboxFor(workspace) -> sandbox | null and cloneFor(sandbox) -> clone | null (P3.8; both optional).
// I1 (B5): jobsRoot = the folder for jobs without a project (<AGENT_WS_WINDOWS>\jobs; unset: such a run fails at once);
// folders: tools/folders.js (MASTER I 3.5), the private copies of his folders a job works on.
// onPhase(runId, { text, since }) is called on every change of a run's phase (optional; it runs inside the run, so keep it quick).
export function createRunService({ store, registry, llmFor, model, promptVersion, budget, help = [], profile, policy, sandboxFor, cloneFor, lessonsFor, onFinished, onResult, foreground, mcp, blockedDomains = [], control, locks, jobsRoot, onPhase, offline = () => false, recipeFor, folders = null, apps = null, skills = null, teacher = null, patienceMs = 60000 }) {
  const emitters = new Map();
  const controllers = new Map();
  const practising = new Set(); // 1B.8: practice jobs that are queued or running; any job of his ends them
  const audit = createAudit(store);
  const slot = createSlot(); // one job works at a time; one that waits for his answer gives its place away
  const works = new Set(); // every job that has not ended
  const notes = new Map(); // a job that can still hear him -> what he added while it runs
  const handOvers = new Map(); // a job for the chat that has ended -> its gate, for the files it forgot to save
  const toolRuns = new Set(); // single tool calls (runTool) that are still running

  // A run that was queued or running when the server stopped can never finish: close it with a named reason.
  for (const { id } of store.all(`SELECT id FROM runs WHERE status IN ('queued', 'planning', 'running', 'waiting')`)) {
    const { n } = store.get('SELECT COALESCE(MAX(n), 0) AS n FROM steps WHERE run_id = ?', id);
    store.run(`INSERT INTO steps (run_id, n, kind, result_json, error, created_at) VALUES (?, ?, 'error', ?, ?, ?)`,
      id, n + 1, JSON.stringify({ code: 'SERVER_STOPPED' }), 'the server stopped while this run was active', now());
    scrubRun(store, id);
    store.run(`UPDATE runs SET status = 'cancelled', ended_at = ? WHERE id = ?`, now(), id);
  }
  store.run(`UPDATE approvals SET status = 'expired', decision = 'deny', note = 'the server stopped', resolved_at = ?
    WHERE status = 'pending'`, now());

  const emitterOf = (id) => {
    if (!emitters.has(id)) emitters.set(id, new EventEmitter().setMaxListeners(50));
    return emitters.get(id);
  };
  const emit = (id, event, data) => emitterOf(id).emit('event', event, data);

  // I1 (B5): what each active run is doing right now. Not stored: an ended run's phase comes from its status and ended_at.
  // A 'phase' goes to onPhase and to the subscribers that asked for phases; repeating the current text changes nothing.
  const phases = new Map(); // runId -> { text, since }
  let lined = 0; // runs in the queue, waiting or running
  const setPhase = (id, text, since = now()) => {
    if (!controllers.has(id) || phases.get(id)?.text === text) return;
    const phase = { text, since };
    phases.set(id, phase);
    emitterOf(id).emit('phase', { runId: id, ...phase });
    try {
      onPhase?.(id, { ...phase });
    } catch (err) {
      console.warn(`[runs] onPhase failed for run ${id}: ${err?.message ?? err}`);
    }
  };
  const phaseOf = (row) => ({
    ...(phases.get(row.id) ?? (ACTIVE.has(row.status)
      ? { text: 'Starting', since: row.started_at }
      : { text: endPhase(row.status), since: row.ended_at ?? row.started_at })),
  });

  // Text from the clipboard or read off the screen stays in a run only while it works (private-text.js). While it does, the texts are kept here, so
  // that the append-only audit log never gets them, whatever tool they are passed on to.
  const privateTexts = new Map(); // runId -> [{ text, label }]
  const keepPrivate = (runId, found) => { if (found) privateTexts.set(runId, [...(privateTexts.get(runId) ?? []), found]); };

  const insertStep = (runId, n, fields) => {
    const row = {
      run_id: runId, n, kind: fields.kind, model: fields.model ?? null, tier: fields.tier ?? null, tool: fields.tool ?? null,
      args_json: fields.args === undefined ? null : JSON.stringify(fields.args),
      result_json: fields.result === undefined ? null : clip(JSON.stringify(fields.result), ['change_file', 'offer_branch'].includes(fields.tool) ? 4 * 1024 * 1024 : undefined) /* what changed in his folders is told from this row */,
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

  const setStatus = (id, status) => {
    store.run('UPDATE runs SET status = ? WHERE id = ?', status, id);
    emit(id, 'status', { runId: id, status });
  };

  const approvals = createApprovals({
    store,
    onRequest: (a) => {
      setPhase(a.runId, 'Waiting for your OK'); // first, so whoever reacts to the card already reads this phase
      insertStep(a.runId, a.stepN, { kind: 'approval', tool: a.tool, result: { phase: 'request', ...a } });
      setStatus(a.runId, 'waiting');
      apps?.pause(); // his hand goes to the mouse now: that is his answer, not a stop
    },
    onResolve: (o) => {
      insertStep(o.runId, o.stepN, { kind: 'approval', decision: o.decision, result: { phase: 'resolved', ...o } });
      const controller = controllers.get(o.runId);
      if (controller && !controller.signal.aborted && o.resolvedBy !== 'policy') setStatus(o.runId, 'running');
    },
  });

  // The decision for one tool call (I2: permissions/gate.js). The audit row is always written before the tool runs.
  // No answer after patienceMs: only that part waits (I2 2.4). The caller gets { decision: 'waiting', later }, goes on with the rest, and asks the gate about
  // this call again when `later` resolves. single: there is no rest, so it waits right here.
  // offlineOk: he is offline by choice, and said yes to looking this up when he planned it
  function gateFor(run, signal, { single = false, offlineOk = false } = {}) {
    const open = []; // { call, keys, later }: questions he has not answered yet
    const marks = createMarks({ wish: run.wish ?? run.goal, folder: run.jobFolder ? null : run.workspace || null, root: () => run.workspace });
    const gate = createGate({ run, policy: () => policy.get(), control, locks, registry, marks, offline: () => !offlineOk && offline(), blockedDomains });
    // "Show StayNet's files to the big brain?" -> true | false. No answer for a while: the laptop goes on alone; a later yes counts from then on.
    const askShow = async () => {
      const his = run.jobFolder ? (folders?.copies(run.workspace) ?? []).map((c) => c.him) : [run.workspace];
      for (const project of his) if (!(await askShowOne(project))) return false;
      return true;
    };
    const askShowOne = async (project) => {
      const call = { name: 'show_project', args: { project } };
      const d = gate.decide(call);
      if (d.decision !== 'ask') return d.decision === 'allow';
      const { question, ...card } = cardOf(d.asks);
      const said = approvals.request({ runId: run.id, stepN: 0, toolCallId: 'project', tool: call.name, args: call.args, preview: project, ruleId: d.ruleId, timeoutSec: policy.get().approvalTimeoutSec, once: true, question, card }, { signal })
        .then((answer) => {
          const yes = ['allow', 'allow_run'].includes(answer.decision);
          audit.record({ runId: run.id, stepN: 0, toolCallId: 'project', tool: call.name, mode: run.mode, ruleId: d.ruleId, args: call.args, decision: 'ask', resolution: yes ? 'allow' : answer.decision === 'timeout' ? 'timeout' : 'deny', resolvedBy: answer.resolvedBy, note: answer.note });
          gate.answered(d.asks, yes);
          return yes;
        });
      let timer;
      const yes = await Promise.race([said, new Promise((resolve) => { timer = setTimeout(resolve, patienceMs, false); timer.unref?.(); })]);
      clearTimeout(timer);
      if (!signal?.aborted) setStatus(run.id, 'running');
      return yes;
    };
    // 3.9: his one question about the job, answered with yes or no, or in his own words in the chat
    const questions = createQuestions(); const given = new Map(); let cards = 0;
    const askOnce = async ({ step, toolCallId, call, wait }) => {
      const text = String(call.args?.question ?? '');
      const go = (answer) => ({ allowed: true, decision: 'asked', facts: { answer } });
      if (given.has(text)) return go(given.get(text));
      const q = questions.look(text, { cards, practice: Boolean(run.practice) });
      if (q.known) return go(q.known);
      if (q.problem) return { allowed: false, decision: 'not asked', result: { error: 'he was not asked', hint: q.problem } };
      const asked = Date.now(); cards += 1;
      const said = approvals.request({ runId: run.id, stepN: step, toolCallId, tool: ASK, args: call.args, preview: null, ruleId: 'question', timeoutSec: policy.get().approvalTimeoutSec, once: true, question: q.question, card: { details: 'A question about this job. A yes here allows nothing else.' } }, { signal }).then((a) => {
        const how = ['allow', 'allow_run'].includes(a.decision) ? 'yes' : a.decision === 'timeout' ? 'none' : 'no';
        audit.record({ runId: run.id, stepN: step, toolCallId, tool: ASK, mode: run.mode, ruleId: 'question', args: call.args, decision: 'ask', resolution: how === 'yes' ? 'allow' : how === 'none' ? 'timeout' : 'deny', resolvedBy: a.resolvedBy, note: 'a question about the job, no permission' });
        given.set(text, questions.answered(q.question, how, how === 'no' ? a.note ?? '' : '')); heard(run.workspace, how === 'yes' ? q.question : a.note); // his yes makes the words of the question his own
        return null;
      });
      let timer;
      const early = await Promise.race([said.then(() => true), new Promise((resolve) => { timer = setTimeout(resolve, patienceMs, false); timer.unref?.(); })]);
      clearTimeout(timer);
      if (!early && wait) await said;
      run.startedAt += Date.now() - asked;
      if (early || wait) return go(given.get(text));
      setStatus(run.id, 'running');
      return { allowed: false, decision: 'waiting', result: { status: 'waiting for his answer', hint: WAITING_HINT }, later: said };
    };
    const aloud = (call) => JSON.stringify([call.name, call.args]);
    // What the rules say about a call. Where the tool has to ask the internet for its facts (how big, what a registry says), the rules come first: a call that is not
    // allowed, or that needs his yes for going out at all, sends nothing. early: decided without facts.
    const decided = async (call, ctx) => {
      const shut = gate.closed(call);
      if (shut) return { d: shut };
      if (registry.factsOnline(call.name, call.args)) {
        const d = gate.decide(call);
        if (d.decision === 'deny' || (d.decision === 'ask' && d.asks.some((a) => a.exact || a.line === 'offline'))) return { d, early: true };
      }
      const needs = registry.get(call.name)?.factsNeed;
      const first = needs ? gate.first(call, needs) : null; if (first) return { d: first, early: true };
      const facts = await registry.facts(call.name, call.args, ctx);
      return { facts, d: gate.decide(call, facts) };
    };
    const decide = async ({ step, toolCallId, call, rest = [], wait = single }) => {
      if (call.name === ASK) return askOnce({ step, toolCallId, call, wait });
      const ctx = { workspace: run.workspace, signal: controllers.get(run.id)?.signal }; // (his Stop also ends the look at a slow server)
      if (call.name === 'clipboard_write') keepPrivate(run.id, privateTextOf(call.name, call.args));
      const redact = createRedactor(privateTexts.get(run.id) ?? []);
      const look = async () => {
        try {
          return await decided(call, ctx);
        } catch (err) {
          return { d: { decision: 'deny', ruleId: 'policy-error', reason: err.message, located: [], lines: [], asks: [] } };
        }
      };
      const write = (d, more) => audit.record({
        runId: run.id, stepN: step, toolCallId, tool: call.name, mode: run.mode, ruleId: d.ruleId,
        args: redact({ ...call.args, ...Object.fromEntries(d.located.map((l) => [`${l.arg}Abs`, l.abs])) }), ...more,
      });
      const refused = (decision, result) => ({ allowed: false, decision, result });

      let answer = null; let seen = {};
      // Decided again after every yes, with new facts: what runs is what the card said. If it changed, that yes does not fit and he is asked again.
      for (let round = 0; round < 4; round += 1) {
        // (after a no nothing is looked up once more: what he saw is what he said no to)
        seen = answer?.decision === 'deny' ? { ...seen, d: gate.decide(call, seen.facts) } : await look();
        const { facts, d, early } = seen;
        if (d.decision === 'allow') {
          const id = write(d, answer ? { decision: 'ask', resolution: 'allow', resolvedBy: 'user', note: answer.note }
            : d.byHim ? { decision: 'ask', resolution: 'allow', resolvedBy: 'user', note: 'he said yes to this earlier in this job' } : { decision: 'allow', resolvedBy: 'policy', note: d.reason });
          return {
            allowed: true,
            facts, // the tool does what the card counted, not what it finds later
            decision: answer ? 'approved' : d.byHim ? 'allowed (this run)' : 'allow',
            executed: (outcome, durationMs) => {
              audit.executed(id, { durationMs, bytesOut: JSON.stringify(outcome.result ?? {}).length, exitCode: outcome.result?.exitCode ?? null });
              marks.noted({ name: call.name, args: call.args, result: outcome.result, located: d.located });
              if (outcome.ok) hasRead(run.workspace, call.name, outcome.result);
              if (outcome.ok && !outcome.result?.error) gate.used(gate.standsOn(call, facts));
            },
          };
        }
        if (d.decision === 'deny') {
          if (!d.no) {
            write(d, { decision: 'deny', resolvedBy: 'policy', note: d.reason });
            return refused('deny', { error: 'denied by policy', rule: d.ruleId, reason: d.reason ?? undefined, hint: HINT });
          }
          write(d, { decision: 'ask', resolution: 'deny', resolvedBy: 'user', note: answer?.note ?? 'not asked again: he said no in this job' });
          if (d.ruleId === 'offline') return refused('rejected', { error: 'denied by the user', note: OFFLINE_NOTE, hint: OFFLINE_HINT });
          return refused('rejected', { error: 'denied by the user', note: answer ? answer.note ?? undefined : 'Already refused in this job; not asked again.', hint: USER_HINT });
        }
        // P3.7: a call that cannot work (a patch that does not apply) fails here, before he is asked.
        const blocked = early ? null : await registry.precheck(call.name, call.args, ctx);
        if (blocked) {
          write(d, { decision: 'ask', resolution: 'deny', resolvedBy: 'policy', note: redact(`not asked: ${blocked.error?.message ?? 'the call cannot work'}`) });
          return refused('not asked', blocked);
        }
        const waits = (later) => ({ ...refused('waiting', { status: 'waiting for his answer', hint: WAITING_HINT }), ...(later ? { later } : {}) });
        if (open.some((o) => o.call === aloud(call))) return waits(); // the same call again: it is already on a card
        const covered = open.find((o) => d.asks.every((a) => o.keys.includes(gate.keyOf(a))));
        if (covered) return waits(covered.later);
        // What the other calls of this step need goes onto the same card: one question instead of several.
        const asks = [...d.asks];
        if (asks[0].line !== 'offline') {
          for (const other of rest) {
            if (other.name === 'finish') break;
            try {
              const { d: more, early: soon } = await decided(other, ctx);
              if (more.decision !== 'ask' || more.ruleId === 'offline' || (!soon && await registry.precheck(other.name, other.args, ctx))) continue;
              for (const a of more.asks) if (!asks.some((x) => gate.keyOf(x) === gate.keyOf(a))) asks.push(a);
            } catch { /* it is looked at again when its turn comes */ }
          }
        }
        const { question, ...card } = cardOf(asks);
        const preview = await registry.preview(call.name, call.args, ctx).catch((err) => `preview failed: ${err.message}`);
        // his answer -> what the call gets, or null: look again (a yes, or a no that the gate now knows)
        const settled = (said) => {
          answer = said;
          if (answer.decision === 'timeout') {
            write(d, { decision: 'ask', resolution: 'timeout', resolvedBy: 'timeout', note: answer.note });
            if (d.asks[0].line === 'offline') { // 1B.2: no answer is a No for this job
              gate.answered(asks, false);
              return refused('timeout', { error: 'denied by the user', note: OFFLINE_NOTE, hint: OFFLINE_HINT });
            }
            return refused('timeout', { error: 'approval timed out', note: answer.note ?? undefined, hint: HINT });
          }
          if (signal?.aborted) {
            write(d, { decision: 'ask', resolution: 'deny', resolvedBy: answer.resolvedBy, note: answer.note });
            return refused('rejected', { error: 'denied by the user', note: answer.note ?? undefined, hint: USER_HINT });
          }
          gate.answered(asks, answer.decision !== 'deny');
          return null;
        };
        const asked = Date.now(); cards += 1;
        const later = approvals.request({
          runId: run.id, stepN: step, toolCallId, tool: call.name, args: call.args, preview, ruleId: d.ruleId, timeoutSec: policy.get().approvalTimeoutSec, once: true, question, card,
        }, { signal }).then(settled);
        let timer;
        const patience = new Promise((resolve) => { timer = setTimeout(resolve, patienceMs, 'patience'); timer.unref?.(); });
        let out = await Promise.race([later, patience]);
        clearTimeout(timer);
        if (out === 'patience' && wait) {
          emit(run.id, 'parked', { runId: run.id, parked: true });
          out = await later;
          emit(run.id, 'parked', { runId: run.id, parked: false });
        }
        run.startedAt += Date.now() - asked; // his thinking time is not the job's working time
        if (out === 'patience') {
          const entry = { call: aloud(call), keys: asks.map(gate.keyOf), later: later.then((r) => { open.splice(open.indexOf(entry), 1); return r; }) };
          open.push(entry);
          setStatus(run.id, 'running');
          return waits(entry.later);
        }
        if (out) return out;
      }
      write({ ruleId: 'keeps-changing', located: [] }, { decision: 'deny', resolvedBy: 'policy', note: 'it changed after every yes' });
      return refused('deny', { error: 'denied by policy', rule: 'keeps-changing', reason: 'what this would do kept changing after his yes', hint: HINT });
    };
    // After the job, for what code does in its name: the same rules and his same answers, but nobody is asked any more. -> 'allow' | 'off' | 'no' | 'ask' | 'rules'
    const afterwards = async (call) => {
      let d;
      try { ({ d } = await decided(call, { workspace: run.workspace })); } catch (err) { d = { decision: 'deny', ruleId: 'policy-error', reason: err.message }; }
      const may = d.decision === 'allow';
      audit.record({ runId: run.id, stepN: 0, toolCallId: 'after', tool: call.name, mode: run.mode, ruleId: d.ruleId, args: call.args, decision: may ? 'allow' : 'deny', resolvedBy: 'policy', note: may ? 'after the job, by code' : d.reason ?? 'nobody is asked after the job' });
      return may ? 'allow' : d.decision === 'ask' ? 'ask' : d.no ? 'no' : d.ruleId === 'switched-off' ? 'off' : 'rules';
    };
    // Would it run without a question? For what code does on its own, before the brain starts: nobody is asked for that.
    const free = async (call) => { try { return (await decided(call, { workspace: run.workspace })).d.decision === 'allow'; } catch { return false; } };
    return Object.assign(decide, { askShow, afterwards, free, heard: marks.heard, noted: marks.noted, given: marks.given, foreign: marks.foreign });
  }

  const notRight = (run) => { try { const list = [...(run.notRight?.() ?? []), ...(run.pagesWrong ?? []).slice(0, 2)]; return list.length ? { notRight: list } : {}; } catch { return {}; } };
  function traceFor(run) {
    let lastStep = 0;
    const countTokens = (reply) => store.run('UPDATE runs SET tokens_in = tokens_in + ?, tokens_out = tokens_out + ? WHERE id = ?',
      reply?.prompt_eval_count ?? 0, reply?.eval_count ?? 0, run.id);
    // 1B: which brain really did this step; the run's row says who took part (local, cloud or mixed)
    const who = (reply) => (reply?.brainName ? { model: reply.brainName, tier: reply.brain === 'local' ? 'local' : 'cloud' } : { model, tier: 'local' });
    const noteBrains = () => {
      const seen = store.all('SELECT DISTINCT model, tier FROM steps WHERE run_id = ? AND tier IS NOT NULL', run.id);
      const tiers = new Set(seen.map((s) => s.tier));
      if (seen.length) store.run('UPDATE runs SET tier = ?, model = ? WHERE id = ?', tiers.size > 1 ? 'mixed' : [...tiers][0], [...new Set(seen.map((s) => s.model))].join(', '), run.id);
    };
    return {
      status: (status) => setStatus(run.id, status),
      phase: (text) => setPhase(run.id, text),
      plan: (plan, reply) => {
        insertStep(run.id, 0, {
          kind: 'plan', ...who(reply), result: plan, tokensIn: reply?.prompt_eval_count, tokensOut: reply?.eval_count, latencyMs: reply?.latencyMs,
        });
        noteBrains();
        countTokens(reply);
      },
      model: (step, reply, extra = {}) => {
        lastStep = step;
        insertStep(run.id, step, {
          kind: 'model', ...who(reply), tokensIn: reply?.prompt_eval_count, tokensOut: reply?.eval_count, latencyMs: reply?.latencyMs,
          doneReason: reply?.done_reason, validCall: extra.validCall ?? null, error: extra.error, result: extra.kind ? { kind: extra.kind } : undefined,
        });
        noteBrains();
        countTokens(reply);
      },
      tool: (step, toolCallId, call, outcome, decision = 'allow') => {
        const summary = summarizeResult(call.name, outcome.result);
        keepPrivate(run.id, privateTextOf(call.name, call.args, outcome.result));
        insertStep(run.id, step, { kind: 'tool', tool: call.name, args: call.args, decision, result: { toolCallId, ok: outcome.ok && !outcome.result?.error, summary, result: outcome.result } });
      },
      reflect: (step, check) => insertStep(run.id, step, { kind: 'reflect', result: { passed: check.passed, checks: check.checks, note: check.note } }),
      final: async (status, details) => {
        approvals.close(run.id);
        // P3.8: in the agent's clone, whatever changed is committed on agent/<runId> (any end status: work is kept).
        let handoff = null;
        if (run.clone) handoff = await run.clone.handOff(run.id, run.goal).catch((err) => ({ branch: null, files: [], error: err.message }));
        const final = {
          status,
          summary: details.summary ?? '',
          workspace: run.workspace,
          ...(run.jobFolder ? { jobFolder: true } : {}), // I1: a job in a folder of its own (no project, so no branch and no Deliver)
          branch: handoff?.branch ?? null,
          commit: handoff?.commit,
          handoffError: handoff?.error,
          verified: details.verified ?? null,
          // P3.7: the files the harness saw written, not only what the model says it changed (P3.8: plus the commit).
          changedFiles: [...new Set([...(details.writtenFiles ?? []), ...(handoff?.files ?? [])])],
          claimedChangedFiles: details.changed_files ?? [],
          evidence: details.evidence ?? [],
          unknownEvidence: details.unknownEvidence ?? [],
          verification: details.verification ?? (status === 'finished' && !details.writtenFiles?.length && !handoff?.files?.length ? 'read-only run, nothing to verify' : 'not_run'),
          nextSteps: details.next_steps ?? [],
          finishStatus: details.status,
          ...(details.notOpened ? { notOpened: details.notOpened } : {}), // his folder stayed closed: nothing was tried
          ...(details.refused ? { refused: true } : {}), // a rule or his No stopped something: the answer says what would allow it, and it is no example to learn from
          ...(details.openPoints ? { openPoints: details.openPoints } : {}),
          ...(status === 'finished' ? notRight(run) : {}), // 3.2: what he will notice in a page although the job is done
          error: details.error,
          tokens: details.tokens,
          // 1B.2: who thought ({ id, name, steps }), when a bigger brain took over ({ why, step }), what a second brain still found
          ...(run.kind ? { kind: run.kind } : {}),
          ...(details.brains ? { brains: details.brains } : {}),
          ...(details.up ? { up: details.up } : {}),
          ...(details.tries ? { tries: details.tries } : {}), // 3.11: why the laptop brain started again
          ...(run.recipeId ? { recipe: run.recipeId } : {}), // 1B.8: it had the recipe of an earlier job in front of it
          ...(details.review ? { review: details.review } : {}),
        };
        insertStep(run.id, lastStep + 1, { kind: 'final', result: final });
        const usedPrivate = scrubRun(store, run.id, privateTexts.get(run.id)); // (whoever is watching live has just got the full answer)
        privateTexts.delete(run.id);
        const endedAt = now();
        store.run('UPDATE runs SET status = ?, ended_at = ? WHERE id = ?', status, endedAt, run.id);
        setPhase(run.id, endPhase(status), endedAt); // the same "since" as GET shows later from ended_at
        try { // the score table: how well did this brain do at this kind of job
          onResult?.({ run, status, final: final, seconds: (Date.parse(endedAt) - (run.startedAt ?? Date.parse(endedAt))) / 1000 });
        } catch (err) { console.warn(`[runs] the result of ${run.id} was not counted: ${err.message}`); }
        emit(run.id, 'status', { runId: run.id, status });
        emitterOf(run.id).emit('end');
        emitters.delete(run.id); // later subscribers replay from the steps table
        phases.delete(run.id);
        // P4.2: an episode and a lesson for memory, after the run has ended (never holds the run up).
        // Not for a run that used the clipboard or the screen: its summary may retell that text, and memory would keep it.
        if (onFinished && !run.skipMemory && !usedPrivate) {
          Promise.resolve()
            .then(() => onFinished({ run, status, final, notes: runNotes(store, run.id) }))
            .catch((err) => console.warn(`[memory] run ${run.id}: no episode: ${err?.message ?? err}`));
        }
      },
    };
  }

  return {
    // { goal, workspace, mode, chatId, planFirst, kind, marks } -> { runId, status: 'queued' }; the run starts when the GPU is free. kind: kinds.js,
    // marks: what he said about who thinks ("ask the big one for this", brains.js).
    // I1 (B5): no workspace = a job in a new empty folder -> { runId, status: 'queued', jobFolder: true, workspace: <its folder> }
    // (workspace null when no jobsRoot is set up: the run then fails at once). planFirst: false = no separate planning call.
    // 1B.8: wish and place: his own words and where the result goes (a recipe is found and kept by them). practice: a job at night for the laptop brain,
    // with recipe (text) to learn from; it saves into its own folder, asks nobody, and ends when a job of his starts.
    start({ goal, workspace, mode, chatId = null, planFirst = true, kind = null, marks = {}, wish = null, place = null, practice = false, recipe = null, takes = [], given = [], trial = null }) {
      const id = randomUUID();
      const seed = parseInt(createHash('sha256').update(id).digest('hex').slice(0, 7), 16);
      store.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at, practice)
        VALUES (?, ?, ?, ?, 'local', ?, ?, ?, 'queued', ?, ?)`, id, chatId, goal, mode, model, promptVersion, policy.get().version, now(), practice ? 1 : 0);
      if (practice) practising.add(id); else for (const p of practising) controllers.get(p)?.abort();
      const controller = new AbortController();
      controllers.set(id, controller);
      if (!practice) notes.set(id, []);
      const jobFolder = !workspace;
      const run = {
        id, goal, mode, seed, chatId, planFirst: planFirst !== false, jobFolder, kind, marks, wish, place, his: takes.length + given.length > 0, onlyWords: jobFolder && Boolean(wish) && !place && wantsWords(wish),
        ...(practice ? { practice: true, recipe, trial, skipMemory: true, tools: PRACTICE_TOOLS } : {}),
        workspace: jobFolder ? (jobsRoot ? path.join(jobsRoot, jobFolderName(id)) : null) : workspace,
      };
      setPhase(id, lined > 0 ? 'Waiting for another job to finish' : 'Starting');
      lined += 1;
      const work = (async () => {
        let free = await slot.take(controller.signal);
        if (controller.signal.aborted) {
          try {
            return await traceFor(run).final('cancelled', {});
          } finally {
            free();
            notes.delete(id);
            controllers.delete(id);
            practising.delete(id);
            lined -= 1;
          }
        }
        setPhase(id, 'Starting');
        // P4.2 owner rule: a working run holds the foreground, so memory jobs wait (the lesson job included: it
        // is queued from final() and starts once this run lets go below).
        // (practice does not hold it: it is background work itself)
        const hold = () => (practice ? null : foreground?.enter()) ?? (() => {});
        let release = hold();
        // Nothing is left to do but wait for his answer: somebody else may work meanwhile. It comes back when `until` resolves or the job is stopped.
        const park = async (until) => {
          release(); free(); lined -= 1;
          setStatus(id, 'waiting');
          setPhase(id, 'Waiting for your OK');
          emit(id, 'parked', { runId: id, parked: true });
          const since = Date.now();
          let stop;
          const came = await Promise.race([until, new Promise((resolve) => { stop = resolve; if (controller.signal.aborted) resolve(); controller.signal.addEventListener('abort', resolve, { once: true }); })]);
          controller.signal.removeEventListener('abort', stop);
          lined += 1;
          if (controller.signal.aborted) return;
          if (slot.busy()) setPhase(id, 'Waiting for another job to finish');
          free = await slot.take(controller.signal);
          release = hold();
          run.startedAt += Date.now() - since;
          emit(id, 'parked', { runId: id, parked: false });
          if (!controller.signal.aborted) setStatus(id, 'running');
          return came;
        };
        run.startedAt = Date.now(); // auto mode's time box starts when the run starts
        const trace = traceFor(run);
        const points = run.jobFolder && run.wish ? doneMeans(run.wish, run.place) : []; // MASTER I 3.2
        const asGiven = []; const uploads = new Map(); const stillGiven = () => asGiven.filter((f) => { try { const s = fs.statSync(path.join(run.workspace, f.name)); return s.size === f.size && s.mtimeMs === f.mtimeMs; } catch { return false; } }).map((f) => path.join(run.workspace, f.name));
        const asHeGave = () => new Set([...(folders?.untouched(run.workspace) ?? []), ...stillGiven(), ...helpers]);
        const helpers = []; // texts that code made ready for reading (first.js): no result of the job
        if (run.jobFolder && run.wish && !run.onlyWords) { // a page is looked at by code before it reaches him
          const pages = pagesWork(run.wish, (file) => folders?.hisFile(run.workspace, file) ?? uploads.get(path.relative(run.workspace, file)) ?? null); points.push(pages);
          run.notRight = () => pages.wrong({ files: resultsIn(run.workspace, asHeGave()) });
        }
        let llm = null;
        try {
          let sandbox = null; let fits = []; let skillText = ''; let hisCheck = null; let checks = 0; let heldHis = 0; let justHeld = false;
          const hisWrong = async (looksToo, pages = true) => { // TEACH 3.5: every finished file is looked at (a file that has not changed is looked at once)
            if (pages) setPhase(id, 'Looking at the pages');
            const his = await hisCheck(resultsIn(run.workspace, asHeGave()), sandbox, { pages }).catch((err) => { console.warn('[teach]', err.message); return null; }); if (!his) return [];
            const looks = his.files.flatMap((f) => f.problems.map((p) => `${f.name}: ${p}`)); run.pagesWrong = looks;
            return looksToo ? his.wrong : his.wrong.filter((w) => !looks.includes(w));
          };
          if (run.jobFolder) {
            // I1 (MASTER I 3.3): a job without a project starts at once in a new empty folder that the box also sees
            // (/home/agent/ws/jobs/...). No clone, so no git, no npm ci, no hand-off and nothing to deliver.
            setStatus(id, 'running');
            setPhase(id, 'Making a work folder');
            const made = Date.now();
            try {
              if (!run.workspace) throw new Error('no folder for jobs is set up (AGENT_WS_WINDOWS)');
              fs.mkdirSync(path.dirname(run.workspace), { recursive: true });
              fs.mkdirSync(run.workspace); // always a new folder: an existing one is never reused
              if (practice) {
                run.places = Object.fromEntries(PLACES.map((p) => [p, path.join(run.workspace, '.saved', p)]));
                for (const dir of Object.values(run.places)) fs.mkdirSync(dir, { recursive: true });
              }
            } catch (err) {
              insertStep(id, 0, { kind: 'sandbox', result: { phase: 'folder', error: err.message } });
              return await trace.final('sandbox_error', { error: `the work folder could not be made: ${err.message}` });
            }
            for (const f of given) { // MASTER I 3.5: what he attached in the chat, as a copy; nothing goes back to his PC from here
              let { name } = f; for (let n = 2; fs.existsSync(path.join(run.workspace, name)); n += 1) name = `${n}_${f.name}`;
              const to = path.join(run.workspace, name); fs.copyFileSync(f.path, to); const s = fs.statSync(to);
              asGiven.push({ name, size: s.size, mtimeMs: s.mtimeMs }); uploads.set(name, f.path);
            }
            // MASTER I 3.7: how this kind of work is done well, with its scripts. Without them the job goes on as before.
            const by = run.trial ?? teacher; const own = run.wish ? by?.forJob(run.wish, { counts: !practice }) ?? null : null; // trial: a skill he is still practising (teach/practise.js)
            const mine = own?.skill ? [{ name: own.skill.name, title: own.skill.title, first: null, files: [] }] : []; run.foreign = own?.outside ?? null; // a skill that somebody else wrote leads this job; then one of ours may stand beside it, for the file itself
            try { const came = run.wish && (!mine.length || own.withOurs) ? (skills?.match(run.wish, { files: [...given.map((f) => f.name), ...takes] }) ?? []).slice(0, mine.length ? 1 : undefined) : []; fits = [...mine, ...came]; skillText = came.length ? skills.give(came.map((s) => s.name), run.workspace, { counts: !practice }) : ''; } catch (err) { fits = []; skillText = ''; console.warn('[skills]', err.message); }
            // TEACH 3: what he taught comes before what came with Jarvis: his skill, his rules, his look
            if (own) try { own.put(run.workspace, { told: !given.length && !takes.length }); skillText = [skillText, own.text].filter(Boolean).join('\n\n'); } catch (err) { console.warn('[teach]', err.message); }
            sandbox = sandboxFor?.(run.workspace, { alone: run.jobFolder === true }) ?? null;
            if (own) {
              const sample = !own.skill && asGiven.length && likeThis(run.wish) ? asGiven.find((f) => /\.(?:docx|pptx|xlsx|pdf)$/i.test(f.name)) : null; // "like this one": his file is the look, once
              if (sample) await sandbox?.exec(`python .skills/look.py learn '${sample.name.replace(/'/g, "'\\''")}' .skills`, { timeoutSec: 40, signal: controller.signal }).catch(() => null);
              hisCheck = by.checker({ folder: run.workspace, wish: run.wish, skill: own.skill, rules: own.rules, signal: controller.signal });
            }
            insertStep(id, 0, { kind: 'sandbox', result: { phase: 'folder', ...(run.foreign ? { outside: run.foreign } : {}) /* for the line about the internet, chat/do-job.js */, ...(fits.length ? { skills: fits.map((s) => s.title) } : {}), ...(asGiven.length ? { given: asGiven } : {}), ...(points.some((p) => p.text) ? { doneMeans: points.map((p) => p.text).filter(Boolean) } : {}), workspace: run.workspace, box: sandbox?.root ?? null, durationMs: Date.now() - made } });
            if (fits.length && sandbox?.awake) { // a Word file or slides need the box: it wakes up while the brain thinks. Known to be down: asked first (6 s at most), so nobody writes eight slides for nothing
              const down = sandbox.down?.(); const up = sandbox.awake().then((ok) => { if (!ok) run.boxGone = NO_SIGN; }, () => {}); if (down) await up;
            }
          } else {
            // P3.8: shell commands and checks run in the sandbox; a clone gets a fresh agent/<runId> branch first.
            // The backend's own helper reaches the shared drive (that is how the branch comes and goes); the model's commands see this project only.
            const helper = sandboxFor?.(run.workspace, { alone: false }) ?? null;
            sandbox = (helper && sandboxFor(run.workspace, { alone: true })) ?? helper; // (a workspace that is no folder of that drive cannot be kept apart)
            const clone = helper ? cloneFor?.(helper) ?? null : null;
            if (clone) {
              setStatus(id, 'planning');
              setPhase(id, 'Getting the project ready');
              try {
                insertStep(id, 0, { kind: 'sandbox', result: { phase: 'prepare', ...(await clone.prepare(id)) } });
              } catch (err) {
                insertStep(id, 0, { kind: 'sandbox', result: { phase: 'prepare', error: err.message } });
                return await trace.final('sandbox_error', { error: `the sandbox could not get ready: ${err.message}` });
              }
              run.clone = clone;
              if (clone.packagesFor) { // MASTER I 3.3: the packages come with the first command that needs them
                const bare = sandbox;
                sandbox = { ...bare, exec: async (command, opts = {}) => {
                  const since = Date.now();
                  const p = await clone.packagesFor(command, { signal: opts.signal, onStart: () => setPhase(id, 'Installing the project packages') }).catch((err) => ({ installed: [], note: err.message }));
                  if (p.installed.length) insertStep(id, 0, { kind: 'sandbox', result: { phase: 'packages', npmCi: p.installed, durationMs: Date.now() - since } });
                  const r = await bare.exec(command, opts);
                  return p.note ? { ...r, stderr: `${r.stderr}\n[${p.note}]` } : r;
                } };
              }
            }
          }
          const verify = sandbox ? async ({ changed, signal }) => verifyChanges({ changed, workspace: run.workspace, sandbox, signal })
            .catch((err) => ({ passed: null, checks: [], note: `Verification could not run: ${err.message}` })) : undefined;
          if (mode !== 'plan' && mcp && !practice) { // P4.5: tools of MCP servers (browser, filesystem)
            setPhase(id, 'Getting the tools ready');
            await mcp.ensureStarted({ signal: controller.signal });
          }
          const lessons = lessonsFor ? await lessonsFor(run.goal).catch(() => '') : '';
          const known = practice ? { text: recipe } : run.jobFolder ? await Promise.resolve(recipeFor?.(run)).catch(() => null) : null; // 1B.8: how a job like this one was done before
          run.recipeId = known?.id ?? null;
          run.known = known?.learned === true; // the laptop brain did one alone
          const gate = gateFor(run, controller.signal);
          gate.given(asGiven.map((f) => f.name)); if (run.foreign) gate.foreign(run.foreign);
          // What code does in this job (his folder in, the changes back) goes through the same gate and stands in the same list of steps as a call of the model.
          const byCode = async (name, args, step, n) => {
            const call = { name, args }; const toolCallId = `t${step}.code${n}`;
            setPhase(id, toolPhase(name, args));
            let g = await gate({ step, toolCallId, call });
            while (g.later) { // no answer yet: another job may have the place meanwhile
              const said = await park(g.later.then((r) => ({ r })));
              if (controller.signal.aborted) return { ok: false, args, result: g.result };
              g = said?.r ?? await gate({ step, toolCallId, call }); // (r: nobody answered in time)
              setPhase(id, toolPhase(name, args));
            }
            const at = Date.now();
            const outcome = g.allowed ? await registry.call(name, args, { workspace: run.workspace, signal: controller.signal, sandbox, runId: id, chatId, wish: run.wish ?? run.goal, facts: g.facts }) : { ok: false, args, result: g.result };
            g.executed?.(outcome, Date.now() - at);
            trace.tool(step, toolCallId, call, outcome, g.decision);
            return outcome;
          };
          const notesOnFiles = []; const names = asGiven.map((f) => f.name); let softIn = -1; let heldIn = -1; let saidMore = false;
          // A folder whose files he wants sorted or renamed is not copied: tidy_folder and rename_files do it where they are, however big they are.
          const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
          const isProject = (p) => { try { return fs.readdirSync(p).some((n) => PROJECT.test(n)); } catch { return false; } };
          const where = !run.place && wantsNames(run.wish) ? 'rename_files' : fits.some((s) => s.name === 'tidy-folder') ? 'tidy_folder' : null;
          const sorts = where && registry.has(where) ? takes.filter((p) => isFolder(p) && !(where === 'rename_files' && isProject(p))) : [];
          if (sorts.length) {
            run.needs = [where];
            run.goal = `${run.goal}\n\nThe folder he means: ${sorts.join(' and ')}. It is not copied; use ${where} with this path.`;
            points.push({ text: `the files in his folder are really ${where === 'rename_files' ? 'renamed' : 'sorted'}`, check: ({ did }) => (did.some((t) => [where, 'delete_files'].includes(t)) ? '' : `nothing in the folder has ${where === 'rename_files' ? 'a new name' : 'moved'} yet`) });
          }
          for (const [n, p] of takes.filter((t) => !sorts.includes(t)).entries()) { // MASTER I 3.5: his folder or file, as a private copy
            const r = await byCode('work_on', { path: p }, 0, n + 1);
            if (controller.signal.aborted) return await trace.final('cancelled', {});
            if (!r.ok || r.result?.error) {
              const reason = r.result?.error === 'denied by the user' ? 'you said no' : r.result?.error?.message ?? r.result?.reason ?? 'it could not be opened';
              return await trace.final('blocked', { summary: `I did not open ${p}: ${reason}.${r.result?.rule === 'switched-off' ? ' Pick it with + under “Work in a folder”, then I can read it, or switch that on.' : ''}`, notOpened: p });
            }
            const { here, from, copied, notCopied, tooBig, notReadable, files } = r.result;
            if (here) names.push(...(files?.length === 1 && files[0] === here ? [here] : (files ?? []).map((f) => `${here}/${f}`)));
            if (here) notesOnFiles.push(`- ${from} is here as ${files?.length === 1 && files[0] === here ? `the file ${here}` : `the folder ${here} (${copied} files: ${files.slice(0, 25).join(', ')}${copied > 25 ? ', ...' : ''})`}.${notCopied ? ` Not copied: ${notCopied}.` : ''}${tooBig ? ` Too big to copy: ${tooBig.join(', ')}.` : ''}${notReadable ? ` There, but not readable now (open in another program?): ${notReadable.join(', ')}. Tell him; do not make them new.` : ''}`);
          }
          if (notesOnFiles.length) {
            run.goal = `${run.goal}\n\nHis files, as a private copy in your work folder:\n${notesOnFiles.join('\n')}\n${run.onlyWords ? '- They are only for reading: he wants to know something, so nothing goes back to his folder. The whole answer stands in the summary of finish.' : run.place && !wantsChange(run.wish) ? `- They are only for reading. What you make out of them is a new file in your work folder, beside them: save that one with save_to, place "${run.place}".` : '- Change them right there. When you call finish with status "done", what you changed goes back to his folder by itself, and he can undo it. Do not use save_to for them.\n- Put your own test files outside that folder.'}`;
            if (wantsChange(run.wish)) points.push({ text: 'something in his files is really changed', check: ({ did }) => (run.changedHis || did.some((t) => ['delete_files', 'tidy_folder', 'rename_files', 'move_files'].includes(t)) ? '' : run.goneHis?.length ? `nothing is deleted by taking it out of the copy: use delete_files with the full path (${run.goneHis.slice(0, 5).join(', ')}${run.goneHis.length > 5 ? ', ...' : ''})` : 'nothing in the copy of his files has changed yet') });
          }
          if (asGiven.length) {
            run.goal = `${run.goal}\n\nHe attached ${asGiven.length > 1 ? 'these files' : 'this file'} for it. ${asGiven.length > 1 ? 'They lie' : 'It lies'} in your work folder:\n${asGiven.map((f) => `- ${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`).join('\n')}\n- "This", "it" and "the file" mean ${asGiven.length > 1 ? 'these files' : 'this file'}.`;
            if (wantsFile(run.wish)) points.push({ text: 'the finished file is there', check: ({ files }) => (files.length ? '' : 'no new file is there, and what he attached is as it was') });
          }
          // 3.11: another try starts with his files as he gave them; what the failed one made of them goes to .tries/<n>. -> the names that are back, or null: it cannot be done
          const renew = async (n) => {
            try {
              const same = new Set(stillGiven()); const lost = asGiven.filter((f) => !same.has(path.join(run.workspace, f.name)));
              if (!lost.every((f) => fs.existsSync(uploads.get(f.name)))) return null;
              const aside = (rel) => setAside(run.workspace, rel, n);
              const back = folders ? await folders.renew(run.workspace, aside) : [];
              if (!back) return null;
              for (const f of lost) {
                const to = resolveInWorkspace(run.workspace, f.name); if (fs.existsSync(to)) aside(f.name);
                fs.copyFileSync(uploads.get(f.name), to); const s = fs.statSync(to); f.size = s.size; f.mtimeMs = s.mtimeMs;
              }
              if (back.length + lost.length) insertStep(id, 0, { kind: 'sandbox', result: { phase: 'again', ...(lost.length ? { given: lost } : {}), workspace: run.workspace } });
              return [...back, ...lost.map((f) => f.name)];
            } catch (err) { console.warn(`[run ${id}] no other try: ${err.message}`); return null; }
          };
          const handBack = async (step) => { if (run.onlyWords && !saidMore) return; /* "Summarise notes.md": what it wrote for itself has no place in his folder */ let n = 0; for (const c of await folders.toBringBack(run.workspace)) { n += 1; await byCode(c.name, c.args, step, n); if (controller.signal.aborted) return; } };
          if (run.jobFolder && run.wish && !practice) {
            handOvers.set(id, gate);
            if (handOvers.size > 20) handOvers.delete(handOvers.keys().next().value);
          }
          // 3.11: what he gave is read by code before the brain starts (first.js), where his rules let that happen without a question
          const look = run.jobFolder && mode !== 'plan' ? firstLook({ workspace: run.workspace, files: names, skills: fits }) : null;
          const first = look && (async (last) => {
            for (const name of last?.command ? last.changedFiles ?? [] : []) { // the text a script has made ready
              const at = path.join(run.workspace, name); const s = fs.statSync(at, { throwIfNoEntry: false }); if (!s) continue;
              helpers.push(at); insertStep(id, 0, { kind: 'sandbox', result: { phase: 'read', given: [{ name, size: s.size, mtimeMs: s.mtimeMs }] } });
            }
            const call = look.next(last).value;
            return call && registry.has(call.name) && (call.name !== 'run_shell' || sandbox) && await gate.free(call) ? call : null;
          });
          llm = llmFor(run, { askShow: gate.askShow, tell: (event, data = {}) => emit(id, event, { runId: id, ...data }), phase: (text) => setPhase(id, text) });
          await runAgent(run, {
            llm, registry, trace, budget, signal: controller.signal, profile: profile?.(), gate, park, lessons, skills: skillText, boxGone: () => run.boxGone ?? null,
            help, his: () => [...(folders?.copies(run.workspace) ?? []).map((c) => c.name), ...asGiven.map((f) => f.name)], renew, // 3.11
            copies: () => folders?.copies(run.workspace) ?? [],
            first, sandbox, verify, recipe: known?.text ?? '', notes: () => { const said = notes.get(id)?.splice(0) ?? []; saidMore ||= said.length > 0; heard(run.workspace, said.join('\n')); said.forEach((t) => gate.heard(t)); return said; }, deaf: () => notes.delete(id),
            // 3.8, 3.10: what others say about an error, only where his rules let a look-up happen without a question; paths, names and numbers stay here
            ...(registry.get('web_search') && !practice ? { lookUp: async (error) => {
              const query = errorQuery(error); const call = { name: 'web_search', args: { query } };
              if (!query || (await gate.afterwards(call)) !== 'allow') return null;
              const r = await registry.call(call.name, call.args, { workspace: run.workspace, signal: controller.signal, runId: id });
              const list = r.ok && !r.result?.error ? r.result.results ?? [] : [];
              if (list.length) gate.noted({ name: call.name, args: call.args, result: r.result }); // strangers wrote these texts
              insertStep(id, 0, { kind: 'tool', tool: call.name, args: call.args, decision: 'allow', result: { toolCallId: 'lookup', ok: list.length > 0, summary: `${list.length} found`, result: { query, results: list } } });
              return list.length ? list.map((x) => `- ${x.title} (${x.link})\n${x.text}`).join('\n').slice(0, 2500) : null;
            } } : {}),
            ...(run.jobFolder && run.wish ? {
              doneMeans: points.map((p) => p.text).filter(Boolean),
              openPoints: async ({ did, said, tries = 0 }) => {
                if (folders) { run.changedHis = await folders.changed(run.workspace); run.goneHis = run.changedHis ? [] : await folders.gone(run.workspace); }
                const left = openPoints(points, { said: softIn === tries ? null : said /* what is missing in the words is said once in each try */, workspace: run.workspace, did: run.changedHis ? [...did, 'change_file'] : did /* a change in his copy goes back at the end */, given: asHeGave() });
                if (left.some((p) => p.soft)) softIn = tries;
                const open = left.map((p) => p.why); if (!hisCheck || open.length || said === undefined || run.onlyWords) return open;
                // his rules and his parts, and how the pages look. The look is worth two more tries; then he gets the file and is told what is not nice.
                checks += 1; return hisWrong(checks <= 2);
              },
              // he only wants to read the answer: a file on his Desktop that nobody asked for is no help (3.9). What he says while it runs may change that.
              notWanted: async (call, { tries = 0 } = {}) => {
                if (['write_file', 'apply_patch', 'edit_file'].includes(call.name)) justHeld = false;
                if (hisCheck) { const no = needless(call, { wish: run.wish, held: justHeld, makes: hisCheck.makes, has: call.name === 'save_to' || (call.name === 'run_shell' && /pdf|docx/i.test(call.args?.command ?? '')) ? resultsIn(run.workspace, asHeGave()).map((f) => path.basename(f.path)) : [] }); if (no) return no; }
                if (call.name !== 'save_to') return null;
                if (run.onlyWords && !saidMore) return { error: 'he asked for an answer, not for a file', hint: 'Write the whole answer into the summary of finish. He reads it in the chat.' };
                if (heldIn === tries) return null;
                // the file is looked at before it reaches him, not after: once in each try, then it is his to judge
                const left = openPoints(points.filter((p) => p.file), { workspace: run.workspace, said: '', given: asHeGave() });
                if (!left.length) { // his rules, his parts, his numbers and the pages: also before it is on his Desktop, at most twice
                  if (!hisCheck || heldHis >= 2) return null;
                  const wrong = await hisWrong(true); if (!wrong.length) return null;
                  heldHis += 1; justHeld = true; return { error: 'not saved yet, it is not as he wants it', still_open: wrong, hint: 'Put that right in your work folder, make the file again, then call save_to again.' };
                }
                heldIn = tries; if (left.some((p) => p.soft)) softIn = tries;
                justHeld = true;
                return { error: 'not saved yet, it is not what he asked for', still_open: [...new Set([...left.map((p) => p.why), ...(hisCheck ? await hisWrong(true, false) : [])])], hint: 'Put that right in your work folder, then call save_to again. If it has to be like this, call save_to again as it is.' };
              },
              ...(folders ? { handBack } : {}),
              sayRight: (summary) => savedNames(withoutDraft(summary, run.wish ?? goal), proofsOfRun({ steps: store.all('SELECT * FROM steps WHERE run_id = ? ORDER BY id', id) }).saved),
              unproven: (summary, written) => {
                const proofs = proofsOfRun({ steps: store.all('SELECT * FROM steps WHERE run_id = ? ORDER BY id', id) });
                const files = written.map((f) => path.resolve(run.workspace, f));
                const { claims } = checkReply(summary, { ...proofs, saved: proofs.saved.length ? proofs.saved : undefined /* code hands the files over itself (do-job.js) */, changed: files, files: [...proofs.files, ...files], done: true });
                return [...new Set(claims.filter((c) => !c.proven).map((c) => c.sentence))];
              },
            } : {}),
          });
        } catch (err) {
          await trace.final('provider_error', { error: err?.message ?? String(err) });
        } finally {
          notes.delete(id);
          lined -= 1;
          llm?.end?.();
          if (!practice) await mcp?.runEnded();
          await apps?.end(run.workspace);
          controllers.delete(id);
          practising.delete(id);
          release();
          free();
        }
      })();
      works.add(work);
      work.finally(() => works.delete(work)).catch(() => {});
      return { runId: id, status: 'queued', ...(jobFolder ? { jobFolder: true, workspace: run.workspace } : {}) };
    },

    // P5.6: ONE tool call through the same gate as an agent's call (policy, approval card, audit row, run row), with no model deciding it.
    // Used for the chat question "what is on my screen?": the tool is the screenshot, the person is asked once, and the picture comes back
    // here (never stored). onEvent(name, data) gets the run's events (approval_request ...), so the chat can show the card.
    // asked: true (I1): his own message asked for exactly this call, so the screen and the clipboard may be used for it;
    // only code that read the message passes it, never a model or a request. Control still decides, as for every call.
    // -> { runId, ok, decision, result, images }
    async runTool({ goal, name, args = {}, chatId = null, mode = 'act', signal, onEvent, phase = null, asked = false, offlineOk = false }) {
      const id = randomUUID();
      store.run(`INSERT INTO runs (id, session_id, goal, mode, tier, model, prompt_version, policy_version, status, started_at)
        VALUES (?, ?, ?, ?, 'local', ?, ?, ?, 'running', ?)`, id, chatId, String(goal).slice(0, 4000), mode, model, promptVersion, policy.get().version, now());
      const controller = new AbortController();
      controllers.set(id, controller);
      setPhase(id, 'Starting');
      const sig = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      if (onEvent) emitterOf(id).on('event', onEvent);
      let released;
      const inFlight = new Promise((resolve) => { released = resolve; });
      toolRuns.add(inFlight);
      const run = { id, goal, wish: asked === true ? goal : '', workspace: '', mode, seed: 0, startedAt: Date.now(), skipMemory: true };
      const trace = traceFor(run);
      const call = { name, args };
      try {
        const gate = await gateFor(run, sig, { single: true, offlineOk })({ step: 1, toolCallId: 't1.1', call });
        let outcome;
        if (gate.allowed) {
          setPhase(id, toolPhase(name, args));
          const started = Date.now();
          outcome = await registry.call(name, args, { workspace: '', signal: sig, runId: id, chatId, wish: goal, facts: gate.facts, phase: (text) => { setPhase(id, text); phase?.(text); } }); // (a download takes minutes: he sees how far it is)
          gate.executed?.(outcome, Date.now() - started);
        } else {
          outcome = { ok: false, args, result: gate.result };
        }
        const images = takeImages(outcome.result);
        trace.tool(1, 't1.1', call, outcome, gate.decision);
        const ok = outcome.ok && !outcome.result?.error;
        await trace.final(sig.aborted ? 'cancelled' : ok ? 'finished' : gate.allowed ? 'provider_error' : 'blocked', {
          summary: ok ? summarizeResult(name, outcome.result) : '', error: ok ? undefined : summarizeResult(name, outcome.result), tokens: 0,
        });
        return { runId: id, ok, decision: gate.decision, result: outcome.result, images };
      } catch (err) {
        await trace.final(sig.aborted ? 'cancelled' : 'provider_error', { error: err?.message ?? String(err), tokens: 0 });
        throw err;
      } finally {
        controllers.delete(id);
        toolRuns.delete(inFlight);
        released();
      }
    },

    // May code save this file of a finished job for him? -> 'allow', or why not: 'off' | 'no' | 'ask' | 'rules'
    maySave: (id, file, place) => handOvers.get(id)?.afterwards({ name: 'save_to', args: { path: file, place } }) ?? Promise.resolve('rules'),

    // The run row, its phase { text, since } (I1) and its steps.
    get(id) {
      const run = store.get('SELECT * FROM runs WHERE id = ?', id);
      if (!run) return null;
      return { ...run, phase: phaseOf(run), steps: store.all('SELECT * FROM steps WHERE run_id = ? ORDER BY id', id) };
    },

    list({ limit = 20, status } = {}) {
      return status
        ? store.all('SELECT * FROM runs WHERE practice = 0 AND status = ? ORDER BY started_at DESC LIMIT ?', status, limit)
        : store.all('SELECT * FROM runs WHERE practice = 0 ORDER BY started_at DESC LIMIT ?', limit);
    },

    // The "What did it do" view: every decision, in order (book 8.4.4).
    audit: (id) => (store.get('SELECT id FROM runs WHERE id = ?', id) ? audit.forRun(id) : null),

    // P4.6: everything about one run in one answer (times, tokens, decisions, clipped results).
    trace(id) {
      const run = store.get('SELECT * FROM runs WHERE id = ?', id);
      return run ? buildTrace(run, store.all('SELECT * FROM steps WHERE run_id = ? ORDER BY id', id), audit.forRun(id)) : null;
    },

    // P3.8, your click: the run's branch goes into your repository (never merged). null = no such run;
    // { ok: false, code, message } or { ok: true, branch, commit, stat }.
    async deliver(id) {
      if (!store.get('SELECT id FROM runs WHERE id = ?', id)) return null;
      const row = store.get(`SELECT n, result_json FROM steps WHERE run_id = ? AND kind = 'final' ORDER BY id DESC LIMIT 1`, id);
      if (!row) return { ok: false, code: 'NOT_ENDED', message: 'The run has not ended yet.' };
      const final = parse(row.result_json) ?? {};
      if (final.jobFolder) return { ok: false, code: 'NO_PROJECT', message: 'This job worked in a folder of its own, not in a project, so there is nothing to deliver.' };
      if (!final.branch) return { ok: false, code: 'NO_BRANCH', message: 'This run committed no changes, so there is nothing to deliver.' };
      const sandbox = sandboxFor?.(final.workspace) ?? null;
      const clone = sandbox ? cloneFor?.(sandbox) ?? null : null;
      if (!clone) return { ok: false, code: 'NO_SANDBOX', message: 'The agent sandbox for this run is not configured any more.' };
      try {
        const out = await clone.deliver(id);
        insertStep(id, row.n + 1, { kind: 'sandbox', result: { phase: 'deliver', ...out } });
        emitters.delete(id);
        return { ok: true, ...out };
      } catch (err) {
        return { ok: false, code: 'DELIVER_FAILED', message: err.message };
      }
    },

    // P5.3: the approvals that wait for an answer right now.
    pendingApprovals: () => approvals.listPending(),

    // Your answer to an approval card. { ok } or { ok: false, status: 'unknown' | 'resolved' | 'expired' }.
    answer: (runId, approvalId, decision, note) => approvals.answer(runId, approvalId, decision, note),

    // Past events first (rebuilt from the steps table, only rows after `after` when given), then live ones.
    // onEvent(name, data); returns unsubscribe. onEnd() is called once the run has ended (at once if it already had).
    // I1: { phases: true } also gets 'phase' events { runId, text, since }: the current one after the replay, then each change.
    subscribe(id, onEvent, onEnd, { after = 0, phases: withPhases = false } = {}) {
      // Everything here is synchronous (better-sqlite3), so no event can slip in between the replay and the live feed.
      const run = store.get('SELECT id, status, started_at, ended_at FROM runs WHERE id = ?', id);
      if (!run) return null;
      onEvent('status', { runId: id, status: run.status });
      for (const row of store.all('SELECT * FROM steps WHERE run_id = ? AND id > ? ORDER BY id', id, after)) {
        for (const [name, data] of eventsOf(id, row)) onEvent(name, data);
      }
      if (withPhases) onEvent('phase', { runId: id, ...phaseOf(run) });
      if (!ACTIVE.has(run.status)) {
        onEnd?.();
        return () => {};
      }
      const emitter = emitterOf(id);
      const live = (name, data) => onEvent(name, data);
      const phase = (data) => onEvent('phase', data);
      const ended = () => onEnd?.();
      emitter.on('event', live);
      if (withPhases) emitter.on('phase', phase);
      emitter.once('end', ended);
      return () => { emitter.off('event', live); emitter.off('phase', phase); emitter.off('end', ended); };
    },

    cancel(id) {
      const run = store.get('SELECT status FROM runs WHERE id = ?', id);
      if (!run) return null;
      controllers.get(id)?.abort();
      return { status: ACTIVE.has(run.status) ? 'cancelling' : run.status };
    },

    // MASTER I 3.1: his own words to a job that runs; it reads them before its next step, and does not finish before. -> false when it can no longer hear
    note(id, text) { const list = notes.get(id); if (!list || controllers.get(id)?.signal.aborted) return false; list.push(String(text).slice(0, 2000)); return true; },

    // 3.9: a question of this job waits, and he types instead of tapping: "yes", "no", or how he wants it -> true when it was the answer
    answerInWords(id, text) {
      const open = approvals.listPending().find((p) => p.runId === id && p.tool === ASK);
      if (!open) return false;
      const a = readAnswer(text);
      return approvals.answer(id, open.approvalId, a.yes ? 'allow' : 'deny', a.words).ok;
    },

    // I2, "Stop everything": every job, single call and practice, now. -> how many
    stopAll() {
      const n = controllers.size;
      for (const controller of controllers.values()) controller.abort();
      return n;
    },

    // Waits for every queued and running run (tests).
    idle: () => Promise.all([...works]),

    // Cancels everything and waits until each run has written its final row (before the db closes).
    shutdown() {
      for (const controller of controllers.values()) controller.abort();
      return Promise.allSettled([...works, ...toolRuns]);
    },
  };
}
