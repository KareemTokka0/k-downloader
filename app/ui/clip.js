'use strict';
// The small "Download this link?" popup shown when a download link is copied (see clipwatch.js).
const T = {
  en: { file: 'Download this link?', video: 'Download this video?', yes: 'Download', no: 'Ignore' },
  ar: { file: 'عايز تحمّل الرابط ده؟', video: 'عايز تحمّل الفيديو ده؟', yes: 'حمّل', no: 'تجاهل' },
};
const $ = (id) => document.getElementById(id);
let done = false;
const answer = (yes) => { if (done) return; done = true; window.kdc.answer(yes); };

window.kdc.init().then((item) => {
  if (!item) { answer(false); return; }
  const L = T[item.lang] || T.en;
  document.documentElement.lang = item.lang === 'ar' ? 'ar' : 'en';
  document.body.classList.toggle('ar', item.lang === 'ar');
  $('q').textContent = item.kind === 'video' ? L.video : L.file;
  $('link').textContent = item.name || item.url;
  $('link').title = item.url;
  $('yes').textContent = L.yes;
  $('no').textContent = L.no;
  $('yes').addEventListener('click', () => answer(true));
  $('no').addEventListener('click', () => answer(false));
  $('x').addEventListener('click', () => answer(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') answer(false); if (e.key === 'Enter') answer(true); });
  // Unanswered, it goes away by itself: a copied link is never a chore.
  let left = 20;
  const tick = setInterval(() => { left -= 1; if (left <= 0) { clearInterval(tick); answer(false); } }, 1000);
  document.body.addEventListener('mouseenter', () => { left = Math.max(left, 20); });
});
