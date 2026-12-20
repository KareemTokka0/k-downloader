'use strict';
// Property: whatever happens to a plain-file download on the way (Pause, Resume, aria2 killed, the helper killed with
// or without its aria2, aria2's progress file lost or cut short, at random moments), a download that ends as "done" is byte for byte the file on the server.
// Small random files, a local server on 127.0.0.2, a real helper in a temp folder.
//   node tests\resume-fuzz-test.js                         a short run with a new seed (printed)
//   KD_SEED=123 KD_ROUNDS=20 node tests\resume-fuzz-test.js   the same plan again, longer (timing still varies)
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { rng } = require('./gen.js');

const HELPER = process.env.KD_HELPER || path.join(__dirname, '..', 'helper', 'server.js'); // or a deliberately broken copy
const PORT = 17699; const FPORT = 18201;
const SEED = Number(process.env.KD_SEED) || (Date.now() % 1e9);
const ROUNDS = Number(process.env.KD_ROUNDS) || 4;
const FILES = 6; // at the same time, so one helper restart hits all of them at different points
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-resume-'));
const DATA = path.join(BASE, 'data'); const OUT = path.join(BASE, 'out'); const LOG = path.join(BASE, 'helper.log');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, every = 150) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(every); } };

const bodies = new Map(); // name -> { buf, head, ranges, delay }
const server = http.createServer((q, s) => {
  const f = bodies.get(q.url.slice(1));
  if (!f) { s.writeHead(404); return s.end(); }
  if (q.method === 'HEAD' && !f.head) { s.writeHead(405); return s.end(); }
  const m = f.ranges ? /bytes=(\d+)-(\d*)/.exec(q.headers.range || '') : null;
  // Size unknown beforehand (aria2 then takes the pieces in order): no size in the answer to the one-byte question.
  if (!f.head && m && m[1] === '0' && m[2] === '0') { s.writeHead(403); return s.end(); }
  const a = m ? Number(m[1]) : 0; const b = m && m[2] ? Math.min(Number(m[2]), f.buf.length - 1) : f.buf.length - 1;
  s.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b - a + 1, ...(f.ranges ? { 'Accept-Ranges': 'bytes' } : {}), ...(m ? { 'Content-Range': `bytes ${a}-${b}/${f.buf.length}` } : {}) });
  if (q.method === 'HEAD') return s.end();
  let at = a;
  const step = () => {
    if (s.destroyed) return;
    if (at > b) { s.end(); return; }
    const n = Math.min(16384, b - at + 1); const ok = s.write(f.buf.subarray(at, at + n)); at += n;
    if (ok) setTimeout(step, f.delay); else s.once('drain', () => setTimeout(step, f.delay));
  };
  step();
  return undefined;
});

let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 8000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token } }, (r) => {
    let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(t); } catch { /* text */ } resolve({ status: r.statusCode, data }); });
  });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy());
  q.end(body ? JSON.stringify(body) : undefined);
});
async function start() {
  const env = { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_NET_DELAYS: '300' };
  const log = fs.openSync(LOG, 'a');
  helper = spawn(process.execPath, [HELPER], { env, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  const up = await until(async () => { try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; } return (await call('GET', '/queue')).status === 200; }, 20000);
  if (!up) throw new Error('the helper did not start');
}
const stop = async (tree) => {
  const h = helper; const gone = new Promise((r) => { if (h.exitCode !== null || h.signalCode) r(); else h.once('exit', r); });
  spawnSync('taskkill', ['/PID', String(h.pid), ...(tree ? ['/T'] : []), '/F'], { windowsHide: true });
  await gone;
};
// The aria2 processes of this test only: children of this helper.
const killAria = () => spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "Name='aria2c.exe' and ParentProcessId=${helper.pid}" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true });
// Deletes the progress file of one download (or cuts it in half), wherever its parts are.
const loseProgress = (name, half) => {
  const parts = path.join(OUT, '.kd-partial', 'files');
  for (const d of fs.existsSync(parts) ? fs.readdirSync(parts) : []) for (const n of [`${name}.aria2`, `${name}.aria2__temp`]) {
    const p = path.join(parts, d, n);
    try { if (half) fs.truncateSync(p, Math.floor(fs.statSync(p).size / 2)); else fs.rmSync(p); } catch { /* none, or in use */ }
  }
};
const difference = (got, want) => {
  let a = 0; while (a < got.length && a < want.length && got[a] === want[a]) a += 1;
  let wrong = 0; let zeros = 0;
  for (let i = a; i < Math.min(got.length, want.length); i++) if (got[i] !== want[i]) { wrong += 1; if (!got[i]) zeros += 1; }
  return `size ${got.length} of ${want.length}, first wrong byte ${a}, ${wrong} wrong (${zeros} are zeros)`;
};

(async () => {
  console.log(`seed ${SEED}, ${ROUNDS} rounds of ${FILES} files`);
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r));
  await start();
  await call('POST', '/queue/config', { maxParallel: 8 });
  let checked = 0; const bad = []; const stuck = []; const count = {};
  for (let round = 0; round < ROUNDS; round++) {
    const R = rng(SEED + round);
    const list = [];
    for (let i = 0; i < FILES; i++) {
      const name = `r${round}-${i}.dat`;
      const buf = Buffer.alloc(R.int(1, 10 * 1024 * 1024) + (R.chance(0.7) ? 3 * 1024 * 1024 : 0));
      for (let p = 0; p + 4 <= buf.length; p += 4) buf.writeUInt32LE((R.u32() | 1) >>> 0, p);
      for (let p = buf.length - (buf.length % 4); p < buf.length; p++) buf[p] = 255;
      const ranges = R.chance(0.85);
      bodies.set(name, { buf, head: R.chance(0.6), ranges, delay: ranges ? R.int(15, 60) : R.int(1, 10) });
      const j = (await call('POST', '/download', { url: `http://127.0.0.2:${FPORT}/${name}`, title: name, option: { kind: 'file', name } })).data;
      if (!j || !j.id) throw new Error('not accepted: ' + JSON.stringify(j));
      list.push({ name, id: j.id, steps: [] });
    }
    // A download is safe from a crash once it is in queue.json, at most 300 ms after it was accepted.
    await sleep(500);
    const steps = R.int(4, 14);
    for (let k = 0; k < steps; k++) {
      await sleep(R.pick([R.int(0, 60), R.int(0, 400), R.int(300, 1800)]));
      const what = R.weighted([['pause', 5], ['resume', 5], ['restart', 2], ['crash', 2], ['aria', 1], ['lost', 5]]);
      count[what] = (count[what] || 0) + 1;
      const f = R.pick(list);
      if (what === 'pause' || what === 'resume') { f.steps.push(what); await call('POST', `/jobs/${f.id}/${what}`); } else if (what === 'lost') {
        f.steps.push(what);
        await call('POST', `/jobs/${f.id}/pause`);
        await until(async () => { const x = (await call('GET', `/jobs/${f.id}`)).data; return !x || (x.status !== 'running' && !x.pausing); }, 5000);
        loseProgress(f.name, R.chance(0.5));
        await call('POST', `/jobs/${f.id}/resume`);
      } else {
        list.forEach((x) => x.steps.push(what));
        if (what === 'aria') killAria(); else { await stop(what === 'restart'); await start(); }
      }
    }
    for (const f of list) {
      const j = await until(async () => {
        const x = (await call('GET', `/jobs/${f.id}`)).data;
        if (x && x.status === 'paused') await call('POST', `/jobs/${f.id}/resume`);
        if (x && x.status === 'queued' && x.stage === 'retry') await call('POST', '/queue/wake');
        return x && ['done', 'error'].includes(x.status) ? x : (fs.existsSync(path.join(OUT, f.name)) && (!x || !x.status) ? { status: 'done' } : null);
      }, 90000);
      const file = (j && j.file) || path.join(OUT, f.name); const want = bodies.get(f.name);
      const about = `${f.name} (seed ${SEED + round}; size ${want.buf.length}; HEAD ${want.head}; ranges ${want.ranges}; ${f.steps.join(', ')})`;
      if (!j || j.status !== 'done') { stuck.push(`${about}: ${j ? `${j.status} ${j.error}` : JSON.stringify((await call('GET', `/jobs/${f.id}`)).data).slice(0, 300)}`); continue; }
      const got = fs.readFileSync(file); checked += 1;
      if (!got.equals(want.buf)) bad.push(`${about}: ${difference(got, want.buf)}`);
      fs.rmSync(file, { force: true }); bodies.delete(f.name);
    }
    if (process.env.KD_VERBOSE) console.log(`round ${round + 1}: ${checked} checked, ${bad.length} wrong, ${stuck.length} not finished`);
  }
  await stop(true); server.close(); server.closeAllConnections();
  bad.forEach((b) => console.log('FAIL  wrong bytes —', b)); stuck.forEach((b) => console.log('FAIL  not finished —', b));
  console.log(`${bad.length + stuck.length ? 'FAIL ' : 'PASS '} ${checked} files finished and compared byte for byte; steps ${JSON.stringify(count)}; seed ${SEED}`);
  if (process.env.KD_KEEP) console.log(BASE); else { await sleep(500); fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
  process.exit(bad.length + stuck.length ? 1 : 0);
})().catch(async (e) => { console.error('FAIL ', e.stack); if (helper) await stop(true); process.exit(1); });
