'use strict';
// The download window, like a download manager's: when the browser hands over a download it asks where to save it
// (name, size, folder, recent folders, every drive with its free space; Start / Later / Cancel), then stays as that
// download's progress window (speed, time left, pause / resume, open the file or its folder when done). When a
// drive is too small it says how much is needed and offers the drives that have room. One window per download.

const { BrowserWindow, ipcMain, dialog, shell, app } = require('electron');
const fs = require('fs');
const path = require('path');
const { findAgain, identity } = require('./jobfind.js');

module.exports = function createDownloadWindows({ api, getSettings, saveSettings, icon, log }) {
  const wins = new Map(); // job id -> { win, params, answer }

  const lang = () => {
    const s = getSettings().lang;
    if (s === 'ar' || s === 'en') return s;
    return /^ar\b/i.test(app.getLocale() || '') ? 'ar' : 'en';
  };

  // Windows does not let an app hidden in the tray take the focus: a window it opens lands behind the browser (Karim
  // saw nothing in 3.14.1 and 3.14.2). So the window is put on top of everything for a few seconds, raised and its
  // taskbar button flashes. A Save-as window stays on top until it is answered.
  function front(entry) {
    const { win } = entry;
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.setAlwaysOnTop(true, 'screen-saver');
    win.show();
    win.moveTop();
    try { app.focus({ steal: true }); } catch { /* older Electron */ }
    win.focus();
    win.flashFrame(true);
    clearTimeout(entry.topTimer);
    entry.topTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      win.flashFrame(false);
      win.setAlwaysOnTop(Boolean(entry.answer), 'pop-up-menu');
    }, 4000);
  }

  function open(id, params, answer) {
    const known = wins.get(id);
    if (known && !known.win.isDestroyed()) {
      if (answer && !known.answer) { known.answer = answer; if (params) known.params = params; }
      front(known);
      return known;
    }
    const win = new BrowserWindow({
      width: 600, height: 660, minWidth: 480, minHeight: 420, show: false, resizable: true, maximizable: false, fullscreenable: false,
      backgroundColor: '#17181b', icon, title: 'K Downloader', autoHideMenuBar: true,
      // In front of the browser that started it, until the user has answered.
      alwaysOnTop: Boolean(answer),
      webPreferences: { preload: path.join(__dirname, 'dl-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    // id: the download this window follows now. It changes when the same download comes back under another id.
    const p = params || { id };
    const entry = { id, win, params: p, answer, known: p.url ? { url: p.url, title: p.name || p.title || '', out: p.dir || '', file: '', kind: p.kind === 'file' ? 'file' : '' } : null };
    wins.set(id, entry);
    win.loadFile(path.join(__dirname, 'ui', 'dl.html'), { query: { id } });
    win.once('ready-to-show', () => front(entry));
    win.on('focus', () => win.flashFrame(false));
    // Closing the window before answering is Cancel, like closing a Save-as box.
    win.on('closed', () => {
      if (wins.get(entry.id) === entry) wins.delete(entry.id);
      if (entry.answer) { const a = entry.answer; entry.answer = null; a({ cancel: true }); }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return entry;
  }

  const entryOf = (e) => [...wins.values()].find((x) => !x.win.isDestroyed() && x.win.webContents === e.sender);

  // 3.16.0: "Next time start right away, without this window" for a site or a file type, chosen in this window.
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
  const extOf = (n) => ((String(n || '').match(/\.([a-z0-9]{1,8})$/i) || [])[1] || '').toLowerCase();
  const rules = () => (Array.isArray(getSettings().silentRules) ? getSettings().silentRules : []);
  const silentFor = (p) => rules().find((r) => (r.type === 'host' && r.value === hostOf(p.url)) || (r.type === 'ext' && r.value === extOf(p.name)));
  function remember(r) {
    if (!r || !['host', 'ext'].includes(r.type) || typeof r.value !== 'string' || !/^[a-z0-9.-]{1,200}$/.test(r.value)) return;
    if (rules().some((x) => x.type === r.type && x.value === r.value)) return;
    saveSettings({ silentRules: [...rules(), { type: r.type, value: r.value }].slice(-50) });
    if (log) log(`download window: start without the window for ${r.type} ${r.value}`);
  }
  // A free name in the folder, like Save-as would offer: "name (2).ext".
  function freeIn(dir, name) {
    if (!fs.existsSync(path.join(dir, name))) return name;
    const ext = path.extname(name); const base = path.basename(name, ext);
    for (let i = 2; i < 1000; i++) { const n = `${base} (${i})${ext}`; if (!fs.existsSync(path.join(dir, n))) return n; }
    return name;
  }

  ipcMain.handle('kdw:init', async (e) => {
    const x = entryOf(e);
    if (!x) return null;
    const s = getSettings();
    const disk = await api('GET', '/disk');
    return {
      params: x.params, asking: Boolean(x.answer), lang: lang(), out: s.out, host: hostOf(x.params.url), ext: extOf(x.params.name),
      recent: Array.isArray(s.recentDirs) ? s.recentDirs.filter((d) => typeof d === 'string') : [],
      drives: (disk.data && disk.data.drives) || x.params.drives || [],
    };
  });
  ipcMain.handle('kdw:answer', (e, r) => {
    const x = entryOf(e);
    if (!x || !x.answer) return false;
    const a = x.answer; x.answer = null;
    const result = r && typeof r === 'object' ? r : { cancel: true };
    // Already in the list: this one is dropped and that one's window comes up.
    const go = x.params.have && x.params.have.state === 'list' && result.cancel && result.go === true ? x.params.have.id : '';
    delete result.go;
    if (!result.cancel && result.remember) remember(result.remember);
    delete result.remember;
    if (!result.cancel && typeof result.dir === 'string' && path.isAbsolute(result.dir)) {
      const s = getSettings();
      const recent = [result.dir, ...(Array.isArray(s.recentDirs) ? s.recentDirs : []).filter((d) => d.toLowerCase() !== result.dir.toLowerCase())].slice(0, 6);
      saveSettings({ recentDirs: recent });
    }
    x.win.setAlwaysOnTop(false);
    a(result);
    if (go && /^[a-f0-9]{12}$/.test(go)) setTimeout(() => open(go, null, null), 100);
    if (log && result.keep) log('download window: kept the file already here');
    // Started "without the window": it goes on in the list; the "Download complete" box says when it is done.
    if (result.cancel || result.later || (r && r.remember)) setTimeout(() => { if (!x.win.isDestroyed()) x.win.close(); }, 50);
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
  // The window's download, whatever its id is now: when the id is gone (the helper restarted), the same download is
  // looked for by its link or its file, and the window goes on with it.
  ipcMain.handle('kdw:job', async (e) => {
    const x = entryOf(e);
    if (!x) return null;
    let r = await api('GET', `/jobs/${x.id}`);
    if (r.status === 404) {
      const list = await api('GET', '/jobs');
      const j = list.status === 200 && list.data ? findAgain(list.data.jobs, x.known) : null;
      if (list.status !== 200) return { status: 'offline' };
      if (!j || !/^[a-f0-9]{12}$/.test(j.id)) return { status: 'gone' };
      if (log) log(`download window: ${x.id} is ${j.id} now`);
      if (wins.get(x.id) === x) wins.delete(x.id);
      x.id = j.id;
      if (!wins.has(j.id)) wins.set(j.id, x);
      r = await api('GET', `/jobs/${j.id}`);
    }
    if (r.status !== 200) return { status: r.status === 404 ? 'gone' : 'offline' };
    x.known = identity(r.data);
    return r.data;
  });
  ipcMain.handle('kdw:disk', async () => { const r = await api('GET', '/disk'); return (r.data && r.data.drives) || []; });
  // 3.16.0: which drive suits this download best (an SSD with room before a hard disk), for the note in the window.
  ipcMain.handle('kdw:advice', async (e, size, dir) => {
    if (!entryOf(e)) return null;
    const q = `size=${Math.max(0, Math.floor(Number(size) || 0))}&dir=${encodeURIComponent(typeof dir === 'string' ? dir.slice(0, 1000) : '')}`;
    const r = await api('GET', `/disk/advice?${q}`);
    return r.status === 200 ? r.data : null;
  });
  // 3.16.0: another address of the same file (a mirror); the helper checks its size first (409 { error: 'size' }).
  ipcMain.handle('kdw:mirror', async (e, url) => {
    const x = entryOf(e);
    if (!x || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\/\S+$/i.test(url.trim())) return { status: 400, data: { error: 'bad url' } };
    return api('POST', `/jobs/${x.id}/mirrors`, { url: url.trim() });
  });
  ipcMain.handle('kdw:act', async (e, action, body) => {
    const x = entryOf(e);
    if (!x || !['pause', 'resume', 'cancel', 'move', 'reveal'].includes(action)) return { status: 400 };
    return api('POST', `/jobs/${x.id}/${action}`, body || {});
  });
  // K7: a fresh link for a download whose file-host link expired. The helper checks the new link's size against
  // the job's (409 { error: 'size', size } when it is another file) and resumes from the partial.
  ipcMain.handle('kdw:refreshUrl', async (e, url) => {
    const x = entryOf(e);
    if (!x || typeof url !== 'string' || url.length > 8192 || !/^https?:\/\/\S+$/i.test(url.trim())) return { status: 400, data: { error: 'bad url' } };
    return api('POST', `/jobs/${x.id}/url`, { url: url.trim() });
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
      // A site or file type chosen to start without the window: the usual folder, a free name, no window.
      const rule = p.kind === 'file' && typeof p.dir === 'string' && path.isAbsolute(p.dir) && p.name ? silentFor(p) : null;
      if (rule) {
        let name = p.name;
        try { fs.mkdirSync(p.dir, { recursive: true }); name = freeIn(p.dir, p.name); } catch { /* the helper says if the folder is wrong */ }
        if (log) log(`download window: ${rule.type} ${rule.value} starts without the window`);
        resolve({ dir: p.dir, name });
        return;
      }
      open(p.id, p, resolve);
    }),
    isOpen: (id) => { const x = wins.get(id); return Boolean(x && !x.win.isDestroyed() && x.win.isVisible()); },
    // Brings a download's window up (a second press on the same link, or "Window" in the Downloads list).
    show: (id) => { if (/^[a-f0-9]{12}$/.test(String(id))) open(id, null, null); return true; },
  };
};
