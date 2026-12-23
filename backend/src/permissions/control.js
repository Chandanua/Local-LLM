// MASTER I, I2 (2.1, 2.2, 2.5): what he set in Control. One row of the settings table, read again for every decision, so a change is true at once, also for a job
// that is running. The page, a tool or a brain cannot call apply(): only the desktop app can, after a real click (change-code.js). Stop is open to all.
import path from 'node:path';
import { ASK, DIALS, LINES, levelsOf, topLevel } from './switches.js';

export const HOUR_MS = 3600_000;
const IDS = Object.keys(LINES);
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const okLevel = (id, level) => Object.hasOwn(LINES, id) && Number.isInteger(level) && level >= 0 && level <= topLevel(id);
const okLevels = (levels) => plain(levels) && IDS.every((id) => okLevel(id, levels[id])) && Object.keys(levels).length === IDS.length;
const cleanFolder = (folder) => (typeof folder === 'string' && folder.length < 1000 && path.win32.isAbsolute(folder) && /^[a-z]:[\\/]/i.test(folder) ? path.win32.resolve(folder).replace(/(?<!:)\\+$/, '') : null);
const holds = (parent, child) => { const [p, c] = [parent.toLowerCase(), child.toLowerCase()]; return c === p || c.startsWith(p.endsWith('\\') ? p : `${p}\\`); };
const only = (change, keys) => Object.keys(change).length === keys.length && keys.every((k) => Object.hasOwn(change, k));

// get() -> the stored value or undefined; set(value) stores it. now() in ms.
export function createControl({ get, set, now = () => Date.now(), log = console }) {
  const listeners = new Set();
  let warned = false;
  const START = () => ({ levels: levelsOf('free'), until: null, back: null, folders: {}, shown: [] });
  const ASK_ALL = () => ({ ...START(), levels: Object.fromEntries(IDS.map((id) => [id, ASK])) });

  function read() {
    const raw = get();
    if (raw === undefined || raw === null) return START();
    const { folders } = raw;
    const good = plain(raw) && plain(folders) && okLevels(raw.levels) && (raw.until == null || (Number.isFinite(raw.until) && okLevels(raw.back)))
      && Object.entries(folders).every(([f, l]) => cleanFolder(f) && plain(l) && Object.entries(l).every(([id, v]) => okLevel(id, v)));
    if (!good) { // nobody knows what he had set: ask before everything until he sets it again
      if (!warned) { warned = true; log.warn?.('[control] the saved setting cannot be read: everything is asked until it is set again'); }
      return ASK_ALL();
    }
    const state = { levels: { ...raw.levels }, until: raw.until ?? null, back: raw.until == null ? null : { ...raw.back }, folders, shown: Array.isArray(raw.shown) ? raw.shown.filter(cleanFolder) : [] };
    // the free hour is over (or the clock was set back): what counted before counts again, whoever asks first
    if (state.until !== null && (now() >= state.until || state.until - now() > HOUR_MS)) return { ...state, levels: state.back, until: null, back: null };
    return state;
  }
  const dialOf = (levels) => DIALS.find((d) => { const s = levelsOf(d); return IDS.every((id) => s[id] === levels[id]); }) ?? 'own';
  const view = () => {
    const s = read();
    return { dial: dialOf(s.levels), levels: s.levels, until: s.until, folders: Object.entries(s.folders).map(([folder, levels]) => ({ folder, levels })), shown: s.shown };
  };
  const save = (state) => { set(state); warned = false; const v = view(); for (const l of listeners) { try { l(v); } catch (err) { log.warn?.(`[control] ${err.message}`); } } return { ok: true, view: v }; };
  const no = (reason) => ({ ok: false, reason });
  const folderKey = (state, folder) => Object.keys(state.folders).find((f) => f.toLowerCase() === folder.toLowerCase()) ?? folder;

  // The level that counts now. folder: where the job works; the strictest of the switch and every folder setting above it wins.
  function level(id, { folder } = {}) {
    if (!Object.hasOwn(LINES, String(id))) return ASK;
    const state = read();
    const at = cleanFolder(folder);
    const own = at ? Object.entries(state.folders).filter(([f, l]) => Object.hasOwn(l, id) && holds(f, at)).map(([, l]) => l[id]) : [];
    return Math.min(state.levels[id], ...own, topLevel(id));
  }

  return {
    view,
    level,
    onChange(listener) { listeners.add(listener); return () => listeners.delete(listener); },

    // One change he made in Control: { dial } | { id, level } | { hour: true|false } | { folder, id, level (null takes it away) } | { project, show: false }.
    apply(change) {
      if (!plain(change)) return no('not a change');
      const state = read();
      if (only(change, ['dial'])) {
        if (!DIALS.includes(change.dial)) return no('there is no such setting');
        return save({ ...state, levels: levelsOf(change.dial), until: null, back: null });
      }
      if (only(change, ['id', 'level'])) {
        if (!okLevel(change.id, change.level)) return no(Object.hasOwn(LINES, String(change.id)) ? 'this line does not go that far' : 'there is no such switch');
        const put = (levels) => ({ ...levels, [change.id]: change.level });
        return save({ ...state, levels: put(state.levels), back: state.back && put(state.back) });
      }
      if (only(change, ['hour'])) {
        if (change.hour === true) return save({ ...state, back: state.back ?? state.levels, levels: levelsOf('free'), until: now() + HOUR_MS });
        if (change.hour === false) return save({ ...state, levels: state.back ?? state.levels, until: null, back: null });
        return no('not a change');
      }
      if (only(change, ['folder', 'id', 'level'])) {
        const folder = cleanFolder(change.folder);
        if (!folder) return no('not a folder on this PC');
        if (change.level !== null && !okLevel(change.id, change.level)) return no('this line does not go that far');
        const key = folderKey(state, folder);
        const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k));
        const levels = { ...without(state.folders[key] ?? {}, change.id), ...(change.level === null ? {} : { [change.id]: change.level }) };
        const folders = without(state.folders, key);
        return save({ ...state, folders: Object.keys(levels).length ? { ...folders, [key]: levels } : folders });
      }
      if (only(change, ['project', 'show'])) {
        const project = cleanFolder(change.project);
        if (!project || change.show !== false) return no('a yes for a project comes from the question only');
        return save({ ...state, shown: state.shown.filter((p) => p.toLowerCase() !== project.toLowerCase()) });
      }
      return no('not a change');
    },

    // "Stop everything now": the strictest setting, at once.
    stop: () => save({ ...read(), levels: levelsOf('tight'), until: null, back: null }),

    // "Show StayNet's files to the big brain?": his yes on the card counts for this project until he takes it back in Control.
    // A Never (for all projects, or for this folder) and a switched-off big brain count before any earlier yes.
    shown(project) { const at = cleanFolder(project); return Boolean(at) && level('cfile', { folder: at }) > 0 && level('cloud', { folder: at }) > 0 && read().shown.some((p) => holds(p, at)); },
    show(project) { const at = cleanFolder(project); const s = read(); return at ? save({ ...s, shown: [...s.shown.filter((p) => p.toLowerCase() !== at.toLowerCase()), at] }) : no('not a folder on this PC'); },
  };
}
