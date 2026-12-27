'use strict';
// Runs inside Electron (started by check-test.js): a search site's "are you human" page, then its results, from a local
// server instead of Pixabay; every window off screen. The person "answers" by the page itself turning into the results
// a moment later. Prints one JSON line with what happened in each case.
const electron = require('electron');
const { app } = electron;
const http = require('http');
const os = require('os');
const path = require('path');
const Module = require('module');

app.disableHardwareAcceleration();
app.setPath('userData', path.join(os.tmpdir(), `kd-check-${process.pid}`));
app.on('window-all-closed', () => {});
const PORT = 18211;
let answerAfter = 0; // ms after the window came up; 0 = never
let shownAt = 0;
const results = `<!doctype html><title>Videos</title><body><p>${'clip '.repeat(20)}</p><script type="application/ld+json">${JSON.stringify({ '@type': 'SearchResultsPage', mainEntity: { '@type': 'ItemList', itemListElement: [1, 2, 3].map((n) => ({ '@type': 'ListItem', item: { '@type': 'VideoObject', name: `Clip ${n}`, url: `https://pixabay.com/videos/clip-${n}/`, contentUrl: `https://cdn.pixabay.com/video/2025/01/01/${n}_tiny.mp4`, duration: 'PT9S', width: 1920, height: 1080 } })) } })}</script>`;
const check = '<!doctype html><title>Just a moment...</title><body><p>Verify you are human by completing the action below.</p><script>setInterval(() => fetch("/answered").then((r) => r.text()).then((t) => { if (t === "yes") location.reload(); }), 300);</script>';
const server = http.createServer((q, s) => {
  const answered = Boolean(answerAfter && shownAt && Date.now() - shownAt > answerAfter);
  s.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
  s.end(q.url === '/answered' ? (answered ? 'yes' : 'no') : answered ? results : check);
});
const seen = [];
let closeAfter = 0; // the person closes the window this long after it came up
class Quiet extends electron.BrowserWindow {
  constructor(o) {
    super({ ...o, show: false, webPreferences: { ...(o.webPreferences || {}), offscreen: true } });
    Quiet.last = this;
    // The scraper loads through webContents: every page it asks for is the local one, never the real site.
    const wc = this.webContents; const real = wc.loadURL.bind(wc);
    wc.loadURL = () => real(`http://127.0.0.2:${PORT}/`);
  }
  show() { seen.push('shown'); shownAt = Date.now(); if (closeAfter) setTimeout(() => { if (!this.isDestroyed()) this.close(); }, closeAfter); } focus() { seen.push('focused'); } moveTop() {} center() {} setAlwaysOnTop() {}
}
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? new Proxy(electron, { get: (t, k) => (k === 'BrowserWindow' ? Quiet : t[k]) }) : load.call(this, name, ...rest); };

app.whenReady().then(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.2', r));
  const createScraper = require('../app/scraper.js');
  const out = {};
  for (const [name, after, why, closeAt] of [['answered', 2000, 'app', 0], ['closed', 0, 'app', 1500], ['ignored', 0, 'app', 0], ['claude', 0, 'claude', 0]]) {
    answerAfter = after; shownAt = 0; seen.length = 0; closeAfter = closeAt;
    const log = [];
    const scraper = createScraper({ onVerify: (site, w, end) => log.push(end || 'opened') });
    const at = Date.now();
    const r = await scraper.scrape({ provider: 'pixabayvideo', query: 'girl', need: 3, why }).then((x) => ({ items: x.items.length }), (e) => ({ error: e.message }));
    out[name] = { ...r, ms: Date.now() - at, open: shownAt ? Date.now() - shownAt : 0, log, shown: seen.includes('shown'), hidden: Quiet.last ? !Quiet.last.isVisible() : null };
    scraper.destroy();
  }
  console.log(`RESULT ${JSON.stringify(out)}`);
  server.close();
  app.exit(0);
});
setTimeout(() => { console.log('RESULT {"error":"timed out"}'); app.exit(1); }, 170000);
