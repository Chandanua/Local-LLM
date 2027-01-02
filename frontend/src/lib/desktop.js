/* global URLSearchParams */
// P5.4: how the desktop shell (Electron) talks to the page. The shell never runs page code with data in it: it only sets a short
// address hash made of ids it has checked, and fires two fixed events. This file reads the hash, strictly.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VIEWS = new Set(['chat', 'projects', 'library', 'lectures', 'routines', 'jobs', 'skills', 'control', 'memory', 'settings']);

// The quick-ask window is the same page with ?quick=1: no sidebar, no tabs, a fresh chat each time it opens.
export const isQuick = (search = window.location.search) => new URLSearchParams(search).has('quick');

// "#chat=<uuid>" | "#view=jobs&run=<uuid>" | "#view=settings" | "#voice=1"  ->  { chat?, view?, run?, voice? }  (empty object when nothing fits)
export function parseHash(hash) {
  const out = {};
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const chat = params.get('chat');
  if (chat && UUID.test(chat)) out.chat = chat.toLowerCase();
  const view = params.get('view') === 'runs' ? 'jobs' : params.get('view'); // (an older desktop app)
  if (view && VIEWS.has(view)) out.view = view;
  const run = params.get('run');
  if (run && UUID.test(run)) out.run = run.toLowerCase();
  if (params.get('voice') === '1') out.voice = true;
  return out;
}

// The desktop bridge (preload) when running inside the app, else null.
export const desktopBridge = () => (typeof window !== 'undefined' && window.desktop && typeof window.desktop.notify === 'function' ? window.desktop : null);
