'use strict';
// Clipboard watch: which copied texts are offered as downloads, and that one link is offered only once.
// Run: node tests/clip-test.js
const assert = require('assert');
const path = require('path');
const { classify, createClipWatch } = require(path.join(__dirname, '..', 'app', 'clipwatch.js'));

let failed = 0;
const tests = [];
const check = (name, fn) => tests.push([name, fn]);
const kind = (t) => (classify(t) || {}).kind || null;

check('direct files are offered', () => {
  for (const u of ['https://orion.example.com/MGS-Delta-SE%5Bwifi4games.com%5D.rar', 'https://x.org/a/b/setup.exe?token=1', 'http://cdn.example.net/ubuntu-24.04.iso',
    'https://example.com/clip.MP4', 'https://example.com/pack.7z', 'https://example.com/game.part01.rar', 'https://example.com/game.r00', 'https://example.com/big.001', '  https://example.com/a.zip\n']) {
    assert.strictEqual(kind(u), 'file', u);
  }
  assert.strictEqual(classify('https://orion.example.com/MGS-Delta-SE%5Bwifi4games.com%5D.rar').name, 'MGS-Delta-SE[wifi4games.com].rar');
});
check('file-host pages are offered', () => {
  for (const u of ['https://www.mediafire.com/file/abc123/x.rar/file', 'https://mega.nz/file/AbCd#key', 'https://drive.google.com/file/d/1abc/view', 'https://www.dropbox.com/s/abc/x?dl=0', 'https://pixeldrain.com/u/abc', 'https://gofile.io/d/abc']) {
    assert.strictEqual(kind(u), 'file', u);
  }
});
check('video pages are offered as videos', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/abcdefg', 'https://vimeo.com/123456',
    'https://www.tiktok.com/@a/video/123', 'https://www.instagram.com/reel/AbC/', 'https://x.com/a/status/123', 'https://www.facebook.com/a/videos/123', 'https://www.dailymotion.com/video/x8']) {
    assert.strictEqual(kind(u), 'video', u);
  }
});
check('ordinary text and other links are ignored', () => {
  for (const t of ['hello', 'see https://example.com/a.zip please', 'https://example.com/', 'https://www.youtube.com/', 'https://www.youtube.com/results?search_query=x',
    'https://github.com/a/b', 'https://example.com/page.html', 'https://example.com/a.php?f=x.zip', 'ftp://example.com/a.zip', 'C:\\Users\\a\\file.zip',
    'http://127.0.0.1:17653/x.zip', 'http://localhost/x.mp4', 'http://192.168.1.5/a.iso', 'https://user:pw@example.com/a.zip', 'https://drive.google.com/drive/my-drive', '', null]) {
    assert.strictEqual(kind(t), null, String(t));
  }
});

// The watcher with a fake clipboard and windows: each link is offered once, the app's own copies never are, and the
// switch in Settings stops it.
check('one popup per link, none for the app\'s own copies, none when switched off', async () => {
  let text = 'https://example.com/before.zip';
  const shown = [];
  class FakeWin {
    constructor() { this.destroyed = false; this.webContents = { id: shown.length, setWindowOpenHandler() {} }; shown.push(this); }
    setAlwaysOnTop() {} loadFile() {} once() {} on() {} showInactive() {}
    isDestroyed() { return this.destroyed; } destroy() { this.destroyed = true; }
  }
  const settings = { clipWatch: true };
  const timers = [];
  const realSet = global.setInterval;
  global.setInterval = (fn) => { timers.push(fn); return 1; };
  const downloads = [];
  const w = createClipWatch({
    // Electron 45 answers readText with a promise.
    clipboard: { readText: () => Promise.resolve(text) }, BrowserWindow: FakeWin,
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1040 } }) },
    getSettings: () => settings, getLang: () => 'ar', onDownload: (i) => downloads.push(i),
  });
  try {
    const flush = () => new Promise((r) => setImmediate(r));
    w.start(); await flush();
    const tick = async () => { timers[0](); await flush(); };
    await tick();
    assert.strictEqual(shown.length, 0, 'what was on the clipboard at start is not offered');
    text = 'https://example.com/new.rar'; await tick(); await tick();
    assert.strictEqual(shown.length, 1, 'a new link opens one popup');
    assert.deepStrictEqual(w.init(shown[0].webContents), { url: 'https://example.com/new.rar', kind: 'file', name: 'new.rar', lang: 'ar' });
    w.answer(shown[0].webContents, true);
    assert.strictEqual(downloads.length, 1);
    assert.ok(shown[0].isDestroyed(), 'answering closes the popup');
    text = 'just words'; await tick();
    text = 'https://example.com/new.rar'; await tick();
    assert.strictEqual(shown.length, 1, 'the same link copied again is not offered again');
    w.ignore('https://example.com/mine.zip'); text = 'https://example.com/mine.zip'; await tick();
    assert.strictEqual(shown.length, 1, 'a link the app copied is not offered');
    settings.clipWatch = false;
    text = 'https://example.com/off.zip'; await tick();
    assert.strictEqual(shown.length, 1, 'switched off: no popup');
    settings.clipWatch = true;
    text = 'https://youtu.be/abcdefghijk'; await tick();
    assert.strictEqual(shown.length, 2);
    w.answer({ id: 'stranger' }, true);
    assert.strictEqual(downloads.length, 1, 'an answer from another window is ignored');
    w.answer(shown[1].webContents, false);
    assert.strictEqual(downloads.length, 1, 'Ignore downloads nothing');
  } finally {
    global.setInterval = realSet;
  }
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`PASS ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}: ${e.message}`); }
  }
  console.log(failed ? `\n${failed} failed` : '\nall passed');
  process.exit(failed ? 1 : 0);
})();
