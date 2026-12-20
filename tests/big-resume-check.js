'use strict';
// By hand only (it writes gigabytes): resume-fuzz-test.js for a file of real size on a real drive. Pause and Resume, the
// helper killed with and without its aria2, aria2 killed, at random moments; then every byte is compared. Files of
// 256 MB and more are laid out differently by aria2 than small ones, which the quick test never reaches.
//   node tests\big-resume-check.js D:\ 1.5        the drive (a folder of its own is made there and deleted), size in GB
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { rng } = require('./gen.js');

const HELPER = process.env.KD_HELPER || path.join(__dirname, '..', 'helper', 'server.js'); // or a deliberately broken copy
const PORT = 17688; const FPORT = 18207;
const drive = path.resolve(process.argv[2] || os.tmpdir());
const SIZE = Math.floor((Number(process.argv[3]) || 1) * 1024 ** 3) + 12345;
const SEED = Number(process.env.KD_SEED) || (Date.now() % 1e9);
const EVENTS = Number(process.env.KD_EVENTS) || 14;
const free = (() => { const s = fs.statfsSync(drive); return s.bavail * s.bsize; })();
if (free < SIZE + 5 * 1024 ** 3) { console.log(`FAIL  only ${(free / 1024 ** 3).toFixed(1)} GB free on ${drive}`); process.exit(1); }
const OUT = fs.mkdtempSync(path.join(drive, 'kd-big-')); const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-bigdata-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, every = 200) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(every); } };

// The file's content from any offset, without keeping it: an AES-CTR key stream.
const key = crypto.createHash('sha256').update(`kd ${SEED}`).digest();
function content(from, length) {
  const iv = Buffer.alloc(16); iv.writeBigUInt64BE(BigInt(Math.floor(from / 16)), 8);
  const skip = from % 16;
  return crypto.createCipheriv('aes-256-ctr', key, iv).update(Buffer.alloc(length + skip)).subarray(skip);
}
let sent = 0; let head = true;
const server = http.createServer((q, s) => {
  if (q.method === 'HEAD' && !head) { s.writeHead(405); s.end(); return; }
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  if (!head && m && m[1] === '0' && m[2] === '0') { s.writeHead(403); s.end(); return; } // no size beforehand
  const a = m ? Number(m[1]) : 0; const b = m && m[2] ? Math.min(Number(m[2]), SIZE - 1) : SIZE - 1;
  s.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${a}-${b}/${SIZE}` } : {}) });
  if (q.method === 'HEAD') { s.end(); return; }
  let at = a;
  const step = () => {
    if (s.destroyed) return; if (at > b) { s.end(); return; }
    const n = Math.min(131072, b - at + 1); const ok = s.write(content(at, n)); at += n; sent += n;
    if (ok) setTimeout(step, 25); else s.once('drain', () => setTimeout(step, 25));
  };
  step();
});
let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 15000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token, 'X-KD-Paths': '1' } }, (r) => { let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(t); } catch { /* text */ } resolve({ status: r.statusCode, data }); }); });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy()); q.end(body ? JSON.stringify(body) : undefined);
});
async function start() {
  helper = spawn(process.execPath, [HELPER], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_NET_DELAYS: '300' }, stdio: 'ignore', windowsHide: true });
  const up = await until(async () => { try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; } return (await call('GET', '/queue')).status === 200; }, 30000);
  if (!up) throw new Error('the helper did not start');
}
const stop = async (tree) => { const h = helper; if (!h || h.exitCode !== null || h.signalCode) return; const gone = new Promise((r) => h.once('exit', r)); spawnSync('taskkill', ['/PID', String(h.pid), ...(tree ? ['/T'] : []), '/F'], { windowsHide: true }); await gone; };
const killAria = () => spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process -Filter "Name='aria2c.exe' and ParentProcessId=${helper.pid}" | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true });
function compare(file) {
  const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(8 * 1024 * 1024); let at = 0; let wrong = 0; let first = -1;
  for (;;) { const n = fs.readSync(fd, buf, 0, buf.length, at); if (!n) break; const want = content(at, n); if (!buf.subarray(0, n).equals(want)) for (let i = 0; i < n; i++) if (buf[i] !== want[i]) { if (first < 0) first = at + i; wrong += 1; } at += n; }
  fs.closeSync(fd); return { size: at, wrong, first };
}
const gb = (n) => (n / 1024 ** 3).toFixed(2);

let bad = 0;
(async () => {
  console.log(`seed ${SEED}; ${gb(SIZE)} GB in ${OUT} (${gb(free)} GB free)`);
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r)); await start();
  await call('POST', '/queue/config', { scanAfter: false, connections: 16 });
  for (const known of [true, false]) {
    head = known; sent = 0; const R = rng(SEED + (known ? 0 : 1)); const steps = []; const t0 = Date.now(); const name = `big-${known ? 'known' : 'unknown'}.dat`;
    const { id } = (await call('POST', '/download', { url: `http://127.0.0.2:${FPORT}/${name}`, title: name, option: { kind: 'file', name } })).data;
    const job = async () => (await call('GET', `/jobs/${id}`)).data || {};
    await sleep(600);
    // Spread over the whole file: the next event comes a little further on each time.
    for (let k = 0; k < EVENTS; k++) {
      const goal = SIZE * ((k + R.real()) / (EVENTS + 1));
      await until(async () => { const j = await job(); if (j.status === 'paused') await call('POST', `/jobs/${id}/resume`); if (j.status === 'queued' && j.stage === 'retry') await call('POST', '/queue/wake'); return j.status === 'done' || (j.done || 0) >= goal; }, 240000);
      if ((await job()).status === 'done') break;
      const what = R.pick(['pause', 'pause', 'restart', 'crash', 'aria']); steps.push(`${what} at ${Math.round(((await job()).done || 0) / SIZE * 100)}%`);
      if (what === 'pause') { await call('POST', `/jobs/${id}/pause`); await sleep(R.int(0, 1500)); await call('POST', `/jobs/${id}/resume`); } else if (what === 'aria') killAria(); else { await stop(what === 'restart'); await start(); }
    }
    const file = path.join(OUT, name);
    const j = await until(async () => { const x = await job(); if (x.status === 'paused') await call('POST', `/jobs/${id}/resume`); if (x.status === 'queued' && x.stage === 'retry') await call('POST', '/queue/wake'); return ['done', 'error'].includes(x.status) ? x : null; }, 600000);
    const r = fs.existsSync(file) ? compare(file) : { size: 0, wrong: 0, first: -1 };
    const ok = Boolean(j) && j.status === 'done' && r.size === SIZE && !r.wrong; if (!ok) bad += 1;
    console.log(`${ok ? 'PASS ' : 'FAIL '} size ${known ? 'known' : 'unknown'} beforehand: ${r.size} of ${SIZE} bytes, ${r.wrong} wrong${r.wrong ? ` from ${r.first}` : ''}; ${gb(sent)} GB sent; ${Math.round((Date.now() - t0) / 1000)} s; ${j ? `${j.status} ${j.error}` : 'not finished'}; ${steps.join(', ')}`);
    fs.rmSync(file, { force: true });
  }
})().catch((e) => { bad += 1; console.log('FAIL ', e.stack); }).finally(async () => {
  await stop(true); server.close(); server.closeAllConnections(); await sleep(800);
  // Only the two folders this run made.
  for (const d of [OUT, DATA]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 15, retryDelay: 400 });
  console.log(`test files deleted: ${!fs.existsSync(OUT)}`); process.exit(bad ? 1 : 0);
});
