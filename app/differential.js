'use strict';
// Differential update download: only the parts of the new installer that changed come over the network.
// electron-builder writes a .blockmap next to every installer: the installer cut into content-defined blocks, with
// a checksum and size for each. Blocks of the new installer that the installer of the installed version already has
// are copied from that file; the rest come from the release with HTTP range requests. Between two releases that is
// usually 1-3 MB of 280. The result is checked against latest.json's SHA-256 by the updater like a full download,
// and any problem here falls back to the full download, so this can only make an update faster, never wrong.
// Plain Node (no Electron), so tests/update-test.js can run it.

const fs = require('fs');
const zlib = require('zlib');

const readMap = (buf) => {
  const map = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
  if (!map || !Array.isArray(map.files) || !map.files.length) throw new Error('blockmap is not valid');
  return map;
};

// Every block of a blockmap with its place in the file.
function blocks(map) {
  const out = [];
  for (const f of map.files) {
    if (!Array.isArray(f.checksums) || !Array.isArray(f.sizes) || f.checksums.length !== f.sizes.length) throw new Error('blockmap is not valid');
    let offset = Number(f.offset) || 0;
    for (let i = 0; i < f.sizes.length; i++) {
      out.push({ key: `${f.checksums[i]}:${f.sizes[i]}`, size: f.sizes[i], offset });
      offset += f.sizes[i];
    }
  }
  return out;
}

// The steps that build the new file: { type: 'copy', from, at, size } (from the old installer) or
// { type: 'get', at, size } (a range of the new one). A short stretch we have between two downloads is downloaded
// too (gap bytes at most), so an update needs a handful of requests rather than one per block.
function plan(oldMap, newMap, gap = 64 * 1024) {
  const have = new Map();
  for (const b of blocks(oldMap)) if (!have.has(b.key)) have.set(b.key, b.offset);
  const raw = [];
  let total = 0;
  for (const b of blocks(newMap)) {
    if (b.offset !== total) throw new Error('blockmap is not contiguous');
    total += b.size;
    const from = have.get(b.key);
    const last = raw[raw.length - 1];
    if (from !== undefined) {
      if (last && last.type === 'copy' && last.from + last.size === from) last.size += b.size;
      else raw.push({ type: 'copy', from, at: b.offset, size: b.size });
    } else if (last && last.type === 'get') last.size += b.size;
    else raw.push({ type: 'get', at: b.offset, size: b.size });
  }
  const ops = [];
  for (let i = 0; i < raw.length; i++) {
    const op = raw[i];
    const last = ops[ops.length - 1];
    const next = raw[i + 1];
    if (op.type === 'get' && last && last.type === 'get') { last.size += op.size; continue; }
    // copy, short, between two downloads: fold it into the download before it
    if (op.type === 'copy' && op.size <= gap && last && last.type === 'get' && next && next.type === 'get') { last.size += op.size; continue; }
    ops.push({ ...op });
  }
  const download = ops.filter((o) => o.type === 'get').reduce((t, o) => t + o.size, 0);
  return { ops, total, download, requests: ops.filter((o) => o.type === 'get').length };
}

// Builds target from base (the old installer) and range requests to url. onProgress(downloadedBytes).
async function apply({ base, url, target, ops, onProgress, fetchImpl = fetch }) {
  const src = await fs.promises.open(base, 'r');
  const out = await fs.promises.open(target, 'w');
  let done = 0;
  try {
    const buf = Buffer.allocUnsafe(4 * 1024 * 1024);
    for (const op of ops) {
      if (op.type === 'copy') {
        let left = op.size; let from = op.from; let at = op.at;
        while (left > 0) {
          const n = Math.min(left, buf.length);
          const { bytesRead } = await src.read(buf, 0, n, from);
          if (bytesRead !== n) throw new Error('the old installer is shorter than its blockmap');
          await out.write(buf, 0, n, at);
          left -= n; from += n; at += n;
        }
        continue;
      }
      const end = op.at + op.size - 1;
      const res = await fetchImpl(url, { headers: { Range: `bytes=${op.at}-${end}` }, signal: AbortSignal.timeout(5 * 60 * 1000) });
      // 200 would be the whole file: the server ignores ranges, so the full download is the way.
      if (res.status !== 206 || !res.body) throw new Error(`range request: HTTP ${res.status}`);
      const cr = /bytes (\d+)-(\d+)\//.exec(res.headers.get('content-range') || '');
      if (!cr || Number(cr[1]) !== op.at || Number(cr[2]) !== end) throw new Error('range request: wrong part returned');
      let at = op.at;
      for await (const chunk of res.body) {
        if (at + chunk.length > end + 1) throw new Error('range request: too much data');
        await out.write(chunk, 0, chunk.length, at);
        at += chunk.length; done += chunk.length;
        if (onProgress) onProgress(done);
      }
      if (at !== end + 1) throw new Error('range request: part cut short');
    }
  } finally {
    await out.close();
    await src.close();
  }
  return done;
}

module.exports = { readMap, blocks, plan, apply };
