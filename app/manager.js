'use strict';
// The downloads manager, like a download manager's main window: every download in one list (name, size, progress,
// speed, time left, status, folder), filtered by category, sorted by any column, reordered by dragging, with the
// queue's controls (start / stop, how many at once, speed limit), a save folder per category, and the scheduler
// (start the queue at a time; when it is done: nothing, sleep or shut down). The scheduler itself runs here too.

const { BrowserWindow, ipcMain, dialog, shell, app, Notification } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { classify } = require('./clipwatch.js');

const ACTIONS = ['pause', 'resume', 'cancel', 'restart', 'up', 'down', 'limit', 'later', 'remove', 'reveal', 'queue'];
const QID = /^(main|q[a-z0-9]{6,12})$/;

module.exports = function createManager({ api, getSettings, saveSettings, icon, showDownload, log }) {
  let win = null;
  const lang = () => {
    const s = getSettings().lang;
    if (s === 'ar' || s === 'en') return s;
    return /^ar\b/i.test(app.getLocale() || '') ? 'ar' : 'en';
  };
  const schedule = () => ({ on: false, time: '02:00', after: 'nothing', ...(getSettings().schedule || {}) });
  const notify = (title, body) => { try { if (Notification.isSupported()) new Notification({ title, body, icon, silent: true }).show(); } catch { /* no notifications */ } };

  function show() {
    if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); return; }
    win = new BrowserWindow({
      width: 1100, height: 640, minWidth: 820, minHeight: 420, show: false, backgroundColor: '#17181b', icon,
      title: 'K Downloader — Downloads', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'manager-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.loadFile(path.join(__dirname, 'ui', 'manager.html'));
    win.once('ready-to-show', () => { win.show(); win.focus(); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('closed', () => { win = null; });
  }
  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  const validId = (id) => /^[a-f0-9]{12}$/.test(String(id));

  ipcMain.handle('kdm:init', async (e) => {
    if (!mine(e)) return null;
    const q = await api('GET', '/queue');
    return { lang: lang(), queue: q.data || {}, schedule: schedule(), out: getSettings().out, notifyDone: getSettings().notifyDone !== false };
  });
  ipcMain.handle('kdm:list', async (e) => {
    if (!mine(e)) return null;
    const [j, h, q] = await Promise.all([api('GET', '/jobs'), api('GET', '/history'), api('GET', '/queue')]);
    if (j.status !== 200) return { offline: true };
    return { jobs: j.data.jobs || [], history: ((h.data && h.data.entries) || []).slice(0, 400), queue: q.data || {} };
  });
  ipcMain.handle('kdm:act', async (e, id, action, body) => {
    if (!mine(e) || !validId(id) || !ACTIONS.includes(action)) return { status: 400 };
    return api('POST', `/jobs/${id}/${action}`, body || {});
  });
  ipcMain.handle('kdm:history', async (e, id, action) => {
    if (!mine(e) || !validId(id) || !['remove', 'reveal'].includes(action)) return { status: 400 };
    return api('POST', `/history/${id}/${action}`, {});
  });
  ipcMain.handle('kdm:order', async (e, ids) => (mine(e) && Array.isArray(ids) ? api('POST', '/queue/order', { ids: ids.filter(validId) }) : null));
  ipcMain.handle('kdm:queue', async (e, cmd, queue) => (mine(e) && ['start', 'stop'].includes(cmd) ? (await api('POST', `/queue/${cmd}`, { queue: QID.test(String(queue)) ? queue : 'main' })).data : null));
  // Named queues: create, change (name, at once, schedule), delete (its items go to the main queue).
  ipcMain.handle('kdm:queues', async (e, op, id, body) => {
    if (!mine(e)) return null;
    if (op === 'create') return (await api('POST', '/queues', { name: String((body && body.name) || '').slice(0, 60), maxParallel: body && body.maxParallel })).data;
    if (!QID.test(String(id))) return null;
    if (op === 'update') return (await api('POST', `/queues/${id}`, body && typeof body === 'object' ? body : {})).data;
    if (op === 'delete') return (await api('POST', `/queues/${id}/delete`, {})).data;
    return null;
  });
  ipcMain.handle('kdm:config', async (e, body) => (mine(e) && body && typeof body === 'object' ? (await api('POST', '/queue/config', body)).data : null));
  ipcMain.handle('kdm:schedule', (e, patch) => {
    if (!mine(e) || !patch || typeof patch !== 'object') return schedule();
    const s = schedule();
    if (typeof patch.on === 'boolean') s.on = patch.on;
    if (typeof patch.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.time)) s.time = patch.time;
    if (['nothing', 'sleep', 'shutdown'].includes(patch.after)) s.after = patch.after;
    saveSettings({ schedule: s });
    return s;
  });
  ipcMain.handle('kdm:browse', async (e, dir) => {
    if (!mine(e)) return '';
    const r = await dialog.showOpenDialog(win, { defaultPath: dir && fs.existsSync(dir) ? dir : getSettings().out, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  ipcMain.handle('kdm:open', (e, file) => { if (mine(e) && file && fs.existsSync(file)) shell.openPath(file); });
  ipcMain.handle('kdm:folder', (e, file, dir) => {
    if (!mine(e)) return;
    if (file && fs.existsSync(file)) shell.showItemInFolder(file);
    else if (dir && fs.existsSync(dir)) shell.openPath(dir);
  });
  // Deleting a file sends it to the Recycle Bin, so a wrong click can be undone.
  ipcMain.handle('kdm:trash', async (e, file) => {
    if (!mine(e) || !file || !fs.existsSync(file)) return false;
    try { await shell.trashItem(file); return true; } catch { return false; }
  });
  // Export the links of the downloads shown (one per line), or import such a list into the queue.
  ipcMain.handle('kdm:export', async (e, urls) => {
    if (!mine(e) || !Array.isArray(urls)) return 0;
    const list = urls.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(getSettings().out, 'K Downloader links.txt'), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return 0;
    fs.writeFileSync(r.filePath, list.join('\r\n') + '\r\n');
    return list.length;
  });
  ipcMain.handle('kdm:import', async (e, later) => {
    if (!mine(e)) return 0;
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Text', extensions: ['txt', 'csv'] }, { name: 'All', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return 0;
    let text = '';
    try { const st = fs.statSync(r.filePaths[0]); if (st.size > 2 * 1024 * 1024) return 0; text = fs.readFileSync(r.filePaths[0], 'utf8'); } catch { return 0; }
    const urls = [...new Set((text.match(/https?:\/\/[^\s"'<>]+/g) || []))].slice(0, 500);
    let n = 0;
    for (const url of urls) {
      const c = classify(url);
      const name = c && c.kind === 'file' ? c.name : '';
      const body = c && c.kind === 'video'
        ? { url, title: url, option: { kind: 'video', height: 2160 }, fallbackToFile: true, later: later !== false }
        : { url, title: name || url, option: { kind: 'file', name }, later: later !== false };
      const res = await api('POST', '/download', body);
      if (res.status === 200) n += 1;
    }
    return n;
  });
  ipcMain.handle('kdm:prefs', (e, patch) => {
    if (!mine(e) || !patch || typeof patch !== 'object') return { notifyDone: getSettings().notifyDone !== false };
    if (typeof patch.notifyDone === 'boolean') saveSettings({ notifyDone: patch.notifyDone });
    return { notifyDone: getSettings().notifyDone !== false };
  });
  ipcMain.handle('kdm:window', (e, id) => { if (mine(e) && validId(id)) showDownload(id); });
  ipcMain.handle('kdm:lang', (e, l) => { if (l === 'ar' || l === 'en') saveSettings({ lang: l }); return lang(); });

  /* ---------- scheduler and "when the queue is done" ---------- */

  // A notice when a file finishes (click: show it in its folder), like a download manager's "download complete".
  let doneSeen = null;
  async function noticeDone() {
    const r = await api('GET', '/jobs');
    if (r.status !== 200 || !r.data) return;
    const done = (r.data.jobs || []).filter((j) => j.status === 'done' && j.file);
    if (doneSeen === null) { doneSeen = new Set(done.map((j) => j.id)); return; }
    for (const j of done) {
      if (doneSeen.has(j.id)) continue;
      doneSeen.add(j.id);
      if (getSettings().notifyDone === false) continue;
      try {
        if (!Notification.isSupported()) continue;
        const n = new Notification({ title: lang() === 'ar' ? 'التحميل خلص' : 'Download complete', body: path.basename(j.file), icon, silent: false });
        n.on('click', () => { if (fs.existsSync(j.file)) shell.showItemInFolder(j.file); });
        n.show();
      } catch { /* no notifications */ }
    }
  }
  let lastFinished = null;
  let shutdownPending = false;
  // Every queue has its own schedule: start at a time each day; when it is done, nothing, sleep or shut down.
  const lastFinishedOf = {};
  async function tick() {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const q = await api('GET', '/queue');
    if (q.status !== 200 || !q.data || !Array.isArray(q.data.queues)) return;
    // The schedule of 3.14.2 (in the app's settings) becomes the main queue's, once.
    const old = getSettings().schedule;
    if (old && old.on && !getSettings().scheduleMoved) { await api('POST', '/queues/main', { schedule: old }); saveSettings({ scheduleMoved: true }); return; }
    const ran = { ...(getSettings().scheduleRanQ || {}) };
    for (const queue of q.data.queues) {
      const s = queue.schedule || {};
      if (s.on && hhmm === s.time && ran[queue.id] !== today) {
        ran[queue.id] = today; saveSettings({ scheduleRanQ: ran });
        const r = await api('POST', '/queue/start', { queue: queue.id });
        const w = r.data && (r.data.queues || []).find((x) => x.id === queue.id);
        if (log) log(`scheduler: queue ${queue.id} started at ${hhmm} (${w ? w.waiting : '?'} waiting)`);
      }
      const f = Number(queue.finishedAt) || 0;
      if (lastFinishedOf[queue.id] === undefined) { lastFinishedOf[queue.id] = f; continue; } // a finish from before the app started is not acted on
      if (f <= lastFinishedOf[queue.id]) continue;
      lastFinishedOf[queue.id] = f;
      await whenDone(s, queue);
    }
  }
  async function whenDone(s, queue) {
    if (log) log(`queue ${queue.id} done`);
    const ar = lang() === 'ar';
    if (s.after === 'sleep') {
      if (log) log('queue done: sleep');
      notify('K Downloader', ar ? 'الطابور خلص. الجهاز هينام.' : 'The queue is done. The PC goes to sleep.');
      setTimeout(() => execFile('rundll32.exe', ['powrprof.dll,SetSuspendState', '0', '1', '0'], { windowsHide: true }, () => {}), 15000);
    } else if (s.after === 'shutdown') {
      if (log) log('queue done: shutdown in 60 s');
      shutdownPending = true;
      execFile('shutdown.exe', ['/s', '/t', '60', '/c', ar ? 'K Downloader خلّص الطابور. الجهاز هيقفل خلال دقيقة. لإلغاء القفل: أيقونة K Downloader > إلغاء قفل الجهاز.' : 'K Downloader finished the queue. Windows shuts down in one minute. To stop it: K Downloader tray icon > Cancel shutdown.'], { windowsHide: true }, () => {});
      notify('K Downloader', ar ? 'الطابور خلص. الجهاز هيقفل خلال دقيقة (إلغاء من أيقونة البرنامج).' : 'The queue is done. Windows shuts down in one minute (cancel from the tray icon).');
    } else notify('K Downloader', ar ? 'الطابور خلص.' : 'The queue is done.');
  }
  setInterval(() => { tick().catch(() => {}); }, 5000);
  setInterval(() => { noticeDone().catch(() => {}); }, 3000);

  return {
    show,
    shutdownPending: () => shutdownPending,
    cancelShutdown() { shutdownPending = false; execFile('shutdown.exe', ['/a'], { windowsHide: true }, () => {}); },
  };
};
