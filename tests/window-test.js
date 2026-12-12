'use strict';
// The download window and the tray panel (3.15.1): finding a download again after its id changed, reading aria2's
// control file, the tray's tooltip and place; then, where Electron is installed (after the first build), the real
// windows against a real helper (window-electron.js).
// Run: node tests\window-test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { findAgain } = require('../app/jobfind.js');
const { parse, mark } = require('../helper/segments.js');
const { active, tooltip, place, steady, inPopup } = require('../app/traypanel.js');

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('PASS ', name); } catch (e) { failed += 1; console.log('FAIL ', name, '—', e.message); } };

const J = (o) => ({ id: 'aaaaaaaaaaaa', url: 'https://x.test/a.rar', title: 'a.rar', out: 'D:\\g', kind: 'file', status: 'running', ...o });
const known = { url: 'https://x.test/a.rar', title: 'a.rar', out: 'D:\\g', kind: 'file' };
check('found again by link; a running one wins over a finished one', () => {
  assert.strictEqual(findAgain([J({ id: '1', status: 'done' }), J({ id: '2' })], known).id, '2');
});
check('found by name and folder when the link was refreshed', () => assert.strictEqual(findAgain([J({ id: '3', url: 'https://x.test/new' })], known).id, '3'));
check('a name alone, or another file, is never taken', () => {
  assert.strictEqual(findAgain([J({ url: 'https://y.test/z', out: 'E:\\other' })], known), null);
  assert.strictEqual(findAgain([J({ url: 'https://y.test/z', title: 'b.rar' })], known), null);
  assert.strictEqual(findAgain([J({ kind: 'video', key: 'v720' })], { ...known, kind: 'video', key: 'v1080' }), null);
  assert.strictEqual(findAgain([J({})], null), null);
});

// 10 pieces of 1 MB (the last is half): 0-2 done, 3 open with 2 blocks, 6 open with 1 block, 9 done.
const MB = 1024 * 1024;
function control() {
  const b = Buffer.alloc(6 + 4 + 4 + 16 + 4 + 2 + 4 + 2 * (12 + 8));
  let o = 0;
  b.writeUInt16BE(1, o); o += 6; b.writeUInt32BE(0, o); o += 4; b.writeUInt32BE(MB, o); o += 4;
  b.writeBigUInt64BE(BigInt(9.5 * MB), o); o += 16; b.writeUInt32BE(2, o); o += 4;
  b[o] = 0b11100000; b[o + 1] = 0b01000000; o += 2; b.writeUInt32BE(2, o); o += 4;
  for (const [i, bits] of [[3, 0b11000000], [6, 0b10000000]]) { b.writeUInt32BE(i, o); b.writeUInt32BE(MB, o + 4); b.writeUInt32BE(8, o + 8); b[o + 12] = bits; o += 20; }
  return b;
}
check('the control file: bytes done, pieces and one row for each connection', () => {
  const s = parse(control());
  assert.strictEqual(s.total, 9.5 * MB);
  assert.strictEqual(s.done, 3.5 * MB + 3 * 16384);
  assert.deepStrictEqual(s.ranges, [[0, 3 * MB + 32768], [6 * MB, 6 * MB + 16384], [9 * MB, 9.5 * MB]]);
  assert.deepStrictEqual(s.rows.map((r) => r.bytes), [3 * MB + 32768, 16384]);
});
check('a cut or foreign control file is refused, not guessed', () => {
  assert.strictEqual(parse(control().subarray(0, 40)), null);
  assert.strictEqual(parse(Buffer.from('nonsense')), null);
  assert.strictEqual(parse(Buffer.alloc(0)), null);
});
check('a connection that stopped moving is not shown as receiving', () => {
  const seen = new Map();
  const rows = (at) => [{ from: 0, at, bytes: at }];
  assert.strictEqual(mark(rows(10), seen, 1000)[0].active, true);
  assert.strictEqual(mark(rows(10), seen, 7000)[0].active, false);
  assert.strictEqual(mark(rows(20), seen, 8000)[0].active, true);
});
check('the tray panel is beside the popup of hidden icons, never under it, on every side', () => {
  const size = { width: 380, height: 248 };
  // Measured on Karim's PC (2026-12-12): 1920x1080, the icon in the popup's second column, the popup at 1578-1785.
  const area = { x: 0, y: 0, width: 1920, height: 1032 };
  const icon = { x: 1623, y: 935, width: 40, height: 40 };
  assert.strictEqual(inPopup(icon, area), true);
  for (let col = 0; col < 5; col += 1) {
    const p = place({ ...icon, x: 1583 + col * 40 }, area, size);
    assert.ok(p.x + size.width <= 1578 && p.x >= 8 && p.y + size.height <= 1032, JSON.stringify(p));
  }
  // A taskbar on the left: no room there, so it goes to the right of the popup.
  const l = place({ x: 120, y: 900, width: 40, height: 40 }, { x: 48, y: 0, width: 1872, height: 1080 }, size);
  assert.ok(l.x >= 120 + 40 + 160 && l.x + size.width <= 1920, JSON.stringify(l));
  // Pinned on the taskbar: centred on the icon as before.
  const pinned = { x: 1700, y: 1040, width: 24, height: 32 };
  assert.strictEqual(inPopup(pinned, area), false);
  assert.strictEqual(place(pinned, area, size).x, 1712 - 190);
});
check('rows keep their places while the panel is open', () => {
  const order = [];
  const ids = (l) => steady(l, order).map((j) => j.id).join('');
  assert.strictEqual(ids([{ id: 'a' }, { id: 'b' }]), 'ab');
  assert.strictEqual(ids([{ id: 'b' }, { id: 'a' }]), 'ab');
  assert.strictEqual(ids([{ id: 'c' }, { id: 'b' }, { id: 'a' }]), 'abc');
  assert.strictEqual(ids([{ id: 'c' }, { id: 'b' }]), 'bc');
});
check('the tray: order, tooltip in both languages, place above the clock', () => {
  const jobs = [{ id: 'p', status: 'paused' }, { id: 'd', status: 'done' }, { id: 'r', status: 'running', speed: 3 * MB }, { id: 'q', status: 'queued' }];
  assert.deepStrictEqual(active(jobs).map((j) => j.id), ['r', 'q', 'p']);
  assert.strictEqual(tooltip(jobs, 'en'), 'K Downloader\n1 downloading · 3.0 MB/s');
  assert.ok(tooltip(jobs, 'ar').includes('1 بيحمّل · 3.0 MB/s'));
  assert.ok(!/downloading/.test(tooltip([], 'en')));
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const p = place({ x: 1890, y: 1045, width: 24, height: 24 }, area, { width: 380, height: 248 });
  assert.deepStrictEqual([p.x, p.y], [1532, 784]);
});

const electron = process.env.KD_ELECTRON || path.join(process.env.LOCALAPPDATA || '', 'K Downloader', 'build', 'node_modules', 'electron', 'dist', 'electron.exe');
if (fs.existsSync(electron)) {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const r = spawnSync(electron, [path.join(__dirname, 'window-electron.js')], { stdio: 'inherit', env, windowsHide: true, timeout: 300000 });
  if (r.status !== 0) failed += 1;
} else console.log('SKIP  the real windows: Electron is not installed here yet');
process.exit(failed ? 1 : 0);
