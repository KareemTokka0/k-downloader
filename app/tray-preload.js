'use strict';
// The tray panel's bridge to the app (see traypanel.js). No network or file access in the page itself.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdt', {
  list: () => ipcRenderer.invoke('kdt:list'),
  act: (id, action) => ipcRenderer.invoke('kdt:act', id, action),
  window: (id) => ipcRenderer.invoke('kdt:window', id),
  open: (what) => ipcRenderer.invoke('kdt:open', what),
  onShown: (fn) => ipcRenderer.on('kdt:shown', () => fn()),
});
