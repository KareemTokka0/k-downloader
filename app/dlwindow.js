'use strict';
// The download window, like a download manager's: when the browser hands over a download it asks where to save it
// (name, size, folder, recent folders, every drive with its free space; Start / Later / Cancel), then stays as that
// download's progress window (speed, time left, pause / resume, open the file or its folder when done). When a
// drive is too small it says how much is needed and offers the drives that have room. One window per download.

const { BrowserWindow, ipcMain, dialog, shell, app } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = function createDownloadWindows({ api, getSettings, saveSettings, icon }) {
  const wins = new Map(); // job id -> { win, params, answer }

  const lang = () => {
    const s = getSettings().lang;
    if (s === 'ar' || s === 'en') return s;
    return /^ar\b/i.test(app.getLocale() || '') ? 'ar' : 'en';
  };

  function open(id, params, answer) {
    const known = wins.get(id);
    if (known && !known.win.isDestroyed()) {
      if (known.win.isMinimized()) known.win.restore();
      known.win.show(); known.win.focus();
      return known;
    }
    const win = new BrowserWindow({
      width: 560, height: 470, minWidth: 480, minHeight: 400, show: false, resizable: true, maximizable: false, fullscreenable: false,
      backgroundColor: '#17181b', icon, title: 'K Downloader', autoHideMenuBar: true,
      // In front of the browser that started it, until the user has answered.
      alwaysOnTop: Boolean(answer),
      webPreferences: { preload: path.join(__dirname, 'dl-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    const entry = { win, params: params || { id }, answer };
    wins.set(id, entry);
    win.loadFile(path.join(__dirname, 'ui', 'dl.html'), { query: { id } });
    win.once('ready-to-show', () => { win.show(); win.focus(); });
    // Closing the window before answering is Cancel, like closing a Save-as box.
    win.on('closed', () => {
      wins.delete(id);
      if (entry.answer) { const a = entry.answer; entry.answer = null; a({ cancel: true }); }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return entry;
  }

  const entryOf = (e) => [...wins.values()].find((x) => !x.win.isDestroyed() && x.win.webContents === e.sender);

  ipcMain.handle('kdw:init', async (e) => {
    const x = entryOf(e);
    if (!x) return null;
    const s = getSettings();
    const disk = await api('GET', '/disk');
    return {
      params: x.params, asking: Boolean(x.answer), lang: lang(), out: s.out,
      recent: Array.isArray(s.recentDirs) ? s.recentDirs.filter((d) => typeof d === 'string') : [],
      drives: (disk.data && disk.data.drives) || x.params.drives || [],
    };
  });
  ipcMain.handle('kdw:answer', (e, r) => {
    const x = entryOf(e);
    if (!x || !x.answer) return false;
    const a = x.answer; x.answer = null;
    const result = r && typeof r === 'object' ? r : { cancel: true };
    if (!result.cancel && typeof result.dir === 'string' && path.isAbsolute(result.dir)) {
      const s = getSettings();
      const recent = [result.dir, ...(Array.isArray(s.recentDirs) ? s.recentDirs : []).filter((d) => d.toLowerCase() !== result.dir.toLowerCase())].slice(0, 6);
      saveSettings({ recentDirs: recent });
    }
    x.win.setAlwaysOnTop(false);
    a(result);
    if (result.cancel || result.later) setTimeout(() => { if (!x.win.isDestroyed()) x.win.close(); }, 50);
    return true;
  });
  ipcMain.handle('kdw:browse', async (e, dir) => {
    const x = entryOf(e);
    const r = await dialog.showOpenDialog(x ? x.win : undefined, { defaultPath: dir && fs.existsSync(dir) ? dir : getSettings().out, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  // A file of the same name already in the chosen folder: the window asks rename / overwrite / open it.
  const safeName = (n) => typeof n === 'string' && n.length < 200 && !/[<>:"/\\|?*\u0000-\u001f]/.test(n) && !/^\.+$/.test(n);
  ipcMain.handle('kdw:exists', (e, dir, name) => (entryOf(e) && typeof dir === 'string' && path.isAbsolute(dir) && safeName(name) ? fs.existsSync(path.join(dir, name)) : false));
  ipcMain.handle('kdw:freeName', (e, dir, name) => {
    if (!entryOf(e) || typeof dir !== 'string' || !path.isAbsolute(dir) || !safeName(name)) return name;
    const ext = path.extname(name); const base = path.basename(name, ext);
    for (let i = 2; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!fs.existsSync(path.join(dir, n))) return n; }
    return name;
  });
  ipcMain.handle('kdw:openExisting', (e, dir, name) => { if (entryOf(e) && typeof dir === 'string' && path.isAbsolute(dir) && safeName(name) && fs.existsSync(path.join(dir, name))) shell.openPath(path.join(dir, name)); });
  ipcMain.handle('kdw:job', async (e, id) => {
    if (!/^[a-f0-9]{12}$/.test(String(id))) return null;
    const r = await api('GET', `/jobs/${id}`);
    return r.status === 200 ? r.data : { status: r.status === 0 ? 'offline' : 'gone' };
  });
  ipcMain.handle('kdw:disk', async () => { const r = await api('GET', '/disk'); return (r.data && r.data.drives) || []; });
  ipcMain.handle('kdw:act', async (e, id, action, body) => {
    if (!/^[a-f0-9]{12}$/.test(String(id)) || !['pause', 'resume', 'cancel', 'move', 'reveal'].includes(action)) return { status: 400 };
    return api('POST', `/jobs/${id}/${action}`, body || {});
  });
  ipcMain.handle('kdw:openFile', (e, file) => { if (file && fs.existsSync(file)) shell.openPath(file); });
  ipcMain.handle('kdw:showFile', (e, file, dir) => {
    if (file && fs.existsSync(file)) shell.showItemInFolder(file);
    else if (dir && fs.existsSync(dir)) shell.openPath(dir);
  });
  ipcMain.handle('kdw:lang', (e, l) => { if (l === 'ar' || l === 'en') saveSettings({ lang: l }); return lang(); });
  ipcMain.handle('kdw:close', (e) => { const x = entryOf(e); if (x) x.win.close(); });

  return {
    // The helper's Save-as question: resolves with { dir, name } / { later } / { cancel }.
    ask: (p) => new Promise((resolve) => {
      if (!p || !/^[a-f0-9]{12}$/.test(String(p.id))) { resolve({}); return; }
      open(p.id, p, resolve);
    }),
    // Brings a download's window up (a second press on the same link, or "Window" in the Downloads list).
    show: (id) => { if (/^[a-f0-9]{12}$/.test(String(id))) open(id, null, null); return true; },
  };
};
