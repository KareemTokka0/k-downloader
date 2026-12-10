'use strict';
// Writes dist/latest.json after a build, so installed copies know a newer installer is here.
//   node app\latest.js <dist>            latest.json for the newest installer already in <dist>
//   node app\latest.js <dist> <review>   first moves the reviewed installer (and its blockmap) from <review> into
//                                        <dist>, replacing the older ones (used by release.cmd)
// Run with the official Node: Controlled Folder Access lets it write into the protected project folder.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const [dir, review] = process.argv.slice(2);
const SETUP = /^K Downloader Setup \d+\.\d+\.\d+\.exe(\.blockmap)?$/;

if (review) {
  const incoming = fs.readdirSync(review).filter((n) => SETUP.test(n));
  if (!incoming.some((n) => n.endsWith('.exe'))) throw new Error(`no installer in ${review}`);
  for (const n of fs.readdirSync(dir).filter((x) => SETUP.test(x))) fs.rmSync(path.join(dir, n));
  for (const n of incoming) {
    fs.copyFileSync(path.join(review, n), path.join(dir, n));
    fs.rmSync(path.join(review, n));
  }
  fs.copyFileSync(path.join(__dirname, 'INSTALL.txt'), path.join(dir, 'INSTALL.txt'));
}

const files = fs.readdirSync(dir).filter((n) => /^K Downloader Setup \d+\.\d+\.\d+\.exe$/.test(n));
if (!files.length) throw new Error(`no installer in ${dir}`);
const newest = files.sort((a, b) => {
  const va = a.match(/(\d+)\.(\d+)\.(\d+)/).slice(1).map(Number);
  const vb = b.match(/(\d+)\.(\d+)\.(\d+)/).slice(1).map(Number);
  for (let i = 0; i < 3; i++) if (va[i] !== vb[i]) return va[i] - vb[i];
  return 0;
}).pop();
const version = newest.match(/(\d+\.\d+\.\d+)/)[1];
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, newest))).digest('hex');
const latest = { version, file: newest, sha256, date: new Date().toISOString() };
// The blockmap lets installed copies download only the changed parts (app\differential.js).
if (fs.existsSync(path.join(dir, `${newest}.blockmap`))) latest.blockmap = `${newest}.blockmap`;
fs.writeFileSync(path.join(dir, 'latest.json'), `${JSON.stringify(latest, null, 2)}\n`);
console.log(`latest.json -> ${version}`);
