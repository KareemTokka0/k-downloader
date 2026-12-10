'use strict';
// The clipboard popup's bridge to the app (see clipwatch.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdc', {
  init: () => ipcRenderer.invoke('kdc:init'),
  answer: (yes) => ipcRenderer.invoke('kdc:answer', Boolean(yes)),
});
