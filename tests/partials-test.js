'use strict';
// End-to-end checks for unfinished downloads (3.13): parts are written next to the file, never left behind on
// C:, refused when the drive is too small, deleted on cancel, listed (and swept) when left over, and the Save-as
// question is honoured. Starts a real helper in temp folders and a local file server on 127.0.0.2.
// Run: bin\node.exe tests\partials-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const PORT = 17693;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-partials-'));
const DATA = path.join(BASE, 'data');
const OUT = path.join(BASE, 'out');
const OTHER = path.join(BASE, 'chosen');
const results = [];
const t = async (name, fn) => {
  try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// File server: /small.bin (2 MB), /huge.bin (claims 40 TB), /slow.bin (5 MB, trickled so it can be cancelled).
const SMALL = Buffer.alloc(2 * 1024 * 1024, 7);
const slowrBytesAsked = [];
const files = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/small.bin') {
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    if (range) {
      const a = Number(range[1]); const b = range[2] ? Number(range[2]) : SMALL.length - 1;
      res.writeHead(206, { 'Content-Length': b - a + 1, 'Content-Range': `bytes ${a}-${b}/${SMALL.length}`, 'Accept-Ranges': 'bytes' });
      return res.end(req.method === 'HEAD' ? undefined : SMALL.subarray(a, b + 1));
    }
    res.writeHead(200, { 'Content-Length': SMALL.length, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream' });
    return res.end(req.method === 'HEAD' ? undefined : SMALL);
  }
  if (u === '/huge.bin') {
    res.writeHead(200, { 'Content-Length': String(40 * 1024 ** 4), 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    const chunk = Buffer.alloc(65536); let n = 0;
    const timer = setInterval(() => { if (res.destroyed || n++ > 200) { clearInterval(timer); res.destroy(); } else res.write(chunk); }, 50);
    return undefined;
  }
  if (u === '/slowr.bin') {
    // 6 MB, trickled, and it honours ranges: a paused download must continue where it stopped.
    const total = 6 * 1024 * 1024;
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const a = range ? Number(range[1]) : 0; const b = range && range[2] ? Number(range[2]) : total - 1;
    slowrBytesAsked.push(a);
    res.writeHead(range ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream', ...(range ? { 'Content-Range': `bytes ${a}-${b}/${total}` } : {}) });
    if (req.method === 'HEAD') return res.end();
    let at = a; const chunk = Buffer.alloc(4096, 5);
    const timer = setInterval(() => { if (res.destroyed || at > b) { clearInterval(timer); return res.end(); } const n = Math.min(chunk.length, b - at + 1); res.write(chunk.subarray(0, n)); at += n; }, 100);
    return undefined;
  }
  if (u === '/slow.bin') {
    const total = 5 * 1024 * 1024;
    res.writeHead(200, { 'Content-Length': total, 'Content-Type': 'application/octet-stream' });
    if (req.method === 'HEAD') return res.end();
    let sent = 0; const chunk = Buffer.alloc(16384, 3);
    const timer = setInterval(() => { if (res.destroyed || sent >= total) { clearInterval(timer); return res.end(); } res.write(chunk); sent += chunk.length; }, 100);
    return undefined;
  }
  res.writeHead(404); res.end();
});

function req(method, route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 30000, headers: { 'Content-Type': 'application/json', 'X-KD-Paths': '1', ...headers, ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch { /* not JSON */ } resolve({ status: res.statusCode, data: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const tree = (d) => { const out = []; const walk = (p) => { for (const n of fs.readdirSync(p)) { const f = path.join(p, n); if (fs.statSync(f).isDirectory()) walk(f); else out.push(path.relative(d, f)); } }; if (fs.existsSync(d)) walk(d); return out; };

(async () => {
  await new Promise((r) => files.listen(18093, '127.0.0.2', r));
  fs.mkdirSync(DATA, { recursive: true });
  // A leftover of an older version in cache\files, and one that is 5 days old.
  const legacy = path.join(DATA, 'files', '0123456789abcdef'); fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'Old Game.rar'), Buffer.alloc(1024 * 1024)); fs.writeFileSync(path.join(legacy, 'Old Game.rar.aria2'), 'x');
  const stale = path.join(DATA, 'files', 'fedcba9876543210'); fs.mkdirSync(stale, { recursive: true });
  fs.writeFileSync(path.join(stale, 'Stale.rar'), Buffer.alloc(1024)); const old = new Date(Date.now() - 5 * 86400000); fs.utimesSync(stale, old, old);

  const env = { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '1', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3' };
  const helper = spawn(NODE, [path.join(ROOT, 'helper', 'server.js')], { env, stdio: 'ignore', windowsHide: true });
  let auth = null;
  for (let i = 0; i < 60 && !auth; i++) { await sleep(250); try { auth = { 'X-KD-Token': fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim() }; } catch { /* not yet */ } }
  const waitJob = async (id, ms = 60000) => { const end = Date.now() + ms; for (;;) { const j = (await req('GET', `/jobs/${id}`, null, auth)).data; if (!['queued', 'running'].includes(j.status) || Date.now() > end) return j; await sleep(300); } };

  try {
    await t('a file is written next to its folder and leaves nothing behind', async () => {
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/small.bin', title: 'small', option: { kind: 'file', name: 'small.bin' } }, auth);
      assert(r.status === 200, `start ${r.status}`);
      const j = await waitJob(r.data.id);
      assert(j.status === 'done', `status ${j.status} ${j.error}`);
      assert(fs.existsSync(path.join(OUT, 'small.bin')) && fs.statSync(path.join(OUT, 'small.bin')).size === SMALL.length, 'file missing or wrong size');
      await sleep(500);
      const left = tree(path.join(OUT, '.kd-partial'));
      assert(!left.length, 'parts left behind: ' + left.join(', '));
      assert(!fs.existsSync(path.join(DATA, 'files', require('crypto').createHash('sha1').update('http://127.0.0.2:18093/small.bin').digest('hex').slice(0, 16))), 'written to the cache folder (C:) instead of next to the file');
    });

    await t('a file bigger than the free space is refused before writing', async () => {
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/huge.bin', title: 'huge', option: { kind: 'file', name: 'huge.bin' } }, auth);
      const j = await waitJob(r.data.id, 30000);
      assert(j.status === 'error' && j.errorCode === 'disk', `expected disk error, got ${j.status} ${j.errorCode} ${j.error}`);
      assert(/needs .* is free/.test(j.error), 'message does not say how much is needed and free: ' + j.error);
      const big = tree(path.join(OUT, '.kd-partial')).filter((f) => fs.statSync(path.join(OUT, '.kd-partial', f)).size > 1024 * 1024);
      assert(!big.length, 'wrote data anyway: ' + big.join(', '));
      return j.error;
    });

    await t('the space error carries need, free and the drives (for the download window)', async () => {
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/huge.bin?again', title: 'huge2', option: { kind: 'file', name: 'huge2.bin' } }, auth);
      const j = await waitJob(r.data.id, 30000);
      assert(j.errorCode === 'disk' && j.space && j.space.need > 0 && j.space.free >= 0 && /^[A-Z]:$/i.test(j.space.drive), 'space: ' + JSON.stringify(j.space));
      assert(Array.isArray(j.drives) && j.drives.length, 'no drives');
      return `${j.space.drive} needs ${(j.space.need / 1024 ** 4).toFixed(0)} TB`;
    });

    await t('the same file caught again (new signed link) is the same job, not a second entry', async () => {
      const before = (await req('GET', '/jobs', null, auth)).data.jobs.filter((x) => x.title === 'huge2').length;
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/huge.bin?token=fresh', title: 'huge2', option: { kind: 'file', name: 'huge2.bin' }, ask: true }, auth);
      const after = (await req('GET', '/jobs', null, auth)).data.jobs.filter((x) => x.title === 'huge2').length;
      assert(before === 1 && after === 1, `entries before ${before}, after ${after}`);
      assert(r.data.status === 'error', 'returned ' + r.data.status);
      return 'one entry';
    });

    await t('pause keeps the parts and resume continues from them', async () => {
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/slowr.bin', title: 'slowr', option: { kind: 'file', name: 'slowr.bin' } }, auth);
      await sleep(3500);
      const p = await req('POST', `/jobs/${r.data.id}/pause`, {}, auth);
      assert(p.status === 200, 'pause ' + p.status);
      let j; for (let i = 0; i < 40; i++) { j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data; if (j.status === 'paused') break; await sleep(250); }
      assert(j.status === 'paused', 'status ' + j.status);
      const parts = tree(path.join(OUT, '.kd-partial')).filter((f) => /slowr/.test(f));
      assert(parts.length, 'parts were deleted on pause');
      const asked = slowrBytesAsked.length;
      await req('POST', `/jobs/${r.data.id}/resume`, {}, auth);
      j = await waitJob(r.data.id, 60000);
      assert(j.status === 'done', `after resume: ${j.status} ${j.error}`);
      assert(fs.statSync(path.join(OUT, 'slowr.bin')).size === 6 * 1024 * 1024, 'wrong size');
      const later = slowrBytesAsked.slice(asked);
      // aria2's first request after a restart has no range (it learns the size); every part request continues.
      const ranged = later.filter((a) => a > 0);
      assert(ranged.length && ranged.length >= later.length - 1, 'resume started from 0: ' + later.join(','));
      return `${ranged.length} parts continued after the pause`;
    });

    await t('cancelling removes the parts', async () => {
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/slow.bin', title: 'slow', option: { kind: 'file', name: 'slow.bin' } }, auth);
      await sleep(2500);
      await req('POST', `/jobs/${r.data.id}/cancel`, {}, auth);
      const j = await waitJob(r.data.id, 20000);
      assert(j.status === 'cancelled', 'status ' + j.status);
      await sleep(1500);
      const left = tree(path.join(OUT, '.kd-partial')).filter((f) => /slow/.test(f));
      assert(!left.length, 'cancelled parts left: ' + left.join(', '));
    });

    await t('Save-as: the answer from the app decides the folder and the name', async () => {
      // Play the app: poll for commands and answer the ask.save one.
      let asked = null;
      const appLoop = setInterval(async () => {
        const c = (await req('GET', '/app/commands', null, auth).catch(() => ({ data: {} }))).data;
        for (const cmd of (c && c.commands) || []) {
          if (cmd.type !== 'ask.save') continue;
          asked = cmd.params;
          await req('POST', `/app/commands/${cmd.id}/result`, { result: { dir: OTHER, name: 'renamed.bin' } }, auth);
        }
      }, 200);
      await sleep(800); // the app counts as online once it has polled
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/small.bin?ask', title: 'asked', option: { kind: 'file', name: 'small.bin' }, ask: true }, auth);
      assert(r.data.status === 'queued' && r.data.stage === 'asking', `should wait for the answer: ${r.data.status}/${r.data.stage}`);
      const j = await waitJob(r.data.id);
      clearInterval(appLoop);
      assert(asked && asked.size === SMALL.length && Array.isArray(asked.drives) && asked.drives.length, 'question lacked size or drives');
      assert(j.status === 'done' && fs.existsSync(path.join(OTHER, 'renamed.bin')), `not saved where chosen: ${j.status} ${j.error}`);
      assert(!fs.existsSync(path.join(OUT, 'renamed.bin')), 'also written to the default folder');
    });

    await t('Save-as like IDM: the file downloads while the window is open; the answer moves it and it goes on', async () => {
      let answer = null;
      const appLoop = setInterval(async () => {
        const c = (await req('GET', '/app/commands', null, auth).catch(() => ({ data: {} }))).data;
        for (const cmd of (c && c.commands) || []) {
          if (cmd.type !== 'ask.save') { await req('POST', `/app/commands/${cmd.id}/result`, { result: true }, auth); continue; }
          answer = () => req('POST', `/app/commands/${cmd.id}/result`, { result: { dir: OTHER, name: 'early.bin' } }, auth);
        }
      }, 200);
      await sleep(800);
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/slowr.bin?early', title: 'early', option: { kind: 'file', name: 'slowr.bin' }, ask: true }, auth);
      let j; let got = 0;
      for (let i = 0; i < 40 && !got; i++) { await sleep(250); j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data; got = j.total ? (j.total * j.percent) / 100 : 0; }
      assert(j.stage === 'asking', 'should still be asking: ' + j.stage);
      assert(got > 0 || j.speed > 0, 'nothing arrived while the window was open');
      await sleep(1500);
      j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data;
      const before = j.percent;
      assert(answer, 'the window was never asked');
      await answer();
      j = await waitJob(r.data.id, 90000);
      clearInterval(appLoop);
      assert(j.status === 'done' && fs.existsSync(path.join(OTHER, 'early.bin')), `not saved where chosen: ${j.status} ${j.error}`);
      assert(fs.statSync(path.join(OTHER, 'early.bin')).size === 6 * 1024 * 1024, 'wrong size');
      assert(!tree(path.join(OUT, '.kd-partial')).some((f) => /slowr|early/.test(f)), 'early parts left behind in the usual folder');
      return `${before}% before the answer`;
    });

    await t('Save-as "Later" waits in the queue; the same link again is the same job; Start queue runs it', async () => {
      const appLoop = setInterval(async () => {
        const c = (await req('GET', '/app/commands', null, auth).catch(() => ({ data: {} }))).data;
        for (const cmd of (c && c.commands) || []) {
          await req('POST', `/app/commands/${cmd.id}/result`, { result: cmd.type === 'ask.save' ? { dir: OTHER, name: 'later.bin', later: true, newQueue: 'Night' } : true }, auth);
        }
      }, 200);
      await sleep(800);
      const body = { url: 'http://127.0.0.2:18093/small.bin?later', title: 'later', option: { kind: 'file', name: 'small.bin' }, ask: true };
      const r = await req('POST', '/download', body, auth);
      let j; for (let i = 0; i < 40; i++) { j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data; if (j.later && j.stage !== 'asking') break; await sleep(250); }
      await sleep(1500);
      j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data;
      assert(j.later && j.status === 'queued', 'should wait in the queue: ' + j.status);
      const night = (await req('GET', '/queue', null, auth)).data.queues.find((q) => q.name === 'Night');
      assert(night && j.queue === night.id, 'J1: the new queue was not made or the download is not in it: ' + j.queue);
      const again = await req('POST', '/download', body, auth);
      assert(again.data.id === r.data.id, 'a second job was made for the same link');
      clearInterval(appLoop);
      await req('POST', '/queue/start', { queue: night.id }, auth);
      j = await waitJob(r.data.id);
      assert(j.status === 'done' && fs.existsSync(path.join(OTHER, 'later.bin')), `${j.status} ${j.error}`);
    });

    await t('Save-as: an unanswered window waits; the app closing leaves the download paused, never finished on its own', async () => {
      // Play an app that takes the question but never answers, then goes away.
      const appLoop = setInterval(() => { req('GET', '/app/commands', null, auth).catch(() => {}); }, 300);
      await sleep(800);
      const r = await req('POST', '/download', { url: 'http://127.0.0.2:18093/small.bin?noanswer', title: 'noanswer', option: { kind: 'file', name: 'noanswer.bin' }, ask: true }, auth);
      await sleep(3000);
      let j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data;
      assert(j.status === 'queued' && j.stage === 'asking', 'should still be asking: ' + j.status + '/' + j.stage);
      clearInterval(appLoop);
      for (let i = 0; i < 40; i++) { j = (await req('GET', `/jobs/${r.data.id}`, null, auth)).data; if (j.status !== 'queued') break; await sleep(1000); }
      assert(j.status === 'paused', 'after the app closed it should be paused, not ' + j.status);
      assert(!fs.existsSync(path.join(OUT, 'noanswer.bin')), 'it started by itself');
      await req('POST', `/jobs/${r.data.id}/remove`, {}, auth);
    });

    await t('leftovers of older versions are listed, deletable, and swept when too old', async () => {
      const r = await req('GET', '/unfinished', null, auth);
      await sleep(800); // deletion runs in the background
      const names = r.data.items.map((x) => x.name);
      assert(names.includes('Old Game.rar'), 'legacy leftover not listed: ' + names.join(', '));
      assert(!names.includes('Stale.rar') && !fs.existsSync(stale), 'a 5-day-old leftover survived a 3-day limit');
      const item = r.data.items.find((x) => x.name === 'Old Game.rar');
      assert(item.size >= 1024 * 1024 && item.resumable === false, 'size or resumable wrong');
      const d = await req('POST', '/unfinished/delete', { id: item.id }, auth);
      assert(d.status === 200, 'delete ' + d.status);
      await sleep(800);
      assert(!fs.existsSync(legacy), 'leftover still on disk after delete');
    });

    await t('free space per drive is reported', async () => {
      const r = await req('GET', '/disk', null, auth);
      assert(r.status === 200 && r.data.drives.length && r.data.out.free > 0, 'no drive info');
      return r.data.drives.map((x) => `${x.drive} ${(x.free / 1024 ** 3).toFixed(0)} GB free`).join(', ');
    });
  } finally {
    helper.kill();
    files.close();
    await sleep(800);
    try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { /* still in use */ }
  }
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
