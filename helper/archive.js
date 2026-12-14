'use strict';
// Tests a finished archive (.zip, .rar, .7z) by reading every entry, so a damaged download shows before anyone
// extracts it. 7-Zip ("7z t") when it is installed; otherwise Windows' own tar.exe (libarchive) unpacks to nowhere
// (-xO, the output thrown away), which checks every entry's CRC too. Read only: nothing is written or changed.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const SEVEN_ZIP = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'C:\\Program Files (x86)']
  .filter(Boolean).map((d) => path.join(d, '7-Zip', '7z.exe'));
// Windows' tar by its full path: Git and MSYS put a GNU tar on PATH that does not read zip or rar.
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

// Archives this tests. Later volumes of a multi-part RAR (.part2.rar, …) are tested through the first one.
const isTestable = (file) => /\.(zip|rar|7z)$/i.test(file) && !/\.part0*([2-9]|\d{2,})\.rar$/i.test(file);

// force: '7z' or 'tar' (tests); otherwise 7-Zip when installed, else tar.
function pickTool(force) {
  const seven = SEVEN_ZIP.find((p) => { try { return fs.existsSync(p); } catch { return false; } });
  if (force === 'tar') return fs.existsSync(TAR) ? { kind: 'tar', exe: TAR } : null;
  if (force === '7z') return seven ? { kind: '7z', exe: seven } : null;
  if (seven) return { kind: '7z', exe: seven };
  return fs.existsSync(TAR) ? { kind: 'tar', exe: TAR } : null;
}

// 7-Zip: "ERROR: CRC Failed : inner.txt", "ERROR: Data Error : x", "ERROR: Wrong password : x".
function read7z(code, text) {
  if (code === 0) return { state: 'ok', detail: '' };
  if (/Wrong password|encrypted/i.test(text)) return { state: 'skipped', detail: 'password protected' };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const entry = lines.map((l) => /^ERROR:\s*(CRC Failed|Data Error|Unexpected end of data|Unavailable data|Headers Error|There are some data after the end of the payload data)[^:]*:\s*(.+)$/i.exec(l)).find(Boolean);
  if (entry) return { state: 'bad', detail: entry[2].slice(0, 300) };
  if (/Can ?not open the file as archive|is not archive/i.test(text)) return { state: 'bad', detail: 'not a readable archive' };
  const err = lines.find((l) => /^ERROR:/i.test(l) && !/^ERROR:\s*$/.test(l));
  if (err) return { state: 'bad', detail: err.replace(/^ERROR:\s*/i, '').slice(0, 300) };
  return code === 1 ? { state: 'ok', detail: 'with warnings' } : { state: 'bad', detail: `7-Zip exit code ${code}` };
}

// tar: "inner.txt: ZIP bad CRC: …", "tar.exe: inner.txt: Truncated input file …".
function readTar(code, text, file) {
  if (code === 0) return { state: 'ok', detail: '' };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/Error exit delayed/i.test(l));
  if (lines.some((l) => /encrypt/i.test(l))) return { state: 'skipped', detail: 'password protected' };
  if (lines.some((l) => /Unrecognized archive format|not supported|unsupported/i.test(l))) return { state: 'skipped', detail: 'this kind of archive needs 7-Zip to be tested' };
  const first = (lines[0] || '').replace(/^tar(\.exe)?:\s*/i, '');
  const m = /^(.+?):\s+(.*)$/.exec(first);
  const base = path.basename(file);
  if (m && m[1] !== file && m[1] !== base && !/^(Error|Damaged|Truncated|Couldn't|Can't)/i.test(m[1])) return { state: 'bad', detail: m[1].slice(0, 300) };
  return { state: 'bad', detail: (first || `tar exit code ${code}`).slice(0, 300) };
}

// Starts a test. Returns { promise, kill, tool }; promise resolves to { state: 'ok'|'bad'|'skipped', detail }.
// onSpawn(proc) is called at once, so the caller can lower the priority.
function test(file, { force, onSpawn } = {}) {
  const tool = pickTool(force);
  if (!tool) return { tool: '', kill: () => {}, promise: Promise.resolve({ state: 'skipped', detail: 'no archive tool (7-Zip or Windows tar) on this PC' }) };
  const args = tool.kind === '7z'
    // A made-up password: an encrypted archive answers "Wrong password" instead of waiting for one.
    ? ['t', '-bd', '-y', '-pkd-no-password', '--', file]
    : ['-xOf', file];
  let proc;
  let killed = false;
  const promise = new Promise((resolve) => {
    try {
      proc = spawn(tool.exe, args, { windowsHide: true, stdio: ['ignore', tool.kind === '7z' ? 'pipe' : 'ignore', 'pipe'], cwd: path.dirname(file) });
    } catch (e) { resolve({ state: 'skipped', detail: `the archive tool did not start (${e.message})` }); return; }
    let text = '';
    const keep = (d) => { text = (text + d).slice(-20000); };
    if (proc.stdout) { proc.stdout.setEncoding('utf8'); proc.stdout.on('data', keep); }
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', keep);
    proc.on('error', (e) => resolve({ state: 'skipped', detail: `the archive tool did not start (${e.message})` }));
    proc.on('close', (code) => {
      if (killed) return resolve({ state: 'stopped', detail: '' });
      resolve(tool.kind === '7z' ? read7z(code, text) : readTar(code, text, file));
    });
    if (onSpawn) { try { onSpawn(proc); } catch { /* best effort */ } }
  });
  const kill = () => { killed = true; try { if (proc && proc.exitCode === null) proc.kill(); } catch { /* gone */ } };
  return { promise, kill, tool: tool.kind };
}

module.exports = { test, isTestable, pickTool, read7z, readTar };
