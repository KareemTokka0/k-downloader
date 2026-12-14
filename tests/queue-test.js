'use strict';
// End-to-end checks for the download queue (3.14.2): how many run at once, order (up/down, drag), Later + Start
// queue + the "queue finished" mark, pause / resume / restart, the speed limit, category folders, and the queue
// coming back after the helper is killed mid-download (continuing from its parts).
// Run: node tests\queue-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const PORT = 17694;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-queue-'));
const DATA = path.join(BASE, 'data');
const OUT = path.join(BASE, 'out');
const ZIPS = path.join(BASE, 'compressed');
const results = [];
const t = async (name, fn) => {
  try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// /trickle/<name>: 3 MB at ~40 KB/s, honours ranges. /fast/<name>: 24 MB as fast as asked, honours ranges.
const asked = {};
const files = http.createServer((req, res) => {
  const m = /^\/(trickle|fast)\/([\w.-]+)/.exec(req.url);
  if (!m) { res.writeHead(404); return res.end(); }
  const total = m[1] === 'fast' ? 24 * 1024 * 1024 : 3 * 1024 * 1024;
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = range ? Number(range[1]) : 0; const b = range && range[2] ? Number(range[2]) : total - 1;
  (asked[m[2]] = asked[m[2]] || []).push(a);
  res.writeHead(range ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream', ...(range ? { 'Content-Range': `bytes ${a}-${b}/${total}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  let at = a;
  const step = m[1] === 'fast' ? 256 * 1024 : 4096;
  const chunk = Buffer.alloc(step, 9);
  // A .rar starts with the RAR signature, so the helper's file check accepts it.
  if (/\.rar$/.test(m[2]) && a === 0) Buffer.from('Rar!\x1a\x07\x00', 'latin1').copy(chunk);
  const send = () => {
    if (res.destroyed) return;
    if (at > b) { res.end(); return; }
    const n = Math.min(step, b - at + 1);
    at += n;
    if (res.write(chunk.subarray(0, n))) setTimeout(send, m[1] === 'fast' ? 0 : 100); else res.once('drain', send);
  };
  send();
  return undefined;
});

function req(method, route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 30000, headers: { 'Content-Type': 'application/json', 'X-KD-Paths': '1', ...headers, ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch { /* not JSON */ } resolve({ status: res.statusCode, data: j }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}

let helper = null;
let auth = null;
async function startHelper() {
  const env = { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3' };
  helper = spawn(NODE, [path.join(ROOT, 'helper', 'server.js')], { env, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { auth = { 'X-KD-Token': fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim() }; const h = await req('GET', '/health', null, auth); if (h.status === 200) return; } catch { /* not yet */ }
  }
  throw new Error('helper did not start');
}
const job = async (id) => (await req('GET', `/jobs/${id}`, null, auth)).data;
const all = async () => (await req('GET', '/jobs', null, auth)).data.jobs.map((x) => `${x.title}:${x.status}${x.error ? '(' + x.error.slice(0, 60) + ')' : ''}`).join(' ');
const add = async (url, name, extra = {}) => (await req('POST', '/download', { url, title: name, option: { kind: 'file', name }, ...extra }, auth)).data;
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(250); } };
// This test's own helper with its aria2 processes, by process id: a download of the installed app is never touched.
const killAria = () => new Promise((r) => { const k = spawn('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); k.on('exit', r); k.on('error', r); });

(async () => {
  await new Promise((r) => files.listen(18094, '127.0.0.2', r));
  fs.mkdirSync(DATA, { recursive: true });
  await startHelper();
  const S = 'http://127.0.0.2:18094';

  await t('max 2 at once: the third waits in the queue', async () => {
    const q = await req('POST', '/queue/config', { maxParallel: 2 }, auth);
    assert(q.data.maxParallel === 2, 'config ' + JSON.stringify(q.data));
    const a = await add(`${S}/trickle/a.bin`, 'a.bin'); const b = await add(`${S}/trickle/b.bin`, 'b.bin'); const c = await add(`${S}/trickle/c.bin`, 'c.bin');
    await sleep(1500);
    const st = await Promise.all([a, b, c].map((x) => job(x.id)));
    assert(st[0].status === 'running' && st[1].status === 'running' && st[2].status === 'queued', st.map((x) => x.status).join(','));
    global.abc = [a.id, b.id, c.id];
    return st.map((x) => x.status).join(', ');
  });

  await t('pause answers at once, before aria2 is gone; Resume and Cancel right after it are obeyed', async () => {
    const x = (await add(`${S}/trickle/quick.bin`, 'quick.bin')).id;
    const live = async () => until(async () => { const j = await job(x); return j.status === 'running' && j.speed > 0; });
    const [, b0] = global.abc;
    await req('POST', `/jobs/${b0}/pause`, {}, auth);
    await req('POST', `/jobs/${global.abc[2]}/pause`, {}, auth);
    assert(await live(), 'never ran');
    const at = Date.now();
    assert((await req('POST', `/jobs/${x}/pause`, {}, auth)).status === 200, 'pause');
    const p = await job(x); const took = Date.now() - at;
    assert(p.status === 'paused' && p.speed === 0 && p.eta === 0, `right after pause: ${p.status} at ${p.speed} B/s`);
    assert((await req('POST', `/jobs/${x}/resume`, {}, auth)).status === 200, 'resume right after pause');
    assert(await live(), 'did not go on: ' + (await job(x)).status);
    const held = (await job(x)).percent;
    await req('POST', `/jobs/${x}/pause`, {}, auth);
    await req('POST', `/jobs/${x}/cancel`, {}, auth);
    assert(await until(async () => (await job(x)).status === 'cancelled'), 'cancel right after pause: ' + (await job(x)).status);
    for (const id of [b0, global.abc[2]]) await req('POST', `/jobs/${id}/resume`, {}, auth);
    assert(await until(async () => (await job(b0)).status === 'running' && (await job(global.abc[2])).status === 'queued'), 'the others are not back');
    return `paused after ${took} ms${p.pausing ? ' (aria2 still closing)' : ''}, ${held}%`;
  });

  await t('cancel answers at once; its place in the queue goes to the next one', async () => {
    const [a0, b0, c0] = global.abc;
    for (const id of [a0, b0, c0]) await req('POST', `/jobs/${id}/pause`, {}, auth);
    const was = (await req('GET', '/queue', null, auth)).data.maxParallel;
    await req('POST', '/queue/config', { maxParallel: 1 }, auth);
    const x = (await add(`${S}/trickle/cx.bin`, 'cx.bin')).id;
    const y = (await add(`${S}/trickle/cy.bin`, 'cy.bin')).id;
    assert(await until(async () => { const j = await job(x); return j.status === 'running' && j.speed > 0; }), 'x never ran');
    assert((await job(y)).status === 'queued', 'y should wait (one at a time)');
    const at = Date.now();
    assert((await req('POST', `/jobs/${x}/cancel`, {}, auth)).status === 200, 'cancel');
    const cx = await job(x); const took = Date.now() - at;
    assert(cx.status === 'cancelled' && cx.speed === 0, 'right after cancel: ' + cx.status);
    assert(await until(async () => (await job(y)).status === 'running', 5000), 'the next one did not start');
    const next = Date.now() - at;
    await req('POST', `/jobs/${y}/cancel`, {}, auth);
    await req('POST', '/queue/config', { maxParallel: was }, auth);
    for (const id of [a0, b0, c0]) await req('POST', `/jobs/${id}/resume`, {}, auth);
    assert(await until(async () => (await job(a0)).status === 'running' && (await job(b0)).status === 'running' && (await job(c0)).status === 'queued'), 'the others are not back');
    return `cancelled after ${took} ms, next started after ${next} ms`;
  });

  await t('pause one: the waiting one starts; resume puts it back in line', async () => {
    const [a, , c] = global.abc;
    assert((await req('POST', `/jobs/${a}/pause`, {}, auth)).status === 200, 'pause');
    const started = await until(async () => (await job(c)).status === 'running');
    assert(started, 'third did not start after a pause');
    const pa = await until(async () => (await job(a)).status === 'paused');
    assert(pa, 'not paused');
    await req('POST', `/jobs/${a}/resume`, {}, auth);
    const s = (await job(a)).status;
    assert(s === 'queued', 'resumed should wait (2 running): ' + s);
    return 'paused → c started → a waits';
  });

  await t('move up / down and drag order decide which waiting one starts next', async () => {
    const d = await add(`${S}/trickle/d.bin`, 'd.bin');
    const [a] = global.abc;
    // a and d wait; a is first. Move d up: d is before a.
    assert((await req('POST', `/jobs/${d.id}/up`, {}, auth)).status === 200, 'up');
    let ja = await job(a); let jd = await job(d.id);
    assert(jd.order < ja.order, `d ${jd.order} should be before a ${ja.order}`);
    // Drag back: the order a, d.
    await req('POST', '/queue/order', { ids: [a, d.id] }, auth);
    ja = await job(a); jd = await job(d.id);
    assert(ja.order < jd.order, 'drag order not applied');
    global.d = d.id;
    return 'up and drag both work';
  });

  await t('cancel and restart', async () => {
    const id = global.d;
    await req('POST', `/jobs/${id}/cancel`, {}, auth);
    assert((await until(async () => (await job(id)).status === 'cancelled')), 'not cancelled: ' + (await all()));
    assert((await req('POST', `/jobs/${id}/restart`, {}, auth)).status === 200, 'restart refused');
    const s = (await job(id)).status;
    assert(['queued', 'running'].includes(s), 'restart status ' + s);
    await req('POST', `/jobs/${id}/cancel`, {}, auth);
    return 'restarted, then cancelled again';
  });

  await t('Later waits for Start queue; the queue stops itself when done and says so', async () => {
    for (const id of global.abc) await req('POST', `/jobs/${id}/cancel`, {}, auth);
    await sleep(800);
    const l = await add(`${S}/fast/later.bin`, 'later.bin', { later: true });
    await sleep(1200);
    let j = await job(l.id);
    assert(j.later && j.status === 'queued', 'should wait: ' + j.status);
    const before = (await req('GET', '/queue', null, auth)).data.finishedAt;
    const s = await req('POST', '/queue/start', {}, auth);
    assert(s.data.running, 'queue did not start');
    j = await until(async () => { const x = await job(l.id); return x.status === 'done' ? x : null; }, 30000);
    assert(j, 'later item not downloaded');
    const q = await until(async () => { const x = (await req('GET', '/queue', null, auth)).data; return !x.running && x.finishedAt > before ? x : null; });
    assert(q, 'queue did not mark itself finished');
    return 'done, queue stopped with finishedAt';
  });

  await t('speed limit: a 64 KB/s limit holds a fast file down', async () => {
    const f = await add(`${S}/fast/limited.bin`, 'limited.bin');
    await req('POST', `/jobs/${f.id}/limit`, { kbps: 64 }, auth);
    await sleep(6000);
    const j = await job(f.id);
    assert(j.status === 'running', 'status ' + j.status + ' ' + j.error);
    assert(j.speed > 0 && j.speed < 64 * 1024 * 1.6, `speed ${Math.round(j.speed / 1024)} KB/s`);
    await req('POST', `/jobs/${f.id}/cancel`, {}, auth);
    return `${Math.round(j.speed / 1024)} KB/s`;
  });

  await t('global speed limit is shared by the running ones', async () => {
    await req('POST', '/queue/config', { speedLimit: 100 }, auth);
    const g = await add(`${S}/fast/global.bin`, 'global.bin');
    await sleep(6000);
    const j = await job(g.id);
    await req('POST', `/jobs/${g.id}/cancel`, {}, auth);
    await req('POST', '/queue/config', { speedLimit: 0 }, auth);
    assert(j.speed > 0 && j.speed < 100 * 1024 * 1.6, `speed ${Math.round(j.speed / 1024)} KB/s ${j.status} | ${await all()}`);
    return `${Math.round(j.speed / 1024)} KB/s`;
  });

  await t('a category folder catches browser downloads of that kind', async () => {
    await req('POST', '/queue/config', { categories: { compressed: ZIPS } }, auth);
    const r = await req('POST', '/download', { url: `${S}/fast/pack.rar`, title: 'pack.rar', option: { kind: 'file', name: 'pack.rar' } }, { ...auth, Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' });
    const j = await until(async () => { const x = await job(r.data.id); return ['done', 'error'].includes(x.status) ? x : null; }, 30000);
    assert(j && j.status === 'done' && fs.existsSync(path.join(ZIPS, 'pack.rar')), `not in the category folder: ${j && j.status} ${j && j.out} ${j && j.error}`);
    assert(j.category === 'compressed', 'category ' + j.category);
    return j.out;
  });

  await t('proxy: a bad one is refused, a good one is kept, empty clears it', async () => {
    const bad = await req('POST', '/queue/config', { proxy: 'http://x; rm -rf' }, auth);
    assert(bad.status === 400, 'bad proxy accepted: ' + bad.status);
    const good = await req('POST', '/queue/config', { proxy: 'socks5://127.0.0.1:1080' }, auth);
    assert(good.data.proxy === 'socks5://127.0.0.1:1080', 'not kept');
    const off = await req('POST', '/queue/config', { proxy: '' }, auth);
    assert(off.data.proxy === '', 'not cleared');
    return 'ok';
  });

  await t('named queues: own items wait, run with their own "at once", move between, rename, delete', async () => {
    await req('POST', '/queue/config', { maxParallel: 3 }, auth);
    const A = (await req('POST', '/queues', { name: 'Night', maxParallel: 1 }, auth)).data.created;
    const B = (await req('POST', '/queues', { name: 'Work', maxParallel: 2 }, auth)).data.created;
    assert(A && B, 'queues not created');
    const a = []; const b = [];
    for (let i = 0; i < 3; i++) a.push((await add(`${S}/trickle/qa${i}.bin`, `qa${i}.bin`, { queue: A })).id);
    for (let i = 0; i < 3; i++) b.push((await add(`${S}/trickle/qb${i}.bin`, `qb${i}.bin`, { queue: B })).id);
    await sleep(1500);
    const idle = await Promise.all([...a, ...b].map(job));
    assert(idle.every((x) => x.status === 'queued' && x.later), 'J2 started before its queue: ' + idle.map((x) => x.status).join(','));
    await req('POST', '/queue/start', { queue: A }, auth);
    await req('POST', '/queue/start', { queue: B }, auth);
    await sleep(2500);
    const runA = (await Promise.all(a.map(job))).filter((x) => x.status === 'running').length;
    const runB = (await Promise.all(b.map(job))).filter((x) => x.status === 'running').length;
    assert(runA === 1 && runB === 2, `J3 each queue its own at-once: A ${runA}/1, B ${runB}/2`);
    // J4: the last waiting item of A goes to B (B's at-once still 2, so it waits there)
    const mv = await req('POST', `/jobs/${a[2]}/queue`, { queue: B }, auth);
    const moved = await job(a[2]);
    assert(mv.status === 200 && moved.queue === B, 'J4 move failed: ' + mv.status + ' ' + moved.queue);
    // J5: rename and delete; deleting moves its items to the main queue
    const rn = (await req('POST', `/queues/${A}`, { name: 'Night 2' }, auth)).data.queues.find((q) => q.id === A);
    assert(rn && rn.name === 'Night 2', 'J5 rename');
    await req('POST', '/queue/stop', { queue: B }, auth);
    const del = (await req('POST', `/queues/${B}/delete`, {}, auth)).data;
    assert(!del.queues.some((q) => q.id === B) && (await job(b[2])).queue === 'main', 'J5 delete did not move items to main');
    // J6: A survives a restart, with its item still in it
    await killAria(); await sleep(1500);
    await startHelper();
    const qs = (await req('GET', '/queue', null, auth)).data.queues;
    const back = qs.find((q) => q.id === A);
    const kept = (await req('GET', '/jobs', null, auth)).data.jobs.filter((x) => x.queue === A);
    assert(back && back.name === 'Night 2' && back.maxParallel === 1 && kept.length >= 1, 'J6 queue not restored: ' + JSON.stringify(back) + ' items ' + kept.length);
    for (const x of (await req('GET', '/jobs', null, auth)).data.jobs) await req('POST', `/jobs/${x.id}/cancel`, {}, auth);
    await req('POST', `/queues/${A}/delete`, {}, auth);
    return `A ran ${runA}/1, B ran ${runB}/2; moved, renamed, deleted; "${back.name}" came back with ${kept.length} item(s)`;
  });

  await t('killed mid-download: the queue comes back in order and continues from its parts', async () => {
    await req('POST', '/queue/config', { maxParallel: 1 }, auth);
    const k = await add(`${S}/trickle/kill.bin`, 'kill.bin');
    const w = await add(`${S}/trickle/wait.bin`, 'wait.bin');
    await sleep(5000);
    const before = await job(k.id);
    assert(before.status === 'running' && before.percent > 0, `not downloading: ${before.status} ${before.percent} | ${await all()}`);
    await killAria(); await sleep(1500);
    await startHelper();
    const list = (await req('GET', '/jobs', null, auth)).data.jobs.filter((x) => ['kill.bin', 'wait.bin'].includes(x.title)).sort((a, b) => a.order - b.order);
    assert(list.length === 2 && list[0].title === 'kill.bin' && list[1].title === 'wait.bin', 'queue not restored in order: ' + list.map((x) => x.title).join(','));
    await sleep(4000);
    const offsets = asked['kill.bin'] || [];
    assert(offsets.some((o) => o > 0), 'did not continue from the parts: ' + offsets.join(','));
    for (const x of list) await req('POST', `/jobs/${x.id}/cancel`, {}, auth);
    void w;
    return `continued from byte ${Math.max(...offsets)}`;
  });

  files.close();
  await killAria();
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { /* still in use */ }
  const failed = results.filter((x) => !x).length;
  console.log(failed ? `\n${results.length - failed} passed, ${failed} failed` : `\n${results.length} passed, 0 failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL  setup —', e.message); if (helper) helper.kill(); process.exit(1); });
