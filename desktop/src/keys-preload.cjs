// MASTER I 1B.9: what the key window can do. It gives a key away and never gets one back.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('keys', Object.freeze({
  info: () => ipcRenderer.invoke('keys:info'), // { name, host, known, local }
  save: (key) => ipcRenderer.invoke('keys:save', String(key ?? '')), // { ok } (then the window closes) | { error }
  openPage: () => { ipcRenderer.send('keys:open-page'); }, // the service's own page for keys, in the normal browser
  cancel: () => { ipcRenderer.send('keys:cancel'); },
}));
