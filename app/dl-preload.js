'use strict';
// The download window's bridge to the app (see dlwindow.js). No network or file access in the page itself.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdw', {
  init: () => ipcRenderer.invoke('kdw:init'),
  answer: (r) => ipcRenderer.invoke('kdw:answer', r),
  browse: (dir) => ipcRenderer.invoke('kdw:browse', dir),
  job: (id) => ipcRenderer.invoke('kdw:job', id),
  disk: () => ipcRenderer.invoke('kdw:disk'),
  act: (id, action, body) => ipcRenderer.invoke('kdw:act', id, action, body),
  refreshUrl: (id, url) => ipcRenderer.invoke('kdw:refreshUrl', id, url),
  openFile: (file) => ipcRenderer.invoke('kdw:openFile', file),
  showFile: (file, dir) => ipcRenderer.invoke('kdw:showFile', file, dir),
  lang: (l) => ipcRenderer.invoke('kdw:lang', l),
  close: () => ipcRenderer.invoke('kdw:close'),
  exists: (dir, name) => ipcRenderer.invoke('kdw:exists', dir, name),
  freeName: (dir, name) => ipcRenderer.invoke('kdw:freeName', dir, name),
  openExisting: (dir, name) => ipcRenderer.invoke('kdw:openExisting', dir, name),
});
