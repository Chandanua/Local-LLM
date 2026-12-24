// MASTER I 3.2: what really happened, for checkReply. Read from the tool results of runs (the steps table) and then checked in the
// world: a file counts only while it exists and is not empty.
import fs from 'node:fs';
import path from 'node:path';

const parse = (json) => { try { return JSON.parse(json); } catch { return null; } };
const realFile = (p) => { try { const st = fs.statSync(p); return st.isFile() && st.size > 0; } catch { return false; } };

// run: { steps } from runs.get(id) -> proofs, plus saved: [{ name, path, place }] and workspace.
export function proofsOfRun(run) {
  const proofs = { opened: [], files: [], changed: [], looked: false, scheduled: 0, remembered: false, saved: [], downloaded: [], installed: [], back: [], took: [], given: [], sources: [], deleted: 0, pushed: 0, renamed: 0, windows: 0, movedTo: [] };
  const steps = run?.steps ?? [];
  const final = parse(steps.filter((s) => s.kind === 'final').at(-1)?.result_json) ?? {};
  for (const step of steps) {
    if (step.kind === 'sandbox') { const given = parse(step.result_json)?.given ?? []; proofs.given.push(...given); proofs.sources.push(...given.map((g) => g.name)); } // what he attached, as it was at the start
    if (step.kind !== 'tool') continue;
    const row = parse(step.result_json);
    if ((step.tool === 'change_file' || step.tool === 'offer_branch') && row?.truncated) { // a row of an older job that was cut: done, only the list is missing
      let folder = ''; try { folder = JSON.parse(/"folder":("(?:[^"\\]|\\.)*")/.exec(row.partial)?.[1] ?? '""'); } catch { /* cut there */ }
      proofs.back.push({ folder, done: [], both: [], failed: [], many: true }); continue;
    }
    if (step.tool === 'change_file' || step.tool === 'offer_branch') { proofs.back.push(row?.ok && row.result && !row.result.error ? row.result : { refused: row?.result?.error?.message ?? row?.result?.reason ?? String(row?.result?.error ?? 'it did not work'), said: row?.result?.error === 'denied by the user' ? 'no' : row?.result?.rule ?? null }); if (!row?.ok || row.result?.error) continue; }
    if (!row?.ok || !row.result || row.result.error) continue;
    const r = row.result;
    if (step.tool === 'use_app' && r.did) { proofs.windows += 1; if (r.sent) proofs.sent = true; }
    if (step.tool === 'send_message' && r.sent && r.seen) proofs.sent = true;
    if (step.tool === 'open_app' && r.opened === true) proofs.opened.push(r.name);
    else if (step.tool === 'open_path' && r.opened) proofs.opened.push(String(r.opened));
    else if (step.tool === 'save_to' && r.saved === true && realFile(r.path)) { if (!proofs.saved.some((s) => s.path === r.path)) proofs.saved.push({ name: r.name, path: r.path, place: r.place }); }
    else if (step.tool === 'download' && r.downloaded === true) { proofs.downloaded.push(r.name); if (r.place && realFile(r.path)) proofs.saved.push({ name: r.name, path: r.path, place: r.place }); }
    else if (step.tool === 'add_package' && r.added) proofs.installed.push(...r.added);
    else if (step.tool === 'work_on' && r.copied) { proofs.took.push(r.from); proofs.sources.push(...(r.files ?? [r.from]).map((f) => String(f).split(/[\\/]/).pop())); }
    else if (step.tool === 'tidy_folder' && r.moved > 0) proofs.movedTo.push(...Object.keys(r.into ?? {}).map((d) => path.join(r.folder, d)));
    else if (step.tool === 'rename_files' && r.renamed) proofs.renamed += r.renamed;
    else if (step.tool === 'delete_files' && r.deleted) proofs.deleted += r.deleted.length;
    else if (step.tool === 'delete_model' && r.deleted) proofs.deleted += 1;
    else if (step.tool === 'push_project' && r.pushed) { proofs.pushed += r.pushed; proofs.sent = true; }
    else if (step.tool === 'install_program' && r.installed) proofs.installed.push(r.installed, r.id);
    else if (step.tool === 'remove_program' && r.uninstalled) { proofs.installed.push(r.uninstalled, r.id); proofs.deleted += 1; }
    else if ((step.tool === 'change_windows' && r.changed) || (step.tool === 'set_level' && r.set) || (step.tool === 'power' && (r.planned || r.stopped || r.slept || r.locked))) proofs.windows += 1;
    else if (step.tool === 'screenshot') proofs.looked = true;
    else if (step.tool === 'memory_remember') proofs.remembered = true;
  }
  const work = (final.changedFiles ?? []).map((f) => (path.isAbsolute(f) || !final.workspace ? f : path.join(final.workspace, f))).filter(realFile);
  proofs.changed = work;
  proofs.renamed += proofs.back.flatMap((b) => b.done ?? []).filter((d) => d.kind === 'renamed').length;
  const brought = proofs.back.flatMap((b) => [...(b.done ?? []).map((d) => path.join(b.folder, d.rel)), ...(b.both ?? []).map((d) => path.join(b.folder, d.mine))]);
  proofs.files = [...proofs.saved.map((s) => s.path), ...work, ...brought];
  return { ...proofs, final };
}
