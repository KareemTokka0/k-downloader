'use strict';
// "You already have this file" (3.16.2), end to end: a real helper in a temp folder, a local server whose links carry a
// new token every time, and this test in the place of the app, answering the download window.
// Run: node tests\have-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const HELPER = process.env.KD_HELPER || path.join(__dirname, '..', 'helper', 'server.js'); // or a deliberately broken copy
const PORT = 17687; const FPORT = 18208;
const REST = 2 * 1024 * 1024; // the early start of a file that is here already rests here (512 MB in the app)
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-have-'));
const DATA = path.join(BASE, 'data'); const OUT = path.join(BASE, 'out');
for (const d of [DATA, OUT]) fs.mkdirSync(d, { recursive: true });
let passed = 0; let failed = 0;
const t = async (name, fn) => { try { const r = await fn(); passed += 1; console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { failed += 1; console.log('FAIL ', name, '—', e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(100); } };

const files = { '/game.rar2': Buffer.alloc(300000, 1), '/big.dat': Buffer.alloc(24 * 1024 * 1024, 2), '/other/game.rar2': Buffer.alloc(300001, 3) };
const sent = {}; let heads = 0;
const server = http.createServer((q, s) => {
  const p = q.url.split('?')[0]; const b = files[p]; if (!b) { s.writeHead(404); s.end(); return; }
  if (q.method === 'HEAD') heads += 1;
  const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''); const from = m ? Number(m[1]) : 0; const to = m && m[2] ? Math.min(Number(m[2]), b.length - 1) : b.length - 1;
  s.writeHead(m ? 206 : 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${from}-${to}/${b.length}` } : {}) });
  if (q.method === 'HEAD') { s.end(); return; }
  let at = from; const step = () => { if (s.destroyed) return; if (at > to) { s.end(); return; } const n = Math.min(16384, to - at + 1); s.write(b.subarray(at, at + n)); at += n; sent[p] = (sent[p] || 0) + n; setTimeout(step, p === '/big.dat' ? 60 : 1); };
  step();
});
let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 8000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token, 'X-KD-Paths': '1' } }, (r) => { let x = ''; r.on('data', (d) => { x += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(x); } catch { /* text */ } resolve({ status: r.statusCode, data }); }); });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy()); q.end(body ? JSON.stringify(body) : undefined);
});
// The app: every question is kept until the test answers it.
let question = null;
const app = setInterval(async () => { const c = (await call('GET', '/app/commands')).data; for (const x of (c && c.commands) || []) if (x.type === 'ask.save') question = { ...x.params, answer: (r) => call('POST', `/app/commands/${x.id}/result`, { result: r }) }; else await call('POST', `/app/commands/${x.id}/result`, { result: true }); }, 150);
let n = 0;
const link = (p) => `http://127.0.0.2:${FPORT}${p}?token=${++n}`;
const ask = async (p, name, extra = {}) => { question = null; const r = await call('POST', '/download', { url: link(p), title: name, option: { kind: 'file', name }, ask: true, ...extra }); assert(r.status === 200, JSON.stringify(r)); const q = await until(() => question); assert(q, 'the window was never asked for'); return { q, id: r.data.id }; };
const job = async (id) => (await call('GET', `/jobs/${id}`)).data || {};
const end = (id) => until(async () => { const j = await job(id); return ['done', 'error', 'cancelled'].includes(j.status) ? j : null; });
const parts = () => { const d = path.join(OUT, '.kd-partial', 'files'); return fs.existsSync(d) ? fs.readdirSync(d).filter((x) => fs.readdirSync(path.join(d, x)).length) : []; };

(async () => {
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r));
  helper = spawn(process.execPath, [HELPER], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '1', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_EARLY_MAX: String(REST) }, stdio: 'ignore', windowsHide: true });
  assert(await until(async () => { try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; } return (await call('GET', '/queue')).status === 200; }), 'the helper did not start');
  await call('POST', '/queue/config', { scanAfter: false }); await sleep(600);
  const file = path.join(OUT, 'game.rar2');

  await t('a new file: no word about it', async () => {
    const { q, id } = await ask('/game.rar2', 'game.rar2'); assert(!q.have, JSON.stringify(q.have));
    await q.answer({ dir: OUT, name: 'game.rar2' }); const j = await end(id); assert(j.status === 'done' && j.file === file, JSON.stringify(j));
  });
  await t('the same file with a new link: where it is, its size and its date', async () => {
    const { q, id } = await ask('/game.rar2', 'Game.rar2'); const h = q.have;
    assert(h && h.state === 'have' && h.file === file && h.size === 300000 && Math.abs(Date.now() - h.at) < 60000, JSON.stringify(h));
    await q.answer({ cancel: true, keep: true }); const j = await end(id);
    assert(j.status === 'cancelled' && fs.statSync(file).size === 300000, 'the old file was touched'); assert(await until(() => !parts().length, 5000), `parts left: ${parts()}`);
  });
  await t('"Download anyway" saves it beside the old one', async () => {
    const { q, id } = await ask('/game.rar2', 'game.rar2'); await q.answer({ dir: OUT, name: 'game (2).rar2' }); const j = await end(id);
    assert(j.status === 'done' && path.basename(j.file) === 'game (2).rar2' && fs.existsSync(file), JSON.stringify(j)); fs.rmSync(j.file);
  });
  await t('another file of the same name (another size): no word', async () => {
    const { q, id } = await ask('/other/game.rar2', 'game.rar2'); assert(!q.have, JSON.stringify(q.have)); await q.answer({ cancel: true }); await end(id);
  });
  await t('the early start is not held up, rests at its limit while he decides, and only the new part goes when he keeps the old file', async () => {
    fs.writeFileSync(path.join(OUT, 'big.dat'), files['/big.dat']);
    const at = Date.now(); const first = await ask('/big.dat', 'big.dat'); assert(!first.q.have, 'a file the app did not download is not in its history');
    await first.q.answer({ dir: OUT, name: 'big.dat', overwrite: true }); await end(first.id); void at;
    sent['/big.dat'] = 0; const { q, id } = await ask('/big.dat', 'big.dat'); assert(q.have && q.have.state === 'have', JSON.stringify(q.have));
    assert(await until(() => sent['/big.dat'] >= REST, 15000), 'it did not start while the window was open');
    await sleep(2500); const a = sent['/big.dat']; await sleep(2500); const b = sent['/big.dat'];
    assert(a === b && b < files['/big.dat'].length / 2, `it goes on: ${a} -> ${b}`); assert(parts().length === 1, `parts: ${parts()}`);
    await q.answer({ cancel: true, keep: true }); await end(id); assert(await until(() => !parts().length, 5000), 'the new part is still there');
    assert(fs.readFileSync(path.join(OUT, 'big.dat')).equals(files['/big.dat']), 'the old file changed');
    return `rested at ${(b / 1048576).toFixed(1)} MB of 24`;
  });
  await t('"Download anyway" goes on from what had arrived', async () => {
    sent['/big.dat'] = 0; const { q, id } = await ask('/big.dat', 'big.dat'); await until(() => sent['/big.dat'] >= REST, 15000); await sleep(2000);
    await q.answer({ dir: OUT, name: 'big (2).dat' }); const j = await end(id);
    assert(j.status === 'done' && fs.readFileSync(j.file).equals(files['/big.dat']), JSON.stringify(j)); assert(sent['/big.dat'] < files['/big.dat'].length * 1.3, `started over: ${sent['/big.dat']} bytes sent`); fs.rmSync(j.file);
  });
  await t('in the list now (paused): it is offered instead', async () => {
    const r = await call('POST', '/download', { url: link('/big.dat'), title: 'x', option: { kind: 'file', name: 'first-name.dat' } }); await until(async () => (await job(r.data.id)).percent > 2); await call('POST', `/jobs/${r.data.id}/pause`); await until(async () => (await job(r.data.id)).status === 'paused');
    // The same link again: that download comes up, no second one.
    const u = (await job(r.data.id)).url; const again = await call('POST', '/download', { url: u, title: 'x', option: { kind: 'file', name: '' }, ask: true }); assert(again.data.id === r.data.id, 'a second job for the same link');
    const h = fs.readFileSync(path.join(DATA, 'history.json')); assert(h.length, 'no history');
    const { q, id } = await ask('/big.dat', 'first-name (3).dat'); assert(q.have && q.have.state === 'list' && q.have.id === r.data.id && q.have.status === 'paused', JSON.stringify(q.have));
    await q.answer({ cancel: true, keep: true }); await end(id); assert((await job(r.data.id)).status === 'paused', 'the other one was touched'); await call('POST', `/jobs/${r.data.id}/cancel`);
  });
  await t('batches and the queue: no window, the row is marked, and only names known already are asked for their size', async () => {
    question = null; heads = 0; const r = await call('POST', '/download/batch', { urls: [link('/game.rar2'), link('/missing-1.bin'), link('/missing-2.bin')], later: true });
    const j = await until(async () => { const x = await job(r.data.ids[0]); return x.have ? x : null; }, 10000);
    assert(j && j.have.state === 'have' && j.have.file === file && j.status === 'queued', JSON.stringify(j)); assert(!question, 'a window for a batch'); assert(!(await job(r.data.ids[1])).have && heads <= 1, `${heads} questions to the site`);
    for (const id of r.data.ids) await call('POST', `/jobs/${id}/cancel`);
  });
  await t('deleted since, or damaged: only a quiet line', async () => {
    const gone = `${file}.away`; fs.renameSync(file, gone); let x = await ask('/game.rar2', 'game.rar2'); assert(x.q.have && x.q.have.state === 'gone' && x.q.have.at, JSON.stringify(x.q.have)); await x.q.answer({ cancel: true }); await end(x.id); fs.renameSync(gone, file);
    fs.writeFileSync(file, 'cut'); x = await ask('/game.rar2', 'game.rar2'); assert(x.q.have && x.q.have.state === 'gone', 'a file of another size is not the one he downloaded'); await x.q.answer({ cancel: true }); await end(x.id);
  });
})().catch((e) => { failed += 1; console.log('FAIL ', e.stack); }).finally(async () => {
  clearInterval(app); if (helper) spawnSync('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { windowsHide: true });
  server.close(); server.closeAllConnections(); await sleep(500); fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
});
