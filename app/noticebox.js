'use strict';
// Tells the user what must not pass in silence (the helper keeps these notices until they were shown): a finished
// archive that failed its test, with "Download again", and a damaged download list, with how much came back. One small
// box in the corner, without taking the focus; several notices come one after the other. It cannot be switched off.

const { app, BrowserWindow, ipcMain, shell, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const num = (v) => Math.max(0, Math.floor(Number(v)) || 0);

module.exports = function createNoticeBox({ icon, getLang, api, showMain, showDownload, above, log }) {
  let win = null;
  let items = [];
  let quitting = false; // the app closes the box itself: it was perhaps never looked at, so it comes back
  app.on('before-quit', () => { quitting = true; });
  const mine = (e) => Boolean(win && !win.isDestroyed() && e.sender === win.webContents);
  const payload = () => {
    const n = items[0];
    if (!n) return null;
    const file = typeof n.file === 'string' ? n.file : '';
    return { lang: getLang(), id: n.id, kind: n.kind, name: file ? path.basename(file) : '', dir: file ? path.dirname(file) : '', detail: String(n.detail || '').slice(0, 300), read: num(n.read), lost: num(n.lost), more: n.more === true, waiting: items.length - 1 };
  };
  const seen = (id) => api('POST', `/notices/${id}/seen`, {}).catch(() => {});

  function open() {
    const wa = screen.getPrimaryDisplay().workArea;
    const W = 480; const H = 262;
    // Over the "Download complete" box when that one is open.
    const lift = above && above() ? 236 + 8 : 0;
    win = new BrowserWindow({
      width: W, height: H, x: Math.round(wa.x + wa.width - W - 16), y: Math.round(Math.max(wa.y, wa.y + wa.height - H - 16 - lift)),
      show: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, alwaysOnTop: true,
      backgroundColor: '#17181b', icon, title: 'K Downloader', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'notice-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.loadFile(path.join(__dirname, 'ui', 'notice.html'));
    win.once('ready-to-show', () => { if (win && !win.isDestroyed()) win.showInactive(); });
    // Closed in any way: this one was seen; the others come back with the next look.
    win.on('closed', () => { win = null; const [first] = items; items = []; if (first && !quitting) seen(first.id); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
  // The notices the helper still keeps. Those already waiting here are not added twice.
  function show(list) {
    const fresh = (Array.isArray(list) ? list : []).filter((n) => n && ['archive', 'queue'].includes(n.kind) && !items.some((x) => x.id === n.id));
    if (!fresh.length) return;
    items.push(...fresh);
    if (log) for (const n of fresh) log(`notice: ${n.kind} ${n.file ? path.basename(String(n.file)) : ''}${n.kind === 'queue' ? `${num(n.read)} back, ${num(n.lost)} lost` : ''}`);
    if (win && !win.isDestroyed()) win.webContents.send('kdn:update', payload()); else open();
  }
  async function next(n) {
    await seen(n.id);
    items = items.filter((x) => x.id !== n.id);
    if (!win || win.isDestroyed()) return;
    if (items.length) win.webContents.send('kdn:update', payload()); else win.close();
  }

  ipcMain.handle('kdn:init', (e) => (mine(e) ? payload() : null));
  ipcMain.handle('kdn:act', async (e, what, id) => {
    const n = items[0];
    if (!mine(e) || !n || n.id !== id) return false;
    if (what === 'again' && n.kind === 'archive') {
      const r = await api('POST', `/history/${n.entry}/again`, {}).catch(() => null);
      if (!r || r.status !== 200) { if (log) log(`download again refused: ${r ? r.status : 'no answer'}`); return 'failed'; }
      if (log) log(`download again: ${path.basename(String(n.file))}`);
      await next(n);
      if (r.data && r.data.id && showDownload) showDownload(r.data.id);
      return true;
    }
    if (what === 'folder') {
      if (n.file && fs.existsSync(n.file)) shell.showItemInFolder(n.file);
      else if (n.file && fs.existsSync(path.dirname(n.file))) shell.openPath(path.dirname(n.file));
      return true;
    }
    if (what === 'list') { showMain('downloads'); await next(n); return true; }
    if (what === 'close') { await next(n); return true; }
    return false;
  });

  return { show, isOpen: () => Boolean(win && !win.isDestroyed()), window: () => win };
};
