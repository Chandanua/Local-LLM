// Part 5: the light round the screen while he talks with Jarvis, and the capsule with the words when the main window is not in front.
// A see-through window over the whole screen that never takes a click or the keyboard. It is loaded once and kept hidden, so the light is there at once.
import { kitLook } from './kitworld.mjs';

const MODES = ['listen', 'think', 'speak'];
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
export const cleanWords = (w) => (w && typeof w === 'object' ? { mode: MODES.includes(w.mode) ? w.mode : 'listen', label: text(w.label, 80), heard: text(w.heard, 200), spoken: text(w.spoken, 400), bad: w.bad === true } : null);

const glowLook = (look) => { const { skin, acc, own, glow, speed, still } = kitLook(look); return { skin, acc, own: own ?? '', glow, speed, motion: still ? 'Off' : 'On' }; };

// deps: electron { BrowserWindow, screen, ipcMain }; inFront() -> true while the main window shows the words itself
export function createGlow({ electron, preload, url, inFront = () => false, log = () => {} }) {
  const { BrowserWindow, screen, ipcMain } = electron;
  let win = null; let ready = false; let over = false;
  let look = null; let words = null; // what the page says while it talks; null: no talk there
  let own = null; // what the desktop app itself says there (dictation): always with the capsule, also over the main window
  let early = false; // the ear heard the name; the page has not spoken yet
  let call = false; // he is in a call: light and capsule only
  let shown = false; let hide = null; let sent = '';

  const tell = (what, v) => { if (win && ready) win.webContents.send(`glow:${what}`, v); };
  function open() {
    if (win || over) return;
    const w = new BrowserWindow({ width: 400, height: 300, title: 'Jarvis', show: false, transparent: true, frame: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, enableLargerThanScreen: true,
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false, roundedCorners: false, thickFrame: false,
      webPreferences: { preload, partition: 'glow', contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false, devTools: false, backgroundThrottling: false } });
    win = w;
    w.setAlwaysOnTop(true, 'screen-saver'); w.setIgnoreMouseEvents(true);
    w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('render-process-gone', (_e, why) => { log(`the light stopped: ${why.reason}`); if (win === w) { close(); if (why.reason !== 'clean-exit') setTimeout(open, 5000).unref?.(); } });
    w.on('closed', () => { if (win === w) { win = null; ready = false; shown = false; } });
    w.loadURL(url).catch((e) => log(`the light did not load: ${e.message}`));
  }
  function close() { clearTimeout(hide); hide = null; const w = win; win = null; ready = false; shown = false; sent = ''; if (w && !w.isDestroyed()) w.destroy(); }

  function paint() {
    if (!win || !ready) return;
    const on = early || call || words !== null || own !== null;
    const state = { on, call, capsule: on && (own !== null || !inFront()), words: own ?? (call ? null : words) };
    const s = JSON.stringify(state);
    if (s !== sent) { sent = s; tell('state', state); }
    if (on) {
      clearTimeout(hide); hide = null;
      if (!shown) { shown = true; win.setBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds); win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); }
    } else if (shown && !hide) hide = setTimeout(() => { hide = null; shown = false; win?.hide(); }, 450); // it fades first
  }

  ipcMain.on('glow:ready', (event) => { if (!win || event.sender !== win.webContents) return; ready = true; sent = ''; if (look) tell('look', look); paint(); });
  open();

  return {
    look(next) { look = glowLook(next); tell('look', look); },
    light(on, more = {}) { early = on; call = on && more.call === true; paint(); }, // from the ear
    words(w) { words = cleanWords(w); if (words) early = false; paint(); }, // from the chat page
    say(w) { own = cleanWords(w); paint(); },
    again: paint, // the main window came to the front or went away
    stop() { over = true; close(); },
  };
}
