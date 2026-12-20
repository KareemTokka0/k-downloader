'use strict';
// The Downloads page of the main window (ui/downloads.js) talks to the app here: every download in one list, the
// queue's controls, a save folder per category, site logins, and the scheduler (start the queue at a time; when it is
// done: nothing, sleep or shut down), which runs here too, with the "Download complete" box and the queue's report.
// Since 3.16.0 there is no separate manager window: everything that opened it opens the main window on Downloads.

const { ipcMain, dialog, shell, app, Notification } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { classify } = require('./clipwatch.js');
const { createSounds, normalize: soundPrefs } = require('./sounds.js');

const ACTIONS = ['pause', 'resume', 'cancel', 'restart', 'up', 'down', 'limit', 'later', 'remove', 'reveal', 'queue', 'url', 'moveto', 'mirrors', 'again'];
const QID = /^(main|q[a-z0-9]{6,12})$/;

module.exports = function createManager({ api, getSettings, saveSettings, icon, showDownload, log, getWin, showMain, onPrefs, doneBox, noticeBox, isWindowOpen }) {
  const lang = () => {
    const s = getSettings().lang;
    if (s === 'ar' || s === 'en') return s;
    return /^ar\b/i.test(app.getLocale() || '') ? 'ar' : 'en';
  };
  const notify = (title, body) => { try { if (Notification.isSupported()) new Notification({ title, body, icon, silent: true }).show(); } catch { /* no notifications */ } };
  // K2: a sound when a file is done, when one fails, and when a queue is done (each can be switched off).
  const sounds = createSounds({ getPrefs: () => getSettings().sounds, log });
  const prefs = () => ({ notifyDone: getSettings().notifyDone !== false, sounds: soundPrefs(getSettings().sounds), doneDialog: getSettings().doneDialog !== false, dropBox: Boolean(getSettings().dropBox) });
  // K3: a schedule runs on its weekdays only (0 = Sunday); none chosen = every day.
  const cleanDays = (d) => (Array.isArray(d) ? [...new Set(d.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : []);
  const runsOn = (s, date) => { const days = cleanDays(s && s.days); return days.length === 0 || days.includes(date.getDay()); };
  const httpUrl = (u, max = 4096) => typeof u === 'string' && u.length <= max && /^https?:\/\/[^\s/?#]+/i.test(u.trim());
  const intIn = (v, lo, hi, def) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : def; };

  // Only the main window may ask; dialogs open over it.
  const mainWin = () => { const w = getWin(); return w && !w.isDestroyed() ? w : null; };
  const mine = (e) => { const w = mainWin(); return Boolean(w && e.sender === w.webContents); };
  const validId = (id) => /^[a-f0-9]{12}$/.test(String(id));

  ipcMain.handle('kdm:init', async (e) => {
    if (!mine(e)) return null;
    const q = await api('GET', '/queue');
    return { lang: lang(), queue: q.data || {}, out: getSettings().out, ...prefs() };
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
  ipcMain.handle('kdm:history', async (e, id, action, body) => {
    if (!mine(e) || !validId(id) || !['remove', 'reveal', 'move', 'again'].includes(action)) return { status: 400 };
    if (action === 'move') return body && typeof body.dir === 'string' && path.isAbsolute(body.dir) ? api('POST', `/history/${id}/move`, { dir: body.dir }) : { status: 400 };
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
  ipcMain.handle('kdm:browse', async (e, dir) => {
    if (!mine(e)) return '';
    const r = await dialog.showOpenDialog(mainWin(), { defaultPath: dir && fs.existsSync(dir) ? dir : getSettings().out, properties: ['openDirectory', 'createDirectory'] });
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
    const r = await dialog.showSaveDialog(mainWin(), { defaultPath: path.join(getSettings().out, 'K Downloader links.txt'), filters: [{ name: 'Text', extensions: ['txt'] }] });
    if (r.canceled || !r.filePath) return 0;
    fs.writeFileSync(r.filePath, list.join('\r\n') + '\r\n');
    return list.length;
  });
  ipcMain.handle('kdm:import', async (e, later) => {
    if (!mine(e)) return 0;
    const r = await dialog.showOpenDialog(mainWin(), { properties: ['openFile'], filters: [{ name: 'Text', extensions: ['txt', 'csv'] }, { name: 'All', extensions: ['*'] }] });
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
    if (!mine(e) || !patch || typeof patch !== 'object') return prefs();
    if (typeof patch.notifyDone === 'boolean') saveSettings({ notifyDone: patch.notifyDone });
    if (patch.sounds && typeof patch.sounds === 'object') saveSettings({ sounds: soundPrefs({ ...soundPrefs(getSettings().sounds), ...patch.sounds }) });
    if (typeof patch.doneDialog === 'boolean') saveSettings({ doneDialog: patch.doneDialog });
    if (typeof patch.dropBox === 'boolean') saveSettings({ dropBox: patch.dropBox });
    if (onPrefs) onPrefs(prefs());
    return prefs();
  });
  // K1: links found on a site (a preview; the chosen ones go to kdm:batch).
  ipcMain.handle('kdm:grab', async (e, body) => {
    if (!mine(e) || !body || typeof body !== 'object' || !httpUrl(body.url)) return { status: 400, data: { error: 'bad url' } };
    const types = Array.isArray(body.types) ? [...new Set(body.types.map((t) => String(t).toLowerCase().replace(/^\./, '')).filter((t) => /^[a-z0-9]{1,10}$/.test(t)))].slice(0, 60) : [];
    return api('POST', '/grab', { url: body.url.trim(), depth: intIn(body.depth, 0, 3, 1), types, sameDomain: body.sameDomain !== false, maxFiles: intIn(body.maxFiles, 1, 1000, 200) });
  });
  // K8 and K1: many downloads at once, from a pattern (file[001-100].jpg) or a list of links.
  ipcMain.handle('kdm:batch', async (e, body) => {
    if (!mine(e) || !body || typeof body !== 'object') return { status: 400, data: { error: 'bad request' } };
    const out = {};
    if (typeof body.pattern === 'string' && body.pattern.trim()) {
      if (!httpUrl(body.pattern, 2000)) return { status: 400, data: { error: 'bad pattern' } };
      out.pattern = body.pattern.trim();
    } else if (Array.isArray(body.urls)) {
      out.urls = [...new Set(body.urls.filter((u) => httpUrl(u)).map((u) => u.trim()))];
      if (!out.urls.length) return { status: 400, data: { error: 'no links' } };
      if (out.urls.length > 1000) return { status: 400, data: { error: 'too many' } };
    } else return { status: 400, data: { error: 'no links' } };
    if (typeof body.folder === 'string' && body.folder.trim()) {
      if (body.folder.length > 1000 || !path.isAbsolute(body.folder)) return { status: 400, data: { error: 'bad folder' } };
      out.folder = body.folder;
    }
    if (body.queue !== undefined) out.queue = QID.test(String(body.queue)) ? body.queue : 'main';
    if (typeof body.later === 'boolean') out.later = body.later;
    return api('POST', '/download/batch', out);
  });
  // K8: how many links a pattern makes, and its first and last (a live preview while typing).
  ipcMain.handle('kdm:pattern', async (e, p) => {
    if (!mine(e) || !httpUrl(p, 2000)) return { status: 400, data: { error: 'bad pattern' } };
    return api('GET', `/pattern?p=${encodeURIComponent(p.trim())}`);
  });
  ipcMain.handle('kdm:window', (e, id) => { if (mine(e) && validId(id)) showDownload(id); });
  ipcMain.handle('kdm:lang', (e, l) => { if (l === 'ar' || l === 'en') saveSettings({ lang: l }); return lang(); });
  // 3.16.0: site logins (user and password for a site's HTTP login). The helper keeps them encrypted with Windows
  // (DPAPI); the page only ever gets the site and the user name back.
  ipcMain.handle('kdm:logins', async (e, op, body) => {
    if (!mine(e)) return { status: 400 };
    if (op === 'list') return api('GET', '/logins');
    const b = body && typeof body === 'object' ? body : {};
    if (op === 'add') {
      const host = String(b.host || '').trim(); const user = String(b.user || ''); const password = String(b.password || '');
      if (!host || host.length > 300 || !user || user.length > 300 || !password || password.length > 1000) return { status: 400, data: { error: 'missing' } };
      return api('POST', '/logins/add', { host, user, password });
    }
    if (op === 'delete' && typeof b.id === 'string' && b.id.length < 64) return api('POST', '/logins/delete', { id: b.id });
    return { status: 400 };
  });
  // 3.16.0: sites and file types whose downloads start without the Save-as window (chosen in the download window).
  ipcMain.handle('kdm:rules', (e, op, i) => {
    if (!mine(e)) return [];
    const list = Array.isArray(getSettings().silentRules) ? getSettings().silentRules : [];
    if (op === 'remove' && Number.isInteger(i) && i >= 0 && i < list.length) { const next = list.filter((_, j) => j !== i); saveSettings({ silentRules: next }); return next; }
    return list;
  });

  /* ---------- scheduler and "when the queue is done" ---------- */

  // A notice when a file finishes (click: show it in its folder), like a download manager's "download complete".
  // A failed download is found the same way (status 'error'; a cancel by hand is not a failure); a job that is
  // resumed and fails again counts again.
  let doneSeen = null;
  let failSeen = null;
  async function noticeDone() {
    // What the helper keeps until the user has seen it (a damaged archive or list); after a game, not over it.
    if (noticeBox && !gamingNow) { const n = await api('GET', '/notices'); if (n.status === 200 && n.data) noticeBox.show(n.data.notices); }
    const r = await api('GET', '/jobs');
    if (r.status !== 200 || !r.data) return;
    const jobs = r.data.jobs || [];
    const done = jobs.filter((j) => j.status === 'done' && j.file);
    const failed = jobs.filter((j) => j.status === 'error');
    if (doneSeen === null) { doneSeen = new Set(done.map((j) => j.id)); failSeen = new Set(failed.map((j) => j.id)); return; }
    const failNow = new Set(failed.map((j) => j.id));
    if (failed.some((j) => !failSeen.has(j.id))) sounds.play('failed');
    failSeen = failNow;
    const fresh = done.filter((j) => !doneSeen.has(j.id));
    if (fresh.length) sounds.play('done');
    const ownSound = soundPrefs(getSettings().sounds).done;
    for (const j of fresh) {
      doneSeen.add(j.id);
      // The "Download complete" box, like a download manager's; not over a game, and not when the download's own
      // window is open (it says so itself).
      if (doneBox && getSettings().doneDialog !== false && !gamingNow && !(isWindowOpen && isWindowOpen(j.id)) && fs.existsSync(j.file)) doneBox.show({ file: j.file, size: j.total || j.size || 0, title: j.title || '' });
      if (getSettings().notifyDone === false) continue;
      try {
        if (!Notification.isSupported()) continue;
        const n = new Notification({ title: lang() === 'ar' ? 'التحميل خلص' : 'Download complete', body: path.basename(j.file), icon, silent: ownSound });
        n.on('click', () => { if (fs.existsSync(j.file)) shell.showItemInFolder(j.file); });
        n.show();
      } catch { /* no notifications */ }
    }
  }
  let shutdownPending = false;
  let gamingNow = false;
  // Every queue has its own schedule: start at a time each day; when it is done, nothing, sleep or shut down.
  const lastFinishedOf = {};
  async function tick() {
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const q = await api('GET', '/queue');
    if (q.status !== 200 || !q.data || !Array.isArray(q.data.queues)) return;
    gamingNow = Boolean(q.data.gamingActive);
    // The schedule of 3.14.2 (in the app's settings) becomes the main queue's, once.
    const old = getSettings().schedule;
    if (old && old.on && !getSettings().scheduleMoved) { await api('POST', '/queues/main', { schedule: old }); saveSettings({ scheduleMoved: true }); return; }
    const ran = { ...(getSettings().scheduleRanQ || {}) };
    for (const queue of q.data.queues) {
      const s = queue.schedule || {};
      if (s.on && hhmm === s.time && ran[queue.id] !== today && runsOn(s, now)) {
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
  // 3.16.0: a short report when a queue is done: how many finished and failed, and the free space per drive.
  function reportText(queue, ar) {
    const r = queue.report;
    if (!r) return '';
    const gb = (b) => `${(b / 1024 ** 3).toFixed(b < 10 * 1024 ** 3 ? 1 : 0)} GB`;
    const drives = (Array.isArray(r.drives) ? r.drives : []).map((d) => `${d.drive} ${gb(d.free || 0)}`).join(' · ');
    const n = (x) => (Array.isArray(x) ? x.length : Number(x) || 0);
    const counts = ar ? `${n(r.done)} خلص، ${n(r.failed)} فشل.` : `${n(r.done)} done, ${n(r.failed)} failed.`;
    return `${counts}${drives ? ar ? ` المساحة الفاضية: ${drives}` : ` Free space: ${drives}` : ''}`;
  }
  async function whenDone(s, queue) {
    if (log) log(`queue ${queue.id} done${queue.report ? ` (${reportText(queue, false)})` : ''}`);
    sounds.play('queueDone');
    const ar = lang() === 'ar';
    const rep = reportText(queue, ar);
    const name = queue.main && !queue.name ? (ar ? 'الطابور الرئيسي' : 'The main queue') : queue.name;
    if (s.after === 'sleep') {
      if (log) log('queue done: sleep');
      notify('K Downloader', `${ar ? `${name} خلص. الجهاز هينام.` : `${name} is done. The PC goes to sleep.`} ${rep}`.trim());
      setTimeout(() => execFile('rundll32.exe', ['powrprof.dll,SetSuspendState', '0', '1', '0'], { windowsHide: true }, () => {}), 15000);
    } else if (s.after === 'shutdown') {
      if (log) log('queue done: shutdown in 60 s');
      shutdownPending = true;
      execFile('shutdown.exe', ['/s', '/t', '60', '/c', ar ? 'K Downloader خلّص الطابور. الجهاز هيقفل خلال دقيقة. لإلغاء القفل: أيقونة K Downloader > إلغاء قفل الجهاز.' : 'K Downloader finished the queue. Windows shuts down in one minute. To stop it: K Downloader tray icon > Cancel shutdown.'], { windowsHide: true }, () => {});
      notify('K Downloader', `${ar ? `${name} خلص. الجهاز هيقفل خلال دقيقة (إلغاء من أيقونة البرنامج).` : `${name} is done. Windows shuts down in one minute (cancel from the tray icon).`} ${rep}`.trim());
    } else notify(ar ? `${name} خلص` : `${name} is done`, rep || (ar ? 'الطابور خلص.' : 'The queue is done.'));
  }
  setInterval(() => { tick().catch(() => {}); }, 5000);
  setInterval(() => { noticeDone().catch(() => {}); }, 3000);

  return {
    show: () => showMain('downloads'),
    shutdownPending: () => shutdownPending,
    cancelShutdown() { shutdownPending = false; execFile('shutdown.exe', ['/a'], { windowsHide: true }, () => {}); },
  };
};
