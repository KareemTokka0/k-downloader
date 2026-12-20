'use strict';
// A small seeded random generator and a runner for property tests: the same seed gives the same inputs, and a failing
// input is shrunk to a smaller one that still fails. No library.
function rng(seed) {
  let s = seed >>> 0;
  const u32 = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (t ^ (t >>> 14)) >>> 0; };
  const R = {
    u32, real: () => u32() / 4294967296,
    int: (a, b) => a + Math.floor(R.real() * (b - a + 1)),
    chance: (p) => R.real() < p,
    pick: (list) => list[R.int(0, list.length - 1)],
    weighted: (pairs) => { let n = R.real() * pairs.reduce((t, p) => t + p[1], 0); for (const [v, w] of pairs) { n -= w; if (n < 0) return v; } return pairs[0][0]; },
    list: (a, b, make) => Array.from({ length: R.int(a, b) }, () => make(R)),
  };
  return R;
}

// Smaller versions of a value, the biggest cuts first.
function* smaller(v) {
  if (typeof v === 'string' || Array.isArray(v)) {
    for (let n = v.length; n >= 1; n = Math.floor(n / 2)) for (let i = 0; i + n <= v.length; i += n) yield typeof v === 'string' ? v.slice(0, i) + v.slice(i + n) : [...v.slice(0, i), ...v.slice(i + n)];
  }
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) for (const x of smaller(v[i])) yield [...v.slice(0, i), x, ...v.slice(i + 1)]; }
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) {
    const { [k]: one, ...rest } = v; yield rest;
    for (const x of smaller(one)) yield { ...v, [k]: x };
  } else if (typeof v === 'number' && v) { yield 0; if (Number.isInteger(v) && Math.abs(v) > 1) yield Math.trunc(v / 2); }
}

// Runs `check` (throws when the contract is broken) on `runs` inputs. Returns null, or { index, value, error } with the
// smallest failing input found.
function property({ seed, runs, make, check }) {
  const fails = (v) => { try { check(v); return null; } catch (e) { return e; } };
  for (let i = 0; i < runs; i++) {
    let value = make(rng(seed + i)); let error = fails(value);
    if (!error) continue;
    for (let again = true, tries = 0; again && tries < 5000;) {
      again = false;
      for (const s of smaller(value)) { tries += 1; const e = fails(s); if (e) { value = s; error = e; again = true; break; } if (tries >= 5000) break; }
    }
    return { index: i, value, error };
  }
  return null;
}
module.exports = { rng, property, smaller };
