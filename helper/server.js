'use strict';
// K Downloader (Kareem Downloader Tool) local helper. Listens on 127.0.0.1 only and drives yt-dlp + ffmpeg
// for the userscript. No dependencies, no telemetry, no remote config.

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const net = require('net');
const dns = require('dns');
const { pipeline } = require('stream/promises');
const images = require('./images.js');
const videos = require('./videos.js');
const translate = require('./translate.js');
const rules = require('./rules.js');
const { cleanFileName, cleanFolderPath: safeFolder, cleanFolderName: safeFolder1, decodeName, classifyError } = rules;
// Batch patterns, the site grabber and archive extraction load on first use, so the helper starts without them.
const mod = (name) => require(`./${name}.js`);

const VERSION = '3.7.0';
const HOST = '127.0.0.1';
const PORT = Number(process.env.KD_PORT) || 17653;
const ROOT = path.resolve(__dirname, '..');
const BIN = path.join(ROOT, 'bin');
// Outside the program folder, so cookies and the pairing code never travel with a shared or cloud-synced copy.
const LEGACY_DATA = path.join(ROOT, 'data');
const DATA = process.env.KD_DATA || path.join(process.env.LOCALAPPDATA || os.homedir(), 'K Downloader');
// The app passes its settings in the environment. A helper started by Claude Code's MCP server gets none, and used to
// ignore the user's choices (no Save-as window, partials on C:); it reads the app's settings file instead.
const APP_SETTINGS = (() => {
  if (process.env.KD_DATA) return {};
  try { return JSON.parse(fs.readFileSync(path.join(DATA, 'settings.json'), 'utf8').replace(/^﻿/, '')) || {}; } catch { return {}; }
})();
const setting = (env, key) => (process.env[env] !== undefined ? process.env[env] : APP_SETTINGS[key] === undefined || APP_SETTINGS[key] === null ? undefined : String(APP_SETTINGS[key]));
// Big, replaceable things (partial downloads, speech models, the GPU engine) can live on another drive.
const CACHE = setting('KD_CACHE', 'cache') || DATA;
const TMP = path.join(CACHE, 'tmp');
const OUT = setting('KD_OUT', 'out') || path.join(os.homedir(), 'Downloads', 'K Downloader');
// Optional root of project folders. While a project is active, downloads land inside it instead of OUT.
const PROJECTS = setting('KD_PROJECTS', 'projects') || '';
const PROJECT_FILE = path.join(DATA, 'project.json');
const BUCKETS = { brief: '01 Brief', references: '02 References', footage: '03 Footage', photos: '04 Photos', exports: '05 Exports' };
const QUEUE_FILE = path.join(DATA, 'queue.json');
const QUEUE_BEFORE = path.join(DATA, 'queue.last-good.json'); // the save before the newest one
// The download queue, like a download manager's: how many run at once, the speed limit (KB/s, 0 = none), whether
// the queue of "download later" items is running, and a save folder per category. Changed live by the app.
const QUEUE_CONFIG_FILE = path.join(DATA, 'queue-config.json');
const CATEGORIES = ['video', 'music', 'programs', 'compressed', 'documents', 'other'];
const queueCfg = (() => {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(QUEUE_CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')) || {}; } catch { /* first run */ }
  const cfg = { maxParallel: 3, speedLimit: 0, running: false, categories: {}, finishedAt: 0, proxy: '' };
  if (validProxy(saved.proxy)) cfg.proxy = saved.proxy;
  if (Number.isInteger(saved.maxParallel) && saved.maxParallel >= 1 && saved.maxParallel <= 8) cfg.maxParallel = saved.maxParallel;
  if (Number.isFinite(saved.speedLimit) && saved.speedLimit >= 0) cfg.speedLimit = Math.floor(saved.speedLimit);
  cfg.running = saved.running === true;
  if (saved.categories && typeof saved.categories === 'object') for (const c of CATEGORIES) if (typeof saved.categories[c] === 'string' && path.isAbsolute(saved.categories[c])) cfg.categories[c] = saved.categories[c];
  // Named queues like IDM's. The main queue is this object itself (id "main"); the others live in cfg.queues.
  cfg.name = typeof saved.name === 'string' && saved.name.trim() ? saved.name.trim().slice(0, 60) : '';
  cfg.schedule = cleanSchedule(saved.schedule);
  cfg.queues = (Array.isArray(saved.queues) ? saved.queues : []).filter((q) => q && typeof q.id === 'string' && /^q[a-z0-9]{6,12}$/.test(q.id) && typeof q.name === 'string').slice(0, 30).map((q) => ({
    id: q.id, name: q.name.trim().slice(0, 60) || 'Queue', maxParallel: Number.isInteger(q.maxParallel) && q.maxParallel >= 1 && q.maxParallel <= 8 ? q.maxParallel : 2,
    running: q.running === true, finishedAt: 0, schedule: cleanSchedule(q.schedule),
  }));
  cfg.speedRules = cleanSpeedRules(saved.speedRules);
  cfg.gaming = cleanGaming(saved.gaming);
  cfg.scanAfter = saved.scanAfter !== false;
  cfg.extract = cleanExtract(saved.extract);
  // Connections for one file, like IDM's "Max. connections number".
  cfg.connections = Number.isInteger(saved.connections) && saved.connections >= 1 && saved.connections <= 16 ? saved.connections : 16;
  // Test .zip/.rar/.7z files after they are downloaded (3.16).
  cfg.archiveTest = saved.archiveTest !== false;
  // The last report of each queue (3.16): what finished, what failed, free space.
  cfg.report = cleanReport(saved.report);
  (Array.isArray(saved.queues) ? saved.queues : []).forEach((s) => { const q = s && cfg.queues.find((x) => x.id === s.id); if (q) q.report = cleanReport(s.report); });
  return cfg;
})();
// A queue report as saved by this helper; anything else is dropped.
function cleanReport(r) {
  if (!r || typeof r !== 'object' || !Number.isFinite(r.at)) return null;
  const arr = (x) => (Array.isArray(x) ? x.slice(0, 1000) : []);
  return { queue: String(r.queue || ''), name: String(r.name || ''), at: r.at, done: arr(r.done), failed: arr(r.failed), drives: arr(r.drives) };
}
// Weekdays 0..6 (0 = Sunday), each once, in order. Empty = every day.
function cleanDays(x) { return [...new Set((Array.isArray(x) ? x : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(); }
function isClock(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
// Speed by time of day: from–to (may cross midnight), a limit in KB/s (0 = no limit then), on some weekdays or all.
function cleanSpeedRules(x) {
  return (Array.isArray(x) ? x : []).filter((r) => r && isClock(r.from) && isClock(r.to) && r.from !== r.to).slice(0, 20)
    .map((r) => ({ from: r.from, to: r.to, limit: Number.isFinite(r.limit) && r.limit >= 0 && r.limit <= 10 ** 7 ? Math.floor(r.limit) : 0, days: cleanDays(r.days) }));
}
// Gaming mode: while the app reports a fullscreen game, downloads slow to limit, or pause.
function cleanGaming(x) {
  const o = x && typeof x === 'object' ? x : {};
  return { on: o.on === true, limit: Number.isFinite(o.limit) && o.limit >= 0 && o.limit <= 10 ** 7 ? Math.floor(o.limit) : 0, pause: o.pause === true };
}
// Auto-extract per category ("archives" is the UI's word for the compressed category).
function cleanExtract(x) {
  const o = x && typeof x === 'object' ? x : {};
  const cats = {};
  for (const c of [...CATEGORIES, 'archives']) if (o.cats && typeof o.cats[c] === 'boolean') cats[c] = o.cats[c];
  return { cats, deleteAfter: o.deleteAfter === true };
}
// A proxy for downloads (empty = none): http://, https:// or socks5:// with a host and port, nothing else.
function validProxy(p) { return typeof p === 'string' && p.length < 300 && /^(https?|socks5h?):\/\/([^\s:@/]+(:[^\s@/]*)?@)?[\w.-]+:\d{2,5}\/?$/i.test(p); }
// A queue's schedule: start at time on the chosen weekdays (0 = Sunday; none = every day); when it is done:
// nothing, sleep or shutdown (the app acts on it).
function cleanSchedule(x) {
  const o = x && typeof x === 'object' ? x : {};
  return { on: o.on === true, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(o.time) ? o.time : '02:00', after: ['nothing', 'sleep', 'shutdown'].includes(o.after) ? o.after : 'nothing', days: cleanDays(o.days) };
}
const queueOf = (id) => (!id || id === 'main' ? queueCfg : queueCfg.queues.find((q) => q.id === id) || queueCfg);
const qid = (q) => (q === queueCfg ? 'main' : q.id);
const allQueues = () => [queueCfg, ...queueCfg.queues];
const saveQueueCfg = () => { try { fs.writeFileSync(QUEUE_CONFIG_FILE, JSON.stringify({ ...queueCfg, startedSome: undefined, run: undefined, queues: queueCfg.queues.map((q) => ({ ...q, startedSome: undefined, run: undefined })) }, null, 2)); } catch { /* disk */ } };
const CATEGORY_EXT = {
  video: 'mp4 mkv avi mov wmv flv webm m4v ts m2ts mpg mpeg 3gp mxf',
  music: 'mp3 m4a aac flac wav ogg opus wma aiff',
  programs: 'exe msi msix appx apk xapk dmg pkg deb rpm',
  compressed: 'rar zip 7z tar gz tgz bz2 xz zst iso img cab',
  documents: 'pdf doc docx xls xlsx ppt pptx txt rtf odt ods epub csv psd ai indd',
};
// A file's category from its name (or the job's kind): Video, Music, Programs, Compressed, Documents, Other.
function categoryOf(name, kind) {
  if (kind && kind !== 'file') return ['audio'].includes(kind) ? 'music' : ['video', 'cut'].includes(kind) || !kind ? 'video' : 'other';
  const n = String(name || '').toLowerCase();
  if (/\.(r\d{2}|z\d{2}|\d{3})$|\.part\d+\.rar$/.test(n)) return 'compressed';
  const ext = (n.match(/\.([a-z0-9]{1,5})$/) || [])[1];
  for (const c of Object.keys(CATEGORY_EXT)) if (ext && CATEGORY_EXT[c].split(' ').includes(ext)) return c;
  return 'other';
}
const SOURCES_FILE = path.join(DATA, 'sources.json');
// Social-format presets: the picture is scaled to cover the frame and centre-cropped, as H.264 for upload.
const PRESETS = {
  reel: { w: 1080, h: 1920, label: 'Reel 9:16' },
  story: { w: 1080, h: 1920, label: 'Story 9:16' },
  square: { w: 1080, h: 1080, label: 'Square 1:1' },
  portrait: { w: 1080, h: 1350, label: 'Portrait 4:5' },
  landscape: { w: 1920, h: 1080, label: 'Landscape 16:9' },
};
const YTDLP = path.join(BIN, 'yt-dlp.exe');
const FFMPEG = path.join(BIN, 'ffmpeg.exe');
const FFPROBE = path.join(BIN, 'ffprobe.exe');
const ARIA2 = path.join(BIN, 'aria2c.exe');
const WHISPER = path.join(BIN, 'whisper', 'whisper-cli.exe');
// The CUDA build of whisper.cpp is an optional 650 MB download; it runs several times faster on an NVIDIA card.
const WHISPER_CUDA_DIR = path.join(CACHE, 'whisper-cuda');
const WHISPER_CUDA = path.join(WHISPER_CUDA_DIR, 'whisper-cli.exe');
const WHISPER_CUDA_URL = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-win-cuda-12.4.0-x64.zip';
const TRANSLATE_LANGS = Object.keys(translate.LANGS);
const MODELS = path.join(CACHE, 'models');
// Speech-to-text models, fetched on first use. Turbo understands Arabic far better; small is for quick drafts.
const WHISPER_MODELS = {
  turbo: { file: 'ggml-large-v3-turbo-q5_0.bin', size: 574041195, name: 'Large v3 turbo' },
  small: { file: 'ggml-small.bin', size: 487601967, name: 'Small' },
};
const WHISPER_LANGS = ['auto', 'ar', 'en', 'fr', 'de', 'es', 'it', 'tr', 'ru', 'hi', 'ur', 'fa', 'id', 'pt', 'zh', 'ja', 'ko'];
// Partial plain-file downloads live here between runs, so a cancelled or interrupted one resumes.
const FILES = path.join(CACHE, 'files');
// Where an unfinished download is written. 'beside' (default): a hidden ".kd-partial" folder inside the folder the
// file is saved to, so it fills the drive the user chose (not C:) and needs no copy across drives at the end.
// 'cache': the cache folder, as before 3.13.
const PARTIALS = setting('KD_PARTIALS', 'partials') === 'cache' ? 'cache' : 'beside';
// Ask where to save each download started from the browser, like a download manager's "Save as" window.
const ASK_WHERE = process.env.KD_ASK !== undefined ? process.env.KD_ASK === '1' : APP_SETTINGS.askWhere === true;
// Unfinished downloads that are not resumed are deleted after this many days (0 = keep until deleted by hand).
const KEEP_RAW = setting('KD_KEEP_DAYS', 'keepDays');
const KEEP_DAYS = [0, 1, 3, 7, 30].includes(Number(KEEP_RAW)) && KEEP_RAW !== undefined && KEEP_RAW !== '' ? Number(KEEP_RAW) : 3;
const UNFINISHED_FILE = path.join(DATA, 'unfinished.json');
const GB = 1024 ** 3;
const MIN_FREE = 512 * 1024 ** 2; // kept free on top of the file itself
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const HISTORY_FILE = path.join(DATA, 'history.json');
const ENGINE_FILE = path.join(DATA, 'engine.json');
const KEYS_FILE = path.join(DATA, 'keys.json');
// Site logins (HTTP auth), passwords encrypted with DPAPI (3.16).
const logins = require('./logins.js').create(path.join(DATA, 'logins.json'));
const mask = (text) => logins.mask(text);
// One JSON line per Defender scan, for K Guard to read.
const SCANS_LOG = path.join(DATA, 'scans.log');
const MPCMDRUN = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
const NODE_RUNTIME = fs.existsSync(path.join(BIN, 'node.exe')) ? path.join(BIN, 'node.exe') : process.execPath;
const COOKIES = path.join(DATA, 'cookies.txt');
// Cookies from the app's built-in browser, kept only while the helper runs.
const BROWSER_COOKIES = path.join(TMP, 'browser-cookies.txt');
const cookieState = { count: 0, hosts: [], at: 0 };
const TOKEN_FILE = path.join(DATA, 'pairing-code.txt');
const USERSCRIPT = path.join(ROOT, 'kareem-downloader.user.js');
const USERSCRIPT_PATH = '/kareem-downloader.user.js';

const MAX_KEPT_JOBS = 50;
const MAX_HISTORY = 1000;
const MAX_PLAYLIST = 300;
const MAX_BODY = 64 * 1024;
// A batch (a pattern, or the links chosen from a site) makes at most this many downloads.
const MAX_BATCH = 1000;
// The site grabber reads pages like a browser, but only so much of each and through so many redirects.
const MAX_PAGE = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const MAX_HEIGHT = 2160;
const INFO_TTL = 5 * 60 * 1000;
// Sites change often enough that a day-old engine can already be broken.
const ENGINE_CHECK_EVERY = 24 * 60 * 60 * 1000;
// OrangeMonkey aborts any request after 60s, so the helper has to answer before that.
const INFO_TIMEOUT = 55 * 1000;

const AUDIO = {
  'mp3-320': { tag: ' 320k', args: ['-x', '--audio-format', 'mp3', '--audio-quality', '320K', '--embed-thumbnail', '--convert-thumbnails', 'jpg'] },
  'mp3-192': { tag: ' 192k', args: ['-x', '--audio-format', 'mp3', '--audio-quality', '192K', '--embed-thumbnail', '--convert-thumbnails', 'jpg'] },
  'm4a': { args: ['-x', '--audio-format', 'm4a', '--embed-thumbnail', '--convert-thumbnails', 'jpg'], format: 'ba[ext=m4a]/ba/b' },
  'wav': { args: ['-x', '--audio-format', 'wav'] },
};

// Moves data left in the program folder by older versions. The originals go, so they stop syncing.
function migrateLegacyData() {
  if (process.env.KD_DATA || !fs.existsSync(LEGACY_DATA)) return;
  for (const name of ['pairing-code.txt', 'history.json', 'cookies.txt']) {
    const from = path.join(LEGACY_DATA, name);
    if (!fs.existsSync(from)) continue;
    const to = path.join(DATA, name);
    if (!fs.existsSync(to)) fs.copyFileSync(from, to);
    fs.rmSync(from);
  }
  fs.rmSync(LEGACY_DATA, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
}

// Editing formats beyond H.264: intra-frame codecs that scrub smoothly on a timeline, at the cost of size.
const PRO_FORMATS = {
  prores: { suffix: 'ProRes', pixels: 'yuv422p10le', args: ['-c:v', 'prores_ks', '-profile:v', '2', '-vendor', 'apl0'] },
  dnxhr: { suffix: 'DNxHR', pixels: 'yuv422p', args: ['-c:v', 'dnxhd', '-profile:v', 'dnxhr_hq'] },
};
const EDIT_FORMATS = ['h264', ...Object.keys(PRO_FORMATS)];

fs.mkdirSync(DATA, { recursive: true });
migrateLegacyData();
// Jobs don't survive a restart, so anything here is left over from a crash or a power cut.
// A tool of the helper that stopped may still hold the folder: what cannot go now goes at the next start.
try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch (e) { console.log(`temp folder still in use: ${e.code}`); }
fs.mkdirSync(TMP, { recursive: true });

function loadToken() {
  try {
    const saved = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
    if (/^[a-f0-9]{32}$/.test(saved)) return { token: saved, created: false };
  } catch { /* first run */ }
  const token = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(TOKEN_FILE, token + os.EOL);
  return { token, created: true };
}
const { token: TOKEN } = loadToken();

function baseArgs() {
  const args = [
    '--ignore-config', '--no-plugin-dirs', '--no-playlist', '--no-warnings', '--no-colors',
    '--encoding', 'utf-8',
    // Trust the Windows certificate store, not only the bundled list: antivirus HTTPS scanning (Avast, Kaspersky,
    // ESET) signs every site with its own root, which lives in the store and nowhere else.
    '--compat-options', 'no-certifi',
    '--ffmpeg-location', BIN,
    '--js-runtimes', `node:${NODE_RUNTIME}`,
    ...(queueCfg.proxy ? ['--proxy', queueCfg.proxy] : []),
  ];
  // The browser's logins win over a hand-made cookies.txt.
  if (cookieState.count && fs.existsSync(BROWSER_COOKIES)) args.push('--cookies', BROWSER_COOKIES);
  else if (fs.existsSync(COOKIES)) args.push('--cookies', COOKIES);
  return args;
}

// Started by the sign-in task, the process can arrive without a usable TEMP and with System32 as its folder;
// yt-dlp then tries to write its temp files there and fails with "Permission denied". Every tool gets our own
// temp folder and starts inside it.
function childEnv() {
  fs.mkdirSync(TMP, { recursive: true });
  return { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8', TEMP: TMP, TMP, TMPDIR: TMP };
}

// Maps raw yt-dlp errors to a stable code the script can show in plain words.
// The order matters: "Requested format is not available" is an engine problem, not a missing video.
function lastErrorLine(text) {
  const lines = String(text || '').split(/\r?\n/).filter(Boolean);
  const err = lines.reverse().find((l) => l.startsWith('ERROR')) || lines[0] || '';
  return err.replace(/^ERROR:\s*/, '').slice(0, 300);
}

/* ---------- video info ---------- */

const infoCache = new Map();

function runInfo(url, extra = []) {
  return new Promise((resolve, reject) => {
    const proc = spawn(YTDLP, [...baseArgs(), ...extra, '-J', '--', url], { windowsHide: true, env: childEnv(), cwd: TMP });
    const out = [];
    let err = '';
    const timer = setTimeout(() => {
      killTree(proc);
      reject(Object.assign(new Error('timed out'), { code: 'network' }));
    }, INFO_TIMEOUT);
    proc.stdout.on('data', (d) => out.push(d));
    proc.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    proc.on('error', (e) => {
      clearTimeout(timer);
      reject(Object.assign(e, { code: 'engine' }));
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        return reject(Object.assign(new Error(lastErrorLine(err) || 'yt-dlp failed'), { code: classifyError(err) }));
      }
      try {
        resolve(JSON.parse(Buffer.concat(out).toString('utf8')));
      } catch (e) {
        reject(Object.assign(e, { code: 'engine' }));
      }
    });
  });
}

const formatSize = (f, duration) =>
  f.filesize || f.filesize_approx || (f.tbr && duration ? Math.round((f.tbr * 1000 / 8) * duration) : 0);

// YouTube offers auto-translated captions in over 100 languages, so only the original track plus Arabic and English are listed.
function listSubtitles(raw) {
  const subs = [];
  const seen = new Set();
  for (const [lang, tracks] of Object.entries(raw.subtitles || {})) {
    if (lang === 'live_chat' || !tracks.length) continue;
    subs.push({ lang, name: tracks[0].name || lang, auto: false });
    seen.add(lang);
  }
  for (const [lang, tracks] of Object.entries(raw.automatic_captions || {})) {
    if (seen.has(lang) || !tracks.length) continue;
    if (!/[?&]tlang=/.test(tracks[0].url || '') || lang === 'ar' || lang === 'en') {
      subs.push({ lang, name: tracks[0].name || lang, auto: true });
    }
  }
  return subs;
}

function summarize(raw) {
  const formats = raw.formats || [];
  const duration = raw.duration || 0;
  const isVideo = (f) => f.vcodec && f.vcodec !== 'none' && (f.height || f.width);
  const isAudioOnly = (f) => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none');

  const audioOnly = formats.filter(isAudioOnly);
  const bestAudio = audioOnly.reduce((a, b) => ((b.abr || b.tbr || 0) > (a?.abr || a?.tbr || 0) ? b : a), null);
  const audioSize = bestAudio ? formatSize(bestAudio, duration) : 0;

  // Quality is the shorter side, so a vertical 1080x1920 Short counts as 1080p.
  // The score mirrors the -S order in buildArgs, so the size shown matches the file that gets downloaded.
  const score = (f, q) => [
    f.fps || 0,
    String(f.vcodec).startsWith(q > 1080 ? 'vp' : 'avc') ? 1 : 0,
    /^https?$/.test(f.protocol || '') ? 1 : 0,
    formatSize(f, duration),
  ];
  const beats = (a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
    return false;
  };
  const byQuality = new Map();
  for (const f of formats.filter(isVideo)) {
    const q = Math.min(f.width || f.height, f.height || f.width);
    if (!q || q > MAX_HEIGHT) continue;
    const s = score(f, q);
    const cur = byQuality.get(q);
    if (!cur || beats(s, cur.score)) {
      const hasAudio = f.acodec && f.acodec !== 'none';
      const long = Math.max(f.width || 0, f.height || 0);
      byQuality.set(q, { height: q, long, fps: f.fps || 0, size: formatSize(f, duration), hasAudio, score: s });
    }
  }
  const video = [...byQuality.values()]
    .sort((a, b) => b.height - a.height)
    .map((v) => ({
      height: v.height,
      long: v.long,
      fps: v.fps ? Math.round(v.fps) : 0,
      size: v.size ? v.size + (v.hasAudio ? 0 : audioSize) : 0,
    }));

  const hasAudio = audioOnly.length > 0 || formats.some((f) => f.acodec && f.acodec !== 'none');
  return {
    id: raw.id,
    title: raw.title || raw.id || '',
    uploader: raw.uploader || raw.channel || '',
    duration,
    thumbnail: raw.thumbnail || '',
    site: raw.extractor_key || raw.extractor || '',
    url: raw.webpage_url || '',
    isLive: raw.is_live === true,
    video,
    audio: hasAudio ? { bitrate: bestAudio ? Math.round(bestAudio.abr || bestAudio.tbr || 0) : 0, size: audioSize } : null,
    subtitles: listSubtitles(raw),
    hasThumbnail: Boolean(raw.thumbnail || (raw.thumbnails || []).length),
  };
}

async function getInfo(url) {
  const hit = infoCache.get(url);
  if (hit && Date.now() - hit.at < INFO_TTL) return hit.info;
  const info = summarize(await runInfo(url));
  infoCache.set(url, { at: Date.now(), info });
  if (infoCache.size > 100) infoCache.delete(infoCache.keys().next().value);
  return info;
}

// A playlist, or a channel's videos tab (newest first). "after" (YYYYMMDD) needs each video's date, so that mode
// reads the entries fully and stops at the first one that is too old.
async function getPlaylist(url, { limit = MAX_PLAYLIST, after = '' } = {}) {
  const end = Math.min(Math.max(Number(limit) || MAX_PLAYLIST, 1), MAX_PLAYLIST);
  const args = ['--yes-playlist', '--playlist-end', String(end)];
  if (/^\d{8}$/.test(after)) args.push('--dateafter', after, '--break-on-reject', '--ignore-no-formats-error');
  else args.push('--flat-playlist');
  const raw = await runInfo(url, args);
  const entries = (raw.entries || [])
    .filter((e) => e && e.id && (e.url || e.webpage_url) && !/^\[(private|deleted)/i.test(e.title || ''))
    .map((e) => ({ id: e.id, title: e.title || e.id, url: e.webpage_url || e.url, duration: e.duration || 0, date: e.upload_date || '' }));
  return { id: raw.id, title: raw.title || raw.id || '', uploader: raw.uploader || raw.channel || '', entries, limit: end };
}

/* ---------- history ---------- */

function loadHistory() {
  try {
    const list = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    // A damaged entry is left out, not a crash at every start.
    return (Array.isArray(list) ? list : []).filter((h) => h && typeof h === 'object' && (h.kind === 'report' ? h.report && typeof h.report === 'object' : typeof h.file === 'string'));
  } catch {
    return [];
  }
}
const history = loadHistory();

// requires: the whole new content of one of the helper's own lists.
// ensures:  never throws (a finished download must not fail because a virus scanner had a list open) and never waits (a
//           helper that waits answers nobody); the file is replaced whole. false = not saved: the caller tries again.
function replaceFile(file, text) {
  try { fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); return true; } catch { return false; }
}
const SAVE_AGAIN = 500;
let historyTimer = 0;
// ensures: the newest history is on disk at once, or within half a second after another program lets go of the file.
function saveHistory() {
  // A move in progress is not saved: after a restart it is simply not running any more.
  const ok = replaceFile(HISTORY_FILE, JSON.stringify(history.map((h) => (h.moving ? { ...h, moving: undefined } : h))));
  if (!ok && !historyTimer) historyTimer = setTimeout(() => { historyTimer = 0; saveHistory(); }, SAVE_AGAIN);
}
// A queue report in the history list (3.16): no file, kind 'report'.
const isReport = (h) => h && h.kind === 'report';
function addReportToHistory(report) {
  history.unshift({ id: crypto.randomBytes(6).toString('hex'), kind: 'report', title: `Queue report: ${report.name}`, label: 'Queue report', file: '', size: 0, at: report.at, report });
  history.length = Math.min(history.length, MAX_HISTORY);
  saveHistory();
}

function addHistory(job) {
  if (!job.file || !fs.existsSync(job.file)) return;
  const old = history.findIndex((h) => !isReport(h) && h.file === job.file);
  if (old >= 0) history.splice(old, 1);
  history.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    videoId: job.videoId, key: job.key, url: job.url, title: job.title, label: job.label,
    file: job.file, size: fs.statSync(job.file).size, at: Date.now(),
    ...(job.archive ? { archive: job.archive } : {}),
    // What "Download again" needs, should the file turn out damaged.
    ...(job.option.kind === 'file' ? { source: { name: job.option.name || '', referer: job.option.referer || '' } } : {}),
  });
  history.length = Math.min(history.length, MAX_HISTORY);
  saveHistory();
}

/* ---------- notices: what the user must hear, kept until the app has shown it ---------- */
const NOTICES_FILE = path.join(DATA, 'notices.json');
const notices = (() => {
  try { const l = JSON.parse(fs.readFileSync(NOTICES_FILE, 'utf8')); return (Array.isArray(l) ? l : []).filter((n) => n && /^[a-f0-9]{12}$/.test(String(n.id)) && ['archive', 'queue'].includes(n.kind)); } catch { return []; }
})();
let noticesTimer = 0;
function saveNotices() {
  if (!replaceFile(NOTICES_FILE, JSON.stringify(notices)) && !noticesTimer) noticesTimer = setTimeout(() => { noticesTimer = 0; saveNotices(); }, SAVE_AGAIN);
}
function addNotice(n) {
  dropNotices((x) => x.kind === n.kind && x.file === n.file);
  notices.push({ id: crypto.randomBytes(6).toString('hex'), at: Date.now(), ...n });
  if (notices.length > 50) notices.splice(0, notices.length - 50);
  saveNotices();
}
function dropNotices(test) {
  let n = 0;
  for (let i = notices.length - 1; i >= 0; i--) if (test(notices[i])) { notices.splice(i, 1); n += 1; }
  if (n) saveNotices();
  return n;
}

function findDownloaded(videoId, key) {
  if (!videoId || !key) return null;
  return history.find((h) => !isReport(h) && h.file && h.videoId === videoId && h.key === key && fs.existsSync(h.file)) || null;
}

const doneKeys = (videoId) =>
  history.filter((h) => !isReport(h) && h.file && h.videoId === videoId && fs.existsSync(h.file)).map((h) => h.key);

/* ---------- download jobs ---------- */

const jobs = new Map();

/* ---------- projects: where downloads land ---------- */

function listProjects() {
  if (!PROJECTS || !fs.existsSync(PROJECTS)) return [];
  return fs.readdirSync(PROJECTS, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort();
}
function currentProject() {
  try {
    const p = JSON.parse(fs.readFileSync(PROJECT_FILE, 'utf8'));
    if (p && p.name && PROJECTS && fs.existsSync(path.join(PROJECTS, p.name))) return { name: p.name, path: path.join(PROJECTS, p.name) };
  } catch { /* none */ }
  return null;
}
// Picks (or creates) a project; an empty name goes back to the Downloads folder.
function useProject(name) {
  const clean = safeFolder1(name);
  if (!clean) { fs.rmSync(PROJECT_FILE, { force: true }); return null; }
  if (!PROJECTS) throw Object.assign(new Error('No projects folder is set. Choose one in Settings first.'), { http: 400 });
  const dir = path.join(PROJECTS, clean);
  for (const b of Object.values(BUCKETS)) fs.mkdirSync(path.join(dir, b), { recursive: true });
  fs.writeFileSync(PROJECT_FILE, JSON.stringify({ name: clean, at: Date.now() }));
  return { name: clean, path: dir };
}
// The folder new downloads are relative to: the active project, otherwise OUT.
const baseDir = () => { const p = currentProject(); return p ? p.path : OUT; };
// Default subfolder for a kind of download: inside a project it is the bucket; otherwise the old flat layout.
function defaultFolder(bucket, sub) {
  const project = currentProject();
  if (project) return path.join(BUCKETS[bucket] || '', safeFolder1(sub) || '');
  const flat = { photos: 'Images', footage: 'Footage', references: 'Footage' }[bucket];
  return flat ? path.join(flat, safeFolder1(sub) || 'search') : (safeFolder1(sub) || '');
}

/* ---------- queue on disk: unfinished jobs come back after a restart ---------- */

let queueTimer = 0;
let queueOnDisk = '';
let queueSpoiled = false; // queue.json on the disk is damaged: it never becomes the last-good copy
// ensures: true = text is queue.json, on the disk itself (also after a power cut), and the save before it is the last-good
//          copy. false = not saved, the old file is still there or in the copy.
function replaceQueue(text) {
  if (text === queueOnDisk && fs.existsSync(QUEUE_FILE)) return true;
  try {
    const fd = fs.openSync(`${QUEUE_FILE}.tmp`, 'w');
    try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (!queueSpoiled && fs.existsSync(QUEUE_FILE)) fs.renameSync(QUEUE_FILE, QUEUE_BEFORE);
    fs.renameSync(`${QUEUE_FILE}.tmp`, QUEUE_FILE);
    queueOnDisk = text; queueSpoiled = false;
    return true;
  } catch { return false; }
}
// ensures: at most 300 ms after a change the queue is on disk, also while changes keep coming (the timer is not pushed
// back); queue.json is replaced whole, so a helper killed while writing leaves the last good one; a locked file is
// tried again until it is written; no cookies in it.
function saveQueue(delay = 300) {
  if (queueTimer) return;
  queueTimer = setTimeout(() => { queueTimer = 0; if (!writeQueue()) saveQueue(SAVE_AGAIN); }, delay);
}
function writeQueue() {
  const pending = [...jobs.values()].filter((j) => ['queued', 'running', 'asking', 'paused'].includes(j.status)).sort((a, b) => a.order - b.order).map((j) => ({
    id: j.id, url: j.url, title: j.title, option: rules.withoutSecrets(j.option), folder: j.folder, base: j.base, videoId: j.videoId, key: j.key, force: j.force, fallbackToFile: j.fallbackToFile, attempts: j.attempts || 0,
    paused: j.status === 'paused' || pausingNow(j), later: Boolean(j.later), limit: j.limit || 0, queuePaused: Boolean(j.queuePaused), size: j.size || 0, queue: j.queue || 'main',
    checksum: j.checksum || null, partUrl: j.partUrl || '', gamingPaused: Boolean(j.gamingPaused), mirrors: j.mirrors || [],
  }));
  return replaceQueue(JSON.stringify(pending));
}
// Reads the queue back. ensures: a damaged file is kept beside it under its own name, everything readable comes back
// (also from the last-good copy), and what could not be read is told to the user, never dropped in silence.
function readSavedQueue() {
  const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
  const text = read(QUEUE_FILE); const before = read(QUEUE_BEFORE);
  if (text === null) return { ...rules.recoverQueue(before === null ? '[]' : before), copy: '' }; // stopped between two renames
  const r = { ...rules.recoverQueue(text, before || ''), copy: '' };
  if (!r.damaged) return r;
  r.copy = path.join(DATA, `queue.damaged-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`);
  // Copied, not moved: the damaged file stays until the recovered list is on the disk.
  queueSpoiled = true;
  try { fs.copyFileSync(QUEUE_FILE, r.copy); } catch { r.copy = ''; }
  try { for (const n of fs.readdirSync(DATA).filter((x) => /^queue\.damaged-.*\.json$/.test(x)).sort().slice(0, -5)) fs.rmSync(path.join(DATA, n), { force: true }); } catch { /* keep them */ }
  // Finished after the copy was saved: it does not come back.
  let savedAt = 0; try { savedAt = fs.statSync(QUEUE_BEFORE).mtimeMs; } catch { /* no copy */ }
  r.list = r.list.filter((s) => !(s.fromCopy && history.some((h) => h.url === s.url && h.at >= savedAt - 5000)));
  return r;
}
function restoreQueue() {
  const saved = readSavedQueue();
  let restored = 0; let lost = saved.lost;
  for (const s of saved.list) {
    // A plain file's option also holds what only the app adds (the smaller copy, the conversion); others are checked again.
    let option = null;
    try { option = s.option.kind === 'file' ? { ...s.option, edit: EDIT_FORMATS.includes(s.option.edit) ? s.option.edit : undefined, finish: cleanFinish(s.option.finish) || undefined } : validOption(s.option); } catch { /* a damaged one is left out */ }
    if (!validUrl(s.url) || !option) { lost += 1; continue; }
    restored += 1;
    const job = createJob(s.url, s.title, option, { folder: s.folder, base: s.base, videoId: s.videoId, key: s.key, force: s.force, fallbackToFile: s.fallbackToFile, hold: true, id: s.id });
    job.attempts = Number(s.attempts) || 0;
    job.later = s.later === true;
    job.queue = qid(queueOf(s.queue));
    job.limit = Number(s.limit) > 0 ? Math.floor(Number(s.limit)) : 0;
    job.queuePaused = s.queuePaused === true;
    if (Number(s.size) > 0) job.size = Number(s.size);
    job.checksum = validChecksum(s.checksum);
    if (validUrl(s.partUrl)) job.partUrl = s.partUrl;
    job.mirrors = cleanMirrors(s.mirrors, job.url);
    job.extra = 'resumed after restart';
    // A paused file keeps its place and its parts; it is not also listed as an unfinished leftover.
    if (job.option.kind === 'file') {
      job.partialDir = partialDirOf(job); forgetUnfinished(job.partialDir);
      readSegments(job).then((seg) => { if (seg && job.status !== 'running') { job.total = seg.total; job.percent = Math.floor((seg.done / seg.total) * 100); } });
    }
    // Paused only for a game that is over now (the helper restarted): it goes on.
    job.status = s.paused && s.gamingPaused !== true ? 'paused' : 'queued';
  }
  pump();
  if (lost && !saved.copy) { // readable, but an entry in it is not a download
    saved.copy = path.join(DATA, `queue.damaged-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`);
    try { fs.copyFileSync(QUEUE_FILE, saved.copy); } catch { saved.copy = ''; }
  }
  if (saved.damaged || lost) {
    writeQueue(); // at once: a helper stopped now must not lose what was just recovered
    console.log(`queue: the list was damaged; ${restored} recovered, ${lost}${saved.more ? ' or more' : ''} not readable; copy: ${saved.copy || 'none'}`);
    if (lost || saved.more) addNotice({ kind: 'queue', read: restored, lost, more: saved.more, file: saved.copy });
  }
  return restored;
}

/* ---------- manifest: one sheet per folder for the editor ---------- */

function appendManifest(dir, rows) {
  if (!rows.length) return;
  const file = path.join(dir, 'manifest.csv');
  const cell = (v) => `"${String(v === undefined || v === null ? '' : v).replace(/"/g, '""')}"`;
  const header = 'file,title,author,license,source,seconds,width,height,kind\r\n';
  fs.mkdirSync(dir, { recursive: true });
  const exists = fs.existsSync(file);
  fs.appendFileSync(file, `${exists ? '' : '﻿' + header}${rows.map((r) => [r.file, r.title, r.author, r.license, r.source, r.seconds, r.width, r.height, r.kind].map(cell).join(',')).join('\r\n')}\r\n`);
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  // A plain fetch has no process tree; it only knows how to abort itself.
  if (!proc.pid) return proc.kill();
  spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
}

const needsFinishing = (option) => option.kind === 'video' && Boolean(option.edit || option.subs || option.preset);
// 3.17: a stock clip's own choices, made after it is downloaded (a plain file has no engine to do them on the way).
// requires: anything (from the Footage page, or queue.json). ensures: null or { range, subs, audio } of the right types.
function cleanFinish(f) {
  if (!f || typeof f !== 'object') return null;
  const range = f.range ? validRange(f.range) : null;
  const subs = f.subs && typeof f.subs === 'object' && ['srt', 'burn'].includes(f.subs.mode) ? { lang: 'auto', mode: f.subs.mode, source: 'whisper', model: 'turbo', ...(['ar', 'en'].includes(f.subs.translateTo) ? { translateTo: f.subs.translateTo } : {}) } : null;
  const audio = ['only', 'also'].includes(f.audio) ? f.audio : '';
  return range || subs || audio ? { ...(range ? { range } : {}), ...(subs ? { subs } : {}), ...(audio ? { audio } : {}) } : null;
}

function rangeTag(range) {
  if (!range) return '';
  const part = (s) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h ? `${h}h` : ''}${m}m${Math.floor(s % 60)}s`;
  };
  return ` ${part(range.start)}-${part(range.end)}`;
}

function commonArgs(job) {
  const args = [...baseArgs(), '--windows-filenames'];
  if (job.force) args.push('--force-overwrites');
  return args;
}

function buildArgs(job) {
  const { option, url, tmp } = job;
  const home = needsFinishing(option) ? tmp : job.out;
  const args = [
    ...commonArgs(job),
    '--no-quiet', '--progress', '--newline',
    ...(speedLimitOf(job) ? ['--limit-rate', `${speedLimitOf(job)}K`] : []),
    '--embed-metadata', '--concurrent-fragments', '4',
    '--progress-template', 'download:OXP|%(progress.status)s|%(progress._percent_str)s|%(progress.speed)s|%(progress.eta)s',
    '--print', 'after_move:OXDONE|%(filepath)s',
    // Gives jobs started from a bare link their real title and id.
    '--print', 'video:OXTITLE|%(id)s|%(title)s', '--no-simulate',
    '-P', home, '-P', `temp:${path.join(tmp, 'parts')}`,
  ];
  if (option.range) {
    // Without forced keyframes the cut would snap to the nearest keyframe, seconds away from what was asked.
    args.push('--download-sections', `*${option.range.start}-${option.range.end}`, '--force-keyframes-at-cuts');
  }
  const tag = rangeTag(option.range);
  if (option.kind === 'audio') {
    const preset = AUDIO[option.format];
    args.push('-f', preset.format || 'ba/b', ...preset.args, '-o', `%(title).150B [%(id)s]${preset.tag || ''}${tag}.%(ext)s`);
  } else {
    // H.264 opens everywhere but stops at 1080p on most sites; above that VP9 beats AV1 on device support.
    const codec = option.height > 1080 ? 'vp9' : 'h264';
    const editTag = option.edit ? ` ${PRO_FORMATS[option.edit] ? PRO_FORMATS[option.edit].suffix : 'H264'}` : '';
    const suffix = `${tag}${editTag}${option.subs ? ` ${option.subs.mode}-${option.subs.source === 'whisper' ? 'ai-' : ''}${option.subs.translateTo || option.subs.lang}` : ''}`;
    args.push(
      '-f', 'bv*+ba/b',
      // HDR looks washed out once it reaches an SDR timeline, so plain SDR comes first when both exist.
      '-S', `res:${option.height},fps,hdr:sdr,vcodec:${codec},acodec:m4a`,
      // yt-dlp would pick MKV for VP9, but VP9 in MP4 is valid and opens in more players.
      '--merge-output-format', option.height > 1080 ? 'mp4' : 'mp4/mkv',
      '-o', `%(title).130B [%(id)s] %(height)sp${suffix}.%(ext)s`,
    );
  }
  args.push('--', url);
  return args;
}

// Web pages never see file paths; a local tool with the token may ask for them.
const wantsPaths = (req) => req.headers['x-kd-paths'] === '1';

// aria2 cannot be stopped in the middle of a disk write. When a connection writes far into a large file, Windows first
// fills the gap with zeros (a 24 GB file on a hard disk: more than 10 s for one write). So a download the user paused
// counts as paused at once, with `pausing` until aria2 is really gone, and shows no old speed meanwhile.
const stopping = (j) => j.status === 'running' && Boolean(j.cancelled);
const pausingNow = (j) => stopping(j) && Boolean(j.pausing) && !j.requeue;
// Cancelled: shown as cancelled at once, and its place in the queue goes to the next one.
const cancellingNow = (j) => stopping(j) && !j.pausing && !j.requeue;
const shownStatus = (j) => (j.status === 'asking' ? 'queued' : pausingNow(j) ? 'paused' : cancellingNow(j) ? 'cancelled' : j.status);
// aria2 reports every second; silence means it is waiting for the disk.
const diskBusy = (j) => j.status === 'running' && !j.cancelled && j.stage === 'download' && Boolean(j.proc) && !j.simple && Boolean(j.lineAt) && Date.now() - j.lineAt > 4000;

// Restart, a new folder or a new link need the old aria2 gone: wait for it a little.
async function untilStopped(j) { for (let i = 0; i < 100 && pausingNow(j); i++) await new Promise((r) => setTimeout(r, 100)); }

function publicJob(j, withPath) {
  const still = stopping(j) || diskBusy(j);
  return {
    ...(withPath ? { file: j.file || '' } : {}),
    // Waiting for the Save-as answer shows as queued, so every client (app, extension, userscript) understands it.
    id: j.id, title: j.title, label: j.label, status: shownStatus(j), stage: j.status === 'asking' ? 'asking' : stopping(j) && j.requeue ? 'prepare' : j.stage, pausing: pausingNow(j), diskBusy: diskBusy(j),
    percent: j.percent, speed: still ? 0 : j.speed, eta: still ? 0 : j.eta, pass: j.pass, total: j.total || 0, kind: j.option.kind, extra: j.status === 'asking' ? 'Choose where to save it in the window that opened' : mask(j.extra || ''),
    error: mask(j.error), errorCode: j.errorCode, hasFile: Boolean(j.file),
    videoId: j.videoId, key: j.key, size: j.size || 0,
    category: categoryOf(j.file ? path.basename(j.file) : j.option.name || j.title, j.option.kind), order: j.order, later: Boolean(j.later), limit: j.limit || 0, queue: j.queue || 'main',
    ...(withPath ? { out: j.out || '', url: j.url } : {}),
    // For the download window's status line: seconds to the next try, and whether the site can continue a file.
    retryIn: j.status === 'queued' && j.stage === 'retry' ? Math.max(0, Math.ceil((j.notBefore - Date.now()) / 1000)) : 0,
    waitingNetwork: j.status === 'queued' && j.stage === 'retry' && Boolean(j.netSince), connections: j.status === 'running' && !stopping(j) ? j.connections || 0 : 0, resumable: j.resumable === undefined ? null : j.resumable,
    checksum: j.checksum || null, verify: j.verify || null, scan: j.scan || null, extracted: j.extracted || null, expired: j.errorCode === 'expired',
    // 3.16: extra links for the same file, the archive test, and a move to another drive.
    mirrors: j.mirrors || [], archive: j.archive || null,
    // 3.16.2: the same file is here already, or in the list.
    ...(j.have && ['have', 'list'].includes(j.have.state) && !['done', 'cancelled'].includes(j.status) ? { have: withPath ? j.have : { state: j.have.state } } : {}),
    ...(j.moving ? { moving: withPath ? j.moving : { percent: j.moving.percent } } : {}), ...(j.moveError ? { moveError: j.moveError } : {}),
    // Not enough space: how much is needed and free, and every drive, so the app can offer one with room.
    ...(j.space ? { space: j.space, drives: drives() } : {}),
  };
}

// One download with what each of its connections has done (the download window asks every second).
async function detailedJob(j) {
  const out = publicJob(j, true);
  if (j.option.kind !== 'file' || !['running', 'paused', 'queued', 'error'].includes(j.status)) return out;
  if (j.simple) return { ...out, done: j.simple.got, segments: { total: j.total, ranges: j.simple.got ? [[0, j.simple.got]] : [], rows: j.status === 'running' ? [{ from: 0, at: j.simple.got, bytes: j.simple.got, active: j.speed > 0 }] : [] } };
  const seg = await readSegments(j);
  if (!seg) return out;
  j.segSeen = j.segSeen || new Map();
  const running = j.status === 'running' && !stopping(j);
  return { ...out, done: seg.done, segments: { total: seg.total, ranges: seg.ranges, rows: mod('segments').mark(seg.rows, j.segSeen).map((r) => ({ ...r, active: running && r.active })) } };
}
async function readSegments(j) {
  const dir = j.partialDir || partialDirOf(j);
  try {
    // While aria2 runs with its links on stdin, its control file only exists as "<name>.aria2__temp".
    const names = await fs.promises.readdir(dir);
    const name = names.find((n) => n.endsWith('.aria2')) || names.find((n) => n.endsWith('.aria2__temp'));
    return name ? mod('segments').parse(await fs.promises.readFile(path.join(dir, name))) : null;
  } catch { return null; }
}

function handleLine(job, line) {
  if (line.startsWith('OXP|')) {
    const [, status, percent, speed, eta] = line.split('|');
    if (status === 'downloading' || status === 'finished') {
      job.stage = 'download';
      const p = parseFloat(percent);
      if (Number.isFinite(p)) job.percent = p;
      job.speed = Number(speed) || 0;
      job.eta = Number(eta) || 0;
    }
  } else if (line.startsWith('OXTITLE|')) {
    const [, id, ...title] = line.split('|');
    if (job.title === job.url) job.title = title.join('|').slice(0, 200);
    if (!job.videoId) job.videoId = id.slice(0, 100);
  } else if (line.startsWith('OXDONE|')) {
    job.file = line.slice('OXDONE|'.length).trim();
  } else if (line.startsWith('[download] Destination:')) {
    job.pass += 1;
    job.stage = 'download';
    job.percent = 0;
  } else if (/^\[(Merger|ExtractAudio|VideoRemuxer|VideoConvertor|EmbedThumbnail|Metadata|FixupM3u8|FixupM4a)\]/.test(line)) {
    job.stage = 'process';
    job.percent = 100;
    job.speed = 0;
    job.eta = 0;
  }
}

/* ---------- unfinished downloads: where they live, free space, cleanup ---------- */

function partialRoot(out) {
  if (PARTIALS === 'cache') return CACHE;
  const dir = path.join(out, '.kd-partial');
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      spawn('attrib', ['+h', dir], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
    }
    return dir;
  } catch {
    return CACHE; // a destination that cannot be written to yet (a drive that is gone): fall back to the cache
  }
}
const tmpFor = (out, id) => (PARTIALS === 'cache' ? path.join(TMP, id) : path.join(partialRoot(out), id));
const filesFor = (out) => (PARTIALS === 'cache' ? FILES : path.join(partialRoot(out), 'files'));

// Free bytes on the drive that holds dir (the nearest folder that exists), or null when it cannot be read.
function freeBytes(dir) {
  try {
    let d = path.resolve(dir);
    while (!fs.existsSync(d)) { const up = path.dirname(d); if (up === d) break; d = up; }
    const s = fs.statfsSync(d);
    return s.bavail * s.bsize;
  } catch {
    return null;
  }
}
const driveOf = (p) => (path.parse(path.resolve(String(p || ''))).root || '').replace(/\\$/, '');
const fmtGB = (b) => `${(b / GB).toFixed(b < 10 * GB ? 1 : 0)} GB`;
function drives() {
  const out = [];
  for (let c = 67; c <= 90; c++) {
    const root = `${String.fromCharCode(c)}:\\`;
    try {
      const s = fs.statfsSync(root);
      const k = driveKinds[root.slice(0, 2)] || {};
      if (s.blocks) out.push({ drive: root.slice(0, 2), free: s.bavail * s.bsize, total: s.blocks * s.bsize, kind: k.kind || 'unknown', bus: k.bus || '' });
    } catch { /* no such drive */ }
  }
  return out;
}
// What each drive letter sits on (SSD or hard disk, and how it is connected), read once at start in the background
// (Get-Partition joined with Get-PhysicalDisk) and kept: disk advice never waits for PowerShell.
const driveKinds = {};
let driveKindsLoading = null;
function loadDriveKinds() {
  if (driveKindsLoading) return driveKindsLoading;
  const script = "$ErrorActionPreference='SilentlyContinue'; $disks = @(Get-PhysicalDisk); @(Get-Partition | Where-Object { $_.DriveLetter } | ForEach-Object { $p = $_; $d = $disks | Where-Object { $_.DeviceId -eq [string]$p.DiskNumber } | Select-Object -First 1; [pscustomobject]@{ letter = [string]$p.DriveLetter; media = [string]$d.MediaType; bus = [string]$d.BusType } }) | ConvertTo-Json -Compress";
  driveKindsLoading = require('./ps.js').powershell(script, '', 60000).then((out) => {
    const list = out ? JSON.parse(out) : [];
    for (const x of Array.isArray(list) ? list : [list]) {
      if (!x || !/^[A-Za-z]$/.test(x.letter)) continue;
      const media = String(x.media || '').toUpperCase();
      driveKinds[`${x.letter.toUpperCase()}:`] = { kind: media === 'SSD' ? 'ssd' : media === 'HDD' ? 'hdd' : 'unknown', bus: String(x.bus || '').slice(0, 20) };
    }
  }).catch(() => { /* unknown kinds; advice still works on free space */ });
  return driveKindsLoading;
}
// Where to put a download of `size` bytes that is meant for `dir`: the target drive, the SSD with the most room
// (size + 512 MB), and a warning when the target is a hard disk or too full.
function diskAdvice(size, dir) {
  const all = drives();
  const letter = driveOf(dir).toUpperCase();
  const t = all.find((d) => d.drive.toUpperCase() === letter);
  const free = freeBytes(dir);
  const target = { drive: letter, kind: t ? t.kind : 'unknown', free: free === null ? (t ? t.free : 0) : free };
  const need = size + MIN_FREE;
  const b = all.filter((d) => d.kind === 'ssd' && d.free >= need).sort((x, y) => y.free - x.free)[0];
  const warn = target.free < need ? 'space' : target.kind === 'hdd' ? 'hdd' : '';
  return { target, best: b ? { drive: b.drive, kind: b.kind, free: b.free } : null, warn };
}
function spaceError(need, dir) {
  const free = freeBytes(dir) || 0;
  return Object.assign(new Error(`Not enough space on drive ${driveOf(dir)} — this download needs ${fmtGB(need)} and ${fmtGB(free)} is free. Free some space, or save it to another drive.`), { code: 'disk', space: { need, free, drive: driveOf(dir) } });
}
function dirSize(d) {
  let s = 0;
  try { for (const n of fs.readdirSync(d)) { try { const st = fs.statSync(path.join(d, n)); if (st.isFile()) s += st.size; } catch { /* gone */ } } } catch { /* gone */ }
  return s;
}

// The size of a plain file before downloading it: HEAD, or a one-byte GET when HEAD is refused. 0 = unknown.
// onRanges hears whether the site says it can continue a file (Accept-Ranges).
const headSize = (job) => sizeOf(job.url, job.option, (yes) => { job.resumable = yes; });
async function sizeOf(url, option, onRanges = () => {}) {
  const headers = { 'User-Agent': BROWSER_UA, ...(option.referer ? { Referer: option.referer } : {}), ...(option.cookie ? { Cookie: option.cookie } : {}), ...(await authHeaders(url)) };
  const ask = async (method, extra) => {
    const r = await fetch(url, { method, headers: { ...headers, ...extra }, redirect: 'follow', signal: AbortSignal.timeout(8000) });
    try { if (r.body) await r.body.cancel(); } catch { /* nothing to cancel */ }
    return r;
  };
  let n = 0;
  const h = await ask('HEAD', {}).catch(() => null);
  if (h && h.ok) {
    n = Number(h.headers.get('content-length')) || 0;
    const ranges = String(h.headers.get('accept-ranges') || '').toLowerCase();
    if (ranges === 'bytes') onRanges(true); else if (ranges === 'none') onRanges(false);
  }
  if (!n) {
    const g = await ask('GET', { Range: 'bytes=0-0' }).catch(() => null);
    const m = g && /\/(\d+)\s*$/.exec(g.headers.get('content-range') || '');
    if (m) n = Number(m[1]);
    if (g && g.status === 206) onRanges(true); else if (g && g.status === 200) onRanges(false);
  }
  return Number.isFinite(n) && n > 0 ? n : 0;
}
// The Authorization header for a link whose site has a saved login (Basic), or nothing.
async function authHeaders(url) {
  const c = await logins.credentials(url).catch(() => null);
  return c ? { Authorization: `Basic ${Buffer.from(`${c.user}:${c.password}`, 'utf8').toString('base64')}` } : {};
}

function loadUnfinished() {
  try { const j = JSON.parse(fs.readFileSync(UNFINISHED_FILE, 'utf8')); return (Array.isArray(j) ? j : []).filter((u) => u && typeof u.dir === 'string'); } catch { return []; }
}
function saveUnfinished(list) {
  try { fs.writeFileSync(UNFINISHED_FILE, JSON.stringify(list, null, 1)); } catch { /* disk */ }
}
function rememberUnfinished(job) {
  const dir = job.partialDir;
  if (!dir || !fs.existsSync(dir) || !dirSize(dir)) return;
  const list = loadUnfinished().filter((u) => u.dir !== dir);
  list.push({ id: crypto.randomBytes(5).toString('hex'), url: job.url, title: job.title, option: rules.withoutSecrets(job.option), out: job.out, dir, time: new Date().toISOString(), error: job.errorCode || '' });
  saveUnfinished(list);
}
function forgetUnfinished(dir) {
  const list = loadUnfinished();
  if (list.some((u) => u.dir === dir)) saveUnfinished(list.filter((u) => u.dir !== dir));
}
function removePartial(dir) {
  fs.rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }, () => {});
  forgetUnfinished(dir);
}
const activeDirs = () => new Set([...jobs.values()].filter((j) => ['queued', 'running', 'asking'].includes(j.status)).map((j) => j.partialDir).filter(Boolean));

// Lists leftovers of older versions (cache\files) too, and deletes unfinished downloads nobody resumed in time.
function sweepUnfinished() {
  const list = loadUnfinished();
  const known = new Set(list.map((u) => u.dir));
  const active = activeDirs();
  try {
    for (const n of fs.readdirSync(FILES)) {
      const d = path.join(FILES, n);
      if (known.has(d) || active.has(d) || !fs.statSync(d).isDirectory()) continue;
      const name = fs.readdirSync(d).find((x) => !/\.aria2(__temp)?$/.test(x));
      if (!name) { fs.rm(d, { recursive: true, force: true }, () => {}); continue; }
      list.push({ id: crypto.randomBytes(5).toString('hex'), url: '', title: name, option: null, out: '', dir: d, time: fs.statSync(d).mtime.toISOString(), legacy: true });
    }
  } catch { /* no cache\files yet */ }
  const keep = [];
  for (const u of list) {
    if (!u || !u.dir || !fs.existsSync(u.dir)) continue;
    if (KEEP_DAYS && Date.now() - Date.parse(u.time) > KEEP_DAYS * 86400000 && !active.has(u.dir)) { fs.rm(u.dir, { recursive: true, force: true }, () => {}); continue; }
    keep.push(u);
  }
  saveUnfinished(keep);
  return keep;
}
function publicUnfinished() {
  return sweepUnfinished().map((u) => {
    const name = (() => { try { return fs.readdirSync(u.dir).find((x) => !/\.aria2(__temp)?$/.test(x)) || u.title; } catch { return u.title; } })();
    return { id: u.id, title: u.title, name, size: dirSize(u.dir), drive: driveOf(u.dir), folder: u.out || path.dirname(u.dir), time: u.time, resumable: Boolean(u.url && u.option), error: u.error || '', legacy: Boolean(u.legacy) };
  });
}

function cleanupTmp(job) {
  fs.rm(job.tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }, () => {});
}

// Runs one tool for a job. The job remembers the process so cancelling always hits the current step.
// input: text for the tool's stdin (aria2's --input-file=-), so secrets never sit in its command line.
function runTool(job, exe, args, { cwd, onLine, input } = {}) {
  return new Promise((resolve, reject) => {
    if (job.cancelled) return reject(new Error('cancelled'));
    const proc = spawn(exe, args, { windowsHide: true, env: childEnv(), cwd: cwd || TMP });
    job.proc = proc;
    if (input !== undefined) { proc.stdin.on('error', () => {}); proc.stdin.end(input); }
    let outBuf = '';
    let errBuf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => {
      outBuf += d;
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop();
      if (onLine) lines.forEach(onLine);
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (d) => { errBuf = (errBuf + d).slice(-8000); });
    proc.on('error', (e) => {
      job.proc = null;
      reject(Object.assign(e, { code: 'engine' }));
    });
    proc.on('close', (code) => {
      job.proc = null;
      if (outBuf && onLine) onLine(outBuf);
      if (code === 0) return resolve();
      reject(Object.assign(new Error(mask(lastErrorLine(errBuf)) || `exited with code ${code}`), { code: classifyError(errBuf), detail: mask(errBuf.slice(-400)), exitCode: code }));
    });
  });
}

function moveFile(from, to) {
  fs.rmSync(to, { force: true });
  try {
    fs.renameSync(from, to);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    fs.copyFileSync(from, to);
    fs.rmSync(from);
  }
}

function findIn(dir, test) {
  const name = fs.readdirSync(dir).find(test);
  return name ? path.join(dir, name) : null;
}

/* ---------- finishing: H.264 conversion and subtitles ---------- */

function probe(file) {
  return new Promise((resolve, reject) => {
    const args = ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'format=duration:stream=codec_type,codec_name,pix_fmt,r_frame_rate,avg_frame_rate', '-of', 'json', file];
    const proc = spawn(FFPROBE, args, { windowsHide: true });
    let out = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => { out += d; });
    proc.on('error', reject);
    proc.on('close', () => {
      try {
        const data = JSON.parse(out);
        const stream = (type) => data.streams.find((s) => s.codec_type === type) || {};
        const video = stream('video');
        const rate = (text) => {
          const [num, den] = String(text || '').split('/').map(Number);
          return num && den ? num / den : 0;
        };
        const peak = rate(video.r_frame_rate);
        const average = rate(video.avg_frame_rate);
        resolve({
          duration: Number(data.format.duration) || 0,
          video: video.codec_name || '',
          audio: stream('audio').codec_name || '',
          pixelFormat: video.pix_fmt || '',
          average,
          variable: Boolean(peak && average && Math.abs(peak - average) / peak > 0.01),
        });
      } catch (e) {
        reject(Object.assign(e, { code: 'engine' }));
      }
    });
  });
}

const ENCODERS = {
  h264_nvenc: ['-preset', 'p5', '-rc', 'vbr', '-cq', '19', '-b:v', '0'],
  h264_qsv: ['-preset', 'medium', '-global_quality', '20'],
  h264_amf: ['-quality', 'quality', '-rc', 'cqp', '-qp_i', '18', '-qp_p', '20'],
  libx264: ['-preset', 'fast', '-crf', '18'],
};

// A graphics card turns a 4K conversion from hours into minutes, so use one if it can really encode 4K.
let hardwareEncoder = null;
function detectEncoder() {
  if (hardwareEncoder) return hardwareEncoder;
  const test = (name) => new Promise((resolve) => {
    const proc = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=black:s=3840x2160:r=30',
      '-frames:v', '3', '-pix_fmt', 'yuv420p', '-c:v', name, '-f', 'null', '-'], { windowsHide: true });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
  hardwareEncoder = (async () => {
    for (const name of ['h264_nvenc', 'h264_qsv', 'h264_amf']) {
      if (await test(name)) return name;
    }
    return 'libx264';
  })();
  return hardwareEncoder;
}

function shiftSrt(text, start, end) {
  const stamp = /(\d+):(\d\d):(\d\d),(\d{3})/;
  const toSec = (m) => Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  const toStamp = (sec) => {
    const ms = Math.round(sec * 1000);
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  };
  const length = end - start;
  const out = [];
  for (const block of text.replace(/^\uFEFF/, '').split(/\r?\n\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [a, b] = lines[at].split('-->');
    const ma = a.match(stamp);
    const mb = b.match(stamp);
    if (!ma || !mb) continue;
    const from = toSec(ma) - start;
    const to = toSec(mb) - start;
    if (to <= 0 || from >= length) continue;
    out.push(`${out.length + 1}\n${toStamp(Math.max(0, from))} --> ${toStamp(Math.min(length, to))}\n${lines.slice(at + 1).join('\n')}`);
  }
  return `${out.join('\n\n')}\n`;
}

// Fetches a subtitle track as SRT into the job's temp folder, trimmed to the requested range.
async function fetchSubtitle(job, lang, range, nameTemplate) {
  await runTool(job, YTDLP, [
    ...commonArgs(job), '--skip-download', '--write-subs', '--write-auto-subs',
    '--sub-langs', lang, '--convert-subs', 'srt', '-P', job.tmp, '-o', nameTemplate, '--', job.url,
  ]);
  const file = findIn(job.tmp, (n) => n.endsWith('.srt'));
  if (!file) throw Object.assign(new Error('no subtitle file'), { code: 'nosubs' });
  if (range) {
    const trimmed = shiftSrt(fs.readFileSync(file, 'utf8'), range.start, range.end);
    if (!trimmed.includes('-->')) throw Object.assign(new Error('no subtitles in this range'), { code: 'nosubs' });
    fs.writeFileSync(file, trimmed);
  }
  return file;
}

async function encodeFinal(job, encoder, opts) {
  const { burn, encodeVideo, encodeAudio, embed, duration, input, output, frameRate, pro, preset } = opts;
  // A downloaded file can claim to be a playlist; the whitelist stops ffmpeg following it elsewhere.
  const args = ['-hide_banner', '-loglevel', 'error', '-nostats', '-y', '-protocol_whitelist', 'file', '-i', input];
  if (embed) args.push('-protocol_whitelist', 'file', '-i', 'kdsub.srt');
  args.push('-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '0');
  if (embed) args.push('-map', '1:0', '-c:s', output.endsWith('.mkv') ? 'srt' : 'mov_text');
  if (encodeVideo) {
    const style = "FontName=Arial,FontSize=20,Outline=2,Shadow=0,MarginV=28";
    // A preset fills the frame and crops the middle; subtitles are burned after the crop so they stay in view.
    const fit = preset ? `scale=${preset.w}:${preset.h}:force_original_aspect_ratio=increase,crop=${preset.w}:${preset.h}` : '';
    const filters = [fit, burn ? `subtitles=kdsub.srt:force_style='${style}'` : '', `format=${pro ? pro.pixels : 'yuv420p'}`].filter(Boolean).join(',');
    const codec = pro ? pro.args : ['-c:v', encoder, ...ENCODERS[encoder], '-profile:v', 'high'];
    // Premiere handles constant frame rate far better than the variable rate some sites use.
    args.push('-vf', filters, ...codec, '-fps_mode', 'cfr');
    if (frameRate) args.push('-r', String(frameRate));
  } else {
    args.push('-c:v', 'copy');
  }
  if (pro) args.push('-c:a', 'pcm_s16le', '-ar', '48000');
  else args.push(...(encodeAudio ? ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000'] : ['-c:a', 'copy']));
  if (/\.(mp4|mov)$/.test(output)) args.push('-movflags', '+faststart');
  args.push('-progress', 'pipe:1', output);
  await runTool(job, FFMPEG, args, {
    cwd: job.tmp,
    onLine: (line) => {
      const m = line.match(/^out_time_(?:us|ms)=(\d+)/);
      if (m && duration) job.percent = Math.min(99, (Number(m[1]) / 1e6 / duration) * 100);
    },
  });
}

async function finishVideo(job, source) {
  const { option } = job;
  const info = await probe(source);
  const burn = option.subs?.mode === 'burn';
  const embed = option.subs?.mode === 'embed';
  const pro = PRO_FORMATS[option.edit] || null;
  const preset = PRESETS[option.preset] || null;
  // Premiere only behaves with 8-bit 4:2:0 at a constant frame rate, even when the codec is already H.264.
  const encodeVideo = Boolean(pro) || Boolean(preset) || burn || (option.edit && (info.video !== 'h264' || info.pixelFormat !== 'yuv420p' || info.variable));
  const encodeAudio = Boolean((option.edit || preset) && info.audio && info.audio !== 'aac');
  const extension = path.extname(source);
  let finalExtension = extension;
  if (pro) finalExtension = '.mov';
  else if (encodeVideo || option.edit) finalExtension = '.mp4';
  else if (embed && !['.mp4', '.mkv'].includes(extension)) finalExtension = '.mkv';
  const finalPath = path.join(job.out, `${path.basename(source, extension)}${finalExtension}`);

  let subsFile = '';
  // A clip without speech (most stock footage) gets no subtitles, and the batch goes on: one quiet note says so.
  const noSpeech = option.subs && option.subs.source === 'whisper' && !info.audio;
  if (noSpeech) job.extra = 'no speech: subtitles skipped';
  if (option.subs && !noSpeech) {
    job.stage = 'subs';
    job.percent = 0;
    let sub = '';
    try {
      sub = option.subs.source === 'whisper'
        ? await transcribeFile(job, source, option.subs.lang, option.subs.model)
        : await fetchSubtitle(job, option.subs.lang, option.range, 'kdsub');
    } catch (e) { if (e.code !== 'nosubs' || option.subs.source !== 'whisper') throw e; job.extra = 'no speech: subtitles skipped'; }
    if (sub) {
    if (option.subs.translateTo) {
      // The original transcript is kept beside the video; the translated one goes into it.
      const keep = path.join(job.out, `${path.basename(source, path.extname(source))} ${option.subs.lang}.srt`);
      fs.copyFileSync(sub, keep);
      const translated = await translateSrtFile(job, sub, option.subs.lang, option.subs.translateTo);
      fs.renameSync(translated, path.join(job.tmp, 'kdsub.srt'));
      fs.rmSync(sub, { force: true });
    } else fs.renameSync(sub, path.join(job.tmp, 'kdsub.srt'));
    subsFile = path.join(job.tmp, 'kdsub.srt');
    }
  }
  // "SRT beside the file": the subtitles are a file next to the video, which itself stays as it came.
  if (subsFile && option.subs.mode === 'srt') fs.renameSync(subsFile, path.join(job.out, `${path.basename(finalPath, finalExtension)}${option.subs.translateTo ? ` ${option.subs.translateTo}` : ''}.srt`));
  const burnNow = burn && Boolean(subsFile);
  if ((!encodeVideo || (burn && !burnNow && !pro && !preset && !option.edit)) && !encodeAudio && !(embed && subsFile) && finalExtension === extension) {
    // A file that is already where it belongs (a stock clip in its folder) stays: moving it onto itself deleted it.
    if (path.resolve(source).toLowerCase() !== path.resolve(finalPath).toLowerCase()) moveFile(source, finalPath);
    return finalPath;
  }

  // Short fixed names keep the subtitle filter and Arabic titles out of ffmpeg's escaping rules.
  const input = `source${extension}`;
  const output = `output${path.extname(finalPath)}`;
  fs.renameSync(source, path.join(job.tmp, input));
  job.stage = 'convert';
  job.percent = 0;
  job.speed = 0;
  job.eta = 0;
  const encoder = encodeVideo && !pro ? await detectEncoder() : 'libx264';
  const frameRate = info.variable ? Math.round(info.average * 1000) / 1000 : 0;
  const opts = { burn: burnNow, encodeVideo, encodeAudio, embed: embed && Boolean(subsFile), duration: info.duration, input, output, frameRate, pro, preset };
  try {
    await encodeFinal(job, encoder, opts);
  } catch (e) {
    if (job.cancelled || !encodeVideo || pro || encoder === 'libx264') throw e;
    job.percent = 0;
    await encodeFinal(job, 'libx264', opts);
  }
  moveFile(path.join(job.tmp, output), finalPath);
  return finalPath;
}

async function downloadMedia(job) {
  await runTool(job, YTDLP, buildArgs(job), { onLine: (l) => handleLine(job, l) });
  if (needsFinishing(job.option)) {
    if (!job.file) throw Object.assign(new Error('no output file'), { code: 'engine' });
    const source = job.file;
    job.file = '';
    job.file = await finishVideo(job, source);
  }
  if (job.option.alsoAudio && job.file) await audioBeside(job, job.file);
}
// 3.17 "Video and MP3": the sound of a finished video as an MP3 beside it. A video without sound gets a note instead.
async function audioBeside(job, video) {
  const info = await probe(video).catch(() => ({}));
  if (!info.audio) { job.extra = `${job.extra ? `${job.extra} · ` : ''}no sound: no MP3`; return ''; }
  job.stage = 'audio';
  const mp3 = freeName(path.dirname(video), `${path.basename(video, path.extname(video))}.mp3`, false);
  await runTool(job, FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-i', video, '-vn', '-map', '0:a:0', '-c:a', 'libmp3lame', '-q:a', '2', mp3]);
  return mp3;
}
// 3.17: a stock clip's choices, after it is downloaded: the cut first (exact, re-encoded), then subtitles, then the MP3.
async function finishStock(job) {
  const f = job.option.finish;
  let file = job.file;
  if (f.range) {
    job.stage = 'cut';
    const ext = path.extname(file);
    const cut = path.join(job.tmp, `cut${ext}`);
    await runTool(job, FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-ss', String(f.range.start), '-to', String(f.range.end), '-i', file,
      '-map', '0:v:0?', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', cut]);
    const named = freeName(path.dirname(file), `${path.basename(file, ext)}${rangeTag(f.range)}${ext}`, false);
    fs.rmSync(file, { force: true });
    moveFile(cut, named);
    file = named;
  }
  if (f.subs) {
    const option = job.option;
    job.option = { ...option, subs: f.subs, edit: null };
    try { file = await finishVideo(job, file); } finally { job.option = option; }
  }
  if (f.audio) {
    const mp3 = await audioBeside(job, file);
    if (f.audio === 'only' && mp3) { fs.rmSync(file, { force: true }); file = mp3; }
  }
  job.file = file;
}

async function downloadThumbnail(job) {
  await runTool(job, YTDLP, [
    ...commonArgs(job), '--skip-download', '--write-thumbnail', '--convert-thumbnails', 'jpg',
    '-P', job.tmp, '-o', '%(title).140B [%(id)s]', '--', job.url,
  ]);
  const file = findIn(job.tmp, (n) => /\.(jpe?g|png|webp)$/i.test(n));
  if (!file) throw Object.assign(new Error('no thumbnail'), { code: 'unavailable' });
  job.file = path.join(job.out, path.basename(file));
  moveFile(file, job.file);
}

function clockTag(sec) {
  const whole = Math.floor(sec + 0.001);
  const tenth = Math.floor((sec - whole) * 10 + 0.001);
  return `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}${tenth ? `.${tenth}` : ''}s`;
}

// Downloads one second of the best video from that moment, cut exactly there, and keeps its first frame.
async function downloadFrame(job) {
  const { time } = job.option;
  await runTool(job, YTDLP, [
    ...commonArgs(job), '--no-quiet', '--newline',
    '-f', 'bv*/b', '-S', `res:${MAX_HEIGHT},fps,hdr:sdr`,
    '--download-sections', `*${time}-${time + 1}`, '--force-keyframes-at-cuts',
    '--print', 'after_move:OXDONE|%(filepath)s',
    '-P', job.tmp, '-o', `%(title).130B [%(id)s] frame ${clockTag(time)}.%(ext)s`, '--', job.url,
  ], { onLine: (l) => handleLine(job, l) });
  if (!job.file) throw Object.assign(new Error('no frame'), { code: 'unavailable' });
  const source = job.file;
  job.file = '';
  job.stage = 'process';
  fs.renameSync(source, path.join(job.tmp, `source${path.extname(source)}`));
  await runTool(job, FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file',
    '-i', `source${path.extname(source)}`, '-frames:v', '1', '-update', '1', 'frame.png'], { cwd: job.tmp });
  job.file = path.join(job.out, `${path.basename(source, path.extname(source))}.png`);
  moveFile(path.join(job.tmp, 'frame.png'), job.file);
}

/* ---------- plain files: anything a browser would save, fetched in parallel pieces ---------- */

const UNITS = { B: 1, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776 };
const toBytes = (n, unit) => Math.round(Number(n) * (UNITS[unit] || 1));
function etaSeconds(text) {
  const m = String(text || '').match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
}

// Picks a name that doesn't overwrite another download, unless the user asked to redo this one.
function freeName(dir, name, force) {
  const target = path.join(dir, name);
  if (force || !fs.existsSync(target)) return target;
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  for (let i = 2; i < 1000; i++) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  return target;
}

// One ordinary request streamed to disk, the way a browser saves a file.
async function simpleDownload(job, dir) {
  for (const n of fs.readdirSync(dir)) fs.rmSync(path.join(dir, n), { force: true });
  const controller = new AbortController();
  job.proc = { exitCode: null, pid: 0, kill: () => controller.abort() };
  let res;
  // Some hosts refuse a foreign Referer, others refuse none: try the page, then nothing, then the file's own site.
  const referers = [...new Set([job.option.referer || '', '', (() => { try { return new URL(job.url).origin + '/'; } catch { return ''; } })()])];
  const auth = await authHeaders(job.url);
  for (const referer of referers) {
    try {
      res = await fetch(job.url, { headers: { 'User-Agent': BROWSER_UA, ...(referer ? { Referer: referer } : {}), ...(job.option.cookie ? { Cookie: job.option.cookie } : {}), ...auth }, signal: controller.signal, redirect: 'follow' });
    } catch (e) {
      job.proc = null;
      throw Object.assign(new Error(mask(e.message)), { code: job.cancelled ? 'cancelled' : 'network' });
    }
    if (res.ok || ![401, 403].includes(res.status)) break;
  }
  if (!res.ok || !res.body) {
    job.proc = null;
    // 405: the page sent this file with a POST form; a plain request can never get it, so retrying is pointless.
    // Any other 4xx (400 for a one-time token, 410, 451) is the site's final answer; only 429 and 5xx deserve a retry.
    throw Object.assign(new Error(`HTTP ${res.status}`), { code: rules.codeOfStatus(res.status) });
  }
  const disposition = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(res.headers.get('content-disposition') || '');
  const fromUrl = decodeName(new URL(res.url || job.url).pathname.split('/').pop() || 'download');
  const name = cleanFileName(job.option.name) || cleanFileName(disposition && decodeName(disposition[1])) || cleanFileName(fromUrl) || 'download';
  job.total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(path.join(dir, name));
  // A full disk or a refused write fails this download; without a listener it would stop the whole helper.
  let writeError = null;
  out.on('error', (e) => { writeError = e; });
  job.simple = { got: 0 };
  job.connections = 1;
  job.resumable = false;
  let got = 0;
  const started = Date.now();
  try {
    for await (const chunk of res.body) {
      if (job.cancelled) throw Object.assign(new Error('cancelled'), { code: 'cancelled' });
      if (writeError) break;
      out.write(chunk);
      got += chunk.length;
      job.simple.got = got;
      job.percent = job.total ? Math.min(99, (got / job.total) * 100) : 0;
      job.speed = Math.round(got / Math.max(0.5, (Date.now() - started) / 1000));
    }
  } catch (e) {
    throw e.code === 'cancelled' || job.cancelled ? e : Object.assign(new Error(mask(e.message)), { code: 'network' });
  } finally {
    await new Promise((r) => { if (writeError || out.destroyed) r(); else { out.once('error', () => r()); out.end(() => r()); } });
    job.proc = null;
  }
  if (writeError) throw Object.assign(new Error(writeError.message), { code: writeError.code === 'ENOSPC' ? 'disk' : 'unknown' });
}

// When the full-size file is refused or gone, an image job falls back to the smaller copy the search page showed.
// Some hosts answer 200 with a login or redirect page instead of the picture; that is a refusal too.
function savedAWebPage(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(512);
    const n = fs.readSync(fd, head, 0, 512, 0);
    fs.closeSync(fd);
    return rules.looksLikeHtml(head.subarray(0, n));
  } catch { return false; }
}

// File types whose first bytes are fixed, and the names that should never hold a web page.
const MAGIC = { gz: '1f8b', tgz: '1f8b', zip: '504b', docx: '504b', xlsx: '504b', pptx: '504b', apk: '504b', jar: '504b', pdf: '25504446', rar: '526172', '7z': '377abcaf', png: '89504e47', jpg: 'ffd8ff', jpeg: 'ffd8ff', gif: '474946', webp: '52494646', mp3: null, mp4: null, exe: '4d5a', msi: 'd0cf11e0' };
// What a picture really is, from its first bytes: a site may send WebP or PNG where the link looked like a JPEG
// (Openverse's /thumb/ answers image/webp).
function imageTypeOf(head) {
  const hex = head.toString('hex', 0, Math.min(head.length, 12));
  if (hex.startsWith('ffd8ff')) return 'jpg';
  if (hex.startsWith('89504e47')) return 'png';
  if (hex.startsWith('474946')) return 'gif';
  if (hex.startsWith('52494646') && head.length >= 12 && head.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return '';
}
// A picture saved under another picture type's extension is renamed to its real type; the credits and the
// manifest beside it follow the new name.
function fixImageExt(job) {
  if (!job.file || !/\.(jpe?g|png|gif|webp)$/i.test(job.file)) return;
  let head;
  try {
    const fd = fs.openSync(job.file, 'r');
    head = Buffer.alloc(16);
    const n = fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    head = head.subarray(0, n);
  } catch { return; }
  const real = imageTypeOf(head);
  const now = ext(job.file).replace('jpeg', 'jpg');
  if (!real || real === now) return;
  const dir = path.dirname(job.file);
  const oldName = path.basename(job.file);
  const target = freeName(dir, `${path.basename(oldName, path.extname(oldName))}.${real}`, false);
  fs.renameSync(job.file, target);
  const newName = path.basename(target);
  for (const n of ['credits.txt', 'manifest.csv']) {
    const p = path.join(dir, n);
    try { const t = fs.readFileSync(p, 'utf8'); if (t.includes(oldName)) fs.writeFileSync(p, t.split(oldName).join(newName)); } catch { /* none there */ }
  }
  if (job.title === oldName) job.title = newName;
  if (job.option.name === oldName) job.option.name = newName;
  job.file = target;
}
const BINARY_EXT = /\.(gz|tgz|zip|rar|7z|tar|bz2|xz|sql|csv|json|xml|exe|msi|dmg|iso|pkg|pdf|docx?|xlsx?|pptx?|mp4|mkv|mov|avi|webm|mp3|wav|flac|m4a|aac|jpe?g|png|gif|webp|psd|ai|prproj|aep|mogrt|ttf|otf|apk|bin|bak|dump)$/i;
const ext = (name) => (String(name || '').match(/\.([a-z0-9]{1,5})$/i) || [, ''])[1].toLowerCase();

// A saved file whose name promises a download but whose bytes are a web page is an error page wearing the file's
// name (phpMyAdmin says "Missing parameter", cPanel shows its login, a share link shows "expired"). Such a file
// must never count as a success: it is deleted and the job fails with its own code.
function verifySavedFile(job) {
  const name = path.basename(job.file || '');
  if (!job.file || !BINARY_EXT.test(name) && !BINARY_EXT.test(job.option.name || '')) return;
  const fd = fs.openSync(job.file, 'r');
  const head = Buffer.alloc(512);
  const n = fs.readSync(fd, head, 0, 512, 0);
  fs.closeSync(fd);
  const hex = head.toString('hex', 0, Math.min(n, 8));
  const magic = MAGIC[ext(name)] || MAGIC[ext(job.option.name)];
  const html = rules.looksLikeHtml(head.subarray(0, n));
  const wrongMagic = magic && n >= 4 && !hex.startsWith(magic);
  if (!html && !wrongMagic) return;
  fs.rmSync(job.file, { force: true });
  job.file = '';
  const what = html ? 'a web page' : `${n} bytes that are not a ${ext(name) || ext(job.option.name)} file`;
  throw Object.assign(new Error(`The site sent ${what} instead of ${name}.`), { code: 'html-instead-of-file' });
}

// Before downloading what the browser extension captured, one request for the headers only: if the site now
// answers with a page where Chrome got a file (a form export, a one-time link), stop before saving anything.
async function expectHeaders(job) {
  const expect = job.option.expect;
  if (!expect) return;
  const controller = new AbortController();
  let res;
  try {
    res = await fetch(job.url, { headers: { 'User-Agent': BROWSER_UA, ...(job.option.referer ? { Referer: job.option.referer } : {}), ...(job.option.cookie ? { Cookie: job.option.cookie } : {}), ...(await authHeaders(job.url)) }, signal: controller.signal, redirect: 'follow' });
  } catch { return; } // the real download reports network problems with their own codes
  finally { setTimeout(() => controller.abort(), 0); }
  const type = String(res.headers.get('content-type') || '').toLowerCase();
  const chromeType = String(expect.contentType || '').toLowerCase();
  const htmlNow = /text\/html|application\/xhtml/.test(type);
  const htmlThen = /text\/html|application\/xhtml/.test(chromeType);
  if (htmlNow && !htmlThen) throw Object.assign(new Error(`The site answers with a web page now (${type.split(';')[0]}); the browser got ${chromeType.split(';')[0] || 'a file'}.`), { code: 'html-instead-of-file' });
  if (expect.disposition && !res.headers.get('content-disposition')) throw Object.assign(new Error('The site no longer sends this as a file download; the browser got a Content-Disposition header, this request did not.'), { code: 'html-instead-of-file' });
}

async function downloadFile(job) {
  const imageJob = Boolean(job.option.fallbackUrl);
  const check = (code) => {
    if (imageJob && job.file && savedAWebPage(job.file)) {
      fs.rmSync(job.file, { force: true });
      job.file = '';
      throw Object.assign(new Error('The site sent a web page instead of the picture.'), { code });
    }
  };
  try {
    await expectHeaders(job);
    await downloadFileOnce(job);
    check('refused');
    fixImageExt(job);
    verifySavedFile(job);
  } catch (e) {
    const fallback = job.option.fallbackUrl;
    if (job.cancelled || !fallback || fallback === job.url || !['refused', 'login', 'unavailable', 'network'].includes(e.code)) throw e;
    job.url = fallback;
    job.option.referer = '';
    job.extra = 'smaller copy: the full size was refused';
    await downloadFileOnce(job);
    check('unavailable');
    fixImageExt(job);
  }
}

// A file's parts are named after the link they started from; a refreshed link (K7) keeps using them.
const partialDirOf = (job) => path.join(filesFor(job.out), crypto.createHash('sha1').update(job.partUrl || job.url).digest('hex').slice(0, 16));
// Where aria2 writes. With 16 equal parts each connection's first write lands far into the file, and Windows first
// fills everything before it with zeros: on a hard disk that took minutes for a big file, with no data, no speed and
// aria2 unable to stop (3.15.3 "Preparing space on the disk"). Big files (or of unknown size) are taken in order in
// 8 MB pieces, so writes stay near the front. Measured on D: (hard disk), 42 GB: data after 1.1 s, never silent, the
// same speed; the old way was silent 32 s even for a 2 GB file.
const BIG_FILE = 256 * 1024 * 1024;
function layoutArgs(job) {
  const n = queueCfg.connections || 16;
  const big = !job.size || job.size >= BIG_FILE;
  return [`--max-connection-per-server=${n}`, `--split=${n}`, big ? '--min-split-size=8M' : '--min-split-size=1M', ...(big ? ['--stream-piece-selector=inorder'] : [])];
}
// aria2 saves its control file as "<name>.aria2__temp" and renames it to "<name>.aria2". Given its links on stdin
// (--input-file=-, a site login), the rename never happens on Windows: the next run found no control file and
// "continued" the file as one stream, leaving a hole of zeros (seen in tests). So after every run, and before the
// next, a lone __temp becomes the control file; one beside a real control file, or left after the file finished,
// is removed.
function settleControlFiles(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names.filter((x) => x.endsWith('.aria2__temp'))) {
    const tmp = path.join(dir, n);
    const real = path.join(dir, n.slice(0, -'__temp'.length));
    const data = real.slice(0, -'.aria2'.length);
    try {
      if (!fs.existsSync(real) && fs.existsSync(data)) fs.renameSync(tmp, real);
      else fs.rmSync(tmp, { force: true });
    } catch { /* still open: the next settle takes it */ }
  }
}
// Parts without a progress file look finished to aria2 as far as they reach. With several connections they have holes,
// and the file would end at its full size with zeros inside (shown by tests\resume-fuzz-test.js).
// requires: no aria2 is writing in dir.
// ensures:  what stays in dir can be continued: the parts have a readable progress file, or the file was finished (the
//           note below says so, with its size). Anything else is removed and the download starts over.
const FINISHED_NOTE = 'kd-finished.aria2'; // the ending keeps it out of every list of parts
function dropUnsafeParts(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return; }
  const read = (n) => { try { return fs.readFileSync(path.join(dir, n)); } catch { return Buffer.alloc(0); } };
  for (const n of names.filter((x) => !/\.aria2(__temp)?$/.test(x))) {
    const size = (() => { try { return fs.statSync(path.join(dir, n)).size; } catch { return 0; } })();
    const progress = `${n}.aria2`;
    if (!size || (names.includes(progress) ? mod('segments').parse(read(progress)) : read(FINISHED_NOTE).toString() === String(size))) continue;
    console.log(`parts: ${size} bytes without a usable progress file in ${dir}; starting over`);
    for (const x of [n, progress, FINISHED_NOTE]) fs.rmSync(path.join(dir, x), { force: true, maxRetries: 5, retryDelay: 200 });
  }
}
const partBytes = (dir) => { try { return fs.readdirSync(dir).filter((n) => !/\.aria2(__temp)?$/.test(n)).reduce((s, n) => s + fs.statSync(path.join(dir, n)).size, 0); } catch { return 0; } };

// What a site that did not continue a file says now: 'restart' (the whole file, every time), 'expired' (a web page, a
// refusal, or a file of another size), 'wait' (it continues files after all, or does not answer).
async function resumeAnswer(job) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const { referer, cookie } = job.option;
    const r = await fetch(job.url, { headers: { 'User-Agent': BROWSER_UA, Range: 'bytes=1-', ...(referer ? { Referer: referer } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(await authHeaders(job.url)) }, signal: controller.signal, redirect: 'follow' });
    if (r.status === 206) return 'wait';
    if (!r.ok) return ['network', 'ratelimit'].includes(rules.codeOfStatus(r.status)) ? 'wait' : 'expired';
    const size = Number(r.headers.get('content-length')) || 0;
    if (size && job.size && size !== job.size) return 'expired';
    if (/text\/html|application\/xhtml/i.test(r.headers.get('content-type') || '') && !/\.x?html?$/i.test(job.option.name || '')) return 'expired';
    return 'restart';
  } catch { return 'wait'; } finally { clearTimeout(timer); controller.abort(); }
}

async function downloadFileOnce(job, opts = {}) {
  const { option } = job;
  const dir = opts.dir || partialDirOf(job);
  fs.mkdirSync(dir, { recursive: true });
  job.partialDir = dir;
  // Stop before writing when the file cannot fit: a half file that filled the drive helps nobody. Parts already
  // downloaded (a resumed file) count as written.
  if (!job.size) job.size = await headSize(job).catch(() => 0);
  if (job.size) {
    const free = freeBytes(dir);
    const have = dirSize(dir);
    if (free !== null && free + have < job.size + MIN_FREE) throw spaceError(job.size - have, dir);
  }
  const args = [
    '--dir', dir, '--continue=true', '--disable-ipv6=true', '--auto-save-interval=1', ...layoutArgs(job),
    '--file-allocation=none', '--auto-file-renaming=false', '--allow-overwrite=true', '--remote-time=true',
    '--content-disposition-default-utf8=true', '--max-tries=5', '--retry-wait=3', '--connect-timeout=20', '--timeout=60',
    '--summary-interval=1', '--console-log-level=warn', '--download-result=hide', '--user-agent', BROWSER_UA,
    ...(queueCfg.proxy ? [`--all-proxy=${queueCfg.proxy}`] : []),
    ...(cookieState.count && fs.existsSync(BROWSER_COOKIES) ? ['--load-cookies', BROWSER_COOKIES] : []),
  ];
  if (speedLimitOf(job)) args.push(`--max-download-limit=${speedLimitOf(job)}K`);
  if (option.referer) args.push('--referer', option.referer);
  if (option.cookie) args.push(`--header=Cookie: ${option.cookie}`);
  // A saved site login goes to aria2 on stdin (an input file read from "-"), never in its command line. Mirrors are
  // more links to the same download, so its connections spread over them; with a login, only mirrors that use the
  // same login are given (aria2 sends one user and password to every link of a download).
  const creds = await logins.credentials(job.url).catch(() => null);
  const mirrors = [];
  for (const m of job.mirrors || []) {
    const c = await logins.credentials(m).catch(() => null);
    if ((c ? c.id : '') === (creds ? creds.id : '') && (!option.cookie || sameHost(job.url, m))) mirrors.push(m);
  }
  let input;
  if (creds) {
    args.push('--input-file=-');
    input = `${[job.url, ...mirrors].join('\t')}\n${option.name ? ` out=${option.name}\n` : ''} http-user=${creds.user}\n http-passwd=${creds.password}\n`;
  } else {
    if (option.name) args.push('--out', option.name);
    args.push('--', job.url, ...mirrors);
  }
  job.stage = 'download';
  job.simple = null;
  job.connections = 0;
  job.lineAt = 0;
  let httpStatus = 0;
  settleControlFiles(dir);
  if (!job.earlyDone) dropUnsafeParts(dir);
  // Finished while its Save-as window was still open (see startEarly): only the move is left.
  if (!job.earlyDone) try {
    await runTool(job, ARIA2, args, {
      input,
      onLine: (line) => {
        job.lineAt = Date.now();
        const st = /status=(\d{3})|errorCode=3\b/.exec(line);
        if (st) httpStatus = Number(st[1]) || 404;
        const m = line.match(/\[#\w+ ([\d.]+)(\w+)\/([\d.]+)(\w+)\((\d+)%\)(?: CN:(\d+))?(?: DL:([\d.]+)(\w+))?(?: ETA:(\S+?))?\]/);
        if (!m) return;
        job.connections = Number(m[6]) || 0;
        if (job.connections > 1) job.resumable = true;
        job.percent = Number(m[5]);
        job.total = toBytes(m[3], m[4]);
        job.speed = m[7] ? toBytes(m[7], m[8]) : 0;
        job.eta = etaSeconds(m[9]);
      },
    });
  } catch (e) {
    settleControlFiles(dir);
    const after = rules.afterAria2(e, httpStatus, partBytes(dir));
    e.code = after.code === 'expired' ? 'network' : after.code;
    if (job.cancelled || opts.early) throw e;
    // A file host's link that dies after bytes were written has expired: the parts stay for a fresh link (K7),
    // instead of the plain-request retry below, which would start over.
    if (after.code === 'expired') throw Object.assign(new Error(`The link expired (HTTP ${httpStatus}). Paste a fresh link to continue from where it stopped.`), { code: 'expired' });
    // The plain request below starts the file over: never when a lost connection left parts (aria2 wrote bytes, so
    // the site does not refuse it). The job then waits for the network and continues from them (3.16: any parts).
    if (after.next === 'stop' || after.next === 'wait') throw e;
    // The site answered a request for the rest with the whole file. Asked once more: a site that really cannot continue
    // starts over (waiting would never end); a page or another size means the link expired, and the parts stay.
    if (after.next === 'restart') {
      const again = await resumeAnswer(job);
      if (again === 'expired') throw Object.assign(new Error('The link expired (the site sent something else). Paste a fresh link to continue from where it stopped.'), { code: 'expired' });
      if (again === 'wait' || job.cancelled) throw Object.assign(e, { code: 'network' });
    }
    // Some hosts refuse aria2's ranged, multi-connection requests, or answer 404 to a request without the right
    // Referer; a plain single request with the Referer variants usually works. If it fails the same way, say so.
    try { await simpleDownload(job, dir); } catch (e2) { throw e2.code === 'network' && e.code === 'unavailable' ? e : e2; }
  }
  settleControlFiles(dir);
  // aria2 wrote to a device (a link that ends in "NUL"): a plain request saves it under a clean name.
  if (!partBytes(dir) && !job.earlyDone && !job.simple && !opts.early) await simpleDownload(job, dir);
  // Should the helper stop before the file is moved, these bytes are known to be complete.
  try { fs.writeFileSync(path.join(dir, FINISHED_NOTE), String(partBytes(dir))); } catch { /* it starts over then */ }
  if (opts.early) { job.earlyDone = true; job.speed = 0; job.eta = 0; return; }
  job.earlyDone = false;
  const name = fs.readdirSync(dir).find((n) => !/\.aria2(__temp)?$/.test(n));
  if (!name) throw Object.assign(new Error('no file'), { code: 'unavailable' });
  job.title = name;
  job.file = freeName(job.out, name, job.force);
  moveFile(path.join(dir, name), job.file);
  fs.rm(dir, { recursive: true, force: true }, () => {});
}

/* ---------- speech to text (whisper.cpp, on this PC) ---------- */

function nvidiaInfo() {
  const r = require('child_process').spawnSync('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader'], { encoding: 'utf8', windowsHide: true, timeout: 8000 });
  if (r.status !== 0 || !r.stdout) return null;
  const [name, driver] = r.stdout.trim().split(',').map((x) => x.trim());
  return { name, driver, cuda12: parseFloat(driver) >= 551 };
}

const whisperBinary = () => (fs.existsSync(WHISPER_CUDA) && nvidiaInfo() ? WHISPER_CUDA : WHISPER);

// Downloads and unpacks the CUDA build as a job, so the window shows its progress like any download.
async function installGpuWhisper(job) {
  const zip = path.join(job.tmp, 'whisper-cuda.zip');
  job.stage = 'download';
  await runTool(job, ARIA2, ['--dir', job.tmp, '--out', 'whisper-cuda.zip', '--disable-ipv6=true', '--max-connection-per-server=16', '--split=16', '--min-split-size=1M',
    '--file-allocation=none', '--allow-overwrite=true', '--summary-interval=1', '--console-log-level=warn', '--download-result=hide', '--max-tries=5', '--retry-wait=3', '--', WHISPER_CUDA_URL],
  { onLine: (line) => { const m = line.match(/\((\d+)%\)(?: CN:\d+)?(?: DL:([\d.]+)(\w+))?/); if (m) { job.percent = Number(m[1]); job.speed = m[2] ? toBytes(m[2], m[3]) : 0; } } });
  job.stage = 'process';
  const unpacked = path.join(job.tmp, 'unpacked');
  fs.mkdirSync(unpacked, { recursive: true });
  await runTool(job, 'tar.exe', ['-xf', zip, '-C', unpacked]);
  const found = (function find(dir) { for (const n of fs.readdirSync(dir)) { const p = path.join(dir, n); if (n.toLowerCase() === 'whisper-cli.exe') return dir; if (fs.statSync(p).isDirectory()) { const r = find(p); if (r) return r; } } return null; }(unpacked));
  if (!found) throw Object.assign(new Error('whisper-cli.exe not in the archive'), { code: 'engine' });
  fs.rmSync(WHISPER_CUDA_DIR, { recursive: true, force: true });
  fs.renameSync(found, WHISPER_CUDA_DIR);
  job.file = WHISPER_CUDA;
  job.title = 'GPU speech engine';
}

async function ensureModel(job, key) {
  const model = WHISPER_MODELS[key] || WHISPER_MODELS.turbo;
  const file = path.join(MODELS, model.file);
  if (fs.existsSync(file) && fs.statSync(file).size === model.size) return file;
  fs.mkdirSync(MODELS, { recursive: true });
  job.stage = 'model';
  job.percent = 0;
  await runTool(job, ARIA2, [
    '--dir', MODELS, '--out', `${model.file}.part`, '--continue=true', '--disable-ipv6=true', '--auto-save-interval=1',
    '--max-connection-per-server=16', '--split=16', '--min-split-size=1M', '--file-allocation=none', '--allow-overwrite=true',
    '--summary-interval=1', '--console-log-level=warn', '--download-result=hide', '--max-tries=5', '--retry-wait=3',
    '--', `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${model.file}`,
  ], { onLine: (line) => { const m = line.match(/\((\d+)%\)(?: CN:\d+)?(?: DL:([\d.]+)(\w+))?/); if (m) { job.percent = Number(m[1]); job.speed = m[2] ? toBytes(m[2], m[3]) : 0; } } });
  if (fs.statSync(path.join(MODELS, `${model.file}.part`)).size !== model.size) throw Object.assign(new Error('model download incomplete'), { code: 'network' });
  fs.renameSync(path.join(MODELS, `${model.file}.part`), file);
  return file;
}

// Turns any media file into an SRT with whisper.cpp. Arabic needs the turbo model to be usable.
async function transcribeFile(job, source, lang, modelKey) {
  const model = await ensureModel(job, modelKey);
  const wav = path.join(job.tmp, 'speech.wav');
  job.stage = 'process';
  await runTool(job, FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-protocol_whitelist', 'file', '-i', source, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
  job.stage = 'transcribe';
  job.percent = 0;
  const threads = Math.max(2, Math.min(12, os.cpus().length - 2));
  const args = ['-m', model, '-l', WHISPER_LANGS.includes(lang) ? lang : 'auto', '-t', String(threads), '-osrt', '-of', path.join(job.tmp, 'speech'), '-pp', '-np', '-ml', '84', '-sow', '-bs', '5', '-f', wav];
  const binary = whisperBinary();
  try {
    await runTool(job, binary, args, { onLine: (line) => { const m = line.match(/progress\s*=\s*(\d+)%/); if (m) job.percent = Math.min(99, Number(m[1])); } });
  } catch (e) {
    // A GPU build that cannot start (old driver, missing DLL) must not stop the work.
    if (binary === WHISPER || job.cancelled) throw e;
    job.percent = 0;
    await runTool(job, WHISPER, args, { onLine: (line) => { const m = line.match(/progress\s*=\s*(\d+)%/); if (m) job.percent = Math.min(99, Number(m[1])); } });
  }
  const srt = path.join(job.tmp, 'speech.srt');
  if (!fs.existsSync(srt) || !fs.readFileSync(srt, 'utf8').includes('-->')) throw Object.assign(new Error('no speech found'), { code: 'nosubs' });
  return srt;
}

// A transcript as its own job: the audio is fetched (and cut) first, then written as SRT beside the video files.
// Writes a translated copy of an SRT next to the original, keeping the timing.
async function translateSrtFile(job, srtPath, from, to) {
  job.stage = 'translate';
  job.percent = 0;
  const text = fs.readFileSync(srtPath, 'utf8');
  const out = await translate.translateSrt(text, from === 'auto' ? 'auto' : from, to, (p) => { job.percent = Math.min(99, p * 100); });
  const target = srtPath.replace(/(\.[a-z]{2,4})?\.srt$/i, `${to === from ? '' : `.${to}`}.srt`).replace(/\.srt$/, '.srt');
  const file = target === srtPath ? srtPath.replace(/\.srt$/, `.${to}.srt`) : target;
  fs.writeFileSync(file, out);
  return file;
}

async function downloadTranscript(job) {
  const { lang, model, range } = job.option;
  const args = [...commonArgs(job), '--no-quiet', '--newline', '-f', 'ba/b', '-x', '--audio-format', 'wav',
    '--postprocessor-args', 'ffmpeg:-ac 1 -ar 16000', '--print', 'after_move:OXDONE|%(filepath)s', '--print', 'video:OXTITLE|%(id)s|%(title)s', '--no-simulate',
    '-P', job.tmp, '-o', `%(title).140B [%(id)s]${rangeTag(range)}.%(ext)s`];
  if (range) args.push('--download-sections', `*${range.start}-${range.end}`, '--force-keyframes-at-cuts');
  args.push('--', job.url);
  await runTool(job, YTDLP, args, { onLine: (l) => handleLine(job, l) });
  if (!job.file) throw Object.assign(new Error('no audio'), { code: 'engine' });
  const audio = job.file;
  job.file = '';
  const srt = await transcribeFile(job, audio, lang, model);
  job.file = path.join(job.out, `${path.basename(audio, path.extname(audio))} ${lang === 'auto' ? 'ai' : lang}.srt`);
  moveFile(srt, job.file);
  if (job.option.translateTo) job.extra = await translateSrtFile(job, job.file, lang, job.option.translateTo);
}

async function downloadSubtitle(job) {
  const { lang, range } = job.option;
  const file = await fetchSubtitle(job, lang, range, `%(title).140B [%(id)s]${rangeTag(range)}`);
  job.file = path.join(job.out, path.basename(file));
  moveFile(file, job.file);
  if (job.option.translateTo) job.extra = await translateSrtFile(job, job.file, lang, job.option.translateTo);
}

function pump() {
  // Every queue has its own "at once"; "Start now" downloads belong to the main queue.
  const busy = {};
  for (const j of jobs.values()) if (j.status === 'running' && !pausingNow(j) && !cancellingNow(j)) { const k = qid(queueOf(j.queue)); busy[k] = (busy[k] || 0) + 1; }
  // While a game runs with "pause downloads", nothing new starts either.
  const waiting = gamingHolds() ? [] : [...jobs.values()].filter((j) => j.status === 'queued').sort((a, b) => a.order - b.order);
  for (const job of waiting) {
    const q = queueOf(job.queue); const k = qid(q);
    if ((busy[k] || 0) >= q.maxParallel) continue;
    // A job waiting for its retry time stays queued but is not started yet; "later" waits for its queue to start.
    if (job.notBefore > Date.now() || (job.later && !q.running)) continue;
    startJob(job);
    if (job.later) q.startedSome = true;
    busy[k] = (busy[k] || 0) + 1;
  }
  // A queue that ran and has nothing left stops, and the app may do what was chosen for it ("when done").
  for (const q of allQueues()) {
    if (q.running && q.startedSome && ![...jobs.values()].some((j) => j.later && qid(queueOf(j.queue)) === qid(q) && ['queued', 'running', 'asking'].includes(j.status))) {
      Object.assign(q, { running: false, startedSome: false, finishedAt: Date.now() });
      // 3.16: what this run did, kept on the queue and in the history list.
      const run = q.run || { done: [], failed: [] };
      q.report = { queue: qid(q), name: (q === queueCfg ? queueCfg.name : q.name) || (q === queueCfg ? 'Main queue' : 'Queue'), at: q.finishedAt, done: run.done, failed: run.failed, drives: drives().map((d) => ({ drive: d.drive, free: d.free, total: d.total })) };
      q.run = null;
      saveQueueCfg();
      try { addReportToHistory(q.report); } catch { /* disk */ }
    }
  }
  pruneJobs();
  saveQueue();
}

// The speed limit for one download in KB/s (0 = none): its own limit, and the global one shared by those running.
function speedLimitOf(job) {
  const n = Math.max(1, [...jobs.values()].filter((j) => j.status === 'running').length);
  const total = effectiveLimit();
  const shared = total ? Math.max(8, Math.floor(total / n)) : 0;
  const own = job.limit || 0;
  return own && shared ? Math.min(own, shared) : own || shared;
}
// The speed rule in force now, if any. A rule that crosses midnight belongs to the day it started.
function currentRule(now = new Date()) {
  const mins = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const m = now.getHours() * 60 + now.getMinutes();
  for (const r of queueCfg.speedRules) {
    const f = mins(r.from); const t = mins(r.to);
    let day = null;
    if (f < t) { if (m >= f && m < t) day = now.getDay(); } else if (m >= f) day = now.getDay(); else if (m < t) day = (now.getDay() + 6) % 7;
    if (day !== null && (!r.days.length || r.days.includes(day))) return r;
  }
  return null;
}
// The app reports a fullscreen game (K10); it counts only while gaming mode is on.
let gameRunning = false;
const gamingActive = () => queueCfg.gaming.on && gameRunning;
// The whole download speed in KB/s (0 = none): gaming, then the speed rule of this hour, then the plain limit.
function effectiveLimit() {
  if (gamingActive() && queueCfg.gaming.limit) return queueCfg.gaming.limit;
  const rule = currentRule();
  return rule ? rule.limit : queueCfg.speedLimit;
}
// Running files follow a changed limit (a rule starting or ending, a game, a new setting); checked every 30 s.
let appliedLimit = null;
function applyLimit() {
  const now = effectiveLimit();
  if (appliedLimit !== null && now !== appliedLimit) reapplyLimits();
  appliedLimit = now;
}
setInterval(applyLimit, 30 * 1000).unref();
// A game started: running files pause (gaming.pause) or slow down; when it ends, the paused ones go on.
const gamingHolds = () => gamingActive() && queueCfg.gaming.pause;
function setGaming(active) {
  const wasHolding = gamingHolds();
  gameRunning = active === true;
  gamingChanged(wasHolding);
}
function gamingChanged(wasHolding) {
  const holding = gamingHolds();
  if (holding !== wasHolding) {
    for (const j of jobs.values()) {
      if (holding && j.status === 'running' && j.option.kind === 'file' && pauseJob(j)) j.gamingPaused = true;
      if (!holding && j.gamingPaused) {
        j.gamingPaused = false;
        if (j.status === 'paused') resumeJob(j, { keepLater: true });
        else if (j.pausing) Object.assign(j, { pausing: false, requeue: true });
      }
    }
  }
  applyLimit();
  pump();
}
// A new limit reaches running files at once: aria2 stops and continues from its parts with the new limit.
function reapplyLimits() {
  for (const j of jobs.values()) {
    if (j.status !== 'running' || j.option.kind !== 'file' || !j.proc || j.stage !== 'download' || j.cancelled) continue;
    j.requeue = true; j.cancelled = true; killTree(j.proc);
  }
}

// Connection problems get three more tries, spaced out, before a job is given up.
const RETRY_DELAYS = [10000, 30000, 60000];
const NET_DELAYS = (process.env.KD_TEST_NET_DELAYS || '10000,30000,60000,120000,300000').split(',').map(Number);
const NET_RETRY_FOR = Number(process.env.KD_TEST_NET_FOR) || 24 * 3600 * 1000;
const NET_FRESH_RUN = 5 * 60 * 1000;

// Stock clips can be converted for the timeline, or get a small proxy beside them, after they are saved.
async function finishClip(job) {
  const source = job.file;
  if (job.option.edit) {
    job.file = '';
    const converted = await finishVideo(job, source);
    job.file = converted;
  }
  if (job.option.proxy) {
    job.stage = 'proxy';
    job.percent = 0;
    const dir = path.join(job.out, 'Proxies');
    fs.mkdirSync(dir, { recursive: true });
    const proxy = path.join(dir, `${path.basename(job.file, path.extname(job.file))}.mp4`);
    const info = await probe(job.file).catch(() => ({ duration: 0 }));
    await runTool(job, FFMPEG, ['-hide_banner', '-loglevel', 'error', '-nostats', '-y', '-protocol_whitelist', 'file', '-i', job.file, '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', 'scale=-2:540,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-progress', 'pipe:1', proxy], {
      onLine: (line) => { const m = line.match(/^out_time_(?:us|ms)=(\d+)/); if (m && info.duration) job.percent = Math.min(99, (Number(m[1]) / 1e6 / info.duration) * 100); },
    });
    job.extra = `${job.extra ? `${job.extra} · ` : ''}proxy in Proxies`;
  }
}

/* ---------- after a file is saved: checksum (K4), Defender scan (K5), extract (K6) ---------- */

// { algo, value } in hex; the algorithm follows from the length when it is not given. Anything else = null.
function validChecksum(c) {
  if (!c || typeof c !== 'object') return null;
  const value = String(c.value || '').replace(/\s+/g, '').toLowerCase();
  const algo = c.algo === 'md5' || c.algo === 'sha256' ? c.algo : { 32: 'md5', 64: 'sha256' }[value.length];
  return algo && /^[a-f0-9]+$/.test(value) && value.length === (algo === 'md5' ? 32 : 64) ? { algo, value } : null;
}
function hashFile(file, algo) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash(algo);
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}
// Defender's own command-line scanner, hidden. Exit 0 = clean, 2 = threat found: then it runs once more with
// remediation so Defender quarantines the file. Never adds exclusions or changes any Defender setting.
function runDefender(file, remediate) {
  return new Promise((resolve) => {
    const args = ['-Scan', '-ScanType', '3', '-File', file, ...(remediate ? [] : ['-DisableRemediation'])];
    const proc = spawn(MPCMDRUN, args, { windowsHide: true, stdio: 'ignore' });
    const timer = setTimeout(() => killTree(proc), 10 * 60 * 1000);
    proc.on('error', () => { clearTimeout(timer); resolve(-1); });
    proc.on('close', (code) => { clearTimeout(timer); resolve(code); });
  });
}
async function scanFile(file) {
  if (!fs.existsSync(MPCMDRUN)) return 'skipped';
  const code = await runDefender(file, false);
  const result = code === 0 ? 'clean' : code === 2 ? 'infected' : 'error';
  if (result === 'infected') await runDefender(file, true);
  try { fs.appendFileSync(SCANS_LOG, `${JSON.stringify({ time: new Date().toISOString(), file, result })}\n`); } catch { /* disk */ }
  return result;
}
const extractOn = (category) => queueCfg.extract.cats[category] === true || (category === 'compressed' && queueCfg.extract.cats.archives === true);

async function afterDownload(job) {
  if (!job.file || !fs.existsSync(job.file)) return;
  if (job.checksum) {
    job.verify = 'running';
    try { job.verify = (await hashFile(job.file, job.checksum.algo)) === job.checksum.value ? 'ok' : 'bad'; } catch { job.verify = 'bad'; }
  }
  if (job.option.kind === 'file' && queueCfg.scanAfter !== false) {
    job.scan = 'running';
    job.scan = await scanFile(job.file);
    if (job.scan === 'infected') job.extra = 'Windows Defender found a threat and quarantined the file.';
  }
  if (job.verify === 'bad' || job.scan === 'infected' || !fs.existsSync(job.file)) return;
  // A damaged archive is reported, and not extracted.
  if (queueArchiveTest(job.file)) {
    await archiveFinished(job.file);
    if (job.archive && job.archive.state === 'bad') return;
  }
  if (!job.file || !fs.existsSync(job.file)) return;
  if (!extractOn(categoryOf(path.basename(job.file), job.option.kind))) return;
  let x;
  try { x = mod('extract'); } catch { return; }
  if (!x.isArchive(job.file)) return;
  try {
    const r = await x.extract(job.file, { deleteAfter: queueCfg.extract.deleteAfter });
    job.extracted = { ok: Boolean(r && r.ok), dir: (r && r.dir) || '', error: (r && r.error) || '' };
  } catch (e) {
    job.extracted = { ok: false, dir: '', error: String(e && e.message || e).slice(0, 300) };
  }
}

/* ---------- archive test after download (3.16) ---------- */
// One at a time, at the lowest priority, and never while a game runs or while a download writes to the same drive:
// a test that has to give way stops and starts again from the beginning later.
const archiveQueue = []; // files waiting
let archiveRun = null; // { file, handle, stopped }
const archiveWaiters = new Map(); // file -> [resolve]
const ARCHIVE_FINAL = ['ok', 'bad', 'skipped'];
function setArchive(file, state, detail = '') {
  const a = { state, detail: String(detail || '').slice(0, 300) };
  for (const j of jobs.values()) if (j.file === file) j.archive = a;
  const h = history.find((x) => !isReport(x) && x.file === file);
  if (state === 'bad' && h && !(h.archive && h.archive.state === 'bad')) addNotice({ kind: 'archive', file, detail: a.detail, entry: h.id });
  if (state === 'ok') dropNotices((n) => n.kind === 'archive' && n.file === file);
  if (h && (!h.archive || h.archive.state !== a.state || h.archive.detail !== a.detail)) { h.archive = a; try { saveHistory(); } catch { /* disk */ } }
  if (ARCHIVE_FINAL.includes(state)) { for (const r of archiveWaiters.get(file) || []) r(a); archiveWaiters.delete(file); }
}
const archiveFinished = (file) => new Promise((resolve) => { archiveWaiters.set(file, [...(archiveWaiters.get(file) || []), resolve]); });
// Queues a finished file for the test. False when it is not an archive or the test is switched off.
function queueArchiveTest(file) {
  if (!file || queueCfg.archiveTest === false || !mod('archive').isTestable(file)) return false;
  if (!archiveQueue.includes(file) && !(archiveRun && archiveRun.file === file)) archiveQueue.push(file);
  setArchive(file, 'waiting', '');
  archiveTick();
  return true;
}
// Why a test may not run now ('' = it may).
function archiveBlocker(file) {
  if (gamingActive()) return 'a game is running';
  const drive = driveOf(file).toUpperCase();
  const writing = [...jobs.values()].some((j) => j.status === 'running' && !stopping(j) && [j.partialDir, j.tmp, j.out].filter(Boolean).some((p) => driveOf(p).toUpperCase() === drive));
  return writing ? `a download is writing to ${drive}` : '';
}
function lowPriority(proc) { try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_LOW); } catch { /* best effort */ } }
function archiveTick() {
  if (archiveRun) {
    const why = archiveBlocker(archiveRun.file);
    if (why && !archiveRun.stopped) { archiveRun.stopped = why; archiveRun.handle.kill(); }
    return;
  }
  while (archiveQueue.length) {
    const file = archiveQueue[0];
    if (!fs.existsSync(file)) { archiveQueue.shift(); setArchive(file, 'skipped', 'the file is not there any more'); continue; }
    if (queueCfg.archiveTest === false) { archiveQueue.shift(); setArchive(file, 'skipped', 'archive test is switched off'); continue; }
    const why = archiveBlocker(file);
    if (why) { setArchive(file, 'waiting', `waiting: ${why}`); return; }
    archiveQueue.shift();
    const handle = mod('archive').test(file, { force: process.env.KD_TEST_ARCHIVE_TOOL || '', onSpawn: lowPriority });
    const run = { file, handle, stopped: '' };
    archiveRun = run;
    setArchive(file, 'running', '');
    handle.promise.then((r) => {
      archiveRun = null;
      if (run.stopped || r.state === 'stopped') { archiveQueue.unshift(file); setArchive(file, 'waiting', `waiting: ${run.stopped || 'stopped'}`); } else setArchive(file, r.state, r.detail);
      setTimeout(archiveTick, 0);
    }, () => { archiveRun = null; setArchive(file, 'skipped', 'the test could not run'); setTimeout(archiveTick, 0); });
    return;
  }
}
setInterval(archiveTick, 2000).unref();

let orderSeq = 0;
function queueState() {
  const { maxParallel, speedLimit, running, categories, finishedAt, proxy } = queueCfg;
  const count = (q, st) => [...jobs.values()].filter((j) => qid(queueOf(j.queue)) === qid(q) && st(j)).length;
  const queues = allQueues().map((q) => ({ id: qid(q), name: q === queueCfg ? queueCfg.name : q.name, main: q === queueCfg, maxParallel: q.maxParallel, running: q.running, finishedAt: q.finishedAt || 0, schedule: q.schedule,
    waiting: count(q, (j) => j.later && j.status === 'queued'), active: count(q, (j) => j.status === 'running'), report: q.report || null }));
  const { speedRules, gaming, scanAfter, extract } = queueCfg;
  return { maxParallel, speedLimit, running, categories, finishedAt, proxy, connections: queueCfg.connections, waiting: queues[0].waiting, queues, speedRules, gaming, scanAfter, extract, archiveTest: queueCfg.archiveTest !== false, effectiveLimit: effectiveLimit(), gamingActive: gamingActive() };
}
// ensures: the newest MAX_KEPT_JOBS finished downloads stay listed, and every one for KEEP_LISTED after it ended, so
// whoever started a big batch (Claude's tools, the extension) still hears how each one ended.
const KEEP_LISTED = 2 * 3600 * 1000; // Claude's tools wait up to an hour
function pruneJobs(now = Date.now()) {
  const finished = [];
  for (const j of jobs.values()) {
    if (['queued', 'running', 'asking', 'paused'].includes(j.status)) { j.endedAt = 0; continue; }
    j.endedAt = j.endedAt || now; finished.push(j);
  }
  for (const j of finished.slice(0, Math.max(0, finished.length - MAX_KEPT_JOBS))) if (now - j.endedAt > KEEP_LISTED) jobs.delete(j.id);
}

async function startJob(job) {
  job.status = 'running';
  job.startedAt = Date.now();
  job.stage = 'prepare';
  job.netDown = false;
  try {
    fs.mkdirSync(job.out, { recursive: true });
    fs.mkdirSync(job.tmp, { recursive: true });
    // Media sizes are only known once the download runs: at least refuse a drive that is already nearly full.
    if (job.option.kind !== 'file') {
      for (const d of new Set([job.out, job.tmp])) { const free = freeBytes(d); if (free !== null && free < MIN_FREE * 2) throw spaceError(MIN_FREE * 2, d); }
    }
    if (job.option.kind === 'thumbnail') await downloadThumbnail(job);
    else if (job.option.kind === 'subtitle') await downloadSubtitle(job);
    else if (job.option.kind === 'frame') await downloadFrame(job);
    else if (job.option.kind === 'file') { await downloadFile(job); if (job.option.finish) await finishStock(job); if (job.option.edit || job.option.proxy) await finishClip(job); }
    else if (job.option.kind === 'transcribe') await downloadTranscript(job);
    else if (job.option.kind === 'gpu-whisper') await installGpuWhisper(job);
    else await downloadMedia(job);
    job.status = 'done';
    job.stage = 'process';
    job.percent = 100;
    addHistory(job);
    afterDownload(job).catch(() => {});
  } catch (e) {
    // Sites break yt-dlp often and a fresh engine usually fixes it, so update once and try again.
    if (!job.cancelled && e.code === 'engine' && !job.retried) {
      job.retried = true;
      job.stage = 'update';
      job.percent = 0;
      await startUpdate();
      if (!job.cancelled && updateState.ok) {
        fs.rmSync(job.tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
        Object.assign(job, { status: 'queued', stage: 'prepare', file: '', pass: 0, proc: null });
        pump();
        return;
      }
    }
    // Dropped connections and busy sites: wait, then try again, keeping any partial file.
    // A lost connection (Wi-Fi gone, the PC slept, the line is down) is waited out for a day, so a download left
    // alone for days carries on when the network is back; a run that went well for 5 minutes starts the count anew.
    if (!job.cancelled && e.code === 'network' && job.startedAt && Date.now() - job.startedAt > NET_FRESH_RUN) { job.attempts = 0; job.netSince = 0; job.netAssumed = false; }
    const netWait = !job.cancelled && e.code === 'network' && Date.now() - (job.netSince || Date.now()) < NET_RETRY_FOR;
    if (!job.cancelled && rules.shouldRetry(e.code, job.attempts, netWait, RETRY_DELAYS.length)) {
      job.attempts = (job.attempts || 0) + 1;
      if (e.code === 'network' && !job.netSince) job.netSince = Date.now();
      // The first lost connection of an outage counts as "the host is down": the first probe that reaches it again
      // starts the download at once, even when no probe happened to run while it was down (a short outage, a busy
      // PC). Later failures of the same outage wait their normal time unless a probe sees the host down.
      if (e.code === 'network' && !job.netAssumed) { job.netDown = true; job.netAssumed = true; }
      const delay = e.code === 'network' ? NET_DELAYS[Math.min(job.attempts, NET_DELAYS.length) - 1] : RETRY_DELAYS[job.attempts - 1];
      const of = e.code === 'network' ? '' : ` of ${RETRY_DELAYS.length}`;
      Object.assign(job, { status: 'queued', stage: 'retry', percent: job.option.kind === 'file' ? job.percent : 0, speed: 0, eta: 0, proc: null, file: '', notBefore: Date.now() + delay, extra: `retry ${job.attempts}${of} in ${delay / 1000}s (${mask(e.message).slice(0, 80)})` });
      setTimeout(pump, delay + 100);
      saveQueue();
      return;
    }
    // A pasted or captured link that no site extractor knows is probably a plain file.
    if (!job.cancelled && job.fallbackToFile && job.option.kind === 'video' && !['login', 'drm', 'disk', 'ratelimit'].includes(e.code)) {
      fs.rmSync(job.tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
      job.option = { kind: 'file', name: '', referer: '' };
      job.label = jobLabel(job.option);
      job.key = '';
      Object.assign(job, { status: 'queued', stage: 'prepare', file: '', pass: 0, proc: null, fallbackToFile: false });
      pump();
      return;
    }
    if (job.requeue) {
      Object.assign(job, { status: 'queued', stage: 'prepare', cancelled: false, requeue: false });
    } else if (job.pausing) {
      // Paused by the user: the parts stay where they are and the download continues from there on Resume.
      Object.assign(job, { status: 'paused', cancelled: false, pausing: false });
    } else if (job.cancelled) {
      job.status = 'cancelled';
    } else {
      job.status = 'error';
      job.error = mask(e.message);
      job.errorCode = e.code || 'unknown';
      job.space = e.space || null;
      // A file that stopped for space opens its window by itself, with the drives and a folder picker.
      if (job.space && job.option.kind === 'file' && appOnline()) runInApp('dl.show', { id: job.id }, 5000).catch(() => {});
    }
  }
  job.speed = 0;
  job.eta = 0;
  job.proc = null;
  cleanupTmp(job);
  // A plain file's parts: gone when cancelled, kept and listed (resume or delete) when it failed, forgotten when done.
  if (job.partialDir) {
    if (job.status === 'cancelled') removePartial(job.partialDir);
    else if (job.status === 'error' || job.status === 'paused') rememberUnfinished(job);
    else forgetUnfinished(job.partialDir);
  }
  // A queue's run remembers what it finished and what failed, for its report.
  if (job.later && ['done', 'error'].includes(job.status)) {
    const q = queueOf(job.queue);
    if (q.run) { if (job.status === 'done') q.run.done.push({ title: job.title, file: job.file }); else q.run.failed.push({ title: job.title, error: job.error }); }
  }
  if (job.removeWhenStopped && job.status !== 'queued') jobs.delete(job.id);
  job.removeWhenStopped = false;
  pump();
}

function validRange(range) {
  if (!range || typeof range !== 'object') return null;
  const start = Number(range.start);
  const end = Number(range.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > 1e7) return null;
  return { start, end };
}

const validLang = (lang) => typeof lang === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,24}$/.test(lang);

function validOption(option) {
  if (!option || typeof option !== 'object') return null;
  const range = option.range ? validRange(option.range) : null;
  if (option.range && !range) return null;
  if (option.kind === 'audio' && Object.prototype.hasOwnProperty.call(AUDIO, option.format)) {
    return { kind: 'audio', format: option.format, range };
  }
  if (option.kind === 'thumbnail') return { kind: 'thumbnail' };
  if (option.kind === 'file') {
    const name = cleanFileName(option.name);
    // The browser extension sends the page's cookies for links that only work while logged in (cPanel, Drive, intranets).
    const cookie = typeof option.cookie === 'string' ? option.cookie.replace(/[\r\n\u0000-\u001f]/g, '').trim().slice(0, 16384) : '';
    // What the browser saw for this download, so the helper can refuse a page that replaced the file.
    const expect = option.expect && typeof option.expect === 'object'
      ? { contentType: String(option.expect.contentType || '').slice(0, 200), disposition: String(option.expect.disposition || '').slice(0, 500) }
      : null;
    return { kind: 'file', name, referer: validUrl(option.referer) || '', ...(cookie && cookie.includes('=') ? { cookie } : {}), ...(expect && (expect.contentType || expect.disposition) ? { expect } : {}) };
  }
  const time = Number(option.time);
  if (option.kind === 'frame' && Number.isFinite(time) && time >= 0 && time <= 1e7) return { kind: 'frame', time: Math.round(time * 10) / 10 };
  const translateTo = TRANSLATE_LANGS.includes(option.translateTo) ? option.translateTo : '';
  if (option.kind === 'subtitle' && validLang(option.lang)) return { kind: 'subtitle', lang: option.lang, range, translateTo };
  if (option.kind === 'transcribe') {
    return { kind: 'transcribe', lang: WHISPER_LANGS.includes(option.lang) ? option.lang : 'auto', model: WHISPER_MODELS[option.model] ? option.model : 'turbo', range, translateTo };
  }
  if (option.kind === 'gpu-whisper') return { kind: 'gpu-whisper' };
  const height = Number(option.height);
  if (option.kind === 'video' && Number.isInteger(height) && height > 0 && height <= MAX_HEIGHT) {
    let subs = null;
    if (option.subs) {
      if (!validLang(option.subs.lang) || !['embed', 'burn', 'srt'].includes(option.subs.mode)) return null;
      subs = { lang: option.subs.lang, mode: option.subs.mode };
      if (TRANSLATE_LANGS.includes(option.subs.translateTo) && option.subs.translateTo !== option.subs.lang) subs.translateTo = option.subs.translateTo;
      if (option.subs.source === 'whisper') {
        if (!WHISPER_LANGS.includes(option.subs.lang)) return null;
        subs.source = 'whisper';
        subs.model = WHISPER_MODELS[option.subs.model] ? option.subs.model : 'turbo';
      }
    }
    const edit = option.edit === true ? 'h264' : EDIT_FORMATS.includes(option.edit) ? option.edit : null;
    if (option.edit && !edit) return null;
    const preset = PRESETS[option.preset] ? option.preset : null;
    if (option.preset && !preset) return null;
    return { kind: 'video', height, edit, subs, range, ...(preset ? { preset } : {}), ...(option.alsoAudio === true ? { alsoAudio: true } : {}) };
  }
  return null;
}

function jobLabel(option) {
  const range = option.range ? ` · ${formatClock(option.range.start)}-${formatClock(option.range.end)}` : '';
  if (option.kind === 'thumbnail') return 'Thumbnail';
  if (option.kind === 'file') return 'File';
  if (option.kind === 'frame') return `Frame ${formatClock(option.time)}`;
  if (option.kind === 'subtitle') return `SRT ${option.lang}${option.translateTo ? ` → ${option.translateTo}` : ''}${range}`;
  if (option.kind === 'gpu-whisper') return 'GPU speech engine';
  const tr = option.translateTo ? ` → ${option.translateTo}` : '';
  if (option.kind === 'transcribe') return `AI subtitles ${option.lang}${tr}${range}`;
  if (option.kind === 'audio') return `${option.format.toUpperCase().replace('-', ' ')}${range}`;
  const extras = [PRESETS[option.preset] ? PRESETS[option.preset].label : '', option.edit ? (PRO_FORMATS[option.edit] ? PRO_FORMATS[option.edit].suffix : 'H.264') : '', option.subs ? `${option.subs.source === 'whisper' ? 'AI subs' : 'Subs'} ${option.subs.lang}${option.subs.translateTo ? `→${option.subs.translateTo}` : ''}` : ''].filter(Boolean);
  return `${option.height}p${extras.length ? ` · ${extras.join(' · ')}` : ''}${range}`;
}

function formatClock(sec) {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function createJob(url, title, option, extra = {}) {
  // A job restored after a restart keeps its id, so an open download window goes on following it.
  const id = /^[a-f0-9]{12}$/.test(String(extra.id)) && !jobs.has(extra.id) ? extra.id : crypto.randomBytes(6).toString('hex');
  const folder = safeFolder(extra.folder);
  // The base is fixed when the job is made, so switching projects later never moves a running download.
  const base = typeof extra.base === 'string' && path.isAbsolute(extra.base) ? extra.base : baseDir();
  const job = {
    id, url, option, label: jobLabel(option),
    title: String(title || url).slice(0, 200),
    videoId: String(extra.videoId || '').slice(0, 100),
    key: String(extra.key || '').slice(0, 200),
    force: extra.force === true,
    fallbackToFile: extra.fallbackToFile === true,
    folder, base,
    out: folder ? path.join(base, folder) : base,
    tmp: '',
    // 'asking': waiting for the user to choose where to save it (Save-as window in the app).
    status: extra.hold ? 'asking' : 'queued', stage: 'prepare', percent: 0, speed: 0, eta: 0, pass: 0,
    error: '', errorCode: '', file: '', proc: null, cancelled: false,
    order: ++orderSeq, later: false, limit: 0, queue: 'main',
    checksum: validChecksum(extra.checksum), verify: null, scan: null, extracted: null,
  };
  job.tmp = tmpFor(job.out, id);
  jobs.set(id, job);
  pump();
  return job;
}

// Points a job at another folder (the user's Save-as answer); its unfinished parts follow it to that drive.
function setOut(job, dir) {
  job.base = dir; job.folder = ''; job.out = dir;
  job.tmp = tmpFor(dir, job.id);
}
const fileNameOf = (job) => {
  if (job.option.name) return job.option.name;
  try { const n = decodeURIComponent(new URL(job.url).pathname.split('/').pop() || ''); if (cleanFileName(n) && /\.[a-z0-9]{1,8}$/i.test(n)) return cleanFileName(n); } catch { /* not a URL path */ }
  return cleanFileName(job.title) || 'download';
};

/* ---------- is this file here already? (3.16.2) ---------- */
const EARLY_WITH_COPY = Number(process.env.KD_TEST_EARLY_MAX) || 512 * 1024 * 1024;
function findHave(job) {
  const wanted = { url: job.url, name: fileNameOf(job), size: job.size || 0 };
  const known = rules.plainFileName(wanted.name);
  // Only entries that can match are looked up on the disk: a sleeping hard disk is not woken for the others.
  const past = history.filter((h) => !isReport(h) && h.file && (h.url === job.url || rules.plainFileName(path.basename(h.file)) === known))
    .map((h) => ({ url: h.url, file: h.file, size: h.size || 0, at: h.at || 0, bad: Boolean(h.archive && h.archive.state === 'bad'), onDisk: (() => { try { return fs.statSync(h.file).size; } catch { return -1; } })() }));
  const list = [...jobs.values()].filter((j) => j !== job && j.order < job.order && j.option.kind === 'file' && ['queued', 'running', 'paused', 'error', 'asking'].includes(j.status) && !cancellingNow(j))
    .map((j) => ({ id: j.id, url: j.url, name: fileNameOf(j), size: j.size || j.total || 0, status: shownStatus(j), percent: j.percent }));
  return rules.alreadyHave(wanted, past, list);
}
// Downloads without a window (batches, queues, "start right away"): the row gets a mark, nothing waits for it. The size
// is asked for only when a name is known already, one site at a time.
let haveChain = Promise.resolve();
function markHave(job) {
  if (job.option.kind !== 'file' || job.option.fallbackUrl || job.force) return;
  job.have = findHave(job);
  if (job.have || job.size) return;
  const name = rules.plainFileName(fileNameOf(job));
  const maybe = history.some((h) => !isReport(h) && h.file && rules.plainFileName(path.basename(h.file)) === name)
    || [...jobs.values()].some((j) => j !== job && j.order < job.order && j.option.kind === 'file' && rules.plainFileName(fileNameOf(j)) === name);
  if (!maybe) return;
  haveChain = haveChain.then(async () => {
    if (!jobs.has(job.id) || ['done', 'cancelled'].includes(job.status)) return;
    if (!job.size) job.size = await headSize(job).catch(() => 0);
    if (job.size) job.have = findHave(job);
  }).catch(() => {});
}

// Asks the app where this download should go. No answer (app closed, window ignored for 10 minutes) = the
// default folder, so nothing ever waits forever.
async function askWhere(job) {
  try {
    const file = job.option.kind === 'file';
    const size = file ? await headSize(job).catch(() => 0) : 0;
    if (size) job.size = size;
    if (file && job.status === 'asking') startEarly(job);
    if (file) job.have = findHave(job);
    const r = await runInApp('ask.save', { id: job.id, kind: file ? 'file' : 'folder', title: job.title, label: job.label, name: fileNameOf(job), dir: job.out, size, url: job.url, have: job.have || null, drives: drives(), queues: queueState().queues.map((q) => ({ id: q.id, name: q.name, main: q.main })) }, 0, { waitUser: true });
    await stopEarly(job);
    if (job.status !== 'asking') return;
    if (!r || r.cancel) {
      job.status = 'cancelled';
      // He keeps the file he has: only what this download brought goes; parts from an older try of it stay listed.
      if (job.earlyDir && r && r.keep && job.earlyOlder) { job.partialDir = job.earlyDir; rememberUnfinished(job); } else if (job.earlyDir) removePartial(job.earlyDir);
      pump(); return;
    }
    if (typeof r.dir === 'string' && path.isAbsolute(r.dir)) setOut(job, path.resolve(r.dir));
    if (file && typeof r.name === 'string') {
      const name = cleanFileName(r.name);
      if (name) job.option.name = name;
    }
    if (r.overwrite === true) job.force = true;
    if (validChecksum(r.checksum)) job.checksum = validChecksum(r.checksum);
    // "Later": into the queue; it starts with Start queue (or the scheduler), or Resume / Start now.
    if (r.later || r.queue || r.newQueue) {
      job.later = true;
      // "Add to queue": an existing queue, or one made right there in the window ("+ New queue…").
      if (typeof r.newQueue === 'string' && r.newQueue.trim() && queueCfg.queues.length < 30) {
        const q = { id: 'q' + crypto.randomBytes(4).toString('hex'), name: r.newQueue.trim().slice(0, 60), maxParallel: 2, running: false, finishedAt: 0, schedule: cleanSchedule() };
        queueCfg.queues.push(q); saveQueueCfg();
        job.queue = q.id;
      } else job.queue = qid(queueOf(r.queue));
    }
    // What arrived while the window was open goes to the chosen folder and name; the download goes on from there.
    if (job.earlyDir && job.status === 'asking') await moveParts(job, job.earlyDir, partialDirOf(job));
  } catch (e) {
    await stopEarly(job);
    // The app closed while the window was open: nothing more starts by itself; the download waits, paused, in the
    // list, with what arrived so far (in the drive that had room for it).
    if (e && e.code === 'appGone' && job.status === 'asking') { if (job.earlyDir && job.earlyDir !== partialDirOf(job)) setOut(job, job.earlyHome); job.status = 'paused'; job.extra = 'Paused: K Downloader closed before you chose where to save. Resume goes on in the usual folder.'; saveQueue(); return; }
    /* the app was not running: the usual folder */
  }
  if (job.status === 'asking') { job.status = 'queued'; pump(); }
}

/* ---------- like IDM: a file starts while its Save-as window is open ---------- */
// Into the parts folder of the usual folder, or of another drive with room. The answer moves the parts (folder and
// name), or deletes them (Cancel); "Later" keeps them for when the queue starts.
function startEarly(job) {
  if (job.option.kind !== 'file' || job.early || job.earlyDone) return;
  const need = (job.size || 0) + MIN_FREE;
  const fits = (dir) => { const f = freeBytes(dir); return f !== null && f >= need; };
  let home = fits(job.out) ? job.out : '';
  if (!home) { const d = drives().filter((x) => x.free >= need).sort((a, b) => b.free - a.free)[0]; if (d) home = path.join(`${d.drive}\\`, 'K Downloader'); }
  if (!home) return;
  job.earlyHome = home;
  job.earlyDir = partialDirOf({ ...job, out: home });
  job.earlyOlder = partBytes(job.earlyDir) > 0;
  // A file he may have already: no second big copy while he decides. It starts like any other, and rests at 512 MB; the
  // answer "Download anyway" goes on from there.
  const rest = setInterval(() => {
    if (job.have && ['have', 'list'].includes(job.have.state) && job.proc && (job.total || 0) * (job.percent || 0) / 100 >= EARLY_WITH_COPY) { clearInterval(rest); killTree(job.proc); }
  }, 250);
  job.early = downloadFileOnce(job, { early: true, dir: job.earlyDir })
    .catch((e) => { job.earlyError = (e && e.code) || 'unknown'; })
    .finally(() => { clearInterval(rest); job.early = null; job.speed = 0; job.eta = 0; });
}
async function stopEarly(job) {
  if (!job.early) return;
  killTree(job.proc);
  await job.early;
}
// Moves the parts of a download (the file and aria2's control file) to another parts folder, renamed to the file's
// name there. Parts already waiting there (the same file started before) win: the early ones are dropped.
async function moveParts(job, from, to) {
  if (!from || !fs.existsSync(from)) return;
  const names = fs.readdirSync(from);
  const data = names.find((n) => !/\.aria2(__temp)?$/.test(n));
  const name = job.option.name || data;
  if (from === to && data === name) return;
  if (from !== to && fs.existsSync(to) && fs.readdirSync(to).some((n) => !/\.aria2(__temp)?$/.test(n))) { removePartial(from); return; }
  await fs.promises.mkdir(to, { recursive: true });
  for (const n of names) {
    const target = path.join(to, data && n === data ? name : data && n.startsWith(`${data}.aria2`) ? name + n.slice(data.length) : n);
    try { await fs.promises.rename(path.join(from, n), target); } catch (e) {
      if (e.code !== 'EXDEV') throw e;
      // Another drive: copied without blocking the helper (a blocked helper is restarted by the app).
      await fs.promises.copyFile(path.join(from, n), target);
      await fs.promises.unlink(path.join(from, n));
    }
  }
  if (from !== to) { await fs.promises.rm(from, { recursive: true, force: true }).catch(() => {}); forgetUnfinished(from); }
  job.partialDir = to;
}

// Pause: a running plain-file download stops and keeps its parts (aria2 continues from them); a queued one waits.
function pauseJob(job) {
  if (job.option.kind !== 'file') return false;
  if (job.status === 'queued') { job.status = 'paused'; pump(); return true; }
  if (job.status !== 'running' || pausingNow(job)) return false;
  job.requeue = false;
  job.pausing = true;
  job.cancelled = true;
  killTree(job.proc);
  return true;
}
function resumeJob(job, { keepLater } = {}) {
  // Resumed while aria2 is still finishing its last write: it goes on as soon as that one is gone.
  if (pausingNow(job)) {
    Object.assign(job, { pausing: false, requeue: true, attempts: 0, netSince: 0, netAssumed: false, notBefore: 0, extra: '', queuePaused: false });
    if (!keepLater) job.later = false;
    return true;
  }
  if (job.status !== 'paused' && job.status !== 'error') return false;
  if (job.partialDir) forgetUnfinished(job.partialDir);
  Object.assign(job, { status: 'queued', stage: 'prepare', error: '', errorCode: '', space: null, cancelled: false, pausing: false, attempts: 0, netSince: 0, netAssumed: false, notBefore: 0, extra: '', queuePaused: false });
  // Resume pressed by the user starts it now; the queue resuming its own items keeps them in the queue.
  if (!keepLater) job.later = false;
  pump();
  return true;
}
// Restart: from the beginning, in the same folder (parts and the finished file of this download are not reused).
function restartJob(job) {
  if (['running', 'asking'].includes(job.status)) return false;
  if (job.partialDir) { removePartial(job.partialDir); forgetUnfinished(job.partialDir); job.partialDir = ''; }
  Object.assign(job, { status: 'queued', stage: 'prepare', percent: 0, speed: 0, eta: 0, total: 0, file: '', error: '', errorCode: '', space: null, cancelled: false, pausing: false, attempts: 0, notBefore: 0, extra: '', later: false, queuePaused: false, verify: null, scan: null, extracted: null, earlyDone: false });
  freshParts(job); // the old parts are still being deleted
  job.order = ++orderSeq;
  pump();
  return true;
}
// Download again: a finished file that turned out damaged, from its first byte.
// requires: a history entry whose file failed its test (archive or checksum) and whose link is still known.
// ensures:  a new download with a parts folder of its own (no old part is ever used), into the same folder and name; the
//           damaged file is replaced only when the new one is complete. null = not possible.
const freshParts = (job) => { const u = new URL(job.url); u.hash = `kd-${crypto.randomBytes(4).toString('hex')}`; job.partUrl = u.href; };
function downloadAgain(h) {
  const old = [...jobs.values()].find((j) => j.file === h.file && j.status === 'done');
  const bad = (h.archive && h.archive.state === 'bad') || (old && old.verify === 'bad');
  const url = validUrl(h.url);
  if (!bad || !url || !path.isAbsolute(h.file)) return null;
  const source = h.source && typeof h.source === 'object' ? h.source : {};
  const option = { kind: 'file', name: path.basename(h.file), referer: validUrl(source.referer) || '', ...(old && old.option.cookie ? { cookie: old.option.cookie } : {}) };
  const job = createJob(url, option.name, option, { base: path.dirname(h.file), force: true, hold: true, checksum: old && old.checksum });
  freshParts(job);
  job.status = 'queued';
  if (old) jobs.delete(old.id);
  dropNotices((n) => n.kind === 'archive' && n.file === h.file);
  pump();
  return job;
}
// Moves a waiting job one place up or down among the jobs that have not finished.
function moveInQueue(job, dir) {
  // Among the ones still waiting (running ones keep their place: they already started).
  const list = [...jobs.values()].filter((j) => ['queued', 'paused', 'asking', 'error'].includes(j.status) && qid(queueOf(j.queue)) === qid(queueOf(job.queue))).sort((a, b) => a.order - b.order);
  const i = list.indexOf(job);
  const k = i + (dir === 'up' ? -1 : 1);
  if (i < 0 || k < 0 || k >= list.length) return false;
  [job.order, list[k].order] = [list[k].order, job.order];
  pump();
  return true;
}
function startQueue(id) {
  const q = queueOf(id); const k = qid(q);
  const inQ = (j) => qid(queueOf(j.queue)) === k;
  // A new run starts its report (an already running queue keeps the one it has).
  if (!q.running || !q.run) q.run = { done: [], failed: [] };
  q.running = true; q.startedSome = false;
  // Items the queue paused when it was stopped go on again.
  for (const j of jobs.values()) if (inQ(j) && (j.status === 'paused' || pausingNow(j)) && j.queuePaused) resumeJob(j, { keepLater: true });
  saveQueueCfg();
  pump();
  // Nothing to run: it stops again at once, without a "done" (nothing was downloaded).
  if (![...jobs.values()].some((j) => inQ(j) && j.later && ['queued', 'running', 'asking'].includes(j.status))) { q.running = false; saveQueueCfg(); }
}
function stopQueue(id) {
  const q = queueOf(id); const k = qid(q);
  q.running = false; q.startedSome = false;
  for (const j of jobs.values()) {
    if (!j.later || qid(queueOf(j.queue)) !== k) continue;
    if (j.status === 'running' && j.option.kind === 'file' && pauseJob(j)) j.queuePaused = true;
  }
  saveQueueCfg();
  pump();
}

function cancelJob(job) {
  if (job.status === 'paused') {
    job.status = 'cancelled';
    if (job.partialDir) { removePartial(job.partialDir); forgetUnfinished(job.partialDir); }
    pump();
  } else if (job.status === 'queued' || job.status === 'asking') {
    job.status = 'cancelled';
    if (job.early) { const dir = job.earlyDir; killTree(job.proc); job.early.then(() => removePartial(dir)); }
    pump();
  } else if (job.status === 'running') {
    // Also right after Pause or a new speed limit: Cancel wins.
    Object.assign(job, { pausing: false, requeue: false, gamingPaused: false });
    job.cancelled = true;
    killTree(job.proc);
  }
}

function reveal(file) {
  const target = file && fs.existsSync(file) ? ['/select,', file] : [OUT];
  fs.mkdirSync(OUT, { recursive: true });
  const proc = spawn('explorer.exe', target, { windowsHide: false, detached: true, stdio: 'ignore' });
  proc.on('error', () => {});
  proc.unref();
}

const updateState = { running: false, ok: true, message: '', checked: 0 };
try {
  Object.assign(updateState, JSON.parse(fs.readFileSync(ENGINE_FILE, 'utf8')), { running: false });
} catch { /* never checked */ }

// yt-dlp downloads its own official release and checks the published SHA-256 before replacing itself.
let updating = null;
function startUpdate() {
  if (updating) return updating;
  updateState.running = true;
  updating = new Promise((resolve) => {
    const finish = (ok, message) => {
      Object.assign(updateState, { running: false, ok, message, checked: Date.now() });
      try {
        fs.writeFileSync(ENGINE_FILE, JSON.stringify({ ok, message, checked: updateState.checked }));
      } catch { /* the next start just checks again */ }
      infoCache.clear();
      updating = null;
      resolve(updateState);
    };
    const proc = spawn(YTDLP, ['--compat-options', 'no-certifi', '-U'], { windowsHide: true, env: childEnv(), cwd: TMP });
    let out = '';
    proc.stdout.on('data', (d) => { out += d; });
    proc.stderr.on('data', (d) => { out += d; });
    proc.on('error', (e) => finish(false, e.message));
    proc.on('close', (code) => finish(code === 0, out.trim().split(/\r?\n/).pop() || ''));
  });
  return updating;
}

// Checks once a day, and only while nothing is downloading, so a replaced engine never cuts a job short.
function autoUpdate() {
  if (Date.now() - updateState.checked < ENGINE_CHECK_EVERY) return;
  if ([...jobs.values()].some((j) => j.status === 'running')) return;
  startUpdate();
}

/* ---------- commands for the desktop app (its built-in browser) ---------- */

// Claude asks the helper, the helper hands the request to the app, the app answers from its browser.
const appCommands = new Map();
let appSeen = 0;
let commandSeq = 0;

const appOnline = () => Date.now() - appSeen < 5000;

// waitUser: a question for the user (the Save-as window). It waits as long as the user takes, like a Save-as box;
// it only gives up when the app itself is gone (closed or crashed) for 15 seconds.
function runInApp(type, params, timeoutMs = 30000, { waitUser = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!appOnline()) return reject(Object.assign(new Error('The K Downloader app is not running. Open it from the Start menu and try again.'), { http: 503 }));
    const id = String(++commandSeq);
    const fail = (msg, http, code) => { clearTimeout(timer); clearInterval(watch); appCommands.delete(id); reject(Object.assign(new Error(msg), { http, code })); };
    const timer = waitUser ? null : setTimeout(() => fail('The app did not answer in time.', 504, 'timeout'), timeoutMs);
    const watch = waitUser ? setInterval(() => { if (Date.now() - appSeen > 15000) fail('The K Downloader app closed before the answer.', 503, 'appGone'); }, 2000) : null;
    appCommands.set(id, { id, type, params, taken: false, finish: (err, result) => { clearTimeout(timer); clearInterval(watch); appCommands.delete(id); err ? reject(err) : resolve(result); } });
  });
}

function writeBrowserCookies(cookies) {
  const lines = ['# Netscape HTTP Cookie File', '# From the K Downloader browser. Removed when the helper stops.'];
  const hosts = new Set();
  for (const c of cookies) {
    if (!c || typeof c.name !== 'string' || typeof c.domain !== 'string') continue;
    const domain = c.domain.startsWith('.') ? c.domain : c.hostOnly ? c.domain : `.${c.domain}`;
    hosts.add(domain.replace(/^\./, ''));
    const expires = c.expirationDate ? Math.floor(c.expirationDate) : 0;
    lines.push([(c.httpOnly ? '#HttpOnly_' : '') + domain, domain.startsWith('.') ? 'TRUE' : 'FALSE', c.path || '/', c.secure ? 'TRUE' : 'FALSE', expires, c.name, String(c.value || '')].join('\t'));
  }
  fs.writeFileSync(BROWSER_COOKIES, `${lines.join('\n')}\n`);
  Object.assign(cookieState, { count: lines.length - 2, hosts: [...hosts].sort(), at: Date.now() });
  infoCache.clear();
}

process.on('exit', () => { try { fs.rmSync(BROWSER_COOKIES, { force: true }); } catch { /* gone */ } });

/* ---------- the network comes back, the PC wakes up (3.16) ---------- */

// Can this host be reached? A DNS lookup and a TCP connect, 3 s in all.
function probeHost(host, port) {
  return new Promise((resolve) => {
    let over = false;
    let sock = null;
    const done = (ok) => { if (over) return; over = true; clearTimeout(timer); if (sock) sock.destroy(); resolve(ok); };
    const timer = setTimeout(() => done(false), 3000);
    dns.lookup(host, (err, address) => {
      if (err || over) return done(false);
      sock = net.connect({ host: address, port });
      sock.once('connect', () => done(true));
      sock.once('error', () => done(false));
    });
  });
}
// Where a waiting job connects first: the proxy when one is set, otherwise the file's own host.
function probeTarget(j) {
  try {
    const u = new URL(queueCfg.proxy || j.url);
    return { host: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) || (u.protocol === 'https:' ? 443 : u.protocol.startsWith('socks') ? 1080 : 80) };
  } catch { return null; }
}
// Downloads waiting for a lost connection are probed every 5 s. One whose host did not answer before and answers
// now starts at once (a host that always answered keeps its normal wait: the problem is elsewhere).
const probing = new Set();
function probeWaiting() {
  const now = Date.now();
  const groups = new Map();
  for (const j of jobs.values()) {
    if (j.status !== 'queued' || j.stage !== 'retry' || !j.netSince || !(j.notBefore > now)) continue;
    const t = probeTarget(j);
    if (!t) continue;
    const key = `${t.host}:${t.port}`;
    if (!groups.has(key)) groups.set(key, { ...t, list: [] });
    groups.get(key).list.push(j);
  }
  if (process.env.KD_DEBUG_NET && groups.size === 0) { const w = [...jobs.values()].filter((j) => j.status === 'queued' && j.stage === 'retry'); if (w.length) console.log(`probe: none of ${w.length} waiting (${w.map((j) => `net=${Boolean(j.netSince)} in=${j.notBefore - now}`).join(', ')})`); }
  for (const [key, g] of groups) {
    if (probing.has(key)) { if (process.env.KD_DEBUG_NET) console.log(`probe ${key} still running`); continue; }
    probing.add(key);
    const at = Date.now();
    probeHost(g.host, g.port).then((ok) => {
      probing.delete(key);
      if (process.env.KD_DEBUG_NET) console.log(`probe ${key} ${ok ? 'up' : 'down'} in ${Date.now() - at} ms (${g.list.map((j) => `${j.id} down=${Boolean(j.netDown)}`).join(', ')})`);
      let woke = 0;
      for (const j of g.list) {
        if (!ok) { if (!j.netDown) console.log(`network: ${key} does not answer; ${j.id} waits for it`); j.netDown = true; continue; }
        if (j.netDown && j.status === 'queued' && j.stage === 'retry') { j.netDown = false; j.notBefore = 0; j.extra = 'the connection is back'; woke += 1; }
      }
      if (woke) { console.log(`network: ${key} answers again; ${woke} download(s) go on`); pump(); }
    });
  }
}
// The PC woke up (the app says so, or this process notices its clock jumped): waiting downloads try now, and running
// ones whose connections may have died with the sleep restart from their parts.
function wakeUp() {
  let woke = 0;
  let restarted = 0;
  for (const j of jobs.values()) {
    if (j.status === 'queued' && j.stage === 'retry' && j.notBefore > Date.now()) { j.notBefore = 0; woke += 1; }
    if (j.status === 'running' && j.option.kind === 'file' && j.stage === 'download' && j.proc && !j.simple && !j.cancelled && Date.now() - (j.startedAt || 0) > 10000) {
      j.requeue = true; j.cancelled = true; killTree(j.proc); restarted += 1;
    }
  }
  pump();
  return { woke, restarted };
}
let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  // Timers do not run while Windows sleeps: a tick 30 s late means the PC was asleep.
  if (now - lastTick > 30000) wakeUp();
  lastTick = now;
  probeWaiting();
}, 5000).unref();

/* ---------- moving a finished download to another folder or drive (3.16) ---------- */

// The same drive: renamed at once. Another drive: copied in the background (streams, the helper never blocks),
// sizes compared, then the original deleted. owners (a history entry and/or a job) show `moving` meanwhile, and
// get the new path, or `moveError` (the original stays).
function startMove(owners, dirIn) {
  const file = owners[0].file;
  if (!file || !fs.existsSync(file)) return { http: 409, error: 'The file is not there any more.' };
  if (owners.some((o) => o.moving)) return { http: 409, error: 'This file is being moved already.' };
  if (archiveRun && archiveRun.file === file) return { http: 409, error: 'The archive test is reading this file; try again when it is done.' };
  if (typeof dirIn !== 'string' || !path.isAbsolute(dirIn)) return { http: 400, error: 'Give an absolute folder.' };
  const dir = path.resolve(dirIn);
  const to = path.join(dir, path.basename(file));
  if (to.toLowerCase() === path.resolve(file).toLowerCase()) return { http: 409, error: 'The file is in that folder already.' };
  if (fs.existsSync(to)) return { http: 409, error: 'exists', file: to };
  const size = fs.statSync(file).size;
  const sameDrive = driveOf(dir).toUpperCase() === driveOf(file).toUpperCase() && process.env.KD_TEST_MOVE_COPY !== '1';
  const free = freeBytes(dir);
  if (!sameDrive && free !== null && free < size + MIN_FREE) return { http: 409, error: 'space', need: size, free };
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return { http: 409, error: `The folder cannot be made: ${e.message}` }; }
  for (const o of owners) { o.moving = { percent: 0, to }; delete o.moveError; }
  (async () => {
    let made = false;
    try {
      if (sameDrive) await fs.promises.rename(file, to);
      else {
        let copied = 0;
        const rs = fs.createReadStream(file);
        const ws = fs.createWriteStream(to, { flags: 'wx' });
        ws.once('open', () => { made = true; });
        rs.on('data', (d) => { copied += d.length; const p = size ? Math.min(99, Math.floor((copied / size) * 100)) : 99; for (const o of owners) if (o.moving) o.moving.percent = p; });
        await pipeline(rs, ws);
        const [a, b] = await Promise.all([fs.promises.stat(file), fs.promises.stat(to)]);
        if (a.size !== size || b.size !== size) throw new Error('The copy is not the same size as the original.');
        await fs.promises.unlink(file);
      }
      for (const o of owners) { o.file = to; delete o.moving; }
      const i = archiveQueue.indexOf(file);
      if (i >= 0) archiveQueue[i] = to;
      if (archiveWaiters.has(file)) { archiveWaiters.set(to, archiveWaiters.get(file)); archiveWaiters.delete(file); }
    } catch (e) {
      if (made) await fs.promises.rm(to, { force: true }).catch(() => {});
      for (const o of owners) { delete o.moving; o.moveError = `${String(e.message || e).slice(0, 200)} The file stays where it was.`; }
    }
    try { saveHistory(); } catch { /* disk */ }
  })();
  return { http: 200, moving: { percent: 0, to } };
}

// Extra links to the same file (mirrors): http(s), not this PC, not the main link, each once, at most 8.
const MAX_MIRRORS = 8;
// The request options for a mirror: the first link's cookie and referer go only to a mirror on the same host.
const sameHost = (a, b) => { try { return new URL(a).hostname.toLowerCase() === new URL(b).hostname.toLowerCase(); } catch { return false; } };
const mirrorOption = (option, main, mirror) => (sameHost(main, mirror) ? option : { ...option, cookie: undefined, referer: undefined });
function cleanMirrors(list, main) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    const u = validUrl(m);
    if (u && !LOCAL_URL.test(u) && u !== main && !out.includes(u)) out.push(u);
  }
  return out.slice(0, MAX_MIRRORS);
}

/* ---------- http ---------- */

function send(res, status, body) {
  const text = JSON.stringify(body);
  // Deliberately no Access-Control-* headers: browsers must not let web pages read these replies.
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(text);
}

function readJson(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > max) {
        reject(Object.assign(new Error('body too large'), { http: 413 }));
        req.destroy();
      } else chunks.push(d);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(body && typeof body === 'object' ? body : {});
      } catch {
        reject(Object.assign(new Error('invalid json'), { http: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function validUrl(value) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

// The helper itself, and anything else on this PC's own address, is never a download.
const LOCAL_URL = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i;
// A file name from the link's last path segment ('' when there is none: the server's name is used).
function nameFromUrl(url) {
  try { const n = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); return /\.[a-z0-9]{1,8}$/i.test(n) ? n : ''; } catch { return ''; }
}
// Tests only (the app never sets it): KD_TEST_RESOLVE="site.example=127.0.0.2:18095" sends a made-up public host to a
// local test server, because the grabber rightly refuses local addresses.
const TEST_RESOLVE = new Map(String(process.env.KD_TEST_RESOLVE || '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2));
function testHost(url) {
  if (!TEST_RESOLVE.size) return url;
  const u = new URL(url);
  return TEST_RESOLVE.has(u.host) ? `${u.protocol}//${TEST_RESOLVE.get(u.host)}${u.pathname}${u.search}` : url;
}
// A public name can point at this PC or the local network; the grabber only sees the name, so every address the
// name resolves to is checked here, before each request (redirects included).
async function refusePrivate(url) {
  const u = new URL(url);
  if (TEST_RESOLVE.has(u.host)) return;
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const { isPrivateHost } = mod('grabber');
  const addrs = await require('dns').promises.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw Object.assign(new Error(`Cannot find ${host}.`), { code: 'network' });
  if (isPrivateHost(host) || addrs.some((a) => isPrivateHost(a.address))) throw Object.assign(new Error('local or private addresses are not grabbed'), { http: 400 });
}
// One page for the site grabber, read like a browser would: redirects followed by hand (at most MAX_REDIRECTS,
// http(s) only), and only the first MAX_PAGE bytes of a page. Anything that is not a page is not read at all.
async function fetchPage(url) {
  let at = url;
  for (let hop = 0; ; hop++) {
    await refusePrivate(at);
    const res = await fetch(testHost(at), { headers: { 'User-Agent': BROWSER_UA, Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' }, redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : '';
    const type = res.headers.get('content-type') || '';
    if (location || !/html|xml|text\//i.test(type) || !res.body) {
      try { if (res.body) await res.body.cancel(); } catch { /* nothing to cancel */ }
      if (!location) return { status: res.status, type, text: '', url: at };
      const next = (() => { try { return validUrl(new URL(location, at).href); } catch { return null; } })();
      if (!next || hop >= MAX_REDIRECTS) return { status: res.status, type, text: '', url: at };
      at = next;
      continue;
    }
    const chunks = [];
    let size = 0;
    for await (const c of res.body) { chunks.push(c); size += c.length; if (size >= MAX_PAGE) break; }
    return { status: res.status, type, text: Buffer.concat(chunks).subarray(0, MAX_PAGE).toString('utf8'), url: at };
  }
}

// The script carries the token, so a page must never be able to load it. A <script> tag is the one
// cross-origin load that could expose it: fetch and iframes can't read this reply without CORS headers.
function canLoadUserscript(req) {
  return ['document', 'empty'].includes(req.headers['sec-fetch-dest']);
}

// Hands the pairing code to the Chrome extension whose id is in the link. Only the extension's own popup
// opens this page, and only a top-level navigation can load it, like the userscript.
function sendPairPage(res, extId, auto) {
  const html = `<!doctype html><meta charset="utf-8"><title>K Downloader</title>
<body style="margin:0;display:grid;place-items:center;height:100vh;background:#17181b;color:#f2f3f5;font:16px 'Segoe UI',sans-serif">
<div id="m">Connecting the Chrome extension to K Downloader...</div>
<script>
const m = document.getElementById('m');
try {
  chrome.runtime.sendMessage(${JSON.stringify(extId)}, { type: 'kd-pair', token: ${JSON.stringify(TOKEN)}, port: ${PORT}, auto: ${auto ? 'true' : 'false'} }, (r) => {
    m.textContent = r && r.ok ? 'Connected. Downloads from Chrome now go through K Downloader. You can close this tab.' : 'The extension did not answer. Make sure it is enabled in chrome://extensions and try again.';
  });
} catch (e) { m.textContent = 'Open this page from the extension\\'s own Connect button.'; }
</script>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(html);
}

function sendUserscript(res) {
  const code = fs.readFileSync(USERSCRIPT, 'utf8').replace('__KD_TOKEN__', TOKEN);
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(code);
}

function authorized(req) {
  const given = Buffer.from(String(req.headers['x-kd-token'] || ''));
  const want = Buffer.from(TOKEN);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}

async function route(req, res) {
  // Host check blocks DNS-rebinding; the token blocks every other local or web caller.
  const hostOk = [`${HOST}:${PORT}`, `localhost:${PORT}`].includes(req.headers.host);
  if (!hostOk) return send(res, 403, { error: 'forbidden' });

  const { pathname } = new URL(req.url, `http://${HOST}:${PORT}`);
  if (req.method === 'GET' && pathname === '/health') {
    return send(res, 200, { ok: true, app: 'kareem-downloader', version: VERSION });
  }
  if (req.method === 'GET' && pathname === USERSCRIPT_PATH) {
    if (!canLoadUserscript(req)) return send(res, 403, { error: 'forbidden' });
    return sendUserscript(res);
  }
  if (req.method === 'GET' && pathname === '/pair') {
    const extId = new URL(req.url, `http://${HOST}:${PORT}`).searchParams.get('ext') || '';
    if (req.headers['sec-fetch-dest'] !== 'document' || !/^[a-p]{32}$/.test(extId)) return send(res, 403, { error: 'forbidden' });
    return sendPairPage(res, extId, new URL(req.url, `http://${HOST}:${PORT}`).searchParams.get('auto') === '1');
  }
  if (!authorized(req)) return send(res, 401, { error: 'unauthorized' });

  if (req.method === 'GET' && pathname === '/ping') return send(res, 200, { ok: true, out: OUT });
  if (req.method === 'GET' && pathname === '/jobs') {
    return send(res, 200, { jobs: [...jobs.values()].map((j) => publicJob(j, wantsPaths(req))).reverse() });
  }
  // One job by id, so the browser extension can watch a download it handed over and step in if it fails.
  if (req.method === 'GET' && /^\/jobs\/[a-f0-9]{6,32}$/.test(pathname)) {
    const job = jobs.get(pathname.slice(6));
    if (!job) return send(res, 404, { error: 'not found' });
    return send(res, 200, wantsPaths(req) ? await detailedJob(job) : publicJob(job, false));
  }

  if (req.method === 'GET' && pathname === '/unfinished') return send(res, 200, { items: publicUnfinished(), keepDays: KEEP_DAYS, partials: PARTIALS });
  if (req.method === 'GET' && pathname === '/queue') return send(res, 200, queueState());
  // A batch pattern's preview (K8): how many links, the first and the last.
  if (req.method === 'GET' && pathname === '/pattern') {
    const p = new URL(req.url, `http://${HOST}:${PORT}`).searchParams.get('p') || '';
    try {
      const { count, first, last } = mod('pattern').preview(p);
      if (count > MAX_BATCH) return send(res, 400, { error: `Too many links: ${count} (the most is ${MAX_BATCH}).`, count, first, last });
      return send(res, 200, { count, first, last });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  }
  if (req.method === 'GET' && pathname === '/disk') return send(res, 200, { drives: drives(), out: { path: OUT, drive: driveOf(OUT), free: freeBytes(OUT) }, cache: { path: CACHE, drive: driveOf(CACHE), free: freeBytes(CACHE) } });
  // Disk advice (3.16): is the target a hard disk or too full, and which SSD has room. ?size=<bytes>&dir=<folder>
  if (req.method === 'GET' && pathname === '/disk/advice') {
    const sp = new URL(req.url, `http://${HOST}:${PORT}`).searchParams;
    const size = Math.max(0, Math.floor(Number(sp.get('size')) || 0));
    const dir = sp.get('dir') && path.isAbsolute(sp.get('dir')) ? path.resolve(sp.get('dir')) : OUT;
    // Only right after start, while the drive kinds are still being read: wait for them a little.
    if (!Object.keys(driveKinds).length && driveKindsLoading) await Promise.race([driveKindsLoading, new Promise((r) => setTimeout(r, 3000))]);
    return send(res, 200, diskAdvice(size, dir));
  }
  // Site logins (3.16): the passwords never leave the helper.
  if (req.method === 'GET' && pathname === '/logins') return send(res, 200, { logins: logins.list() });
  if (req.method === 'GET' && pathname === '/update') return send(res, 200, updateState);
  if (req.method === 'GET' && pathname === '/gpu') {
    const nv = nvidiaInfo();
    return send(res, 200, { nvidia: nv, installed: fs.existsSync(WHISPER_CUDA), active: whisperBinary() === WHISPER_CUDA, sizeBytes: 684000000 });
  }
  if (req.method === 'GET' && pathname === '/models') {
    const models = Object.entries(WHISPER_MODELS).map(([key, m]) => { const file = path.join(MODELS, m.file); return { key, name: m.name, sizeBytes: m.size, ready: fs.existsSync(file) && fs.statSync(file).size === m.size }; });
    return send(res, 200, { models, languages: WHISPER_LANGS, whisper: fs.existsSync(WHISPER) });
  }
  if (req.method === 'GET' && pathname === '/cookies') return send(res, 200, { count: cookieState.count, hosts: cookieState.hosts, at: cookieState.at });
  if (req.method === 'GET' && pathname === '/app/commands') {
    appSeen = Date.now();
    const pending = [...appCommands.values()].filter((c) => !c.taken);
    pending.forEach((c) => { c.taken = true; });
    return send(res, 200, { commands: pending.map((c) => ({ id: c.id, type: c.type, params: c.params })) });
  }
  if (req.method === 'GET' && pathname === '/images/providers') return send(res, 200, { providers: images.available({}, appOnline()) });
  if (req.method === 'GET' && pathname === '/videos/providers') return send(res, 200, { providers: videos.available(appOnline()) });
  if (req.method === 'GET' && pathname === '/projects') return send(res, 200, { root: PROJECTS, projects: listProjects(), current: currentProject(), buckets: BUCKETS, downloads: OUT });
  if (req.method === 'GET' && pathname === '/sources/health') return send(res, 200, sourceHealth);
  if (req.method === 'GET' && pathname === '/keys') {
    const keys = images.loadKeys(KEYS_FILE);
    // Only the last characters leave the helper; the window shows that a key is set, not the key.
    const masked = {};
    for (const [k, v] of Object.entries(keys)) masked[k] = v ? `••••${String(v).slice(-4)}` : '';
    return send(res, 200, { keys: masked });
  }
  if (req.method === 'GET' && pathname === '/notices') return send(res, 200, { notices });
  if (req.method === 'GET' && pathname === '/history') {
    // Queue reports (kind 'report') have no file. A move in progress shows its percent (and its target with paths).
    return send(res, 200, { entries: history.map((h) => ({ ...h, file: wantsPaths(req) ? h.file : undefined, exists: Boolean(h.file) && fs.existsSync(h.file), ...(h.moving && !wantsPaths(req) ? { moving: { percent: h.moving.percent } } : {}) })) });
  }

  if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
  // A batch of up to 1000 links needs more room than one request.
  const body = await readJson(req, pathname === '/download/batch' ? 2 * 1024 * 1024 : MAX_BODY);

  if (pathname === '/info') {
    const url = validUrl(body.url);
    if (!url) return send(res, 400, { error: 'invalid url', code: 'unsupported' });
    try {
      const info = await getInfo(url);
      return send(res, 200, { ...info, done: doneKeys(info.id) });
    } catch (e) {
      return send(res, 502, { error: e.message, code: e.code || 'unknown' });
    }
  }
  if (pathname === '/playlist') {
    const url = validUrl(body.url);
    if (!url) return send(res, 400, { error: 'invalid url', code: 'unsupported' });
    try {
      const list = await getPlaylist(url, { limit: body.limit, after: String(body.after || '').replace(/-/g, '') });
      return send(res, 200, list);
    } catch (e) {
      return send(res, 502, { error: e.message, code: e.code || 'unknown' });
    }
  }
  // Many plain files at once (K8 pattern, or the links chosen in K1's preview): one job each.
  if (pathname === '/download/batch') {
    let list;
    try { list = typeof body.pattern === 'string' && body.pattern ? mod('pattern').expand(body.pattern) : Array.isArray(body.urls) ? body.urls : []; } catch (e) { return send(res, 400, { error: e.message }); }
    const urls = [...new Set(list.map(validUrl).filter((u) => u && !LOCAL_URL.test(u)))];
    if (!urls.length) return send(res, 400, { error: 'No valid links.' });
    if (urls.length > MAX_BATCH) return send(res, 400, { error: `Too many links: ${urls.length} (the most is ${MAX_BATCH}).` });
    const target = typeof body.folder === 'string' && path.isAbsolute(body.folder) ? { base: path.resolve(body.folder) } : { folder: body.folder };
    const later = body.later === true || (typeof body.queue === 'string' && body.queue !== '');
    const ids = urls.map((url) => {
      const option = validOption({ kind: 'file', name: nameFromUrl(url) });
      const job = createJob(url, option.name || url, option, { ...target, hold: later });
      if (later) Object.assign(job, { later: true, queue: qid(queueOf(body.queue)), status: 'queued' });
      markHave(job);
      return job.id;
    });
    pump();
    return send(res, 200, { ids, count: ids.length });
  }
  // The links a site offers (K1): a preview only; the chosen ones come back through /download/batch.
  if (pathname === '/grab') {
    const url = validUrl(body.url);
    if (!url) return send(res, 400, { error: 'invalid url' });
    const clamp = (v, lo, hi, d) => (Number.isInteger(v) ? Math.min(Math.max(v, lo), hi) : d);
    try {
      const r = await mod('grabber').grab({
        url, depth: clamp(body.depth, 0, 3, 1), sameDomain: body.sameDomain !== false, maxFiles: clamp(body.maxFiles, 1, MAX_BATCH, 200), fetchPage,
        types: (Array.isArray(body.types) ? body.types : []).filter((x) => typeof x === 'string' && /^\.?[a-z0-9]{1,8}$/i.test(x)).map((x) => x.replace(/^\./, '').toLowerCase()),
      });
      return send(res, 200, { links: r.links || [], pages: r.pages || 0 });
    } catch (e) {
      // The grabber refuses a start address that is not http(s) or is local/private before reading anything.
      return /address/i.test(e.message) ? send(res, 400, { error: e.message }) : send(res, 502, { error: e.message, code: 'network' });
    }
  }
  if (pathname === '/download') {
    const url = validUrl(body.url);
    const option = validOption(body.option);
    if (!url || !option) return send(res, 400, { error: 'invalid request' });
    // Inside a project, a plain download with no folder of its own is a reference.
    const extra = { folder: body.folder || (currentProject() ? BUCKETS.references : ''), videoId: body.videoId, key: body.key, force: body.force === true, fallbackToFile: body.fallbackToFile === true, checksum: body.checksum };
    if (/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/i.test(url)) return send(res, 400, { error: 'invalid request' });
    if (body.checksum && body.checksum.value && !validChecksum(body.checksum)) return send(res, 400, { error: 'The checksum must be an MD5 (32) or SHA-256 (64) hex value.' });
    // A double click must not start two jobs writing the same file.
    const inFlight = [...jobs.values()].find((j) => ['queued', 'running'].includes(j.status)
      && j.videoId && j.key && j.videoId === String(extra.videoId || '') && j.key === String(extra.key || ''));
    if (inFlight) return send(res, 200, publicJob(inFlight));
    // One file, one job: the same link (or the same file name, since sites hand out a new signed link on every
    // click) caught again while the first is waiting, running, paused or stopped brings that job's window up.
    const nameKey = (o) => String(o.name || '').trim().toLowerCase();
    const sameFile = option.kind === 'file' && [...jobs.values()].find((j) => ['queued', 'running', 'asking', 'paused', 'error'].includes(j.status) && j.option.kind === 'file'
      && (j.url === url || (nameKey(option) && nameKey(j.option) === nameKey(option))));
    if (sameFile) {
      // A stopped one takes the fresh link and cookies: the old ones may have expired.
      if (sameFile.status === 'error' || sameFile.status === 'paused') { sameFile.url = url; sameFile.option = { ...sameFile.option, ...option, name: sameFile.option.name || option.name }; }
      if (validChecksum(body.checksum)) sameFile.checksum = validChecksum(body.checksum);
      if (sameFile.status !== 'running') runInApp('dl.show', { id: sameFile.id }, 5000).catch(() => {});
      return send(res, 200, publicJob(sameFile));
    }
    const existing = extra.force ? null : findDownloaded(String(extra.videoId || ''), String(extra.key || ''));
    if (existing) return send(res, 409, { error: 'already downloaded', duplicate: { id: existing.id, title: existing.title, label: existing.label } });
    // Mirrors (3.16): more links to the same file. Each is kept only when its size is the size of the first link.
    let mirrors = [];
    const mirrorsRefused = [];
    let mainSize = 0;
    if (body.mirrors !== undefined) {
      if (!Array.isArray(body.mirrors) || body.mirrors.length > MAX_MIRRORS) return send(res, 400, { error: `mirrors: a list of at most ${MAX_MIRRORS} links.` });
      if (option.kind !== 'file' && body.mirrors.length) return send(res, 400, { error: 'Mirrors are for plain files only.' });
      const wanted = cleanMirrors(body.mirrors, url);
      if (wanted.length) {
        const [first, ...sizes] = await Promise.all([sizeOf(url, option).catch(() => 0), ...wanted.map((m) => sizeOf(m, mirrorOption(option, url, m)).catch(() => 0))]);
        mainSize = first;
        wanted.forEach((m, i) => { if (first && sizes[i] === first) mirrors.push(m); else mirrorsRefused.push({ url: m, error: 'size', size: sizes[i] }); });
      }
    }
    // Started by the user in the browser (not Claude, not a playlist): ask where to save it, if that is switched on.
    // Any request from the browser extension counts, whatever its version: Chrome keeps running an unpacked
    // extension's old code until it is reloaded, and old copies did not say "ask".
    // ask 'always': a link the user chose from the clipboard popup opens the download window in any case.
    const fromBrowser = body.ask === true || /^(chrome|extension|moz)-extension:\/\//i.test(String(req.headers.origin || ''));
    const ask = appOnline() && (body.ask === 'always' || (ASK_WHERE && fromBrowser && !currentProject()));
    // From the browser or the clipboard, outside a project: the category's own folder, when one is set.
    if ((fromBrowser || body.ask === 'always') && !currentProject() && !body.folder && !extra.base) {
      const dir = queueCfg.categories[categoryOf(option.name || (() => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop()); } catch { return ''; } })(), option.kind)];
      if (dir) extra.base = dir;
    }
    // later: straight into the queue (it starts with Start queue), like a download manager's "Download later".
    const later = body.later === true || (typeof body.queue === 'string' && body.queue !== '');
    // Mirrors must be on the job before it can start: it is held while they are set.
    const job = createJob(url, body.title, option, { ...extra, hold: ask || later || mirrors.length > 0 });
    if (mirrors.length) { job.mirrors = mirrors; if (mainSize) job.size = mainSize; }
    if (later) { job.later = true; job.queue = qid(queueOf(body.queue)); }
    if (!ask && job.status === 'asking') { job.status = 'queued'; pump(); }
    if (ask) askWhere(job); else markHave(job);
    return send(res, 200, { ...publicJob(job, wantsPaths(req)), ...(mirrorsRefused.length ? { mirrorsRefused } : {}) });
  }
  // Unfinished downloads: list, resume (same folder, so the parts already on disk are reused), delete.
  if (pathname === '/unfinished/resume' || pathname === '/unfinished/delete') {
    const entry = loadUnfinished().find((u) => u.id === String(body.id || ''));
    if (!entry) return send(res, 404, { error: 'not found' });
    if (pathname === '/unfinished/delete') { removePartial(entry.dir); return send(res, 200, { ok: true }); }
    if (!entry.url || !entry.option || !validOption(entry.option)) return send(res, 400, { error: 'This one cannot be resumed (it was left by an older version). Delete it and download again.' });
    forgetUnfinished(entry.dir);
    const job = createJob(entry.url, entry.title, validOption(entry.option), { base: entry.out });
    job.extra = 'resumed: continues from where it stopped';
    return send(res, 200, publicJob(job, wantsPaths(req)));
  }
  if (pathname === '/logins/add') {
    try {
      const added = await logins.add({ host: body.host, user: body.user, password: body.password });
      return send(res, 200, { added, logins: logins.list() });
    } catch (e) { return send(res, e.http || 500, { error: mask(e.message) }); }
  }
  if (pathname === '/logins/delete') {
    if (!logins.remove(String(body.id || ''))) return send(res, 404, { error: 'no such login' });
    return send(res, 200, { logins: logins.list() });
  }
  if (pathname === '/keys') {
    const keys = images.loadKeys(KEYS_FILE);
    for (const k of ['pexels', 'pixabay', 'unsplash', 'google', 'googleCx']) {
      if (typeof body[k] !== 'string') continue;
      const value = body[k].trim();
      if (value === '') delete keys[k];
      else if (/^[\w.:-]{4,200}$/.test(value)) keys[k] = value;
    }
    fs.writeFileSync(KEYS_FILE, JSON.stringify(keys, null, 2));
    return send(res, 200, { providers: images.available(keys) });
  }
  if (pathname === '/images/search') {
    try {
      const asked = Array.isArray(body.providers) ? body.providers.filter((p) => typeof p === 'string') : null;
      const words = await stockQuery(body.query, asked, (p) => Boolean(images.PROVIDERS[p]) && images.PROVIDERS[p].commercial !== 'reference only', body.asTyped);
      const result = await images.search({
        query: words.query, providers: asked,
        page: Math.min(Math.max(Number(body.page) || 1, 1), 50), perPage: Math.min(Math.max(Number(body.perPage) || 24, 1), 50),
        orientation: ['landscape', 'portrait', 'square'].includes(body.orientation) ? body.orientation : '',
        appOnline: appOnline(), scrape: (provider, query, need) => runInApp('images.scrape', { provider, query, need, why: searchBy(req) }, 200000),
      });
      noteSearch('images', result);
      return send(res, 200, { ...result, searchedAs: words.searchedAs });
    } catch (e) {
      return send(res, e.http || 502, { error: e.message, code: 'network' });
    }
  }
  if (pathname === '/projects/use') {
    try { return send(res, 200, { current: useProject(String(body.name || '')), root: PROJECTS }); } catch (e) { return send(res, e.http || 500, { error: e.message }); }
  }
  if (pathname === '/sources/check') return send(res, 200, await checkSources(body.all === true, searchBy(req)));
  if (pathname === '/videos/search') {
    try {
      const asked = Array.isArray(body.providers) ? body.providers.filter((p) => typeof p === 'string') : null;
      const words = await stockQuery(body.query, asked, (p) => Boolean(videos.PROVIDERS[p]) && !videos.REFERENCE(p), body.asTyped);
      const result = await videos.search({
        query: words.query, providers: asked,
        page: Math.min(Math.max(Number(body.page) || 1, 1), 50), perPage: Math.min(Math.max(Number(body.perPage) || 24, 1), 50),
        orientation: ['landscape', 'portrait', 'square'].includes(body.orientation) ? body.orientation : '',
        minDuration: Math.max(Number(body.minDuration) || 0, 0), maxDuration: Math.max(Number(body.maxDuration) || 0, 0),
        appOnline: appOnline(), scrape: (provider, query, need) => runInApp('images.scrape', { provider, query, need, why: searchBy(req) }, 200000),
        ytSearch: (query, need) => runInfo(`ytsearch${Math.min(Math.max(need, 1), 100)}:${query}`, ['--flat-playlist']),
      });
      noteSearch('videos', result);
      return send(res, 200, { ...result, searchedAs: words.searchedAs });
    } catch (e) {
      return send(res, e.http || 502, { error: e.message, code: 'network' });
    }
  }
  if (pathname === '/videos/download') {
    const items = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
    const quality = Object.keys(videos.QUALITIES).includes(String(body.quality)) ? String(body.quality) : 'best';
    const allReference = items.length > 0 && items.every((it) => it && videos.REFERENCE(it.provider));
    const folder = safeFolder(body.folder) || defaultFolder(allReference ? 'references' : 'footage', body.query);
    const edit = EDIT_FORMATS.includes(body.edit) ? body.edit : null;
    const proxy = body.proxy === true;
    // 3.17: the bar's choice for every video, a card's own choice for that one.
    const barChoice = body.choice ? rules.cleanChoice({ ...body.choice, quality: body.choice.quality || quality }) : null;
    let shortCount = 0;
    const created = [];
    const credits = [];
    const manifest = [];
    items.forEach((item, index) => {
      if (!item || typeof item !== 'object' || !videos.PROVIDERS[item.provider] || !Array.isArray(item.files)) return;
      const clean = { ...item, title: videos.safe(item.title), author: videos.safe(item.author), license: videos.safe(item.license), pageUrl: validUrl(item.pageUrl) || '', licenseUrl: validUrl(item.licenseUrl) || '', files: item.files.filter((f) => f && validUrl(f.url) && (/^https:/.test(f.url) || (process.env.KD_TEST_HTTP_CLIPS === '1' && /^http:\/\/127\.0\.0\.2[:/]/.test(f.url)))).map((f) => ({ url: f.url, width: Number(f.width) || 0, height: Number(f.height) || 0, fps: Number(f.fps) || 0 })) };
      const choice = item.choice ? rules.cleanChoice(item.choice) : barChoice;
      const q = choice ? choice.quality : quality;
      const range = choice ? rules.cutRange(choice.cut, Number(clean.duration) || 0) : null;
      if (choice && choice.cut.rule !== 'none' && !range) shortCount += 1; // downloaded whole
      const subs = choice && choice.subs.mode !== 'none' ? { lang: 'auto', mode: choice.subs.mode, source: 'whisper', model: 'turbo', ...(choice.subs.translateTo ? { translateTo: choice.subs.translateTo } : {}) } : null;
      const tag = choice ? `|${choice.type}|${range ? `${range.start}-${range.end}` : ''}|${subs ? `${subs.mode}${subs.translateTo || ''}` : ''}` : '';
      if (videos.REFERENCE(clean.provider)) {
        // A reference clip is someone else's video: the video engine fetches it from its page at the wanted height.
        if (!/^https:\/\/(www\.)?(youtube\.com|youtu\.be|dailymotion\.com)\//.test(clean.pageUrl)) return;
        const height = q === 'best' ? 2160 : Number(q);
        const option = choice && choice.type === 'audio' ? { kind: 'audio', format: 'mp3-192', range } : { kind: 'video', height, ...(edit ? { edit } : {}), ...(range ? { range } : {}), ...(subs ? { subs } : {}), ...(choice && choice.type === 'both' ? { alsoAudio: true } : {}) };
        const job = createJob(clean.pageUrl, clean.title || clean.pageUrl, option, { folder, videoId: clean.id.split(':').pop(), key: `video|${height}${edit ? `|${edit}` : ''}${tag}` });
        credits.push(`${clean.title} | ${videos.creditsLine(clean)}`);
        manifest.push({ file: clean.title, title: clean.title, author: clean.author, license: clean.license, source: clean.pageUrl, seconds: clean.duration || '', width: '', height: '', kind: 'reference video' });
        created.push(publicJob(job, wantsPaths(req)));
        return;
      }
      const file = videos.pickFile(clean, q);
      if (!file) return;
      const name = videos.fileName(clean, file, index);
      // Smaller renditions stand in when the chosen one is refused or missing.
      const smaller = clean.files.filter((f) => f.height < file.height).sort((a, b) => b.height - a.height)[0];
      const finish = choice ? cleanFinish({ range, subs, audio: choice.type === 'audio' ? 'only' : choice.type === 'both' ? 'also' : '' }) : null;
      const job = createJob(file.url, name, { kind: 'file', name, referer: clean.pageUrl, fallbackUrl: smaller ? smaller.url : '', ...(edit ? { edit } : {}), ...(proxy ? { proxy } : {}), ...(finish ? { finish } : {}) }, { folder, videoId: `clip:${clean.id}`, key: `clip|${file.height}${edit ? `|${edit}` : ''}${tag}` });
      credits.push(`${name} | ${videos.creditsLine(clean)}`);
      manifest.push({ file: name, title: clean.title, author: clean.author, license: clean.license, source: clean.pageUrl, seconds: clean.duration || '', width: file.width || '', height: file.height || '', kind: 'stock clip' });
      created.push(publicJob(job, wantsPaths(req)));
    });
    if (credits.length) {
      const dir = path.join(baseDir(), folder);
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, 'credits.txt'), `${credits.join(os.EOL)}${os.EOL}`);
      appendManifest(dir, manifest);
    }
    return send(res, 200, { jobs: created, folder: path.join(baseDir(), folder), project: (currentProject() || {}).name || '', whole: shortCount });
  }
  if (pathname === '/images/download') {
    const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
    const size = ['small', 'medium', 'large', 'original'].includes(body.size) ? body.size : 'large';
    const allReference = items.length > 0 && items.every((it) => it && images.PROVIDERS[it.provider] && images.PROVIDERS[it.provider].commercial === 'reference only');
    const folder = safeFolder(body.folder) || defaultFolder(allReference ? 'references' : 'photos', body.query);
    const manifest = [];
    const keys = images.loadKeys(KEYS_FILE);
    const created = [];
    const credits = [];
    items.forEach((item, index) => {
      if (!item || typeof item !== 'object' || !item.sizes || !images.PROVIDERS[item.provider]) return;
      const url = validUrl(item.sizes[size] || item.sizes.original);
      if (!url || !/^https:/.test(url)) return;
      const clean = { ...item, title: images.safe(item.title), author: images.safe(item.author), license: images.safe(item.license), pageUrl: validUrl(item.pageUrl) || '', licenseUrl: validUrl(item.licenseUrl) || '' };
      const name = images.fileName(clean, size, index);
      const fallbackUrl = validUrl(item.thumb) && /^https:/.test(item.thumb) && !/^data:/.test(item.thumb) ? item.thumb : '';
      const job = createJob(url, name, { kind: 'file', name, referer: clean.pageUrl, fallbackUrl }, { folder, videoId: `img:${clean.id}`, key: `image|${size}` });
      credits.push(`${name} | ${images.creditsLine(clean)}`);
      manifest.push({ file: name, title: clean.title, author: clean.author, license: clean.license, source: clean.pageUrl, seconds: '', width: clean.width || '', height: clean.height || '', kind: clean.commercial === 'reference only' ? 'reference image' : 'photo' });
      images.notifyDownload(clean, keys);
      created.push(publicJob(job, wantsPaths(req)));
    });
    if (credits.length) {
      const dir = path.join(baseDir(), folder);
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, 'credits.txt'), `${credits.join(os.EOL)}${os.EOL}`);
      appendManifest(dir, manifest);
    }
    return send(res, 200, { jobs: created, folder: path.join(baseDir(), folder), project: (currentProject() || {}).name || '' });
  }
  if (pathname === '/cookies') {
    if (!Array.isArray(body.cookies) || body.cookies.length > 20000) return send(res, 400, { error: 'invalid request' });
    writeBrowserCookies(body.cookies);
    return send(res, 200, { count: cookieState.count, hosts: cookieState.hosts });
  }
  const cm = pathname.match(/^\/app\/commands\/(\d+)\/result$/);
  if (cm) {
    const command = appCommands.get(cm[1]);
    if (command) command.finish(body.error ? Object.assign(new Error(String(body.error).slice(0, 300)), { http: 502 }) : null, body.result);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/browser/open' || pathname === '/browser/read' || pathname === '/browser/download') {
    try {
      if (pathname === '/browser/open') {
        const url = validUrl(body.url);
        if (!url) return send(res, 400, { error: 'invalid url' });
        return send(res, 200, await runInApp('browser.open', { url }, 45000));
      }
      if (pathname === '/browser/read') return send(res, 200, await runInApp('browser.read', { maxChars: Math.min(Number(body.maxChars) || 20000, 100000) }));
      const current = await runInApp('browser.read', { maxChars: 0 });
      const option = validOption(body.option || { kind: 'video', height: 2160 });
      if (!option) return send(res, 400, { error: 'invalid option' });
      // The url as title lets the engine's real title replace it once it knows the video.
      const job = createJob(current.url, current.url, option, { fallbackToFile: option.kind === 'video', folder: body.folder, videoId: '', key: '' });
      return send(res, 200, publicJob(job, wantsPaths(req)));
    } catch (e) {
      return send(res, e.http || 500, { error: e.message });
    }
  }
  if (pathname === '/translate') {
    const file = typeof body.file === 'string' ? path.resolve(body.file) : '';
    const to = TRANSLATE_LANGS.includes(body.to) ? body.to : '';
    if (!file || !to || !file.toLowerCase().endsWith('.srt') || !file.startsWith(path.resolve(OUT)) || !fs.existsSync(file)) return send(res, 400, { error: 'Give an .srt inside the downloads folder and a target language.' });
    try {
      const out = await translate.translateSrt(fs.readFileSync(file, 'utf8'), body.from || 'auto', to);
      const target = file.replace(/\.srt$/i, `.${to}.srt`);
      fs.writeFileSync(target, out);
      return send(res, 200, { file: target });
    } catch (e) {
      return send(res, 502, { error: e.message, code: e.code || 'network' });
    }
  }
  if (pathname === '/jobs/cancel-all') {
    [...jobs.values()].forEach(cancelJob);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/open-folder') {
    reveal(null);
    return send(res, 200, { ok: true });
  }
  if (pathname === '/update') {
    startUpdate();
    return send(res, 200, updateState);
  }

  // Shown to the user by the app: it is not shown again.
  const nm = pathname.match(/^\/notices\/([a-f0-9]{12})\/seen$/);
  if (nm) return send(res, dropNotices((n) => n.id === nm[1]) ? 200 : 404, { ok: true });
  // Download again: by its history entry, or by the finished download still in the list.
  const am = pathname.match(/^\/(history|jobs)\/([a-f0-9]{12})\/again$/);
  if (am) {
    const j = am[1] === 'jobs' ? jobs.get(am[2]) : null;
    const h = history.find((x) => !isReport(x) && (am[1] === 'jobs' ? j && x.file === j.file : x.id === am[2]));
    if (!h) return send(res, 404, { error: 'no such entry' });
    const job = downloadAgain(h);
    return job ? send(res, 200, publicJob(job, wantsPaths(req))) : send(res, 409, { error: 'This file is not marked as damaged, or its link is not known.' });
  }
  const hm = pathname.match(/^\/history\/([a-f0-9]{12})\/(reveal|remove|move)$/);
  if (hm) {
    const at = history.findIndex((h) => h.id === hm[1]);
    if (at < 0) return send(res, 404, { error: 'no such entry' });
    // A finished download to another folder or drive (3.16); a job showing the same file follows it.
    if (hm[2] === 'move') {
      const h = history[at];
      if (isReport(h) || !h.file) return send(res, 409, { error: 'This entry has no file.' });
      const r = startMove([h, ...[...jobs.values()].filter((j) => j.status === 'done' && j.file === h.file)], body.dir);
      const { http: code, ...rest } = r;
      return send(res, code, code === 200 ? { ok: true, ...rest } : rest);
    }
    if (hm[2] === 'reveal') reveal(history[at].file);
    if (hm[2] === 'remove') {
      history.splice(at, 1);
      saveHistory();
    }
    return send(res, 200, { ok: true });
  }

  // The queue: settings, start / stop, and the order of the waiting downloads.
  if (pathname === '/queue/config') {
    if (Number.isInteger(body.maxParallel) && body.maxParallel >= 1 && body.maxParallel <= 8) queueCfg.maxParallel = body.maxParallel;
    if (Number.isInteger(body.connections) && body.connections >= 1 && body.connections <= 16) queueCfg.connections = body.connections;
    let limitChanged = false;
    if (Number.isFinite(body.speedLimit) && body.speedLimit >= 0 && body.speedLimit <= 10 ** 7) { limitChanged = queueCfg.speedLimit !== Math.floor(body.speedLimit); queueCfg.speedLimit = Math.floor(body.speedLimit); }
    if (body.categories && typeof body.categories === 'object') {
      for (const c of CATEGORIES) {
        const v = body.categories[c];
        if (v === '') delete queueCfg.categories[c];
        else if (typeof v === 'string' && path.isAbsolute(v)) queueCfg.categories[c] = path.resolve(v);
      }
    }
    if (body.proxy === '' || validProxy(body.proxy)) queueCfg.proxy = body.proxy;
    else if (body.proxy !== undefined) return send(res, 400, { error: 'The proxy must look like http://host:port or socks5://host:port.' });
    if (Array.isArray(body.speedRules)) queueCfg.speedRules = cleanSpeedRules(body.speedRules);
    if (body.gaming && typeof body.gaming === 'object') {
      // Gaming mode (or its "pause") switched off mid-game: whatever it paused goes on.
      const wasHolding = gamingHolds();
      queueCfg.gaming = cleanGaming({ ...queueCfg.gaming, ...body.gaming });
      gamingChanged(wasHolding);
    }
    if (typeof body.scanAfter === 'boolean') queueCfg.scanAfter = body.scanAfter;
    if (typeof body.archiveTest === 'boolean') queueCfg.archiveTest = body.archiveTest;
    if (body.extract && typeof body.extract === 'object') queueCfg.extract = cleanExtract({ cats: { ...queueCfg.extract.cats, ...(body.extract.cats || {}) }, deleteAfter: body.extract.deleteAfter === undefined ? queueCfg.extract.deleteAfter : body.extract.deleteAfter });
    saveQueueCfg();
    if (limitChanged) reapplyLimits();
    applyLimit();
    pump();
    return send(res, 200, queueState());
  }
  // The PC woke up: downloads waiting to retry a lost connection try now.
  // 3.16: running files restart from their parts too (their connections may have died with the sleep).
  if (pathname === '/queue/wake') return send(res, 200, wakeUp());
  // The app saw a fullscreen game start or end (K10).
  if (pathname === '/queue/gaming') { setGaming(body.active === true); return send(res, 200, queueState()); }
  if (pathname === '/queue/start') { startQueue(body.queue); return send(res, 200, queueState()); }
  if (pathname === '/queue/stop') { stopQueue(body.queue); return send(res, 200, queueState()); }
  // Named queues: make one, change it (name, at once, schedule), delete it (its items go to the main queue).
  if (pathname === '/queues') {
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
    if (!name) return send(res, 400, { error: 'A queue needs a name.' });
    if (queueCfg.queues.length >= 30) return send(res, 400, { error: 'Too many queues.' });
    const q = { id: 'q' + crypto.randomBytes(4).toString('hex'), name, maxParallel: Number.isInteger(body.maxParallel) && body.maxParallel >= 1 && body.maxParallel <= 8 ? body.maxParallel : 2, running: false, finishedAt: 0, schedule: cleanSchedule(body.schedule) };
    queueCfg.queues.push(q);
    saveQueueCfg();
    return send(res, 200, { ...queueState(), created: q.id });
  }
  const qm = pathname.match(/^\/queues\/(main|q[a-z0-9]{6,12})(\/delete)?$/);
  if (qm) {
    const q = qm[1] === 'main' ? queueCfg : queueCfg.queues.find((x) => x.id === qm[1]);
    if (!q) return send(res, 404, { error: 'no such queue' });
    if (qm[2]) {
      if (q === queueCfg) return send(res, 409, { error: 'The main queue stays.' });
      for (const j of jobs.values()) if (j.queue === q.id) j.queue = 'main';
      queueCfg.queues = queueCfg.queues.filter((x) => x !== q);
    } else {
      if (typeof body.name === 'string') { const n = body.name.trim().slice(0, 60); if (q === queueCfg) queueCfg.name = n; else if (n) q.name = n; }
      if (Number.isInteger(body.maxParallel) && body.maxParallel >= 1 && body.maxParallel <= 8) q.maxParallel = body.maxParallel;
      if (body.schedule && typeof body.schedule === 'object') q.schedule = cleanSchedule({ ...q.schedule, ...body.schedule });
    }
    saveQueueCfg();
    pump();
    return send(res, 200, queueState());
  }
  if (pathname === '/queue/order') {
    // ids: the new order of (some of) the jobs; they take the places those jobs had, in this order.
    const list = (Array.isArray(body.ids) ? body.ids : []).map((x) => jobs.get(String(x))).filter(Boolean);
    const places = list.map((j) => j.order).sort((a, b) => a - b);
    list.forEach((j, i) => { j.order = places[i]; });
    pump();
    return send(res, 200, queueState());
  }
  // A mirror for a download (3.16): another link to the same file, accepted when its size is the same.
  const mm = pathname.match(/^\/jobs\/([a-f0-9]{12})\/mirrors$/);
  if (mm) {
    const job = jobs.get(mm[1]);
    if (!job) return send(res, 404, { error: 'no such job' });
    const [url] = cleanMirrors([body.url], job.url);
    if (!url) return send(res, 400, { error: 'invalid url' });
    if (job.option.kind !== 'file' || !['queued', 'running', 'paused', 'error', 'asking'].includes(job.status)) return send(res, 409, { error: 'This download cannot take a mirror now.' });
    job.mirrors = job.mirrors || [];
    if (job.mirrors.includes(url)) return send(res, 200, { job: publicJob(job, wantsPaths(req)) });
    if (job.mirrors.length >= MAX_MIRRORS) return send(res, 409, { error: `At most ${MAX_MIRRORS} mirrors.` });
    const want = job.size || job.total || await sizeOf(job.url, job.option).catch(() => 0);
    const size = await sizeOf(url, mirrorOption(job.option, job.url, url)).catch(() => 0);
    if (!want || size !== want) return send(res, 409, { error: 'size', size });
    if (!job.size) job.size = want;
    job.mirrors.push(url);
    // A running download takes it at once: aria2 stops and continues from its parts with every link.
    if (job.status === 'running' && job.proc && job.stage === 'download' && !job.simple && !job.cancelled) { job.requeue = true; job.cancelled = true; killTree(job.proc); }
    saveQueue();
    return send(res, 200, { job: publicJob(job, wantsPaths(req)) });
  }
  // A finished download that is still in the list, to another folder or drive (3.16); its history entry follows.
  const mt = pathname.match(/^\/jobs\/([a-f0-9]{12})\/moveto$/);
  if (mt) {
    const job = jobs.get(mt[1]);
    if (!job) return send(res, 404, { error: 'no such job' });
    if (job.status !== 'done' || !job.file) return send(res, 409, { error: 'Only a finished download can be moved.' });
    const r = startMove([job, ...history.filter((h) => !isReport(h) && h.file === job.file)], body.dir);
    const { http: code, ...rest } = r;
    return send(res, code, code === 200 ? { ok: true, ...rest } : rest);
  }
  // A fresh link for a stopped file (K7): the same size means the same file, so it continues from its parts.
  const um = pathname.match(/^\/jobs\/([a-f0-9]{12})\/url$/);
  if (um) {
    const job = jobs.get(um[1]);
    const url = validUrl(body.url);
    if (!job) return send(res, 404, { error: 'no such job' });
    if (!url || LOCAL_URL.test(url)) return send(res, 400, { error: 'invalid url' });
    // Like IDM, a running download can take a new link too: it pauses, takes it, and goes on (or goes on with the
    // old one when the new link is another file).
    const wasRunning = job.option.kind === 'file' && job.status === 'running' && !stopping(job) && pauseJob(job);
    await untilStopped(job);
    const back = () => { if (wasRunning && job.status === 'paused') resumeJob(job, { keepLater: true }); };
    if (job.option.kind !== 'file' || !['error', 'paused', 'queued'].includes(job.status)) { back(); return send(res, 409, { error: 'This download cannot take a new link now.' }); }
    const dir = job.partialDir || partialDirOf(job);
    const had = partBytes(dir) > 0;
    const want = job.size || job.total || 0;
    const size = await sizeOf(url, job.option).catch(() => 0);
    if (had && (!want || size !== want)) { back(); return send(res, 409, { error: 'size', size }); }
    // The parts keep the name and folder of the first link; aria2 needs the same file name to continue them.
    if (had) {
      job.partUrl = job.partUrl || job.url;
      if (!job.option.name) { const n = fs.readdirSync(dir).find((x) => !/\.aria2(__temp)?$/.test(x)); if (n) job.option.name = n; }
    }
    job.url = url;
    if (size) job.size = size;
    if (job.status === 'queued') pump(); else resumeJob(job, { keepLater: true });
    saveQueue();
    return send(res, 200, { job: publicJob(job, wantsPaths(req)) });
  }
  const m = pathname.match(/^\/jobs\/([a-f0-9]{12})\/(cancel|reveal|remove|pause|resume|move|restart|up|down|limit|later|queue)$/);
  if (m) {
    const job = jobs.get(m[1]);
    if (!job) return send(res, 404, { error: 'no such job' });
    if (['restart', 'move', 'later', 'queue'].includes(m[2])) await untilStopped(job);
    if (m[2] === 'restart' && !restartJob(job)) return send(res, 409, { error: 'This download is running.' });
    if ((m[2] === 'up' || m[2] === 'down') && !moveInQueue(job, m[2])) return send(res, 409, { error: 'It cannot move further.' });
    if (m[2] === 'limit') {
      const kb = Number(body.kbps);
      if (!Number.isFinite(kb) || kb < 0 || kb > 10 ** 7) return send(res, 400, { error: 'invalid request' });
      job.limit = Math.floor(kb);
      if (job.status === 'running' && job.option.kind === 'file' && job.proc && job.stage === 'download' && !job.cancelled) { job.requeue = true; job.cancelled = true; killTree(job.proc); }
      saveQueue();
    }
    // Into the queue (or out of it): a waiting or paused download waits for Start queue.
    if (m[2] === 'later') {
      if (!['queued', 'paused', 'error'].includes(job.status)) return send(res, 409, { error: 'This download is running.' });
      job.later = body.later !== false;
      if (job.status !== 'queued') resumeJob(job, { keepLater: true }); else pump();
    }
    // To another queue: it waits there (like "Add to queue") at the end of that queue's order.
    if (m[2] === 'queue') {
      const q = queueOf(body.queue);
      if (body.queue !== 'main' && q === queueCfg) return send(res, 404, { error: 'no such queue' });
      if (job.status === 'running' && !(job.later && qid(queueOf(job.queue)) === qid(q))) return send(res, 409, { error: 'This download is running.' });
      if (!['queued', 'paused', 'error', 'running'].includes(job.status)) return send(res, 409, { error: 'This download is finished.' });
      job.queue = qid(q); job.later = true; job.order = ++orderSeq;
      if (job.status === 'queued') pump(); else if (job.status !== 'running') resumeJob(job, { keepLater: true });
      saveQueue();
    }
    if (m[2] === 'cancel') cancelJob(job);
    if (m[2] === 'pause' && !pausingNow(job) && !pauseJob(job)) return send(res, 409, { error: 'This download cannot be paused now.' });
    if (m[2] === 'resume' && !resumeJob(job)) return send(res, 409, { error: 'This download is not paused.' });
    // Save a stopped plain-file download somewhere else (a drive with enough space) and start it again.
    if (m[2] === 'move') {
      const dir = typeof body.dir === 'string' && path.isAbsolute(body.dir) ? path.resolve(body.dir) : '';
      if (!dir || job.option.kind !== 'file' || !['paused', 'error'].includes(job.status)) return send(res, 409, { error: 'This download cannot be moved now.' });
      if (job.partialDir) { removePartial(job.partialDir); forgetUnfinished(job.partialDir); job.partialDir = ''; }
      setOut(job, dir);
      resumeJob(job);
    }
    if (m[2] === 'reveal') reveal(job.file || (job.out && fs.existsSync(job.out) ? job.out : null));
    if (m[2] === 'remove') { if (stopping(job)) job.removeWhenStopped = true; else if (!['queued', 'running'].includes(job.status)) jobs.delete(job.id); }
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'not found' });
}

const server = http.createServer((req, res) => {
  route(req, res).catch((e) => {
    if (!res.headersSent) send(res, e.http || 500, { error: e.message });
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is busy: the helper is probably already running.`);
  } else {
    console.error(e);
  }
  process.exit(1);
});

/* ---------- source health: what the search sites answered ---------- */
// 3.16.3: no timer runs a search on its own any more. A site's check can open a window that asks the user to prove he is
// human, so sites are only asked when someone searches (that search is the check) or presses Check now / check_sources.
// 3.17: the stock sites find far less for an Arabic search (Openverse and Wikimedia nothing, Pixabay asks for a human
// check) than for the same words in English. A search that goes only to stock sites is sent to them in English; the
// reference sites (Google, Bing, YouTube...) keep the words as typed. asTyped: true turns it off.
const englishOf = new Map();
async function stockQuery(query, providers, stock, asTyped) {
  const q = String(query || '').trim();
  if (asTyped === true || !/[\u0600-\u06ff]/.test(q) || !Array.isArray(providers) || !providers.length || !providers.every(stock)) return { query: q, searchedAs: '' };
  if (!englishOf.has(q)) {
    const en = await Promise.race([translate.translateText(q, 'ar', 'en').catch(() => ''), new Promise((r) => setTimeout(() => r(''), 4000))]);
    if (en && !/[\u0600-\u06ff]/.test(en)) { englishOf.set(q, en); if (englishOf.size > 200) englishOf.delete(englishOf.keys().next().value); }
    else return { query: q, searchedAs: '' };
  }
  return { query: englishOf.get(q), searchedAs: englishOf.get(q) };
}
// Who asked, for the app's log line when a site opens such a window.
const searchBy = (req) => (/^[a-z]{2,10}$/.test(String(req.headers['x-kd-from'] || '')) ? req.headers['x-kd-from'] : 'app');

let sourceHealth = { checked: 0, running: false, sources: {} };
try { sourceHealth = { ...sourceHealth, ...JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8')), running: false }; } catch { /* first run */ }

// requires: the result of a real search. ensures: every site that answered is ok, every site that failed is marked (broken
// when it answered before), the others (no results for this phrase, or not asked) are left as they were.
let healthTimer = 0;
function noteSearch(kind, result) {
  const providers = kind === 'images' ? images.PROVIDERS : videos.PROVIDERS;
  const found = new Set((result.items || []).map((i) => i.provider));
  const now = Date.now();
  for (const id of new Set([...found, ...Object.keys(result.errors || {})])) {
    if (!providers[id]) continue;
    const key = `${kind}:${id}`; const previous = sourceHealth.sources[key] || {};
    const error = found.has(id) ? '' : String(result.errors[id] || '');
    if (/app not running|needs the app/i.test(error)) continue; // the site was never asked
    const ok = found.has(id);
    sourceHealth.sources[key] = { ...previous, ok, count: (result.items || []).filter((i) => i.provider === id).length, error: error.slice(0, 160), at: now, lastOk: ok ? now : previous.lastOk || 0, broken: !ok && Boolean(previous.lastOk), skipped: false, name: providers[id].name, kind, from: 'search' };
  }
  sourceHealth.broken = Object.values(sourceHealth.sources).filter((s) => s.broken).map((s) => s.name);
  if (!healthTimer) healthTimer = setTimeout(() => { healthTimer = 0; try { fs.writeFileSync(SOURCES_FILE, JSON.stringify(sourceHealth)); } catch { /* disk */ } }, 2000);
}

// Searches one fixed phrase on each source and records how many results came back. A source that used to answer
// and now gives nothing is marked broken, so a site change shows up before anyone hits it mid-project.
// Google is only checked on demand (all = true): it may ask for a human check and open a window.
async function checkSources(all = false, by = 'app') {
  if (sourceHealth.running) return sourceHealth;
  sourceHealth.running = true;
  const query = 'coffee cup';
  const list = [
    ...Object.keys(images.PROVIDERS).filter((p) => all || p !== 'google').map((id) => ({ id, kind: 'images' })),
    ...Object.keys(videos.PROVIDERS).map((id) => ({ id, kind: 'videos' })),
  ];
  const online = appOnline();
  const run = async ({ id, kind }) => {
    const started = Date.now();
    const previous = sourceHealth.sources[`${kind}:${id}`] || {};
    const needsApp = kind === 'images' ? images.PROVIDERS[id].via === 'browser' : videos.PROVIDERS[id].via === 'browser';
    let entry;
    if (needsApp && !online) entry = { ok: false, count: 0, error: 'app not running', skipped: true };
    else {
      try {
        const opts = { query, providers: [id], page: 1, perPage: 5, appOnline: online, scrape: (provider, q, need) => runInApp('images.scrape', { provider, query: q, need, why: `check now (${by})` }, 120000), ytSearch: (q, need) => runInfo(`ytsearch${need}:${q}`, ['--flat-playlist']) };
        const r = kind === 'images' ? await images.search(opts) : await videos.search(opts);
        const error = r.errors[id] || '';
        entry = { ok: !error && r.items.length > 0, count: r.items.length, error };
      } catch (e) { entry = { ok: false, count: 0, error: e.message.slice(0, 160) }; }
    }
    entry.ms = Date.now() - started;
    entry.at = Date.now();
    entry.lastOk = entry.ok ? entry.at : (previous.lastOk || 0);
    entry.broken = !entry.ok && !entry.skipped && Boolean(previous.lastOk);
    entry.name = kind === 'images' ? images.PROVIDERS[id].name : videos.PROVIDERS[id].name;
    entry.kind = kind;
    sourceHealth.sources[`${kind}:${id}`] = entry;
  };
  // Four at a time keeps the hidden browser windows manageable.
  // Two at a time: the browser sites answer less reliably when many hidden windows load at once.
  for (let i = 0; i < list.length; i += 2) await Promise.all(list.slice(i, i + 2).map(run));
  sourceHealth.checked = Date.now();
  sourceHealth.running = false;
  sourceHealth.broken = Object.values(sourceHealth.sources).filter((s) => s.broken).map((s) => s.name);
  try { fs.writeFileSync(SOURCES_FILE, JSON.stringify(sourceHealth)); } catch { /* disk */ }
  return sourceHealth;
}

setTimeout(autoUpdate, 60 * 1000);
setInterval(autoUpdate, 60 * 60 * 1000);

server.listen(PORT, HOST, () => {
  console.log(`K Downloader helper ${VERSION}`);
  console.log(`Listening on http://${HOST}:${PORT}`);
  console.log(`Saving to:   ${OUT}`);
  applyLimit();
  // What each drive is (SSD / hard disk, bus), in the background.
  loadDriveKinds();
  // Archive tests that were waiting or running when the helper stopped start again.
  for (const h of history) if (!isReport(h) && h.file && h.archive && ['waiting', 'running'].includes(h.archive.state) && fs.existsSync(h.file)) queueArchiveTest(h.file);
  const resumed = restoreQueue();
  if (resumed) console.log(`Resumed ${resumed} unfinished download(s).`);
  // Unfinished downloads nobody resumed are cleared after KEEP_DAYS (and older versions' leftovers get listed).
  setTimeout(() => { try { sweepUnfinished(); } catch { /* never stop the helper */ } }, 20 * 1000);
  setInterval(() => { try { sweepUnfinished(); } catch { /* never stop the helper */ } }, 6 * 60 * 60 * 1000).unref();
  console.log(`Install script: http://${HOST}:${PORT}${USERSCRIPT_PATH}`);
  console.log('Keep this running while downloading.');
});
