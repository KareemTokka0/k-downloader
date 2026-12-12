'use strict';
// Draws app/tray-down.ico: the second tray icon, shown only while something downloads. A bright green disc with a
// dark arrow, so it is never mistaken for the app's own dark square. Run: bin\node.exe tools\make-tray-icon.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GREEN = [61, 245, 160]; const DARK = [8, 46, 38];
// Shapes on a 0..1 square.
function colour(x, y) {
  const r = Math.hypot(x - 0.5, y - 0.5);
  if (r > 0.49) return null;
  const stem = Math.abs(x - 0.5) < 0.085 && y > 0.17 && y < 0.5;
  const head = y >= 0.4 && y <= 0.67 && Math.abs(x - 0.5) < (0.67 - y) * 0.95;
  const tray = y > 0.73 && y < 0.82 && Math.abs(x - 0.5) < 0.23;
  return stem || head || tray ? DARK : GREEN;
}
function crc(buf) { let c = ~0; for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }
function png(size) {
  const S = 8; const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let n = 0; const sum = [0, 0, 0];
    for (let i = 0; i < S; i++) for (let k = 0; k < S; k++) { const c = colour((x + (k + 0.5) / S) / size, (y + (i + 0.5) / S) / size); if (c) { n += 1; c.forEach((v, q) => { sum[q] += v; }); } }
    const o = y * (size * 4 + 1) + 1 + x * 4;
    if (n) { for (let q = 0; q < 3; q++) raw[o + q] = Math.round(sum[q] / n); raw[o + 3] = Math.round((n / (S * S)) * 255); }
  }
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([len, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
const sizes = [16, 20, 24, 32, 40, 48, 64, 256];
const images = sizes.map(png);
const dir = Buffer.alloc(6 + 16 * sizes.length); dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let at = dir.length;
sizes.forEach((s, i) => { const o = 6 + i * 16; dir[o] = s % 256; dir[o + 1] = s % 256; dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6); dir.writeUInt32LE(images[i].length, o + 8); dir.writeUInt32LE(at, o + 12); at += images[i].length; });
fs.writeFileSync(path.join(__dirname, '..', 'app', 'tray-down.ico'), Buffer.concat([dir, ...images]));
if (process.argv[2]) fs.writeFileSync(process.argv[2], images[sizes.indexOf(Number(process.argv[3]) || 256)]);
