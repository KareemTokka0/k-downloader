'use strict';
// Clipboard watch, like a download manager's: when a download link is copied (a direct file such as .rar or .mp4,
// a file-host page, or a video page the app can save) a small popup in the corner asks "Download this link?".
// It never takes focus and closes by itself. Ordinary text and other links are ignored, and the same link is
// never offered twice. Runs in the app's main process with Electron's clipboard: no extra process, no console.

const path = require('path');

const FILE_EXT = new Set(('rar zip 7z tar gz tgz bz2 xz zst iso img dmg exe msi msix appx apk xapk bin cab ' +
  'mp4 mkv avi mov wmv flv webm m4v ts m2ts mpg mpeg 3gp mp3 m4a aac flac wav ogg opus wma ' +
  'pdf epub psd ai prproj aep mogrt cube lut otf ttf woff2 torrent').split(' '));
// Split archives: name.part1.rar, name.r00, name.001, name.z01.
const SPLIT_PART = /\.(r\d{2}|z\d{2}|\d{3})$/i;

// File-host pages: the link opens a page that hands over one file.
const FILE_HOSTS = [
  [/(^|\.)mediafire\.com$/, /^\/(file|file_premium|download)\//],
  [/(^|\.)mega\.(nz|io)$/, /^\/(file|folder)\/|^\/#!?/],
  [/^drive\.google\.com$/, /^\/(file\/d\/|uc\b|open\b)/],
  [/^drive\.usercontent\.google\.com$/, /^\/download/],
  [/(^|\.)dropbox\.com$/, /^\/(s|scl|sh)\//],
  [/^1drv\.ms$/, /./],
  [/(^|\.)pixeldrain\.com$/, /^\/(u|l)\//],
  [/(^|\.)gofile\.io$/, /^\/d\//],
  [/(^|\.)wetransfer\.com$/, /^\/downloads\//],
  [/^we\.tl$/, /./],
  [/(^|\.)sendspace\.com$/, /^\/file\//],
  [/(^|\.)4shared\.com$/, /^\/(file|rar|zip|video|mp3)\//],
  [/(^|\.)(1fichier\.com)$/, /^\/\?/],
  [/(^|\.)(uptobox\.com|krakenfiles\.com|qiwi\.gg|buzzheavier\.com)$/, /^\/.+/],
];

// Video pages the app reads (yt-dlp): watch pages, shorts, reels and posts, not home or search pages.
const VIDEO_PAGES = [
  [/(^|\.)youtube\.com$/, /^\/(watch|shorts\/|live\/|embed\/|playlist)/],
  [/^youtu\.be$/, /^\/[\w-]{6,}/],
  [/(^|\.)vimeo\.com$/, /^\/\d+/],
  [/(^|\.)dailymotion\.com$/, /^\/video\//],
  [/^dai\.ly$/, /^\/\w+/],
  [/(^|\.)tiktok\.com$/, /\/video\/\d+|^\/t\/|^\/@[^/]+\/video\//],
  [/^vm\.tiktok\.com$/, /^\/\w+/],
  [/(^|\.)instagram\.com$/, /^\/(p|reel|reels|tv)\/[\w-]+/],
  [/(^|\.)facebook\.com$/, /\/videos\/|^\/watch\b|^\/reel\/|^\/share\/(v|r)\//],
  [/^fb\.watch$/, /^\/\w+/],
  [/^(www\.)?(x|twitter)\.com$/, /^\/[^/]+\/status\/\d+/],
  [/(^|\.)twitch\.tv$/, /^\/(videos\/\d+|[^/]+\/clip\/)|^\/\w+\/v\//],
  [/^clips\.twitch\.tv$/, /^\/\w+/],
  [/(^|\.)soundcloud\.com$/, /^\/[^/]+\/[^/]+/],
  [/(^|\.)reddit\.com$/, /\/comments\//],
  [/^v\.redd\.it$/, /^\/\w+/],
  [/(^|\.)vk\.com$/, /^\/(video|clip)-?\d+/],
  [/(^|\.)ok\.ru$/, /^\/video\/\d+/],
  [/(^|\.)bilibili\.com$/, /^\/video\//],
  [/(^|\.)rumble\.com$/, /^\/v\w+/],
  [/(^|\.)streamable\.com$/, /^\/\w+/],
  [/(^|\.)pinterest\.[a-z.]+$/, /^\/pin\/\d+/],
  [/(^|\.)linkedin\.com$/, /^\/(posts|feed\/update)\//],
];

const matches = (list, host, p) => list.some(([h, r]) => h.test(host) && r.test(p));

// What a copied text is: { url, kind: 'file' | 'video', name } for a download link, otherwise null.
// Only a lone link counts: a sentence that happens to contain a link is ordinary text.
function classify(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  if (!t || t.length > 2048 || /\s/.test(t) || !/^https?:\/\//i.test(t)) return null;
  let u;
  try { u = new URL(t); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  // Links to this PC or the local network are the user's own tools, never offered.
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return null;
  const p = u.pathname || '/';
  if (matches(VIDEO_PAGES, host, p)) return { url: u.href, kind: 'video', name: '' };
  let base = '';
  try { base = decodeURIComponent(path.posix.basename(p)); } catch { base = path.posix.basename(p); }
  const ext = (base.match(/\.([a-z0-9]{1,6})$/i) || [])[1];
  if (base && ((ext && FILE_EXT.has(ext.toLowerCase())) || SPLIT_PART.test(base))) return { url: u.href, kind: 'file', name: base };
  if (matches(FILE_HOSTS, host, p)) return { url: u.href, kind: 'file', name: '' };
  return null;
}

function createClipWatch({ clipboard, BrowserWindow, screen, getSettings, getLang, icon, onDownload, log }) {
  const seen = new Set();
  let last = null;
  let timer = null;
  let popup = null; // { win, item }

  const remember = (url) => {
    seen.add(url);
    if (seen.size > 300) seen.delete(seen.values().next().value);
  };
  // Electron 45 gives the clipboard text as a promise (older versions: a string); both are read the same way.
  const read = async () => { try { const t = await clipboard.readText(); return typeof t === 'string' ? t : ''; } catch { return ''; } };
  let busy = false;

  function close() {
    if (popup && !popup.win.isDestroyed()) popup.win.destroy();
    popup = null;
  }

  function show(item) {
    close();
    const W = 380, H = 132;
    const area = screen.getPrimaryDisplay().workArea;
    const win = new BrowserWindow({
      width: W, height: H, x: area.x + area.width - W - 16, y: area.y + area.height - H - 16,
      frame: false, resizable: false, movable: true, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, focusable: true, show: false, backgroundColor: '#17181b', icon,
      title: 'K Downloader',
      webPreferences: { preload: path.join(__dirname, 'clip-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    win.setAlwaysOnTop(true, 'pop-up-menu');
    win.loadFile(path.join(__dirname, 'ui', 'clip.html'));
    // Shown without taking focus: typing in the browser goes on undisturbed.
    win.once('ready-to-show', () => { if (!win.isDestroyed()) win.showInactive(); });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.on('closed', () => { if (popup && popup.win === win) popup = null; });
    popup = { win, item };
  }

  async function tick() {
    if (busy) return;
    busy = true;
    let text;
    try { text = await read(); } finally { busy = false; }
    if (text === last) return;
    last = text;
    if (getSettings().clipWatch === false) return;
    const item = classify(text);
    if (!item || seen.has(item.url)) return;
    remember(item.url);
    if (log) log(`clipboard link: ${item.kind}`);
    show(item);
  }

  return {
    classify,
    start() {
      if (timer) return;
      // Whatever is on the clipboard when the app starts was copied before: not a new link.
      timer = setInterval(() => { tick().catch(() => {}); }, 1000);
      busy = true;
      read().then((t) => { last = t; const first = classify(t); if (first) remember(first.url); }).finally(() => { busy = false; });
    },
    stop() { if (timer) clearInterval(timer); timer = null; close(); },
    // Text the app itself puts on the clipboard (Copy buttons) is never offered back.
    ignore(text) { const c = classify(text); if (c) remember(c.url); last = text; },
    // From the popup.
    init: (sender) => (popup && !popup.win.isDestroyed() && popup.win.webContents === sender ? { ...popup.item, lang: getLang() } : null),
    answer(sender, yes) {
      if (!popup || popup.win.isDestroyed() || popup.win.webContents !== sender) return;
      const { item } = popup;
      close();
      if (yes) onDownload(item);
    },
  };
}

module.exports = { classify, createClipWatch };
