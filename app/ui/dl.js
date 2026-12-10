'use strict';
// The download window (app/dlwindow.js): first "where to save", then this download's progress.

const T = {
  en: {
    other: 'عربي', fileName: 'File name', saveIn: 'Save in', browse: 'Change folder...', tooSmall: 'too small', chosen: (p) => `Will save in ${p}`, recent: 'Recent folders', drives: 'Drives',
    status: 'Status', downloaded: 'Downloaded', speed: 'Speed', left: 'Time left',
    start: 'Start now', later: 'Add to queue', mainQueue: 'Main queue', newQueue: '+ New queue…', queueName: 'New queue name', queueTitle: 'Which queue', cancel: 'Cancel', pause: 'Pause', resume: 'Resume', retry: 'Try again',
    open: 'Open file', openFolder: 'Open folder', close: 'Close', hide: 'Hide',
    size: (s) => `Size: ${s}`, sizeUnknown: 'Size not known yet (checked again before writing)', free: (s) => `${s} free`,
    fits: (d, f) => `Fits: ${f} stays free on ${d} after this download.`,
    noRoom: (need, d, free) => `Not enough space on ${d}. This file needs ${need} and ${free} is free. Pick a drive with room:`,
    noDriveFits: (need, more, d) => `No drive has ${need} free. Free ${more} on ${d}, or pick another folder (Change folder).`,
    spaceErr: (need, d, free) => `Not enough space on ${d}: this download needs ${need} and only ${free} is free. Free some space, or save it on another drive.`,
    pickFolder: 'Choose a folder to save in.',
    dupText: 'A file with this name is already in this folder.', dupRename: 'Rename the new one', dupOver: 'Overwrite it', dupOpen: 'Open the existing one', willOverwrite: 'The existing file will be replaced.',
    starting: 'Starting...', asking: 'Waiting for your answer', queued: 'In the queue', running: 'Downloading', paused: 'Paused',
    done: 'Done', cancelled: 'Cancelled', error: 'Stopped', gone: 'This download is no longer in the list.', offline: 'K Downloader\'s helper is not answering. It restarts by itself.',
    moveTo: (d, f) => `Save on ${d} (${f} free)`, of: (a, b) => `${a} of ${b}`,
    confirmCancel: 'Cancel this download? The part already downloaded is deleted.', savedIn: (p) => `Saved in ${p}`, savingIn: (p) => `Saving in ${p}`,
  },
  ar: {
    other: 'English', fileName: 'اسم الملف', saveIn: 'يتحفظ في', browse: 'غيّر الفولدر...', tooSmall: 'مش كفاية', chosen: (p) => `هيتحفظ في ${p}`, recent: 'فولدرات استخدمتها', drives: 'الأقراص',
    status: 'الحالة', downloaded: 'اتنزّل', speed: 'السرعة', left: 'الوقت الباقي',
    start: 'حمّل دلوقتي', later: 'حطه في طابور', mainQueue: 'الطابور الرئيسي', newQueue: '+ طابور جديد…', queueName: 'اسم الطابور الجديد', queueTitle: 'أنهي طابور', cancel: 'إلغاء', pause: 'إيقاف مؤقت', resume: 'كمّل', retry: 'جرّب تاني',
    open: 'افتح الملف', openFolder: 'افتح الفولدر', close: 'إغلاق', hide: 'إخفاء',
    size: (s) => `الحجم: ${s}`, sizeUnknown: 'الحجم لسه مش معروف (هيتشيك تاني قبل الكتابة)', free: (s) => `${s} فاضي`,
    fits: (d, f) => `المساحة كفاية: هيفضل ${f} فاضي على ${d} بعد التحميل.`,
    noRoom: (need, d, free) => `المساحة مش كفاية على ${d}، الملف محتاج ${need} والفاضي ${free}. اختار قرص فيه مساحة:`,
    noDriveFits: (need, more, d) => `مفيش قرص فيه ${need} فاضي. فضّي ${more} على ${d}، أو اختار فولدر تاني (غيّر الفولدر).`,
    spaceErr: (need, d, free) => `المساحة مش كفاية على ${d}: التحميل محتاج ${need} والفاضي ${free} بس. فضّي مساحة أو احفظه على قرص تاني.`,
    pickFolder: 'اختار فولدر تحفظ فيه.',
    dupText: 'فيه ملف بنفس الاسم في الفولدر ده.', dupRename: 'سمّي الجديد اسم تاني', dupOver: 'استبدل القديم', dupOpen: 'افتح الموجود', willOverwrite: 'الملف القديم هيتبدّل.',
    starting: 'بيبدأ...', asking: 'مستني ردّك', queued: 'في الطابور', running: 'بيحمّل', paused: 'متوقف مؤقتًا',
    done: 'خلص', cancelled: 'اتلغى', error: 'وقف', gone: 'التحميل ده مش موجود في القايمة.', offline: 'مساعد K Downloader مش بيرد. هيشتغل تاني لوحده.',
    moveTo: (d, f) => `احفظ على ${d} (${f} فاضي)`, of: (a, b) => `${a} من ${b}`,
    confirmCancel: 'تلغي التحميل ده؟ الجزء اللي اتنزّل هيتمسح.', savedIn: (p) => `اتحفظ في ${p}`, savingIn: (p) => `بيتحفظ في ${p}`,
  },
};

const $ = (id) => document.getElementById(id);
const id = new URLSearchParams(location.search).get('id') || '';
const MIN_FREE = 512 * 1024 ** 2;
let L = 'en';
let ctx = null; // from kdw.init
let drives = [];
let job = null;
let mode = 'ask';
let timer = null;
let overwrite = false; // the user chose to replace a file of the same name
let dupFor = '';
let target = ''; // the folder chosen in the progress window for Try again / Resume (empty = where it was)
let diskAt = 0;
const t = (k, ...a) => { const v = T[L][k]; return typeof v === 'function' ? v(...a) : v || k; };

const bytes = (b) => {
  if (!b) return '0 MB';
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(b < 10 * 1024 ** 3 ? 2 : 1)} GB`;
  return `${(b / 1024 ** 2).toFixed(b < 10 * 1024 ** 2 ? 1 : 0)} MB`;
};
const time = (s) => {
  if (!s || !Number.isFinite(s)) return '—';
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
const driveOf = (p) => (/^[A-Za-z]:/.test(p || '') ? p.slice(0, 2).toUpperCase() : '');
const freeOf = (dir) => { const d = drives.find((x) => x.drive.toUpperCase() === driveOf(dir)); return d ? d.free : null; };
// A drive button saves in the usual folder when it is on that drive, else in "K Downloader" at the drive's root.
const folderFor = (drive) => (driveOf(ctx.out) === drive.toUpperCase() ? ctx.out : `${drive}\\K Downloader`);
const need = () => { const s = (ctx && ctx.params && ctx.params.size) || (job && job.size) || 0; return s ? s + MIN_FREE : 0; };

function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
}
const button = (text, onclick, cls = 'btn', disabled = false) => el('button', { class: cls, type: 'button', onclick, disabled }, text);

function applyLang() {
  document.documentElement.lang = L;
  document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('ar', L === 'ar');
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  $('lang').textContent = t('other');
  render();
}
$('lang').addEventListener('click', async () => { L = await window.kdw.lang(L === 'ar' ? 'en' : 'ar'); applyLang(); });

function driveButtons(box, onPick, selected, required) {
  box.replaceChildren(...drives.map((d) => {
    const used = d.total ? Math.min(100, Math.round((1 - d.free / d.total) * 100)) : 0;
    // A drive too small for this file is shown, marked and disabled: it says why it cannot be picked.
    const small = Boolean(required && d.free < required);
    const meter = el('i'); meter.style.width = `${used}%`;
    return el('button', { class: `drive${selected === d.drive.toUpperCase() ? ' on' : ''}${small ? ' small' : ''}`, type: 'button', title: folderFor(d.drive), disabled: small, onclick: () => onPick(d) },
      el('b', {}, d.drive, small ? el('em', {}, ` · ${t('tooSmall')}`) : null), el('small', {}, t('free', bytes(d.free))), el('span', { class: 'meter' }, meter));
  }));
}

// When the chosen folder is too small: a drive that fits, or how much to free on the biggest drive.
function shortText(req, drive, free) {
  if (drives.some((d) => d.free >= req)) return t('noRoom', bytes(req - MIN_FREE), drive, bytes(free));
  const big = drives.reduce((a, d) => (!a || d.free > a.free ? d : a), null);
  return t('noDriveFits', bytes(req - MIN_FREE), bytes(big ? req - big.free : req), big ? big.drive : drive);
}
const validDir = (p) => /^[A-Za-z]:\\/.test(p || '') || /^\\\\[^\\]+\\[^\\]+/.test(p || '');

/* ---------- ask ---------- */

function renderAsk() {
  const p = ctx.params;
  const folder = $('folder').value;
  const drive = driveOf(folder);
  const free = freeOf(folder);
  const req = need();
  $('title').textContent = $('name').value || p.name || p.title || '';
  let host = ''; try { host = new URL(p.url).hostname; } catch { /* no link */ }
  $('meta').textContent = [p.size ? t('size', bytes(p.size)) : t('sizeUnknown'), host].filter(Boolean).join(' · ');
  driveButtons($('drives'), (d) => { $('folder').value = folderFor(d.drive); renderAsk(); }, drive, req);
  const note = $('space');
  const valid = validDir(folder);
  let ok = valid;
  if (!ok) { note.className = 'note err'; note.textContent = t('pickFolder'); }
  else if (req && free !== null && free < req) {
    ok = false;
    note.className = 'note err';
    note.textContent = shortText(req, drive, free);
  } else if (req && free !== null) { note.className = 'note ok'; note.textContent = t('fits', drive, bytes(free - (req - MIN_FREE))); }
  else { note.className = 'note'; note.textContent = ''; }
  if (overwrite) note.textContent = `${note.textContent} ${t('willOverwrite')}`.trim();
  const file = p.kind === 'file';
  checkDup();
  $('buttons').replaceChildren(...[
    button(t('cancel'), () => window.kdw.answer({ cancel: true })),
    ...(file ? queuePicker(valid) : []),
    file ? Object.assign(button(t('later'), () => answer(true), 'btn', !valid), { id: 'qadd' }) : null,
    button(t('start'), () => answer(false), 'btn primary', !ok),
  ].filter(Boolean));
  updateQueueButton();
}

// "Add to queue": which queue (the main one, another, or a new one named right here).
let queuePick = 'main';
let newQueueName = '';
function queuePicker(valid) {
  const qs = (ctx.params.queues && ctx.params.queues.length ? ctx.params.queues : [{ id: 'main', main: true, name: '' }]);
  const sel = document.createElement('select');
  sel.id = 'qsel'; sel.className = 'field'; sel.title = t('queueTitle'); sel.disabled = !valid;
  for (const q of qs) { const o = document.createElement('option'); o.value = q.id; o.textContent = q.main && !q.name ? t('mainQueue') : q.name; sel.append(o); }
  const n = document.createElement('option'); n.value = '+new'; n.textContent = t('newQueue'); sel.append(n);
  sel.value = [...sel.options].some((o) => o.value === queuePick) ? queuePick : 'main';
  const input = document.createElement('input');
  input.id = 'qname'; input.className = 'field'; input.placeholder = t('queueName'); input.maxLength = 60; input.value = newQueueName; input.hidden = sel.value !== '+new';
  sel.addEventListener('change', () => { queuePick = sel.value; input.hidden = sel.value !== '+new'; if (!input.hidden) input.focus(); updateQueueButton(); });
  input.addEventListener('input', () => { newQueueName = input.value; updateQueueButton(); });
  return [sel, input];
}
function updateQueueButton() {
  const b = document.getElementById('qadd');
  if (b && queuePick === '+new') b.disabled = !newQueueName.trim();
}

async function answer(later) {
  const r = { dir: $('folder').value.trim() };
  if (ctx.params.kind === 'file') r.name = $('name').value.trim();
  if (later) {
    r.later = true;
    if (queuePick === '+new' && newQueueName.trim()) r.newQueue = newQueueName.trim();
    else if (queuePick !== '+new') r.queue = queuePick;
  }
  if (overwrite) r.overwrite = true;
  await window.kdw.answer(r);
  if (later) return;
  mode = 'progress';
  show();
}

// Same name in the chosen folder: rename (a free name), overwrite, or open the file that is there.
async function checkDup() {
  if (!ctx || ctx.params.kind !== 'file') { $('dup').hidden = true; return; }
  const key = `${$('folder').value}|${$('name').value}`;
  if (key === dupFor) return;
  dupFor = key;
  overwrite = false;
  const exists = validDir($('folder').value) && $('name').value && await window.kdw.exists($('folder').value.trim(), $('name').value.trim());
  if (key !== dupFor) return;
  $('dup').hidden = !exists;
  $('dup').querySelector('.note').textContent = t('dupText');
}

/* ---------- progress ---------- */

function stateText(j) {
  if (!j) return t('starting');
  if (j.status === 'queued') return j.stage === 'asking' ? t('asking') : t('queued');
  return t(j.status) || j.status;
}

function renderProgress() {
  const j = job;
  if (!j || j.status === 'gone' || j.status === 'offline') {
    $('state').textContent = j ? t(j.status) : t('starting');
    $('buttons').replaceChildren(button(t('close'), () => window.kdw.close()));
    return;
  }
  $('title').textContent = j.title || '';
  const total = j.total || j.size || 0;
  const pct = j.status === 'done' ? 100 : Math.max(0, Math.min(100, j.percent || 0));
  $('meta').textContent = total ? t('size', bytes(total)) : '';
  $('fill').style.width = `${pct}%`;
  $('fill').classList.toggle('paused', j.status === 'paused');
  $('state').textContent = `${stateText(j)}${j.status === 'running' ? ` · ${Math.floor(pct)}%` : ''}`;
  $('done').textContent = total ? t('of', bytes(total * pct / 100), bytes(total)) : `${Math.floor(pct)}%`;
  $('speed').textContent = j.status === 'running' && j.speed ? `${bytes(j.speed)}/s` : '—';
  $('eta').textContent = j.status === 'running' ? time(j.eta) : '—';
  const stopped = j.kind === 'file' && (j.status === 'error' || j.status === 'paused');
  if (!stopped) target = '';
  const dir = target || j.out || '';
  $('where').textContent = j.status === 'done' && j.file ? t('savedIn', j.file) : target ? t('chosen', target) : j.out ? t('savingIn', j.out) : '';
  // Stopped or paused: the folder can be changed here (picker or a drive), and Try again / Resume uses it.
  $('change').hidden = !stopped;
  document.title = j.status === 'running' ? `${Math.floor(pct)}% · ${j.title}` : `${stateText(j)} · ${j.title}`;
  const err = $('error'); const pd = $('pdrives'); const note = $('pnote');
  err.hidden = j.status !== 'error';
  pd.hidden = !stopped;
  note.hidden = true;
  if (j.status === 'error') err.textContent = j.space ? t('spaceErr', bytes(j.space.need), j.space.drive, bytes(j.space.free)) : (j.error || t('error'));
  if (stopped) {
    if (!drives.length && j.drives) drives = j.drives;
    const req = j.size ? j.size + MIN_FREE : (j.space ? j.space.need + MIN_FREE : 0);
    driveButtons(pd, (d) => { target = folderFor(d.drive); renderProgress(); }, driveOf(dir), req);
    const free = freeOf(dir);
    if (req && free !== null) {
      note.hidden = false;
      if (free < req) { note.className = 'note err'; note.textContent = shortText(req, driveOf(dir), free); }
      else { note.className = 'note ok'; note.textContent = t('fits', driveOf(dir), bytes(free - (req - MIN_FREE))); }
    }
    // The space on each drive is read again every few seconds, so space freed meanwhile shows up.
    if (Date.now() - diskAt > 5000) { diskAt = Date.now(); window.kdw.disk().then((d) => { if (d && d.length) { drives = d; } }); }
  }
  const file = j.kind === 'file';
  const b = [];
  if (j.status === 'running' || j.status === 'queued') {
    b.push(button(t('cancel'), () => { if (confirm(t('confirmCancel'))) act('cancel'); }));
    if (file) b.push(button(t('pause'), () => act('pause')));
    b.push(button(t('hide'), () => window.kdw.close(), 'btn primary'));
  } else if (j.status === 'paused') {
    b.push(button(t('cancel'), () => { if (confirm(t('confirmCancel'))) act('cancel'); }));
    b.push(button(t('resume'), go, 'btn primary'));
  } else if (j.status === 'error') {
    b.push(button(t('close'), () => window.kdw.close()));
    if (file) b.push(button(t('retry'), go, 'btn primary'));
  } else if (j.status === 'done') {
    b.push(button(t('openFolder'), () => window.kdw.showFile(j.file, j.out)));
    if (j.file) b.push(button(t('open'), () => window.kdw.openFile(j.file)));
    b.push(button(t('close'), () => window.kdw.close(), 'btn primary'));
  } else b.push(button(t('close'), () => window.kdw.close()));
  $('buttons').replaceChildren(...b);
}

// Try again / Resume: in the newly chosen folder when one was picked here, else where it was.
async function go() {
  const dir = target;
  target = '';
  if (dir && dir.toLowerCase() !== String(job && job.out || '').toLowerCase()) await act('move', { dir });
  else await act('resume');
}

async function act(action, body) {
  await window.kdw.act(id, action, body);
  await poll();
}

async function poll() {
  job = await window.kdw.job(id);
  renderProgress();
}

function render() {
  if (!ctx) return;
  if (mode === 'ask') renderAsk(); else renderProgress();
}

function show() {
  $('ask').hidden = mode !== 'ask';
  $('progress').hidden = mode !== 'progress';
  render();
  if (mode === 'progress' && !timer) { poll(); timer = setInterval(poll, 1000); }
}

(async () => {
  ctx = await window.kdw.init();
  if (!ctx) return;
  L = ctx.lang;
  drives = ctx.drives || [];
  mode = ctx.asking ? 'ask' : 'progress';
  if (ctx.asking) {
    const p = ctx.params;
    $('name').value = p.name || '';
    $('name').closest('section').querySelector('label[for="name"]').hidden = p.kind !== 'file';
    $('name').hidden = p.kind !== 'file';
    $('folder').value = p.dir || ctx.out || '';
    const recent = ctx.recent.filter((d) => d.toLowerCase() !== $('folder').value.toLowerCase());
    $('recent-row').hidden = !recent.length;
    $('recent').replaceChildren(el('option', { value: '' }, '—'), ...recent.map((d) => el('option', { value: d }, d)));
    $('recent').addEventListener('change', (e) => { if (e.target.value) { $('folder').value = e.target.value; renderAsk(); } });
    $('browse').addEventListener('click', async () => { const d = await window.kdw.browse($('folder').value); if (d) { $('folder').value = d; renderAsk(); } });
    $('folder').addEventListener('input', renderAsk);
    $('name').addEventListener('input', renderAsk);
    // The best default: the usual folder when it has room, else the first drive that does.
    const req = need();
    const free = freeOf($('folder').value);
    if (req && free !== null && free < req) { const fit = drives.find((d) => d.free >= req); if (fit) $('folder').value = folderFor(fit.drive); }
  }
  applyLang();
  show();
  $('dup-rename').addEventListener('click', async () => { $('name').value = await window.kdw.freeName($('folder').value.trim(), $('name').value.trim()); renderAsk(); });
  $('dup-over').addEventListener('click', () => { overwrite = true; $('dup').hidden = true; const n = $('space'); n.className = 'note'; n.textContent = t('willOverwrite'); });
  $('dup-open').addEventListener('click', async () => { await window.kdw.openExisting($('folder').value.trim(), $('name').value.trim()); window.kdw.answer({ cancel: true }); });
  $('change').addEventListener('click', async () => { const d = await window.kdw.browse(target || (job && job.out) || ''); if (d) { target = d; renderProgress(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (mode === 'ask') window.kdw.answer({ cancel: true }); else window.kdw.close(); }
    if (e.key === 'Enter' && mode === 'ask' && document.activeElement !== $('browse')) { const s = [...$('buttons').querySelectorAll('.primary')].pop(); if (s && !s.disabled) s.click(); }
  });
})();
