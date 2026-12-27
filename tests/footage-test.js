'use strict';
// 3.17, end to end: the Footage page's choices for a small batch of stock clips from a local server. The bar's choice
// for all, a card's own choice for one, a clip shorter than the cut, clips without sound or speech. Small files made
// here with ffmpeg; the speech engine is never started (no clip has speech).
// Run: node tests\footage-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const FFMPEG = path.join(ROOT, 'bin', 'ffmpeg.exe'); const FFPROBE = path.join(ROOT, 'bin', 'ffprobe.exe');
const PORT = 17686; const FPORT = 18209;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-footage-'));
const DATA = path.join(BASE, 'data'); const OUT = path.join(BASE, 'out'); const SRC = path.join(BASE, 'src');
for (const d of [DATA, OUT, SRC]) fs.mkdirSync(d, { recursive: true });
let passed = 0; let failed = 0;
const t = async (name, fn) => { try { const r = await fn(); passed += 1; console.log('PASS ', name, r ? `— ${r}` : ''); } catch (e) { failed += 1; console.log('FAIL ', name, '—', e.message); } };
const assert = (c, m) => { if (!c) throw new Error(m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 120000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(250); } };

// Clips: [name, seconds, with sound]
const CLIPS = [['a', 6, false], ['b', 1.5, false], ['c', 5, true], ['d', 4, false]];
for (const [n, s, sound] of CLIPS) {
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=320x180:rate=25:duration=${s}`, ...(sound ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${s}`] : []),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...(sound ? ['-c:a', 'aac', '-shortest'] : []), path.join(SRC, `${n}.mp4`)];
  const r = spawnSync(FFMPEG, args, { windowsHide: true }); if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr}`);
}
const server = http.createServer((q, s) => {
  const f = path.join(SRC, path.basename(q.url.split('?')[0])); if (!fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  const b = fs.readFileSync(f); const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''); const a = m ? Number(m[1]) : 0; const e = m && m[2] ? Math.min(Number(m[2]), b.length - 1) : b.length - 1;
  s.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Content-Length': e - a + 1, 'Accept-Ranges': 'bytes', ...(m ? { 'Content-Range': `bytes ${a}-${e}/${b.length}` } : {}) });
  s.end(q.method === 'HEAD' ? undefined : b.subarray(a, e + 1));
});
let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 15000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token, 'X-KD-Paths': '1' } }, (r) => { let x = ''; r.on('data', (d) => { x += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(x); } catch { /* text */ } resolve({ status: r.statusCode, data }); }); });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy()); q.end(body ? JSON.stringify(body) : undefined);
});
const seconds = (f) => Number(spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8', windowsHide: true }).stdout) || 0;
const streams = (f) => spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f], { encoding: 'utf8', windowsHide: true }).stdout.split(/\r?\n/).filter(Boolean).join(',');
const item = (n, s) => ({ id: `pexelsvideo:${n}`, provider: 'pexelsvideo', title: `clip ${n}`, author: 'test', license: 'Pexels License', licenseUrl: 'https://www.pexels.com/license/', pageUrl: `https://www.pexels.com/video/${n}/`, duration: s, files: [{ url: `http://127.0.0.2:${FPORT}/${n}.mp4`, width: 320, height: 180 }] });

(async () => {
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r));
  helper = spawn(process.execPath, [path.join(ROOT, 'helper', 'server.js')], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_TEST_HTTP_CLIPS: '1' }, stdio: 'ignore', windowsHide: true });
  assert(await until(async () => { try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; } return (await call('GET', '/queue')).status === 200; }, 20000), 'the helper did not start');
  await call('POST', '/queue/config', { scanAfter: false, maxParallel: 4 });

  // The bar: video and MP3, the first 2 s, burned subtitles in Arabic. Card c: MP3 only, the last 2 s. Card d: exact 1 to 3 s.
  const bar = { type: 'both', quality: '1080', subs: { mode: 'burn', translateTo: 'ar' }, cut: { rule: 'first', n: 2 } };
  const items = [item('a', 6), item('b', 1.5), { ...item('c', 5), choice: { type: 'audio', cut: { rule: 'last', n: 2 } } }, { ...item('d', 4), choice: { type: 'video', subs: { mode: 'srt' }, cut: { rule: 'exact', from: 1, to: 3 } } }];
  const r = await call('POST', '/videos/download', { items, choice: bar, query: 'test clips' });
  const jobs = {}; (r.data && r.data.jobs || []).forEach((j, i) => { jobs['abcd'[i]] = j.id; });
  const end = (id) => until(async () => { const j = (await call('GET', `/jobs/${id}`)).data; return j && ['done', 'error'].includes(j.status) ? j : null; });
  const done = {}; for (const k of Object.keys(jobs)) done[k] = await end(jobs[k]);
  const dir = r.data && r.data.folder; const files = dir && fs.existsSync(dir) ? fs.readdirSync(dir) : [];

  await t('the batch is taken whole, and says how many were shorter than the cut', async () => {
    assert(r.status === 200 && r.data.jobs.length === 4 && r.data.whole === 1, JSON.stringify(r.data).slice(0, 300));
    assert(Object.values(done).every((j) => j && j.status === 'done'), Object.entries(done).map(([k, j]) => `${k}: ${j ? `${j.status} ${j.error}` : 'not finished'}`).join('; '));
  });
  await t('the bar for a: the first 2 s; no sound, so no MP3; no speech, so no subtitles: one quiet note, no failure', async () => {
    const j = done.a; const s = seconds(j.file);
    assert(Math.abs(s - 2) < 0.15, `${s} s`); assert(!files.some((f) => /^01 .*\.mp3$/.test(f)), files.join());
    assert(/no speech/.test(j.extra) && /no sound/.test(j.extra), j.extra);
    return `${s.toFixed(2)} s · "${j.extra}"`;
  });
  await t('b is shorter than the cut: it comes whole', async () => { const s = seconds(done.b.file); assert(Math.abs(s - 1.5) < 0.1, `${s} s`); return `${s.toFixed(2)} s`; });
  await t('c has its own choice: an MP3 of its last 2 s, and no video left', async () => {
    const j = done.c; assert(/\.mp3$/.test(j.file) && streams(j.file) === 'audio' && Math.abs(seconds(j.file) - 2) < 0.2, `${j.file} ${streams(j.file)} ${seconds(j.file)}`);
    assert(!files.some((f) => /^03 .*\.mp4$/.test(f)), files.join());
  });
  await t('d has its own choice: exactly 1 to 3 s, the bar\'s MP3 does not apply to it', async () => {
    const j = done.d; const s = seconds(j.file); assert(/\.mp4$/.test(j.file) && Math.abs(s - 2) < 0.15, `${j.file} ${s}`);
    assert(!files.some((f) => /^04 .*\.mp3$/.test(f)), files.join()); assert(/no speech/.test(j.extra), j.extra);
  });
  await t('credits and the sheet are there for the batch', async () => {
    assert(files.includes('credits.txt') && files.includes('manifest.csv'), files.join());
    assert(!files.some((f) => /\.srt$/.test(f)) && !files.some((f) => /\.part|\.aria2/.test(f)), files.join());
  });
})().catch((e) => { failed += 1; console.log('FAIL ', e.stack); }).finally(async () => {
  if (helper) spawnSync('taskkill', ['/PID', String(helper.pid), '/T', '/F'], { windowsHide: true });
  server.close(); server.closeAllConnections(); await sleep(500); fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
});
