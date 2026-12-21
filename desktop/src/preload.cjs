// The only thing the page can reach in the desktop app. Two functions, each sends one checked message to the main process.
// No file access, no process access, no way to read or set a token, no way to change the start-at-login setting.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', Object.freeze({
  // { title?: string, body: string, chatId?: uuid } -> a native notification (the main process cleans, limits and checks it)
  notify: (n) => {
    if (!n || typeof n !== 'object') return;
    ipcRenderer.send('desktop:notify', { title: n.title, body: n.body, chatId: n.chatId });
  },
  // brings the main window to the front on its Settings tab
  openSettings: () => { ipcRenderer.send('desktop:open-settings'); },
}));
