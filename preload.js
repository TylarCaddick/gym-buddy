// Preload: the only bridge between the page (src/) and the main process.
// The page can call these functions and nothing else from Node/Electron.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  exportData: (data) => ipcRenderer.invoke('data:export', data),
  importData: () => ipcRenderer.invoke('data:import'),
  // Look up foods on Open Food Facts (by name, or by barcode number).
  searchFoodsOnline: (query) => ipcRenderer.invoke('food:online', query),
  // Reminders and starting at login.
  testReminder: () => ipcRenderer.invoke('reminder:test'),
  getLoginItem: () => ipcRenderer.invoke('login:get'),
  setLoginItem: (on) => ipcRenderer.invoke('login:set', on),
  // Clicking a reminder opens the page it's about.
  onGoto: (fn) => ipcRenderer.on('goto', (_e, view) => fn(view)),
});
