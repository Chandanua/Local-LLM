// P4.3: a job queue that survives restarts and runs scheduled work (book 4.4 jobs table, 4.6.4; card P4.3).
// Every job is a row in SQLite. A worker wakes every pollMs (30 s), leases due jobs (status queued, run_at <= now,
// lease expired) for leaseMs (10 min, renewed while the job runs), runs the handler for its type, and records the
// result in the row and in job_runs. Failures are retried with exponential backoff up to max_attempts; cron jobs
// then move on to their next time. Two lanes:
//   model: one job at a time, started only when no chat answer or agent run holds the foreground (they wait);
//   light: jobs that never touch the model (reminders) start at once, so a long indexing job cannot delay them.
// A type with again: false (a wish of his: half of it may have happened) is never done a second time by itself: one-off -> failed with a note, cron -> its next time.
// Missed runs (the laptop was off): due within the last 24 hours -> run once at start; older -> cron jobs skip to
// their next time, one-off jobs fail with a clear note.
import { randomUUID } from 'node:crypto';
import { Cron } from 'croner';
import { createForeground } from '../lib/foreground.js';

export const MISSED_WINDOW_MS = 24 * 60 * 60 * 1000;
const json = (v) => (v === undefined || v === null ? null : JSON.stringify(v));
const parse = (t) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
const iso = (ms) => new Date(ms).toISOString();

// Next time of a cron pattern after `from` (local time zone), as ms; throws a readable error for a bad pattern.
export function nextCron(pattern, from) {
  let cron;
  try {
    cron = new Cron(pattern, { paused: true });
  } catch (err) {
    throw new Error(`cron: ${err.message}`);
  }
  const next = cron.nextRun(new Date(from));
  if (!next) throw new Error('cron: the pattern never runs again');
  return next.getTime();
}

export function createScheduler({
  store, handlers, foreground = createForeground(), now = () => Date.now(), pollMs = 30000, leaseMs = 10 * 60 * 1000,
  backoffMs = 30000, maxBackoffMs = 60 * 60 * 1000, log = console,
}) {
  const running = new Map(); // job id -> { controller, promise, lane, pauseAfter }
  let timer = null;
  let ticking = null;
  let stopped = false;

  const toView = (row) => (row ? {
    id: row.id, type: row.type, title: row.title, payload: parse(row.payload) ?? {}, cron: row.cron, runAt: row.run_at,
    status: row.status, attempts: row.attempts, maxAttempts: row.max_attempts, leaseUntil: row.lease_until,
    progress: parse(row.progress), lastResult: parse(row.last_result), lastError: row.last_error, lastRunAt: row.last_run_at,
    createdAt: row.created_at, updatedAt: row.updated_at, running: running.has(row.id),
  } : null);
  const row = (id) => store.get('SELECT * FROM jobs WHERE id = ?', id);
  const get = (id) => toView(row(id));
  const update = (id, fields) => {
    const keys = Object.keys(fields);
    store.run(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((k) => fields[k]), iso(now()), id);
  };

  // -> the new job (view). Throws { status: 400 } errors with a plain message for bad input.
  function enqueue(type, payload = {}, { runAt, cron, title, maxAttempts = 3 } = {}) {
    const bad = (message) => Object.assign(new Error(message), { status: 400 });
    const handler = handlers[type];
    if (!handler) throw bad(`unknown job type: ${type}`);
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) throw bad('payload must be an object');
    const problem = handler.validate?.(payload);
    if (problem) throw bad(problem);
    const name = String(title ?? handler.title?.(payload) ?? type).trim().slice(0, 200);
    if (!name) throw bad('title must not be empty');
    if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) throw bad('maxAttempts must be 1 to 10');
    let due = now();
    if (runAt !== undefined && runAt !== null) {
      due = Date.parse(runAt);
      if (!Number.isFinite(due)) throw bad('runAt must be a date and time (ISO 8601)');
    }
    if (cron) {
      if (typeof cron !== 'string' || cron.length > 100) throw bad('cron must be a pattern like "30 8 * * 1-5"');
      try {
        const first = nextCron(cron, now() - 1);
        if (runAt === undefined || runAt === null) due = first;
      } catch (err) {
        throw bad(err.message);
      }
    }
    const id = randomUUID();
    const at = iso(now());
    store.run(`INSERT INTO jobs (id, type, title, payload, cron, run_at, status, attempts, max_attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?)`, id, type, name, JSON.stringify(payload), cron || null, iso(due), maxAttempts, at, at);
    schedule(Math.max(0, due - now()));
    return get(id);
  }

  const list = ({ types } = {}) => store.all('SELECT * FROM jobs ORDER BY created_at DESC').map(toView)
    .filter((j) => !types || types.includes(j.type));
  const runsOf = (id, limit = 20) => store.all('SELECT * FROM job_runs WHERE job_id = ? ORDER BY id DESC LIMIT ?', id, limit)
    .map((r) => ({ attempt: r.attempt, startedAt: r.started_at, endedAt: r.ended_at, status: r.status, result: parse(r.result), error: r.error }));

  // Stopped in the middle, and it must not be done twice (again: false).
  function brokeOff(r, why) {
    const note = `${why} while it ran. Look at what is done, then say it again.`;
    update(r.id, r.cron ? { status: 'queued', run_at: iso(nextCron(r.cron, now())), attempts: 0, lease_until: null, progress: null, last_error: note } : { status: 'failed', lease_until: null, progress: null, last_error: note });
    try { handlers[r.type].brokeOff?.(parse(r.payload) ?? {}); } catch (err) { log.warn?.(`[jobs] ${r.title}: ${err.message}`); }
    log.warn?.(`[jobs] ${r.title}: ${why} while it ran; it is not done twice`);
  }

  // At start: rows left 'running' by a process that died are put back; missed due times are handled (see top).
  function recover() {
    const t = now();
    for (const r of store.all("SELECT * FROM jobs WHERE status = 'running'")) {
      if (running.has(r.id)) continue;
      store.run("UPDATE job_runs SET status = 'interrupted', ended_at = ?, error = 'the backend stopped while it ran' WHERE job_id = ? AND status = 'running'", iso(t), r.id);
      if (handlers[r.type]?.again === false) { brokeOff(r, 'the PC stopped'); continue; }
      update(r.id, { status: 'queued', lease_until: null, progress: null, attempts: Math.max(0, r.attempts - 1) }); // not its fault
      log.warn?.(`[jobs] ${r.title}: the backend stopped while it ran; it runs again`);
    }
    for (const r of store.all("SELECT * FROM jobs WHERE status = 'queued' AND run_at < ?", iso(t - MISSED_WINDOW_MS))) {
      if (r.cron) {
        update(r.id, { run_at: iso(nextCron(r.cron, t)), last_error: `missed ${r.run_at} while the backend was off; next run moved on` });
      } else {
        update(r.id, { status: 'failed', last_error: `missed: it was due ${r.run_at}, more than 24 hours ago, while the backend was off` });
      }
    }
  }

  const backoff = (attempt) => Math.min(maxBackoffMs, backoffMs * 2 ** Math.max(0, attempt - 1));

  async function execute(r) {
    const handler = handlers[r.type];
    const controller = new AbortController();
    const entry = { controller, lane: handler?.lane ?? 'model', pauseAfter: false };
    running.set(r.id, entry);
    const attempt = r.attempts + 1;
    const startedAt = now();
    update(r.id, { status: 'running', attempts: attempt, lease_until: iso(startedAt + leaseMs), last_run_at: iso(startedAt), progress: null });
    const runId = store.run("INSERT INTO job_runs (job_id, attempt, started_at, status) VALUES (?, ?, ?, 'running')", r.id, attempt, iso(startedAt)).lastInsertRowid;
    const heartbeat = setInterval(() => { if (row(r.id)) update(r.id, { lease_until: iso(now() + leaseMs) }); }, Math.max(1000, Math.floor(leaseMs / 3)));
    heartbeat.unref?.();
    let lastProgress = 0;
    const ctx = {
      job: toView(r), signal: controller.signal, attempt,
      parked: (yes) => { entry.lane = yes ? 'light' : handler?.lane ?? 'model'; if (yes) schedule(0); }, // it only waits for his answer: other jobs may start
      patch: (fields) => { const now1 = row(r.id); if (now1) update(r.id, { payload: JSON.stringify({ ...parse(now1.payload), ...fields }) }); }, // the next times get it too
      progress: (done, total, note) => {
        const t = now();
        if (t - lastProgress < 500 && done < total) return; // a row write at most twice a second
        lastProgress = t;
        if (row(r.id)) update(r.id, { progress: json({ done, total, ...(note ? { note } : {}) }) });
      },
    };
    entry.promise = (async () => {
      try {
        if (!handler) throw new Error(`no handler for job type ${r.type}`);
        const result = await handler.run(parse(r.payload) ?? {}, ctx);
        store.run("UPDATE job_runs SET status = 'done', ended_at = ?, result = ? WHERE id = ?", iso(now()), json(result ?? null), runId);
        if (!row(r.id)) return; // deleted while it ran
        const next = r.cron ? { status: 'queued', run_at: iso(nextCron(r.cron, now())), attempts: 0 } : { status: 'done' };
        update(r.id, { ...next, lease_until: null, progress: null, last_result: json(result ?? null), last_error: null });
      } catch (err) {
        const message = String(err?.message ?? err).slice(0, 1000);
        if (stopped && controller.signal.aborted) {
          store.run("UPDATE job_runs SET status = 'interrupted', ended_at = ?, error = ? WHERE id = ?", iso(now()), 'the backend stopped', runId);
          if (!row(r.id)) return;
          if (handler?.again === false) brokeOff(row(r.id), 'Jarvis was closed');
          else update(r.id, { status: 'queued', lease_until: null, progress: null, attempts: attempt - 1 });
          return;
        }
        store.run("UPDATE job_runs SET status = 'failed', ended_at = ?, error = ? WHERE id = ?", iso(now()), message, runId);
        if (!row(r.id)) return;
        log.warn?.(`[jobs] ${r.title} failed (attempt ${attempt} of ${r.max_attempts}): ${message}`);
        if (attempt < r.max_attempts) {
          update(r.id, { status: 'queued', run_at: iso(now() + backoff(attempt)), lease_until: null, last_error: message });
        } else if (r.cron) {
          update(r.id, { status: 'queued', run_at: iso(nextCron(r.cron, now())), attempts: 0, lease_until: null, last_error: message });
        } else {
          update(r.id, { status: 'failed', lease_until: null, last_error: message });
        }
      } finally {
        clearInterval(heartbeat);
        running.delete(r.id);
        if (entry.pauseAfter && row(r.id)?.status === 'queued') update(r.id, { status: 'paused' });
        if (!stopped) schedule(0);
      }
    })();
    return entry.promise;
  }

  // One pass: start what is due. -> number of jobs started.
  function tick() {
    if (stopped) return 0;
    const t = iso(now());
    const due = store.all("SELECT * FROM jobs WHERE status = 'queued' AND run_at <= ? AND (lease_until IS NULL OR lease_until < ?) ORDER BY run_at, created_at", t, t);
    let started = 0;
    let modelBusy = [...running.values()].some((e) => e.lane === 'model');
    for (const r of due) {
      if (running.has(r.id)) continue;
      const lane = handlers[r.type]?.lane ?? 'model';
      if (lane === 'model') {
        if (modelBusy || foreground.busy()) continue; // they wait; the next pass (or the end of the answer) tries again
        modelBusy = true;
      }
      execute(r);
      started += 1;
    }
    if (due.some((r) => !running.has(r.id) && (handlers[r.type]?.lane ?? 'model') === 'model') && foreground.busy()) {
      foreground.whenIdle().then(() => schedule(300), () => {}); // start soon after the answer ends, not 30 s later
    }
    // the next job due before the next pass gets its own timer, so a reminder is on time to the second
    const next = store.get("SELECT MIN(run_at) AS at FROM jobs WHERE status = 'queued' AND run_at > ?", t)?.at;
    if (next) schedule(Date.parse(next) - now());
    return started;
  }

  let soon = null;
  let soonAt = Infinity;
  function schedule(ms) {
    if (stopped || timer === null) return; // not started (tests call tick() themselves)
    if (ms > pollMs) return; // the regular pass will find it
    const at = Date.now() + Math.max(0, ms);
    if (soon && soonAt <= at) return; // an earlier wake-up is already set
    clearTimeout(soon);
    soonAt = at;
    soon = setTimeout(() => { soon = null; soonAt = Infinity; tick(); }, Math.max(0, ms) + 5);
    soon.unref?.();
  }

  function start() {
    stopped = false;
    recover();
    timer = setInterval(() => { ticking = tick(); }, pollMs);
    timer.unref?.();
    schedule(0);
  }

  // -> the job, or null when there is none. Errors with status 409 for a change that does not fit its state.
  const conflict = (message) => Object.assign(new Error(message), { status: 409 });
  function pause(id) {
    const r = row(id);
    if (!r) return null;
    if (running.has(id)) { running.get(id).pauseAfter = true; return get(id); }
    if (r.status !== 'queued') throw conflict(`a ${r.status} job cannot be paused`);
    update(id, { status: 'paused' });
    return get(id);
  }
  function resume(id) {
    const r = row(id);
    if (!r) return null;
    if (running.has(id)) { running.get(id).pauseAfter = false; return get(id); }
    if (r.status !== 'paused') throw conflict(`a ${r.status} job cannot be resumed`);
    const late = Date.parse(r.run_at) < now();
    update(id, { status: 'queued', ...(r.cron && late ? { run_at: iso(nextCron(r.cron, now())) } : {}) });
    schedule(0);
    return get(id);
  }
  function runNow(id) {
    const r = row(id);
    if (!r) return null;
    if (running.has(id)) throw conflict('the job is running now');
    update(id, { status: 'queued', run_at: iso(now()), lease_until: null, ...(r.status === 'queued' ? {} : { attempts: 0 }) });
    schedule(0);
    return get(id);
  }
  // Deletes the row (and its history); a running job is cancelled first. -> true, or false when there is none.
  function remove(id) {
    if (!row(id)) return false;
    running.get(id)?.controller.abort(new Error('the job was deleted'));
    store.run('DELETE FROM jobs WHERE id = ?', id);
    return true;
  }

  // Shutdown: no new passes; running jobs are cancelled and put back as queued (their attempt is not counted).
  async function stop() {
    stopped = true;
    clearInterval(timer);
    clearTimeout(soon);
    timer = null;
    for (const e of running.values()) e.controller.abort(new Error('the backend is stopping'));
    await Promise.allSettled([...running.values()].map((e) => e.promise));
  }

  // Tests: wait until nothing runs.
  async function idle() {
    await ticking;
    while (running.size) await Promise.allSettled([...running.values()].map((e) => e.promise));
  }

  return { enqueue, list, get, runsOf, recover, tick, start, stop, pause, resume, runNow, remove, idle };
}
