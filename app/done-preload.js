'use strict';
// The "Download complete" box's bridge to the app (see donebox.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdd', {
  init: () => ipcRenderer.invoke('kdd:init'),
  act: (what, file) => ipcRenderer.invoke('kdd:act', what, file),
  onUpdate: (fn) => ipcRenderer.on('kdd:update', (e, d) => fn(d)),
});
