'use strict';
// Update path checks, without Electron:
//  - differential download: an old and a new "installer" made of blocks, their blockmaps, a local server that answers
//    range requests; the rebuilt file must equal the new one, with only the changed blocks downloaded;
//  - a server that ignores ranges makes the differential step fail (so the updater downloads the whole file);
//  - real blockmaps of two builds, when given: node tests\update-test.js <old.blockmap> <new.blockmap>
//  - installer settings that keep updates working under Defender's ASR rule and keep the user's choices.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const differential = require(path.join(ROOT, 'app', 'differential.js'));
let fails = 0;
const ok = (name, pass, detail = '') => { if (!pass) fails += 1; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${String(detail).slice(0, 200)}` : ''}`); };

function makeMap(blocks) {
  const sizes = blocks.map((b) => b.length);
  const checksums = blocks.map((b) => crypto.createHash('sha256').update(b).digest('base64').slice(0, 24));
  return zlib.gzipSync(Buffer.from(JSON.stringify({ version: '2', files: [{ name: 'file', offset: 0, checksums, sizes }] })));
}

function serve(file, { ranges = true } = {}) {
  const data = fs.readFileSync(file);
  let requests = 0;
  const server = http.createServer((req, res) => {
    requests += 1;
    const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
    if (!ranges || !m) { res.writeHead(200, { 'content-length': data.length }); res.end(data); return; }
    const a = Number(m[1]); const b = Math.min(Number(m[2]), data.length - 1);
    res.writeHead(206, { 'content-range': `bytes ${a}-${b}/${data.length}`, 'content-length': b - a + 1 });
    res.end(data.subarray(a, b + 1));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/new.exe`, close: () => server.close(), requests: () => requests })));
}

async function synthetic() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-update-test-'));
  try {
    const rnd = (n) => crypto.randomBytes(n);
    const oldBlocks = Array.from({ length: 200 }, (_, i) => rnd(8000 + (i % 7) * 1000));
    const newBlocks = oldBlocks.slice();
    newBlocks[10] = rnd(9000); // changed
    newBlocks.splice(50, 0, rnd(5000)); // inserted
    newBlocks.splice(120, 2); // removed
    newBlocks[180] = rnd(7000);
    newBlocks[181] = rnd(7000); // two changed side by side
    const oldFile = path.join(work, 'old.exe'); const newFile = path.join(work, 'new.exe');
    fs.writeFileSync(oldFile, Buffer.concat(oldBlocks)); fs.writeFileSync(newFile, Buffer.concat(newBlocks));
    const p = differential.plan(differential.readMap(makeMap(oldBlocks)), differential.readMap(makeMap(newBlocks)), 0);
    ok('differential: plan downloads only changed blocks', p.download === 9000 + 5000 + 14000 && p.total === fs.statSync(newFile).size, `${p.download} of ${p.total}, ${p.requests} requests`);
    const srv = await serve(newFile);
    const target = path.join(work, 'rebuilt.exe');
    try {
      const got = await differential.apply({ base: oldFile, url: srv.url, target, ops: p.ops });
      ok('differential: rebuilt file equals the new installer', fs.readFileSync(target).equals(fs.readFileSync(newFile)) && got === p.download, `${srv.requests()} requests`);
    } catch (e) { ok('differential: rebuilt file equals the new installer', false, e.message); } finally { srv.close(); }
    const plain = await serve(newFile, { ranges: false });
    try {
      await differential.apply({ base: oldFile, url: plain.url, target, ops: p.ops });
      ok('differential: a server without ranges is refused', false, 'no error');
    } catch (e) { ok('differential: a server without ranges is refused', /HTTP 200/.test(e.message), e.message); } finally { plain.close(); }
    const gapPlan = differential.plan(differential.readMap(makeMap(oldBlocks)), differential.readMap(makeMap(newBlocks)), 64 * 1024);
    ok('differential: short gaps merge into fewer requests', gapPlan.requests <= p.requests, `${gapPlan.requests} vs ${p.requests}`);
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

function realMaps(a, b) {
  const p = differential.plan(differential.readMap(fs.readFileSync(a)), differential.readMap(fs.readFileSync(b)));
  ok(`real blockmaps: ${(p.download / 1e6).toFixed(2)} of ${(p.total / 1e6).toFixed(0)} MB in ${p.requests} requests`, p.download < p.total * 0.2);
}

function installerSettings() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'package.json'), 'utf8'));
  const nsh = fs.readFileSync(path.join(ROOT, 'app', 'installer.nsh'), 'utf8');
  ok('installer: no Desktop shortcut (Controlled Folder Access blocks it)', pkg.build.nsis.createDesktopShortcut === false && pkg.build.nsis.createStartMenuShortcut !== false);
  ok('installer: differential.js is packaged', pkg.build.files.includes('differential.js'));
  ok('installer: replaces the old version without running its uninstaller from %TEMP%', /!macro customCheckAppRunning[\s\S]*_CHECK_APP_RUNNING[\s\S]*KdReplaceOldVersion/.test(nsh) && /DeleteRegValue SHELL_CONTEXT "\$\{UNINSTALL_REGISTRY_KEY\}" "UninstallString"/.test(nsh));
  ok('installer: getProcessInfo and $pid declared for the custom check', /!include "getProcessInfo.nsh"/.test(nsh) && /^Var pid$/m.test(nsh));
  ok('installer: an update keeps the startup task and the extension', /!macro customUnInstall\s+[\s\S]*?\$\{IfNot\} \$\{isUpdated\}[\s\S]*schtasks/.test(nsh));
  ok('installer: an update keeps the browser choice', /ReadRegStr \$0 HKCU "Software\\K Downloader" "BrowserChoice"/.test(nsh));
  const upd = fs.readFileSync(path.join(ROOT, 'app', 'updater.js'), 'utf8');
  ok('updater: starts the installer directly, no cmd window', !/cmd\.exe|ping -n/.test(upd) && /spawn\(state\.ready, \['\/S', '--updated', '--force-run'\]/.test(upd));
}

(async () => {
  installerSettings();
  await synthetic();
  if (process.argv[3]) realMaps(process.argv[2], process.argv[3]);
  console.log(fails ? `\n${fails} check(s) failed` : '\nAll update checks passed');
  process.exit(fails ? 1 : 0);
})();
