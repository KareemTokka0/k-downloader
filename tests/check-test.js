'use strict';
// 3.17.1: a search site's "are you human" check, as Karim asked for it. Only for a search the person started in the app:
// the window comes up, the person answers, the window closes by itself as soon as the results page is there and the
// search goes on. Closed or not answered: that site only is skipped, "not confirmed". A search from Claude never opens
// it. A local page stands in for the site; every window is off screen. Run: node tests\check-test.js
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

let failed = 0;
const say = (ok, name, more) => { if (!ok) failed += 1; console.log(ok ? 'PASS ' : 'FAIL ', name, more ? `— ${more}` : ''); };
const electron = process.env.KD_ELECTRON || path.join(process.env.LOCALAPPDATA || '', 'K Downloader', 'build', 'node_modules', 'electron', 'dist', 'electron.exe');
const script = path.join(__dirname, 'check-electron.js');
if (!fs.existsSync(electron) || !fs.existsSync(script)) { console.log('SKIP  Electron is not installed here yet'); process.exit(0); }
const env = { ...process.env, KD_TEST_VERIFY_MS: '15000' }; delete env.ELECTRON_RUN_AS_NODE;
const r = spawnSync(electron, [script], { encoding: 'utf8', env, windowsHide: true, timeout: 200000 });
const line = (r.stdout || '').split(/\r?\n/).find((l) => l.startsWith('RESULT ')) || 'RESULT {}';
const o = JSON.parse(line.slice(7));
const a = o.answered || {}; const c = o.closed || {}; const i = o.ignored || {}; const k = o.claude || {};
say(a.shown && a.items === 3 && a.hidden && /answered after/.test(a.log[1] || ''), 'answered: the window comes up, closes by itself when the results are there, and the search goes on', JSON.stringify(a));
say(c.shown && /not confirmed/.test(c.error || '') && c.open < 3500 && /closed without answering/.test(c.log[1] || ''), 'closed by the person: that site is skipped at once, "not confirmed"', JSON.stringify(c));
say(i.shown && /not confirmed/.test(i.error || '') && i.open >= 15000 && i.open < 19000 && i.hidden, 'not answered in time: skipped, and the window is gone', JSON.stringify(i));
say(!k.shown && !k.log.length && /search it in the app/.test(k.error || ''), 'a search from Claude never opens the window', JSON.stringify(k));
if (!o.answered) console.log((r.stderr || '').slice(-600));
process.exit(failed ? 1 : 0);
