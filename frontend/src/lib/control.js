// MASTER I, I2 (2.5): what the Control page shows, without React, so it can be tested alone.
export const DIALS = [['tight', 'Tight', 'Asks for almost everything'], ['balanced', 'Balanced', 'Works alone, asks for risky things'], ['free', 'Free', 'Asks only for the big things']];
export const NEVER = [
  ['Passwords and key files', 'He never sees them'], ['Banks and payments', 'You do those yourself'], ['Windows protection', 'Antivirus, firewall, admin rights and disks'],
  ['These rules', 'Only your click changes them, never Jarvis, a web page or a file'], ['The activity log', 'Everything he does stays listed'],
];
export const choices = (big) => (big ? ['Never', 'Ask me'] : ['Off', 'Ask', 'Free']);

// [[group, [{ id, name, note, big, level }]]] in the order of the backend
export function groupsOf(view) {
  const groups = new Map();
  for (const [id, l] of Object.entries(view?.lines ?? {})) groups.set(l.group, [...(groups.get(l.group) ?? []), { id, ...l, level: view.levels[id] }]);
  return [...groups];
}

// The small sign at the top: nothing while everything stands on Free, else the level, or how long the free hour still lasts.
export function chipText(view, now) {
  if (!view) return '';
  const left = view.until ? view.until - now : 0;
  if (left > 0) return `Free ${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
  if (view.dial === 'free') return '';
  return DIALS.find(([id]) => id === view.dial)?.[1] ?? 'Your own mix';
}

/** Ends every job, chat answer and spoken word at once. Gives the new state of Control, or null when the backend did not answer. */
export async function stopEverything() {
  window.dispatchEvent(new window.Event('jarvis:stop-everything')); // the voice stops at once
  try { const res = await fetch('/api/stop-everything', { method: 'POST' }); const control = res.ok ? (await res.json()).control : null; if (control) window.dispatchEvent(new window.CustomEvent('jarvis:control', { detail: control })); return control; } catch { return null; }
}
