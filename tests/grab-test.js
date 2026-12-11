'use strict';
// Checks for the 3.15.0 modules: helper/pattern.js (K8 batch patterns), helper/grabber.js (K1 Site Grabber, against a
// fake site served on 127.0.0.2) and helper/extract.js (K6, real extraction with Windows' tar.exe, zip-slip refused).
// Run: node tests\grab-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const pattern = require(path.join(ROOT, 'helper', 'pattern.js'));
const grabber = require(path.join(ROOT, 'helper', 'grabber.js'));
const extractor = require(path.join(ROOT, 'helper', 'extract.js'));

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-grab-'));
const results = [];
const t = async (name, fn) => {
  try { const r = await fn(); results.push(true); console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { results.push(false); console.log('FAIL ', name, '—', e && e.message); }
};
const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const eq = (a, b, m) => assert(JSON.stringify(a) === JSON.stringify(b), `${m || 'not equal'}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
const throws = (fn, re, m) => {
  try { fn(); } catch (e) { assert(!re || re.test(e.message), `${m || 'wrong error'}: ${e.message}`); return e.message; }
  throw new Error((m || 'expected an error') + ' (none thrown)');
};

// ---------- fake site ----------
// Hosts are made-up public names; fetchPage sends every request to the local server with the right Host header,
// so the grabber's "no local hosts" rule still holds for the urls it sees.
const page = (body) => `<!doctype html><html><head><title>x</title><link rel="stylesheet" href="/style.css"></head><body>${body}</body></html>`;
const SITE = {
  'www.shop-site.com/': page(`
    <a href="/page1.html">one</a>
    <a href='https://shop-site.com/page2'>two (no www)</a>
    <img src="img/a.jpg" srcset="img/b.jpg 1x, img/c.jpg 2x">
    <a href="img/a.jpg#top">same image again</a>
    <a href="/files/doc.pdf?x=1&amp;y=2">pdf</a>
    <a href="https://other-site.org/off.html">off-domain page</a>
    <a href="https://other-site.org/files/off.zip">off-domain file</a>
    <a href="/logout">logout</a><a href="/sign-out.html">sign out</a>
    <a href="/account/statement.pdf">account file</a><a href="/cart/checkout.zip">cart file</a>
    <a href="/admin/delete.html?id=4">delete page</a>
    <a href="cartoon.mp4">a cartoon (not a cart)</a>
    <a href="mailto:a@b.c">mail</a><a href="javascript:alert(1)">js</a><a href="data:text/plain,hi.zip">data</a>
    <a href="http://192.168.1.5/secret.zip">lan</a><a href="http://localhost/x.zip">localhost</a>
    <a href="ftp://shop-site.com/f.zip">ftp</a>
    <video src="/v/clip.mp4" poster="/v/poster.png"></video>
    <!-- <a href="/files/commented.zip">hidden</a> -->
    <script>var s = '<a href="/files/script.zip">';</script>
    <a href="/style.css">css is not a file type</a>`),
  'www.shop-site.com/page1.html': page(`<a href="/deep/page3.html">3</a><a href="/files/p1.zip">p1</a><a href="/">home</a>
    <a href="/files/caf%C3%A9.zip">encoded name</a>`),
  'shop-site.com/page2': page('<base href="/files/"><a href="p2.mp3">p2</a>'),
  'www.shop-site.com/deep/page3.html': page('<a href="/files/p3.7z">p3</a><a href="/deeper.html">deeper</a>'),
  'www.shop-site.com/deeper.html': page('<a href="/files/p4.zip">p4</a>'),
  'other-site.org/off.html': page('<a href="/files/off2.zip">off2</a>'),
  'www.shop-site.com/logout': page('<a href="/files/never.zip">never</a>'),
  'www.shop-site.com/sign-out.html': page('<a href="/files/never.zip">never</a>'),
  'www.shop-site.com/admin/delete.html': page('<a href="/files/never.zip">never</a>'),
  'www.shop-site.com/wide': page(Array.from({ length: 400 }, (_, i) => `<a href="/w/${i}.html">${i}</a>`).join('')),
};
for (let i = 0; i < 400; i++) SITE[`www.shop-site.com/w/${i}.html`] = page(`<a href="/w/f${i}.zip">f</a>`);

const hits = [];
const server = http.createServer((req, res) => {
  const key = req.headers.host + req.url.split('?')[0];
  hits.push(key);
  if (key.endsWith('.css')) { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end('body{}'); }
  const body = SITE[key];
  if (body === undefined) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end('no'); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});
let PORT = 0;
const fetchPage = (url) => new Promise((resolve, reject) => {
  const u = new URL(url);
  const r = http.request({ host: '127.0.0.2', port: PORT, path: u.pathname + u.search, headers: { Host: u.host } }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (d) => { text += d; });
    res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', text }));
  });
  r.on('error', reject);
  r.end();
});
const names = (r) => r.links.map((l) => l.name).sort();

// ---------- archives ----------
function zipOf(entries) { // stored (no compression) zip, written by hand so any entry name can be used
  const locals = []; const central = []; let off = 0;
  for (const [name, text] of entries) {
    const n = Buffer.from(name, 'utf8'); const d = Buffer.from(text); const crc = zlib.crc32(d) >>> 0;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6);
    h.writeUInt16LE(0, 8); h.writeUInt16LE(0, 10); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26); h.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8);
    c.writeUInt16LE(0, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x5a21, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    locals.push(h, n, d); central.push(c, n); off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
function rarOf(entries) { // RAR 4 with stored files, written by hand
  const hdr = (b) => { const h = Buffer.alloc(2); h.writeUInt16LE((zlib.crc32(b) >>> 0) & 0xffff); return Buffer.concat([h, b]); };
  const parts = [Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x00])];
  const ah = Buffer.alloc(11); ah[0] = 0x73; ah.writeUInt16LE(13, 3); parts.push(hdr(ah));
  for (const [name, text] of entries) {
    const n = Buffer.from(name, 'latin1'); const d = Buffer.from(text); const b = Buffer.alloc(30 + n.length);
    b[0] = 0x74; b.writeUInt16LE(0x8000, 1); b.writeUInt16LE(32 + n.length, 3); b.writeUInt32LE(d.length, 5); b.writeUInt32LE(d.length, 9);
    b[13] = 2; b.writeUInt32LE(zlib.crc32(d) >>> 0, 14); b.writeUInt32LE(0x5a8a0000, 18); b[22] = 20; b[23] = 0x30;
    b.writeUInt16LE(n.length, 24); b.writeUInt32LE(0x20, 26); n.copy(b, 30);
    parts.push(hdr(b), d);
  }
  const e = Buffer.alloc(5); e[0] = 0x7b; e.writeUInt16LE(0x4000, 1); e.writeUInt16LE(7, 3); parts.push(hdr(e));
  return Buffer.concat(parts);
}
const read = (p) => fs.readFileSync(p, 'utf8');

(async () => {
  // ---------- pattern ----------
  await t('pattern: zero padding kept', () => {
    const e = pattern.expand('https://x.com/file[001-100].jpg');
    eq([e.length, e[0], e[9], e[99]], [100, 'https://x.com/file001.jpg', 'https://x.com/file010.jpg', 'https://x.com/file100.jpg']);
    eq(pattern.expand('a[1-3]'), ['a1', 'a2', 'a3'], 'no padding without a leading 0');
    eq(pattern.expand('a[08-11]'), ['a08', 'a09', 'a10', 'a11']);
  });
  await t('pattern: letters, several ranges multiply (last fastest)', () => {
    eq(pattern.expand('[a-c].png').join(','), 'a.png,b.png,c.png');
    eq(pattern.expand('p[1-2]-[A-B]'), ['p1-A', 'p1-B', 'p2-A', 'p2-B']);
    eq(pattern.count('x[1-10][a-z][0-2]'), 780);
  });
  await t('pattern: backwards, step, no range', () => {
    eq(pattern.expand('[3-1]'), ['3', '2', '1']);
    eq(pattern.expand('[0-10:5]'), ['0', '5', '10']);
    eq(pattern.expand('[z-x]'), ['z', 'y', 'x']);
    eq(pattern.expand('plain.jpg'), ['plain.jpg']);
  });
  await t('pattern: count without expanding; over 1000 throws "too many"', () => {
    const t0 = Date.now();
    eq(pattern.count('[1-100000][1-100000]'), 1e10);
    assert(Date.now() - t0 < 50, 'count is slow');
    eq(pattern.count('[1-1000]'), 1000);
    eq(pattern.expand('[1-1000]').length, 1000);
    throws(() => pattern.expand('[1-1001]'), /^too many$/);
    throws(() => pattern.expand('[1-40][a-z]'), /^too many$/);
    eq(pattern.preview('f[001-500][a-c]'), { count: 1500, first: 'f001a', last: 'f500c' });
  });
  await t('pattern: malformed patterns throw clear errors', () => {
    const msgs = ['x[1-', 'x]1', 'x[]', 'x[a-5]', 'x[a-Z]', 'x[1-5:0]', 'x[[1-2]]', 'x[abc]', 'x[1-2-3]', '', '   ']
      .map((p) => throws(() => pattern.expand(p), /^bad pattern: /, `"${p}"`));
    throws(() => pattern.count('x[1-'), /never closed/);
    return msgs[0];
  });

  // ---------- grabber ----------
  await new Promise((r) => server.listen(0, '127.0.0.2', r));
  PORT = server.address().port;
  const site = 'https://www.shop-site.com/';

  await t('grab depth 0: only the first page; srcset, entities, dedupe, skips', async () => {
    hits.length = 0;
    const r = await grabber.grab({ url: site, depth: 0, fetchPage });
    eq(r.pages, 1, 'pages');
    eq(names(r), ['a.jpg', 'b.jpg', 'c.jpg', 'cartoon.mp4', 'clip.mp4', 'doc.pdf', 'off.zip', 'poster.png']);
    const pdf = r.links.find((l) => l.ext === 'pdf');
    eq(pdf.url, 'https://www.shop-site.com/files/doc.pdf?x=1&y=2', 'entity in href');
    assert(r.links.find((l) => l.name === 'a.jpg').url === 'https://www.shop-site.com/img/a.jpg', 'relative url resolved');
    eq(hits, ['www.shop-site.com/'], 'pages fetched');
    return `${r.links.length} files`;
  });
  await t('grab depth 1: follows same-site pages (www and no-www), not off-domain, logout or delete pages', async () => {
    hits.length = 0;
    const r = await grabber.grab({ url: site, depth: 1, fetchPage });
    eq(r.pages, 3, 'pages');
    for (const n of ['p1.zip', 'p2.mp3', 'café.zip']) assert(names(r).includes(n), 'missing ' + n);
    assert(!names(r).includes('p3.7z'), 'depth 2 file found at depth 1');
    assert(r.links.find((l) => l.name === 'p2.mp3').url === 'https://shop-site.com/files/p2.mp3', '<base href> not used');
    assert(!hits.some((h) => /other-site|logout|sign-out|delete/.test(h)), 'fetched: ' + hits.join(' '));
    assert(!hits.some((h) => h.endsWith('.css')), 'fetched a stylesheet');
    assert(!r.links.some((l) => /never|secret|x\.zip|commented|script|statement|checkout|\/f\.zip/.test(l.url)), 'a skipped link was listed: ' + names(r));
    return `${r.links.length} files, ${r.pages} pages`;
  });
  await t('grab depth 2 and 3 go deeper', async () => {
    const r2 = await grabber.grab({ url: site, depth: 2, fetchPage });
    assert(names(r2).includes('p3.7z') && !names(r2).includes('p4.zip'), 'depth 2: ' + names(r2));
    const r3 = await grabber.grab({ url: site, depth: 9, fetchPage });
    assert(names(r3).includes('p4.zip'), 'depth 3 (clamped from 9)');
    return `${r2.pages} / ${r3.pages} pages`;
  });
  await t('grab sameDomain false follows the other site', async () => {
    const r = await grabber.grab({ url: site, depth: 1, sameDomain: false, fetchPage });
    assert(names(r).includes('off2.zip'), names(r).join(','));
  });
  await t('grab types filter (extensions and category names)', async () => {
    const r = await grabber.grab({ url: site, depth: 2, types: ['.ZIP', '7z'], fetchPage });
    eq(names(r), ['café.zip', 'off.zip', 'p1.zip', 'p3.7z']);
    const img = await grabber.grab({ url: site, depth: 0, types: ['images'], fetchPage });
    eq(names(img), ['a.jpg', 'b.jpg', 'c.jpg', 'poster.png']);
  });
  await t('grab maxFiles cap', async () => {
    const r = await grabber.grab({ url: site, depth: 2, maxFiles: 3, fetchPage });
    eq(r.links.length, 3);
  });
  await t('grab 300-page cap', async () => {
    const r = await grabber.grab({ url: site + 'wide', depth: 1, maxFiles: 1000, fetchPage });
    eq(r.pages, 300, 'pages');
    eq(r.links.length, 299, 'files');
  });
  await t('grab refuses local and non-http start addresses; tolerates a failing fetchPage', async () => {
    for (const u of ['http://127.0.0.2:' + PORT + '/', 'http://localhost/', 'http://192.168.0.1/', 'http://[::1]/', 'http://10.1.2.3/', 'ftp://x.com/', 'nonsense']) {
      let err = null;
      try { await grabber.grab({ url: u, fetchPage }); } catch (e) { err = e; }
      assert(err, 'not refused: ' + u);
    }
    const r = await grabber.grab({ url: site, fetchPage: async () => { throw new Error('down'); } });
    eq(r, { links: [], pages: 1 });
    eq([grabber.siteOf('www.bbc.co.uk'), grabber.siteOf('cdn.x.com.eg'), grabber.siteOf('a.b.example.com')], ['bbc.co.uk', 'x.com.eg', 'example.com']);
  });

  // ---------- extract ----------
  const tarOk = fs.existsSync(extractor.TAR);
  await t('isArchive', () => {
    for (const n of ['a.zip', 'B.RAR', 'c.7z', 'd.tar', 'e.tar.gz', 'f.tgz', 'g.gz', 'x.part1.rar', 'x.part01.rar']) assert(extractor.isArchive(n), n);
    for (const n of ['a.mp4', 'zip', 'a.zip.part', 'x.part2.rar', 'a.exe', '', 'a.7z.001']) assert(!extractor.isArchive(n), n);
  });
  await t('unsafe entry names', () => {
    for (const n of ['../x', 'a/../../x', '..\\x', '/etc/x', '\\x', 'C:/x', 'c:x', '\\\\srv\\x', 'a/ .. /x']) assert(extractor.unsafeEntry(n), n);
    for (const n of ['a/b.txt', 'a..b/c', '...txt', 'dir/']) assert(!extractor.unsafeEntry(n), n);
  });
  if (!tarOk) console.log('SKIP  real extraction — no tar.exe on this PC');
  else {
    const dl = path.join(BASE, 'downloads');
    fs.mkdirSync(dl);
    await t('zip extracts with Windows tar; second time goes to "name (2)"', async () => {
      const zip = path.join(dl, 'photos.zip');
      fs.writeFileSync(zip, zipOf([['a.txt', 'alpha'], ['sub/b.txt', 'beta'], ['ملف.txt', 'arabic']]));
      const r = await extractor.extract(zip, {});
      assert(r.ok, r.error);
      eq(r.dir, path.join(dl, 'photos'));
      eq([read(path.join(r.dir, 'a.txt')), read(path.join(r.dir, 'sub', 'b.txt')), read(path.join(r.dir, 'ملف.txt'))], ['alpha', 'beta', 'arabic']);
      eq(r.files.length, 3);
      fs.writeFileSync(path.join(r.dir, 'a.txt'), 'mine');
      const r2 = await extractor.extract(zip, {});
      assert(r2.ok, r2.error);
      eq(r2.dir, path.join(dl, 'photos (2)'));
      eq(read(path.join(r.dir, 'a.txt')), 'mine', 'first folder was overwritten');
      assert(fs.existsSync(zip), 'archive removed without deleteAfter');
    });
    await t('zip-slip zip is refused and nothing is written', async () => {
      const zip = path.join(dl, 'slip.zip');
      fs.writeFileSync(zip, zipOf([['ok.txt', 'ok'], ['../evil.txt', 'evil']]));
      const r = await extractor.extract(zip, { deleteAfter: true, recycle: () => { throw new Error('should not delete'); } });
      assert(!r.ok && /unsafe/.test(r.error), JSON.stringify(r));
      assert(!fs.existsSync(path.join(BASE, 'evil.txt')) && !fs.existsSync(path.join(dl, 'evil.txt')), 'evil.txt written');
      assert(!fs.existsSync(path.join(dl, 'slip')), 'folder left behind');
      assert(fs.existsSync(zip), 'archive removed after a failed extract');
      const abs = path.join(dl, 'abs.zip');
      fs.writeFileSync(abs, zipOf([['/abs.txt', 'x']]));
      const r2 = await extractor.extract(abs, {});
      assert(!r2.ok && /unsafe/.test(r2.error), JSON.stringify(r2));
      return r.error;
    });
    await t('rar (RAR4, stored) extracts with Windows tar; a ..\\ rar is refused', async () => {
      const rar = path.join(dl, 'pack.rar');
      fs.writeFileSync(rar, rarOf([['a.txt', 'rar one'], ['sub\\b.txt', 'rar two']]));
      const r = await extractor.extract(rar, {});
      assert(r.ok, r.error);
      eq([read(path.join(r.dir, 'a.txt')), read(path.join(r.dir, 'sub', 'b.txt'))], ['rar one', 'rar two']);
      const slip = path.join(dl, 'slip.rar');
      fs.writeFileSync(slip, rarOf([['..\\evil.txt', 'evil']]));
      const r2 = await extractor.extract(slip, {});
      assert(!r2.ok && /unsafe/.test(r2.error), JSON.stringify(r2));
    });
    await t('7z and tar.gz (made by tar) extract; dest option; plain .gz', async () => {
      const src = path.join(BASE, 'src');
      fs.mkdirSync(path.join(src, 'sub'), { recursive: true });
      fs.writeFileSync(path.join(src, 'a.txt'), 'seven');
      fs.writeFileSync(path.join(src, 'sub', 'b.txt'), 'gz');
      const mk = (out, extra) => {
        const r = spawnSync(extractor.TAR, [...extra, '-cf', out, 'a.txt', 'sub'], { cwd: src, windowsHide: true });
        assert(r.status === 0, 'tar could not create ' + out + ': ' + r.stderr);
      };
      mk(path.join(dl, 'x.7z'), ['--format', '7zip']);
      mk(path.join(dl, 'y.tar.gz'), ['-z']);
      const r7 = await extractor.extract(path.join(dl, 'x.7z'), {});
      assert(r7.ok, r7.error);
      eq(read(path.join(r7.dir, 'a.txt')), 'seven');
      const dest = path.join(BASE, 'elsewhere');
      const rg = await extractor.extract(path.join(dl, 'y.tar.gz'), { dest });
      assert(rg.ok, rg.error);
      eq([rg.dir, read(path.join(dest, 'sub', 'b.txt'))], [dest, 'gz']);
      fs.writeFileSync(path.join(dl, 'notes.txt.gz'), zlib.gzipSync('plain gz'));
      const rp = await extractor.extract(path.join(dl, 'notes.txt.gz'), {});
      assert(rp.ok, rp.error);
      eq(read(path.join(rp.dir, 'notes.txt')), 'plain gz');
    });
    await t('deleteAfter removes the archive only after a good extract', async () => {
      const zip = path.join(dl, 'gone.zip');
      fs.writeFileSync(zip, zipOf([['g.txt', 'g']]));
      const removed = [];
      const r = await extractor.extract(zip, { deleteAfter: true, recycle: (f) => { removed.push(f); fs.unlinkSync(f); } });
      assert(r.ok, r.error);
      eq(removed, [zip]);
      assert(!fs.existsSync(zip));
      const broken = path.join(dl, 'broken.zip');
      fs.writeFileSync(broken, Buffer.from('PK\x03\x04 this is not really a zip'));
      const r2 = await extractor.extract(broken, { deleteAfter: true, recycle: () => { throw new Error('should not delete'); } });
      assert(!r2.ok, 'broken zip extracted');
      assert(fs.existsSync(broken) && !fs.existsSync(path.join(dl, 'broken')), 'broken archive deleted or folder left');
      return r2.error;
    });
  }
  await t('run injection: a faked listing with ".." is refused before extracting', async () => {
    const zip = path.join(BASE, 'fake.zip');
    fs.writeFileSync(zip, 'not read');
    const calls = [];
    const run = async (cmd, args) => { calls.push(args[0]); return { code: 0, stdout: 'ok.txt\r\nsub/../../x.txt\r\n', stderr: '' }; };
    const r = await extractor.extract(zip, { run });
    assert(!r.ok && /unsafe/.test(r.error), JSON.stringify(r));
    eq(calls, ['-tf'], 'extract was run');
    const r2 = await extractor.extract(path.join(BASE, 'missing.zip'), { run });
    assert(!r2.ok && /not found/.test(r2.error));
    fs.writeFileSync(path.join(BASE, 'plain.txt'), 'x');
    const r3 = await extractor.extract(path.join(BASE, 'plain.txt'), { run });
    assert(!r3.ok && /not an archive/.test(r3.error));
  });

  server.close();
  try { fs.rmSync(BASE, { recursive: true, force: true }); } catch { /* in use */ }
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL  setup —', e.message); process.exit(1); });
