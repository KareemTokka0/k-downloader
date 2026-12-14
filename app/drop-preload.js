'use strict';
// The drop box's bridge to the app (see dropbox.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdp', {
  init: () => ipcRenderer.invoke('kdp:init'),
  drop: (text) => ipcRenderer.invoke('kdp:drop', text),
  move: (dx, dy) => ipcRenderer.send('kdp:move', dx, dy),
  moved: () => ipcRenderer.send('kdp:moved'),
  open: () => ipcRenderer.send('kdp:open'),
  menu: () => ipcRenderer.send('kdp:menu'),
  stats: () => ipcRenderer.invoke('kdp:stats'),
});
