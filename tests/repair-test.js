'use strict';
// 3.16.2, end to end against a real helper in a temp folder: a damaged queue.json (a copy is kept, everything readable
// comes back, the rest is told), the last-good copy, and "Download again" for an archive that failed its test.
// Run: node tests\repair-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const HELPER = process.env.KD_HELPER || path.join(__dirname, '..', 'helper', 'server.js'); // or a deliberately broken copy
const PORT = 17689; const FPORT = 18206;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-repair-'));
const DATA = path.join(BASE, 'data'); const OUT = path.join(BASE, 'out'); const LOG = path.join(BASE, 'helper.log');
for (const d of [DATA, OUT]) fs.mkdirSync(d, { recursive: true });
const QUEUE = path.join(DATA, 'queue.json'); const GOOD = path.join(DATA, 'queue.last-good.json');
let passed = 0; let failed = 0;
const t = async (name, fn) => { try { const r = await fn(); passed += 1; console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { failed += 1; console.log('FAIL ', name, '—', e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(150); } };

let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 8000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token, 'X-KD-Paths': '1' } }, (r) => {
    let s = ''; r.on('data', (d) => { s += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(s); } catch { /* text */ } resolve({ status: r.statusCode, data }); });
  });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy());
  q.end(body ? JSON.stringify(body) : undefined);
});
async function start() {
  const log = fs.openSync(LOG, 'a');
  helper = spawn(process.execPath, [HELPER], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3' }, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  const up = await until(async () => { try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; } return (await call('GET', '/queue')).status === 200; }, 20000);
  assert(up, 'the helper did not start: ' + fs.readFileSync(LOG, 'utf8').slice(-400));
}
async function stop() {
  const h = helper; if (!h || h.exitCode !== null || h.signalCode) return;
  const gone = new Promise((r) => h.once('exit', r));
  spawnSync('taskkill', ['/PID', String(h.pid), '/T', '/F'], { windowsHide: true });
  await gone;
}
const titles = async () => (await call('GET', '/jobs')).data.jobs.map((j) => j.title).sort().join();
const notices = async () => (await call('GET', '/notices')).data.notices;

// A zip with one stored file; damaged: one byte of the file's data changed, the checksum left as it was.
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = zlib.crc32 || ((b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; });
function zip(name, data) {
  const n = Buffer.from(name); const crc = crc32(data);
  const common = Buffer.alloc(26); common.writeUInt16LE(20, 0); common.writeUInt16LE(0x5000, 8); common.writeUInt32LE(crc, 10); common.writeUInt32LE(data.length, 14); common.writeUInt32LE(data.length, 18); common.writeUInt16LE(n.length, 22);
  const local = Buffer.concat([Buffer.from('504b0304', 'hex'), common, n, data]);
  const central = Buffer.concat([Buffer.from('504b01021400', 'hex'), common, Buffer.alloc(14), n]);
  const end = Buffer.alloc(22); end.write('504b0506', 0, 'hex'); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length, 12); end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}
const whole = zip('setup-1.bin', crypto.randomBytes(3 * 1024 * 1024));
const damaged = Buffer.from(whole); damaged[1500000] ^= 0xff;

const site = { body: damaged, status: 200, sent: 0, delay: 0 };
const server = http.createServer((q, s) => {
  if (site.status !== 200) { s.writeHead(site.status); s.end(); return; }
  const b = site.body; const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
  const from = m ? Number(m[1]) : 0; const to = m && m[2] ? Math.min(Number(m[2]), b.length - 1) : b.length - 1;
  s.writeHead(m ? 206 : 200, { 'Content-Type': 'application/zip', 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${from}-${to}/${b.length}` } : {}) });
  if (q.method === 'HEAD') { s.end(); return; }
  let at = from;
  const step = () => { if (s.destroyed) return; if (at > to) { s.end(); return; } const n = Math.min(65536, to - at + 1); s.write(b.subarray(at, at + n)); at += n; site.sent += n; setTimeout(step, site.delay); };
  step();
});

const entry = (i) => ({ id: String(i).padStart(12, 'a'), url: `http://127.0.0.2:9/f${i}.zip`, title: `f${i}`, option: { kind: 'file', name: `f${i}.zip`, referer: '' }, folder: '', base: OUT, videoId: '', key: '', force: false, fallbackToFile: false, attempts: 0, paused: true, later: false, limit: 0, queuePaused: false, size: 0, queue: 'main', checksum: null, partUrl: '', gamingPaused: false, mirrors: [] });
const clean = () => { for (const n of fs.readdirSync(DATA)) if (/^(queue|notices|history)/.test(n)) fs.rmSync(path.join(DATA, n), { recursive: true, force: true }); };
const copies = () => fs.readdirSync(DATA).filter((n) => /^queue\.damaged-/.test(n));

(async () => {
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r));

  await t('a queue cut in the middle of its fourth entry, no copy: three come back, the loss is told, the damaged file is kept', async () => {
    clean(); const full = JSON.stringify([1, 2, 3, 4, 5].map(entry)); const cut = full.slice(0, full.indexOf('"f4.zip"'));
    fs.writeFileSync(QUEUE, cut); await start();
    assert(await titles() === 'f1,f2,f3', await titles());
    // Stopped in the same moment: what came back is on the disk already, and the damaged file is not the last-good copy.
    assert(JSON.parse(fs.readFileSync(QUEUE, 'utf8')).length === 3 && !fs.existsSync(GOOD), 'the recovered list is not saved');
    const [n] = await notices();
    assert(n && n.kind === 'queue' && n.read === 3 && n.lost === 1 && n.more === true, JSON.stringify(n));
    assert(copies().length === 1 && fs.readFileSync(path.join(DATA, copies()[0]), 'utf8') === cut && n.file === path.join(DATA, copies()[0]), 'copy ' + copies());
    await stop(); await start();
    assert((await notices()).length === 1, 'the notice did not survive a restart');
    await call('POST', `/notices/${n.id}/seen`); assert((await notices()).length === 0, 'shown, and still there');
    await stop(); await start();
    assert((await notices()).length === 0 && await titles() === 'f1,f2,f3' && copies().length === 1, 'told again, or lost after a second start');
    await stop();
    return 'kept, told once';
  });

  await t('a queue filled with zeros, with the copy saved before it: everything comes back and nobody is bothered', async () => {
    clean(); fs.writeFileSync(QUEUE, '\u0000'.repeat(900)); fs.writeFileSync(GOOD, JSON.stringify([1, 2, 3].map(entry)));
    await start();
    assert(await titles() === 'f1,f2,f3', await titles()); assert((await notices()).length === 0, JSON.stringify(await notices())); assert(copies().length === 1, 'no copy of the damaged file');
    await stop();
  });

  await t('the copy never brings back what was finished after it was saved, and a healthy queue never uses it', async () => {
    clean(); fs.writeFileSync(GOOD, JSON.stringify([1, 2].map(entry))); fs.writeFileSync(QUEUE, '[{"id":"aa');
    fs.writeFileSync(path.join(DATA, 'history.json'), JSON.stringify([{ id: 'bbbbbbbbbbbb', url: entry(1).url, title: 'f1', file: path.join(OUT, 'f1.zip'), size: 1, at: Date.now() + 1000 }]));
    await start(); assert(await titles() === 'f2', await titles()); await stop();
    clean(); fs.writeFileSync(GOOD, JSON.stringify([1, 2].map(entry))); fs.writeFileSync(QUEUE, JSON.stringify([entry(3)]));
    await start(); assert(await titles() === 'f3' && copies().length === 0, await titles()); await stop();
  });

  await t('stopped between the two renames of a save (no queue.json): the copy is used', async () => {
    clean(); fs.writeFileSync(GOOD, JSON.stringify([1, 2].map(entry)));
    await start(); assert(await titles() === 'f1,f2', await titles()); assert((await notices()).length === 0, 'a notice for nothing'); await stop();
  });

  await t('every save keeps the one before it', async () => {
    clean(); fs.writeFileSync(QUEUE, JSON.stringify([1, 2].map(entry))); await start();
    await call('POST', `/jobs/${entry(1).id}/cancel`); await sleep(900);
    const now = JSON.parse(fs.readFileSync(QUEUE, 'utf8')).map((x) => x.title).join(); const before = JSON.parse(fs.readFileSync(GOOD, 'utf8')).map((x) => x.title).join();
    await stop(); assert(now === 'f2' && before === 'f1,f2', `now ${now}, before ${before}`);
  });

  let hist = null; const file = path.join(OUT, 'game.zip');
  const entries = async () => (await call('GET', '/history')).data.entries.filter((h) => h.file === file);
  await t('a damaged archive: the test finds it, names the part, and a notice waits for the user, also after a restart', async () => {
    clean(); site.body = damaged; await start();
    await call('POST', '/download', { url: `http://127.0.0.2:${FPORT}/game.zip`, title: 'game', option: { kind: 'file', name: 'game.zip' } });
    const n = await until(async () => (await notices())[0], 60000);
    assert(n && n.kind === 'archive' && n.file === file && /setup-1\.bin/.test(n.detail), JSON.stringify(n));
    await stop(); await start();
    assert((await notices()).length === 1, 'lost at a restart');
    [hist] = await entries(); assert(hist && hist.archive.state === 'bad' && n.entry === hist.id, JSON.stringify(hist));
    return n.detail;
  });
  await t('Download again while the link is dead: it fails, and the damaged file is still there', async () => {
    site.status = 404; const r = await call('POST', `/history/${hist.id}/again`); assert(r.status === 200, JSON.stringify(r));
    const j = await until(async () => { const x = (await call('GET', `/jobs/${r.data.id}`)).data; return x.status === 'error' ? x : null; }, 60000);
    assert(j && fs.readFileSync(file).equals(damaged), 'the file is gone or changed'); await call('POST', `/jobs/${r.data.id}/remove`); site.status = 200;
  });
  await t('Download again: from the first byte, the damaged file replaced only at the end, the new one passes the test', async () => {
    site.body = whole; site.sent = 0; site.delay = 40;
    const r = await call('POST', `/history/${hist.id}/again`); assert(r.status === 200 && r.data.id, JSON.stringify(r));
    assert((await notices()).length === 0, 'the notice is still there');
    assert(await until(async () => site.sent > 300000, 20000), 'nothing was sent'); assert(fs.readFileSync(file).equals(damaged), 'replaced too early');
    const j = await until(async () => { const x = (await call('GET', `/jobs/${r.data.id}`)).data; return x.archive && ['ok', 'bad'].includes(x.archive.state) ? x : null; }, 60000);
    assert(j && j.status === 'done' && j.file === file && j.archive.state === 'ok', JSON.stringify(j));
    assert(fs.readFileSync(file).equals(whole), 'not the new file'); assert(site.sent >= whole.length, `only ${site.sent} bytes were fetched`);
    const left = fs.readdirSync(OUT).filter((x) => x !== '.kd-partial'); assert(left.join() === 'game.zip', left.join());
    const h = await entries(); assert(h.length === 1 && h[0].archive.state === 'ok' && (await notices()).length === 0, JSON.stringify(h));
    assert((await call('POST', `/history/${h[0].id}/again`)).status === 409, 'a healthy file may not be fetched again this way');
  });
  await stop(); server.close(); server.closeAllConnections();
})().catch((e) => { failed += 1; console.log('FAIL ', e.stack); }).finally(async () => {
  await stop(); await sleep(300);
  if (!process.env.KD_KEEP) fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
});
