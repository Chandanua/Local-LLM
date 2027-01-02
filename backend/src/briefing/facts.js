// P5.5 card item 1: the facts a morning briefing is written from. Local sources only: the runs and jobs tables, pending approvals and facts, the
// git state of each workspace folder (fixed `git status` arguments, no shell), free disk space, Ollama's state, and what was held back overnight.
// Nothing here calls a model. renderFacts() turns the facts into the lines the prompt gets; fallbackBriefing() is the plain text used when the
// model is not available, so the briefing still arrives and still contains facts.
import { execFile as nodeExecFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { zonedParts, zonedToMs } from './when.js';

const DAY = 86400000;
const GB = 1024 ** 3;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// `git status -b --porcelain=v1` -> { branch, upstream, ahead, behind, uncommitted } | { error }. The folder must be one the app already trusts.
export function parseGitStatus(text) {
  const lines = String(text ?? '').split(/\r?\n/).filter(Boolean);
  const head = lines.shift() ?? '';
  const m = /^## (?:No commits yet on |Initial commit on )?([^.\s]+?)(?:\.\.\.(\S+))?(?: \[(.+)\])?$/.exec(head);
  if (!m) return { error: 'unreadable git status' };
  const ahead = Number(/ahead (\d+)/.exec(m[3] ?? '')?.[1] ?? 0);
  const behind = Number(/behind (\d+)/.exec(m[3] ?? '')?.[1] ?? 0);
  return { branch: m[1], upstream: m[2] ?? null, ahead, behind, uncommitted: lines.length };
}

export function gitState(dir, { execFile = nodeExecFile, timeoutMs = 8000 } = {}) {
  return new Promise((resolve) => {
    // a project can name a program that git starts by itself for "status" (core.fsmonitor)
    execFile('git', ['-c', 'core.fsmonitor=false', '-C', dir, 'status', '-b', '--porcelain=v1'], { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout) => {
      if (err) resolve({ error: clip(err.code === 'ENOENT' ? 'git is not installed' : err.message, 120) });
      else resolve(parseGitStatus(stdout));
    });
  });
}

// A folder the work box can write to: git of Windows reads its settings there and would start, outside the box, what they name. So no git there.
const real = (p) => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } };
function inBox(dir, boxed) {
  if (/^[\\/]{2}/.test(dir)) return true; // \\wsl.localhost\...
  if (!boxed) return false;
  const rel = path.relative(real(boxed), real(dir));
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

export async function gatherFacts({ now = Date.now(), tz = 'UTC', db, jobs, runs, listPendingFacts = () => [], workspaces = [], boxed = null, diskRoots = ['C:\\', 'D:\\', 'E:\\'], ollama, held = [], skills = [], git = gitState, statfs = fs.statfsSync, exists = fs.existsSync }) {
  const since = new Date(now - DAY).toISOString();
  const today = zonedParts(now, tz);
  const endOfToday = zonedToMs({ y: today.y, m: today.m, d: today.d, h: 23, mi: 59 }, tz);

  const runRows = db.all('SELECT id, goal, status FROM runs WHERE started_at >= ? ORDER BY started_at DESC LIMIT 12', since).map((r) => {
    const final = db.get("SELECT result_json FROM steps WHERE run_id = ? AND kind = 'final' ORDER BY id DESC LIMIT 1", r.id);
    let summary = null;
    try { summary = final ? JSON.parse(final.result_json)?.summary ?? null : null; } catch { /* no summary */ }
    return { goal: clip(r.goal, 100), status: r.status, summary: summary ? clip(summary, 140) : null };
  });

  const approvals = runs.pendingApprovals().map((a) => ({ tool: a.tool, question: a.question ?? null }));
  const reminders = jobs.list({ types: ['reminder'] })
    .filter((j) => j.status === 'queued' && j.runAt && Date.parse(j.runAt) > now && Date.parse(j.runAt) <= endOfToday)
    .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt))
    .map((j) => ({ text: clip(j.payload?.text, 120), at: j.runAt }));
  const failedJobs = jobs.list().filter((j) => j.lastError && (j.status === 'failed' || j.cron) && j.type !== 'briefing').slice(0, 6).map((j) => ({ title: clip(j.title, 80), error: clip(j.lastError, 120) }));

  const repos = [];
  for (const dir of workspaces) {
    if (inBox(dir, boxed)) continue; // his own project behind such a copy is what counts
    if (!exists(dir)) { repos.push({ name: dir, error: 'folder not found' }); continue; }
    repos.push({ name: dir.split(/[\\/]/).filter(Boolean).pop() ?? dir, ...(await git(dir)) });
  }

  const disks = [];
  for (const root of diskRoots) {
    if (!exists(root)) continue;
    try { const s = statfs(root); disks.push({ drive: root.slice(0, 2), freeGb: Math.round(((Number(s.bavail) * Number(s.bsize)) / GB) * 10) / 10 }); } catch { /* not readable */ }
  }

  let ollamaState = { up: false, model: null, onGpu: null };
  try {
    const v = await ollama.version({ signal: AbortSignal.timeout(5000) });
    if (v.ok) {
      ollamaState = { up: true, model: null, onGpu: null };
      const ps = await ollama.ps({ signal: AbortSignal.timeout(5000) });
      const m = ps.ok ? ((await ps.json().catch(() => null))?.models ?? [])[0] : null;
      if (m) ollamaState = { up: true, model: m.name, onGpu: m.size_vram >= m.size * 0.99 };
    }
  } catch { /* stays down */ }

  return {
    date: new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(new Date(now)),
    runs: runRows, approvals, reminders, pendingFacts: listPendingFacts().length, repos, disks, ollama: ollamaState, failedJobs,
    held: held.map((h) => ({ title: clip(h.title, 80), body: clip(h.body, 120), at: h.created_at })),
    // what he taught and Jarvis practised since yesterday (teach/night.js)
    practised: skills.filter((s) => s.night && now - s.night.at < DAY).map((s) => ({ title: clip(s.title, 80), right: s.night.right, tried: s.night.tried, better: Boolean(s.night.undo) })),
  };
}

const none = (list, fn, empty) => (list.length ? list.map(fn).join('\n') : empty);
const clock = (iso, tz) => { const p = zonedParts(Date.parse(iso), tz); return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };

const drilled = (f) => (f.practised?.length ? `Practised what he taught while he was away: ${f.practised.map((p) => `${p.title} ${p.right} of ${p.tried} right${p.better ? ' (the steps are better now)' : ''}`).join(', ')}` : null);

// The values for the placeholders of briefing.md (book 9.12), one short line per fact.
export function renderFacts(f, tz = 'UTC') {
  return {
    runs: none(f.runs, (r) => `- ${r.goal}: ${r.status}${r.summary ? ` (${r.summary})` : ''}`, 'none'),
    approvals: none(f.approvals, (a) => `- ${a.question ?? a.tool}`, 'none'),
    reminders: none(f.reminders, (r) => `- ${clock(r.at, tz)} ${r.text}`, 'none'),
    pending_facts: String(f.pendingFacts),
    workspaces: none(f.repos, (r) => (r.error ? `- ${r.name}: not readable (${r.error})` : `- ${r.name}: branch ${r.branch}, ${r.uncommitted} uncommitted ${r.uncommitted === 1 ? 'file' : 'files'}, ${r.ahead} unpushed ${r.ahead === 1 ? 'commit' : 'commits'}${r.behind ? `, ${r.behind} behind` : ''}`), 'no workspace is set up'),
    system: [
      f.disks.length ? `Free disk space: ${f.disks.map((d) => `${d.drive} ${d.freeGb} GB`).join(', ')}` : 'Free disk space: unknown',
      f.ollama.up ? `Ollama: running${f.ollama.model ? `, model ${f.ollama.model} is on the ${f.ollama.onGpu ? 'GPU' : 'CPU'}` : ', no model loaded'}` : 'Ollama: NOT running',
      drilled(f),
    ].filter(Boolean).join('\n'),
    failed_jobs: none(f.failedJobs, (j) => `- ${j.title}: ${j.error}`, 'none'),
    held: none(f.held, (h) => `- ${h.title}: ${h.body}`, 'none'),
  };
}

// The briefing without a model: the same facts, one line each, most important first. Used when the model does not answer.
export function fallbackBriefing(f, tz = 'UTC') {
  const lines = [];
  const warn = [];
  if (f.approvals.length) warn.push(`${f.approvals.length} ${f.approvals.length === 1 ? 'action waits' : 'actions wait'} for your OK`);
  if (f.failedJobs.length) warn.push(`${f.failedJobs.length} scheduled ${f.failedJobs.length === 1 ? 'job is' : 'jobs are'} failing`);
  if (!f.ollama.up) warn.push('Ollama is not running');
  const low = f.disks.filter((d) => d.freeGb < 10);
  if (low.length) warn.push(`${low.map((d) => d.drive).join(' and ')} almost full`);
  const first = warn.length ? warn.join('; ') : (f.reminders.length ? `${f.reminders.length} ${f.reminders.length === 1 ? 'reminder' : 'reminders'} today` : 'Nothing needs you right now');
  lines.push(`${first[0].toUpperCase()}${first.slice(1)}`.slice(0, 90));
  for (const a of f.approvals.slice(0, 3)) lines.push(`- Waiting for your OK: ${a.question ?? a.tool}`);
  for (const r of f.reminders.slice(0, 4)) lines.push(`- Reminder at ${clock(r.at, tz)}: ${r.text}`);
  for (const r of f.runs.slice(0, 3)) lines.push(`- Run "${r.goal}": ${r.status}`);
  for (const r of f.repos) if (!r.error && (r.uncommitted || r.ahead)) lines.push(`- ${r.name}: ${r.uncommitted} uncommitted ${r.uncommitted === 1 ? 'file' : 'files'}, ${r.ahead} unpushed ${r.ahead === 1 ? 'commit' : 'commits'} on ${r.branch}`);
  for (const j of f.failedJobs.slice(0, 3)) lines.push(`- Failing job ${j.title}: ${j.error}`);
  if (f.pendingFacts) lines.push(`- ${f.pendingFacts} ${f.pendingFacts === 1 ? 'fact is' : 'facts are'} waiting for you to confirm`);
  for (const h of f.held.slice(0, 4)) lines.push(`- Held overnight: ${h.title}`);
  if (f.practised?.length) lines.push(`- I practised while you were away: ${f.practised.slice(0, 3).map((p) => `${p.title}, ${p.right} of ${p.tried} right`).join('; ')}`);
  if (f.disks.length) lines.push(`- Free disk space: ${f.disks.map((d) => `${d.drive} ${d.freeGb} GB`).join(', ')}`);
  return lines.join('\n');
}
