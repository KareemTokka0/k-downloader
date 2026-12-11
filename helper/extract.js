'use strict';
// Auto-extract (K6). Uses Windows' own tar.exe (bsdtar / libarchive: zip, 7z, rar, tar, tar.gz/bz2/xz on Windows 10
// 1803+ and 11), or 7-Zip when tar cannot read the archive and a 7-Zip exe is there (bin\7za.exe, bin\7z.exe or the
// installed 7-Zip). Every tool runs hidden (windowsHide, no shell). The entries are listed first and the archive is
// refused if any entry has an absolute path, a drive letter or a ".." part (zip-slip). Nothing is ever overwritten: the
// files go into a new folder ("name", else "name (2)", ...). The archive is removed only after a successful extract.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { pipeline } = require('stream/promises');

const SYS = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
const TAR = path.join(SYS, 'System32', 'tar.exe');
const ROOT = path.resolve(__dirname, '..');
const SEVEN = [
  path.join(ROOT, 'bin', '7za.exe'),
  path.join(ROOT, 'bin', '7z.exe'),
  path.join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe'),
];

// .zip .rar .7z .tar and compressed tars; split sets only by their first part.
const ARCHIVE = /\.(zip|rar|7z|tar|tgz|tbz2?|txz|tzst|gz|bz2|xz|zst)$/i;
function isArchive(name) {
  const n = path.basename(String(name || '')).toLowerCase();
  if (!ARCHIVE.test(n)) return false;
  const part = /\.part(\d+)\.rar$/.exec(n);
  if (part && Number(part[1]) !== 1) return false;
  return true;
}

// The folder name an archive extracts to: "photos.tar.gz" -> "photos".
function baseName(file) {
  let n = path.basename(file);
  n = n.replace(/\.part0*1\.rar$/i, '');
  n = n.replace(/\.(tar\.(gz|bz2|xz|zst)|tgz|tbz2?|txz|tzst)$/i, '');
  n = n.replace(/\.(zip|rar|7z|tar|gz|bz2|xz|zst)$/i, '');
  return n.trim() || 'extracted';
}

function freeName(p) {
  if (!fs.existsSync(p)) return p;
  for (let i = 2; i < 10000; i++) {
    const q = `${p} (${i})`;
    if (!fs.existsSync(q)) return q;
  }
  throw new Error('no free folder name');
}

// An entry is unsafe when it could land outside the folder.
function unsafeEntry(name) {
  const n = String(name).replace(/\r$/, '');
  if (!n) return false;
  if (/^[\\/]/.test(n) || /^[a-zA-Z]:/.test(n) || /^\\\\/.test(n)) return true;
  return n.split(/[\\/]+/).some((part) => part.trim() === '..');
}

function defaultRun(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn(cmd, args, { windowsHide: true, shell: false, cwd: opts.cwd, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { resolve({ code: -1, stdout: '', stderr: e.message }); return; }
    const out = []; const err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => resolve({ code: -1, stdout: '', stderr: e.message }));
    child.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8') }));
  });
}

function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else out.push(p);
    }
  };
  walk(dir);
  return out;
}

// Archive to the Recycle Bin (hidden PowerShell, path passed in the environment); plain delete if that fails.
function recycle(file, run) {
  const ps = path.join(SYS, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:KD_RECYCLE, 'OnlyErrorDialogs', 'SendToRecycleBin')";
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
        { windowsHide: true, shell: false, stdio: 'ignore', env: { ...process.env, KD_RECYCLE: file } });
    } catch { resolve(); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } }, 30000);
    child.on('error', () => { clearTimeout(timer); resolve(); });
    child.on('close', () => { clearTimeout(timer); resolve(); });
  }).then(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  });
}

async function gunzipSingle(file, dir) {
  const out = path.join(dir, path.basename(file).replace(/\.gz$/i, '') || 'file');
  await pipeline(fs.createReadStream(file), zlib.createGunzip(), fs.createWriteStream(out, { flags: 'wx' }));
}

async function extract(file, opts = {}) {
  const run = opts.run || defaultRun;
  const src = path.resolve(String(file || ''));
  let dir = null;
  let made = false;
  try {
    if (!fs.existsSync(src) || !fs.statSync(src).isFile()) throw new Error('archive not found');
    if (!isArchive(src)) throw new Error('not an archive');
    dir = freeName(path.resolve(opts.dest || path.join(path.dirname(src), baseName(src))));

    // 1. List the entries with tar; fall back to 7-Zip when tar cannot read it.
    let tool = 'tar';
    let entries = null;
    const listed = await run(TAR, ['-tf', src]);
    if (listed.code === 0) entries = listed.stdout.split(/\r?\n/).filter(Boolean);
    let seven = null;
    if (!entries) {
      seven = SEVEN.find((p) => fs.existsSync(p)) || null;
      if (seven) {
        const l = await run(seven, ['l', '-slt', '-ba', '-sccUTF-8', src]);
        if (l.code === 0) { tool = '7z'; entries = l.stdout.split(/\r?\n/).filter((x) => x.startsWith('Path = ')).map((x) => x.slice(7)); }
      }
    }
    if (!entries && /\.gz$/i.test(src) && !/\.tar\.gz$/i.test(src)) tool = 'gunzip';
    else if (!entries) throw new Error(((listed.stderr || '').split(/\r?\n/).find(Boolean) || 'cannot read the archive').replace(/^tar(\.exe)?:\s*/i, ''));
    else {
      const bad = entries.find(unsafeEntry);
      if (bad) throw new Error('unsafe path in the archive: ' + bad.trim());
    }

    // 2. Extract into a new folder.
    fs.mkdirSync(dir, { recursive: true });
    made = true;
    if (tool === 'gunzip') await gunzipSingle(src, dir);
    else {
      const r = tool === 'tar'
        ? await run(TAR, ['-xf', src, '-C', dir])
        : await run(seven, ['x', '-y', '-bd', '-sccUTF-8', `-o${dir}`, src]);
      if (r.code !== 0) throw new Error(((r.stderr || r.stdout || '').split(/\r?\n/).find(Boolean) || `${tool} exit ${r.code}`).replace(/^tar(\.exe)?:\s*/i, ''));
    }

    // 3. Belt and braces: everything must be inside the folder.
    const root = fs.realpathSync(dir);
    const files = listFiles(dir);
    for (const f of files) {
      const real = fs.realpathSync(f);
      if (real !== root && !real.startsWith(root + path.sep)) throw new Error('unsafe path in the archive: ' + f);
    }

    if (opts.deleteAfter) {
      try { await (opts.recycle || ((f) => recycle(f, run)))(src); } catch { /* the files are out; the archive just stays */ }
    }
    return { ok: true, dir, files, error: null };
  } catch (e) {
    if (made) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* in use */ } }
    return { ok: false, dir: null, files: [], error: e.message };
  }
}

module.exports = { extract, isArchive, unsafeEntry, baseName, TAR };
