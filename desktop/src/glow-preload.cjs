// Part 5: what the light round the screen can do: say that it is ready, and hear its look and the words. No key, no file, no request.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('glow', Object.freeze({
  ready: () => { ipcRenderer.send('glow:ready'); },
  on: (what, f) => { if (['state', 'look'].includes(what) && typeof f === 'function') ipcRenderer.on(`glow:${what}`, (_event, v) => f(v)); },
}));
