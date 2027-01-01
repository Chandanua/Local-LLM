// A small shared value for the page: everything that reads it sees a change at once.
import { useSyncExternalStore } from 'react';
import { readApiError } from './apiError.js';

export function createStore(start) {
  let state = start; const heard = new Set();
  const subscribe = (f) => { heard.add(f); return () => heard.delete(f); }; const get = () => state;
  return { get, set: (next) => { state = { ...state, ...next }; for (const f of heard) f(); }, use: () => useSyncExternalStore(subscribe, get) };
}
// JSON in, JSON out; a refusal becomes an Error with the words of the backend
export async function call(url, method = 'GET', body = undefined, more = {}) {
  let res;
  try { res = await fetch(url, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), ...more }); } catch { throw new Error('Jarvis does not answer. Is he switched on?'); }
  if (!res.ok) throw new Error((await readApiError(res)).message);
  return res.status === 204 ? null : res.json();
}
