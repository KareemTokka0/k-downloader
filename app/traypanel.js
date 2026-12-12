'use strict';
// The tray icon's downloads: hovering says how many and how fast; a click opens a small panel above the clock with
// every active download (progress, speed, time left, pause / resume, its own window). It closes when the user
// clicks elsewhere. With nothing to list, a click opens the app as before.
const path = require('path');

const ID = /^[a-f0-9]{12}$/;
const WIDTH = 380;
const ROW = 78;
const CHROME = 92; // the panel's header and footer

// Running first, then those waiting to retry or for their turn, then the paused ones.
const active = (jobs) => {
  const rank = { running: 0, queued: 1, paused: 2 };
  return (jobs || []).filter((j) => j.status in rank).sort((a, b) => rank[a.status] - rank[b.status] || (a.order || 0) - (b.order || 0));
};
const speedText = (b) => (b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB/s` : `${Math.round((b || 0) / 1024)} KB/s`);
function tooltip(jobs, lang) {
  const on = (jobs || []).filter((j) => j.status === 'running');
  if (!on.length) return 'K Downloader by Kareem Waheed';
  const speed = speedText(on.reduce((s, j) => s + (j.speed || 0), 0));
  return lang === 'ar' ? `K Downloader\n${on.length} بيحمّل · ${speed}` : `K Downloader\n${on.length} downloading · ${speed}`;
}
// Above the clock: next to the tray icon, inside the screen's free area whichever side the taskbar is on.
function place(icon, area, size) {
  const x = Math.round(Math.min(Math.max(icon.x + icon.width / 2 - size.width / 2, area.x + 8), area.x + area.width - size.width - 8));
  const below = icon.y < area.y + area.height / 2 && icon.y + icon.height <= area.y + 4;
  const y = below ? area.y + 8 : area.y + area.height - size.height - 8;
  return { x, y: Math.max(area.y + 8, Math.round(y)), ...size };
}

function createTrayPanel({ api, BrowserWindow, ipcMain, screen, icon, getLang, showDownload, showApp, showManager }) {
  let tray = null;
  let win = null;
  let hiddenAt = 0;
  let last = '';

  const jobs = async () => { const r = await api('GET', '/jobs'); return r.status === 200 && r.data ? r.data.jobs || [] : null; };
  async function refreshTip() {
    const list = await jobs();
    const tip = tooltip(list, getLang());
    if (tray && !tray.isDestroyed() && tip !== last) { last = tip; tray.setToolTip(tip); }
  }
  const hide = () => { if (win && !win.isDestroyed() && win.isVisible()) { hiddenAt = Date.now(); win.hide(); } };
  function bounds(count) {
    const b = tray.getBounds();
    const area = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
    return place(b, area, { width: WIDTH, height: Math.min(CHROME + Math.max(1, Math.min(count, 5)) * ROW, area.height - 16) });
  }
  function create() {
    win = new BrowserWindow({
      width: WIDTH, height: CHROME + ROW, show: false, frame: false, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#17181b', icon, title: 'K Downloader',
      webPreferences: { preload: path.join(__dirname, 'tray-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.loadFile(path.join(__dirname, 'ui', 'tray.html'));
    win.on('blur', hide);
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
  async function toggle() {
    // The click that closes the panel first takes its focus away, which already hid it: do not open it again.
    if ((win && !win.isDestroyed() && win.isVisible()) || Date.now() - hiddenAt < 300) { hide(); return; }
    const list = active(await jobs());
    if (!list.length) { showApp(); return; }
    if (!win || win.isDestroyed()) { create(); await new Promise((r) => win.once('ready-to-show', r)); }
    win.setBounds(bounds(list.length));
    win.webContents.send('kdt:shown');
    win.show();
    win.focus();
  }

  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('kdt:list', async (e) => {
    if (!mine(e)) return null;
    const list = await jobs();
    const items = active(list);
    if (list && win.isVisible()) { const b = bounds(items.length); if (b.height !== win.getBounds().height) win.setBounds(b); }
    return { lang: getLang(), offline: list === null, visible: win.isVisible(),
      items: items.map((j) => ({ id: j.id, title: j.title, status: j.status, stage: j.stage, kind: j.kind, percent: j.percent || 0, speed: j.speed || 0, eta: j.eta || 0, size: j.total || j.size || 0, retryIn: j.retryIn || 0, waitingNetwork: Boolean(j.waitingNetwork) })) };
  });
  ipcMain.handle('kdt:act', async (e, id, action) => (mine(e) && ID.test(String(id)) && ['pause', 'resume'].includes(action) ? api('POST', `/jobs/${id}/${action}`, {}) : { status: 400 }));
  ipcMain.handle('kdt:window', (e, id) => { if (mine(e) && ID.test(String(id))) { hide(); showDownload(id); } });
  ipcMain.handle('kdt:open', (e, what) => { if (!mine(e)) return; hide(); if (what === 'manager') showManager(); else if (what === 'app') showApp(); });

  return {
    attach(t) {
      tray = t;
      tray.on('click', () => { toggle().catch(() => {}); });
      tray.on('double-click', () => { hide(); showApp(); });
      setInterval(() => { refreshTip().catch(() => {}); }, 2000).unref();
    },
    toggle, refreshTip,
    window: () => win,
  };
}

module.exports = { createTrayPanel, active, tooltip, place, speedText };
