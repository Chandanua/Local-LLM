// Part 5: the two things the microphone page can say. It hears nothing back; to stop it, the app closes it.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ear', Object.freeze({
  sound: (piece) => { if (piece instanceof ArrayBuffer && piece.byteLength <= 32000) ipcRenderer.send('ear:sound', piece); },
  state: (s) => { ipcRenderer.send('ear:state', ['on', 'blocked', 'no-microphone'].includes(s) ? s : 'no-microphone'); },
}));
