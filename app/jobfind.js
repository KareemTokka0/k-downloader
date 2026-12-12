'use strict';
// Finds a download again when its id is gone (the helper restarted, or the download was added again): the same link,
// or the same name in the same folder (a link can be refreshed). Never guesses: a name alone is not enough.
// `known` is what was last seen of it: { url, title, out, file, kind }.

const ACTIVE = ['running', 'queued', 'asking', 'paused'];
const same = (a, b) => Boolean(a) && Boolean(b) && String(a).toLowerCase() === String(b).toLowerCase();

function findAgain(jobs, known) {
  if (!known || !Array.isArray(jobs)) return null;
  const score = (j) => {
    if (known.kind && j.kind && known.kind !== j.kind) return 0;
    const link = Boolean(known.url) && j.url === known.url;
    const place = same(j.out, known.out) && same(j.title, known.title);
    const file = same(j.file, known.file);
    if (!link && !place && !file) return 0;
    // The same video in another quality has the same link but another key.
    if (link && known.key && j.key && known.key !== j.key) return 0;
    return (link ? 4 : 0) + (file ? 3 : 0) + (place ? 2 : 0) + (ACTIVE.includes(j.status) ? 8 : 0);
  };
  let best = null; let top = 0;
  for (const j of jobs) { const s = score(j); if (s > top) { top = s; best = j; } }
  return best;
}

const identity = (j) => ({ url: j.url || '', title: j.title || '', out: j.out || '', file: j.file || '', kind: j.kind || '', key: j.key || '' });

module.exports = { findAgain, identity };
