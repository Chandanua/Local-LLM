// MASTER I5: what Kit's window can do: say where he stands, and hear about the screen and the mouse. No key, no file, no request.
const { contextBridge, ipcRenderer } = require('electron');

const num = (v) => (Number.isFinite(v) ? v : 0);
const point = (p) => (p ? { x: num(p.x), y: num(p.y) } : null);
const HEARS = ['set', 'world', 'mouse', 'tell', 'mood', 'shown', 'place', 'enter'];

contextBridge.exposeInMainWorld('kit', Object.freeze({
  ready: () => { ipcRenderer.send('kit:ready'); },
  place: (x, y) => { ipcRenderer.send('kit:place', { x: num(x), y: num(y) }); }, // the ground under his feet
  over: (yes) => { ipcRenderer.send('kit:over', yes === true); }, // the mouse is on him: only then the window takes clicks
  hold: (p) => { ipcRenderer.send('kit:hold', point(p)); }, // where in the window he was taken; null: let go
  drag: () => { ipcRenderer.send('kit:drag'); },
  stays: (p) => { ipcRenderer.send('kit:stays', point(p)); }, // the place he keeps
  menu: () => { ipcRenderer.send('kit:menu'); },
  click: () => { ipcRenderer.send('kit:click'); },
  on: (what, f) => { if (HEARS.includes(what) && typeof f === 'function') ipcRenderer.on(`kit:${what}`, (_event, v) => f(v)); },
}));
