// MASTER I 3.2: what really happened, for checkReply. Read from the tool results of runs (the steps table) and then checked in the
// world: a file counts only while it exists and is not empty.
import fs from 'node:fs';
import path from 'node:path';

const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const realFile = (p) => { try { const st = fs.statSync(p); return st.isFile() && st.size > 0; } catch { return false; } };

// run: { steps } from runs.get(id) -> proofs, plus saved: [{ name, path, place }] and workspace.
export function proofsOfRun(run) {
  const proofs = { opened: [], files: [], changed: [], looked: false, scheduled: 0, remembered: false, saved: [], downloaded: [], installed: [] };
  const steps = run?.steps ?? [];
  const final = parse(steps.filter((s) => s.kind === 'final').at(-1)?.result_json) ?? {};
  for (const step of steps) {
    if (step.kind !== 'tool') continue;
    const row = parse(step.result_json);
    if (!row?.ok || !row.result || row.result.error) continue;
    const r = row.result;
    if (step.tool === 'open_app' && r.opened === true) proofs.opened.push(r.name);
    else if (step.tool === 'open_path' && r.opened) proofs.opened.push(String(r.opened));
    else if (step.tool === 'save_to' && r.saved === true && realFile(r.path)) proofs.saved.push({ name: r.name, path: r.path, place: r.place });
    else if (step.tool === 'download' && r.downloaded === true) { proofs.downloaded.push(r.name); if (r.place && realFile(r.path)) proofs.saved.push({ name: r.name, path: r.path, place: r.place }); }
    else if (step.tool === 'add_package' && r.added) proofs.installed.push(...r.added);
    else if (step.tool === 'screenshot') proofs.looked = true;
    else if (step.tool === 'memory_remember') proofs.remembered = true;
  }
  const work = (final.changedFiles ?? []).map((f) => (path.isAbsolute(f) || !final.workspace ? f : path.join(final.workspace, f))).filter(realFile);
  proofs.changed = work;
  proofs.files = [...proofs.saved.map((s) => s.path), ...work];
  return { ...proofs, final };
}
