'use strict';
// End-to-end checks for the 3.15 helper features: checksum verify (K4), Defender scan (K5), auto-extract (K6),
// refreshing an expired link (K7), batch patterns (K8), the site grabber preview (K1), weekday schedules (K3),
// speed rules by time (K9) and gaming mode (K10). Starts its own helper on its own port and data folder, and a local
// file server on 127.0.0.2. Never uses a test-virus string: the scan only ever sees a harmless text file.
// Run: node tests\k-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const PORT = 17695;
const FPORT = 18095;
const S = `http://127.0.0.2:${FPORT}`;
const SITE = `kd-site.example:${FPORT}`;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-k-'));
const DATA = path.join(BASE, 'data');
const OUT = path.join(BASE, 'out');
const MPCMDRUN = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
const results = [];
const t = async (name, fn) => {
  try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Fixed files, made here.
const HELLO = Buffer.from('Hello from the K Downloader tests. This is a plain, harmless text file.\r\n');
const SUM = Buffer.alloc(256 * 1024); for (let i = 0; i < SUM.length; i++) SUM[i] = (i * 31) & 255;
const ZIP_SRC = path.join(BASE, 'zipsrc');
fs.mkdirSync(ZIP_SRC, { recursive: true });
fs.writeFileSync(path.join(ZIP_SRC, 'inner.txt'), 'inside the zip\r\n');
const ZIP = path.join(BASE, 'pack.zip');
spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', ZIP, '-C', ZIP_SRC, 'inner.txt'], { windowsHide: true });
const FIXED = { 'hello.txt': HELLO, 'sum.bin': SUM, 'sum2.bin': SUM, 'pack.zip': fs.existsSync(ZIP) ? fs.readFileSync(ZIP) : Buffer.alloc(0) };

// /f/<name>: a fixed file. /trk/<name>: 3 MB trickled, ranges; 403 once the name is "dead". /alt/<name>: the same
// 3 MB, fast. /small/<name>: 1 MB. /batch/<name>: 10 KB. /site/...: a little web site for the grabber.
const TOTAL = 3 * 1024 * 1024;
const dead = new Set();
const asked = {};
const page = (body) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;
const SITE_PAGES = {
  '/site/index.html': page('<a href="files/a.zip">A</a> <a href="/site/docs/b.pdf">B</a> <a href="sub.html">more</a> <a href="/logout">out</a> <a href="https://elsewhere.example/x.zip">x</a> <img src="pic.jpg">'),
  '/site/sub.html': page('<a href="c.mp3">C</a> <a href="index.html">home</a>'),
};
function serveRange(req, res, total, key, delay, step) {
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = range ? Number(range[1]) : 0; const b = range && range[2] ? Number(range[2]) : total - 1;
  (asked[key] = asked[key] || []).push(a);
  res.writeHead(range ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream', ...(range ? { 'Content-Range': `bytes ${a}-${b}/${total}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  let at = a;
  const chunk = Buffer.alloc(step, 9);
  const send = () => {
    if (res.destroyed) return;
    if (at > b) { res.end(); return; }
    const n = Math.min(step, b - at + 1);
    at += n;
    if (res.write(chunk.subarray(0, n))) setTimeout(send, delay); else res.once('drain', send);
  };
  send();
  return undefined;
}
const downFrom = {};
const cut = { on: false, sent: 0 };
const files = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  let m = /^\/f\/([\w.-]+)$/.exec(u);
  if (m && FIXED[m[1]]) {
    res.writeHead(200, { 'Content-Length': FIXED[m[1]].length, 'Content-Type': 'application/octet-stream' });
    return res.end(req.method === 'HEAD' ? undefined : FIXED[m[1]]);
  }
  m = /^\/(trk|alt|small|batch)\/([\w.-]+)$/.exec(u);
  if (m) {
    if (m[1] === 'trk' && dead.has(m[2])) { res.writeHead(403); return res.end('expired'); }
    if (m[1] === 'trk') return serveRange(req, res, TOTAL, `trk/${m[2]}`, 100, 4096);
    if (m[1] === 'alt') return serveRange(req, res, TOTAL, `alt/${m[2]}`, 0, 64 * 1024);
    if (m[1] === 'small') return serveRange(req, res, 1024 * 1024, `small/${m[2]}`, 0, 64 * 1024);
    return serveRange(req, res, 10 * 1024, `batch/${m[2]}`, 0, 10 * 1024);
  }
  // L2: a link whose network is down for a while (connections dropped), then back.
  m = /^\/down\/(\d+)\/([\w.-]+)$/.exec(u);
  if (m) {
    if (!downFrom[m[2]]) downFrom[m[2]] = Date.now();
    if (Date.now() - downFrom[m[2]] < Number(m[1]) * 1000) { req.socket.destroy(); return undefined; }
    return serveRange(req, res, 1024 * 1024, `down/${m[2]}`, 0, 64 * 1024);
  }
  // L2: a file whose connections all die in the middle (cut.on), then come back. Counts the bytes it sent.
  m = /^\/cut\/([\w.-]+)$/.exec(u);
  if (m) {
    if (cut.on) { req.socket.destroy(); return undefined; }
    const size = 12 * 1024 * 1024;
    const r = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    let at = r ? Number(r[1]) : 0; const end = r && r[2] ? Number(r[2]) : size - 1;
    res.writeHead(r ? 206 : 200, { 'Content-Length': end - at + 1, 'Accept-Ranges': 'bytes', ...(r ? { 'Content-Range': `bytes ${at}-${end}/${size}` } : {}) });
    if (req.method === 'HEAD') return res.end();
    const timer = setInterval(() => {
      if (cut.on) { clearInterval(timer); req.socket.destroy(); return; }
      if (res.destroyed) { clearInterval(timer); return; }
      const n = Math.min(8192, end - at + 1); at += n; cut.sent += n; res.write(Buffer.alloc(n, 3));
      if (at > end) { clearInterval(timer); res.end(); }
    }, 50);
    return undefined;
  }
  if (u === '/site/r') { res.writeHead(302, { Location: '/site/index.html' }); return res.end(); }
  if (SITE_PAGES[u]) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(SITE_PAGES[u]); }
  res.writeHead(404); return res.end();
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
  const env = { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_RESOLVE: `${SITE}=127.0.0.2:${FPORT}`, KD_TEST_NET_DELAYS: '1000,1000,1000,1000,600000' };
  helper = spawn(NODE, [path.join(ROOT, 'helper', 'server.js')], { env, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { auth = { 'X-KD-Token': fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim() }; const h = await req('GET', '/health', null, auth); if (h.status === 200) return; } catch { /* not yet */ }
  }
  throw new Error('helper did not start');
}
const job = async (id) => (await req('GET', `/jobs/${id}`, null, auth)).data;
const add = async (url, name, extra = {}) => (await req('POST', '/download', { url, title: name, option: { kind: 'file', name }, ...extra }, auth)).data;
const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(250); } };
const finished = (id, ms = 30000) => until(async () => { const x = await job(id); return ['done', 'error', 'cancelled'].includes(x.status) ? x : null; }, ms);
// This test's own helper with its aria2 processes, by process id: a download of the installed app is never touched.
const killAria = () => new Promise((r) => { const k = spawn('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); k.on('exit', r); k.on('error', r); });
const hhmm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

(async () => {
  await new Promise((r) => files.listen(FPORT, '127.0.0.2', r));
  fs.mkdirSync(DATA, { recursive: true });
  await startHelper();

  await t('K4 checksum: the right SHA-256 says ok, a wrong MD5 says bad, a malformed one is refused', async () => {
    const good = crypto.createHash('sha256').update(SUM).digest('hex');
    const a = await add(`${S}/f/sum.bin`, 'sum.bin', { checksum: { value: good.toUpperCase() } });
    const b = await add(`${S}/f/sum2.bin`, 'sum2.bin', { checksum: { algo: 'md5', value: '0'.repeat(32) } });
    assert(a.checksum && a.checksum.algo === 'sha256', 'algo not guessed from the length: ' + JSON.stringify(a.checksum));
    const ja = await until(async () => { const x = await job(a.id); return x.verify && x.verify !== 'running' ? x : null; });
    const jb = await until(async () => { const x = await job(b.id); return x.verify && x.verify !== 'running' ? x : null; });
    assert(ja && ja.status === 'done' && ja.verify === 'ok', `good: ${ja && ja.status} ${ja && ja.verify}`);
    assert(jb && jb.verify === 'bad', `bad: ${jb && jb.verify}`);
    const r = await req('POST', '/download', { url: `${S}/f/sum.bin?x`, option: { kind: 'file', name: 'x.bin' }, checksum: { algo: 'sha256', value: 'abc' } }, auth);
    assert(r.status === 400, 'malformed checksum accepted: ' + r.status);
    return 'ok / bad / 400';
  });

  await t('K5 scan: a harmless text file is scanned by Defender and logged', async () => {
    const h = await add(`${S}/f/hello.txt`, 'hello.txt');
    const j = await until(async () => { const x = await job(h.id); return x.scan && x.scan !== 'running' ? x : null; }, 120000);
    assert(j, 'no scan result');
    if (!fs.existsSync(MPCMDRUN)) { assert(j.scan === 'skipped', 'no MpCmdRun but ' + j.scan); return 'MpCmdRun missing: skipped'; }
    assert(j.scan === 'clean', 'scan said ' + j.scan);
    const lines = fs.readFileSync(path.join(DATA, 'scans.log'), 'utf8').trim().split(/\r?\n/).map((l) => JSON.parse(l));
    const line = lines.find((l) => /hello\.txt$/.test(l.file));
    assert(line && line.result === 'clean' && line.time, 'scans.log line: ' + JSON.stringify(lines));
    return 'clean, logged';
  });

  await t('K6 extract: a zip in an enabled category is extracted beside it', async () => {
    assert(FIXED['pack.zip'].length > 20, 'tar.exe could not make the test zip');
    let q = await req('POST', '/queue/config', { extract: { cats: { compressed: true }, deleteAfter: false } }, auth);
    assert(q.data.extract.cats.compressed === true, 'config ' + JSON.stringify(q.data.extract));
    const z = await add(`${S}/f/pack.zip`, 'pack.zip');
    const j = await until(async () => { const x = await job(z.id); return x.extracted ? x : null; }, 60000);
    assert(j && j.extracted.ok, 'extract: ' + JSON.stringify(j && j.extracted));
    assert(fs.readFileSync(path.join(j.extracted.dir, 'inner.txt'), 'utf8').startsWith('inside the zip'), 'inner.txt missing in ' + j.extracted.dir);
    assert(fs.existsSync(path.join(OUT, 'pack.zip')), 'the archive was deleted (deleteAfter is off)');
    q = await req('POST', '/queue/config', { extract: { cats: { compressed: false } } }, auth);
    return j.extracted.dir;
  });

  await t('K7 refresh link: expired after bytes were written; another size is 409; the same size resumes from the parts', async () => {
    const r = await add(`${S}/trk/r.bin`, 'r.bin');
    const running = await until(async () => { const x = await job(r.id); return x.status === 'running' && x.percent > 0 ? x : null; });
    assert(running, 'did not start downloading');
    await sleep(1500);
    await req('POST', `/jobs/${r.id}/pause`, {}, auth);
    assert(await until(async () => (await job(r.id)).status === 'paused'), 'not paused');
    dead.add('r.bin');
    await req('POST', `/jobs/${r.id}/resume`, {}, auth);
    const e = await finished(r.id);
    assert(e.status === 'error' && e.expired === true && e.errorCode === 'expired', `expected expired, got ${e.status} ${e.errorCode} ${e.error}`);
    const bad = await req('POST', `/jobs/${r.id}/url`, { url: `${S}/small/r.bin` }, auth);
    assert(bad.status === 409 && bad.data.error === 'size' && bad.data.size === 1024 * 1024, `different size: ${bad.status} ${JSON.stringify(bad.data)}`);
    const ok = await req('POST', `/jobs/${r.id}/url`, { url: `${S}/alt/r.bin` }, auth);
    assert(ok.status === 200 && ok.data.job && ok.data.job.id === r.id, `swap: ${ok.status} ${JSON.stringify(ok.data)}`);
    const d = await finished(r.id, 60000);
    assert(d.status === 'done', `after refresh: ${d.status} ${d.error}`);
    const file = path.join(OUT, 'r.bin');
    assert(fs.existsSync(file) && fs.statSync(file).size === TOTAL, 'wrong size ' + (fs.existsSync(file) && fs.statSync(file).size));
    const offsets = asked['alt/r.bin'] || [];
    assert(offsets.some((o) => o > 0), 'the new link was read from byte 0 only: ' + offsets.join(','));
    return `expired, 409 for 1 MB, resumed from byte ${Math.max(...offsets)}`;
  });

  await t('K8 batch pattern: preview counts, bad patterns are refused, the jobs are made and download', async () => {
    const p = `${S}/batch/img[01-12].bin`;
    const pv = await req('GET', `/pattern?p=${encodeURIComponent(p)}`, null, auth);
    assert(pv.status === 200 && pv.data.count === 12 && pv.data.first.endsWith('img01.bin') && pv.data.last.endsWith('img12.bin'), 'preview ' + JSON.stringify(pv.data));
    const many = await req('GET', `/pattern?p=${encodeURIComponent(`${S}/x[1-50][a-z].bin`)}`, null, auth);
    assert(many.status === 400 && many.data.count === 1300, 'too many: ' + many.status + ' ' + JSON.stringify(many.data));
    const broken = await req('GET', `/pattern?p=${encodeURIComponent(`${S}/x[1-.bin`)}`, null, auth);
    assert(broken.status === 400, 'broken pattern: ' + broken.status);
    const b = await req('POST', '/download/batch', { pattern: p, folder: 'batch' }, auth);
    assert(b.status === 200 && b.data.count === 12 && b.data.ids.length === 12, 'batch ' + JSON.stringify(b.data));
    const all = await until(async () => { const js = await Promise.all(b.data.ids.map(job)); return js.every((x) => x.status === 'done') ? js : null; }, 60000);
    assert(all, 'not all done');
    const names = fs.readdirSync(path.join(OUT, 'batch')).filter((n) => n.endsWith('.bin'));
    assert(names.length === 12 && names.includes('img07.bin'), 'files: ' + names.join(','));
    const later = await req('POST', '/download/batch', { urls: [`${S}/batch/l1.bin`, `${S}/batch/l2.bin`, `${S}/batch/l1.bin`, 'not a url'], later: true }, auth);
    assert(later.data.count === 2, 'urls dedupe / filter: ' + JSON.stringify(later.data));
    const lj = await Promise.all(later.data.ids.map(job));
    assert(lj.every((x) => x.later && x.status === 'queued'), 'later items should wait: ' + lj.map((x) => x.status).join(','));
    for (const id of later.data.ids) await req('POST', `/jobs/${id}/cancel`, {}, auth);
    return '12 made and saved; urls + later wait';
  });

  await t('K1 grab: the preview lists the file links of a site (and its linked page), nothing else', async () => {
    const r = await req('POST', '/grab', { url: `http://${SITE}/site/r`, depth: 1 }, auth);
    assert(r.status === 200, `grab ${r.status} ${JSON.stringify(r.data)}`);
    const names = r.data.links.map((l) => l.name).sort();
    assert(['a.zip', 'b.pdf', 'c.mp3', 'pic.jpg'].every((n) => names.includes(n)), 'links: ' + names.join(','));
    assert(!names.includes('x.zip') || r.data.links.find((l) => l.name === 'x.zip').url.includes('elsewhere'), 'odd x.zip');
    assert(r.data.pages >= 2, 'pages ' + r.data.pages);
    const only = await req('POST', '/grab', { url: `http://${SITE}/site/index.html`, depth: 0, types: ['pdf'] }, auth);
    assert(only.data.links.length === 1 && only.data.links[0].name === 'b.pdf', 'types: ' + JSON.stringify(only.data.links));
    const local = await req('POST', '/grab', { url: `${S}/site/index.html` }, auth);
    assert(local.status === 400, 'a local address was grabbed: ' + local.status);
    return `${names.length} links from ${r.data.pages} pages`;
  });

  await t('K3 weekday schedules are cleaned and kept', async () => {
    const c = await req('POST', '/queues', { name: 'Weekdays', schedule: { on: true, time: '03:30', days: [5, 1, 1, 9, -1, '2', 3] } }, auth);
    const q = c.data.queues.find((x) => x.id === c.data.created);
    assert(q && JSON.stringify(q.schedule.days) === '[1,3,5]' && q.schedule.time === '03:30', 'cleaned: ' + JSON.stringify(q && q.schedule));
    const m = await req('POST', '/queues/main', { schedule: { days: [6, 0] } }, auth);
    assert(JSON.stringify(m.data.queues[0].schedule.days) === '[0,6]', 'main: ' + JSON.stringify(m.data.queues[0].schedule));
    const e = await req('POST', `/queues/${c.data.created}`, { schedule: { days: [] } }, auth);
    assert(JSON.stringify(e.data.queues.find((x) => x.id === c.data.created).schedule.days) === '[]', 'empty = every day');
    const saved = JSON.parse(fs.readFileSync(path.join(DATA, 'queue-config.json'), 'utf8'));
    assert(JSON.stringify(saved.schedule.days) === '[0,6]', 'not saved');
    await req('POST', `/queues/${c.data.created}/delete`, {}, auth);
    return '[1,3,5], [0,6], []';
  });

  await t('K9/K10 effective limit: plain limit, a speed rule now, a rule on another day, gaming over both', async () => {
    const now = new Date();
    const from = hhmm(new Date(now.getTime() - 3600000)); const to = hhmm(new Date(now.getTime() + 3600000));
    let q = (await req('POST', '/queue/config', { speedLimit: 500, speedRules: [] }, auth)).data;
    assert(q.effectiveLimit === 500 && q.gamingActive === false, 'plain ' + q.effectiveLimit);
    q = (await req('POST', '/queue/config', { speedRules: [{ from, to, limit: 123, days: [] }, { from: '25:00', to: '01:00', limit: 1 }] }, auth)).data;
    assert(q.speedRules.length === 1 && q.effectiveLimit === 123, `rule now: ${q.effectiveLimit} ${JSON.stringify(q.speedRules)}`);
    q = (await req('POST', '/queue/config', { speedRules: [{ from, to, limit: 123, days: [(now.getDay() + 3) % 7] }] }, auth)).data;
    assert(q.effectiveLimit === 500, 'rule on another day still applied: ' + q.effectiveLimit);
    q = (await req('POST', '/queue/config', { speedRules: [{ from, to, limit: 123, days: [] }], gaming: { on: true, limit: 77, pause: false } }, auth)).data;
    assert(q.effectiveLimit === 123 && q.gamingActive === false, 'gaming on but no game: ' + q.effectiveLimit);
    q = (await req('POST', '/queue/gaming', { active: true }, auth)).data;
    assert(q.gamingActive === true && q.effectiveLimit === 77, `game: ${q.gamingActive} ${q.effectiveLimit}`);
    q = (await req('POST', '/queue/config', { gaming: { on: false } }, auth)).data;
    assert(q.gamingActive === false && q.effectiveLimit === 123, 'gaming off mid-game: ' + q.effectiveLimit);
    await req('POST', '/queue/gaming', { active: false }, auth);
    q = (await req('POST', '/queue/config', { speedLimit: 0, speedRules: [] }, auth)).data;
    assert(q.effectiveLimit === 0, 'cleared ' + q.effectiveLimit);
    return '500 → 123 → 500 (other day) → 77 (game) → 123';
  });

  await t('K10 gaming pause: running files pause and nothing new starts; they go on when the game ends', async () => {
    await req('POST', '/queue/config', { gaming: { on: true, pause: true, limit: 0 }, maxParallel: 3 }, auth);
    const g = await add(`${S}/trk/g.bin`, 'g.bin');
    assert(await until(async () => { const x = await job(g.id); return x.status === 'running' && x.percent > 0; }), 'did not start');
    let q = (await req('POST', '/queue/gaming', { active: true }, auth)).data;
    assert(q.gamingActive, 'not active');
    assert(await until(async () => (await job(g.id)).status === 'paused'), 'not paused by the game: ' + (await job(g.id)).status);
    const w = await add(`${S}/trk/w.bin`, 'w.bin');
    await sleep(1500);
    assert((await job(w.id)).status === 'queued', 'a new download started during the game: ' + (await job(w.id)).status);
    const before = (asked['trk/g.bin'] || []).length;
    q = (await req('POST', '/queue/gaming', { active: false }, auth)).data;
    assert(!q.gamingActive, 'still active');
    assert(await until(async () => (await job(g.id)).status === 'running'), 'not resumed: ' + (await job(g.id)).status);
    assert(await until(async () => (await job(w.id)).status === 'running'), 'the waiting one did not start');
    await sleep(1500);
    const later = (asked['trk/g.bin'] || []).slice(before);
    assert(later.some((o) => o > 0), 'resumed from byte 0: ' + later.join(','));
    await req('POST', `/jobs/${g.id}/cancel`, {}, auth);
    await req('POST', `/jobs/${w.id}/cancel`, {}, auth);
    return `paused, held, resumed from byte ${Math.max(...later)}`;
  });

  await t('the new settings survive a restart', async () => {
    await req('POST', '/queue/config', { speedRules: [{ from: '01:00', to: '05:00', limit: 300, days: [1, 2] }], gaming: { on: true, limit: 50, pause: false }, scanAfter: false, extract: { cats: { archives: true }, deleteAfter: true } }, auth);
    await killAria(); await sleep(1500);
    await startHelper();
    const q = (await req('GET', '/queue', null, auth)).data;
    assert(q.speedRules.length === 1 && q.speedRules[0].limit === 300 && JSON.stringify(q.speedRules[0].days) === '[1,2]', 'rules ' + JSON.stringify(q.speedRules));
    assert(q.gaming.on && q.gaming.limit === 50 && !q.gaming.pause && q.gamingActive === false, 'gaming ' + JSON.stringify(q.gaming));
    assert(q.scanAfter === false && q.extract.cats.archives === true && q.extract.deleteAfter === true, 'scan/extract ' + JSON.stringify(q));
    return 'kept';
  });

  await t('L2 the line drops in the middle: the parts stay and only the rest is downloaded', async () => {
    const j = await add(`http://127.0.0.2:${FPORT}/cut/cut.bin`, 'cut.bin');
    assert(await until(async () => (await job(j.id)).percent >= 40, 30000), 'never reached 40%');
    cut.on = true;
    const w = await until(async () => { const x = await job(j.id); return x.status === 'queued' && x.stage === 'retry' && x; }, 90000);
    assert(w, 'no retry: ' + JSON.stringify(await job(j.id)));
    assert(w.waitingNetwork === true && w.percent >= 35, `retry shows ${w.percent}%, network ${w.waitingNetwork}`);
    cut.on = false;
    const x = await until(async () => { const y = await job(j.id); if (y.status === 'queued') await req('POST', '/queue/wake', {}, auth); return y.status === 'done' && y; }, 60000);
    assert(x, 'not finished');
    const b = fs.readFileSync(x.file);
    assert(b.length === 12 * 1024 * 1024 && b.every((v) => v === 3), 'wrong bytes');
    assert(cut.sent < 15 * 1024 * 1024, `downloaded again: ${(cut.sent / 1048576).toFixed(1)} MB sent for a 12 MB file`);
    return `stopped at ${w.percent}%; ${(cut.sent / 1048576).toFixed(1)} MB sent for a 12 MB file`;
  });

  await t('L2 network down for longer than the old 3 retries: the download waits it out and finishes; wake skips the wait', async () => {
    const S = `http://127.0.0.2:${FPORT}`;
    const j = await add(`${S}/down/60/net.bin`, 'net.bin');
    let woke = null;
    const end = Date.now() + 150000;
    let x;
    for (;;) {
      x = await job(j.id);
      if (x.status === 'done' || x.status === 'error' || Date.now() > end) break;
      // A long wait (the 5th retry is 10 minutes here) is cut short the way waking from sleep does.
      if (x.status === 'queued' && x.stage === 'retry' && /in 600s/.test(x.extra || '')) { woke = (await req('POST', '/queue/wake', {}, auth)).data; await sleep(3000); }
      await sleep(1000);
    }
    assert(x.status === 'done', `not finished: ${x.status} ${x.error || ''} ${x.extra || ''}`);
    const w = (await req('POST', '/queue/wake', {}, auth));
    assert(w.status === 200 && typeof w.data.woke === 'number', 'wake route ' + JSON.stringify(w));
    return `done after the network came back${woke ? ` (wake moved ${woke.woke} on)` : ''}`;
  });

  files.close();
  await killAria();
  await sleep(500);
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { /* still in use */ }
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL  setup —', e.message); if (helper) helper.kill(); process.exit(1); });
