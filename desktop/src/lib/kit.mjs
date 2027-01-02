// MASTER I5: Kit on the desktop. One small see-through window that follows him; the page in it moves and draws him (frontend/src/kit), this file moves the window.
// Clicks beside him belong to the app behind: the window takes the mouse only while it is on him. No mouse hook: the cursor is read, often when it is near, seldom when it is far.
import fs from 'node:fs';
import { boxOf, cleanPlace, hidesFor, isMood, kitLook, ledgesOf, near, topMood } from './kitworld.mjs';
import { startWatch } from './kitwatch.mjs';

const SAYS = ['ready', 'place', 'over', 'hold', 'drag', 'stays', 'menu', 'click'];

// openMain(), openSettings(), saveLook(patch), popUp(menu, point) belong to main.mjs
export function createKitWindow({ electron: { BrowserWindow, Menu, screen, powerMonitor, ipcMain }, file, preload, url, log = () => {}, openMain, openSettings, saveLook, popUp, changed = () => {}, watch = startWatch }) {
  let raw = {}; let L = kitLook(raw); let win = null; let ready = false; let gone = false;
  let place = { x: 0, y: 0 }; let grab = null; let over = false; let ignoring = true; let shown = false; let locked = false;
  let seen = { full: null, wins: [] }; let stopWatch = null; let timer = null; let worldWas = ''; let mouseWas = ''; let mouseAt = 0; let awayAt = 0; let displayId = null;
  const moods = new Map();

  const send = (what, v) => { if (win && !win.isDestroyed() && ready) win.webContents.send(`kit:${what}`, v); };
  const mouse = () => { const p = screen.getCursorScreenPoint(); return { x: p.x, y: p.y, idle: powerMonitor.getSystemIdleTime() }; };

  // --- where he is
  const displayOf = () => screen.getAllDisplays().find((d) => d.id === displayId) ?? screen.getPrimaryDisplay();
  const areaOf = ({ x, y, width, height }) => ({ x0: x, x1: x + width, y0: y, y1: y + height });
  const inside = (p, a) => p.x >= a.x0 && p.x <= a.x1 && p.y >= a.y0 && p.y <= a.y1 + 1;
  const sendWorld = () => { const a = areaOf(displayOf().workArea); const w = { ...a, ledges: ledgesOf(seen.wins, a), busy: [] }; const now = JSON.stringify(w); if (now !== worldWas) { worldWas = now; send('world', w); } };
  const moveTo = (p) => { const b = boxOf(L.size); place = p; win.setBounds({ x: Math.round(p.x) - b.x, y: Math.round(p.y) - b.y, width: b.w, height: b.h }); };
  const ignore = (yes) => { if (yes === ignoring) return; ignoring = yes; win.setIgnoreMouseEvents(yes); };
  const show = () => {
    const should = ready && !locked && !hidesFor(seen.full, areaOf(displayOf().bounds));
    if (should === shown || !win) return;
    shown = should;
    if (shown) { win.showInactive(); win.setAlwaysOnTop(true, 'screen-saver'); } else { grab = null; over = false; ignore(true); win.hide(); }
    send('shown', shown); tick();
  };
  const go = (id) => { displayId = id; worldWas = ''; sendWorld(); send('enter', null); show(); };
  const screens = () => { if (!win) return; if (!screen.getAllDisplays().some((d) => d.id === displayId)) { go(screen.getPrimaryDisplay().id); return; } sendWorld(); if (!inside(place, areaOf(displayOf().workArea)) && !grab) send('enter', null); };

  // --- the mouse
  const follow = (m = mouse()) => {
    const d = screen.getDisplayNearestPoint(m); if (d.id !== displayId) { displayId = d.id; worldWas = ''; sendWorld(); } // carried to another screen: that one is his world now
    moveTo({ x: m.x + grab.x, y: m.y + grab.y }); send('mouse', m);
  };
  function tick() {
    clearTimeout(timer); timer = null; if (!win || !ready) return;
    let wait = 500;
    if (shown) {
      const m = mouse();
      if (grab) { follow(m); wait = 8; } else {
        const far = Math.hypot(m.x - place.x, m.y - (place.y - 45 * L.size)); const key = `${m.x},${m.y}`; const t = Date.now();
        if (key !== mouseWas ? far <= 600 || L.does === 'Follow' || t - mouseAt > 250 : t - mouseAt > 1000) { mouseWas = key; mouseAt = t; send('mouse', m); }
        ignore(!(over && near(m, place, L.size)));
        wait = far < 150 * Math.max(1, L.size) ? 16 : 50;
        // Follow: the mouse works on another screen for a second, so he goes there
        const there = L.does === 'Follow' && screen.getAllDisplays().length > 1 ? screen.getDisplayNearestPoint(m).id : displayId;
        if (there === displayId) awayAt = 0; else if (!awayAt) awayAt = t; else if (t - awayAt > 1000) { awayAt = 0; go(there); }
      }
    }
    timer = setTimeout(tick, wait);
  }

  // --- the place he keeps
  const saved = () => { try { return cleanPlace(JSON.parse(fs.readFileSync(file, 'utf8')).stay); } catch { return null; } };
  const keep = (p) => { const stay = cleanPlace(p); try { fs.writeFileSync(file, JSON.stringify({ stay })); } catch (e) { log(`Kit's place could not be kept: ${e.message}`); } };

  // --- the window
  const from = {
    ready() {
      if (ready) return;
      ready = true; worldWas = '';
      send('set', L); sendWorld(); send('mouse', mouse());
      const stay = L.does === 'Stay' ? saved() : null;
      if (stay && inside(stay, areaOf(displayOf().workArea))) send('place', stay);
      send('mood', topMood(moods.values())); show(); tick();
    },
    place(p) { const q = p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x, y: p.y } : null; if (!q || grab || Math.abs(q.x) > 50000 || Math.abs(q.y) > 50000) return; moveTo(q); },
    over(yes) { over = yes === true; if (!grab) ignore(!(over && near(mouse(), place, L.size))); },
    hold(p) {
      const b = boxOf(L.size);
      if (p && shown && p.x >= 0 && p.x <= b.w && p.y >= 0 && p.y <= b.h) { grab = { x: b.x - p.x, y: b.y - p.y }; ignore(false); follow(); tick(); return; }
      if (grab) { grab = null; show(); }
    },
    drag() { if (grab) follow(); },
    stays(p) { if (!p || cleanPlace(p)) keep(p); },
    menu() { if (shown && !grab) popUp(menu(), mouse()); },
    click() { if (topMood(moods.values()) === 'ask') openMain(); },
  };
  for (const what of SAYS) ipcMain.on(`kit:${what}`, (event, v) => { if (win && !win.isDestroyed() && event.sender === win.webContents) from[what](v); });

  function open() {
    const stay = L.does === 'Stay' ? saved() : null; const d = stay ? screen.getDisplayNearestPoint(stay) : screen.getPrimaryDisplay(); const b = boxOf(L.size);
    displayId = d.id; place = { x: d.workArea.x + d.workArea.width * 0.8, y: d.workArea.y + 120 }; ready = false; shown = false; over = false; ignoring = true; grab = null; mouseWas = '';
    const w = new BrowserWindow({
      x: Math.round(place.x) - b.x, y: Math.round(place.y) - b.y, width: b.w, height: b.h, title: 'Kit', show: false, transparent: true, frame: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false,
      resizable: false, minimizable: false, maximizable: false, fullscreenable: false, roundedCorners: false, thickFrame: false,
      webPreferences: { preload, partition: 'kit', contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false, backgroundThrottling: false },
    });
    win = w; w.setAlwaysOnTop(true, 'screen-saver'); w.setIgnoreMouseEvents(true);
    w.webContents.on('will-navigate', (e) => e.preventDefault()); w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.webContents.on('render-process-gone', (_e, why) => { log(`Kit's window stopped: ${why.reason}`); if (win === w && !gone) { close(); if (why.reason !== 'clean-exit') setTimeout(() => { if (L.on && !win && !gone) open(); }, 5000); } });
    w.on('closed', () => { if (win === w) { win = null; ready = false; } });
    stopWatch = watch({ log, see: ({ full, wins }) => { const dip = (r) => { const q = screen.screenToDipRect(null, { x: r.l, y: r.t, width: r.r - r.l, height: r.b - r.t }); return { l: q.x, t: q.y, r: q.x + q.width, b: q.y + q.height }; }; seen = { full: full && full !== true ? dip(full) : full, wins: wins.map((x) => ({ ...x, ...dip(x) })) }; if (win) { sendWorld(); show(); } } });
    w.loadURL(url).catch((e) => log(`Kit's window did not load: ${e.message}`));
  }
  function close() { clearTimeout(timer); timer = null; stopWatch?.(); stopWatch = null; seen = { full: null, wins: [] }; const w = win; win = null; ready = false; shown = false; if (w && !w.isDestroyed()) w.destroy(); }

  function look(next) {
    raw = { ...next }; const was = L; L = kitLook(raw); if (gone) return;
    if (!L.on) { if (win) close(); } else if (!win) open(); else if (ready) { send('set', L); if (was.size !== L.size) moveTo(place); }
    changed(L);
  }
  const change = (patch) => { look({ ...raw, ...patch }); saveLook(patch); };
  function menu() {
    const mode = (label, does) => ({ label, type: 'radio', checked: L.does === does, enabled: !L.still, click: () => change({ does }) });
    const tell = (label, what) => ({ label, click: () => send('tell', what) });
    const size = (by) => Math.round(Math.min(2, Math.max(0.6, L.size + by)) * 100) / 100;
    return Menu.buildFromTemplate([
      mode('Stay here', 'Stay'), mode('Follow my mouse', 'Follow'), mode('Run around freely', 'Roam'), { type: 'separator' },
      tell('Sit', 'sit'), tell('Sleep', 'sleep'), tell('Jump', 'jump'), { type: 'separator' },
      { label: 'Bigger', enabled: L.size < 2, click: () => change({ kitSize: size(0.15) }) }, { label: 'Smaller', enabled: L.size > 0.6, click: () => change({ kitSize: size(-0.15) }) }, { type: 'separator' },
      { label: 'Hide', click: () => change({ kit: false }) }, { label: 'All settings', click: () => openSettings() },
    ]);
  }

  const lock = (yes) => () => { locked = yes; if (win) show(); };
  powerMonitor.on('lock-screen', lock(true)); powerMonitor.on('unlock-screen', lock(false));
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, screens);

  return {
    look, change, isOn: () => L.on, call: () => send('tell', 'come'),
    // happy and bad are one moment; ask, listen and work last until the page says something else
    mood(page, m) { if (!isMood(m)) return; if (m === 'happy' || m === 'bad') { moods.delete(page); send('mood', topMood(moods.values())); send('mood', m); return; } const was = topMood(moods.values()); if (m) moods.set(page, m); else moods.delete(page); const now = topMood(moods.values()); if (now !== was) send('mood', now); },
    forget(page) { const was = topMood(moods.values()); moods.delete(page); const now = topMood(moods.values()); if (now !== was) send('mood', now); },
    stop() { gone = true; close(); },
  };
}
