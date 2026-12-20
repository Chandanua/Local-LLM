// P4.4 item 2: while the backend is up, a change inside an indexed workspace asks for an incremental pass, after
// 5 quiet seconds (a save, a git checkout or an npm install is a burst of events, not one). fs.watch recursive works
// on Windows. Changes in folders that are never indexed (node_modules, .git, build output) and in secret files are
// ignored here already, so they do not even wake the job queue.
import fs from 'node:fs';
import path from 'node:path';
import { relevantPath } from './scan.js';

const key = (dir) => path.resolve(dir).toLowerCase();

// onChange(workspace) is called once per burst. watch is fs.watch (tests pass a fake). skipUnder: folders whose
// changes never count (the app's own data folder, in case it sits inside a workspace).
export function createWorkspaceWatcher({ onChange, debounceMs = 5000, watch = fs.watch, skipUnder = [], log = console }) {
  const watchers = new Map(); // key -> { workspace, handle, timer }
  const skip = skipUnder.map((d) => key(d));

  function stop(workspace) {
    const w = watchers.get(key(workspace));
    if (!w) return false;
    clearTimeout(w.timer);
    try { w.handle.close(); } catch { /* already closed */ }
    watchers.delete(key(workspace));
    return true;
  }

  // -> true when the folder is now watched (also when it already was).
  function start(workspace) {
    const k = key(workspace);
    if (watchers.has(k)) return true;
    let handle;
    try {
      handle = watch(workspace, { recursive: true, persistent: false }, (event, filename) => {
        const name = filename ? String(filename) : '';
        if (name && !relevantPath(name)) return;
        if (name && skip.some((d) => key(path.join(workspace, name)).startsWith(`${d}${path.sep}`))) return;
        const w = watchers.get(k);
        if (!w) return;
        clearTimeout(w.timer);
        w.timer = setTimeout(() => {
          w.timer = null;
          try { onChange(workspace); } catch (err) { log.warn?.(`[workspace] change handler failed: ${err.message}`); }
        }, debounceMs);
        w.timer.unref?.();
      });
    } catch (err) {
      log.warn?.(`[workspace] cannot watch ${path.basename(workspace)}: ${err.message}`);
      return false;
    }
    handle.on?.('error', (err) => { log.warn?.(`[workspace] watcher for ${path.basename(workspace)} stopped: ${err.message}`); stop(workspace); });
    watchers.set(k, { workspace, handle, timer: null });
    return true;
  }

  const stopAll = () => { for (const w of [...watchers.values()]) stop(w.workspace); };
  return { start, stop, stopAll, watching: () => [...watchers.values()].map((w) => w.workspace) };
}
