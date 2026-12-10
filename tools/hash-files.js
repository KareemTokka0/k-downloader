'use strict';
// Writes files.json for a release: the SHA-256 of every file of the installed app (win-unpacked has the same
// layout as %LOCALAPPDATA%\Programs\K Downloader). K Guard, by the same maker, uses it to recognise the official
// K Downloader files (engine tools, helper, browser extension) without trusting names or folders.
// Usage: node tools\hash-files.js <win-unpacked folder> <out\files.json> <version>
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const [root, outFile, version] = process.argv.slice(2);
if (!root || !outFile || !/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('usage: hash-files.js <dir> <out.json> <x.y.z>'); process.exit(1); }
const files = {};
for (const rel of fs.readdirSync(root, { recursive: true })) {
  const full = path.join(root, rel);
  if (!fs.statSync(full).isFile()) continue;
  files[rel.split(path.sep).join('/')] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
}
fs.writeFileSync(outFile, JSON.stringify({ version, date: new Date().toISOString(), files }, null, 1));
console.log(`files.json: ${Object.keys(files).length} files`);
