// P5.5 card item 3: the monitor job (every 5 minutes). Each check has a state; the person is told when the state CHANGES, not on every run:
//   disk        free space of a drive below 10 GB  (alert) / back above it (ok)
//   ollama      down | model spilled to the CPU | ok
//   jobs        scheduled jobs that failed on their last run (the set of failing jobs is the state)
//   folder      a watched folder received new files (each batch is a change)
// The last state of every check is in the monitor_state table, so a restart of the backend does not repeat a message either.
import fs from 'node:fs';
import path from 'node:path';

export const MIN_FREE_GB = 10;
const GB = 1024 ** 3;

export function createMonitors({
  store, notify, diskRoots = ['C:\\'], watchFolders = [], ollama, jobs, now = () => Date.now(), statfs = fs.statfsSync, exists = fs.existsSync, readdir = fs.readdirSync, stat = fs.statSync,
  minFreeGb = MIN_FREE_GB, log = console,
}) {
  const iso = (ms) => new Date(ms).toISOString();

  // ---- checks: each -> [{ key, state, detail, title, body }]. state 'ok' | something else = a problem.
  function diskChecks() {
    const out = [];
    for (const root of diskRoots) {
      if (!exists(root)) continue;
      try {
        const s = statfs(root);
        const freeGb = (Number(s.bavail) * Number(s.bsize)) / GB;
        const low = freeGb < minFreeGb;
        out.push({
          key: `disk:${root}`, state: low ? 'low' : 'ok', detail: `${freeGb.toFixed(1)} GB free`,
          title: low ? `Disk ${root.slice(0, 2)} is almost full` : `Disk ${root.slice(0, 2)} has space again`,
          body: `${freeGb.toFixed(1)} GB free on ${root.slice(0, 2)} (the limit is ${minFreeGb} GB).`,
        });
      } catch (err) { log.warn?.(`[monitor] disk ${root}: ${err.message}`); }
    }
    return out;
  }

  async function ollamaChecks() {
    let state = 'ok';
    let detail = 'answering';
    try {
      const v = await ollama.version({ signal: AbortSignal.timeout(5000) });
      if (!v.ok) throw new Error(`HTTP ${v.status}`);
      const ps = await ollama.ps({ signal: AbortSignal.timeout(5000) });
      const models = ps.ok ? ((await ps.json().catch(() => null))?.models ?? []) : [];
      const spilled = models.find((m) => m.size > 0 && m.size_vram < m.size * 0.99);
      if (spilled) { state = 'cpu'; detail = `${spilled.name} is ${Math.round((1 - spilled.size_vram / spilled.size) * 100)}% on the CPU`; }
    } catch (err) {
      state = 'down'; detail = `no answer (${err?.cause?.code || err?.name || 'error'})`;
    }
    const text = { ok: ['Ollama is fine again', 'Ollama answers and the model is on the GPU.'], down: ['Ollama is not answering', `Ollama does not answer: ${detail}. Docker Desktop may be stopped.`], cpu: ['The model runs on the CPU', `${detail}. Answers will be slow; close other programs that use the GPU.`] }[state];
    return [{ key: 'ollama', state, detail, title: text[0], body: text[1] }];
  }

  function jobChecks() {
    const failing = jobs.list().filter((j) => j.lastError && (j.status === 'failed' || j.cron) && !['briefing', 'monitor'].includes(j.type));
    const ids = failing.map((j) => j.id).sort().join(',');
    const names = failing.slice(0, 3).map((j) => `${j.title}: ${String(j.lastError).slice(0, 80)}`).join('; ');
    return [{
      key: 'jobs', state: failing.length ? `failing:${ids}` : 'ok', detail: names,
      title: failing.length ? `${failing.length} scheduled ${failing.length === 1 ? 'job is' : 'jobs are'} failing` : 'No scheduled job is failing now',
      body: failing.length ? names : 'The jobs that failed before ran fine the last time.',
    }];
  }

  // New files since the last check. The first check only sets the starting point.
  function folderChecks() {
    const out = [];
    for (const dir of watchFolders) {
      if (!exists(dir)) continue;
      const key = `folder:${dir}`;
      const prev = store.get('SELECT detail FROM monitor_state WHERE key = ?', key);
      const since = prev ? Number(prev.detail) : now();
      let fresh = [];
      try {
        fresh = readdir(dir).filter((name) => { try { const s = stat(path.join(dir, name)); return s.isFile() && s.mtimeMs > since; } catch { return false; } });
      } catch (err) { log.warn?.(`[monitor] folder ${dir}: ${err.message}`); continue; }
      out.push({ key, state: fresh.length ? `new:${fresh.length}:${fresh.sort()[0]}` : 'ok', detail: String(now()), keepDetail: true, always: fresh.length > 0,
        title: `${fresh.length} new ${fresh.length === 1 ? 'file' : 'files'} in ${path.basename(dir) || dir}`, body: fresh.slice(0, 5).join(', ') });
    }
    return out;
  }

  // One pass. -> { checked, notified: [key], states: { key: state } }
  async function run() {
    const results = [...diskChecks(), ...(await ollamaChecks()), ...jobChecks(), ...folderChecks()];
    const notified = [];
    const states = {};
    const t = iso(now());
    for (const r of results) {
      const prev = store.get('SELECT state FROM monitor_state WHERE key = ?', r.key);
      states[r.key] = r.state;
      const changed = prev ? prev.state !== r.state : r.state !== 'ok'; // the first look at a healthy check says nothing
      const speak = changed && !(r.key.startsWith('folder:') && r.state === 'ok'); // a folder going back to "no new files" is not news
      store.run(`INSERT INTO monitor_state (key, state, detail, changed_at, checked_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET state = excluded.state, detail = excluded.detail, changed_at = CASE WHEN monitor_state.state = excluded.state THEN monitor_state.changed_at ELSE excluded.changed_at END, checked_at = excluded.checked_at`,
      r.key, r.state, r.keepDetail ? r.detail : r.detail ?? null, t, t);
      if (speak) {
        await notify({ title: r.title, body: r.body, source: 'monitor' });
        notified.push(r.key);
      }
    }
    return { checked: results.length, notified, states };
  }

  return { run, diskChecks, ollamaChecks, jobChecks, folderChecks };
}
