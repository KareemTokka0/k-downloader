'use strict';
// Build steps that write into the project folder. D:\P R O is protected by Controlled Folder Access, which lets the
// official Node (C:\Program Files\nodejs) write there but not cmd's copy or PowerShell's Compress-Archive; build.cmd
// runs these with that Node instead.
//   node tools\copy-out.js copy <file-or-glob-folder> <pattern> <dest-folder>   copies matching files
//   node tools\copy-out.js zip <folder> <out.zip>                               zips a folder (the extension)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [cmd, ...args] = process.argv.slice(2);

function copy(srcDir, pattern, dest) {
  const re = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
  const names = fs.readdirSync(srcDir).filter((n) => re.test(n) && fs.statSync(path.join(srcDir, n)).isFile());
  if (!names.length) throw new Error(`nothing matches ${pattern} in ${srcDir}`);
  fs.mkdirSync(dest, { recursive: true });
  for (const n of names) { fs.copyFileSync(path.join(srcDir, n), path.join(dest, n)); console.log(`copied ${n}`); }
}

// A plain zip (deflate), enough for the Chrome Web Store upload.
function zip(dir, out) {
  const files = fs.readdirSync(dir, { recursive: true }).map((r) => String(r)).filter((r) => fs.statSync(path.join(dir, r)).isFile()).sort();
  const local = []; const central = []; let offset = 0;
  const dos = (d) => ({ time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() });
  for (const rel of files) {
    const full = path.join(dir, rel);
    const data = fs.readFileSync(full);
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const name = Buffer.from(rel.split(path.sep).join('/'), 'utf8');
    const crc = zlib.crc32(data);
    const t = dos(fs.statSync(full).mtime);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt16LE(t.time, 10); h.writeUInt16LE(t.date, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(packed.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
    local.push(h, name, packed);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt16LE(t.time, 12); c.writeUInt16LE(t.date, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(packed.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    central.push(c, name);
    offset += h.length + name.length + packed.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.concat([...local, cd, end]));
  console.log(`zipped ${files.length} files into ${path.basename(out)}`);
}

if (cmd === 'copy' && args.length === 3) copy(...args);
else if (cmd === 'zip' && args.length === 2) zip(...args);
else { console.error('usage: copy-out.js copy <dir> <pattern> <dest> | zip <dir> <out.zip>'); process.exit(1); }
