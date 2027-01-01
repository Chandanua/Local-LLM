// What Jarvis made for him, by job (4.7, 4.10): the chips under an answer and the panel beside the chat read the same list as the Library.
import { call, createStore } from './store.js';

const store = createStore({ made: null, shown: null, problem: '' }); // shown: the file the panel shows, { path, name, job }
export const useMade = store.use;
let going = null; const asked = new Set();
export function loadMade() {
  going ??= call('/api/library').then((d) => { store.set({ made: d.made, problem: '' }); }, (e) => { store.set({ problem: e.message }); }).finally(() => { going = null; });
  return going;
}
// An answer that is new since the last look at the list
export const needMade = (runId) => { if (!asked.has(runId)) { asked.add(runId); if (!store.get().made?.some((m) => m.id === runId)) loadMade(); } };
export const showMade = (file) => store.set({ shown: file });
export const openMade = (path, folder = false) => call('/api/library/open', 'POST', { path, folder });
export const undoMade = async (id) => { const r = await call(`/api/runs/${id}/undo`, 'POST', {}); await loadMade(); return r; };
