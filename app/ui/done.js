'use strict';
// The "Download complete" box (app/donebox.js).
const T = {
  en: { title: 'Download complete', open: 'Open', folder: 'Open folder', close: 'Close', never: "Don't show this box again", more: (n) => `and ${n} more finished: see them in Downloads`, size: (s) => s },
  ar: { title: 'التحميل خلص', open: 'افتح', folder: 'افتح الفولدر', close: 'إغلاق', never: 'ما تظهرش المربع ده تاني', more: (n) => `و${n} كمان خلصوا: شوفهم في التحميلات`, size: (s) => s },
};
const $ = (id) => document.getElementById(id);
let data = null;
const bytes = (b) => (!b ? '' : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
function draw(d) {
  if (!d || !d.items || !d.items.length) return;
  data = d;
  const L = T[d.lang] || T.en;
  document.documentElement.lang = d.lang; document.documentElement.dir = d.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = L.title;
  const x = d.items[0];
  $('title').textContent = L.title;
  $('name').textContent = x.name; $('name').title = x.file;
  $('meta').textContent = [bytes(x.size), x.dir].filter(Boolean).join(' · ');
  $('more').hidden = d.items.length < 2;
  $('list').textContent = L.more(d.items.length - 1);
  $('open').textContent = L.open; $('folder').textContent = L.folder; $('close').textContent = L.close; $('never-t').textContent = L.never;
}
const file = () => (data && data.items[0] ? data.items[0].file : '');
$('open').addEventListener('click', () => window.kdd.act('open', file()));
$('folder').addEventListener('click', () => window.kdd.act('folder', file()));
$('close').addEventListener('click', () => window.kdd.act('close'));
$('list').addEventListener('click', () => window.kdd.act('list'));
$('never').addEventListener('change', (e) => window.kdd.act(e.target.checked ? 'never' : 'again'));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.kdd.act('close'); if (e.key === 'Enter') window.kdd.act('open', file()); });
window.kdd.onUpdate(draw);
window.kdd.init().then(draw);
