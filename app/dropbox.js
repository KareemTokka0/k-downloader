'use strict';
// The drop box, like a download manager's drop target: a small box that stays on top of every window. A link dropped
// on it from the browser is downloaded (a video page opens the app to pick a quality). It shows how many downloads
// run and their speed. Drag it anywhere (the place is kept); double-click opens K Downloader; right-click: open
// or hide. Off by default; Settings > General turns it on.

const { BrowserWindow, ipcMain, screen, Menu } = require('electron');
const path = require('path');

const SIZE = 84;

module.exports = function createDropBox({ getSettings, saveSettings, getLang, api, onLink, showMain, onHide, log }) {
  let win = null;
  const mine = (e) => Boolean(win && !win.isDestroyed() && e.sender === win.webContents);

  // The kept place, if it is still on a screen; otherwise above the clock.
  function place() {
    const p = getSettings().dropPos;
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      const wa = screen.getDisplayMatching({ x: p.x, y: p.y, width: SIZE, height: SIZE }).workArea;
      if (p.x >= wa.x && p.y >= wa.y && p.x + SIZE <= wa.x + wa.width && p.y + SIZE <= wa.y + wa.height) return { x: p.x, y: p.y };
    }
    const wa = screen.getPrimaryDisplay().workArea;
    return { x: wa.x + wa.width - SIZE - 24, y: wa.y + wa.height - SIZE - 120 };
  }

  function open() {
    if (win && !win.isDestroyed()) return;
    const { x, y } = place();
    win = new BrowserWindow({
      width: SIZE, height: SIZE, x, y, show: false, frame: false, transparent: true, resizable: false, movable: true,
      minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, alwaysOnTop: true,
      title: 'K Downloader drop box',
      webPreferences: { preload: path.join(__dirname, 'drop-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setAlwaysOnTop(true, 'floating');
    win.loadFile(path.join(__dirname, 'ui', 'drop.html'));
    win.once('ready-to-show', () => { if (win && !win.isDestroyed()) win.showInactive(); });
    // A link dropped outside the drop zone must never open as a page in the box.
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('closed', () => { win = null; });
    if (log) log('drop box shown');
  }
  function close() { if (win && !win.isDestroyed()) win.destroy(); win = null; }
  const apply = () => (getSettings().dropBox ? open() : close());

  ipcMain.handle('kdp:init', (e) => (mine(e) ? { lang: getLang() } : null));
  ipcMain.handle('kdp:drop', async (e, text) => {
    if (!mine(e) || typeof text !== 'string' || text.length > 20000) return false;
    const url = (text.match(/https?:\/\/[^\s"'<>]+/i) || [])[0];
    if (!url) return false;
    if (log) log('drop box: a link was dropped');
    await onLink(url);
    return true;
  });
  // Dragging the box: the page sends how far the mouse moved; the place is saved when the mouse is let go.
  ipcMain.on('kdp:move', (e, dx, dy) => {
    if (!mine(e) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const [x, y] = win.getPosition();
    win.setPosition(Math.round(x + dx), Math.round(y + dy));
  });
  ipcMain.on('kdp:moved', (e) => { if (mine(e)) { const [x, y] = win.getPosition(); saveSettings({ dropPos: { x, y } }); } });
  ipcMain.on('kdp:open', (e) => { if (mine(e)) showMain('downloads'); });
  ipcMain.on('kdp:menu', (e) => {
    if (!mine(e)) return;
    const ar = getLang() === 'ar';
    Menu.buildFromTemplate([
      { label: ar ? 'افتح K Downloader' : 'Open K Downloader', click: () => showMain('downloads') },
      { label: ar ? 'خبّي صندوق الإسقاط' : 'Hide the drop box', click: () => { saveSettings({ dropBox: false }); close(); if (onHide) onHide(); } },
    ]).popup({ window: win });
  });
  // How many download and how fast, for the line under the arrow.
  ipcMain.handle('kdp:stats', async (e) => {
    if (!mine(e)) return null;
    const r = await api('GET', '/jobs');
    if (r.status !== 200 || !r.data) return { offline: true };
    const run = (r.data.jobs || []).filter((j) => j.status === 'running');
    const total = run.reduce((s, j) => s + (j.total || j.size || 0), 0);
    const done = run.reduce((s, j) => s + ((j.total || j.size || 0) * (j.percent || 0)) / 100, 0);
    return { running: run.length, speed: run.reduce((s, j) => s + (j.speed || 0), 0), percent: total ? Math.floor((done / total) * 100) : null };
  });

  return { apply, close };
};
