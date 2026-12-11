'use strict';
// Site Grabber (K1): reads a page, and the pages it links to (breadth-first, up to `depth` levels), and lists the file
// links found on them. It only reads pages through the injected fetchPage(url) -> Promise<{ status, type, text, url? }>,
// so the helper decides how pages are fetched and tests can fake a site. Nothing is downloaded here.
const MAX_PAGES = 300;
const MAX_FILES = 1000;
const CONCURRENCY = 4;

const KNOWN = {
  archives: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'iso', 'cab'],
  video: ['mp4', 'mkv', 'webm', 'avi', 'mov', 'wmv', 'flv', 'm4v', 'mpg', 'mpeg', 'ts', 'm2ts', '3gp', 'mxf'],
  audio: ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'wma', 'aiff', 'aif'],
  images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg', 'avif', 'heic', 'psd'],
  documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf', 'epub', 'csv'],
  installers: ['exe', 'msi', 'msix', 'appx', 'dmg', 'pkg', 'deb', 'rpm', 'apk'],
};
const ALL_KNOWN = [].concat(...Object.values(KNOWN));
// Extensions that mean "a page" (a link without an extension is a page too).
const PAGE_EXT = new Set(['html', 'htm', 'xhtml', 'shtml', 'php', 'asp', 'aspx', 'jsp', 'jspx', 'cfm', 'cgi', 'pl']);
// Never listed or followed: links that change account state or belong to a session (whole words: "cartoon" is fine).
const RISKY = /(^|[^a-z])(log[-_]?out|log[-_]?off|sign[-_]?out|sign[-_]?off|accounts?|my[-_]?account|cart|checkout|basket)([^a-z]|$)/i;
// Page links only: following them could change something.
const RISKY_PAGE = /(^|[^a-z])(delete|remove|unsubscribe|logout|signout)([^a-z]|$)/i;
// Second-level labels under which the registrable domain takes three labels (example.co.uk, example.com.eg).
const SLD = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'mil', 'sch', 'nic', 'gob', 'gv']);

function typeSet(types) {
  const out = new Set();
  for (let t of Array.isArray(types) ? types : String(types || '').split(/[\s,;]+/)) {
    t = String(t || '').trim().toLowerCase().replace(/^\*?\./, '');
    if (!t) continue;
    if (KNOWN[t]) KNOWN[t].forEach((x) => out.add(x));
    else if (/^[a-z0-9]{1,10}$/.test(t)) out.add(t);
  }
  return out.size ? out : new Set(ALL_KNOWN);
}

function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return m; }
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[k];
  });
}

function isPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || h.endsWith('.home.arpa')) return true;
  if (!h.includes('.') && !h.includes(':')) return true; // single-label intranet names
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (h.includes(':')) { // IPv6
    if (h === '::' || h === '::1') return true;
    if (/^(fc|fd|fe8|fe9|fea|feb)/.test(h)) return true;
    const v4 = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (v4) return isPrivateHost(v4[1]);
  }
  return false;
}

function siteOf(host) {
  const h = String(host || '').toLowerCase().replace(/\.$/, '').replace(/^www\d*\./, '');
  if (/^[\d.]+$/.test(h) || h.includes(':')) return h;
  const p = h.split('.');
  if (p.length <= 2) return h;
  const n = p.length >= 3 && p[p.length - 1].length === 2 && SLD.has(p[p.length - 2]) ? 3 : 2;
  return p.slice(-n).join('.');
}

// Every url a page points at, as written (still relative), from the tags that link to pages or files.
function findUrls(html) {
  const src = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  const out = [];
  let base = null;
  const tagRe = /<(a|area|img|source|video|audio|track|link|iframe|frame|embed|base)\b([^>]*)>/gi;
  const attrRe = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let t;
  while ((t = tagRe.exec(src))) {
    const tag = t[1].toLowerCase();
    const attrs = {};
    let a;
    attrRe.lastIndex = 0;
    while ((a = attrRe.exec(t[2]))) attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    if (tag === 'base') { if (attrs.href && !base) base = attrs.href.trim(); continue; }
    if (tag === 'link' && /\b(stylesheet|icon|preconnect|dns-prefetch|manifest|preload|modulepreload)\b/i.test(attrs.rel || '')) continue;
    const page = tag === 'a' || tag === 'area' || tag === 'iframe' || tag === 'frame';
    for (const k of ['href', 'src', 'poster', 'data-src']) if (attrs[k]) out.push({ raw: attrs[k].trim(), page });
    for (const k of ['srcset', 'data-srcset']) {
      if (!attrs[k]) continue;
      for (const u of srcsetUrls(attrs[k])) out.push({ raw: u, page: false });
    }
  }
  return { base, urls: out };
}

// "a.jpg 1x, b.jpg 2x" -> [a.jpg, b.jpg] (a url runs to the next space; its descriptors run to the next comma).
function srcsetUrls(v) {
  const out = [];
  let i = 0;
  while (i < v.length) {
    while (i < v.length && /[\s,]/.test(v[i])) i++;
    let j = i;
    while (j < v.length && !/\s/.test(v[j])) j++;
    let u = v.slice(i, j);
    if (u.endsWith(',')) u = u.replace(/,+$/, '');
    else { while (j < v.length && v[j] !== ',') j++; }
    if (u) out.push(u);
    i = j;
  }
  return out;
}

function resolve(raw, base) {
  if (!raw || /^(mailto|javascript|data|tel|sms|blob|about|file|ftp):/i.test(raw) || raw.startsWith('#')) return null;
  let u;
  try { u = new URL(raw, base); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  u.hash = '';
  return u;
}

function extOf(u) {
  const last = u.pathname.split('/').pop() || '';
  const m = /\.([a-z0-9]{1,10})$/i.exec(last);
  return m ? m[1].toLowerCase() : '';
}

function nameOf(u) {
  const last = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
  try { return decodeURIComponent(last); } catch { return last; }
}

async function grab(opts = {}) {
  const { url, fetchPage } = opts;
  if (typeof fetchPage !== 'function') throw new Error('fetchPage is required');
  const depth = Math.max(0, Math.min(3, Number.isFinite(Number(opts.depth)) ? Math.floor(Number(opts.depth)) : 1));
  const maxFiles = Math.max(1, Math.min(MAX_FILES, Math.floor(Number(opts.maxFiles)) || 200));
  const sameDomain = opts.sameDomain !== false;
  const types = typeSet(opts.types);
  const start = resolve(String(url || '').trim(), undefined);
  if (!start) throw new Error('not an http(s) address');
  if (isPrivateHost(start.hostname)) throw new Error('local or private addresses are not grabbed');
  const home = siteOf(start.hostname);

  const links = [];
  const seenFiles = new Set();
  const seenPages = new Set([start.href]);
  let level = [start.href];
  let pages = 0;

  const read = async (pageUrl) => {
    try {
      const r = await fetchPage(pageUrl);
      if (!r || r.status < 200 || r.status >= 300) return null;
      if (!/html/i.test(String(r.type || ''))) return null;
      return { text: String(r.text || ''), url: r.url || pageUrl };
    } catch { return null; }
  };

  for (let d = 0; d <= depth && level.length; d++) {
    const next = [];
    for (let i = 0; i < level.length && links.length < maxFiles && pages < MAX_PAGES; i += CONCURRENCY) {
      const batch = level.slice(i, Math.min(i + CONCURRENCY, i + MAX_PAGES - pages));
      pages += batch.length;
      const got = await Promise.all(batch.map(read));
      for (const page of got) {
        if (!page) continue;
        const { base, urls } = findUrls(page.text);
        let baseUrl = page.url;
        if (base) { try { baseUrl = new URL(base, page.url).href; } catch { /* keep the page url */ } }
        for (const { raw, page: isLink } of urls) {
          const u = resolve(raw, baseUrl);
          if (!u || isPrivateHost(u.hostname)) continue;
          if (RISKY.test(u.pathname + u.search)) continue;
          const ext = extOf(u);
          if (ext && types.has(ext)) {
            if (seenFiles.has(u.href) || links.length >= maxFiles) continue;
            seenFiles.add(u.href);
            links.push({ url: u.href, name: nameOf(u), ext });
            continue;
          }
          if (!isLink || d >= depth || (ext && !PAGE_EXT.has(ext))) continue;
          if (RISKY_PAGE.test(u.pathname + u.search)) continue;
          if (sameDomain && siteOf(u.hostname) !== home) continue;
          if (seenPages.has(u.href)) continue;
          seenPages.add(u.href);
          next.push(u.href);
        }
      }
    }
    level = next;
  }
  return { links, pages };
}

module.exports = { grab, findUrls, isPrivateHost, siteOf, typeSet, KNOWN, MAX_PAGES };
