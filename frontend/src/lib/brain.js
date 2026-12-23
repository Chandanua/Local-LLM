// MASTER I 1B: who thinks. One shared copy of /api/settings/brain for the dot in the message box, the Settings page and the one question.
import { useSyncExternalStore } from 'react';
import { readApiError } from './apiError.js';

let state = { data: null, problem: '' };
const listeners = new Set();
const set = (next) => { state = { ...state, ...next }; for (const l of listeners) l(); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useBrain = () => useSyncExternalStore(subscribe, () => state);

async function ask(url, method = 'GET', body) {
  const res = await fetch(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!res.ok) throw new Error((await readApiError(res)).message);
  return res.status === 204 ? null : res.json();
}
const service = (id, what = '') => `/api/brain/services/${encodeURIComponent(id)}${what}`;

export async function loadBrain() {
  try {
    const res = await fetch('/api/settings/brain');
    if (!res.ok) throw new Error((await readApiError(res)).message);
    set({ data: await res.json(), problem: '' });
  } catch (err) { set({ problem: `The brain settings could not be read: ${err.message}` }); }
}

// 1B.9, his connected services. body: { model, for, on, price }. -> true when it was saved
export async function patchService(id, body) {
  try { set({ data: await ask(service(id), 'PATCH', body), problem: '' }); return true; } catch (err) { set({ problem: `Not saved: ${err.message}` }); return false; }
}
export const serviceModels = async (id) => (await ask(service(id, '/models'))).models;
// one tiny call -> { ok, text, cost }
export async function testService(id) {
  const result = await ask(service(id, '/test'), 'POST');
  if (state.data) set({ data: { ...state.data, layer3: { ...state.data.layer3, money: result.money } } });
  return result;
}
export const brainProblem = () => state.problem;
// his Yes or No to an amount -> '' or what is wrong
export const answerMoney = (id, yes) => ask(`/api/brain/question/${encodeURIComponent(id)}`, 'POST', { yes }).then(() => '', (err) => err.message);

// 1B.8, homework: practise now (it stops when he asks something), and forget how one job is done
const change = async (url, method) => { try { set({ data: await ask(url, method), problem: '' }); } catch (err) { set({ problem: err.message }); } };
export const practiseNow = () => change('/api/brain/homework', 'POST');
export const writeExamples = () => change('/api/brain/examples', 'POST');
export const forgetRecipe = (id) => change(`/api/brain/recipes/${encodeURIComponent(id)}`, 'DELETE');

// body: { mode } | { cloud } | { off } | { first } | { limit } | { rate } | { homework }. -> true when it was saved
export async function saveBrain(body) {
  try {
    const res = await fetch('/api/settings/brain', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await readApiError(res)).message);
    set({ data: await res.json(), problem: '' });
    return true;
  } catch (err) { set({ problem: `Not saved: ${err.message}` }); return false; }
}
