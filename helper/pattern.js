'use strict';
// IDM-style batch patterns (K8): "https://x.com/file[001-100].jpg" -> file001.jpg ... file100.jpg.
// A range is [from-to] or [from-to:step]: numbers (zero padding kept when `from` starts with 0, e.g. [001-100]) or
// single letters of the same case ([a-z], [A-F]). Ranges may run backwards ([10-1]). Several ranges multiply, the
// last one changing fastest. Every "[" must start a valid range; anything else throws a clear Error.
const MAX = 1000;

function bad(msg) { return new Error('bad pattern: ' + msg); }

function parseRange(body, at) {
  const m = /^\s*([0-9]+|[a-zA-Z])\s*-\s*([0-9]+|[a-zA-Z])\s*(?::\s*([0-9]+)\s*)?$/.exec(body);
  if (!m) throw bad(`"[${body}]" at ${at} is not a range like [1-10], [001-100] or [a-z]`);
  const [, a, b, s] = m;
  const step = s === undefined ? 1 : Number(s);
  if (!step) throw bad(`step 0 in "[${body}]"`);
  const numA = /^\d+$/.test(a); const numB = /^\d+$/.test(b);
  if (numA !== numB) throw bad(`"[${body}]" mixes a number and a letter`);
  if (numA) {
    const from = Number(a); const to = Number(b);
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to)) throw bad(`"[${body}]" is too large`);
    const width = a.length > 1 && a[0] === '0' ? a.length : 0;
    const n = Math.floor(Math.abs(to - from) / step) + 1;
    const dir = to >= from ? 1 : -1;
    return { n, at: (i) => String(from + dir * i * step).padStart(width, '0') };
  }
  const lower = (c) => c >= 'a' && c <= 'z';
  if (lower(a) !== lower(b)) throw bad(`"[${body}]" mixes upper and lower case`);
  const from = a.charCodeAt(0); const to = b.charCodeAt(0);
  const n = Math.floor(Math.abs(to - from) / step) + 1;
  const dir = to >= from ? 1 : -1;
  return { n, at: (i) => String.fromCharCode(from + dir * i * step) };
}

// -> [string | {n, at(i)}]
function parse(pattern) {
  if (typeof pattern !== 'string' || !pattern.trim()) throw bad('empty');
  const parts = [];
  let text = '';
  let i = 0;
  while (i < pattern.length) {
    const c = pattern[i];
    if (c === ']') throw bad(`"]" without "[" at ${i}`);
    if (c !== '[') { text += c; i++; continue; }
    const end = pattern.indexOf(']', i + 1);
    if (end < 0) throw bad(`"[" at ${i} is never closed`);
    const body = pattern.slice(i + 1, end);
    if (body.includes('[')) throw bad(`"[" inside a range at ${i}`);
    if (text) { parts.push(text); text = ''; }
    parts.push(parseRange(body, i));
    i = end + 1;
  }
  if (text) parts.push(text);
  return parts;
}

function count(pattern) {
  return parse(pattern).reduce((n, p) => (typeof p === 'string' ? n : n * p.n), 1);
}

// The k-th result (0-based) without expanding the rest.
function nth(parts, k) {
  let out = '';
  const ranges = parts.filter((p) => typeof p !== 'string');
  const idx = new Map();
  for (let r = ranges.length - 1; r >= 0; r--) { idx.set(ranges[r], k % ranges[r].n); k = Math.floor(k / ranges[r].n); }
  for (const p of parts) out += typeof p === 'string' ? p : p.at(idx.get(p));
  return out;
}

function expand(pattern) {
  const parts = parse(pattern);
  const n = parts.reduce((c, p) => (typeof p === 'string' ? c : c * p.n), 1);
  if (n > MAX) throw new Error('too many');
  const out = new Array(n);
  for (let k = 0; k < n; k++) out[k] = nth(parts, k);
  return out;
}

// { count, first, last } for a live preview, also above the limit (count says how many).
function preview(pattern) {
  const parts = parse(pattern);
  const n = parts.reduce((c, p) => (typeof p === 'string' ? c : c * p.n), 1);
  return { count: n, first: nth(parts, 0), last: nth(parts, n - 1) };
}

module.exports = { expand, count, preview, MAX };
