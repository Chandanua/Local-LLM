// The only thing the page can reach in the desktop app. A few functions, each sends one checked message to the main process.
// No file access, no process access, no way to read or set a token or a key, no way to change the start-at-login setting.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('desktop', Object.freeze({
  // { title?: string, body: string, chatId?: uuid } -> a native notification (the main process cleans, limits and checks it)
  notify: (n) => {
    if (!n || typeof n !== 'object') return;
    ipcRenderer.send('desktop:notify', { title: n.title, body: n.body, chatId: n.chatId });
  },
  // the colours of the page's top row { back, ink }, for the three window buttons that Windows draws there
  titleColours: (c) => { ipcRenderer.send('desktop:title-colours', { back: String(c?.back ?? ''), ink: String(c?.ink ?? '') }); },
  // what Kit on the desktop shows of this page; null: nothing
  kitState: (m) => { ipcRenderer.send('desktop:kit-state', ['ask', 'listen', 'work', 'happy', 'bad'].includes(m) ? m : null); },
  // "Jarvis" wakes him: the switches { wake, muted, after, on, problem } (null: this app has no ear), one change, one word to the ear, and what it hears
  earState: () => ipcRenderer.invoke('desktop:ear-state'),
  changeEar: (patch) => ipcRenderer.invoke('desktop:ear-change', Object.fromEntries(['wake', 'muted', 'after', 'level'].filter((k) => typeof patch?.[k] === (k === 'level' ? 'number' : 'boolean')).map((k) => [k, patch[k]]))),
  earOrder: (word) => { ipcRenderer.send('desktop:ear-order', ['here', 'go', 'hold', 'strict', 'normal'].includes(word) ? word : 'here'); },
  onEar: (f) => { if (typeof f === 'function') ipcRenderer.on('desktop:ear', (_event, e) => f(e)); },
  // the light round the screen during a talk, and the words in it { mode, label, heard, spoken, bad }; null: the talk is over
  glow: (w) => { ipcRenderer.send('desktop:glow', w && typeof w === 'object' ? { mode: w.mode, label: w.label, heard: w.heard, spoken: w.spoken, bad: w.bad === true } : null); },
  // the keys that work in every app: { dictate: { key, problem }, help: { key, problem } } and a new key ('' = off); what the page has to do { id, go }, and what it heard { id, on } | { id, text } | { id, error }
  keysState: () => ipcRenderer.invoke('desktop:keys-state'),
  changeKeys: (name, key) => ipcRenderer.invoke('desktop:keys-change', String(name), String(key ?? '')),
  // the small window for marked text: { text, why, lost, n }
  helpNow: () => ipcRenderer.invoke('desktop:help-now'),
  onHelp: (f) => { if (typeof f === 'function') ipcRenderer.on('desktop:help', (_event, m) => f(m)); },
  onDictate: (f) => { if (typeof f === 'function') ipcRenderer.on('desktop:dictate', (_event, m) => f(m)); },
  dictated: (m) => { ipcRenderer.send('desktop:dictated', { id: Number(m?.id), on: m?.on === true, text: typeof m?.text === 'string' ? m.text : null, error: typeof m?.error === 'string' ? m.error : null }); },
  // is his start script for Docker there? and: open it, right after a real click -> { ok: true } | { ok: false, error }
  canStartBrain: () => ipcRenderer.invoke('desktop:can-start-brain'),
  startBrain: () => ipcRenderer.invoke('desktop:start-brain'),
  // brings the main window to the front on its Settings tab
  openSettings: () => { ipcRenderer.send('desktop:open-settings'); },
  // opens the key window for a service { provider, address?, name? } -> { ok: true, id } | { ok: false, error } | { ok: false, closed: true }. The key itself never comes here.
  connectBrain: (r) => ipcRenderer.invoke('desktop:connect-brain', { provider: String(r?.provider ?? ''), address: String(r?.address ?? ''), name: String(r?.name ?? '') }),
  // forgets the key of a service -> { ok } | { ok: false, error }
  // one change in Control, right after a real click or Enter -> { ok: true, control } | { ok: false, error }
  changeControl: (change) => ipcRenderer.invoke('desktop:change-control', change),
  // Windows' own folder window, right after a real click; then "Only read" or "Read and edit" -> { ok: true, folder } | { ok: false, error? }
  chooseFolder: () => ipcRenderer.invoke('desktop:choose-folder'),
  snip: () => ipcRenderer.invoke('desktop:snip'), // Windows' snipping tool -> { ok }
  // a folder he dropped on the window: only a File that Windows handed over has a path, one made by a script has none
  dropFolder: (file) => { let p = ''; try { p = webUtils.getPathForFile(file); } catch { /* not from Windows */ } return p ? ipcRenderer.invoke('desktop:drop-folder', p) : Promise.resolve({ ok: false, error: 'That folder has no place on this PC.' }); },
  removeBrain: (id) => ipcRenderer.invoke('desktop:remove-brain', String(id ?? '')),
}));
