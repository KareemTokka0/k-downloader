'use strict';
// The "Download complete" box, like a download manager's: the file, its size and folder, with Open, Open folder and
// Close. It comes for every finished download, also one started without its window; downloads that finish together
// share one box ("and 2 more"). It appears in the corner without taking the focus, so it never interrupts typing.
// Settings > General turns it off (so does "Don't show this again" in the box).

const { BrowserWindow, ipcMain, shell, screen } = require('electron');
const fs = require('fs');
const path = require('path');

module.exports = function createDoneBox({ icon, getLang, saveSettings, showMain, log }) {
  let win = null;
  let items = [];
  const mine = (e) => Boolean(win && !win.isDestroyed() && e.sender === win.webContents);
  const payload = () => ({ lang: getLang(), items: items.map((x) => ({ file: x.file, size: x.size || 0, name: path.basename(x.file), dir: path.dirname(x.file) })) });

  function show(item) {
    if (!item || typeof item.file !== 'string' || !item.file) return;
    items = [item, ...items.filter((x) => x.file !== item.file)].slice(0, 30);
    if (log) log(`done box: ${path.basename(item.file)}${items.length > 1 ? ` (+${items.length - 1})` : ''}`);
    if (win && !win.isDestroyed()) { win.webContents.send('kdd:update', payload()); if (!win.isVisible()) win.showInactive(); return; }
    const wa = screen.getPrimaryDisplay().workArea;
    const W = 460; const H = 236;
    win = new BrowserWindow({
      width: W, height: H, x: Math.round(wa.x + wa.width - W - 16), y: Math.round(wa.y + wa.height - H - 16),
      show: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, alwaysOnTop: true,
      backgroundColor: '#17181b', icon, title: getLang() === 'ar' ? 'التحميل خلص' : 'Download complete', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'done-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.loadFile(path.join(__dirname, 'ui', 'done.html'));
    win.once('ready-to-show', () => { if (win && !win.isDestroyed()) win.showInactive(); });
    win.on('closed', () => { win = null; items = []; });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }

  ipcMain.handle('kdd:init', (e) => (mine(e) ? payload() : null));
  ipcMain.handle('kdd:act', (e, what, file) => {
    if (!mine(e)) return false;
    if (what === 'close') { win.close(); return true; }
    if (what === 'never' || what === 'again') { saveSettings({ doneDialog: what === 'again' }); return true; }
    if (what === 'list') { showMain('downloads'); win.close(); return true; }
    // Only a file this box was told about.
    const known = items.find((x) => x.file === file);
    if (!known) return false;
    if (what === 'open' && fs.existsSync(file)) shell.openPath(file);
    if (what === 'folder') { if (fs.existsSync(file)) shell.showItemInFolder(file); else if (fs.existsSync(path.dirname(file))) shell.openPath(path.dirname(file)); }
    win.close();
    return true;
  });

  return { show, isOpen: () => Boolean(win && !win.isDestroyed()), close: () => { if (win && !win.isDestroyed()) win.close(); } };
};
