'use strict';
// Runs inside Electron (started by quit-test.js), every window off screen and loading nothing. argv: 'scraper' (a
// search site's window waits, Quit as main.js does it) or 'stubborn' (a window that refuses to close, only the safety
// net of main.js can end it). Prints "quit after N ms" when the app ends, or "STILL RUNNING".
const electron = require('electron');
const { app } = electron;
const path = require('path');
const os = require('os');
const Module = require('module');

app.disableHardwareAcceleration();
app.setPath('userData', path.join(os.tmpdir(), `kd-quit-${process.pid}`));
app.on('window-all-closed', () => {});
class Quiet extends electron.BrowserWindow {
  constructor(o) { super({ ...o, show: false, webPreferences: { ...(o.webPreferences || {}), offscreen: true } }); }
  show() {} focus() {}
  loadURL() { return Promise.resolve(); }
}
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? new Proxy(electron, { get: (t, k) => (k === 'BrowserWindow' ? Quiet : t[k]) }) : load.call(this, name, ...rest); };

const mode = process.argv[process.argv.length - 1];
app.whenReady().then(async () => {
  const createScraper = require('../app/scraper.js');
  const scraper = createScraper({});
  // As app/main.js does on Quit: close the search windows, and end the app after 3 s whatever still holds it.
  app.on('before-quit', () => { if (mode === 'scraper') scraper.destroy(); setTimeout(() => app.exit(0), 3000); });
  if (mode === 'scraper') scraper.scrape({ provider: 'pixabayvideo', query: 'test' }).catch(() => {});
  else { const w = new Quiet({}); w.on('close', (e) => e.preventDefault()); }
  await new Promise((r) => setTimeout(r, 1500));
  const at = Date.now();
  process.on('exit', () => console.log(`quit after ${Date.now() - at} ms`));
  app.quit();
  setTimeout(() => { console.log('STILL RUNNING'); process.exit(3); }, 8000);
});
