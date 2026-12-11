'use strict';
// The downloads manager's bridge to the app (see manager.js). No network or file access in the page itself.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kdm', {
  init: () => ipcRenderer.invoke('kdm:init'),
  list: () => ipcRenderer.invoke('kdm:list'),
  act: (id, action, body) => ipcRenderer.invoke('kdm:act', id, action, body),
  history: (id, action) => ipcRenderer.invoke('kdm:history', id, action),
  order: (ids) => ipcRenderer.invoke('kdm:order', ids),
  queue: (cmd, queue) => ipcRenderer.invoke('kdm:queue', cmd, queue),
  queues: (op, id, body) => ipcRenderer.invoke('kdm:queues', op, id, body),
  config: (body) => ipcRenderer.invoke('kdm:config', body),
  schedule: (patch) => ipcRenderer.invoke('kdm:schedule', patch),
  browse: (dir) => ipcRenderer.invoke('kdm:browse', dir),
  open: (file) => ipcRenderer.invoke('kdm:open', file),
  folder: (file, dir) => ipcRenderer.invoke('kdm:folder', file, dir),
  trash: (file) => ipcRenderer.invoke('kdm:trash', file),
  window: (id) => ipcRenderer.invoke('kdm:window', id),
  lang: (l) => ipcRenderer.invoke('kdm:lang', l),
  exportList: (urls) => ipcRenderer.invoke('kdm:export', urls),
  importList: (later) => ipcRenderer.invoke('kdm:import', later),
  prefs: (patch) => ipcRenderer.invoke('kdm:prefs', patch),
  grab: (body) => ipcRenderer.invoke('kdm:grab', body),
  batch: (body) => ipcRenderer.invoke('kdm:batch', body),
  pattern: (p) => ipcRenderer.invoke('kdm:pattern', p),
});
