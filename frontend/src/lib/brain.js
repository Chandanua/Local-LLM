// MASTER I 1B: who thinks. One shared copy of /api/settings/brain for the dot in the message box, the Settings page and the one question.
import { useSyncExternalStore } from 'react';
import { readApiError } from './apiError.js';

let state = { data: null, problem: '' };
const listeners = new Set();
const set = (next) => { state = { ...state, ...next }; for (const l of listeners) l(); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useBrain = () => useSyncExternalStore(subscribe, () => state);

export async function loadBrain() {
  try {
    const res = await fetch('/api/settings/brain');
    if (!res.ok) throw new Error((await readApiError(res)).message);
    set({ data: await res.json(), problem: '' });
  } catch (err) { set({ problem: `The brain settings could not be read: ${err.message}` }); }
}

// body: { mode } | { cloud } | { off }. -> true when it was saved
export async function saveBrain(body) {
  try {
    const res = await fetch('/api/settings/brain', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await readApiError(res)).message);
    set({ data: await res.json(), problem: '' });
    return true;
  } catch (err) { set({ problem: `Not saved: ${err.message}` }); return false; }
}
