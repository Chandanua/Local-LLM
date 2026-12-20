// P4.3: the Jobs view. Everything scheduled or running in the background: reminders, scheduled agent runs, memory
// and eval jobs, and big uploads being indexed (with progress). Pause, resume, run now, delete; a form for a reminder.
import { useCallback, useEffect, useState } from 'react';
import {
  createJob, deleteJob, forgetWorkspaceIndex, getJob, indexWorkspace, jobAction, listJobs, listWorkspaceIndex, TYPE_NAMES,
} from '../lib/jobs.js';

const BTN = 'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all duration-300 disabled:opacity-40';
const CARD = 'rounded-xl border border-[#1f2933] bg-[#0a0e14]/80 px-3 py-2';
const INPUT = 'rounded-lg border border-[#1f2933] bg-[#0b1120] px-2 py-1 text-xs text-[#e5e7eb] outline-none focus:border-[#22d3ee]';
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');
const STATUS_COLOUR = {
  queued: 'text-[#9ca3af]', running: 'text-[#22d3ee]', done: 'text-[#34d399]', failed: 'text-[#f87171]', paused: 'text-[#fbbf24]',
};

// "2026-12-20T09:30" in the local time zone, for a datetime-local field
const localInput = (ms) => {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function Result({ job }) {
  const r = job.lastResult;
  if (job.lastError) return <div className="text-[11px] text-[#f87171]">Last error: {job.lastError}</div>;
  if (!r) return null;
  const text = (r.added !== undefined && r.files !== undefined ? `${r.files} files, ${r.chunks} chunks (+${r.added} new, ${r.updated} changed, ${r.removed} removed)` : null)
    ?? r.summary ?? (r.metrics ? `recall@5 ${r.metrics.recallAt5}, MRR ${r.metrics.mrr} (n ${r.metrics.n})` : null)
    ?? (r.notified ? `shown (${r.notified})` : null)
    ?? (r.chunks !== undefined ? `${r.vectors} of ${r.chunks} chunks indexed` : null)
    ?? (r.facts ? `${r.facts.length} fact(s)` : null)
    ?? (r.chatsRead !== undefined ? `${r.chatsRead} chat(s) read` : null)
    ?? (r.skipped ?? null);
  return text ? <div className="text-[11px] text-[#9ca3af]">Last result: {text}</div> : null;
}

function JobRow({ job, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(null);
  const act = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const progress = job.progress && job.progress.total ? Math.round((100 * job.progress.done) / job.progress.total) : null;
  return (
    <li className={CARD} data-testid="job-row">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-[10px] font-bold uppercase text-[#22d3ee]">{TYPE_NAMES[job.type] ?? job.type}</span>
        <span className="min-w-0 flex-1 truncate text-xs text-[#e5e7eb]" title={job.title}>{job.title}</span>
        <span className={`text-[11px] font-semibold ${STATUS_COLOUR[job.status] ?? ''}`} data-testid="job-status">{job.status}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-[#6b7280]">
        {job.cron ? `Repeats (${job.cron}). ` : ''}
        {job.status === 'queued' || job.status === 'paused' ? `Next: ${when(job.runAt)}. ` : ''}
        {job.lastRunAt ? `Last ran ${when(job.lastRunAt)}. ` : ''}
        {job.attempts ? `Attempts ${job.attempts} of ${job.maxAttempts}.` : ''}
      </div>
      {progress !== null && (
        <div className="mt-1 flex items-center gap-2" title={job.progress.note ?? ''}>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1f2933]">
            <div className="h-full bg-[#22d3ee] transition-all" style={{ width: `${progress}%` }} />
          </div>
          <span className="text-[11px] text-[#9ca3af]">{job.progress.done} / {job.progress.total}{job.progress.note ? ` ${job.progress.note}` : ''}</span>
        </div>
      )}
      <Result job={job} />
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {job.status === 'queued' && !job.running && <button type="button" disabled={busy} className={`${BTN} border-[#374151] text-[#e5e7eb]`} onClick={() => act(() => jobAction(job.id, 'pause'))}>Pause</button>}
        {job.status === 'paused' && <button type="button" disabled={busy} className={`${BTN} border-[#374151] text-[#e5e7eb]`} onClick={() => act(() => jobAction(job.id, 'resume'))}>Resume</button>}
        {!job.running && job.status !== 'running' && <button type="button" disabled={busy} className={`${BTN} border-[#22d3ee] text-[#67e8f9]`} onClick={() => act(() => jobAction(job.id, 'run-now'))}>Run now</button>}
        <button type="button" disabled={busy} className={`${BTN} border-[#374151] text-[#9ca3af]`} onClick={() => act(async () => setHistory(history ? null : (await getJob(job.id)).runs))}>{history ? 'Hide history' : 'History'}</button>
        <button type="button" disabled={busy} className={`${BTN} border-[#7f1d1d] text-[#f87171]`} onClick={() => { if (window.confirm(`Delete "${job.title}"?`)) act(() => deleteJob(job.id)); }}>Delete</button>
      </div>
      {error && <div className="mt-1 text-[11px] text-[#f87171]">{error}</div>}
      {history && (
        <ul className="mt-1.5 space-y-0.5 text-[11px] text-[#9ca3af]">
          {history.length === 0 && <li>Not run yet.</li>}
          {history.map((r) => (
            <li key={`${r.attempt}-${r.startedAt}`}>
              {when(r.startedAt)}: attempt {r.attempt}, {r.status}{r.error ? `: ${r.error}` : ''}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const folderName = (dir) => String(dir).split(/[\\/]/).filter(Boolean).pop() ?? dir;

// P4.4: the project folders from WORKSPACES. Indexing a folder starts a job (progress shows in the job list below),
// adds a nightly pass and watches the folder for changes while the backend runs.
function Projects({ workspaces, jobsOn, onChanged }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const act = async (key, fn) => {
    setBusy(key);
    setError('');
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };
  if (!workspaces.length) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="projects">
      <h3 className="text-xs font-semibold text-[#9ca3af]">Projects ({workspaces.length})</h3>
      {error && <div className="text-[11px] text-[#f87171]">{error}</div>}
      {workspaces.map((w) => {
        const pct = w.active?.progress?.total ? Math.round((100 * w.active.progress.done) / w.active.progress.total) : null;
        return (
          <div key={w.workspace} className={CARD} data-testid="project-row">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-xs font-semibold text-[#e5e7eb]">{folderName(w.workspace)}</span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-[#6b7280]" title={w.workspace}>{w.workspace}</span>
              <span className={`text-[11px] font-semibold ${w.active ? 'text-[#22d3ee]' : w.indexed ? 'text-[#34d399]' : 'text-[#9ca3af]'}`} data-testid="project-status">
                {w.active ? (w.active.status === 'running' ? 'indexing' : 'waiting') : w.indexed ? 'indexed' : 'not indexed'}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-[#6b7280]">
              {w.indexed ? `${w.files} files, ${w.chunks} chunks, ${w.vectors} searchable by meaning. ` : 'Index it to ask questions about the whole project. '}
              {w.updatedAt ? `Updated ${when(new Date(w.updatedAt).toISOString())}. ` : ''}
              {w.enrolled ? `Checked every night at 03:30${w.watching ? ' and watched for changes' : ''}.` : ''}
            </div>
            {pct !== null && (
              <div className="mt-1 flex items-center gap-2" title={w.active.progress.note ?? ''}>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1f2933]">
                  <div className="h-full bg-[#22d3ee] transition-all" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-[11px] text-[#9ca3af]">{w.active.progress.done} / {w.active.progress.total}{w.active.progress.note ? ` ${w.active.progress.note}` : ''}</span>
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <button type="button" disabled={Boolean(busy) || !jobsOn || Boolean(w.active)} className={`${BTN} border-[#22d3ee] text-[#67e8f9]`} onClick={() => act(`i${w.workspace}`, () => indexWorkspace(w.workspace))}>
                {w.indexed ? 'Update now' : 'Index this project'}
              </button>
              {w.indexed && (
                <button type="button" disabled={Boolean(busy) || !jobsOn || Boolean(w.active)} className={`${BTN} border-[#374151] text-[#e5e7eb]`} title="Read every file again, even unchanged ones" onClick={() => act(`r${w.workspace}`, () => indexWorkspace(w.workspace, true))}>Rebuild</button>
              )}
              {(w.indexed || w.enrolled) && (
                <button type="button" disabled={Boolean(busy)} className={`${BTN} border-[#7f1d1d] text-[#f87171]`} onClick={() => { if (window.confirm(`Forget the index of "${folderName(w.workspace)}"? Your files are not touched.`)) act(`f${w.workspace}`, () => forgetWorkspaceIndex(w.workspace)); }}>Forget index</button>
              )}
            </div>
          </div>
        );
      })}
      {!jobsOn && <div className="text-[11px] text-[#fbbf24]">The scheduler is off (JOBS=false): nothing can be indexed.</div>}
    </div>
  );
}

function NewJob({ onCreated }) {
  const [kind, setKind] = useState('reminder');
  const [text, setText] = useState('');
  const [at, setAt] = useState(() => localInput(Date.now() + 10 * 60 * 1000));
  const [repeat, setRepeat] = useState('once');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const time = new Date(at);
    if (Number.isNaN(time.getTime())) return setError('Pick a date and time');
    const cron = repeat === 'daily' ? `${time.getMinutes()} ${time.getHours()} * * *`
      : repeat === 'weekdays' ? `${time.getMinutes()} ${time.getHours()} * * 1-5` : undefined;
    const payload = kind === 'reminder' ? { text } : { goal: text, mode: 'plan' };
    setBusy(true);
    try {
      await createJob({ type: kind, payload, ...(cron ? { cron } : { runAt: time.toISOString() }) });
      setText('');
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className={`${CARD} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-center gap-2">
        <select value={kind} onChange={(e) => setKind(e.target.value)} className={INPUT} aria-label="Job type">
          <option value="reminder">Reminder</option>
          <option value="agent_run">Agent run (plan only)</option>
        </select>
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={INPUT} aria-label="When" />
        <select value={repeat} onChange={(e) => setRepeat(e.target.value)} className={INPUT} aria-label="Repeat">
          <option value="once">Once</option>
          <option value="daily">Every day</option>
          <option value="weekdays">Weekdays</option>
        </select>
      </div>
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={kind === 'reminder' ? 200 : 4000}
          placeholder={kind === 'reminder' ? 'Remind me to ...' : 'What should the agent look into?'}
          className={`${INPUT} flex-1`}
          aria-label="Text"
        />
        <button type="submit" disabled={busy || !text.trim()} className={`${BTN} border-[#22d3ee] text-[#67e8f9]`}>Add</button>
      </div>
      {error && <div className="text-[11px] text-[#f87171]">{error}</div>}
    </form>
  );
}

export default function JobsPanel({ visible }) {
  const [jobs, setJobs] = useState([]);
  const [polling, setPolling] = useState(undefined);
  const [workspaces, setWorkspaces] = useState([]);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      const [r, w] = await Promise.all([listJobs(), listWorkspaceIndex().catch(() => ({ workspaces: [] }))]);
      setJobs(r.jobs);
      setPolling(r.polling);
      setWorkspaces(w.workspaces);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    if (!visible) return undefined;
    refresh();
    // faster while something runs (progress), slower otherwise
    const busy = jobs.some((j) => j.status === 'running') || workspaces.some((w) => w.active);
    const timer = setInterval(refresh, busy ? 2000 : 10000);
    return () => clearInterval(timer);
  }, [visible, refresh, jobs, workspaces]);

  const active = jobs.filter((j) => ['queued', 'running', 'paused'].includes(j.status));
  const finished = jobs.filter((j) => !['queued', 'running', 'paused'].includes(j.status));
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        <h2 className="text-sm font-semibold text-[#e5e7eb]">Jobs</h2>
        {polling === null && <div className="text-[11px] text-[#fbbf24]">The scheduler is off (JOBS=false): jobs are saved but do not run.</div>}
        {error && <div className="text-[11px] text-[#f87171]">{error}</div>}
        <Projects workspaces={workspaces} jobsOn={polling !== null} onChanged={refresh} />
        <NewJob onCreated={refresh} />
        <h3 className="text-xs font-semibold text-[#9ca3af]">Scheduled and running ({active.length})</h3>
        <ul className="flex flex-col gap-2">
          {active.length === 0 && <li className="text-[11px] text-[#6b7280]">Nothing scheduled.</li>}
          {active.map((j) => <JobRow key={j.id} job={j} onChanged={refresh} />)}
        </ul>
        <h3 className="text-xs font-semibold text-[#9ca3af]">Finished ({finished.length})</h3>
        <ul className="flex flex-col gap-2">
          {finished.slice(0, 30).map((j) => <JobRow key={j.id} job={j} onChanged={refresh} />)}
        </ul>
      </div>
    </div>
  );
}
