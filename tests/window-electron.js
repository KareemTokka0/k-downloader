'use strict';
// Runs inside Electron (started by window-test.js): the real download window and tray panel, drawn off screen, with a
// real helper on its own port and data folder. Regression for the frozen window (Karim, 2026-12-11): the helper
// restarts in the middle of a throttled download and the open window must follow the same download to 100%.
const { app, ipcMain, screen } = require('electron');
const electron = require('electron');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const NODE = path.join(ROOT, 'bin', 'node.exe');
const PORT = 17696;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-window-'));
const DATA = path.join(BASE, 'data');
const OUT = path.join(BASE, 'out');
const SHOTS = process.env.KD_SHOTS || path.join(BASE, 'shots');
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });
app.setPath('userData', path.join(BASE, 'electron'));
app.disableHardwareAcceleration();
app.on('window-all-closed', () => {});

// Every window is drawn off screen: nothing appears on the desktop and nothing takes the focus.
class Hidden extends electron.BrowserWindow {
  static all = new Set();
  constructor(o) { super({ ...o, show: false, skipTaskbar: true, alwaysOnTop: false, webPreferences: { ...o.webPreferences, offscreen: true } }); this.shown = false; Hidden.all.add(this); this.on('closed', () => Hidden.all.delete(this)); }
  show() { this.shown = true; } focus() {} moveTop() {} flashFrame() {} setAlwaysOnTop() {} isVisible() { return this.shown; } hide() { this.shown = false; } isFocused() { return true; }
}
const Module = require('module');
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name !== 'electron') return load.call(this, name, ...rest);
  return new Proxy(electron, { get: (t, k) => (k === 'BrowserWindow' ? Hidden : k === 'app' ? new Proxy(app, { get: (a, n) => (n === 'focus' ? () => {} : typeof a[n] === 'function' ? a[n].bind(a) : a[n]) }) : t[k]) });
};

const results = [];
const t = async (name, fn) => { try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(200); } };

// 24 MB; every connection gets about 100 KB/s; ranges honoured.
const TOTAL = 24 * 1024 * 1024;
let rate = 10240;
const files = http.createServer((req, res) => {
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = range ? Number(range[1]) : 0; const b = range && range[2] ? Number(range[2]) : TOTAL - 1;
  res.writeHead(range ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream', ...(range ? { 'Content-Range': `bytes ${a}-${b}/${TOTAL}` } : {}) });
  if (req.method === 'HEAD') { res.end(); return; }
  let at = a;
  const timer = setInterval(() => { if (res.destroyed) { clearInterval(timer); return; } const n = Math.min(rate, b - at + 1); at += n; res.write(Buffer.alloc(n, 7)); if (at > b) { clearInterval(timer); res.end(); } }, 100);
});

let helper = null;
const token = () => { try { return fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return ''; } };
function api(method, route, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 20000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token(), 'X-KD-Paths': '1', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => { let j = {}; try { j = JSON.parse(s); } catch { /* status tells */ } resolve({ status: res.statusCode, data: j }); });
    });
    r.on('error', () => resolve({ status: 0, data: {} })); if (data) r.write(data); r.end();
  });
}
async function startHelper() {
  helper = spawn(NODE, [path.join(ROOT, 'helper', 'server.js')], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3' }, stdio: 'ignore', windowsHide: true });
  assert(await until(async () => (await api('GET', '/health')).status === 200), 'helper did not start');
}
// Only this test's own helper and its children.
const killHelper = () => { try { execFileSync('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };

app.whenReady().then(async () => {
  const settings = { lang: 'en', out: OUT };
  const log = [];
  const save = (p) => Object.assign(settings, p);
  const windows = require('../app/dlwindow.js')({ api, getSettings: () => settings, saveSettings: save, icon: path.join(ROOT, 'app', 'icon.ico'), log: (s) => log.push(s) });
  const { createTrayPanel } = require('../app/traypanel.js');
  const winOf = () => [...Hidden.all].find((w) => /dl\.html/.test(w.webContents.getURL()));
  const see = (w) => w.webContents.executeJavaScript(`({ title: document.getElementById('title').textContent, state: document.getElementById('state').textContent, done: document.getElementById('done').textContent, speed: document.getElementById('speed').textContent, eta: document.getElementById('eta').textContent, res: document.getElementById('resumable').textContent, rows: document.querySelectorAll('#conns-body tr').length, live: document.querySelectorAll('#conns-body tr.on').length, ranges: document.querySelectorAll('#segs-g .got').length, graph: !document.getElementById('graph-box').hidden, stale: document.getElementById('progress').classList.contains('stale'), buttons: [...document.querySelectorAll('#buttons button')].map((b) => b.textContent) })`);
  const shot = async (w, name) => { await sleep(300); fs.writeFileSync(path.join(SHOTS, `${name}.png`), (await w.webContents.capturePage()).toPNG()); };
  const pctOf = (s) => Number((/(\d+)%/.exec(s.state) || [])[1] || 0);
  await new Promise((r) => files.listen(18096, '127.0.0.2', r));
  await startHelper();
  await api('POST', '/queue/config', { scanAfter: false });
  const add = async (name) => (await api('POST', '/download', { url: `http://127.0.0.2:18096/${name}`, title: name, option: { kind: 'file', name } })).data.id;
  let w; let id;

  await t('the window shows speed, graph, connections, pieces and "Resume capability"', async () => {
    id = await add('kd window test.bin');
    windows.show(id);
    w = await until(winOf);
    const s = await until(async () => { const x = await see(w); return x.rows > 1 && x.live > 1 && x.graph && /Receiving data/.test(x.state) && x; });
    assert(s, JSON.stringify(await see(w)));
    assert(/\/s$/.test(s.speed) && s.res === 'Yes' && s.ranges > 1, JSON.stringify(s));
    assert(s.buttons.includes('Pause') && s.buttons.includes('Cancel'), s.buttons.join());
    const j = (await api('GET', `/jobs/${id}`)).data;
    assert(j.segments.ranges.reduce((n, [a, b]) => n + b - a, 0) === j.done, 'pieces and bytes disagree');
    await sleep(4000);
    await shot(w, 'window-downloading-en');
    return `${s.state}, ${s.rows} connections, ${s.ranges} pieces`;
  });

  for (const [label, keepId] of [['restart of the helper, same id', true], ['restart that changes the id (older queue file)', false]]) {
    await t(`${label}: no old speed while it is down, then the same download goes on`, async () => {
      const before = await see(w);
      killHelper();
      const down = await until(async () => { const x = await see(w); return x.stale && x; }, 8000);
      assert(down, `still looks live: ${JSON.stringify(await see(w))}`);
      assert(down.speed === '—' && down.eta === '—' && !down.graph && !/no longer|removed/.test(down.state), JSON.stringify(down));
      if (keepId) await shot(w, 'window-reconnecting-en');
      const q = JSON.parse(fs.readFileSync(path.join(DATA, 'queue.json'), 'utf8'));
      assert(q.length === 1 && q[0].id, 'the id is not on disk');
      if (!keepId) { delete q[0].id; fs.writeFileSync(path.join(DATA, 'queue.json'), JSON.stringify(q)); }
      await startHelper();
      const now = (await api('GET', '/jobs')).data.jobs[0].id;
      assert((now === id) === keepId, `id ${id} -> ${now}`);
      id = now;
      const back = await until(async () => { const x = await see(w); return !x.stale && /Receiving data/.test(x.state) && x.speed !== '—' && x; });
      assert(back, JSON.stringify(await see(w)));
      assert(pctOf(back) >= pctOf(before) - 8, `went back from ${before.state} to ${back.state}`);
      return `${before.state} -> ${down.state} -> ${back.state}`;
    });
  }

  await t('Pause and Resume from the window reach the download under its new id', async () => {
    const press = (n) => w.webContents.executeJavaScript(`[...document.querySelectorAll('#buttons button')].find((b) => b.textContent === ${JSON.stringify(n)}).click()`);
    await press('Pause');
    const p = await until(async () => { const x = await see(w); return x.state === 'Paused' && x; });
    assert(p && p.speed === '—', JSON.stringify(await see(w)));
    await shot(w, 'window-paused-en');
    await press('Resume');
    assert(await until(async () => /Receiving/.test((await see(w)).state)), 'did not resume');
  });

  let panel; let pw;
  await t('tray: a separate icon while it downloads; its tooltip counts, the panel lists, pauses and opens the window', async () => {
    const opened = [];
    let tip = ''; let made = 0; let gone = 0; const on = {};
    const makeTray = () => { made += 1; let dead = false; return { on: (n, f) => { on[n] = f; }, isDestroyed: () => dead, destroy: () => { dead = true; gone += 1; }, setToolTip: (s) => { tip = s; }, getBounds: () => { const a = screen.getPrimaryDisplay().bounds; return { x: a.width - 200, y: a.height - 36, width: 24, height: 24 }; } }; };
    panel = createTrayPanel({ api, BrowserWindow: Hidden, ipcMain, screen, icon: path.join(ROOT, 'app', 'icon.ico'), makeTray, getLang: () => settings.lang, showDownload: (x) => opened.push(x), showApp: () => opened.push('app'), showManager: () => opened.push('manager'), log: (s) => log.push(s) });
    await panel.refresh();
    assert(made === 1 && typeof on.click === 'function', `icons made: ${made}`);
    assert(/1 downloading · [\d.]+ [KM]B\/s/.test(tip), tip);
    const held = await add('second file.bin');
    await until(async () => ['running', 'queued'].includes((await api('GET', `/jobs/${held}`)).data.status));
    await panel.toggle();
    pw = panel.window();
    const n = await until(async () => { const c = await pw.webContents.executeJavaScript('document.querySelectorAll(".row").length'); return c === 2 && c; });
    assert(n, 'rows');
    await sleep(2500);
    await shot(pw, 'tray-panel-en');
    const click = (i, k) => pw.webContents.executeJavaScript(`document.querySelectorAll('.row')[${i}].querySelectorAll('.acts button')[${k}].click()`);
    await click(0, 0);
    assert(await until(async () => (await api('GET', `/jobs/${id}`)).data.status === 'paused'), 'pause from the panel');
    await sleep(2200);
    const first = await pw.webContents.executeJavaScript("document.querySelector('.row .name').textContent");
    assert(first === 'kd window test.bin', `the paused row moved: ${first} is first`);
    await sleep(1500);
    settings.lang = 'ar';
    await sleep(1500);
    await shot(pw, 'tray-panel-ar');
    settings.lang = 'en';
    const at = await pw.webContents.executeJavaScript(`[...document.querySelectorAll('.row')].findIndex((r) => r.querySelector('.name').textContent === 'kd window test.bin')`);
    await click(at, 0);
    assert(await until(async () => (await api('GET', `/jobs/${id}`)).data.status !== 'paused'), 'resume from the panel');
    await click(0, 1);
    assert(await until(() => opened.length > 0, 3000), 'open its window');
    // Windows closing its popup takes the focus right after opening: the panel stays. A later click elsewhere closes it.
    await sleep(400);
    await panel.toggle();
    assert(pw.isVisible(), 'opens again');
    pw.emit('blur');
    await sleep(700);
    assert(pw.isVisible(), 'closed by the popup of hidden icons');
    pw.emit('blur');
    assert(!pw.isVisible(), 'a click elsewhere must close it');
    assert(log.some((s) => /panel opened at/.test(s)) && log.some((s) => /kept open/.test(s)) && log.some((s) => /click elsewhere/.test(s)), log.join(' | '));
    // Nothing running: the icon goes after a moment, but never under an open panel (its Resume button is there).
    await api('POST', `/jobs/${held}/cancel`, {});
    const tipWas = tip;
    await sleep(400);
    await panel.toggle();
    await api('POST', `/jobs/${id}/pause`, {});
    await sleep(4500);
    await panel.refresh();
    assert(gone === 0 && pw.isVisible(), 'the icon left while its panel was open');
    panel.hide('test');
    await panel.refresh();
    assert(gone === 1 && panel.icon() === null, `paused, yet the icon stays (${gone})`);
    await api('POST', `/jobs/${id}/resume`, {});
    assert(await until(async () => { await panel.refresh(); return made === 2; }), 'no icon after Resume');
    const real = new (require('electron').Tray)(require('electron').nativeImage.createFromPath(path.join(ROOT, 'app', 'tray-down.ico')));
    const size = require('electron').nativeImage.createFromPath(path.join(ROOT, 'app', 'tray-down.ico')).getSize();
    real.destroy();
    assert(size.width > 0, 'tray-down.ico does not load');
    panel.stop();
    assert(gone === 2, 'the icon stays after quitting');
    return tipWas.replace('\n', ': ');
  });

  await t('the same window follows the download to 100%', async () => {
    await w.webContents.executeJavaScript("document.getElementById('lang').click()");
    await sleep(2500);
    await shot(w, 'window-downloading-ar');
    await w.webContents.executeJavaScript("document.getElementById('lang').click()");
    rate = 200000;
    const s = await until(async () => { const x = await see(w); return x.state === 'Done' && x; }, 60000);
    assert(s, JSON.stringify(await see(w)));
    assert(fs.statSync(path.join(OUT, 'kd window test.bin')).size === TOTAL, 'size');
    await shot(w, 'window-done-en');
    killHelper();
    await sleep(2500);
    assert((await see(w)).state === 'Done', 'a finished download stays finished');
    await startHelper();
    return `${s.done}; ${log.filter((s) => !/tray panel/.test(s)).length} re-attach`;
  });

  await t('a download really removed says so, after a short wait', async () => {
    rate = 10240;
    w.close();
    const x = await add('gone.bin');
    windows.show(x);
    w = await until(winOf);
    await until(async () => /Receiving/.test((await see(w)).state));
    await api('POST', `/jobs/${x}/pause`, {});
    await until(async () => (await api('GET', `/jobs/${x}`)).data.status === 'paused');
    await api('POST', `/jobs/${x}/remove`, {});
    const s = await until(async () => { const y = await see(w); return /removed/.test(y.state) && y; }, 15000);
    assert(s && s.speed === '—', JSON.stringify(await see(w)));
  });

  await t('notice box: a damaged file and a damaged list in both languages; Download again, a dead link, Next and Close', async () => {
    const calls = []; let answer = 409; const lang = { now: 'en' }; const opened = []; const pages = [];
    const fake = async (m, r) => { calls.push(r); return r.endsWith('/again') ? { status: answer, data: { id: 'cccccccccccc' } } : { status: 200, data: {} }; };
    const box = require('../app/noticebox.js')({ icon: path.join(ROOT, 'app', 'icon.ico'), getLang: () => lang.now, api: fake, showMain: (p) => pages.push(p), showDownload: (x) => opened.push(x), above: () => false, log: () => {} });
    const A = { id: 'aaaaaaaaaaaa', kind: 'archive', entry: 'eeeeeeeeeeee', file: 'D:\\Games\\Agents.Of.Mayhem[site].rar', detail: 'setup-1.bin' };
    const Q = { id: 'bbbbbbbbbbbb', kind: 'queue', read: 12, lost: 3, more: true, file: 'C:\\Data\\queue.damaged-2026-12-20-05-00-00.json' };
    const look = () => box.window().webContents.executeJavaScript(`({ title: document.getElementById('title').textContent, name: document.getElementById('name').textContent, text: document.getElementById('text').textContent, main: document.getElementById('main').textContent, close: document.getElementById('close').textContent, error: document.getElementById('error').hidden ? '' : document.getElementById('error').textContent, dir: document.documentElement.dir, fits: document.body.scrollHeight <= innerHeight && document.getElementById('text').scrollHeight <= document.getElementById('text').clientHeight + 1 })`);
    const press = (b) => box.window().webContents.executeJavaScript(`document.getElementById('${b}').click()`);
    for (const l of ['en', 'ar']) {
      lang.now = l; answer = 409; calls.length = 0; opened.length = 0; pages.length = 0;
      box.show([A, Q]); box.show([A, Q]); // the app asks every few seconds: each comes once
      let s = await until(async () => { const x = await look(); return x.title && x; }, 10000);
      assert(s.name === 'Agents.Of.Mayhem[site].rar' && s.text.includes('setup-1.bin') && s.dir === (l === 'ar' ? 'rtl' : 'ltr') && s.close.includes('1') && s.fits, JSON.stringify(s));
      await shot(box.window(), `notice-archive-${l}`);
      await press('main'); s = await until(async () => { const x = await look(); return x.error && x; }, 5000);
      assert(s && s.fits && !calls.some((c) => c.includes('/seen')), `a dead link: ${JSON.stringify(s)} ${calls}`); await shot(box.window(), `notice-failed-${l}`);
      answer = 200; await press('main'); s = await until(async () => { const x = await look(); return x.text.includes('12') && x; }, 5000);
      assert(s && s.text.includes('3') && s.fits && !s.name.includes('Agents') || !s.name, JSON.stringify(s)); assert(opened.join() === 'cccccccccccc' && calls.includes('/history/eeeeeeeeeeee/again') && calls.includes('/notices/aaaaaaaaaaaa/seen'), calls.join());
      await shot(box.window(), `notice-queue-${l}`);
      await press('main'); assert(await until(async () => !box.isOpen(), 5000) && pages.join() === 'downloads' && calls.filter((c) => c === '/notices/bbbbbbbbbbbb/seen').length === 1, calls.join());
    }
    return 'en, ar';
  });

  await t('download window: a file that is here already, one in the list, one that is gone, in both languages', async () => {
    const winBy = (x) => [...Hidden.all].find((y) => !y.isDestroyed() && y.webContents.getURL().includes(x));
    let n = 0; const base = { kind: 'file', title: 'g', name: 'Agents.Of.Mayhem[site].rar', url: 'https://x.test/g?t=2', dir: OUT, size: 26e9, drives: [], queues: [] };
    const at = new Date(2026, 11, 12).getTime(); const file = path.join('D:\\K Downloader', 'Agents.Of.Mayhem[site].rar');
    const openOne = async (have) => { const x = `${String(++n).padStart(4, '0')}abcdef01`; let reply; const asked = windows.ask({ ...base, id: x, have }).then((r) => { reply = r; }); const y = await until(() => winBy(x)); await until(async () => y.webContents.executeJavaScript(`document.getElementById('buttons').children.length > 0`)); return { x, y, asked, reply: () => reply, see: () => y.webContents.executeJavaScript(`({ have: !document.getElementById('have').hidden, ask: !document.getElementById('ask').hidden, title: document.getElementById('have-title').textContent, text: document.getElementById('have-text').textContent, file: document.getElementById('have-file').textContent, had: document.getElementById('had').hidden ? '' : document.getElementById('had').textContent, buttons: [...document.querySelectorAll('#buttons button')].map((b) => b.textContent) })`), press: (i) => y.webContents.executeJavaScript(`document.querySelectorAll('#buttons button')[${i}].click()`) }; };
    for (const l of ['en', 'ar']) {
      settings.lang = l;
      let a = await openOne({ state: 'have', file, size: 26e9, at }); let s = await a.see();
      assert(s.have && !s.ask && s.title && s.file === file && /24\.2|GB/.test(s.text) && s.buttons.length === 3, JSON.stringify(s)); await shot(a.y, `have-${l}`);
      await a.press(1); s = await until(async () => { const z = await a.see(); return z.ask && z; }, 4000); assert(s && !s.have && !a.reply(), 'Download anyway must show the form'); a.y.close(); await a.asked;
      a = await openOne({ state: 'have', file, size: 26e9, at }); await a.press(2); await a.asked; assert(a.reply().cancel === true && a.reply().keep === true, JSON.stringify(a.reply()));
      a = await openOne({ state: 'list', id: 'dddddddddddd', name: base.name, status: 'paused', percent: 43 }); s = await a.see(); assert(s.have && /43%/.test(s.text) && s.buttons.length === 2, JSON.stringify(s)); await shot(a.y, `have-list-${l}`);
      await a.press(1); await a.asked; assert(a.reply().cancel === true && !('go' in a.reply()), JSON.stringify(a.reply())); const other = await until(() => winBy('dddddddddddd'), 5000); assert(other, 'the other one did not come up'); other.close();
      for (const state of ['gone', 'bad']) { a = await openOne({ state, file, size: 26e9, at }); s = await a.see(); assert(!s.have && s.ask && s.had, JSON.stringify(s)); if (state === 'gone') await shot(a.y, `have-gone-${l}`); a.y.close(); await a.asked; }
    }
    settings.lang = 'en'; return 'en, ar';
  });

  killHelper();
  console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
  await sleep(500);
  if (!process.env.KD_SHOTS) { try { fs.rmSync(path.join(BASE, 'out'), { recursive: true, force: true }); } catch { /* temp */ } }
  app.exit(results.every(Boolean) ? 0 : 1);
});
setTimeout(() => { console.log('FAIL  timed out'); try { killHelper(); } catch { /* none */ } app.exit(1); }, 240000);
