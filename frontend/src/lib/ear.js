// Part 5: the ear of the desktop app (desktop/src/lib/ear.mjs) as the page sees it: its switches, and what it hears after the word "Jarvis".
// Without the app there is no ear: `has` stays false and the page works as before.
import { createStore } from './store.js';
import { desktopBridge } from './desktop.js';
import { toast } from '../look/parts.jsx';

// wake: wakes up at "Jarvis" | muted | after: keeps listening after an answer | on: the microphone is open | problem: '' | 'no-model' | 'no-microphone' | 'blocked' | 'stopped'
export const ear = createStore({ has: false, wake: false, muted: false, after: true, on: false, problem: '' });
export const useEar = ear.use;

const take = (s) => { if (s) ear.set({ has: true, wake: s.wake === true, muted: s.muted === true, after: s.after !== false, on: s.on === true, problem: s.problem || '' }); };
let listener = null; // the one chat field on the page
export const onEar = (f) => { listener = f; return () => { if (listener === f) listener = null; }; };

export const order = (word) => { if (ear.get().has) desktopBridge()?.earOrder?.(word); };
export const changeEar = async (patch) => { take(await desktopBridge()?.changeEar?.(patch)); return ear.get(); };
// Muted means muted, also for the buttons of the page. The click on "Unmute" is the real click the app asks for.
export function mutedNow() {
  if (!ear.get().muted) return false;
  toast('The microphone is muted.', { label: 'Unmute', undo: () => changeEar({ muted: false }) });
  return true;
}

let begun = false;
export function startEar() {
  const d = desktopBridge();
  if (begun || !d?.earState) return;
  begun = true;
  d.onEar((e) => { if (e?.type === 'set') take(e); listener?.(e ?? {}); });
  d.earState().then(take).catch(() => {});
}
