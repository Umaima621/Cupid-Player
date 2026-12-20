const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cupid', {
  minimize: () => ipcRenderer.send('win:minimize'),
  maximize: () => ipcRenderer.send('win:maximize'),
  close: () => ipcRenderer.send('win:close'),
  setAlwaysOnTop: (value) => ipcRenderer.send('win:alwaysOnTop', value),
  pickFiles: () => ipcRenderer.invoke('library:pick-files'),
  pickFolder: () => ipcRenderer.invoke('library:pick-folder'),
  getState: () => ipcRenderer.invoke('store:get'),
  saveState: (data) => ipcRenderer.invoke('store:save', data),
  fetchArt: (payload) => ipcRenderer.invoke('art:fetch', payload),
  mediaUrl: (filePath) => ipcRenderer.invoke('media:url', filePath),
  readAudio: (filePath) => ipcRenderer.invoke('media:read', filePath),
  importSpotify: (url) => ipcRenderer.invoke('spotify:import', url),
  playSpotify: (url, full = false) => ipcRenderer.invoke('spotify:play', url, full),
});
