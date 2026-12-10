'use strict';
// Keeps the team on the latest installer without a server: the update source is a shared folder
// (a synced Drive folder works) or an https URL holding latest.json and the Setup file it names.
// From an https source only the changed parts of the installer are downloaded (differential.js), when the installer
// of the installed version and its blockmap are still in the updates folder.

const { app } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const differential = require('./differential');

const CHECK_EVERY = 6 * 60 * 60 * 1000;
const INSTALLER = /^k[- ]downloader[- ]setup[- ](\d+\.\d+\.\d+)\.exe$/i;

const newer = (a, b) => {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

const sha256 = (file) => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', (d) => hash.update(d)).on('end', () => resolve(hash.digest('hex'))).on('error', reject);
});

const isUrl = (s) => /^https?:\/\//i.test(s);
const urlOf = (source, name) => `${source.replace(/\/$/, '')}/${encodeURIComponent(name)}`;

module.exports = function createUpdater({ getSource, dataDir, onChange, log = () => {} }) {
  const dir = path.join(dataDir, 'updates');
  const state = { checking: false, lastCheck: 0, available: null, ready: '', error: '', source: '', progress: null, failed: '' };
  // What the last start of an update left behind: the version it was installing, the version it came from, and
  // whether the app was hidden in the tray (so it comes back hidden). Read once, at start.
  const MARK = path.join(dir, 'installing.json');
  let updated = null;
  try {
    const m = JSON.parse(fs.readFileSync(MARK, 'utf8'));
    // Started but not installed (Windows or K Guard blocked the installer): say so, instead of silently staying.
    if (m.version && newer(m.version, app.getVersion())) state.failed = m.version;
    else if (m.version === app.getVersion()) updated = { version: m.version, from: m.from || '', hidden: Boolean(m.hidden) };
    fs.rmSync(MARK, { force: true });
  } catch { /* no update was started */ }
  const emit = () => onChange({ ...state, current: app.getVersion() });

  // After an update: the installer of this version (and its blockmap) stays as the base of the next differential
  // download; older installers, unfinished downloads and the installer's temp folder go.
  function tidy() {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    for (const n of names) {
      const m = INSTALLER.exec(n.replace(/\.blockmap$/i, ''));
      const old = m && newer(app.getVersion(), m[1]);
      if (old || /\.part$/i.test(n)) { try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* in use */ } }
    }
    try { fs.rmSync(path.join(dir, 'tmp'), { recursive: true, force: true }); } catch { /* in use */ }
  }
  if (!state.failed) setTimeout(tidy, 60 * 1000).unref();

  async function readLatest(source) {
    if (isUrl(source)) {
      const res = await fetch(`${source.replace(/\/$/, '')}/latest.json`, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
      if (!res.ok) throw new Error(`latest.json: HTTP ${res.status}`);
      return res.json();
    }
    return JSON.parse(fs.readFileSync(path.join(source, 'latest.json'), 'utf8'));
  }

  async function fetchSmall(source, name) {
    if (isUrl(source)) {
      const res = await fetch(urlOf(source, name), { signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    }
    return fs.readFileSync(path.join(source, name));
  }

  async function fetchSetup(source, name, target) {
    if (isUrl(source)) {
      const res = await fetch(urlOf(source, name), { signal: AbortSignal.timeout(20 * 60 * 1000) });
      if (!res.ok || !res.body) throw new Error(`download: HTTP ${res.status}`);
      // Streamed with progress, so the window shows "Downloading 120 / 268 MB" instead of a long "Checking...".
      const total = Number(res.headers.get('content-length')) || 0;
      state.progress = { done: 0, total };
      emit();
      const out = fs.createWriteStream(target);
      let last = 0;
      try {
        for await (const chunk of res.body) {
          if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
          state.progress.done += chunk.length;
          if (Date.now() - last > 500) { last = Date.now(); emit(); }
        }
      } finally {
        await new Promise((r) => out.end(r));
        state.progress = null;
      }
    } else {
      await fs.promises.copyFile(path.join(source, name), target);
    }
  }

  // The installer we already have with a blockmap, newest first: the base for a differential download.
  function findBase(except) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return null; }
    const found = names.map((n) => ({ n, m: INSTALLER.exec(n) }))
      .filter((x) => x.m && x.n !== except && fs.existsSync(path.join(dir, `${x.n}.blockmap`)))
      .sort((a, b) => (newer(a.m[1], b.m[1]) ? -1 : 1));
    return found.length ? path.join(dir, found[0].n) : null;
  }

  // true when target was built from the old installer and a few range requests; false to download it whole.
  async function tryDifferential(source, latest, newMap, target) {
    const base = findBase(latest.file);
    if (!base || !newMap) return false;
    try {
      const oldMap = differential.readMap(fs.readFileSync(`${base}.blockmap`));
      const p = differential.plan(oldMap, differential.readMap(newMap));
      if (p.download > p.total * 0.7) return false; // nearly everything changed: one plain download is simpler
      log(`update ${latest.version}: differential from ${path.basename(base)}, ${(p.download / 1e6).toFixed(1)} of ${(p.total / 1e6).toFixed(0)} MB in ${p.requests} parts`);
      state.progress = { done: 0, total: p.download };
      emit();
      let last = 0;
      await differential.apply({
        base, url: urlOf(source, latest.file), target, ops: p.ops,
        onProgress: (done) => { state.progress.done = done; if (Date.now() - last > 500) { last = Date.now(); emit(); } },
      });
      return true;
    } catch (e) {
      log(`update ${latest.version}: differential failed (${e.message}), downloading the whole installer`);
      fs.rmSync(target, { force: true });
      return false;
    } finally {
      state.progress = null;
    }
  }

  async function check() {
    const source = String(getSource() || '').trim();
    state.source = source;
    if (!source || state.checking) return emit();
    state.checking = true;
    state.error = '';
    emit();
    try {
      const latest = await readLatest(source);
      if (!latest || !/^\d+\.\d+\.\d+$/.test(latest.version) || !/^[\w .()-]+\.exe$/i.test(latest.file || '') || !/^[a-f0-9]{64}$/i.test(latest.sha256 || '')) throw new Error('latest.json is not valid');
      const blockmap = latest.blockmap && /^[\w .()-]+\.exe\.blockmap$/i.test(latest.blockmap) ? latest.blockmap : '';
      state.lastCheck = Date.now();
      if (!newer(latest.version, app.getVersion())) {
        state.available = null;
        state.ready = '';
      } else {
        state.available = { version: latest.version, file: latest.file, sha256: latest.sha256.toLowerCase() };
        fs.mkdirSync(dir, { recursive: true });
        const target = path.join(dir, latest.file);
        // The checksum protects against a half-copied file in a synced folder, not only against tampering.
        if (!(fs.existsSync(target) && (await sha256(target)) === state.available.sha256)) {
          const part = `${target}.part`;
          let newMap = null;
          if (blockmap) { try { newMap = await fetchSmall(source, blockmap); } catch (e) { log(`update ${latest.version}: no blockmap (${e.message})`); } }
          let ok = isUrl(source) && (await tryDifferential(source, latest, newMap, part));
          if (ok && (await sha256(part)) !== state.available.sha256) {
            log(`update ${latest.version}: differential result does not match the checksum, downloading the whole installer`);
            ok = false;
          }
          if (!ok) {
            await fetchSetup(source, latest.file, part);
            if ((await sha256(part)) !== state.available.sha256) {
              fs.rmSync(part, { force: true });
              throw new Error('The downloaded installer does not match its checksum. Will try again later.');
            }
          }
          fs.renameSync(part, target);
          // Kept for the next update's differential download.
          if (newMap) { try { fs.writeFileSync(`${target}.blockmap`, newMap); } catch { /* next update downloads whole */ } }
        }
        state.ready = target;
      }
    } catch (e) {
      state.error = e.code === 'ENOENT' ? 'No latest.json at the update source.' : e.message;
    }
    state.checking = false;
    emit();
  }

  // Starts the new installer silently and resolves true once it runs; the caller then quits the app so the files can
  // be replaced, and the installer starts the app again (--force-run). The installer is started directly (no cmd,
  // no console window) from the updates folder, with its temp folder there too: Defender's rule against unknown
  // programs blocks unsigned programs in %TEMP%. Resolves false, and the app stays, when Windows refused to start it.
  function install({ hidden = false } = {}) {
    if (!state.ready || !fs.existsSync(state.ready)) return Promise.resolve(false);
    const version = state.available && state.available.version;
    try { fs.writeFileSync(MARK, JSON.stringify({ version, from: app.getVersion(), hidden, time: Date.now() })); } catch { /* best effort */ }
    // Close every program of ours still running from the install folder (the download helper that Claude Code's
    // MCP server starts, its yt-dlp/aria2/ffmpeg children). They hold files the installer must replace; on 10 Dec
    // five of them made the silent installer hang and the app never came back.
    require('./own-processes').stop(path.dirname(process.execPath));
    const tmp = path.join(dir, 'tmp');
    try { fs.mkdirSync(tmp, { recursive: true }); } catch { /* the installer falls back to %TEMP% */ }
    return new Promise((resolve) => {
      const fail = (why) => {
        try { fs.rmSync(MARK, { force: true }); } catch { /* gone */ }
        state.error = `Version ${version} could not start its installer: ${why}`;
        log(`update ${version}: installer did not start (${why})`);
        emit();
        resolve(false);
      };
      let child;
      try {
        child = spawn(state.ready, ['/S', '--updated', '--force-run'], {
          detached: true, stdio: 'ignore', windowsHide: true, cwd: dir, env: { ...process.env, TEMP: tmp, TMP: tmp },
        });
      } catch (e) { fail(e.message); return; }
      // A blocked program fails at once; one that runs is waiting for this app to close.
      const timer = setTimeout(() => { child.removeAllListeners(); child.unref(); log(`update ${version}: installer started`); resolve(true); }, 1000);
      child.once('error', (e) => { clearTimeout(timer); fail(e.code === 'EACCES' || e.code === 'EPERM' ? 'Windows blocked it' : e.message); });
      child.once('exit', (code) => { clearTimeout(timer); fail(`it stopped with code ${code}`); });
    });
  }

  function schedule() {
    setTimeout(check, 30 * 1000);
    setInterval(check, CHECK_EVERY);
  }

  return { check, install, schedule, updated: () => updated, state: () => ({ ...state, current: app.getVersion() }) };
};
