'use strict';
// 3.17: Quit really ends the app. Karim pressed Quit while a search site's "are you human" window existed (those only hide
// when closed) and the app stayed half alive without its helper. Here, in a hidden Electron: Quit with such a window
// waiting, and with a window that refuses to close. Plus the parts of app/main.js that make it so.
// Run: node tests\quit-test.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

let failed = 0;
const say = (ok, name, more) => { if (!ok) failed += 1; console.log(ok ? 'PASS ' : 'FAIL ', name, more ? `— ${more}` : ''); };
const main = fs.readFileSync(path.join(__dirname, '..', 'app', 'main.js'), 'utf8');
const quit = (main.split("app.on('before-quit'")[1] || '').split('});')[0];
say(/scraper\.destroy\(\)/.test(quit) && /app\.exit\(0\)/.test(quit), 'main.js: Quit destroys the search windows and ends the app after 3 s in any case');
say(/function showWindow\(page\) \{\n\s+if \(!win \|\| win\.isDestroyed\(\)\) createWindow\(\);/.test(main.replace(/\r\n/g, '\n')), 'main.js: the tray and a second start bring a new window when the old one is gone');

const electron = process.env.KD_ELECTRON || path.join(process.env.LOCALAPPDATA || '', 'K Downloader', 'build', 'node_modules', 'electron', 'dist', 'electron.exe');
const script = path.join(__dirname, 'quit-electron.js');
if (!fs.existsSync(electron) || !fs.existsSync(script)) console.log('SKIP  the real app: Electron is not installed here yet');
else {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  for (const [mode, name, most] of [['scraper', 'Quit while a search site\'s window waits: the app ends at once', 1000], ['stubborn', 'Quit while a window refuses to close: the app still ends within 3 s', 4000]]) {
    const r = spawnSync(electron, [script, mode], { encoding: 'utf8', env, windowsHide: true, timeout: 30000 });
    const ms = Number((/quit after (\d+) ms/.exec(r.stdout || '') || [])[1]);
    say(Number.isFinite(ms) && ms <= most, name, Number.isFinite(ms) ? `${ms} ms` : (r.stdout || r.stderr || '').trim().slice(-200));
  }
}
process.exit(failed ? 1 : 0);
