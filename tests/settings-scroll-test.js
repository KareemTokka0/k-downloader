'use strict';
// 3.17.2: Settings' section buttons scroll the settings page only, never the window (App, the last one, pushed the
// whole app up and left black below it). Off screen. Run: node tests\settings-scroll-test.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const electron = process.env.KD_ELECTRON || path.join(process.env.LOCALAPPDATA || '', 'K Downloader', 'build', 'node_modules', 'electron', 'dist', 'electron.exe');
const script = path.join(__dirname, 'settings-scroll-electron.js');
if (!fs.existsSync(electron) || !fs.existsSync(script)) { console.log('SKIP  Electron is not installed here yet'); process.exit(0); }
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const r = spawnSync(electron, [script], { encoding: 'utf8', env, windowsHide: true, timeout: 90000 });
const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('RESULT ')) || 'RESULT {}';
const o = JSON.parse(line.slice(7));
let failed = 0;
const say = (ok, name, more) => { if (!ok) failed += 1; console.log(ok ? 'PASS ' : 'FAIL ', name, more ? `— ${more}` : ''); };
const out = o.out || [];
say(out.length >= 5, 'Settings has its section buttons', `${out.length}${o.error ? ` ${o.error}` : ''}`);
for (const s of out) say(s.win === 0 && s.body === 0 && s.seen, `${s.id}: the section shows and the window does not move`, JSON.stringify(s));
if (!out.length) console.log((r.stderr || '').slice(-600), JSON.stringify(o.errors || []));
process.exit(failed ? 1 : 0);
