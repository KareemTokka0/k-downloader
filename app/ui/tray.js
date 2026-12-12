'use strict';
// The small downloads panel above the clock (app/traypanel.js).
const T = {
  en: { head: (n) => `${n} downloading`, none: 'Nothing is downloading now.', offline: 'Reconnecting to the downloads…', manager: 'All downloads', app: 'Open K Downloader',
    paused: 'Paused', pausing: 'Pausing…', diskBusy: 'Preparing space on the disk…', queued: 'In the queue', connecting: 'Connecting…', processing: 'Finishing the file…', retry: (n) => `Retrying in ${n} s`, net: (n) => `Waiting for network · ${n} s`, left: (s) => `${s} left`,
    pause: 'Pause', resume: 'Resume', window: 'Open its window' },
  ar: { head: (n) => `${n} بيحمّل`, none: 'مفيش حاجة بتتحمّل دلوقتي.', offline: 'بيرجع يتصل بالتحميلات…', manager: 'كل التحميلات', app: 'افتح K Downloader',
    paused: 'متوقف مؤقتًا', pausing: 'بيتوقف…', diskBusy: 'بيجهّز مكان الملف على الهارد…', queued: 'في الطابور', connecting: 'بيتصل…', processing: 'بيجهّز الملف…', retry: (n) => `هيجرّب تاني بعد ${n} ث`, net: (n) => `مستني الشبكة · ${n} ث`, left: (s) => `باقي ${s}`,
    pause: 'إيقاف مؤقت', resume: 'كمّل', window: 'افتح نافذته' },
};
const ICONS = { pause: 'M8 5v14M16 5v14', resume: 'M7 4l13 8-13 8z', window: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6' };
const $ = (id) => document.getElementById(id);
let L = T.en;
const speed = (b) => { const s = b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB/s` : `${Math.round((b || 0) / 1024)} KB/s`; return L === T.ar ? `\u2066${s}\u2069` : s; };
const time = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(Math.floor(s % 60))}` : `${m}:${p(Math.floor(s % 60))}`; };

const rows = new Map(); // id -> its elements, kept between refreshes so a click is never lost
function button(kind, onclick) {
  const b = document.createElement('button'); b.type = 'button'; b.addEventListener('click', onclick);
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.append(p); b.append(s);
  const set = (k) => { p.setAttribute('d', ICONS[k]); b.title = L[k]; b.setAttribute('aria-label', L[k]); };
  set(kind);
  return { b, set };
}
function makeRow(id) {
  const div = (c, tag = 'div') => { const e = document.createElement(tag); if (c) e.className = c; return e; };
  const r = { root: div('row'), name: div('name'), bar: div('bar'), fill: div('', 'i'), state: div('', 'span'), right: div('', 'span'), status: '' };
  const info = div('info'); const line = div('line'); const acts = div('acts');
  r.bar.append(r.fill); line.append(r.state, r.right); info.append(r.name, r.bar, line);
  r.toggle = button('pause', async () => { await window.kdt.act(id, r.status === 'paused' ? 'resume' : 'pause'); refresh(); });
  r.open = button('window', () => window.kdt.window(id));
  acts.append(r.toggle.b, r.open.b); r.root.append(info, acts);
  return r;
}
function stateOf(j) {
  if (j.status === 'paused') return j.pausing ? L.pausing : L.paused;
  if (j.diskBusy) return L.diskBusy;
  if (j.status === 'queued') return j.stage === 'retry' ? (j.waitingNetwork ? L.net(j.retryIn) : L.retry(j.retryIn)) : L.queued;
  if (j.stage === 'download') return j.speed ? speed(j.speed) : L.connecting;
  return j.stage === 'prepare' ? L.connecting : L.processing;
}
function draw(d) {
  L = T[d.lang] || T.en;
  document.documentElement.lang = d.lang; document.documentElement.dir = d.lang === 'ar' ? 'rtl' : 'ltr';
  $('manager').textContent = L.manager; $('app').textContent = L.app;
  const running = d.items.filter((j) => j.status === 'running');
  $('head').textContent = L.head(running.length);
  $('total').textContent = running.length ? speed(running.reduce((s, j) => s + j.speed, 0)) : '';
  if (d.offline || !d.items.length) {
    rows.clear();
    const e = document.createElement('div'); e.className = 'empty'; e.textContent = d.offline ? L.offline : L.none;
    $('list').replaceChildren(e);
    return;
  }
  for (const id of [...rows.keys()]) if (!d.items.some((j) => j.id === id)) rows.delete(id);
  const order = d.items.map((j) => {
    if (!rows.has(j.id)) rows.set(j.id, makeRow(j.id));
    const r = rows.get(j.id);
    r.status = j.status;
    r.name.textContent = j.title; r.name.title = j.title;
    r.fill.style.width = `${Math.min(100, j.percent)}%`;
    r.bar.classList.toggle('paused', j.status === 'paused');
    r.state.textContent = `${Math.floor(j.percent)}% · ${stateOf(j)}`;
    r.right.textContent = j.status === 'running' && j.speed && j.eta ? L.left(time(j.eta)) : '';
    r.toggle.set(j.status === 'paused' ? 'resume' : 'pause'); r.open.set('window');
    r.toggle.b.hidden = j.kind !== 'file';
    return r.root;
  });
  const list = $('list');
  if (order.length !== list.children.length || order.some((e, i) => list.children[i] !== e)) list.replaceChildren(...order);
}
let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  try { const d = await window.kdt.list(); if (d) draw(d); } catch { /* the next second tries again */ } finally { busy = false; }
}
$('manager').addEventListener('click', () => window.kdt.open('manager'));
$('app').addEventListener('click', () => window.kdt.open('app'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.kdt.open('close'); });
window.kdt.onShown(refresh);
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 1000);
