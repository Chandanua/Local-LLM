// P5.4: the desktop shell. Tray, global hotkey, quick-ask window, native notifications, the backend as a child process.
//
// Security (book 8.4 / owner rules):
//  - The API token is read from the backend's .env here in the main process and used only here: to start/check the backend, to read
//    the notification stream, and to add the Authorization header to what the page asks of /api/ through the app:// protocol. The page
//    never sees it (it is in no file the page loads, no header the page sends, no answer the page gets) and the preload cannot reach it.
//  - Windows: contextIsolation on, nodeIntegration off, sandbox on, a preload with two functions, a strict Content-Security-Policy,
//    navigation and new windows locked to our own pages (web links go to the normal browser), only the microphone may be asked for.
//  - Start at login is OFF and changes only from the tray menu (the page cannot reach it).
//  - His keys for connected services (MASTER I 1B.9): typed into a window of their own (openKeyWindow), encrypted by Windows (lib/keys.mjs), used only by
//    the key door (lib/keydoor.mjs). The page may ask for that window and see the last 4 characters; neither it nor the backend ever gets a key.
import { app, BrowserWindow, Menu, Notification, Tray, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, net, powerMonitor, protocol, safeStorage, screen, session, shell } from 'electron';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createBackendManager, findNode } from './lib/backend.mjs';
import { ownBackend } from './lib/own-backend.mjs';
import { createConnector } from './lib/connect.mjs';
import { readBackendSettings } from './lib/env.mjs';
import { mimeOf, resolveStatic } from './lib/files.mjs';
import { ask, gone, holderOf, isNewer, madeAt, newerBeside, portFree, waitWord } from './lib/newest.mjs';
import { createKeyDoor } from './lib/keydoor.mjs';
import { createKeyStore } from './lib/keys.mjs';
import { createEarControl, usesMic } from './lib/ear.mjs';
import { createDictate, createDictatePage } from './lib/dictate.mjs';
import { createGlow } from './lib/glow.mjs';
import { createHands, keyCodes } from './lib/hands.mjs';
import { createSelected } from './lib/selected.mjs';
import { createKitWindow } from './lib/kit.mjs';
import { cleanNotification, createRateLimiter, hashFor } from './lib/notify.mjs';
import { CSP, FORWARD_METHODS, forwardHeaders, isApiPath, proxyTarget } from './lib/proxy.mjs';
import { allowPermission, isOwnUrl, safeExternalUrl, titleColours, validHotkey } from './lib/security.mjs';
import { loadSettings, saveSettings } from './lib/settings.mjs';
import { createSseParser } from './lib/sse.mjs';
import { DESKTOP_HEADER, cleanRequest, fitPng, orderDisplays, physicalSize, sourceFor } from './lib/capture.mjs';
import { createClickProof } from './lib/click.mjs';

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEV = process.argv.includes('--dev');
const DEV_URL = process.env.JARVIS_DEV_URL || 'http://localhost:5173';
const DEV_ORIGIN = DEV ? new URL(DEV_URL).origin : null;
const ICON = path.join(appDir, 'assets', 'icon.png');
const DEFAULT_HOTKEY = 'Alt+Space';
const FALLBACK_HOTKEY = 'Ctrl+Alt+Space';

if (process.env.JARVIS_USER_DATA) app.setPath('userData', process.env.JARVIS_USER_DATA); // tests: a separate settings folder and instance lock
if (process.platform === 'win32') app.setAppUserModelId('local.jarvis.desktop'); // Windows calls him Jarvis (start menu, taskbar, messages); without it Electron makes an entry "Electron" by itself
const readText = (f) => fs.readFileSync(f, 'utf8');
const MINE = app.isPackaged ? madeAt(process.resourcesPath, readText) : ''; // when this pack was made; '' when it runs from the project folder
const AFTER = '--after-another'; // started again after another Jarvis was closed: its backend may need a moment to leave the port
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

let token = null; // the API token; never leaves this file
let port = 3001;
let frontendRoot = null;
let win = null;
let quickWin = null;
let tray = null;
let activeHotkey = null;
let quitting = false;
let mainReady = false;
let started = false; // the backend answers and both windows exist; until then tray, hotkey and second launches only remember what was asked
let pendingOpen = null;
let startOpts = null;
const restarts = [];
let streamDown = false;
let quickShownAt = 0;
let connector = null; // his connected services (lib/connect.mjs)
let keyWin = null;
let kit = null; // Kit on the desktop (lib/kit.mjs)
let ear = null; // "Jarvis" wakes him (lib/ear.mjs)
let anywhere = null; // the keys that work in every app: { get(), change(name, key), heard(m), stop() }
let helpWin = null; let helpNow = null; let helpShownAt = 0;
let glow = null; // the light round the screen (lib/glow.mjs)
let pausedJobs = null; // ids of the jobs the tray's "Pause jobs" paused, so "Resume" touches only those
const pendingHashes = [];
const shownNotes = new Set();
const sseAbort = new AbortController();
const clicks = createClickProof();
const rate = createRateLimiter({ max: 5, windowMs: 10000 });

// --- log (userData/desktop.log, backend output in backend.log). Nothing secret is ever written: the token is not passed to log().
let logFile = null;
const log = (line) => {
  if (!logFile) return;
  try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`); } catch { /* the log is a convenience */ }
};
const backendLog = (line) => {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'backend.log'), `${line}\n`); } catch { /* same */ }
};

const killTree = (child) => {
  if (process.platform === 'win32' && child?.pid) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child?.kill();
};
const backend = createBackendManager({ spawn, kill: killTree, log: backendLog, onExit: (code) => backendDied(code) });

const pageUrl = (extra = '') => (DEV ? `${DEV_URL}/${extra}` : `app://jarvis/${extra}`);
const WEB_PREFS = {
  preload: path.join(appDir, 'src', 'preload.cjs'),
  contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
  allowRunningInsecureContent: false, spellcheck: false, webviewTag: false,
  autoplayPolicy: 'no-user-gesture-required', // he answers "Jarvis" aloud, also when nobody ever clicked in the window
};

// --- the app:// protocol: the built frontend, and /api/ passed on to the backend with the token added.
async function handleAppRequest(request) {
  const u = new URL(request.url);
  if (u.host !== 'jarvis') return new Response('Not found', { status: 404 });
  if (u.pathname === '/api' || u.pathname.startsWith('/api/')) return proxyToBackend(request, u);
  return serveStatic(u.pathname);
}

async function proxyToBackend(request, u) {
  if (!FORWARD_METHODS.has(request.method)) return new Response('Method not allowed', { status: 405 });
  if (!isApiPath(u.pathname)) return new Response('Not found', { status: 404 });
  const init = { method: request.method, headers: forwardHeaders(request.headers, token), signal: request.signal, redirect: 'manual', bypassCustomProtocolHandlers: true };
  if (request.method !== 'GET' && request.body) { init.body = request.body; init.duplex = 'half'; }
  try {
    const res = await net.fetch(proxyTarget(port, u.pathname, u.search), init);
    const headers = new Headers(res.headers);
    headers.set('x-content-type-options', 'nosniff'); // an answer of the backend is data, never a page or a script
    headers.delete('set-cookie');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  } catch (err) {
    if (request.signal?.aborted) return new Response(null, { status: 499 });
    return new Response(JSON.stringify({ error: { code: 'BACKEND_DOWN', message: 'The backend is not answering' } }), { status: 502, headers: { 'content-type': 'application/json' } });
  }
}

async function serveStatic(pathname) {
  let file = resolveStatic(frontendRoot, pathname);
  if (!file) return new Response('Bad path', { status: 400 });
  let stat = await fs.promises.stat(file).catch(() => null);
  if (!stat?.isFile()) {
    if (path.extname(pathname)) return new Response('Not found', { status: 404 });
    file = path.join(frontendRoot, 'index.html'); // a page address without a file ending: the app itself
    stat = await fs.promises.stat(file).catch(() => null);
    if (!stat?.isFile()) return new Response('The frontend is not built: run npm run build in frontend/', { status: 404 });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), {
    status: 200,
    headers: { 'content-type': mimeOf(file), 'content-length': String(stat.size), 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' },
  });
}

// --- windows
const TITLE_HEIGHT = 55; // the page's top row is 56 with its line
function makeWindow(options) {
  const w = new BrowserWindow({ icon: ICON, backgroundColor: '#000000', show: false, autoHideMenuBar: true, ...options, webPreferences: WEB_PREFS });
  return w;
}

function createMainWindow() {
  // no bar of Windows' own: the page's top row moves the window, Windows draws its three buttons (with the snap choices) in the colours of the page
  win = makeWindow({ width: 1280, height: 860, minWidth: 720, minHeight: 520, title: 'Jarvis', titleBarStyle: 'hidden', titleBarOverlay: { color: '#151618', symbolColor: '#ececea', height: TITLE_HEIGHT } });
  win.once('ready-to-show', () => win.show());
  win.webContents.on('input-event', (_event, input) => clicks.input(input));
  win.webContents.on('did-finish-load', () => {
    mainReady = true;
    while (pendingHashes.length) setHash(pendingHashes.shift());
  });
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } }); // closing the window leaves the tray icon and the hotkey running
  win.loadURL(pageUrl());
}

// Sets the address hash the page understands. `hash` comes from hashFor(), which only builds it from checked ids and fixed words.
function setHash(hash) {
  win.webContents.executeJavaScript(`location.hash = ${JSON.stringify(String(hash))}`).catch(() => {});
}
function showMain(hash = null) {
  if (!started) { pendingOpen ??= 'main'; return; }
  if (!win || win.isDestroyed()) createMainWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (hash) { if (mainReady) setHash(hash); else pendingHashes.push(hash); }
}

function createQuickWindow() {
  quickWin = makeWindow({ width: 640, height: 480, minWidth: 420, minHeight: 300, frame: false, alwaysOnTop: true, skipTaskbar: true, resizable: true, title: 'Jarvis quick ask' });
  quickWin.setAlwaysOnTop(true, 'floating');
  quickWin.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); quickWin.hide(); }
  });
  quickWin.on('blur', () => { if (Date.now() - quickShownAt > 600) quickWin.hide(); }); // click elsewhere = away (not in the first moments: focus can arrive late)
  quickWin.on('close', (e) => { if (!quitting) { e.preventDefault(); quickWin.hide(); } });
  quickWin.loadURL(pageUrl('?quick=1'));
}

function toggleQuick() {
  if (!started) { pendingOpen = 'quick'; return; }
  if (!quickWin || quickWin.isDestroyed()) createQuickWindow();
  if (quickWin.isVisible() && quickWin.isFocused()) { quickWin.hide(); return; }
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { x, y, width, height } = display.workArea;
  const [w, h] = quickWin.getSize();
  quickWin.setPosition(Math.round(x + (width - w) / 2), Math.round(y + height * 0.18));
  quickShownAt = Date.now();
  quickWin.show();
  quickWin.focus();
  // a fixed command, no data in it: the page starts a fresh chat and focuses the composer
  quickWin.webContents.executeJavaScript("window.dispatchEvent(new Event('jarvis:quick-open'))").catch(() => {});
}

// --- 1B.9: the key window. Its own page in its own session, kept in memory only: three files of ours, no /api/, no network, no developer tools, and no
// picture of the screen shows it, not even one that Jarvis takes himself.
const KEY_PAGE = 'app://keys/';
const KEY_FILES = new Set(['index.html', 'keys.js', 'keys.css']);
const KEY_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function installKeySession() {
  const ses = session.fromPartition('keys');
  ses.protocol.handle('app', async (request) => {
    const u = new URL(request.url);
    const name = u.pathname === '/' ? 'index.html' : u.pathname.slice(1);
    if (u.host !== 'keys' || request.method !== 'GET' || !KEY_FILES.has(name)) return new Response('Not found', { status: 404 });
    const headers = { 'content-type': mimeOf(name), 'content-security-policy': KEY_CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
    return new Response(await fs.promises.readFile(path.join(appDir, 'src', 'keys', name)), { headers });
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(KEY_PAGE) }));
}

// --- part 4: Kit on the desktop. Its page lives in its own session too: one page and its drawings, no /api/, no network, no token.
// The light round the screen (part 5) is the same kind of page: name = kit | glow.
const KIT_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function installDrawnSession(name) {
  const ses = session.fromPartition(name);
  ses.protocol.handle('app', async (request) => {
    const u = new URL(request.url);
    const file = u.host === name && request.method === 'GET' && (u.pathname === `/${name}.html` || u.pathname.startsWith('/assets/')) ? resolveStatic(frontendRoot, u.pathname) : null;
    const data = file ? await fs.promises.readFile(file).catch(() => null) : null;
    if (!data) return new Response('Not found', { status: 404 });
    return new Response(data, { headers: { 'content-type': mimeOf(file), 'content-security-policy': KIT_CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
  });
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(`app://${name}/`) }));
}
// Kit wears the look of the page (theme, fur, name, size); the backend says when it changes.
async function readLook() { const look = await backendApi('GET', '/api/settings/look').catch((err) => { log(`look: ${err.message}`); return null; }); if (look) { kit?.look(look); glow?.look(look); } }
async function saveLook(patch) {
  const done = await backendApi('PUT', '/api/settings/look', patch).catch((err) => { log(`look: ${err.message}`); return null; });
  if (done) for (const w of [win, quickWin, helpWin]) if (w && !w.isDestroyed()) w.webContents.executeJavaScript("window.dispatchEvent(new Event('jarvis:look'))").catch(() => {});
}
function startKit() {
  if (!fs.existsSync(path.join(frontendRoot, 'kit.html'))) { log('kit: no kit.html in the built frontend'); return; }
  kit = createKitWindow({ electron: { BrowserWindow, Menu, screen, powerMonitor, ipcMain }, file: path.join(app.getPath('userData'), 'kit.json'), preload: path.join(appDir, 'src', 'kit-preload.cjs'), url: 'app://kit/kit.html', log,
    openMain: () => showMain(), openSettings: () => showMain('#view=settings'), saveLook, popUp: (menu, point) => tray.popUpContextMenu(menu, point), changed: () => buildTrayMenu() });
}

// --- part 5: "Jarvis" wakes him with the window closed. The microphone page has a session of its own: three files, no address, and the only page here that may open the microphone by itself.
const EAR_PAGE = 'app://ear/';
const EAR_FILES = new Set(['ear.html', 'ear.js', 'worklet.js']);
const EAR_CSP = "default-src 'none'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function installEarSession() {
  const ses = session.fromPartition('ear');
  ses.protocol.handle('app', async (request) => {
    const u = new URL(request.url);
    const name = u.pathname.slice(1);
    if (u.host !== 'ear' || request.method !== 'GET' || !EAR_FILES.has(name)) return new Response('Not found', { status: 404 });
    return new Response(await fs.promises.readFile(path.join(appDir, 'src', 'ear', name)), { headers: { 'content-type': mimeOf(name), 'content-security-policy': EAR_CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
  });
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => callback(permission === 'media' && String(details?.requestingUrl ?? '').startsWith(EAR_PAGE) && (details.mediaTypes ?? []).every((t) => t === 'audio')));
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => permission === 'media' && String(details?.requestingUrl ?? origin).startsWith(EAR_PAGE) && details?.mediaType !== 'video');
  ses.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith(EAR_PAGE) }));
}
const MIC_LIST = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
const inCall = () => new Promise((done) => { execFile('reg', ['query', MIC_LIST, '/s', '/v', 'LastUsedTimeStop'], { windowsHide: true, timeout: 3000 }, (err, out) => done(!err && usesMic(out, process.execPath).length > 0)); }); // only reads
const mainInFront = () => Boolean(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isFocused());
function startEar() {
  if (fs.existsSync(path.join(frontendRoot, 'glow.html'))) glow = createGlow({ electron: { BrowserWindow, screen, ipcMain }, preload: path.join(appDir, 'src', 'glow-preload.cjs'), url: 'app://glow/glow.html', inFront: mainInFront, log });
  for (const e of ['focus', 'blur', 'show', 'hide', 'minimize', 'restore']) win.on(e, () => glow?.again());
  // a test app (its own settings folder) never opens the real microphone by itself: it names the folder of the word model, or there is no ear
  const models = process.env.JARVIS_EAR || (process.env.JARVIS_USER_DATA ? '' : 'D:\\sherpa'); // (a test copy of the app opens no microphone unless it says so)
  const script = path.join(startOpts.backendDir, 'src', 'voice', 'ear-worker.mjs');
  ear = createEarControl({
    electron: { BrowserWindow, ipcMain, powerMonitor }, file: path.join(app.getPath('userData'), 'ear.json'), preload: path.join(appDir, 'src', 'ear-preload.cjs'), url: `${EAR_PAGE}ear.html`, log, inCall,
    openProcess: (level) => (models && fs.existsSync(models) && fs.existsSync(script) ? spawn(startOpts.nodePath, [script, models, String(level)], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }) : null),
    tell: (e) => { if (!win || win.isDestroyed()) return; if (e.type === 'wake') win.webContents.setBackgroundThrottling(false); else if (e.type === 'end') win.webContents.setBackgroundThrottling(true); win.webContents.send('desktop:ear', e); },
    light: (on, more) => glow?.light(on, more), changed: () => buildTrayMenu(),
  });
  readLook(); // the light takes his colour from the start, not only after the first page is ready
}

// Two keys that work in every app: hold one and speak (dictate), or mark text and press the other (help with selected text). One small helper does both; it starts when it is needed.
function startHands(settingsFile) {
  if (process.env.JARVIS_USER_DATA && !process.env.JARVIS_EAR) return; // (a test copy takes no keys and opens no microphone unless it says so)
  const hands = createHands({ log });
  const bind = (name, first, press) => {
    let key = null; let problem = ''; const wanted = () => loadSettings(settingsFile)[name] ?? first; const get = () => ({ key: wanted(), problem });
    const set = () => { if (key) globalShortcut.unregister(key); key = null; problem = ''; const next = wanted(); if (!next) return; try { if (globalShortcut.register(next, () => { press().catch((e) => log(`${name}: ${e.message}`)); })) key = next; } catch { /* said below */ } if (!key) problem = 'taken'; };
    set(); return { get, now: () => key, change(next) { saveSettings(settingsFile, { ...loadSettings(settingsFile), [name]: next }); set(); return get(); } };
  };
  const page = createDictatePage({ send: (m) => { if (!win || win.isDestroyed()) return; if (m.go === 'open') win.webContents.setBackgroundThrottling(false); win.webContents.send('desktop:dictate', m); } });
  const talk = createDictate({ hands, page, log, keys: () => keyCodes(speak.now()), muted: () => ear?.get().muted === true, show: (w) => glow?.say(w), lost: (text, why) => showHelp({ text, why, lost: true }) });
  const marked = createSelected({ hands, clipboard, log, say: (w) => glow?.say(w), show: showHelp });
  const speak = bind('dictate', 'Control+Alt+D', () => talk.press()); const help = bind('help', 'Control+Alt+S', () => marked.press());
  anywhere = { get: () => ({ dictate: speak.get(), help: help.get() }), change(name, key) { const one = { dictate: speak, help }[name]; if (one) one.change(key); return anywhere.get(); }, heard: page.heard, stop: () => hands.stop() };
}

// The small window of "help with selected text", beside the mouse. It gets { text, why, lost } and asks the backend itself.
function createHelpWindow() {
  helpWin = makeWindow({ width: 520, height: 470, minWidth: 380, minHeight: 260, frame: false, alwaysOnTop: true, skipTaskbar: true, title: 'Jarvis: selected text' }); helpWin.setAlwaysOnTop(true, 'floating');
  helpWin.webContents.on('before-input-event', (event, input) => { if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); helpWin.hide(); } });
  helpWin.on('blur', () => { if (Date.now() - helpShownAt > 600) helpWin.hide(); });
  helpWin.on('close', (e) => { if (!quitting) { e.preventDefault(); helpWin.hide(); } });
  helpWin.loadURL(pageUrl('?help=1'));
}
function showHelp(what) {
  if (!started) return; helpNow = { ...what, n: (helpNow?.n ?? 0) + 1 }; if (!helpWin || helpWin.isDestroyed()) createHelpWindow(); else helpWin.webContents.send('desktop:help', helpNow);
  const at = screen.getCursorScreenPoint(); const { x, y, width, height } = screen.getDisplayNearestPoint(at).workArea; const [w, h] = helpWin.getSize();
  helpWin.setPosition(Math.round(Math.max(x + 8, Math.min(at.x + 16, x + width - w - 8))), Math.round(Math.max(y + 8, Math.min(at.y + 16, y + height - h - 8)))); helpShownAt = Date.now(); helpWin.show(); helpWin.focus();
}

function openKeyWindow({ onClosed }) {
  const w = new BrowserWindow({
    ...(win && !win.isDestroyed() && win.isVisible() ? { parent: win } : {}), width: 520, height: 470, useContentSize: true, center: true, show: false, icon: ICON, title: 'Connect a brain',
    backgroundColor: '#151618', autoHideMenuBar: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
    webPreferences: { ...WEB_PREFS, preload: path.join(appDir, 'src', 'keys-preload.cjs'), partition: 'keys', devTools: false },
  });
  keyWin = w;
  w.removeMenu();
  w.setContentProtection(true);
  w.webContents.on('will-navigate', (e) => e.preventDefault()); // this window shows one page
  w.once('ready-to-show', () => { w.show(); w.focus(); });
  w.on('closed', () => { if (keyWin === w) keyWin = null; onClosed(); });
  w.loadURL(KEY_PAGE).catch((err) => { log(`key window: ${err.message}`); if (!w.isDestroyed()) w.destroy(); });
  return () => { if (!w.isDestroyed()) w.destroy(); };
}
async function tellBackend(body) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/desktop/brains`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...DESKTOP_HEADER }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) log(`connected services: HTTP ${res.status}`);
    return res.ok;
  } catch (err) { log(`connected services: ${err.message}`); return false; }
}
// Without it everything else still works: there are just no connected services then.
async function startServices() {
  try {
    const store = createKeyStore({ file: path.join(app.getPath('userData'), 'services.json'), vault: safeStorage, log });
    const door = createKeyDoor({ store, log });
    await door.start();
    connector = createConnector({ store, door, tell: tellBackend, openWindow: openKeyWindow, clipboard, log });
  } catch (err) { log(`connected services: ${err.message}`); }
}

// --- notifications: from the backend's stream and from the page's window.desktop.notify
// fromPage: the page's own window.desktop.notify is rate limited (a loop in a page must not flood the screen); the backend's stream is not (its items are
// few, and every one that is dropped is a lost reminder: the backend skipped its Windows toast because this app was listening).
function showNotification(input, { fromPage = false } = {}) {
  const n = cleanNotification(input);
  if (!n || (fromPage && !rate()) || !Notification.isSupported()) return;
  const note = new Notification({ title: n.title, body: n.body, icon: ICON, silent: Boolean(process.env.JARVIS_USER_DATA) }); // (a test copy makes no sound)
  shownNotes.add(note); // keep it alive until it is closed
  note.on('click', () => showMain(hashFor(n)));
  note.on('close', () => shownNotes.delete(note));
  note.show();
}

async function listenForNotifications() {
  const decoder = new TextDecoder();
  let lastId = null;
  let wait = 1000;
  while (!sseAbort.signal.aborted) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/notifications/stream`, {
        headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream', ...(lastId === null ? {} : { 'last-event-id': String(lastId) }) },
        signal: sseAbort.signal,
      });
      if (!res.ok || !res.body) throw new Error(`stream answered ${res.status}`);
      wait = 1000;
      if (streamDown) log('notification stream: back');
      streamDown = false;
      const parser = createSseParser((name, data) => {
        if (name !== 'notification') return;
        if (Number.isInteger(data?.id)) lastId = data.id;
        showNotification(data);
      });
      for await (const chunk of res.body) parser.push(decoder.decode(chunk, { stream: true }));
    } catch (err) {
      if (sseAbort.signal.aborted) return;
      if (!streamDown) log(`notification stream: ${err.message}`); // one line per outage, not one per retry
      streamDown = true;
    }
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 2, 15000);
  }
}

// --- screen capture for "what is on my screen?" (backend/src/screen/bridge.js). The backend asks over this stream ONLY after you pressed Allow on
// the card; the picture is made here in the main process (desktopCapturer), sent straight back from memory, and never written to disk. The page
// cannot reach /api/desktop/ (proxy.mjs refuses it), so no web page can ask for, or fake, a capture.
let captureChain = Promise.resolve(); // one capture at a time
async function takePicture(req) {
  if (powerMonitor.getSystemIdleState(60) === 'locked') return { ok: false, message: 'the PC is locked, and Windows shows nothing then. Unlock it and ask again' };
  const displays = orderDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id);
  const display = displays[req.monitor];
  if (!display) return { ok: false, message: `there is no monitor ${req.monitor}` };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: physicalSize(display) });
  const source = sourceFor(sources, display, displays.length);
  if (!source || source.thumbnail.isEmpty()) return { ok: false, message: 'Windows gave no picture of that monitor (is the screen off or locked?)' };
  const full = source.thumbnail;
  const { width: fullWidth } = full.getSize();
  const small = fullWidth > req.maxWidth ? full.resize({ width: req.maxWidth, quality: 'best' }) : full;
  const { width, height } = small.getSize();
  return { ok: true, jpeg: small.toJPEG(80).toString('base64'), png: req.ocr ? fitPng(full)?.toString('base64') ?? null : null, width, height, monitors: displays.length };
}
const sendBack = (id, data) => fetch(`http://127.0.0.1:${port}/api/desktop/capture/${encodeURIComponent(id)}`, {
  method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...DESKTOP_HEADER }, body: JSON.stringify(data), signal: AbortSignal.timeout(20000),
});
// Before the laptop brain practises at night (backend/src/homework): how long since the last key or mouse move, and is it on the battery. Nothing else.
function answerPc(id) {
  if (typeof id !== 'string') return;
  sendBack(id, { ok: true, idleSeconds: powerMonitor.getSystemIdleTime(), battery: powerMonitor.isOnBatteryPower() }).catch((err) => log(`pc answer: ${err.message}`));
}
async function answerCapture(req) {
  let body;
  try { body = await takePicture(req); } catch (err) { body = { ok: false, message: String(err?.message ?? err).slice(0, 160) }; }
  const send = (data) => sendBack(req.id, data);
  try {
    const res = await send(body);
    if (res.status === 413) await send({ ok: false, message: 'the picture is too large' }); // so the question ends now, with the reason
    else if (!res.ok) log(`capture answer: HTTP ${res.status}`);
  } catch (err) { log(`capture answer: ${err.message}`); }
}
async function listenForCaptures() {
  const decoder = new TextDecoder();
  let wait = 1000;
  while (!sseAbort.signal.aborted) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/desktop/capture/stream`, { headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream', ...DESKTOP_HEADER }, signal: sseAbort.signal });
      if (!res.ok || !res.body) throw new Error(`stream answered ${res.status}`);
      wait = 1000;
      const parser = createSseParser((name, data) => {
        if (name === 'ready' || name === 'kit') readLook();
        if (name === 'ready') connector?.announce(); // a backend that has just started knows no connected service yet
        if (name === 'control') { clicks.useSecret(data?.secret); return; }
        if (name === 'pc') { answerPc(data?.id); return; }
        if (name !== 'capture') return;
        const req = cleanRequest(data);
        if (req) captureChain = captureChain.then(() => answerCapture(req));
      });
      for await (const chunk of res.body) parser.push(decoder.decode(chunk, { stream: true }));
    } catch (err) {
      if (sseAbort.signal.aborted) return;
    }
    await new Promise((r) => setTimeout(r, wait));
    wait = Math.min(wait * 2, 15000);
  }
}

// I2: "Stop everything", from the tray and the hotkey. The page also ends its speech.
async function stopEverything() {
  for (const w of [win, quickWin, helpWin]) if (w && !w.isDestroyed()) w.webContents.executeJavaScript("window.dispatchEvent(new Event('jarvis:stop-everything'))").catch(() => {});
  const done = await backendApi('POST', '/api/stop-everything').catch(() => null);
  showNotification({ title: 'Jarvis', body: done ? 'Everything is stopped. Control is on Tight now.' : 'The backend did not answer. Choose Quit in the tray to end everything.' });
}

// --- tray
async function backendApi(method, route, body) {
  const res = await fetch(`http://127.0.0.1:${port}${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  return res.ok ? res.json().catch(() => ({})) : null;
}
async function setJobsPaused(pause) {
  try {
    if (pause) {
      const list = await backendApi('GET', '/api/jobs');
      if (!list) { showNotification({ title: 'Jarvis', body: 'The jobs could not be paused: the backend did not answer.' }); buildTrayMenu(); return; }
      pausedJobs = new Set();
      for (const job of list?.jobs ?? []) {
        if (job.status === 'queued' && (await backendApi('POST', `/api/jobs/${encodeURIComponent(job.id)}/pause`))) pausedJobs.add(job.id);
      }
    } else {
      for (const id of pausedJobs ?? []) await backendApi('POST', `/api/jobs/${encodeURIComponent(id)}/resume`);
      pausedJobs = null;
    }
  } catch (err) {
    log(`pause jobs: ${err.message}`);
  }
  buildTrayMenu();
}

function buildTrayMenu() {
  const canAutoStart = app.isPackaged;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Jarvis', click: () => showMain() },
    { label: `Quick ask${activeHotkey ? `  (${activeHotkey})` : ''}`, click: toggleQuick },
    { label: 'Voice mode', click: () => showMain('#voice=1') },
    { label: `Stop everything${stopHotkey ? `  (${stopHotkey})` : ''}`, click: stopEverything },
    { label: 'Pause jobs', type: 'checkbox', checked: pausedJobs !== null, click: (item) => { setJobsPaused(item.checked); } },
    { label: 'Mute the microphone', type: 'checkbox', enabled: ear !== null, checked: ear?.get().muted ?? false, click: (item) => ear?.change({ muted: item.checked }) },
    { label: 'Show Kit', type: 'checkbox', enabled: kit !== null, checked: kit?.isOn() ?? false, click: (item) => kit?.change({ kit: item.checked }) },
    { label: 'Call Kit', enabled: kit?.isOn() ?? false, click: () => kit?.call() },
    { type: 'separator' },
    { label: canAutoStart ? 'Start at login' : 'Start at login (installed app only)', type: 'checkbox', enabled: canAutoStart, checked: canAutoStart && app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }) },
    { label: 'Developer tools', click: () => { showMain(); win.webContents.openDevTools({ mode: 'detach' }); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.setToolTip(`Jarvis${activeHotkey ? ` - ${activeHotkey} = quick ask` : ''}`);
}

const STOP_HOTKEY = 'Control+Alt+X';
let stopHotkey = null;
function registerHotkey(settings) {
  try { if (globalShortcut.register(STOP_HOTKEY, stopEverything)) stopHotkey = STOP_HOTKEY; } catch { /* another program has it: tray and page still work */ }
  const wanted = validHotkey(process.env.JARVIS_HOTKEY) ? process.env.JARVIS_HOTKEY : (settings.hotkey ?? DEFAULT_HOTKEY);
  for (const key of [...new Set([wanted, FALLBACK_HOTKEY])]) {
    let ok = false;
    try { ok = globalShortcut.register(key, toggleQuick); } catch { ok = false; }
    if (ok) { activeHotkey = key; log(`hotkey ${key}${key === wanted ? '' : ` (${wanted} was not available)`}`); return; }
  }
  activeHotkey = null;
  log('no hotkey could be registered');
}

// --- startup
async function chooseBackendDir(settings, settingsFile) {
  if (process.env.JARVIS_BACKEND_DIR) return process.env.JARVIS_BACKEND_DIR;
  const candidates = [settings.backendDir, app.isPackaged ? null : path.join(appDir, '..', 'backend')].filter(Boolean);
  for (const dir of candidates) if (fs.existsSync(path.join(dir, 'server.js'))) return dir;
  const picked = await dialog.showOpenDialog({ title: 'Where is the Jarvis backend folder (it contains server.js)?', properties: ['openDirectory'] });
  const dir = picked.filePaths?.[0];
  if (!dir || !fs.existsSync(path.join(dir, 'server.js'))) return null;
  saveSettings(settingsFile, { ...settings, backendDir: dir });
  return dir;
}

function fail(message) {
  if (quitting) return; // the person already chose to quit: nothing to report
  dialog.showErrorBox('Jarvis cannot start', message);
  quitting = true;
  app.quit();
}

// The backend this app started has stopped by itself. Start it again (at most 3 times in 10 minutes), and say so either way.
async function backendDied(code) {
  if (quitting || !startOpts) return;
  log(`backend stopped by itself (${code})`);
  const now = Date.now();
  while (restarts.length && now - restarts[0] > 600000) restarts.shift();
  if (restarts.length >= 3) { showNotification({ title: 'Jarvis', body: 'The backend keeps stopping. Open the tray menu and choose Quit, then start Jarvis again. See backend.log.' }); return; }
  restarts.push(now);
  const again = await backend.start(startOpts);
  if (again.ok) showNotification({ title: 'Jarvis', body: 'The backend stopped and was started again.' });
  else if (!again.closing) showNotification({ title: 'Jarvis', body: `The backend stopped and could not be started: ${again.error}` });
}

function installSecurity() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => callback(allowPermission(permission, details, DEV_ORIGIN)));
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => allowPermission(permission, {
    requestingUrl: details?.requestingUrl ?? origin,
    mediaTypes: details?.mediaType && details.mediaType !== 'unknown' ? [details.mediaType] : ['audio'],
  }, DEV_ORIGIN));
  app.on('web-contents-created', (_event, contents) => {
    const outside = (url) => { const ext = safeExternalUrl(url); if (ext) shell.openExternal(ext); };
    contents.on('will-navigate', (e, url) => { if (!isOwnUrl(url, DEV_ORIGIN)) { e.preventDefault(); outside(url); } });
    contents.on('will-redirect', (e, url) => { if (!isOwnUrl(url, DEV_ORIGIN)) { e.preventDefault(); outside(url); } });
    contents.on('will-attach-webview', (e) => e.preventDefault());
    const page = contents.id; // a page that is gone or opens again says nothing to Kit any more
    for (const gone of ['destroyed', 'render-process-gone', 'did-navigate']) contents.on(gone, () => { kit?.forget(page); if (contents === win?.webContents) { ear?.pageGone(); glow?.words(null); } });
    contents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  });
  const fromOurPage = (event) => isOwnUrl(event.senderFrame?.url ?? '', DEV_ORIGIN);
  ipcMain.on('desktop:notify', (event, payload) => { if (fromOurPage(event)) showNotification(payload, { fromPage: true }); });
  ipcMain.on('desktop:open-settings', (event) => { if (fromOurPage(event)) showMain('#view=settings'); });
  ipcMain.on('desktop:kit-state', (event, mood) => { if (fromOurPage(event)) kit?.mood(event.sender.id, mood); });
  // the voice belongs to the main window: its talk, its switches
  const ourFrame = (event) => Boolean(win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && fromOurPage(event));
  ipcMain.handle('desktop:ear-state', (event) => (ourFrame(event) ? ear?.get() ?? null : null));
  // opening the microphone again takes a real click; closing it never does
  ipcMain.handle('desktop:ear-change', (event, patch) => { if (!ourFrame(event) || !ear) return null; return (patch?.muted === false || patch?.wake === true) && !clicks.take() ? ear.get() : ear.change(patch); });
  ipcMain.on('desktop:ear-order', (event, order) => { if (!ourFrame(event)) return; ear?.order(order); if (order === 'go') win.webContents.setBackgroundThrottling(true); });
  ipcMain.handle('desktop:keys-state', (event) => (ourFrame(event) ? anywhere?.get() ?? null : null));
  ipcMain.handle('desktop:keys-change', (event, name, key) => (ourFrame(event) ? anywhere?.change(name, key) ?? null : null));
  ipcMain.on('desktop:dictated', (event, m) => { if (ourFrame(event)) anywhere?.heard(m); });
  ipcMain.handle('desktop:help-now', (event) => (helpWin && !helpWin.isDestroyed() && event.sender === helpWin.webContents && event.senderFrame === helpWin.webContents.mainFrame && fromOurPage(event) ? helpNow : null));
  ipcMain.on('desktop:glow', (event, words) => { if (ourFrame(event)) glow?.words(words); });
  const notNow = { ok: false, error: 'Connecting does not work right now. Start Jarvis again.' };
  ipcMain.handle('desktop:connect-brain', (event, request) => (fromOurPage(event) && connector ? connector.connect(request) : notNow));
  // I2: only the top frame of the main window, only our own page, only right after a real click
  ipcMain.handle('desktop:change-control', async (event, change) => {
    const right = win && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && fromOurPage(event);
    const signed = right ? clicks.sign(change) : null;
    if (!signed) return { ok: false, error: 'Only your own click changes this. Try again.' };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/desktop/control`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...DESKTOP_HEADER }, body: JSON.stringify(signed), signal: AbortSignal.timeout(8000) });
      const body = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, control: body } : { ok: false, error: String(body?.error?.message ?? 'That did not work.').slice(0, 200) };
    } catch { return { ok: false, error: 'The backend did not answer.' }; }
  });
  // MASTER I 3.5: a folder comes in through Windows' own windows only. dir: null = he picks it there; else the one he dropped.
  const addFolder = async (dir) => {
    let folder = dir;
    if (!folder) {
      const picked = await dialog.showOpenDialog(win, { title: 'Choose a folder for Jarvis', properties: ['openDirectory', 'dontAddToRecent'] });
      if (picked.canceled || !picked.filePaths[0]) return { ok: false };
      [folder] = picked.filePaths;
    }
    const said = await dialog.showMessageBox(win, { type: 'question', title: 'Jarvis', message: `What may Jarvis do in ${path.basename(folder) || folder}?`, detail: `${folder}\n\nEvery change can be undone.`, buttons: ['Read and edit', 'Only read', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true });
    if (said.response > 1) return { ok: false };
    const signed = clicks.afterWindow({ folder, may: said.response === 0 ? 'edit' : 'read' });
    if (!signed) return { ok: false, error: 'The backend is not connected. Try again in a moment.' };
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/desktop/folder`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...DESKTOP_HEADER }, body: JSON.stringify(signed), signal: AbortSignal.timeout(8000) });
      const body = await res.json().catch(() => ({}));
      return res.ok ? { ok: true, folder: body.chosen } : { ok: false, error: String(body?.error?.message ?? 'That did not work.').slice(0, 200) };
    } catch { return { ok: false, error: 'The backend did not answer.' }; }
  };
  let asking = false;
  const oneFolder = async (dir) => { if (asking) return { ok: false }; asking = true; try { return await addFolder(dir); } finally { asking = false; } };
  ipcMain.handle('desktop:choose-folder', (event) => (ourFrame(event) && clicks.take() ? oneFolder(null) : { ok: false, error: 'Only your own click opens this. Try again.' }));
  ipcMain.handle('desktop:drop-folder', (event, dir) => (ourFrame(event) && typeof dir === 'string' && dir.length < 1000 ? oneFolder(dir) : { ok: false }));
  // "Take a screenshot": Windows' own snipping tool, right after a real click. He marks the piece himself and pastes it; the page never gets a picture of the screen by asking.
  ipcMain.handle('desktop:snip', (event) => (ourFrame(event) && clicks.take() ? shell.openExternal('ms-screenclip:').then(() => ({ ok: true }), () => ({ ok: false })) : { ok: false }));
  // MASTER I 4.11: his own start script for Docker, only after his own click. It never runs by itself, and nothing from the page goes into the command.
  const startScript = path.join(os.homedir(), 'tools', 'start-docker-safe.ps1');
  ipcMain.handle('desktop:can-start-brain', (event) => fromOurPage(event) && fs.existsSync(startScript));
  ipcMain.handle('desktop:start-brain', (event) => {
    if (!ourFrame(event) || !clicks.take()) return { ok: false, error: 'Only your own click starts this. Try again.' };
    if (!fs.existsSync(startScript)) return { ok: false, error: 'The start script for Docker is not there any more. Start Docker Desktop yourself.' };
    return new Promise((resolve) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-File', startScript], { detached: true, stdio: 'ignore' });
      child.once('error', () => resolve({ ok: false, error: 'The start script did not open. Start Docker Desktop yourself.' }));
      child.once('spawn', () => { log('start script opened by his click'); child.unref(); resolve({ ok: true }); });
    });
  });
  ipcMain.on('desktop:title-colours', (event, wish) => { const c = ourFrame(event) ? titleColours(wish) : null; if (c) win.setTitleBarOverlay({ ...c, height: TITLE_HEIGHT }); });
  ipcMain.handle('desktop:remove-brain', (event, id) => (fromOurPage(event) && connector ? connector.remove(String(id)) : notNow));
  const fromKeyWindow = (event) => Boolean(keyWin) && event.sender === keyWin.webContents && String(event.senderFrame?.url).startsWith(KEY_PAGE);
  ipcMain.handle('keys:info', (event) => (fromKeyWindow(event) ? connector.info() : null));
  ipcMain.handle('keys:save', (event, key) => (fromKeyWindow(event) ? connector.save(key) : { error: 'not from here' }));
  ipcMain.on('keys:open-page', (event) => { const page = fromKeyWindow(event) ? connector.keyPage() : null; if (page) shell.openExternal(page); });
  ipcMain.on('keys:cancel', (event) => { if (fromKeyWindow(event)) keyWin.close(); });
}

// --- only the newest one is open (lib/newest.mjs has the three cases)
const wordFile = () => path.join(app.getPath('userData'), 'open.json');
const sayWord = (word) => { try { fs.writeFileSync(wordFile(), JSON.stringify({ pid: process.pid, word, when: Date.now() })); } catch { /* the other one asks him then */ } };

// Another Jarvis holds the lock. This process only waits, asks and starts itself again: two of them must never have the settings folder open together.
async function anotherIsOpen(since) {
  const again = () => { app.relaunch({ args: [...process.argv.slice(1).filter((a) => a !== AFTER), AFTER] }); app.exit(0); };
  const listen = (ms) => waitWord({ file: wordFile(), since, read: readText, ms });
  const finding = holderOf(app.getPath('userData')); let said = await listen(2000); let holder = null; let same = true;
  if (!said) {
    holder = await finding;
    if (!holder) return process.argv.includes(AFTER) ? app.exit(0) : again(); // it ended meanwhile
    same = path.resolve(holder.exe).toLowerCase() === path.resolve(process.execPath).toLowerCase();
    for (const end = Date.now() + 20000; same && !said && Date.now() < end;) { if (await gone(holder.pid, 1)) return again(); said = await listen(500); } // the same app: it may only just be starting, or closing
  }
  if (said?.word === 'here') return app.exit(0);
  if (said && await gone(said.pid, 25000)) return again();
  const pid = said?.pid ?? holder.pid;
  await app.whenReady(); app.focus({ steal: true });
  if ((await dialog.showMessageBox({ ...ask(same), icon: ICON })).response !== 0) return app.exit(0);
  try { process.kill(pid); } catch { /* it has just ended */ } // only its main process: its own backend sees that and closes the chats cleanly
  if (await gone(pid, 10000)) return again();
  dialog.showErrorBox('Jarvis', 'The other Jarvis could not be closed. Restart the PC, then open Jarvis again.');
  return app.exit(1);
}

// Closing hung inside Windows when the window he sees was destroyed while the quick-ask window lay hidden behind it (5 of 5 times, 2 January 2027): the process stayed and held the lock, so the
// next click opened nothing. So every window goes out of sight first. Should closing ever hang again, a thread of its own ends the app: the main thread could not.
const outOfSight = () => { for (const w of BrowserWindow.getAllWindows()) { try { if (w.isVisible()) w.hide(); } catch { /* it is closing already */ } } };
const endAnyway = (ms) => { try { new Worker(`setTimeout(() => process.kill(process.pid, 'SIGKILL'), ${ms})`, { eval: true }).unref(); } catch (err) { log(`no guard for the end: ${err.message}`); } };

const startedAt = Date.now();
const better = app.isPackaged ? newerBeside({ exe: process.execPath, at: MINE, list: fs.readdirSync, exists: fs.existsSync, read: readText }) : null;
if (better) {
  spawn(better, process.argv.slice(1), { detached: true, stdio: 'ignore' }).unref(); // it was packed while this one was open
  app.exit(0);
} else if (!app.requestSingleInstanceLock({ at: MINE })) {
  anotherIsOpen(startedAt).catch(() => app.exit(1));
} else {
  // A second launch hands over to this instance: `Jarvis.exe --quick` toggles the quick-ask window (a shortcut file or a macro key can use it),
  // anything else just brings the main window forward.
  app.on('second-instance', (_event, argv, _cwd, other) => {
    if (quitting || isNewer(other?.at, MINE)) { sayWord('leaving'); if (!quitting) { log('a newer Jarvis was opened: this one makes room'); app.quit(); } return; }
    sayWord('here'); if (argv.includes('--quick')) toggleQuick(); else showMain();
  });
  app.on('window-all-closed', () => { /* the tray keeps the app running */ });
  // Quit asks the backend to stop cleanly first (running jobs are put back in the queue, its workers and the database are closed), then leaves.
  let stopped = false; let guarded = false;
  app.on('before-quit', (event) => {
    if (!guarded) { guarded = true; endAnyway(9000); session.defaultSession.flushStorageData(); }
    quitting = true;
    outOfSight();
    sseAbort.abort();
    kit?.stop();
    ear?.stop();
    anywhere?.stop();
    glow?.stop();
    if (stopped) return;
    event.preventDefault();
    backend.stop().catch(() => {}).finally(() => { stopped = true; app.quit(); });
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());

  app.whenReady().then(async () => {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    logFile = path.join(app.getPath('userData'), 'desktop.log');
    try { if (fs.statSync(logFile).size > 1048576) fs.writeFileSync(logFile, ''); } catch { /* no log yet */ }
    try { fs.writeFileSync(path.join(app.getPath('userData'), 'backend.log'), ''); } catch { /* first run: the folder is made by the log */ }
    const settingsFile = path.join(app.getPath('userData'), 'desktop.json');
    const settings = loadSettings(settingsFile);
    log(`start (electron ${process.versions.electron}, ${DEV ? 'dev' : 'built'} frontend)`);

    const own = app.isPackaged && !process.env.JARVIS_BACKEND_DIR ? ownBackend(process.resourcesPath, { exists: fs.existsSync, read: (f) => fs.readFileSync(f, 'utf8') }) : null;
    if (own?.source) process.env.JARVIS_SOURCE_DIR = own.source; // the backend works on his real project, never on its own copy
    log(own ? 'own backend' : 'backend from the project folder');
    const backendDir = own?.dir ?? await chooseBackendDir(settings, settingsFile);
    if (!backendDir) return fail('The backend folder was not found. Start again and pick the folder that contains server.js.');
    const envFile = process.env.JARVIS_ENV_FILE || own?.envFile || path.join(backendDir, '.env');
    let envText;
    try { envText = fs.readFileSync(envFile, 'utf8'); } catch { return fail(`The backend settings file was not found:\n${envFile}`); }
    const cfg = readBackendSettings(envText, process.env);
    if (cfg.error) return fail(cfg.error);
    token = cfg.token;
    port = cfg.port;
    envText = null;

    frontendRoot = process.env.JARVIS_FRONTEND_DIR || (app.isPackaged ? path.join(process.resourcesPath, 'frontend') : path.join(appDir, '..', 'frontend', 'dist'));
    if (!DEV && !fs.existsSync(path.join(frontendRoot, 'index.html'))) return fail(`The built frontend was not found:\n${frontendRoot}\nRun npm run build in the frontend folder.`);

    protocol.handle('app', handleAppRequest);
    installSecurity();
    installKeySession();
    installDrawnSession('kit');
    installDrawnSession('glow');
    installEarSession();

    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.on('click', () => showMain());
    registerHotkey(settings);
    buildTrayMenu();

    startOpts = { nodePath: process.env.JARVIS_NODE || findNode(process.env.PATH, fs.existsSync), backendDir, envFile, port, token };
    if (process.argv.includes(AFTER)) await portFree(port, 10000);
    const result = await backend.start(startOpts);
    if (quitting) return; // Quit was chosen while the backend was starting
    if (!result.ok) return fail(result.error);
    log(result.reused ? 'backend reused' : 'backend started');

    createMainWindow();
    createQuickWindow();
    started = true;
    startKit();
    startEar();
    startHands(settingsFile);
    if (pendingOpen === 'quick') toggleQuick(); // asked for while starting (hotkey, tray or a second launch)
    pendingOpen = null;
    listenForNotifications();
    await startServices(); // before the line to the backend opens: its first word is answered with the connected services
    listenForCaptures();
  }).catch((err) => fail(`Unexpected error while starting: ${err?.message ?? err}`));
}
