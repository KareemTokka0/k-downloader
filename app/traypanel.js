'use strict';
// The downloads' own tray icon, like IDM's: there while something downloads, gone when nothing does. Hovering says how
// many and how fast; a click opens a small panel above the clock with every active download (progress, speed, time
// left, pause / resume, its own window). It closes when the user clicks elsewhere. The app's own icon opens the app.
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
// An icon inside the screen's free area is not on the taskbar: it sits in Windows' popup of hidden icons.
const inPopup = (icon, area) => icon.width > 0 && icon.y >= area.y && icon.y + icon.height <= area.y + area.height && icon.x >= area.x && icon.x + icon.width <= area.x + area.width;
const POPUP = 188; // from any icon in that popup to the popup's left edge: at most four 40-pixel columns and its margin
// Above the clock: next to the tray icon, inside the screen's free area whichever side the taskbar is on. The popup
// of hidden icons stays open above every other window, so there the panel goes beside it, never under it.
function place(icon, area, size) {
  if (inPopup(icon, area)) {
    const left = icon.x - POPUP - size.width;
    const nearTop = icon.y + icon.height / 2 < area.y + area.height / 2;
    const x = left >= area.x + 8 ? left : Math.min(icon.x + icon.width + POPUP, area.x + area.width - size.width - 8);
    return { x: Math.round(x), y: Math.round(nearTop ? area.y + 8 : Math.max(area.y + 8, area.y + area.height - size.height - 8)), ...size };
  }
  const x = Math.round(Math.min(Math.max(icon.x + icon.width / 2 - size.width / 2, area.x + 8), area.x + area.width - size.width - 8));
  const below = icon.y < area.y + area.height / 2 && icon.y + icon.height <= area.y + 4;
  const y = below ? area.y + 8 : area.y + area.height - size.height - 8;
  return { x, y: Math.max(area.y + 8, Math.round(y)), ...size };
}

// Rows keep their places while the panel is open: a download paused there must not slide away and leave another one
// under the mouse. New ones are added at the end.
function steady(items, order) {
  for (const j of items) if (!order.includes(j.id)) order.push(j.id);
  return [...items].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

const LINGER = 4000; // ms without a running download before the icon goes: one ending as the next starts never blinks

const SETTLE = 600; // ms after opening in which losing the focus is Windows closing its popup, not the user

// makeTray() puts the icon in the tray and returns it.
function createTrayPanel({ api, BrowserWindow, ipcMain, screen, icon, makeTray, getLang, showDownload, showApp, showManager, log = () => {} }) {
  let tray = null;
  let seenAt = 0; // when something was last downloading
  let timers = [];
  let checking = false;
  let win = null;
  let hiddenAt = 0;
  let last = '';
  let shownAt = 0;
  let order = [];
  let away = 0; // since when the open panel is without the focus and the mouse

  const jobs = async () => { const r = await api('GET', '/jobs'); return r.status === 200 && r.data ? r.data.jobs || [] : null; };
  const open = () => Boolean(win && !win.isDestroyed() && win.isVisible());
  function show() {
    tray = makeTray();
    last = '';
    tray.on('click', () => { toggle().catch((err) => log(`tray panel failed: ${err && err.message}`)); });
    tray.on('right-click', () => { toggle().catch((err) => log(`tray panel failed: ${err && err.message}`)); });
    log('downloads icon shown');
  }
  function remove(why) {
    if (!tray) return;
    if (!tray.isDestroyed()) tray.destroy();
    tray = null;
    log(`downloads icon removed (${why})`);
  }
  async function refresh() {
    if (checking) return;
    checking = true;
    try {
      const list = await jobs();
      const running = (list || []).some((j) => j.status === 'running');
      if (running) { seenAt = Date.now(); if (!tray || tray.isDestroyed()) show(); }
      // Pausing the last one from the open panel must not take the icon and its Resume button away.
      else if (tray && !open() && Date.now() - seenAt >= LINGER) remove(list ? 'nothing is downloading' : 'the helper does not answer');
      if (tray && !tray.isDestroyed()) { const tip = tooltip(list, getLang()); if (tip !== last) { last = tip; tray.setToolTip(tip); } }
    } finally { checking = false; }
  }
  const hide = (why) => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    hiddenAt = Date.now(); win.hide();
    log(`tray panel closed (${why}) after ${hiddenAt - shownAt} ms`);
  };
  function onBlur() {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    if (Date.now() - shownAt >= SETTLE) { hide('click elsewhere'); return; }
    log(`tray panel lost the focus ${Date.now() - shownAt} ms after opening: kept open`);
    setTimeout(() => { if (win && !win.isDestroyed() && win.isVisible()) win.focus(); }, 150);
  }
  // Without the focus no blur will come; then the mouse staying away for a while closes it.
  function watch() {
    if (!win || win.isDestroyed() || !win.isVisible() || win.isFocused()) { away = 0; return; }
    const p = screen.getCursorScreenPoint(); const b = win.getBounds();
    if (p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height) { away = 0; return; }
    if (!away) away = Date.now(); else if (Date.now() - away > 5000) { away = 0; hide('left alone'); }
  }
  let at = { x: 0, y: 0, width: 0, height: 0 }; // where the icon is, or was
  function bounds(count) {
    if (tray && !tray.isDestroyed()) at = tray.getBounds();
    const b = at;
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
    win.on('blur', onBlur);
    win.on('closed', () => { win = null; });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }
  async function toggle() {
    // The click that closes the panel first takes its focus away, which already hid it: do not open it again.
    if ((win && !win.isDestroyed() && win.isVisible()) || Date.now() - hiddenAt < 300) { hide('icon clicked'); return; }
    const list = active(await jobs());
    if (!list.length) { showApp(); return; }
    if (!tray || tray.isDestroyed()) return;
    if (!win || win.isDestroyed()) { create(); await new Promise((r) => win.once('ready-to-show', r)); }
    order = [];
    away = 0;
    shownAt = Date.now();
    win.setBounds(bounds(list.length));
    win.webContents.send('kdt:shown');
    win.show();
    win.focus();
    const i = at; const b = win.getBounds();
    log(`tray panel opened at ${b.x},${b.y} ${b.width}x${b.height}; icon at ${i.x},${i.y}; focus ${win.isFocused()}`);
  }

  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('kdt:list', async (e) => {
    if (!mine(e)) return null;
    const list = await jobs();
    const items = steady(active(list), order);
    if (list && win.isVisible()) { const b = bounds(items.length); if (b.height !== win.getBounds().height) win.setBounds(b); }
    return { lang: getLang(), offline: list === null, visible: win.isVisible(),
      items: items.map((j) => ({ id: j.id, title: j.title, status: j.status, pausing: Boolean(j.pausing), diskBusy: Boolean(j.diskBusy), stage: j.stage, kind: j.kind, percent: j.percent || 0, speed: j.speed || 0, eta: j.eta || 0, size: j.total || j.size || 0, retryIn: j.retryIn || 0, waitingNetwork: Boolean(j.waitingNetwork) })) };
  });
  ipcMain.handle('kdt:act', async (e, id, action) => (mine(e) && ID.test(String(id)) && ['pause', 'resume'].includes(action) ? api('POST', `/jobs/${id}/${action}`, {}) : { status: 400 }));
  ipcMain.handle('kdt:window', (e, id) => { if (mine(e) && ID.test(String(id))) { hide('a window opened'); showDownload(id); } });
  ipcMain.handle('kdt:open', (e, what) => { if (!mine(e)) return; hide(String(what)); if (what === 'manager') showManager(); else if (what === 'app') showApp(); });

  return {
    start() {
      if (timers.length) return;
      timers = [setInterval(watch, 500), setInterval(() => { refresh().catch(() => {}); }, 1500)];
      timers.forEach((t) => t.unref());
      refresh().catch(() => {});
    },
    stop() { timers.forEach(clearInterval); timers = []; remove('closing'); },
    toggle, refresh, hide, icon: () => tray,
    window: () => win,
  };
}

module.exports = { createTrayPanel, active, tooltip, place, steady, inPopup, speedText, SETTLE, LINGER };
