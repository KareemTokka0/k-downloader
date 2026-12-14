'use strict';
// End-to-end checks for the 3.16 helper features: site logins (DPAPI, never in aria2's command line), mirrors,
// the archive test after download, drive kinds and disk advice, moving a finished file, auto-resume when the
// network comes back (no API call) and /queue/wake, and the queue report. A real helper in temp folders, local
// file servers on 127.0.0.2. Run: node tests\helper316-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const PORT = 17697;
const FPORT = 18197; // files, logins, mirrors, archives
const NPORT = 18198; // refuses connections at first
const WPORT = 18200; // refuses at first (wake)
const CPORT = 18199; // connections die in the middle
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-316-'));
const DATA = path.join(BASE, 'data');
const OUT = path.join(BASE, 'out');
const LOG = path.join(BASE, 'helper.log');
const ZIPSRC = path.join(BASE, 'zipsrc');
const results = [];
// KD_ONLY=<words>: run only the cases whose name holds them (each case sets up what it needs); a failure then also
// prints the end of the helper's log.
const t = async (name, fn) => {
  if (process.env.KD_ONLY && !name.includes(process.env.KD_ONLY)) return;
  try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); if (process.env.KD_DEBUG_NET) { try { console.log(fs.readFileSync(LOG, 'utf8').split(/\r?\n/).filter((l) => /probe|network/.test(l)).join('\n')); } catch { /* no log */ } } } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); if (process.env.KD_ONLY) { try { console.log(fs.readFileSync(LOG, 'utf8').split(/\r?\n/).slice(-40).join('\n')); } catch { /* no log */ } } }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const S = `http://127.0.0.2:${FPORT}`;

const USER = 'kd-user';
const PASS = `Kd!pw-${crypto.randomBytes(6).toString('hex')}`;
const BASIC = Buffer.from(`${USER}:${PASS}`).toString('base64');

// Files: deterministic bytes, served with ranges.
const AUTHED = crypto.randomBytes(3 * 1024 * 1024);
const MIRROR = crypto.randomBytes(4 * 1024 * 1024);
const OTHER = crypto.randomBytes(1024 * 1024);
const FIVE = crypto.randomBytes(5 * 1024 * 1024);
const NETFILE = crypto.randomBytes(2 * 1024 * 1024);
const CUTFILE = crypto.randomBytes(6 * 1024 * 1024);
const ZIPS = {};
function serve(req, res, buf, { step = 64 * 1024, delay = 0, tag = '' } = {}) {
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
  const a = range ? Number(range[1]) : 0; const b = range && range[2] ? Math.min(Number(range[2]), buf.length - 1) : buf.length - 1;
  res.writeHead(range ? 206 : 200, { 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Type': 'application/octet-stream', ...(range ? { 'Content-Range': `bytes ${a}-${b}/${buf.length}` } : {}) });
  if (req.method === 'HEAD') return res.end();
  if (tag) (served[tag] = served[tag] || []).push(a);
  let at = a;
  const send = () => {
    if (res.destroyed) return;
    if (at > b) { res.end(); return; }
    const n = Math.min(step, b - at + 1);
    const chunk = buf.subarray(at, at + n);
    at += n;
    if (tag) sent[tag] = (sent[tag] || 0) + n;
    // A chunk of 16 KB or more fills the socket's buffer at once: wait for drain and then the delay, or a trickle
    // would run at full speed.
    if (res.write(chunk)) setTimeout(send, delay); else res.once('drain', () => setTimeout(send, delay));
  };
  send();
  return undefined;
}
const served = {};
const sent = {};
const authSeen = { ok: 0, bad: 0 };
const files = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  let m = /^\/auth\/([\w.-]+)$/.exec(u);
  if (m) {
    if (req.headers.authorization !== `Basic ${BASIC}`) { authSeen.bad += 1; res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="kd"' }); return res.end('login'); }
    authSeen.ok += 1;
    return serve(req, res, AUTHED, { step: 32 * 1024, delay: 100 });
  }
  m = /^\/(m1|m2|m3)\/([\w.-]+)$/.exec(u);
  if (m) return serve(req, res, m[1] === 'm3' ? OTHER : MIRROR, { step: 32 * 1024, delay: 40, tag: m[1] });
  m = /^\/zip\/([\w.-]+)$/.exec(u);
  if (m && ZIPS[m[1].replace(/\d+(?=\.zip$)/, '')]) return serve(req, res, ZIPS[m[1].replace(/\d+(?=\.zip$)/, '')]);
  if (/^\/slow\//.test(u)) return serve(req, res, Buffer.alloc(40 * 1024 * 1024, 1), { step: 4096, delay: 100 });
  if (u === '/f5/five.bin') return serve(req, res, FIVE);
  if (u === '/q/ok.bin') return serve(req, res, Buffer.alloc(64 * 1024, 2));
  res.writeHead(404); return res.end('no');
});
// Refuses connections (not listening) until started.
const netServer = (port, buf, opts) => { const s = http.createServer((req, res) => serve(req, res, buf, opts)); s.port = port; return s; };
const listen = (s, port) => new Promise((r) => s.listen(port, '127.0.0.2', r));

function req(method, route, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 30000, headers: { 'Content-Type': 'application/json', 'X-KD-Paths': '1', ...headers, ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch { /* not JSON */ } resolve({ status: res.statusCode, data: j, text: s }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}

let helper = null;
let auth = null;
async function startHelper() {
  const env = { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_NET_DELAYS: '120000', KD_TEST_MOVE_COPY: '1' };
  const log = fs.openSync(LOG, 'a');
  helper = spawn(NODE, [path.join(ROOT, 'helper', 'server.js')], { env, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try { auth = { 'X-KD-Token': fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim() }; const h = await req('GET', '/health', null, auth); if (h.status === 200) return; } catch { /* not yet */ }
  }
  throw new Error('helper did not start');
}
const api = (m, r, b) => req(m, r, b, auth);
const job = async (id) => (await api('GET', `/jobs/${id}`)).data;
const add = async (url, name, extra = {}) => (await api('POST', '/download', { url, title: name, option: { kind: 'file', name }, ...extra })).data;
const until = async (fn, ms = 20000, every = 250) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(every); } };
const finished = (id, ms = 30000) => until(async () => { const x = await job(id); return ['done', 'error', 'cancelled'].includes(x.status) ? x : null; }, ms);
const history = async () => (await api('GET', '/history')).data.entries;
// This test's own helper with its aria2 processes, by process id: a download of the installed app is never touched.
const killHelper = () => new Promise((r) => { const k = spawn('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); k.on('exit', r); k.on('error', r); });
const cancelAll = async () => { for (const x of (await api('GET', '/jobs')).data.jobs) if (['queued', 'running', 'paused'].includes(x.status)) await api('POST', `/jobs/${x.id}/cancel`, {}); await sleep(800); };
// Command lines of the aria2 processes this test's helper started (their --dir is inside BASE).
function ariaCommandLines() {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='aria2c.exe'\" | ForEach-Object { $_.CommandLine }"], { encoding: 'utf8', windowsHide: true });
  return String(r.stdout || '').split(/\r?\n/).filter((l) => l.includes(BASE));
}
function walk(dir) { const out = []; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) out.push(...walk(p)); else out.push(p); } return out; }

function makeZips() {
  fs.mkdirSync(ZIPSRC, { recursive: true });
  let s = '';
  for (let i = 0; i < 20000; i++) s += `line ${i} ${crypto.randomBytes(6).toString('hex')}\n`;
  fs.writeFileSync(path.join(ZIPSRC, 'inner.txt'), s);
  fs.writeFileSync(path.join(ZIPSRC, 'b.txt'), 'hello');
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  const r = spawnSync(tar, ['-a', '-cf', 'good.zip', 'inner.txt', 'b.txt'], { cwd: ZIPSRC, windowsHide: true });
  if (r.status !== 0) throw new Error('tar could not make the zip');
  const good = fs.readFileSync(path.join(ZIPSRC, 'good.zip'));
  const bad = Buffer.from(good);
  bad[Math.floor(bad.length / 2)] ^= 0xff;
  fs.writeFileSync(path.join(ZIPSRC, 'bad.zip'), bad);
  ZIPS['good.zip'] = good;
  ZIPS['bad.zip'] = bad;
}

(async () => {
  await listen(files, FPORT);
  fs.mkdirSync(DATA, { recursive: true });
  makeZips();
  await startHelper();
  await api('POST', '/queue/config', { scanAfter: false, maxParallel: 4 });

  /* ---------- 1. site logins ---------- */

  await t('logins: a bad host is refused; a login is stored encrypted and listed without its password', async () => {
    const bad = await api('POST', '/logins/add', { host: 'http://files.example.com/x', user: USER, password: PASS });
    assert(bad.status === 400, 'bad host accepted: ' + bad.status);
    const a = await api('POST', '/logins/add', { host: '127.0.0.2', user: USER, password: PASS });
    assert(a.status === 200 && /^[a-f0-9]{12}$/.test(a.data.added.id), 'add ' + a.text);
    const l = await api('GET', '/logins');
    assert(l.data.logins.length === 1 && l.data.logins[0].host === '127.0.0.2' && l.data.logins[0].user === USER && !l.text.includes(PASS), 'list ' + l.text);
    const saved = JSON.parse(fs.readFileSync(path.join(DATA, 'logins.json'), 'utf8'));
    assert(saved[0].secret.length > 100 && !JSON.stringify(saved).includes(PASS), 'not encrypted');
    global.loginId = a.data.added.id;
    return `secret is ${saved[0].secret.length} base64 chars`;
  });

  await t('logins: the file downloads with the login; the password is not in aria2\'s command line', async () => {
    const j = await add(`${S}/auth/secret.bin`, 'secret.bin');
    let lines = [];
    await until(async () => { lines = ariaCommandLines(); return lines.length > 0; }, 20000, 300);
    assert(lines.length > 0, 'aria2 never seen running: ' + JSON.stringify(await job(j.id)));
    assert(lines.every((l) => !l.includes(PASS) && !l.includes(BASIC)), 'password in the command line');
    assert(lines.some((l) => l.includes('--input-file=-')), 'not given on stdin: ' + lines[0]);
    const x = await finished(j.id, 60000);
    assert(x.status === 'done', `${x.status} ${x.error}`);
    assert(fs.readFileSync(x.file).equals(AUTHED), 'wrong bytes');
    assert(authSeen.ok > 0, 'no authorized request');
    return `${lines.length} aria2 command line(s) checked; ${authSeen.ok} authorized request(s)`;
  });

  await t('logins: without the login the site says no (login error); delete works', async () => {
    const d = await api('POST', '/logins/delete', { id: global.loginId });
    assert(d.status === 200 && d.data.logins.length === 0, 'delete ' + d.text);
    const j = await add(`${S}/auth/nologin.bin`, 'nologin.bin');
    const x = await finished(j.id, 60000);
    assert(x.status === 'error' && x.errorCode === 'login', `${x.status} ${x.errorCode} ${x.error}`);
    // Back for the checks at the end (decrypting again after a restart).
    await api('POST', '/logins/add', { host: '127.0.0.2', user: USER, password: PASS });
    return x.error;
  });

  /* ---------- 2. mirrors ---------- */

  await t('mirrors: a same-size mirror is used for the same download; another size is refused', async () => {
    const r = await api('POST', '/download', { url: `${S}/m1/mir.bin`, title: 'mir.bin', option: { kind: 'file', name: 'mir.bin' }, mirrors: [`${S}/m2/mir.bin`, `${S}/m3/mir.bin`] });
    assert(r.status === 200 && r.data.mirrors.length === 1 && r.data.mirrors[0].endsWith('/m2/mir.bin'), 'mirrors ' + r.text);
    assert(r.data.mirrorsRefused && r.data.mirrorsRefused[0].size === OTHER.length, 'refused ' + JSON.stringify(r.data.mirrorsRefused));
    const x = await finished(r.data.id, 60000);
    assert(x.status === 'done' && fs.readFileSync(x.file).equals(MIRROR), `${x.status} ${x.error}`);
    assert((sent.m1 || 0) > 0 && (sent.m2 || 0) > 0, `bytes from m1 ${sent.m1}, m2 ${sent.m2}`);
    return `m1 sent ${(sent.m1 / 1048576).toFixed(1)} MB, m2 ${(sent.m2 / 1048576).toFixed(1)} MB`;
  });

  await t('mirrors: POST /jobs/:id/mirrors checks the size (409) and adds; mirrors survive a restart', async () => {
    const j = await add(`${S}/m1/later.bin`, 'later.bin', { later: true });
    const no = await api('POST', `/jobs/${j.id}/mirrors`, { url: `${S}/m3/later.bin` });
    assert(no.status === 409 && no.data.error === 'size' && no.data.size === OTHER.length, 'other size: ' + no.text);
    const yes = await api('POST', `/jobs/${j.id}/mirrors`, { url: `${S}/m2/later.bin` });
    assert(yes.status === 200 && yes.data.job.mirrors.length === 1, 'add ' + yes.text);
    await sleep(600);
    await killHelper(); await sleep(1500);
    await startHelper();
    const back = await job(j.id);
    assert(back && back.mirrors && back.mirrors[0] === `${S}/m2/later.bin`, 'after restart: ' + JSON.stringify(back && back.mirrors));
    await api('POST', `/jobs/${j.id}/cancel`, {});
    return 'kept after restart';
  });

  /* ---------- 3. archive test ---------- */

  await t('archive: 7-Zip and Windows tar both pass the good zip and name the damaged file in the bad one', async () => {
    const archive = require(path.join(ROOT, 'helper', 'archive.js'));
    const out = [];
    for (const force of ['7z', 'tar']) {
      if (!archive.pickTool(force)) { out.push(`${force}: not on this PC`); continue; }
      const g = await archive.test(path.join(ZIPSRC, 'good.zip'), { force }).promise;
      const b = await archive.test(path.join(ZIPSRC, 'bad.zip'), { force }).promise;
      assert(g.state === 'ok', `${force} good: ${JSON.stringify(g)}`);
      assert(b.state === 'bad' && b.detail === 'inner.txt', `${force} bad: ${JSON.stringify(b)}`);
      out.push(`${force}: ok / bad (${b.detail})`);
    }
    return out.join('; ');
  });

  await t('archive: after download the job and its history entry say ok or bad (with the damaged file)', async () => {
    const q = (await api('GET', '/queue')).data;
    assert(q.archiveTest === true, 'archiveTest not on by default');
    const g = await add(`${S}/zip/good.zip`, 'good.zip');
    const b = await add(`${S}/zip/bad.zip`, 'bad.zip');
    const final = (id) => until(async () => { const x = await job(id); return x.archive && ['ok', 'bad', 'skipped'].includes(x.archive.state) ? x : null; }, 30000);
    const gx = await final(g.id); const bx = await final(b.id);
    assert(gx && gx.archive.state === 'ok', 'good: ' + JSON.stringify(gx && gx.archive));
    assert(bx && bx.archive.state === 'bad' && bx.archive.detail === 'inner.txt', 'bad: ' + JSON.stringify(bx && bx.archive));
    const h = await history();
    const hb = h.find((e) => e.file === bx.file);
    assert(hb && hb.archive && hb.archive.state === 'bad', 'history: ' + JSON.stringify(hb));
    return `good: ${gx.archive.state}; bad: ${bx.archive.state} (${bx.archive.detail})`;
  });

  await t('archive: waits while a game runs, then runs', async () => {
    await api('POST', '/queue/config', { gaming: { on: true, limit: 0, pause: false } });
    await api('POST', '/queue/gaming', { active: true });
    const g = await add(`${S}/zip/good2.zip`, 'good2.zip');
    const w = await until(async () => { const x = await job(g.id); return x.status === 'done' && x.archive && x.archive.state === 'waiting' && /game/.test(x.archive.detail) ? x : null; }, 30000);
    assert(w, 'not waiting for the game: ' + JSON.stringify((await job(g.id)).archive));
    await sleep(3000);
    assert((await job(g.id)).archive.state === 'waiting', 'ran during the game');
    await api('POST', '/queue/gaming', { active: false });
    await api('POST', '/queue/config', { gaming: { on: false } });
    const x = await until(async () => { const y = await job(g.id); return y.archive.state === 'ok' ? y : null; }, 20000);
    assert(x, 'did not run after the game: ' + JSON.stringify((await job(g.id)).archive));
    return w.archive.detail;
  });

  await t('archive: waits while another download writes to the same drive', async () => {
    const blocker = await add(`${S}/slow/blocker.bin`, 'blocker.bin');
    assert(await until(async () => (await job(blocker.id)).status === 'running'), 'blocker not running');
    const g = await add(`${S}/zip/good3.zip`, 'good3.zip');
    const w = await until(async () => { const x = await job(g.id); return x.status === 'done' && x.archive && /writing to/.test(x.archive.detail) ? x : null; }, 30000);
    assert(w, 'not waiting for the drive: ' + JSON.stringify((await job(g.id)).archive));
    await api('POST', `/jobs/${blocker.id}/cancel`, {});
    const x = await until(async () => { const y = await job(g.id); return y.archive.state === 'ok' ? y : null; }, 20000);
    assert(x, 'did not run after the download stopped');
    return w.archive.detail;
  });

  await t('archive: switched off, a zip is not tested', async () => {
    const c = await api('POST', '/queue/config', { archiveTest: false });
    assert(c.data.archiveTest === false, 'config');
    const g = await add(`${S}/zip/good4.zip`, 'good4.zip');
    const x = await finished(g.id);
    await sleep(2500);
    const y = await job(g.id);
    await api('POST', '/queue/config', { archiveTest: true });
    assert(x.status === 'done' && y.archive === null, JSON.stringify(y.archive));
    return 'archive: null';
  });

  /* ---------- 4. drive kinds and disk advice ---------- */

  await t('drives: kind and bus per letter; disk advice warns about a hard disk and a full drive', async () => {
    const d = await until(async () => { const r = (await api('GET', '/disk')).data.drives; return r.some((x) => x.kind !== 'unknown') ? r : null; }, 30000, 500);
    assert(d, 'kinds never read');
    const by = Object.fromEntries(d.map((x) => [x.drive, x]));
    const shown = d.map((x) => `${x.drive} ${x.kind}/${x.bus}`).join(', ');
    assert(by['C:'] && by['C:'].kind === 'ssd' && by['C:'].bus === 'NVMe', 'C: ' + shown);
    if (by['D:']) assert(by['D:'].kind === 'hdd' && by['D:'].bus === 'SATA', 'D: ' + shown);
    if (by['E:']) assert(by['E:'].kind === 'ssd' && by['E:'].bus === 'USB', 'E: ' + shown);
    if (by['D:']) {
      const a = (await api('GET', `/disk/advice?size=${1024 ** 3}&dir=${encodeURIComponent('D:\\Downloads')}`)).data;
      const ssd = d.filter((x) => x.kind === 'ssd' && x.free >= 1024 ** 3 + 512 * 1024 ** 2).sort((x, y) => y.free - x.free)[0];
      assert(a.target.drive === 'D:' && a.target.kind === 'hdd' && a.warn === 'hdd', 'advice D: ' + JSON.stringify(a));
      assert(ssd ? a.best && a.best.drive === ssd.drive && a.best.kind === 'ssd' : a.best === null, 'best ' + JSON.stringify(a.best));
    }
    const full = (await api('GET', `/disk/advice?size=${1e16}&dir=${encodeURIComponent(OUT)}`)).data;
    assert(full.warn === 'space' && full.best === null && full.target.drive === 'C:', 'full ' + JSON.stringify(full));
    return shown;
  });

  /* ---------- 5. moving a finished download ---------- */

  await t('move: a finished file is copied to another folder with progress, the original goes, history follows', async () => {
    const j = await add(`${S}/f5/five.bin`, 'five.bin');
    const x = await finished(j.id);
    assert(x.status === 'done', `${x.status} ${x.error}`);
    const entry = (await history()).find((e) => e.file === x.file);
    const to = path.join(BASE, 'moved A');
    const r = await api('POST', `/history/${entry.id}/move`, { dir: to });
    assert(r.status === 200 && r.data.moving && r.data.moving.to === path.join(to, 'five.bin'), 'move ' + r.text);
    const seen = [];
    const done = await until(async () => { const e = (await history()).find((h) => h.id === entry.id); if (e.moving) seen.push(e.moving.percent); return !e.moving ? e : null; }, 20000, 50);
    assert(done && !done.moveError && done.file === path.join(to, 'five.bin'), 'after: ' + JSON.stringify(done));
    assert(fs.readFileSync(done.file).equals(FIVE) && !fs.existsSync(x.file), 'bytes or original');
    assert((await job(j.id)).file === done.file, 'the job did not follow');
    global.fiveEntry = entry.id; global.fiveJob = j.id; global.fiveAt = done.file;
    return `progress seen: ${seen.length ? seen.join(',') : 'too fast to see'}`;
  });

  await t('move: refused (409) when a file of that name is there; jobs/:id/moveto moves a done job', async () => {
    const taken = path.join(BASE, 'moved B');
    fs.mkdirSync(taken, { recursive: true });
    fs.writeFileSync(path.join(taken, 'five.bin'), 'x');
    const r = await api('POST', `/history/${global.fiveEntry}/move`, { dir: taken });
    assert(r.status === 409 && r.data.error === 'exists', 'exists: ' + r.text);
    const space = await api('POST', `/history/${global.fiveEntry}/move`, { dir: 'relative\\folder' });
    assert(space.status === 400, 'relative folder: ' + space.status);
    const to = path.join(BASE, 'moved C');
    const m = await api('POST', `/jobs/${global.fiveJob}/moveto`, { dir: to });
    assert(m.status === 200, 'moveto ' + m.text);
    const j = await until(async () => { const y = await job(global.fiveJob); return !y.moving && y.file === path.join(to, 'five.bin') ? y : null; }, 20000, 100);
    assert(j && fs.readFileSync(j.file).equals(FIVE) && !fs.existsSync(global.fiveAt), 'moveto result ' + JSON.stringify(await job(global.fiveJob)));
    const e = (await history()).find((h) => h.id === global.fiveEntry);
    assert(e.file === j.file, 'history did not follow: ' + e.file);
    return j.file;
  });

  /* ---------- 6. the network comes back ---------- */

  await t('network: a host that refused for ~20 s is retried within ~6 s of coming back, with no API call', async () => {
    await cancelAll();
    const server = netServer(NPORT, NETFILE, {});
    const started = Date.now();
    const j = await add(`http://127.0.0.2:${NPORT}/net/a.bin`, 'neta.bin');
    const w = await until(async () => { const x = await job(j.id); return x.status === 'queued' && x.stage === 'retry' && x.waitingNetwork ? x : null; }, 60000, 300);
    assert(w, 'never waited for the network: ' + JSON.stringify(await job(j.id)));
    assert(w.retryIn > 60, 'the normal wait is not long here: ' + w.retryIn);
    await sleep(Math.max(0, started + 20000 - Date.now(), 7000));
    await listen(server, NPORT);
    const up = Date.now();
    const r = await until(async () => (await job(j.id)).status !== 'queued', 15000, 200);
    const took = Date.now() - up;
    assert(r && took <= 6500, `back after ${took} ms: ${JSON.stringify(await job(j.id))}`);
    const x = await finished(j.id, 30000);
    server.close();
    assert(x.status === 'done' && fs.readFileSync(x.file).equals(NETFILE), `${x.status} ${x.error}`);
    return `refused for ${Math.round((up - started) / 1000)} s; running again ${took} ms after the server came back`;
  });

  await t('network: /queue/wake still starts a waiting download at once', async () => {
    const server = netServer(WPORT, NETFILE, {});
    const j = await add(`http://127.0.0.2:${WPORT}/net/b.bin`, 'netb.bin');
    const w = await until(async () => { const x = await job(j.id); return x.status === 'queued' && x.stage === 'retry' ? x : null; }, 60000, 300);
    assert(w, 'never waited');
    await listen(server, WPORT);
    const at = Date.now();
    const r = await api('POST', '/queue/wake', {});
    assert(r.status === 200 && r.data.woke >= 1, 'wake ' + r.text);
    assert(await until(async () => (await job(j.id)).status !== 'queued', 3000, 100), 'not started by wake');
    const took = Date.now() - at;
    const x = await finished(j.id, 30000);
    server.close();
    assert(x.status === 'done' && fs.readFileSync(x.file).equals(NETFILE), `${x.status} ${x.error}`);
    return `woke ${r.data.woke}, running after ${took} ms`;
  });

  await t('network: connections die mid-download (sleep, line down): the job waits, comes back by itself and continues from its parts', async () => {
    const offsets = [];
    let bytes = 0;
    let down = false;
    const sockets = new Set();
    const server = http.createServer((rq, rs) => {
      const range = /bytes=(\d+)-/.exec(rq.headers.range || '');
      if (rq.method === 'GET') offsets.push(range ? Number(range[1]) : 0);
      return serve(rq, rs, CUTFILE, { step: 16 * 1024, delay: 50, tag: 'cut' });
    });
    server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
    await listen(server, CPORT);
    const j = await add(`http://127.0.0.2:${CPORT}/cut.bin`, 'cut.bin');
    assert(await until(async () => (sent.cut || 0) > 1.5 * 1024 * 1024, 60000, 200), 'never started');
    // The line goes down: every connection dies and new ones are refused.
    down = true;
    server.close();
    for (const s of sockets) s.destroy();
    bytes = sent.cut;
    const cutAt = Date.now();
    const w = await until(async () => { const x = await job(j.id); return x.status === 'queued' && x.stage === 'retry' && x.waitingNetwork ? x : null; }, 60000, 300);
    assert(w, 'did not go to the network wait: ' + JSON.stringify(await job(j.id)));
    const info = `cut at ${(bytes / 1048576).toFixed(2)} MB, waiting after ${Date.now() - cutAt} ms at ${w.percent}% with ${((sent.cut - bytes) / 1048576).toFixed(2)} MB sent after the cut`;
    await sleep(7000);
    const before = offsets.length;
    await listen(server, CPORT);
    down = false;
    const up = Date.now();
    assert(await until(async () => (await job(j.id)).status === 'running', 15000, 200), `not back by itself: ${JSON.stringify(await job(j.id)).slice(0, 600)}`);
    const took = Date.now() - up;
    const x = await finished(j.id, 90000);
    server.close();
    for (const s of sockets) s.destroy();
    const got = x.file && fs.existsSync(x.file) ? fs.readFileSync(x.file) : Buffer.alloc(0);
    let diff = 0; while (diff < got.length && got[diff] === CUTFILE[diff]) diff += 1;
    let end = diff; while (end < got.length && got[end] !== CUTFILE[end]) end += 1;
    assert(x.status === 'done' && got.equals(CUTFILE), `${x.status} ${x.error} size ${got.length}, different from ${diff} to ${end} (zeros: ${got.subarray(diff, end).every((v) => v === 0)}, bytes from offset ${CUTFILE.indexOf(got.subarray(diff, diff + 64))}); offsets ${offsets.join(',')} (${before} before the cut); ${info}`);
    // After the line came back only the rest was sent (aria2 opens with one request from 0 to learn the size, then
    // continues each piece where it stopped).
    const later = offsets.slice(before);
    const after = sent.cut - bytes;
    assert(later.some((o) => o > 0) && after < CUTFILE.length - 1024 * 1024, `started over: ${(after / 1048576).toFixed(1)} MB sent after the cut; offsets ${later.join(',')}`);
    void down;
    return `cut at ${(bytes / 1048576).toFixed(1)} MB, waited at ${w.percent}%, running ${took} ms after the line came back, ${(after / 1048576).toFixed(1)} MB sent after it`;
  });

  /* ---------- 7. queue report ---------- */

  await t('queue report: kept on the queue and added to the history (route and MCP list_history)', async () => {
    const id = (await api('POST', '/queues', { name: 'Report test', maxParallel: 2 })).data.created;
    await add(`${S}/q/ok.bin`, 'ok.bin', { queue: id });
    await add(`${S}/q/missing.bin`, 'missing.bin', { queue: id });
    await api('POST', '/queue/start', { queue: id });
    const q = await until(async () => { const x = (await api('GET', '/queue')).data.queues.find((y) => y.id === id); return x && x.report ? x : null; }, 60000, 500);
    assert(q, 'no report');
    const r = q.report;
    assert(r.queue === id && r.name === 'Report test' && r.done.length === 1 && r.done[0].title === 'ok.bin' && r.done[0].file && r.failed.length === 1 && r.failed[0].title === 'missing.bin' && r.failed[0].error, 'report ' + JSON.stringify(r));
    assert(r.drives.length > 0 && r.drives.every((d) => /^[A-Z]:$/.test(d.drive) && d.free > 0 && d.total > 0), 'drives ' + JSON.stringify(r.drives));
    const h = (await history()).find((e) => e.kind === 'report' && e.report && e.report.queue === id);
    assert(h && h.report.done.length === 1 && h.exists === false, 'history ' + JSON.stringify(h));
    // The MCP server's list_history reads the same list.
    const mcp = spawn(NODE, [path.join(ROOT, 'helper', 'mcp.js')], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    let buf = '';
    const answer = new Promise((resolve) => mcp.stdout.on('data', (d) => { buf += d; const line = buf.split('\n').find((l) => l.includes('"id":7')); if (line) resolve(JSON.parse(line)); }));
    mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'list_history', arguments: { limit: 100 } } })}\n`);
    const a = await Promise.race([answer, sleep(15000).then(() => null)]);
    mcp.stdin.end(); mcp.kill();
    assert(a && !a.result.isError, 'mcp ' + JSON.stringify(a));
    const entries = JSON.parse(a.result.content[0].text).entries;
    const rep = entries.find((e) => e.kind === 'report');
    assert(rep && rep.done === 1 && rep.failed.length === 1 && entries.some((e) => e.file && e.file.endsWith('five.bin')), 'mcp entries ' + JSON.stringify(entries.slice(0, 3)));
    // A finished one is still found as downloaded (findDownloaded skips reports).
    const dup = await api('POST', '/download', { url: `${S}/q/ok.bin`, title: 'ok again', option: { kind: 'file', name: 'ok-again.bin' }, videoId: 'x', key: 'y' });
    assert(dup.status === 200, 'download after a report ' + dup.status);
    await api('POST', `/jobs/${dup.data.id}/cancel`, {});
    return `done ${r.done.length}, failed ${r.failed.length} (${r.failed[0].error}); ${r.drives.length} drive(s)`;
  });

  /* ---------- the password stays secret ---------- */

  await t('after a restart the login is decrypted again and used; the password is nowhere: not in DATA (except encrypted), not in the helper log', async () => {
    const j = await add(`${S}/auth/again.bin`, 'again.bin');
    const x = await finished(j.id, 60000);
    assert(x.status === 'done' && fs.readFileSync(x.file).equals(AUTHED), `after restart: ${x.status} ${x.error}`);
    const forms = [PASS, BASIC, Buffer.from(PASS).toString('base64')];
    const hits = [];
    for (const f of walk(DATA)) { const b = fs.readFileSync(f); for (const x of forms) if (b.includes(Buffer.from(x))) hits.push(path.basename(f)); }
    const log = fs.readFileSync(LOG);
    for (const x of forms) if (log.includes(Buffer.from(x))) hits.push('helper.log');
    assert(log.length > 0, 'the helper log is empty');
    assert(!hits.length, 'found in ' + hits.join(', '));
    return `${walk(DATA).length} data files and ${log.length} bytes of log checked`;
  });

  files.close();
  await killHelper();
  await sleep(800);
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { /* still in use */ }
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL  setup —', e.message); if (helper) killHelper(); process.exit(1); });
