'use strict';
// The readers that run inside a search site's page, on saved copies of real pages (tests\fixtures). A site that changes
// its page shows up here first. Run: node tests\readers-test.js
const fs = require('fs');
const path = require('path');
// The readers need no Electron; the module that holds them does, so plain Node gets a stand-in.
const Module = require('module');
const load = Module._load;
Module._load = function (name, ...rest) { return name === 'electron' ? { BrowserWindow: class {} } : load.call(this, name, ...rest); };
const { READERS } = require('../app/scraper.js');

let failed = 0;
const say = (ok, name, more) => { if (!ok) failed += 1; console.log(ok ? 'PASS ' : 'FAIL ', name, more ? `— ${more}` : ''); };
// Just enough of a page for a reader that reads <script type="application/ld+json"> blocks.
function page(file, href) {
  const html = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8');
  const scripts = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => ({ textContent: m[1] }));
  global.document = { querySelectorAll: (sel) => (/ld\+json/.test(sel) ? scripts : []) };
  global.location = { href };
}

page('pixabay-videos-2026-12.html', 'https://pixabay.com/videos/search/girl%20with%20blue%20eyes/');
const clips = READERS.pixabayVideoExtract();
say(clips.length >= 90, 'Pixabay Videos (December 2026 page): every clip inside the results list is read', `${clips.length} clips`);
const c = clips[0] || {};
say(/^https:\/\/cdn\.pixabay\.com\/video\/.+_tiny\.mp4$/.test(c.preview) && c.files.length === 4 && c.files.every((f) => /^https:\/\/cdn\.pixabay\.com\/video\/.+_(tiny|small|medium|large)\.mp4$/.test(f.url)), 'each clip has its preview and four sizes', c.preview);
say(/^https:\/\/pixabay\.com\/videos\/.+-\d+\/$/.test(c.page) && c.duration > 0 && c.w > 0 && c.h > 0 && c.title && c.author, 'each clip has its page, length, size, title and author', JSON.stringify({ page: c.page, duration: c.duration, w: c.w, h: c.h, title: c.title, author: c.author }));
say(new Set(clips.map((x) => x.preview)).size === clips.length, 'no clip twice');

// The older layout (VideoObjects at the top of a block) is still read.
global.document = { querySelectorAll: () => [{ textContent: JSON.stringify([{ '@type': 'VideoObject', name: 'Old', contentUrl: 'https://cdn.pixabay.com/video/2024/01/01/1_tiny.mp4', acquireLicensePage: '/videos/old-1/', duration: 'PT5S' }]) }, { textContent: '{ not json' }] };
const old = READERS.pixabayVideoExtract();
say(old.length === 1 && old[0].page === 'https://pixabay.com/videos/old-1/' && old[0].duration === 5, 'the older layout still reads; a broken block is skipped', JSON.stringify(old[0] || {}).slice(0, 120));
process.exit(failed ? 1 : 0);
