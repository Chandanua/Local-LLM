// Part 5: "Jarvis" wakes him with the window closed (docs/design/voice.md). Three parts, each knows only what it needs:
//   the microphone page (src/ear, its own session: no address, no token), the ear process (backend/src/voice/ear-worker.mjs: no port, no file), and the chat page, which leads the talk.
// This file joins them and keeps the switches. Muted, or the word switched off, or the PC locked: the page and the process are closed, so Windows shows the microphone as free.
import fs from 'node:fs';

export const START = { wake: true, muted: false, after: true, level: 0 }; // level: how willing the ear is ("Teach Jarvis my voice": 0 for everybody, 1, 2)
const fits = (k, v) => (k === 'level' ? [0, 1, 2].includes(v) : typeof v === 'boolean');
const KEYS = Object.keys(START);
const clean = (saved) => Object.fromEntries(KEYS.map((k) => [k, fits(k, saved?.[k]) ? saved[k] : START[k]]));
export const ORDERS = ['here', 'go', 'hold', 'strict', 'normal'];
const FAR = 1048576; // sound the ear has not taken yet: more than this and it is thrown away

export const frame = (kind, body) => { const head = Buffer.alloc(5); head.writeUInt32LE(body.length, 0); head[4] = kind; return Buffer.concat([head, body]); };

// other programs that have the microphone open now, out of Windows' own list (`reg query ... /s /v LastUsedTimeStop`): 0x0 = still open
export function usesMic(text, own = '') {
  const mine = own.replaceAll('\\', '#').toLowerCase();
  const list = [];
  let key = '';
  for (const line of String(text).split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) key = line.trim().split('\\').pop();
    else if (/LastUsedTimeStop\s+REG_QWORD\s+0x0\s*$/.test(line) && key.toLowerCase() !== mine) list.push(key.split('#').pop());
  }
  return list;
}

// deps: electron { BrowserWindow, ipcMain, powerMonitor }; openProcess(level) -> child process or null (no model); tell(event) -> the chat page; light(on, { call }) -> the light round the screen;
//       inCall() -> Promise<boolean>; changed() -> the tray menu
export function createEarControl({ electron, file, preload, url, openProcess, tell, light = () => {}, inCall = async () => false, changed = () => {}, log = () => {}, now = Date.now, answerMs = 5000, quietMs = 180000 }) {
  const { BrowserWindow, ipcMain, powerMonitor } = electron;
  let set = START;
  try { set = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* first start */ }
  let locked = false;
  let over = false;
  let child = null;
  let win = null;
  let problem = ''; // '' | no-model | no-microphone | blocked | stopped
  let on = false; // the microphone is open and the ear listens
  let mode = 'wait'; // wait | talk | held
  let timer = null;
  const falls = [];

  const state = () => ({ ...set, on, problem: set.wake && !set.muted ? problem : '' });
  const say = () => { tell({ type: 'set', ...state() }); changed(); };
  const word = (w) => { if (child?.stdin.writable) child.stdin.write(frame(1, Buffer.from(w))); };
  const watch = (ms) => { clearTimeout(timer); timer = ms ? setTimeout(() => { log('ear: the page did not answer, waiting for the name again'); end(); }, ms) : null; };
  const back = () => { mode = 'wait'; watch(0); light(false); word('go'); };
  const end = () => { if (mode === 'talk') tell({ type: 'end' }); back(); };

  function close() {
    const was = on || child || win;
    on = false;
    const c = child; child = null;
    const w = win; win = null;
    if (w && !w.isDestroyed()) w.destroy(); // the microphone is free from here on
    if (c) { c.removeAllListeners(); c.on('error', () => {}); c.stdin.on('error', () => {}); c.stdin.end(); setTimeout(() => c.kill(), 2000).unref?.(); }
    if (mode === 'talk') tell({ type: 'end' });
    mode = 'wait';
    watch(0);
    light(false);
    return Boolean(was);
  }

  async function heard(e) {
    if (e.type === 'ready') { openPage(); return; }
    if (e.type === 'error') { problem = e.error; log(`ear: ${e.error}`); close(); say(); return; }
    if (e.type === 'wake') {
      if (mode !== 'wait') return;
      mode = 'talk';
      light(true, { call: false }); // at once; the rest may take a moment
      watch(answerMs);
      tell({ type: 'wake' });
      if (await inCall().catch(() => false) && mode === 'talk') { light(true, { call: true }); tell({ type: 'call' }); }
      return;
    }
    if (mode !== 'talk') return;
    if (e.type === 'said') tell({ type: 'said', audio: new Uint8Array(Buffer.from(String(e.audio), 'base64')) });
    else if (e.type === 'start' || e.type === 'nothing') tell({ type: e.type });
  }

  function openPage() {
    if (win || over) return;
    win = new BrowserWindow({ show: false, width: 200, height: 200, skipTaskbar: true, focusable: false, title: 'Jarvis listens',
      webPreferences: { preload, partition: 'ear', contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, devTools: false, backgroundThrottling: false } });
    const w = win;
    w.webContents.on('render-process-gone', () => { if (win === w) fell('the microphone page stopped'); });
    w.loadURL(url).catch((err) => { if (win === w) fell(`the microphone page: ${err.message}`); });
  }

  function fell(why) { // started again, but not for ever
    log(`ear: ${why}`);
    close();
    const at = now();
    falls.push(at);
    while (falls.length && at - falls[0] > 600000) falls.shift();
    if (falls.length > 3) { problem = 'stopped'; say(); return; }
    say();
    setTimeout(sync, 2000 * falls.length);
  }

  function sync() {
    if (over) return;
    if (!set.wake || set.muted || locked) { if (close()) say(); return; }
    if (child) return;
    const c = openProcess(set.level);
    if (!c) { problem = 'no-model'; say(); return; }
    child = c;
    problem = '';
    let rest = '';
    c.stdout.setEncoding('utf8');
    c.stdout.on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      for (const line of lines) { let e = null; try { e = JSON.parse(line); } catch { /* not ours */ } if (e && child === c) heard(e); }
    });
    c.stdin.on('error', () => {});
    c.on('error', (err) => { if (child === c) fell(err.message); });
    c.on('exit', (code) => { if (child === c) fell(`the ear ended (${code})`); });
  }

  ipcMain.on('ear:sound', (event, piece) => {
    if (!win || event.sender !== win.webContents || !child?.stdin.writable || child.stdin.writableLength > FAR) return;
    child.stdin.write(frame(0, Buffer.from(piece)));
  });
  ipcMain.on('ear:state', (event, s) => {
    if (!win || event.sender !== win.webContents) return;
    on = s === 'on';
    problem = on ? '' : s;
    if (!on && mode === 'talk') end();
    log(`ear: ${s}`);
    say();
  });
  const lock = (yes) => () => { locked = yes; sync(); };
  const hears = { 'lock-screen': lock(true), 'unlock-screen': lock(false) };
  for (const [name, f] of Object.entries(hears)) powerMonitor.on(name, f);
  sync();

  return {
    get: state,
    change(patch) {
      const next = { ...set };
      for (const k of KEYS) if (fits(k, patch?.[k])) next[k] = patch[k];
      if (KEYS.every((k) => next[k] === set[k])) return state();
      if (next.wake !== set.wake || next.muted !== set.muted) { falls.length = 0; problem = ''; }
      const other = next.level !== set.level;
      set = next;
      if (other) close(); // the word model reads its level when it starts
      try { fs.writeFileSync(file, JSON.stringify(set)); } catch (err) { log(`ear: ${err.message}`); }
      sync();
      say();
      return state();
    },
    order(o) { // from the chat page
      if (!ORDERS.includes(o)) return;
      if (o === 'here') { if (mode === 'talk') watch(quietMs); } // it leads the talk; every sign of life counts
      else if (o === 'go') { if (mode !== 'wait') back(); }
      else if (o === 'hold') { if (mode === 'talk') light(false); mode = 'held'; watch(0); word('hold'); }
      else if (mode === 'talk') word(o);
    },
    pageGone() { if (mode !== 'wait') back(); },
    again: say,
    stop() {
      over = true;
      for (const [name, f] of Object.entries(hears)) powerMonitor.removeListener?.(name, f);
      close();
    },
  };
}
