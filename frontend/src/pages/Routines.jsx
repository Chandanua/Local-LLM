// 4.10 Routines: what Jarvis does by himself, each as one sentence with a switch. With `run` it shows one run's steps.
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../look/icons.jsx';
import { Item, MenuButton, Switch, toast } from '../look/parts.jsx';
import RunTimeline from '../components/RunTimeline.jsx';
import { createJob, deleteJob, getJob, jobAction, listJobs, TYPE_NAMES } from '../lib/jobs.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const clock = (h, m) => `${h}:${String(m).padStart(2, '0')}`;
const when = (iso) => { const d = new Date(iso); const t = clock(d.getHours(), d.getMinutes()); const days = Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000); return days === 0 ? `today at ${t}` : days === 1 ? `tomorrow at ${t}` : days === -1 ? `yesterday at ${t}` : `${d.toLocaleDateString([], { day: 'numeric', month: 'long' })} at ${t}`; };
const big = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A cron line in plain words; what it does not know it shows as it is, so nothing is ever hidden. */
export function whenWords(cron) {
  const [m, h, dom, mon, dow] = String(cron).trim().split(/\s+/); const num = (x) => /^\d+$/.test(x ?? '');
  if (/^\*\/\d+$/.test(m) && h === '*' && dom === '*' && dow === '*') return `Every ${m.slice(2)} minutes`;
  if (num(m) && h === '*' && dom === '*' && dow === '*') return 'Every hour';
  if (!num(m) || !num(h) || mon !== '*') return `By the clock: ${cron}`;
  const at = `at ${clock(Number(h), m)}`;
  if (dom === '*' && dow === '*') return `Every day ${at}`;
  if (dom === '*' && dow === '1-5') return `Monday to Friday ${at}`;
  if (dom === '*' && /^[0-7](?:,[0-7])*$/.test(dow)) return `Every ${dow.split(',').map((d) => DAYS[d % 7]).join(' and ')} ${at}`;
  if (num(dom) && dow === '*') return `On day ${dom} of every month ${at}`;
  return `By the clock: ${cron}`;
}

const over = (j) => ['done', 'failed', 'cancelled'].includes(j.status) && !j.cron;
function wordsOf(job) {
  const bits = [job.cron ? whenWords(job.cron) : job.status === 'queued' && job.runAt ? big(when(job.runAt)) : ''];
  if (job.running || job.status === 'running') { const { done, total, note } = job.progress ?? {}; bits.push(`working now${total ? `: ${done} of ${total}` : ''}${note ? `, ${note}` : ''}`); }
  else if (job.status === 'paused') bits.push('switched off');
  else if (job.status === 'failed') bits.push(`did not work: ${job.lastError ?? 'no reason given'}`);
  else if (job.lastRunAt) bits.push(`last ${when(job.lastRunAt)}`);
  return big(bits.filter(Boolean).join(', '));
}

function Row({ job, onChanged, onGone }) {
  const [runs, setRuns] = useState(null); const act = (work) => work.then(onChanged, (e) => { toast(e.message); onChanged(); });
  const history = () => getJob(job.id).then((d) => setRuns(d.runs ?? []), (e) => toast(e.message));
  const busy = job.running || job.status === 'running';
  return <>
    <div className="line" data-testid="job-row">
      <Icon name={job.type === 'reminder' ? 'clock' : 'bolt'} />
      <div><b style={{ wordBreak: 'break-word' }}>{job.title || TYPE_NAMES[job.type]}</b><small data-testid="job-status">{wordsOf(job)}</small></div>
      <MenuButton icon="more" label={`More for ${job.title || TYPE_NAMES[job.type]}`}>{(close) => <>
        {!busy && <Item icon="play" onClick={() => { close(); act(jobAction(job.id, 'run-now')); }}>Do it now</Item>}
        <Item icon="clock" onClick={() => { close(); if (runs) setRuns(null); else history(); }}>{runs ? 'Hide when it ran' : 'When did it run?'}</Item>
        <Item icon="bin" danger onClick={() => { close(); onGone(job); }}>Delete</Item></>}</MenuButton>
      {!over(job) && <Switch on={job.status !== 'paused'} label={`${job.title || TYPE_NAMES[job.type]} on or off`} onChange={(on) => act(jobAction(job.id, on ? 'resume' : 'pause'))} />}
    </div>
    {runs && <p className="empty" data-testid="job-history">{runs.length ? runs.slice(0, 8).map((r) => `${big(when(r.startedAt))}: ${r.status === 'done' ? 'worked' : r.status}${r.error ? ` (${r.error})` : ''}`).join(' · ') : 'It has not run yet.'}</p>}
  </>;
}

const local = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
function NewReminder({ onDone }) {
  const [text, setText] = useState(''); const [at, setAt] = useState(() => local(Date.now() + 600000)); const [repeat, setRepeat] = useState('once'); const [say, setSay] = useState(''); const [busy, setBusy] = useState(false);
  const add = async (e) => {
    e.preventDefault(); const t = new Date(at); if (Number.isNaN(t.getTime())) { setSay('Please pick a day and a time.'); return; }
    const cron = repeat === 'once' ? undefined : `${t.getMinutes()} ${t.getHours()} * * ${repeat === 'daily' ? '*' : '1-5'}`;
    setBusy(true); setSay('');
    try { await createJob({ type: 'reminder', payload: { text: text.trim() }, ...(cron ? { cron } : { runAt: t.toISOString() }) }); onDone(true); } catch (err) { setSay(err.message); setBusy(false); }
  };
  return (
    <form className="form" onSubmit={add}>
      <input className="txt wide" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Remind me to …" aria-label="What to remind you of" autoFocus />
      <input className="txt" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="When" />
      <select className="txt" value={repeat} onChange={(e) => setRepeat(e.target.value)} aria-label="How often"><option value="once">Once</option><option value="daily">Every day</option><option value="weekdays">Monday to Friday</option></select>
      <button type="submit" className="btn go" disabled={busy || !text.trim()}>Add</button><button type="button" className="btn" onClick={() => onDone(false)}>Cancel</button>
      {say && <p role="alert" className="empty">{say}</p>}
    </form>
  );
}

export default function Routines({ run, onRun }) {
  const [jobs, setJobs] = useState(null); const [polling, setPolling] = useState(true); const [problem, setProblem] = useState(''); const [adding, setAdding] = useState(false); const [old, setOld] = useState(false); const [gone, setGone] = useState([]);
  const load = useCallback(() => listJobs().then((d) => { setJobs(d.jobs); setPolling(d.polling); setProblem(''); }, (e) => { setJobs((j) => j ?? []); setProblem(e.message); }), []);
  useEffect(() => { load(); }, [load]);
  const busy = jobs?.some((j) => j.running || j.status === 'running'); useEffect(() => { const t = setInterval(load, busy ? 2000 : 10000); return () => clearInterval(t); }, [busy, load]);
  if (run) return <div className="stage"><div className="page"><button type="button" className="btn" onClick={() => onRun(null)}><Icon name="back" />All routines</button><RunTimeline runId={run} onChanged={load} /></div></div>;
  const remove = (job) => { setGone((g) => [...g, job.id]); const back = () => setGone((g) => g.filter((id) => id !== job.id)); toast(`“${job.title || TYPE_NAMES[job.type]}” is deleted.`, { undo: back, after: () => deleteJob(job.id).then(load, (e) => toast(e.message)).then(back) }); };
  const all = (jobs ?? []).filter((j) => !gone.includes(j.id)); const now = all.filter((j) => !over(j)); const past = all.filter(over);
  return (
    <div className="stage"><div className="page">
      <h1>Routines</h1><p className="lead">Things Jarvis does by himself. Say “remind me” or “every morning” in a chat to add one.</p>
      {adding ? <NewReminder onDone={(made) => { setAdding(false); if (made) load(); }} /> : <button type="button" className="btn go" onClick={() => setAdding(true)}><Icon name="plus" />New reminder</button>}
      {!polling && jobs && <p className="empty">The clock for routines is switched off in this copy of Jarvis, so nothing here starts by itself.</p>}
      {problem && <p role="alert" className="empty">{problem}</p>}
      {now.map((j) => <Row key={j.id} job={j} onChanged={load} onGone={remove} />)}
      {jobs && !now.length && !problem && <p className="empty">Nothing planned.</p>}
      {past.length > 0 && <><button type="button" className="btn fold" aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide' : 'Show'} what is finished ({past.length})</button>{old && past.slice(0, 50).map((j) => <Row key={j.id} job={j} onChanged={load} onGone={remove} />)}</>}
    </div></div>
  );
}
