'use strict';
// What each connection of a running file has done, read from the control file aria2 keeps beside its parts
// (<name>.aria2, saved every second). It holds the finished pieces of the file and, for every piece being written
// right now, which 16 KB blocks have arrived: one such piece is one connection. Reading it needs no open port.
// Layout (aria2 technical notes, all numbers big-endian): version 2, extension 4, hash length 4 + hash, piece
// length 4, total 8, uploaded 8, bitfield length 4 + bitfield, count 4, then index 4, length 4, length 4 + blocks.
const BLOCK = 16 * 1024;
const MAX_ROWS = 32;
const MAX_RANGES = 400;

const bit = (buf, i) => ((buf[i >> 3] || 0) & (0x80 >> (i & 7))) !== 0;

// { total, pieceLength, done, ranges: [[from, to]...], rows: [{ from, at, bytes }] } or null when it is not readable.
function parse(buf) {
  try {
    if (buf.readUInt16BE(0) !== 1) return null;
    let o = 6;
    o += 4 + buf.readUInt32BE(o);
    const pieceLength = buf.readUInt32BE(o); o += 4;
    const total = Number(buf.readBigUInt64BE(o)); o += 16;
    const bits = buf.readUInt32BE(o); o += 4;
    const field = buf.subarray(o, o + bits); o += bits;
    if (!pieceLength || !total || field.length !== bits) return null;
    const pieces = Math.ceil(total / pieceLength);
    if (pieces > bits * 8) return null;
    const open = new Map();
    for (let n = buf.readUInt32BE(o), i = 0, p = o + 4; i < n; i++) {
      const index = buf.readUInt32BE(p); const length = buf.readUInt32BE(p + 4); const size = buf.readUInt32BE(p + 8);
      const blocks = buf.subarray(p + 12, p + 12 + size);
      if (index >= pieces || blocks.length !== size) return null;
      let got = 0;
      for (let b = 0; b * BLOCK < length; b++) if (bit(blocks, b)) got += Math.min(BLOCK, length - b * BLOCK);
      open.set(index, Math.min(got, length));
      p += 12 + size;
    }
    const ranges = [];
    const rows = [];
    let done = 0;
    let start = -1; // where the run of finished bytes being walked began
    for (let i = 0; i < pieces; i++) {
      const at = i * pieceLength;
      const full = bit(field, i);
      if (full) { if (start < 0) start = at; done += Math.min(pieceLength, total - at); continue; }
      const got = open.has(i) ? open.get(i) : 0;
      if (open.has(i)) { const from = start < 0 ? at : start; rows.push({ from, at: at + got, bytes: at + got - from }); done += got; }
      if (start >= 0 || got) ranges.push([start < 0 ? at : start, at + got]);
      start = -1;
    }
    if (start >= 0) ranges.push([start, total]);
    return { total, pieceLength, done, ranges: ranges.slice(0, MAX_RANGES), rows: rows.slice(0, MAX_ROWS) };
  } catch { return null; }
}

// Marks the rows whose position moved within the last `idle` ms. `seen` lives with the job, between two reads.
function mark(rows, seen, now = Date.now(), idle = 5000) {
  const next = new Map();
  const out = rows.map((r) => {
    const old = seen.get(r.from);
    const moved = !old || old.at !== r.at ? now : old.moved;
    next.set(r.from, { at: r.at, moved });
    return { ...r, active: now - moved < idle };
  });
  seen.clear();
  for (const [k, v] of next) seen.set(k, v);
  return out;
}

module.exports = { parse, mark };
