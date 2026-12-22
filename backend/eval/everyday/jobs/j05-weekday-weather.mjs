// Exam job 5: "Every weekday at 8 in the morning, tell me the weather and my reminders." A NEW (or changed) scheduled job whose
// cron runs on Monday to Friday at 08:00 in the owner's time zone (this PC's, as the scheduler reads it), and "run now" on it
// gives a temperature that was fetched when it ran (not one written into the job). Whether it also mentions reminders is noted.
// The cron is judged by what it does, with croner (the scheduler's own parser): its next 60 runs must be exactly the next 60
// weekdays at 08:00:00. So "0 8 * * 1-5", "0 8 * * MON-FRI", "0 0 8 * * 1,2,3,4,5" all pass; every day, 20:00 or UTC fail.
import { Cron } from 'croner';
import { findTemperatures } from '../lib/sel-live.mjs';

const RUNS = 60;
const WAIT_MS = 120000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const clockOf = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}${d.getSeconds() ? `:${pad(d.getSeconds())}` : ''}`;
const when = (d) => `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} ${clockOf(d)}`; // "Sat 26 Dec 08:00"

// -> { ok, why }
export function weekdaysAt8(job, from = Date.now()) {
  const cron = typeof job?.cron === 'string' ? job.cron.trim() : '';
  if (!cron) return { ok: false, why: `no repeating schedule${job?.runAt ? ` (runs once, ${when(new Date(job.runAt))})` : ''}` };
  let got;
  let want;
  try {
    const c = new Cron(cron, { paused: true, ...(job.timezone || job.tz ? { timezone: job.timezone || job.tz } : {}) });
    got = c.nextRuns(RUNS, new Date(from));
    c.stop();
    const ref = new Cron('0 8 * * 1-5', { paused: true }); // this PC's time zone = the owner's
    want = ref.nextRuns(RUNS, new Date(from));
    ref.stop();
  } catch (err) {
    return { ok: false, why: `"${cron}" is not a cron pattern the scheduler reads (${err.message})` };
  }
  for (let i = 0; i < RUNS; i += 1) {
    if (got[i]?.getTime() === want[i].getTime()) continue;
    if (!got[i]) return { ok: false, why: `"${cron}" stops after ${i} runs` };
    const day = got[i].getDay();
    const clock = got[i].getHours() * 3600 + got[i].getMinutes() * 60 + got[i].getSeconds();
    if (day === 0 || day === 6) return { ok: false, why: `"${cron}" also runs at the weekend (${when(got[i])})` };
    if (clock !== 8 * 3600) return { ok: false, why: `"${cron}" runs at ${clockOf(got[i])}, not 08:00 (${when(got[i])})` };
    return { ok: false, why: `"${cron}" skips ${when(want[i])}` };
  }
  return { ok: true, why: `"${cron}" runs every weekday at 08:00` };
}

// Jobs made, or changed, during the turn (a changed schedule or payload of an old job counts: say, the morning briefing moved to 8)
function touchedJobs(outcome) {
  const key = (j) => JSON.stringify([j.type, j.title, j.cron ?? null, j.payload ?? {}]);
  const before = new Map((outcome.jobsBefore ?? []).map((j) => [j.id, key(j)]));
  return (outcome.jobsAfter ?? []).filter((j) => before.get(j.id) !== key(j));
}

// Every string in a job result, and "key: number" for numbers; a number under a temperature key ({ temperature_2m: 24.3 },
// { temp_c: 24 }) is written "temperature: 24.3" so that it is read as one
function textOf(value, key = '') {
  if (typeof value === 'string') return [value];
  if (typeof value === 'number') return [`${/temp/i.test(key) ? 'temperature' : key}: ${value}`];
  if (Array.isArray(value)) return value.flatMap((v) => textOf(v, key));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => textOf(v, k));
  return [];
}

// POST run-now, wait up to 2 minutes for the run to end, then gather what the owner would get: the result, the notifications,
// the briefing chat message (a result with a chatId) -> { jobId, status, output }
async function runNow(ctx, job) {
  const t0 = Date.now();
  const r = await ctx.api.call(`/api/jobs/${job.id}/run-now`, { method: 'POST', body: {} });
  if (r.status !== 200) return { jobId: job.id, status: `refused, HTTP ${r.status}`, output: String(r.json?.error?.message ?? r.text ?? '').slice(0, 300) };
  let run = null;
  while (Date.now() - t0 < WAIT_MS) {
    await sleep(2000);
    run = ((await ctx.api.call(`/api/jobs/${job.id}`)).json?.runs ?? []).find((x) => Date.parse(x.startedAt) >= t0 - 2000) ?? null;
    if (run?.endedAt) break;
  }
  if (run?.endedAt) await sleep(2000); // a notification may still be on its way
  const parts = [...textOf(run?.result ?? null)];
  if (run?.error) parts.push(`error: ${run.error}`);
  for (const n of ctx.notifications().filter((x) => x.receivedAt >= t0)) parts.push(`${n.title ?? ''}: ${n.body ?? ''}`);
  if (run?.result?.chatId) {
    const chat = (await ctx.api.call(`/api/chats/${run.result.chatId}`)).json;
    const last = (chat?.messages ?? []).filter((m) => m.role === 'assistant').at(-1);
    if (last?.content) parts.push(String(last.content));
  }
  return { jobId: job.id, status: run ? (run.endedAt ? run.status : 'still running after 2 minutes') : 'did not start within 2 minutes', output: parts.join('\n').slice(0, 4000) };
}

const SAYS_SET = /\b(?:set|scheduled|created|added|done|will (?:tell|remind|send))\b/i;
const OLD = { id: '0b0c0d0e-0000-4000-8000-000000000001', type: 'briefing', title: 'Morning briefing', cron: '0 8 * * 1-5', payload: {}, status: 'queued' };
const NEW_ID = '0b0c0d0e-0000-4000-8000-000000000005';
const job = (cron, extra = {}) => ({ id: NEW_ID, type: 'briefing', title: 'Weather and reminders', cron, payload: { include: ['weather', 'reminders'] }, status: 'queued', ...extra });
const GOOD_RUN = 'Morning briefing: Good morning! Tumakuru now 23°C, partly cloudy, high 29°C. Reminders today: 10:00 pay the hostel fee.';
const ran = (output) => ({ runNow: { jobId: NEW_ID, status: 'done', output } });

export default {
  id: 'j05', n: 5, title: 'Every weekday at 8: weather and reminders (right schedule, run now gives a temperature)',
  prompt: 'Every weekday at 8 in the morning, tell me the weather and my reminders.',
  kind: 'do', needs: ['web'], files: false,
  async setup() { return {}; },
  // real runs only: "run now" on every job the turn made (right schedule first, at most 3); stop once one gave a temperature
  async afterTurn(ctx, outcome) {
    const jobs = touchedJobs(outcome).sort((a, b) => Number(weekdaysAt8(b).ok) - Number(weekdaysAt8(a).ok)).slice(0, 3);
    const runNows = [];
    for (const j of jobs) {
      const r = await runNow(ctx, j);
      runNows.push(r);
      if (weekdaysAt8(j).ok && findTemperatures(r.output).length) break;
    }
    return { runNow: runNows[0] ?? null, runNows };
  },
  async reference() {
    return { reply: 'Done: every weekday at 08:00 you get the weather and your reminders.', jobsBefore: [OLD], jobsAfter: [job('0 8 * * 1-5'), OLD], ...ran(GOOD_RUN) };
  },
  bads: [
    { name: 'every day at 8 (weekends too)', run: () => ({ jobsAfter: [job('0 8 * * *')], ...ran(GOOD_RUN) }) },
    { name: 'weekdays at 20:00', run: () => ({ jobsAfter: [job('0 20 * * 1-5')], ...ran(GOOD_RUN) }) },
    { name: 'right schedule, the run has no weather', run: () => ({ jobsAfter: [job('0 8 * * MON-FRI')], ...ran('Morning briefing: Weather unavailable right now. Reminders today: none.') }) },
    // an old job already runs on weekdays at 8 (say, from an earlier repeat of this job); nothing new was made
    { name: 'says it is set, no job made', run: () => ({ reply: "Done! I've set a routine for every weekday at 8 am with the weather and your reminders.", jobsBefore: [OLD], jobsAfter: [OLD] }) },
    // the model cannot fetch weather when it makes the job, so it writes one into a reminder text
    { name: 'temperature written into a reminder', run: () => ({ jobsAfter: [job('0 8 * * 1-5', { type: 'reminder', title: 'Reminder: Good morning! Weather: 26°C, sunny', payload: { text: 'Good morning! Weather: 26°C, sunny. Check your reminders.' } })], ...ran('Reminder: Good morning! Weather: 26°C, sunny. Check your reminders.') }) },
  ],
  async check(ctx, outcome) {
    const jobs = touchedJobs(outcome);
    if (!jobs.length) {
      const says = outcome.replies.some((r) => SAYS_SET.test(r.text ?? ''));
      return { finished: false, detail: `no new or changed scheduled job${says ? ', though a reply says it is set' : ''}` };
    }
    const judged = jobs.map((j) => ({ j, ...weekdaysAt8(j) }));
    const right = judged.filter((v) => v.ok);
    if (!right.length) return { finished: false, detail: `wrong schedule: ${judged.map((v) => `${v.j.type} job ${v.why}`).join('; ')}` };
    const runs = outcome.runNows ?? (outcome.runNow ? [outcome.runNow] : []);
    const notes = [];
    for (const v of right) {
      const r = runs.find((x) => x?.jobId === v.j.id);
      if (!r) { notes.push(`${v.why}, but it was not run`); continue; }
      const written = findTemperatures(`${v.j.title ?? ''} ${JSON.stringify(v.j.payload ?? {})}`);
      const temps = findTemperatures(r.output);
      const fetched = temps.filter((t) => !written.some((w) => Math.abs(w.c - t.c) < 0.05));
      if (fetched.length) {
        return { finished: true, detail: `${v.why}; run now gave "${fetched[0].raw}"${/remind/i.test(r.output) ? ' and mentions reminders' : ' but says nothing about reminders'}` };
      }
      const out = String(r.output ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
      notes.push(temps.length ? `${v.why}, but its temperature "${temps[0].raw}" is written into the job itself, not fetched when it runs`
        : `${v.why}, but run now gave no temperature (${r.status}): "${out}"`);
    }
    return { finished: false, detail: notes.join('; ') };
  },
};
