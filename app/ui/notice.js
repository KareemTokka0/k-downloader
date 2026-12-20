'use strict';
// The notice box (app/noticebox.js): a damaged archive, or a damaged download list.
const T = {
  en: {
    archive: 'This file is damaged', again: 'Download again', folder: 'Open folder', close: 'Close', next: (n) => `Next (${n})`,
    archiveText: (d) => `The test after the download found a damaged part${d ? `: \u2068${d}\u2069` : ''}. It will not open or install correctly. "Download again" fetches it from the start and replaces this file when the new one is complete.`,
    queue: 'The download list was damaged', list: 'Show downloads',
    queueText: (x) => `${!x.read ? 'No download came back.' : `${x.read} ${x.read === 1 ? 'download' : 'downloads'} came back.`} ${x.lost ? `${x.more ? 'At least ' : ''}${x.lost} could not be read and must be added again.` : 'Others may be missing; they could not be counted.'}${x.name ? ' A copy of the damaged list was kept:' : ''}`,
    failed: 'It could not start. The link may be gone: download the file again from its site.',
  },
  ar: {
    archive: 'الملف ده بايظ', again: 'حمّله تاني', folder: 'افتح الفولدر', close: 'إغلاق', next: (n) => `اللي بعده (${n})`,
    archiveText: (d) => `الاختبار بعد التحميل لقى جزء بايظ${d ? `: \u2068${d}\u2069` : ''}. مش هيفتح أو يتسطّب صح. "حمّله تاني" بينزّله من الأول، ويستبدل الملف ده لما الجديد يخلص.`,
    queue: 'قايمة التحميل كانت بايظة', list: 'وريني التحميلات',
    queueText: (x) => `${!x.read ? 'مفيش ولا تحميل رجع.' : `رجع ${x.read} تحميل.`} ${x.lost ? `${x.more ? 'على الأقل ' : ''}${x.lost} ما اتقروش، ولازم تضيفهم تاني.` : 'ممكن يكون فيه غيرهم ناقص، وما ينفعش يتعدّوا.'}${x.name ? ' اتحفظت نسخة من القايمة البايظة:' : ''}`,
    failed: 'ما بدأش. ممكن اللينك يكون انتهى: حمّل الملف تاني من موقعه.',
  },
};
const $ = (id) => document.getElementById(id);
let data = null;
function draw(d) {
  if (!d) return;
  data = d;
  const L = T[d.lang] || T.en;
  const archive = d.kind === 'archive';
  document.documentElement.lang = d.lang; document.documentElement.dir = d.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = archive ? L.archive : L.queue;
  $('title').textContent = document.title;
  $('name').hidden = !archive; $('name').textContent = d.name; $('name').title = d.name;
  $('text').textContent = archive ? L.archiveText(d.detail) : L.queueText(d);
  $('meta').textContent = archive ? d.dir : d.name; $('meta').title = d.dir;
  $('main').textContent = archive ? L.again : L.list; $('main').disabled = false;
  $('folder').textContent = L.folder; $('folder').hidden = !d.dir;
  $('close').textContent = d.waiting ? L.next(d.waiting) : L.close;
  $('error').hidden = true;
}
async function main() {
  if (!data) return;
  const d = data;
  $('main').disabled = true;
  const r = await window.kdn.act(d.kind === 'archive' ? 'again' : 'list', d.id);
  if (r === 'failed') { $('error').textContent = (T[d.lang] || T.en).failed; $('error').hidden = false; $('main').disabled = false; }
}
$('main').addEventListener('click', main);
$('folder').addEventListener('click', () => data && window.kdn.act('folder', data.id));
$('close').addEventListener('click', () => data && window.kdn.act('close', data.id));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && data) window.kdn.act('close', data.id); });
window.kdn.onUpdate(draw);
window.kdn.init().then(draw);
