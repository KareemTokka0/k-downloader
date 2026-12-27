'use strict';
// Runs inside Electron (started by settings-scroll-test.js), off screen: the real app page with the app's bridges
// stubbed, Settings opened, each section button pressed; the window itself must never scroll.
const { app, BrowserWindow } = require('electron');
const os = require('os');
const path = require('path');

app.disableHardwareAcceleration();
app.setPath('userData', path.join(os.tmpdir(), `kd-scroll-${process.pid}`));
app.on('window-all-closed', () => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UI = process.env.KD_UI || path.join(__dirname, '..', 'app', 'ui');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1040, height: 720, show: false, webPreferences: { offscreen: true, preload: path.join(__dirname, 'ui-stub-preload.js'), contextIsolation: false, sandbox: false } });
  const errors = [];
  w.webContents.on('console-message', (e, level, msg) => { if (level >= 3) errors.push(msg); });
  await w.loadFile(path.join(UI, 'index.html'));
  await sleep(800);
  const js = (s) => w.webContents.executeJavaScript(s);
  await js(`document.querySelector('.nav[data-page="settings"]').click()`);
  await sleep(500);
  const ids = await js(`[...document.querySelectorAll('.set-nav [data-go]')].map((b) => b.dataset.go)`);
  const out = [];
  for (const id of ids) {
    await js(`document.querySelector('.set-nav [data-go="${id}"]').click()`);
    await sleep(900);
    out.push(await js(`(() => { const el = document.getElementById('${id}'); const r = el.getBoundingClientRect(); return { id: '${id}', win: document.scrollingElement.scrollTop, body: document.body.scrollTop, seen: r.top >= 0 && r.top < innerHeight, pageScroll: el.closest('.page').scrollTop }; })()`));
  }
  console.log(`RESULT ${JSON.stringify({ out, errors: errors.slice(0, 3) })}`);
  app.exit(0);
});
setTimeout(() => { console.log('RESULT {"error":"timed out"}'); app.exit(1); }, 60000);
