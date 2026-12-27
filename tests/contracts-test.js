'use strict';
// The contracts of helper\rules.js, each tried with thousands of random inputs (tests\gen.js, no library), and a few
// hundred end to end against a real helper in a temp folder. The seed is printed: the same seed gives the same inputs.
//   node tests\contracts-test.js            KD_SEED=<n> repeats a run, KD_RUNS=<n> changes the cases per contract
// Failures found this way stay below as fixed cases ("kept").
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');
const { rng, property } = require('./gen.js');
// KD_RULES, KD_HELPER: a deliberately broken copy, to see that a test can fail.
const rules = require(process.env.KD_RULES || '../helper/rules.js');
const HELPER = process.env.KD_HELPER || path.join(__dirname, '..', 'helper', 'server.js');

const SEED = Number(process.env.KD_SEED) || (Date.now() % 1e9);
const RUNS = Number(process.env.KD_RUNS) || 5000;
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'kd-contracts-'));
const assert = (c, m) => { if (!c) throw new Error(m); };
const show = (v) => String(JSON.stringify(v)).slice(0, 400);
let passed = 0; let failed = 0;
const say = (ok, name, more) => { if (ok) passed += 1; else failed += 1; console.log(ok ? 'PASS ' : 'FAIL ', name, more ? `— ${more}` : ''); };
const holds = (name, make, check, kept = [], runs = RUNS) => {
  for (const v of kept) { try { check(v); } catch (e) { say(false, name, `kept case ${show(v)}: ${e.message}`); return; } }
  const r = property({ seed: SEED, runs, make, check });
  say(!r, name, r ? `case ${r.index}, smallest input ${show(r.value)}: ${r.error.message}` : `${runs} random cases${kept.length ? ` + ${kept.length} kept` : ''}`);
};

/* ---------- random inputs ---------- */
const BITS = ['..', '.', '/', '\\', 'C:', ':', ' ', '\t', '\u0000', '\n', '"', '<', '|', '*', '?', 'con', 'NUL', 'aux', 'com1', 'COM\u00b9', 'lpt9', 'conin$', '.txt', '.zip', '.aria2', '.aria2__temp', '%2e%2e%2f', '%', '%E0%A4', '\ud83d\ude00', '\ud83d', '\udc00', '\u00a0', '\u3000', '\ufeff', '\u202e', '\u0641\u064a\u062f\u064a\u0648', '\u65e5\u672c', 'movie', 'a', '-', '--out', '~', '$', "'", '\\\\srv\\x', 'file:///'];
const text = (R) => {
  const t = R.list(0, 8, () => (R.chance(0.8) ? R.pick(BITS) : String.fromCharCode(R.int(0, 0xffff)))).join('');
  return R.chance(0.1) ? t + 'x'.repeat(R.int(70, 400)) + R.pick(BITS) : t;
};
const KEYS = ['id', 'url', 'kind', 'name', 'option', 'toString', 'valueOf', 'length', 'format', 'lang', 'height', 'range', 'dir', 'file', 'value', 'report', 'days'];
const anything = (R, deep = 0) => R.weighted([
  [() => text(R), 5], [() => R.int(-5, 1e6), 2], [() => R.real() * 10 ** R.int(-3, 300), 1], [() => null, 2], [() => R.chance(0.5), 1],
  [() => (deep > 3 ? [] : R.list(0, 4, () => anything(R, deep + 1))), 2],
  [() => { const o = {}; if (deep < 4) for (let i = R.int(0, 4); i > 0; i--) o[R.pick(KEYS)] = anything(R, deep + 1); return o; }, 3],
])();
const record = (R) => ({
  id: R.u32().toString(16).padStart(12, '0'), url: `http://127.0.0.2:9/${R.int(1, 999)}.zip`, title: text(R),
  option: R.weighted([
    [{ kind: 'file', name: text(R), referer: '' }, 6], [{ kind: 'audio', format: 'mp3', range: null }, 2],
    [{ kind: 'video', height: 1080, edit: null, subs: { lang: 'ar', mode: 'embed' }, range: { start: 1, end: 9 } }, 2],
    [{ kind: 'subtitle', lang: 'en', range: null, translateTo: '' }, 1], [{ kind: 'frame', time: 3 }, 1],
  ]),
  folder: text(R), base: path.join(BASE, 'out'), videoId: 'v', key: 'k', force: false, fallbackToFile: false, attempts: R.int(0, 3), paused: true, later: R.chance(0.3), limit: 0, queuePaused: false, size: R.int(0, 1e9), queue: 'main', checksum: null, partUrl: '', gamingPaused: false, mirrors: [],
});
const spoil = (R, r) => {
  if (R.chance(0.3)) return anything(R);
  const x = { ...r, option: { ...r.option } };
  for (let i = R.int(1, 3); i > 0; i--) {
    const o = R.chance(0.5) || !x.option || typeof x.option !== 'object' ? x : x.option;
    const k = R.pick(Object.keys(o).length ? Object.keys(o) : ['url']);
    if (R.chance(0.3)) delete o[k]; else o[k] = anything(R);
  }
  return x;
};
// queue.json as it may be after a crash, a full disk or an editor: cut, filled with zeros, some characters changed, or
// valid JSON of the wrong shape.
const damaged = (R, list) => {
  const j = JSON.stringify(list);
  return R.weighted([
    [() => j.slice(0, R.int(0, j.length)), 2], [() => '\u0000'.repeat(R.int(1, 4000)), 1],
    [() => { const a = [...j]; for (let i = R.int(1, 6); i > 0; i--) a[R.int(0, a.length - 1)] = R.pick(['"', '{', '}', '[', ']', ',', 'null', '1', '\u0000', '\ufffd']); return a.join(''); }, 2],
    [() => JSON.stringify(anything(R)), 1], [() => JSON.stringify(list.map((r) => spoil(R, r))), 6],
  ])();
};

/* ---------- names ---------- */
const DEVICES = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])$/i;
const inside = 'D:\\Chosen folder';
function plainName(n, max) {
  if (n === '') return;
  const full = path.win32.join(inside, n);
  assert(path.win32.dirname(full) === inside && path.win32.basename(full) === n && path.win32.resolve(inside, n) === full, `leaves the folder: ${show(n)}`);
  for (const c of n) assert(c.charCodeAt(0) >= 32 && !'<>:"/\\|?*'.includes(c), `refused character in ${show(n)}`);
  assert(!/[\s.]$/.test(n) && !/^\s/.test(n), `space or dot at an end: ${show(n)}`);
  assert(!DEVICES.test(n.split('.')[0].trim()), `a device name: ${n}`);
  assert(n.length <= max, `${n.length} characters`);
  assert(n.isWellFormed(), 'half a character');
}
holds('file names: one plain name inside the chosen folder, cleaning twice changes nothing', text, (v) => {
  const n = rules.cleanFileName(v);
  plainName(n, 150);
  assert(!/\.aria2(__temp)?$/i.test(n), 'looks like aria2\'s control file');
  assert(rules.cleanFileName(n) === n, `cleaned again: ${show(rules.cleanFileName(n))}`);
}, ['..', '. .', 'NUL.zip', 'movie.', 'COM\u00b9', 'a.aria2', 'con.aria2', `${'x'.repeat(149)}. b`, `con.${'x'.repeat(146)}`]);
holds('file names: any kind of value gives a text', anything, (v) => { assert(typeof rules.cleanFileName(v) === 'string', 'not a text'); plainName(rules.cleanFileName(v), 150); });
holds('folders: at most three plain names, never above the base', (R) => R.list(0, 6, text).join(R.pick(['/', '\\', ''])), (v) => {
  const p = rules.cleanFolderPath(v); const parts = p ? p.split('\\') : [];
  assert(parts.length <= 3, 'deeper than three');
  for (const x of parts) { assert(x, 'empty part'); plainName(x, 80); }
  assert(`${path.win32.resolve(inside, p)}\\`.startsWith(`${inside}\\`), `leaves the base: ${p}`);
}, [`${'x'.repeat(79)}. b`, '../../x', 'C:\\Windows']);
holds('names from links: a broken %-escape never throws', text, (v) => assert(typeof rules.decodeName(v) === 'string', 'not a text'), ['100%.zip', '%E0%A4']);

/* ---------- retries ---------- */
const NOT_NOW = [408, 425, 429];
const MESSAGES = [(s) => `ERROR: Unable to download webpage: HTTP Error ${s}: Gone (caused by <HTTPError ${s}: Gone>)`, (s) => `ERROR: [generic] Unable to download webpage: HTTP Error ${s}`, (s) => `ERROR: unable to download video data: HTTP Error ${s}: x`, (s) => `Connection: HTTP Error ${s}`];
// How often a failure with this code is tried again while the line is being waited for (50 = for as long as it lasts).
const tries = (code) => { let n = 0; while (n < 50 && rules.shouldRetry(code, n, true, 3)) n += 1; return n; };
holds('retries: a final 4xx is never retried (403 from yt-dlp: three times)', (R) => ({
  status: R.chance(0.8) ? R.int(400, 499) : R.int(300, 599), message: R.int(0, MESSAGES.length - 1), bytes: R.pick([0, 0, 1, R.int(1, 1e12)]),
  exit: R.pick([1, 3, 8, 19, 22, 22, 22, 24, 29]), code: R.pick(['unknown', undefined, 'network']),
}), ({ status, message, bytes, exit, code }) => {
  if (!(status >= 300 && status < 600) || !MESSAGES[message]) return; // shrunk out of what the contract requires
  const final = status >= 400 && status < 500 && !NOT_NOW.includes(status);
  const plain = rules.codeOfStatus(status);
  assert(final ? tries(plain) === 0 : tries(plain) > 0, `HTTP ${status} -> ${plain}, tried again ${tries(plain)} times`);
  const said = MESSAGES[message](status); const tool = rules.classifyError(said);
  if (final) assert(tries(tool) <= (status === 403 ? 3 : 0), `yt-dlp "${said}" -> ${tool}, tried again ${tries(tool)} times`);
  const a = rules.afterAria2({ code, exitCode: exit }, status, bytes);
  assert(['stop', 'restart', 'wait', 'plain'].includes(a.next), String(a.next));
  if (a.next === 'plain') assert(!(bytes > 0), 'a plain request would throw the parts away');
  if (final && exit !== 8) assert(a.next !== 'wait', `HTTP ${status} with ${bytes} bytes waits for a day`);
  if (exit === 8 && bytes > 0) assert(a.next === 'restart', 'a site that cannot continue a file is asked again for ever');
}, [
  { status: 410, message: 0, bytes: 0, exit: 22, code: 'unknown' }, { status: 400, message: 0, bytes: 5, exit: 22, code: 'unknown' },
  { status: 451, message: 1, bytes: 5, exit: 22, code: 'network' }, { status: 500, message: 1, bytes: 5, exit: 8, code: 'unknown' },
]);
holds('retries: other codes are never retried', (R) => ({ code: R.pick(['refused', 'login', 'unavailable', 'method', 'expired', 'disk', 'drm', 'html-instead-of-file', 'cancelled', text(R)]), n: R.int(0, 9) }), ({ code, n }) => {
  if (code && !['network', 'ratelimit', 'unknown'].includes(code)) assert(!rules.shouldRetry(code, n, true, 3), code);
});

/* ---------- web pages ---------- */
const PAGES = ['<!DOCTYPE html><html>', '<html lang="ar">', '<head>', '<body class="x">', '<script>location="/login"</script>', '<meta charset=utf-8>', '<title>Login</title>', '<div id=a>', '<h1>404 Not Found</h1>', '<br />\n<b>Fatal error</b>: x', '<p>expired</p>', '<center>nginx</center>'];
const FRONT = ['', ' ', '\r\n\t', '<!-- a comment -->', '<!-- <x> -- -->\n', '<?xml version="1.0"?>'];
const aPage = (R) => ({ front: R.list(0, 3, () => R.pick(FRONT)), page: R.pick(PAGES), how: R.pick(['', 'bom', 'utf16le', 'utf16be']), up: R.chance(0.3) });
const asBytes = ({ front, page, how, up }) => {
  const t = `${front.join('')}${up ? page.toUpperCase() : page} rest of the page`;
  if (how === 'utf16le') return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(t, 'utf16le')]);
  if (how === 'utf16be') return Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(t, 'utf16le').swap16()]);
  return Buffer.from((how === 'bom' ? '\ufeff' : '') + t);
};
holds('web pages: recognised whatever comes before the first tag', aPage, (v) => {
  if (!PAGES.includes(v.page) || !Array.isArray(v.front) || v.front.some((f) => !FRONT.includes(f))) return;
  assert(rules.looksLikeHtml(asBytes(v).subarray(0, 512)), 'taken for a file');
}, [{ front: ['<!-- a comment -->'], page: PAGES[1], how: '', up: false }, { front: [], page: PAGES[9], how: '', up: false }, { front: [], page: PAGES[0], how: 'utf16le', up: false }]);
const MAGIC = ['504b0304', '1f8b0800', '25504446', '52617221', '377abcaf', '89504e47', 'ffd8ffe0', '000000186674797069736f6d', '494433', '4d5a9000'];
const TEXTS = ['{"a":"<html>"}', '[1]', 'id,name\n1,<b>', '-- SQL dump\nCREATE TABLE x', '<?xml version="1.0"?><rss>', '<svg xmlns="x">', '<plist version="1">', '<x:xmpmeta>', 'a < b', '%!PS', '<project>', '<bookmarks>', '<pages>', '<heading>'];
holds('web pages: real files are never taken for one', (R) => (R.chance(0.5) ? { start: R.pick(MAGIC), rest: R.list(0, 40, () => R.int(0, 255)) } : { start: R.pick(TEXTS), rest: text(R) }), ({ start, rest }) => {
  if (MAGIC.includes(start)) assert(!rules.looksLikeHtml(Buffer.concat([Buffer.from(start, 'hex'), Buffer.from(rest || [])])), 'taken for a page');
  if (TEXTS.includes(start)) assert(!rules.looksLikeHtml(Buffer.from(start + (rest || ''))), 'taken for a page');
});

/* ---------- cuts for many videos at once (3.17) ---------- */
const RULES = ['none', 'first', 'last', 'middle', 'trim', 'exact'];
holds('cuts: always inside the video, at least half a second, the whole video when it is too short or nothing is asked', (R) => ({
  cut: { rule: R.pick(RULES), n: R.pick([0, 0.2, 1, 5, 10, 30, R.int(0, 400)]), a: R.pick([0, 1, 5, R.int(0, 200)]), b: R.pick([0, 2, 5, R.int(0, 200)]), from: R.pick([0, 3, R.int(0, 300)]), to: R.pick([0, 3, 10, R.int(0, 300)]) },
  duration: R.pick([0, 0.4, 1, 5, 10, 10.05, 30, R.real() * 600]),
}), ({ cut, duration }) => {
  if (!cut || typeof duration !== 'number') return;
  const c = rules.cleanChoice({ cut }).cut; const d = duration; const r = rules.cutRange(c, d);
  if (r) {
    assert(r.start >= 0 && r.end > r.start && r.end - r.start >= 0.5, `a bad part ${show(r)}`);
    if (d > 0) assert(r.end <= d + 1e-9 && !(r.start === 0 && r.end >= d), `outside or the whole of a ${d} s video: ${show(r)}`);
  }
  // A part under half a second is no part; one that reaches the last tenth of a second is the whole video.
  const short = (n) => !(n >= 0.5) || (d > 0 && n >= Math.floor(d * 10) / 10);
  if (c.rule === 'none') assert(r === null, 'no cut asked');
  if (c.rule === 'first' && !short(c.n)) assert(r && r.start === 0 && Math.abs(r.end - Math.round(c.n * 10) / 10) < 1e-9, `first ${c.n}: ${show(r)}`);
  if (['first', 'last', 'middle'].includes(c.rule) && short(c.n)) assert(r === null, `${c.rule} ${c.n} of ${d} s must be the whole video`);
  if (['last', 'middle', 'trim'].includes(c.rule) && !(d > 0)) assert(r === null, 'a rule that needs the length, without it');
  if (c.rule === 'last' && r) assert(Math.abs(r.end - Math.round(d * 10) / 10) < 0.11, `last: ${show(r)} of ${d}`);
  if (c.rule === 'trim' && d > 0 && c.a + c.b >= d - 0.5) assert(r === null, `trims that meet: ${c.a}+${c.b} of ${d}`);
  if (c.rule === 'exact' && !(c.to > c.from)) assert(r === null, 'from after to');
}, [
  { cut: { rule: 'first', n: 10 }, duration: 5 }, { cut: { rule: 'first', n: 10 }, duration: 10 }, { cut: { rule: 'first', n: 10 }, duration: 30 },
  { cut: { rule: 'first', n: 0 }, duration: 30 }, { cut: { rule: 'last', n: 5 }, duration: 0 }, { cut: { rule: 'trim', a: 5, b: 5 }, duration: 10 },
  { cut: { rule: 'trim', a: 4, b: 4 }, duration: 10 }, { cut: { rule: 'middle', n: 4 }, duration: 10 }, { cut: { rule: 'exact', from: 20, to: 40 }, duration: 30 },
]);
for (const [cut, d, want] of [[{ rule: 'first', n: 10 }, 30, '0-10'], [{ rule: 'first', n: 10 }, 10, 'whole'], [{ rule: 'last', n: 5 }, 30, '25-30'], [{ rule: 'middle', n: 4 }, 10, '3-7'], [{ rule: 'trim', a: 2, b: 3 }, 10, '2-7'], [{ rule: 'trim', a: 6, b: 6 }, 10, 'whole'], [{ rule: 'exact', from: 20, to: 40 }, 30, '20-30'], [{ rule: 'first', n: 0 }, 30, 'whole']]) {
  const r = rules.cutRange(rules.cleanChoice({ cut }).cut, d); const got = r ? `${r.start}-${r.end}` : 'whole';
  if (got !== want) say(false, `cut ${cut.rule} on ${d} s`, `${got}, not ${want}`);
}

/* ---------- is it here already? ---------- */
const NAMES = ['game.rar', 'Game.rar', 'game (2).rar', 'game (12).RAR', 'game2.rar', 'other.zip', 'game', ''];
const thing = (R) => ({ url: `u${R.int(1, 4)}`, name: R.pick(NAMES), size: R.pick([0, 100, 100, 200]) });
const base = (n) => n.toLowerCase().replace(/ \(\d+\)/, '');
const truly = (a, b) => !(a.size && b.size && a.size !== b.size) && (a.url === b.url || Boolean(a.name && a.size && a.size === b.size && base(a.name) === base(b.name)));
holds('already here: only the same link, or the same name and size; never two known sizes that differ; the best answer first', (R) => ({
  want: thing(R), past: R.list(0, 4, () => ({ ...thing(R), bad: R.chance(0.3), on: R.pick(['same', 'same', 'gone', 'changed']) })), list: R.list(0, 2, () => thing(R)),
}), ({ want, past, list }) => {
  if (!want || typeof want.url !== 'string' || typeof want.name !== 'string' || !Array.isArray(past) || !Array.isArray(list) || ![...past, ...list].every((x) => x && typeof x.url === 'string' && typeof x.name === 'string')) return;
  const p = past.map((x, i) => ({ url: x.url, file: `D:\\g\\${x.name}`, size: x.size, at: 1000 - i, bad: x.bad, onDisk: x.on === 'gone' ? -1 : x.on === 'changed' ? x.size + 7 : x.size }));
  const r = rules.alreadyHave(want, p, list.map((x, i) => ({ id: String(i), status: 'paused', percent: 5, ...x })));
  const inList = list.some((x) => truly(want, x)); const same = past.map((x) => truly(want, x)); const good = past.some((x, i) => same[i] && !x.bad && x.size > 0 && x.on === 'same');
  const state = inList ? 'list' : good ? 'have' : past.some((x, i) => same[i] && x.bad && x.on !== 'gone') ? 'bad' : same.some(Boolean) ? 'gone' : null;
  assert((r ? r.state : null) === state, `said ${r && r.state}, it is ${state}`);
  if (state === 'have') assert(p.some((x) => x.file === r.file && x.onDisk === x.size && x.at === r.at), 'it points to a file that is not there');
});

/* ---------- queue.json ---------- */
const SECRET = 'KDSECRET';
holds('cookies: never in what goes to queue.json', (R) => ({ ...record(R).option, cookie: `sid=${SECRET}${R.u32()}; ${text(R)}`, extra: R.int(0, 9) }), (v) => {
  const o = rules.withoutSecrets(v);
  assert(!JSON.stringify(o).includes(SECRET) && !('cookie' in o), 'the cookie is there');
  const { cookie, ...rest } = v; void cookie;
  assert(JSON.stringify(o) === JSON.stringify(rest), 'something else was lost');
});
holds('queue.json: a damaged one never throws and gives only records of the right shape', (R) => damaged(R, R.list(1, 4, record)), (v) => {
  const list = rules.readQueueText(v);
  assert(Array.isArray(list), 'no list');
  for (const r of list) {
    assert(typeof r.url === 'string' && r.option && typeof r.option.kind === 'string', `shape ${show(r)}`);
    for (const k of ['id', 'title', 'folder', 'base', 'queue', 'partUrl']) assert(r[k] === undefined || typeof r[k] === 'string', `${k} is ${show(r[k])}`);
    for (const k of ['attempts', 'limit', 'size']) assert(r[k] === undefined || (Number.isFinite(r[k]) && r[k] >= 0), `${k} is ${r[k]}`);
    if (r.option.kind === 'file') { assert(typeof r.option.name === 'string', 'the name is not a text'); plainName(r.option.name, 150); }
  }
}, ['', 'null', '[null]', '[{"url":"http://a/","option":{"kind":"audio"}}]', '[{"url":"http://a/","title":{"toString":1},"option":{"kind":"file","name":"..\\\\..\\\\x"},"attempts":-5}]']);
holds('queue.json: a healthy one comes back whole', (R) => R.list(1, 4, record), (v) => {
  if (!v.every((r) => r && typeof r === 'object' && r.option && typeof r.option.kind === 'string' && typeof r.url === 'string')) return;
  const back = rules.readQueueText(JSON.stringify(v));
  assert(back.length === v.length, `${back.length} of ${v.length}`);
  back.forEach((r, i) => { for (const k of ['id', 'url', 'title', 'folder', 'base', 'later', 'paused', 'size', 'queue']) assert(r[k] === v[i][k], `${k} changed`); });
});

const unique = (R) => R.list(1, 6, record).map((r, i) => ({ ...r, id: `${i}${r.id.slice(1)}` }));
// The helper's own text, cut or with some characters changed (never only re-ordered JSON).
const hurt = (R, t) => { if (R.chance(0.4)) return t.slice(0, R.int(0, t.length)); const a = [...t]; for (let i = R.int(1, 4); i > 0; i--) a[R.int(0, a.length - 1)] = R.pick(['\u0000', '"', '{', '}', '[', ']', ',', 'x', '\ufffd']); return a.join(''); };
holds('queue.json damaged: every entry still whole comes back, a loss is never silent, the copy fills the rest', (R) => { const list = unique(R); return { list, text: hurt(R, JSON.stringify(list)) }; }, ({ list, text }) => {
  if (typeof text !== 'string' || !Array.isArray(list) || !list.every((r) => r && r.option && typeof r.option.kind === 'string' && typeof r.url === 'string' && /^[a-f0-9]{12}$/.test(r.id))) return;
  const alone = rules.recoverQueue(text); const ids = new Set(alone.list.map((r) => r.id));
  for (const r of list) assert(ids.has(r.id) || !text.includes(JSON.stringify(r)), `an entry that is still whole is lost: ${r.id}`);
  if (alone.list.length < list.length) assert(alone.lost > 0 || alone.more, 'an entry is gone and nobody is told');
  const both = rules.recoverQueue(text, JSON.stringify(list));
  if (!both.damaged) return;
  for (const r of list) {
    const back = both.list.filter((x) => x.url === r.url).length; const were = list.filter((x) => x.url === r.url).length;
    assert(both.list.some((x) => x.id === r.id || x.url === r.url), `not back: ${r.id}`); assert(back <= were, `twice: ${r.url}`);
  }
});
holds('queue.json damaged: the number told is the number lost', (R) => { const list = unique(R); return { list, bad: list.map(() => R.chance(0.3)), how: R.int(0, 1) }; }, ({ list, bad, how }) => {
  if (!Array.isArray(list) || !Array.isArray(bad) || bad.length !== list.length || !list.every((r) => r && r.option && typeof r.option.kind === 'string' && r.option.kind && typeof r.url === 'string' && /^[a-f0-9]{12}$/.test(r.id))) return;
  // Spoiled so that it cannot be read: its option, or its id as well. Two spoiled ones side by side without ids look like one.
  if (how && bad.some((b, i) => b && (bad[i + 1] || !i))) return;
  const text = `[${list.map((r, i) => (bad[i] ? JSON.stringify(r).replace('"option":{', '"option":\u0000').replace('"id":"', how ? '"id":"\u0000' : '"id":"') : JSON.stringify(r))).join(',')}]`;
  const n = bad.filter(Boolean).length; const r = rules.recoverQueue(text);
  assert(r.list.length === list.length - n && r.lost === n, `${n} spoiled; ${r.list.length} back, ${r.lost} told`);
});
holds('queue.json healthy: the copy is never used', (R) => ({ now: unique(R), before: unique(R) }), ({ now, before }) => {
  if (!Array.isArray(now) || !now.every((r) => r && r.option && typeof r.option.kind === 'string' && typeof r.url === 'string')) return;
  const r = rules.recoverQueue(JSON.stringify(now), JSON.stringify(before)); assert(!r.damaged && !r.lost && r.list.length === now.length && !r.list.some((x) => x.fromCopy), 'something was taken from it');
});

/* ---------- on a real disk, with a real helper ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, every = 100) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(every); } };
const PORT = 17698; const FPORT = 18203;
const DATA = path.join(BASE, 'data'); const OUT = path.join(BASE, 'out'); const DISK = path.join(BASE, 'disk'); const LOG = path.join(BASE, 'helper.log');
const FILES = ['queue.json', 'queue.last-good.json', 'queue-config.json', 'history.json', 'unfinished.json', 'notices.json'];
let helper = null; let token = '';
const call = (method, route, body) => new Promise((resolve) => {
  const q = http.request({ host: '127.0.0.1', port: PORT, path: route, method, timeout: 8000, headers: { 'Content-Type': 'application/json', 'X-KD-Token': token } }, (r) => {
    let t = ''; r.on('data', (d) => { t += d; }); r.on('end', () => { let data = null; try { data = JSON.parse(t); } catch { /* text */ } resolve({ status: r.statusCode, data }); });
  });
  q.on('error', () => resolve({ status: 0 })); q.on('timeout', () => q.destroy());
  q.end(body ? JSON.stringify(body) : undefined);
});
async function start() {
  const log = fs.openSync(LOG, 'w');
  helper = spawn(process.execPath, [HELPER], { env: { ...process.env, KD_PORT: String(PORT), KD_DATA: DATA, KD_OUT: OUT, KD_PROJECTS: '', KD_ASK: '0', KD_PARTIALS: 'beside', KD_KEEP_DAYS: '3', KD_TEST_NET_DELAYS: '300' }, stdio: ['ignore', log, log], windowsHide: true });
  fs.closeSync(log);
  return until(async () => {
    if (helper.exitCode !== null) return 'dead';
    try { token = fs.readFileSync(path.join(DATA, 'pairing-code.txt'), 'utf8').trim(); } catch { return false; }
    return (await call('GET', '/queue')).status === 200 && 'up';
  }, 20000);
}
async function stop() {
  const h = helper;
  if (!h || h.exitCode !== null || h.signalCode) return;
  const gone = new Promise((r) => h.once('exit', r));
  spawnSync('taskkill', ['/PID', String(h.pid), '/T', '/F'], { windowsHide: true });
  await gone;
}
const crash = () => fs.readFileSync(LOG, 'utf8').split(/\r?\n/).filter((l) => /Error|at /.test(l)).slice(0, 3).join(' ');
const everything = (dir) => { // folders may disappear while it looks
  let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { /* gone */ }
  return list.flatMap((e) => (e.isDirectory() ? everything(path.join(dir, e.name)) : [path.join(dir, e.name)]));
};
const strays = () => everything(BASE).filter((f) => f !== LOG && ![DATA, OUT, DISK].some((d) => f.startsWith(d + path.sep)));

async function namesOnDisk() {
  const dir = path.join(DISK, 'chosen'); fs.mkdirSync(dir, { recursive: true });
  let n = 0; let wrong = '';
  for (let i = 0; i < 500 && !wrong; i++) {
    const raw = text(rng(SEED + i)); const name = rules.cleanFileName(raw);
    if (!name) continue;
    n += 1;
    try { fs.writeFileSync(path.join(dir, name), 'x'); } catch (e) { wrong = `${show(raw)}: ${e.message}`; break; }
    const there = fs.readdirSync(dir);
    if (there.length !== 1 || there[0] !== name) wrong = `${show(raw)} -> ${show(there)}`; else fs.rmSync(path.join(dir, name));
  }
  if (fs.readdirSync(DISK).length !== 1) wrong = `written outside: ${fs.readdirSync(DISK)}`;
  say(!wrong, 'file names: Windows stores exactly that name, in that folder', wrong || `${n} files written`);
}

async function damagedFiles() {
  const starts = Number(process.env.KD_STARTS) || 40; let wrong = ''; let records = 0;
  const kept = [
    { 'queue.json': '[{"url":"http://127.0.0.2:9/a","option":{"kind":"audio"},"paused":true}]' },
    { 'queue.json': '[{"url":"http://127.0.0.2:9/a","title":{"toString":1},"option":{"kind":"file"},"paused":true}]' },
    { 'queue.json': '[{"url":"http://127.0.0.2:9/a","option":{"kind":"audio","format":{"toString":1,"valueOf":1}},"paused":true}]' },
    { 'queue-config.json': 'null' }, { 'history.json': '[null]' },
    { 'unfinished.json': '[null]', 'queue.json': JSON.stringify([record(rng(1))]) },
  ];
  const broken = (R) => {
    const list = R.list(5, 40, record); records += list.length;
    const files = { 'queue.json': damaged(R, list) };
    if (R.chance(0.4)) files['queue-config.json'] = JSON.stringify(R.chance(0.5) ? anything(R) : { maxParallel: anything(R), queues: anything(R), schedule: anything(R), report: anything(R), speedRules: [anything(R)], extract: anything(R) });
    if (R.chance(0.4)) files['history.json'] = JSON.stringify(R.list(1, 5, () => anything(R)));
    if (R.chance(0.4)) files['unfinished.json'] = JSON.stringify(R.list(1, 5, () => anything(R)));
    return files;
  };
  for (let i = 0; i < starts + kept.length && !wrong; i++) {
    const files = kept[i] || broken(rng(SEED + i));
    for (const f of FILES) fs.rmSync(path.join(DATA, f), { force: true });
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(DATA, f), t);
    const up = await start();
    if (up === 'up') for (const r of ['/jobs', '/history', '/unfinished', '/queue']) { const a = await call('GET', r); if (a.status !== 200) wrong = `${r} answers ${a.status}`; }
    await sleep(150);
    if (up !== 'up' || helper.exitCode !== null) wrong = `the helper stopped: ${crash()}`;
    if (wrong) wrong += ` — start ${i}, files ${show(files)}`;
    await stop();
  }
  for (const f of FILES) fs.rmSync(path.join(DATA, f), { force: true });
  wrong = wrong || strays().join();
  say(!wrong, 'damaged queue, settings, history and unfinished files: the helper starts and answers', wrong || `${starts} random starts (${records} queue records) + ${kept.length} kept`);
}

// A tool left over from a helper that crashed still has the temp folder (or a file in it) open.
async function heldTemp() {
  const tmp = path.join(DATA, 'tmp'); fs.mkdirSync(tmp, { recursive: true });
  const ps = "$f = [IO.File]::Open($env:KD_HOLD, 'Create', 'Write', 'None'); 'held'; Start-Sleep 60";
  const holder = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { cwd: tmp, env: { ...process.env, KD_HOLD: path.join(tmp, 'part.tmp') }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  await new Promise((r) => holder.stdout.once('data', r));
  const up = await start(); const why = up === 'up' ? '' : crash();
  await stop(); holder.kill();
  say(up === 'up', 'a leftover tool still holds the temp folder: the helper starts', why || 'kept');
}

async function downloads() {
  const answers = new Map(); const hits = new Map();
  const server = http.createServer((q, s) => {
    const key = q.url.split('/')[1]; const a = answers.get(key);
    if (!a) { s.writeHead(404); s.end(); return; }
    hits.set(key, (hits.get(key) || 0) + 1);
    if (a.slow) { s.writeHead(200, { 'Content-Length': 5e6 }); s.write('x'); return; }
    // Some refuse aria2 (it is the only one that sends no sec-fetch-mode), so the plain request saves the file.
    if (a.refuse && !q.headers['sec-fetch-mode']) { s.writeHead(403); s.end(); return; }
    s.writeHead(a.status || 200, { 'Content-Type': a.type || 'application/octet-stream', 'Content-Length': a.body.length, ...(a.disposition ? { 'Content-Disposition': a.disposition } : {}) });
    s.end(q.method === 'HEAD' ? undefined : a.body);
  });
  await new Promise((r) => server.listen(FPORT, '127.0.0.2', r));
  assert(await start() === 'up', `no helper: ${crash()}`);
  await call('POST', '/queue/config', { maxParallel: 8 });
  const get = async (key, a, name, extra = {}) => {
    answers.set(key, a);
    if (/^\.+$/.test(a.path || '')) a.path = ''; // "/x/.." is "/" before it is ever sent
    const r = await call('POST', '/download', { url: `http://127.0.0.2:${FPORT}/${key}/${a.path || ''}`, title: key, option: { kind: 'file', name, ...(a.cookie ? { cookie: a.cookie } : {}) }, ...extra });
    return r.data && r.data.id ? r.data.id : null;
  };
  const end = (id) => until(async () => { const j = (await call('GET', `/jobs/${id}`)).data; return j && ['done', 'error'].includes(j.status) ? j : null; }, 60000, 250);
  // What each download was last seen doing, and when, for a failure that says more than "did not finish".
  const seen = new Map(); let watching = true;
  const watch = (async () => {
    while (watching) {
      const r = await call('GET', '/jobs'); const now = Date.now();
      for (const j of (r.data && r.data.jobs) || []) { const s = seen.get(j.id); seen.set(j.id, { first: s ? s.first : now, last: now, is: `${j.status}/${j.stage}${j.extra ? ` ${j.extra}` : ''}${j.error ? ` ${j.error}` : ''}` }); }
      await sleep(100);
    }
  })();
  const lastSeen = (id) => { const s = seen.get(id); return s ? `last ${s.is} ${((s.last - s.first) / 1000).toFixed(1)} s after it was first listed, ${((Date.now() - s.last) / 1000).toFixed(1)} s ago` : 'never listed'; };
  // Asked only after all are sent: more than 50, and each one must still be listed (the helper once forgot the first).
  const ends = async (ids) => new Map(await Promise.all(ids.filter(Boolean).map(async (id) => [id, await end(id)])));

  // Another program (a virus scanner) has the history and the queue open: the file is still a finished download.
  {
    const ps = "$a = foreach ($f in 'history.json', 'queue.json') { [IO.File]::Open((Join-Path $env:KD_HOLD $f), 'OpenOrCreate', 'Read', 'Read') }; 'held'; Start-Sleep 60";
    const holder = spawn('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, KD_HOLD: DATA }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    await new Promise((r) => holder.stdout.once('data', r));
    const j = await end(await get('held', { body: Buffer.from('some bytes') }, 'held.bin')); holder.kill();
    // Nothing else happens now: the lists must still reach the disk by themselves.
    const saved = await until(() => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'history.json'), 'utf8')).some((h) => /held\.bin$/.test(h.file)); } catch { return false; } }, 5000);
    say(Boolean(j) && j.status === 'done' && saved, 'history and queue files locked by another program: the download is done, and saved once they are free', `${j ? `${j.status} ${j.error}` : 'did not finish'}${saved ? '' : ', not in history.json'}`);
  }

  let wrong = ''; let n = 0; const named = [];
  for (const [i, sent] of ['NUL', 'con.zip', '..', '100%.zip'].entries()) for (const how of [{ path: encodeURIComponent(sent) }, { disposition: `attachment; filename="${sent}"` }]) for (const refuse of [true, false]) named.push([sent, await get(`k${i}${named.length}`, { body: Buffer.from('PK\u0003\u0004 bytes, not a page'), refuse, ...how }, '')]); // kept
  for (let i = 0; i < 60; i++) {
    const R = rng(SEED + i); const sent = text(R).replace(/[\u0000-\u001f\u007f-\uffff]/g, '').slice(0, 200);
    named.push([sent, await get(`n${i}`, { body: Buffer.from('PK\u0003\u0004 bytes, not a page'), refuse: R.chance(0.5), disposition: R.chance(0.6) ? `attachment; filename="${sent.replace(/"/g, '')}"` : '', path: R.chance(0.5) ? encodeURIComponent(sent) : '100%.bin' }, R.chance(0.4) ? text(R) : '', { folder: `n${i}/${R.chance(0.4) ? text(R) : ''}` })]);
  }
  await until(async () => { const r = await call('GET', '/jobs'); return r.data && !r.data.jobs.some((j) => ['queued', 'running'].includes(j.status)); }, 90000);
  const saved = await ends(named.map((x) => x[1]));
  const unfinished = named.filter(([, id]) => id && !saved.get(id)).map(([sent, id]) => `${show(sent)} ${lastSeen(id)}`);
  if (unfinished.length) wrong = `${unfinished.length} of ${named.length} did not finish: ${unfinished.join('; ')}`;
  for (const [sent, id] of named) {
    if (!id) continue;
    n += 1; const j = saved.get(id);
    if (!j || j.status !== 'done') wrong = wrong || `${show(sent)}: ${j ? `${j.errorCode} ${j.error}` : 'did not finish'}`;
  }
  if (helper.exitCode !== null) wrong = `the helper stopped: ${crash()}`;
  wrong = wrong || strays().join() || (n < 50 ? `only ${n} accepted` : '');
  say(!wrong, 'names sent by a site: every file is saved, none outside the chosen folder', wrong || `${n} downloads`);

  wrong = ''; const pages = [];
  for (let i = 0; i < 40; i++) {
    const R = rng(SEED + 1000 + i); const v = aPage(R); const name = `p${i}.${R.pick(['zip', 'mp4', 'iso', 'sql', 'mkv', 'pdf', 'exe', 'jpg', 'csv', 'psd'])}`;
    pages.push([name, v, await get(`p${i}`, { body: asBytes(v), type: R.pick(['text/html', 'application/octet-stream']), refuse: R.chance(0.3) }, name)]);
  }
  const refused = await ends(pages.map((x) => x[2]));
  for (const [name, v, id] of pages) {
    const j = refused.get(id);
    if (!j || j.status !== 'error' || everything(OUT).some((f) => path.basename(f) === name)) wrong = wrong || `${name} ${show(v)}: ${j && j.status}`;
  }
  say(!wrong, 'a web page instead of the file: never saved, the download fails', wrong || `${pages.length} downloads`);

  wrong = ''; const finals = [];
  for (const status of [400, 401, 402, 403, 404, 405, 406, 409, 410, 416, 418, 422, 451, 499]) finals.push([status, await get(`s${status}`, { status, body: Buffer.from('no') }, `s${status}.bin`)]);
  for (const [status, id] of finals) {
    const j = await end(id); const before = hits.get(`s${status}`); await sleep(700);
    if (!j || j.status !== 'error' || hits.get(`s${status}`) !== before) wrong = wrong || `HTTP ${status}: ${j ? j.status : 'still trying'}`;
  }
  say(!wrong, 'a final 4xx: the download stops, the site is not asked again', wrong || `${finals.length} statuses`);

  for (let i = 0; i < 5; i++) await get(`c${i}`, { slow: true, cookie: `sid=${SECRET}${i}; a=b` }, `c${i}.bin`);
  await sleep(900);
  const waiting = JSON.parse(fs.readFileSync(path.join(DATA, 'queue.json'), 'utf8')).length;
  for (const j of (await call('GET', '/jobs')).data.jobs) if (['running', 'queued'].includes(j.status)) await call('POST', `/jobs/${j.id}/pause`);
  await until(async () => (await call('GET', '/jobs')).data.jobs.every((j) => j.status !== 'running'), 8000); await sleep(600);
  const leaks = everything(DATA).filter((f) => fs.readFileSync(f).includes(SECRET)).map((f) => path.basename(f));
  say(waiting === 5 && !leaks.length, 'cookies: in no file of the data folder while five downloads that use them run and stop', leaks.length ? `found in ${leaks}` : `${waiting} downloads in queue.json`);
  watching = false; await watch;
  await stop(); server.close(); server.closeAllConnections();
}

(async () => {
  console.log(`seed ${SEED}`);
  for (const d of [DATA, OUT]) fs.mkdirSync(d, { recursive: true });
  for (const part of [namesOnDisk, damagedFiles, heldTemp, downloads]) {
    if (process.env.KD_FAST) break; // only the functions
    try { await part(); } catch (e) { say(false, part.name, e.stack); await stop(); }
  }
  await stop(); await sleep(300);
  if (!process.env.KD_KEEP) fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  console.log(`${passed} passed, ${failed} failed; seed ${SEED}`);
  process.exit(failed ? 1 : 0);
})();
