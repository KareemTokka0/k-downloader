'use strict';
// The helper's sensitive decisions, kept free of files and network so tests\contracts-test.js can try each with
// thousands of random inputs. Every function states its contract: what it requires, what it ensures.

/* ---------- names and paths ---------- */

const DEVICE = /^(con|prn|aux|nul|conin\$|conout\$|com[\d\u00b9\u00b2\u00b3]|lpt[\d\u00b9\u00b2\u00b3])\s*(\.|$)/i;
const cut = (s, max) => s.slice(0, max).replace(/[\ud800-\udbff]$/, ''); // never half of an emoji

// requires: anything (a name from a site, the browser, the Save-as window or queue.json).
// ensures:  '' or one plain Windows file name of at most max characters: no folder part, no drive, no character
//           Windows refuses, not "." or "..", no space or dot at the end (Windows drops those), not a device (NUL,
//           CON, COM1), not aria2's control file. So path.join(folder, name) is always directly inside folder.
//           Cleaning a clean name changes nothing.
function cleanFileName(raw, max = 150) {
  const text = typeof raw === 'string' || typeof raw === 'number' ? String(raw).toWellFormed() : '';
  const name = cut(text.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim(), max).replace(/[\s.]+$/, '')
    .replace(/\.aria2(__temp)?$/i, (x) => `_${x.slice(1)}`);
  return DEVICE.test(name) ? `_${cut(name, max - 1).replace(/[\s.]+$/, '')}` : name;
}

// requires: anything (a playlist title, a search phrase, a folder the caller asked for).
// ensures:  '' or one folder name with the same promises as cleanFileName, at most 80 characters.
const cleanFolderName = (raw) => cleanFileName(raw, 80);

// requires: anything. "a/b/c" or "a\b\c" mean subfolders.
// ensures:  '' or up to three clean folder names joined by "\": path.join(base, result) never leaves base.
function cleanFolderPath(raw) {
  const text = typeof raw === 'string' ? raw : '';
  return text.split(/[\\/]+/).filter(Boolean).slice(0, 3).map(cleanFolderName).filter(Boolean).join('\\');
}

// requires: any text, also a broken %-escape ("100%.zip", or a link cut in the middle of one).
// ensures:  never throws; the decoded text, or the text as it was.
function decodeName(text) {
  try { return decodeURIComponent(text); } catch { return String(text); }
}

/* ---------- failures and retries ---------- */

// requires: an HTTP status that is not a success.
// ensures:  a 4xx is the site's final answer and never gets a code that is retried, except the three that mean "not
//           now": 408, 425 (network) and 429 (ratelimit). 5xx is 'network'.
function codeOfStatus(status) {
  if (status === 429) return 'ratelimit';
  if (status === 408 || status === 425 || !(status >= 400 && status < 500)) return 'network';
  return { 401: 'login', 404: 'unavailable', 405: 'method', 410: 'unavailable' }[status] || 'refused';
}

// requires: the error text of yt-dlp (or another tool).
// ensures:  one of the app's error codes. A text that names a final 4xx never gets 'network', which is retried for a
//           day. 403 is 'unknown' (three tries): yt-dlp makes a new media link each time and the next one often works.
function classifyError(text) {
  const t = String(text || '');
  if (/Unsupported URL/i.test(t)) return 'unsupported';
  if (/\bDRM\b/i.test(t)) return 'drm';
  if (/HTTP Error 429|Too Many Requests|rate.?limit/i.test(t)) return 'ratelimit';
  if (/No space left|ENOSPC|not enough space/i.test(t)) return 'disk';
  if (/not a bot|Sign in to confirm|login required|\blog ?in\b|--cookies|\bprivate\b|members-only|age-restricted|confirm your age/i.test(t)) return 'login';
  if (/Requested format is not available|Signature|nsig|player response|Unable to extract/i.test(t)) return 'engine';
  if (/Video unavailable|has been removed|not available|does not exist|HTTP Error 404/i.test(t)) return 'unavailable';
  if (/HTTP Error 405|405 Method Not Allowed/i.test(t)) return 'method';
  const status = /HTTP Error (4\d\d)/i.exec(t);
  if (status) return status[1] === '403' ? 'unknown' : codeOfStatus(Number(status[1]));
  if (/Unable to (download|connect)|timed out|getaddrinfo|Connection|HTTP Error 5/i.test(t)) return 'network';
  return 'unknown';
}

const ARIA2_ERRORS = { 2: 'network', 3: 'unavailable', 4: 'unavailable', 6: 'network', 9: 'disk', 19: 'network', 22: 'network', 24: 'login' };
// What to do after aria2 stopped with an error.
// requires: error = { code, exitCode }, the last HTTP status aria2 reported (0 = none), the bytes already on disk.
// ensures:  { code, next }: 'stop' (give up with this code; the parts stay), 'restart' (the site cannot continue a
//           file: the parts are useless), 'wait' (the line: keep the parts and try later), 'plain' (one ordinary
//           request, only when nothing was written). A final 4xx is never 'wait'; parts are never given to 'plain'.
function afterAria2(error, status, bytes) {
  const code = error.code && error.code !== 'unknown' ? error.code : ARIA2_ERRORS[error.exitCode] || 'network';
  if (['disk', 'login', 'refused', 'method'].includes(code)) return { code, next: 'stop' };
  if (!(bytes > 0)) return { code, next: 'plain' };
  if (error.exitCode === 8) return { code, next: 'restart' };
  if (status >= 400 && status < 500 && !['network', 'ratelimit'].includes(codeOfStatus(status))) return { code: 'expired', next: 'stop' };
  if (code === 'network' || code === 'ratelimit') return { code, next: 'wait' };
  return { code, next: 'stop' };
}

const RETRY_CODES = new Set(['network', 'ratelimit', 'unknown']);
// requires: an error code, the tries so far, whether a lost line is still being waited for, how many tries others get.
// ensures:  only network, ratelimit and unknown are ever retried; all but a lost line at most `max` times.
const shouldRetry = (code, attempts, netWait, max) => RETRY_CODES.has(code || 'unknown') && ((code === 'network' && netWait) || (attempts || 0) < max);

/* ---------- is it a web page? ---------- */

// requires: the first bytes of a file (512 or more are enough for real pages).
// ensures:  true when they begin like a web page, also after a byte order mark, spaces, comments or an XML line, and
//           in UTF-16. Plain text, JSON, SQL, other XML and the first bytes of archives and media give false.
const PAGE_TAG = /^<(!doctype\s+html|html|head|body|script|meta|title|div|style|link|center|h[1-6]|p|br|b|table|form|iframe)[\s/>]/i;
function looksLikeHtml(head) {
  let text;
  if (head.length >= 2 && head[0] === 0xff && head[1] === 0xfe) text = head.toString('utf16le', 2);
  else if (head.length >= 2 && head[0] === 0xfe && head[1] === 0xff) text = Buffer.from(head.subarray(2, head.length - (head.length % 2))).swap16().toString('utf16le');
  else text = head.toString('utf8');
  for (;;) {
    text = text.replace(/^[\s\u0000]+/, '');
    const skip = /^(<!--[\s\S]*?-->|<\?xml[^>]*>)/i.exec(text);
    if (!skip) break;
    text = text.slice(skip[0].length);
  }
  return PAGE_TAG.test(`${text} `);
}

/* ---------- download choices for many videos at once (3.17) ---------- */

const secs = (v, max = 1e7) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
const round = (n) => Math.round(n * 10) / 10;
// requires: anything (the Footage bar's or one card's choice, sent by the page or read back from settings).
// ensures:  { type, quality, subs: { mode, translateTo }, cut: { rule, n, a, b, from, to } }, every field of its own type
//           and in its list; anything unknown is the plain default (the video, as it is).
function cleanChoice(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const s = o.subs && typeof o.subs === 'object' ? o.subs : {};
  const c = o.cut && typeof o.cut === 'object' ? o.cut : {};
  const pick = (v, list) => (list.includes(v) ? v : list[0]);
  return {
    type: pick(o.type, ['video', 'audio', 'both']),
    quality: pick(String(o.quality), ['1080', '720', '2160', 'best']),
    subs: { mode: pick(s.mode, ['none', 'srt', 'burn']), translateTo: pick(s.translateTo, ['', 'ar', 'en']) },
    cut: { rule: pick(c.rule, ['none', 'first', 'last', 'middle', 'trim', 'exact']), n: secs(c.n), a: secs(c.a), b: secs(c.b), from: secs(c.from), to: secs(c.to) },
  };
}

// The part of one video a cut rule keeps. Videos of a batch have different lengths, so the bar's rules are relative.
// requires: a cut from cleanChoice, the video's length in seconds (0 = not known).
// ensures:  null = the whole video (no cut asked, or a video too short for it, or a rule that needs a length that is not
//           known); else { start, end } with 0 <= start < end, end - start >= 0.5 s, and end <= duration when it is known.
function cutRange(cut, duration) {
  const d = duration > 0 ? duration : 0;
  // Tenths of a second, never rounded up past the end of the video; a part that reaches the last tenth is the whole one.
  const top = d ? Math.floor(d * 10) / 10 : Infinity;
  const fits = (n) => n >= 0.5 && n < top;
  const keep = (start, end) => {
    const s = round(Math.max(0, start)); const e = Math.min(round(end), top);
    return e - s >= 0.5 && !(s === 0 && e >= top) ? { start: s, end: e } : null;
  };
  switch (cut && cut.rule) {
    case 'first': return fits(cut.n) ? keep(0, cut.n) : null;
    case 'last': return d && fits(cut.n) ? keep(d - cut.n, d) : null;
    case 'middle': return d && fits(cut.n) ? keep((d - cut.n) / 2, (d + cut.n) / 2) : null;
    case 'trim': return d && (cut.a > 0 || cut.b > 0) && cut.a + cut.b < d - 0.5 ? keep(cut.a, d - cut.b) : null;
    case 'exact': return cut.to > cut.from && (!d || cut.from < d) ? keep(cut.from, cut.to) : null;
    default: return null;
  }
}

/* ---------- is it here already? ---------- */

// "Game (2).rar" and "game.rar" are one name: the copy number and the letter case are ours, not the site's.
const plainFileName = (name) => cleanFileName(name).toLowerCase().replace(/ \(\d{1,3}\)(?=\.[^.]*$|$)/, '');

// requires: wanted = { url, name, size } of a new download (size 0 = not known). past = finished files, newest first, as
//           { url, file, size, at, bad, onDisk } (onDisk = the size of the file now, -1 = not there). list = downloads
//           not finished yet, as { id, url, name, size, status, percent }.
// ensures:  null, or the same file found by its link, or by its name AND its size (links carry tokens that change). Two
//           known sizes that differ are never the same file. state: 'list' (in the list now) before 'have' (the file is
//           there, as big as when it finished) before 'bad' (it failed its test) and 'gone' (deleted or changed since).
function alreadyHave(wanted, past, list) {
  const name = plainFileName(wanted.name); const size = wanted.size > 0 ? wanted.size : 0;
  const same = (url, other, otherSize) => {
    if (size && otherSize > 0 && size !== otherSize) return false;
    return url === wanted.url || Boolean(name && size && otherSize === size && plainFileName(other) === name);
  };
  const now = list.find((j) => same(j.url, j.name, j.size));
  if (now) return { state: 'list', id: now.id, name: now.name, status: now.status, percent: Math.floor(now.percent || 0) };
  const found = past.filter((h) => same(h.url, String(h.file).split(/[\\/]/).pop(), h.size));
  const tell = (h, state) => ({ state, file: h.file, size: h.size, at: h.at });
  const good = found.find((h) => !h.bad && h.size > 0 && h.onDisk === h.size);
  if (good) return tell(good, 'have');
  const bad = found.find((h) => h.bad && h.onDisk >= 0);
  if (bad) return tell(bad, 'bad');
  return found.length ? tell(found[0], 'gone') : null;
}

/* ---------- queue.json ---------- */

// requires: a download's option. ensures: the same without the browser's cookies: they are never written to disk.
const withoutSecrets = (option) => { const { cookie, ...rest } = option || {}; void cookie; return rest; };

const isObject = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
// requires: one entry of the queue, whatever it is.
// ensures:  null, or a plain record whose url is a text and whose option is an object with a text kind, every other
//           field either of its own type or left out, option.name a clean file name.
function cleanRecord(s) {
  const TYPES = {
    string: ['id', 'title', 'folder', 'base', 'videoId', 'key', 'queue', 'partUrl'],
    boolean: ['force', 'fallbackToFile', 'paused', 'later', 'queuePaused', 'gamingPaused'],
    number: ['attempts', 'limit', 'size'],
  };
  if (!isObject(s) || typeof s.url !== 'string' || !isObject(s.option) || typeof s.option.kind !== 'string') return null;
  const r = { url: s.url, option: withoutSecrets(s.option) };
  for (const [type, keys] of Object.entries(TYPES)) for (const k of keys) if (typeof s[k] === type && (type !== 'number' || (s[k] >= 0 && s[k] <= Number.MAX_SAFE_INTEGER))) r[k] = s[k];
  if (isObject(s.checksum)) r.checksum = s.checksum;
  if (Array.isArray(s.mirrors)) r.mirrors = s.mirrors.filter((m) => typeof m === 'string');
  if (r.option.kind === 'file') {
    for (const k of ['name', 'referer', 'fallbackUrl']) if (k in r.option && typeof r.option[k] !== 'string') r.option[k] = '';
    r.option.name = cleanFileName(r.option.name);
    if ('expect' in r.option && !isObject(r.option.expect)) delete r.option.expect;
  }
  return r;
}

// How the helper writes every entry begins like this, and a title cannot contain it (its quotes are escaped).
const ENTRY = /\{"id":"([a-f0-9]{12})","url":"/g;
// requires: a text that begins with "{". ensures: where that object ends (after its "}"), or the text's length.
function endOfObject(t) {
  let depth = 0; let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '\\') i += 1; else if (c === '"') quoted = false; } else if (c === '"') quoted = true;
    else if (c === '{') depth += 1; else if (c === '}') { depth -= 1; if (!depth) return i + 1; }
  }
  return t.length;
}
// requires: the text of queue.json, whatever happened to it (cut off, filled with zeros, edited by hand), and the text
//           of the copy saved before it ('' = none).
// ensures:  never throws. list: every entry that is still whole, in order, and from the copy those the damaged file
//           lost. lost: how many entries could not be read anywhere. more: there may have been others nobody can count.
//           damaged: the file was not what the helper writes. A healthy file never takes anything from the copy.
function recoverQueue(text, before = '') {
  const raw = String(text).replace(/^\ufeff/, '');
  const read = (t) => { try { const l = JSON.parse(t); return Array.isArray(l) ? l : null; } catch { return null; } };
  const list = []; const lostIds = []; let lost = 0;
  const take = (s, id) => { const r = cleanRecord(s); if (r) list.push(r); else if (id) lostIds.push(id); else lost += 1; };
  const whole = read(raw);
  if (whole) for (const s of whole) take(s, isObject(s) && typeof s.id === 'string' ? s.id : '');
  else {
    const starts = [...raw.matchAll(ENTRY)];
    starts.forEach((m, i) => {
      const piece = raw.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : raw.length);
      const end = endOfObject(piece);
      let s = null;
      try { s = JSON.parse(piece.slice(0, end)); } catch { /* cut or changed */ }
      take(s, m[1]);
      // Something after it that does not even begin like an entry: one more that is lost.
      if (s && /[^\s,\]]/.test(piece.slice(end))) lost += 1;
    });
  }
  const damaged = !whole || lost + lostIds.length > 0;
  if (!damaged) return { list, lost: 0, more: false, damaged };
  const copy = (read(String(before)) || []).map(cleanRecord).filter(Boolean);
  const have = new Set(list.map((r) => r.id));
  // An entry that came back without its own id is still the same download: not a second time from the copy.
  const known = new Set(copy.map((r) => r.id)); const renamed = new Set(list.filter((r) => !known.has(r.id)).map((r) => r.url));
  for (const r of copy) if (r.id && !have.has(r.id) && !renamed.has(r.url)) { have.add(r.id); list.push({ ...r, fromCopy: true }); }
  return { list, lost: lost + lostIds.filter((id) => !have.has(id)).length, more: !whole && !copy.length, damaged };
}
const readQueueText = (text) => recoverQueue(text).list;

module.exports = { cleanFileName, cleanFolderName, cleanFolderPath, decodeName, codeOfStatus, classifyError, afterAria2, shouldRetry, looksLikeHtml, withoutSecrets, readQueueText, recoverQueue, alreadyHave, plainFileName, cleanChoice, cutRange };
