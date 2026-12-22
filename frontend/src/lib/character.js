// MASTER I 1B.12: his character: the level, the greeting, and single lines for things the page itself says.
import { useSyncExternalStore } from 'react';
import { readApiError } from './apiError.js';

let state = { data: null, problem: '' };
const listeners = new Set();
const set = (next) => { state = { ...state, ...next }; for (const l of listeners) l(); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useCharacter = () => useSyncExternalStore(subscribe, () => state);

async function ask(options) {
  try {
    const res = await fetch('/api/settings/character', options);
    if (!res.ok) throw new Error((await readApiError(res)).message);
    set({ data: await res.json(), problem: '' });
  } catch (err) { set({ problem: `${options ? 'Not saved' : 'His character could not be read'}: ${err.message}` }); }
}
export const loadCharacter = () => ask();
export const saveCharacter = (body) => ask({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const read = async (url, fallback) => { try { const res = await fetch(url); return res.ok ? await res.json() : fallback; } catch { return fallback; } };
// -> { hi: 'Good morning, Sam', line: 'Up already? Should I call someone?' }
export const greeting = () => read('/api/greeting', { hi: 'Hello', line: '' });
// one line behind a sentence the page says; '' in a serious chat or at Serious
export const lineFor = async (event, chatId = '') => (await read(`/api/character/line?event=${event}&chatId=${encodeURIComponent(chatId)}`, { line: '' })).line;
