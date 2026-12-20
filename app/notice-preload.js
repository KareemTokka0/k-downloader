'use strict';
// The notice box's bridge to the app (see noticebox.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdn', {
  init: () => ipcRenderer.invoke('kdn:init'),
  act: (what, id) => ipcRenderer.invoke('kdn:act', what, id),
  onUpdate: (fn) => ipcRenderer.on('kdn:update', (e, d) => fn(d)),
});
