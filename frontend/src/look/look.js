// The look of the page: kept by the backend (so the desktop app, the small window and the page share it), remembered here only to paint at once.
import { useSyncExternalStore } from 'react';
import { readApiError } from '../lib/apiError.js';
import { LOOK, inkOn, readable } from './options.js';

const KEPT = 'jarvis.look'; const root = document.documentElement;
const fromPage = () => { try { return { ...LOOK, ...JSON.parse(localStorage.getItem(KEPT) || '{}') }; } catch { return LOOK; } };
let look = fromPage(); const heard = new Set();
const calmScreen = window.matchMedia('(prefers-reduced-motion: reduce)');

export const getLook = () => look;
export const useLook = () => useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, getLook);
export const calm = () => look.motion === 'Off' || calmScreen.matches;
export const token = (name) => window.getComputedStyle(root).getPropertyValue(name).trim();

export function paint() {
  const { skin, acc, own, font, density, motion, round, size, width, side } = look; const s = root.style;
  Object.assign(root.dataset, { skin, acc, font, density, motion });
  for (const [k, v] of Object.entries({ '--round': round, '--size': size, '--width': `${width}px`, '--side-w': `${side}px` })) s.setProperty(k, v);
  s.removeProperty('--acc'); s.removeProperty('--on');
  if (own) { const c = readable(own, token('--main')); s.setProperty('--acc', c); s.setProperty('--on', inkOn(c)); }
  window.desktop?.titleColours?.({ back: token('--main'), ink: token('--ink') }); // Windows' own three buttons follow the page
  window.dispatchEvent(new Event('jarvis:painted'));
}
function take(next) { look = { ...LOOK, ...next }; try { localStorage.setItem(KEPT, JSON.stringify(look)); } catch { /* a full store only costs the instant paint */ } paint(); for (const f of heard) f(); }

// what the backend says counts; an old answer never overwrites a newer wish
let asked = 0;
export async function loadLook() { const mine = asked; try { const r = await fetch('/api/settings/look'); if (r.ok) { const next = await r.json(); if (mine === asked) take(next); } } catch { /* the remembered look stays */ } }
export const takeLook = (whole) => { if (whole && typeof whole === 'object') { asked += 1; take(whole); } };

// A change shows at once and is saved behind it; if it is refused, the page goes back and says why. Sliders send only their last place.
let waiting = null; let timer = 0;
async function send() {
  const patch = waiting; waiting = null; timer = 0; asked += 1; const mine = asked;
  try {
    const r = await fetch('/api/settings/look', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    if (!r.ok) throw new Error((await readApiError(r)).message);
    const next = await r.json(); if (mine === asked && !waiting) take(next);
  } catch (e) { window.dispatchEvent(new CustomEvent('jarvis:toast', { detail: { text: `Not saved: ${e.message}` } })); asked += 1; await loadLook(); }
}
export function changeLook(patch) { waiting = { ...waiting, ...patch }; take({ ...look, ...patch }); clearTimeout(timer); timer = setTimeout(send, 220); }
export const resetLook = () => { clearTimeout(timer); take({ ...LOOK, looks: look.looks }); waiting = { reset: true }; return send(); };
window.addEventListener('pagehide', () => { if (waiting) fetch('/api/settings/look', { method: 'PUT', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(waiting) }).catch(() => {}); });

// A new theme opens as a circle from the place he clicked.
export function changeSkin(patch, ev) {
  const go = () => changeLook(patch);
  if (!document.startViewTransition || calm()) return go();
  const x = ev?.clientX || window.innerWidth / 2; const y = ev?.clientY || window.innerHeight / 2; const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  document.startViewTransition(go).ready.then(() => root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}

window.addEventListener('jarvis:look', () => loadLook()); // Kit's own menu changed something
// the quick window and the app window are two pages: a change in one is seen in the other
window.addEventListener('storage', (e) => { if (e.key === KEPT) { look = fromPage(); paint(); for (const f of heard) f(); } });
paint();
