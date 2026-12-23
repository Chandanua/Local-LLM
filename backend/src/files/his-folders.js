// MASTER I 3.5: the folders he chose or used: once per folder "Only read" or "Read and edit", pinned ones first, then the last used. Kept in the app's settings.
import path from 'node:path';

const MOST = 40;
const holds = (dir, p) => { const r = path.win32.relative(dir.toLowerCase(), p.toLowerCase()); return r === '' || (!r.startsWith('..') && !path.win32.isAbsolute(r)); };
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
// may: 'read' | 'edit' (he chose it) | null (a job found it by name)
export function createFolderList({ get, set, now = Date.now }) {
  const read = () => { const v = get(); return Array.isArray(v) ? v.filter((f) => f && typeof f.path === 'string' && [null, 'read', 'edit'].includes(f.may ?? null)) : []; };
  const save = (list) => set([...list.filter((f) => f.pinned || f.may), ...list.filter((f) => !f.pinned && !f.may).sort((a, b) => b.at - a.at)].slice(0, MOST));
  const put = (p, more) => { const list = read(); const old = list.find((f) => same(f.path, p)); save([{ may: null, pinned: false, ...old, path: p, at: now(), ...more }, ...list.filter((f) => f !== old)]); };
  return {
    list: () => read().sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at),
    has: (p) => read().some((f) => same(f.path, p)),
    mayEdit: (p) => read().some((f) => f.may === 'edit' && holds(f.path, p)),
    used: (p) => put(p, {}),
    choose: (p, may) => put(p, { may }),
    pin: (p, pinned) => { if (read().some((f) => same(f.path, p))) put(p, { pinned: pinned === true }); },
    forget: (p) => set(read().filter((f) => !same(f.path, p))),
  };
}
