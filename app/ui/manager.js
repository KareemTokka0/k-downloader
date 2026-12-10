'use strict';
// The downloads manager window (app/manager.js): every download in one list, the queue's controls, category
// folders and the scheduler. Refreshes every second; nothing here touches the network or files directly.

const T = {
  en: {
    other: 'عربي', resume: 'Resume', pause: 'Pause', delete: 'Delete', moveUp: 'Move up', moveDown: 'Move down',
    atOnce: 'At once', limit: 'Speed limit', settings: 'Settings', startQueue: '▶ Start queue', stopQueue: '■ Stop queue',
    cats: { all: 'All downloads', video: 'Video', music: 'Music', programs: 'Programs', compressed: 'Compressed', documents: 'Documents', other: 'Other' },
    statusGroup: 'Status', unfinished: 'Unfinished', finished: 'Finished', queue: 'Queue (later)',
    queuesGroup: 'Queues', mainQueue: 'Main queue', newQueue: '+ New queue', newQueueAsk: 'Name of the new queue:', renameAsk: 'New name for the queue:',
    startThis: 'Start this queue', stopThis: 'Stop this queue', renameQueue: 'Rename…', deleteQueue: 'Delete queue', confirmDeleteQueue: (n) => `Delete the queue "${n}"? Its downloads move to the main queue.`,
    moveTo: (n) => `Move to: ${n}`, schedFor: (n) => `Scheduler — ${n}`, dropHere: 'Drop a download here to move it to this queue',
    cols: { name: 'File name', size: 'Size', progress: 'Progress', speed: 'Speed', eta: 'Time left', status: 'Status', folder: 'Folder' },
    st: { running: 'Downloading', queued: 'Waiting', later: 'In queue', asking: 'Choose where to save', paused: 'Paused', error: 'Stopped', done: 'Done', cancelled: 'Cancelled', retry: 'Retrying' },
    empty: 'Nothing here yet. Downloads caught from the browser or copied links show up in this list.',
    offline: 'K Downloader\'s helper is not answering. It restarts by itself.',
    open: 'Open', openFolder: 'Open folder', window: 'Download window', startNow: 'Start now', restart: 'Restart from the beginning',
    addQueue: 'Add to queue (later)', removeQueue: 'Remove from queue (start now)', speedLimit: 'Speed limit…', removeEntry: 'Delete from the list', deleteFile: 'Delete the file (Recycle Bin)',
    confirmCancel: (n) => `Cancel and remove "${n}"? The part already downloaded is deleted.`, confirmEntry: (n) => `Remove "${n}" from the list? The file stays.`,
    confirmFile: (n) => `Move "${n}" to the Recycle Bin and remove it from the list?`,
    limitAsk: (n) => `Speed limit for "${n}" in KB/s (0 = no limit):`, ok: 'OK', cancel: 'Cancel',
    catFolders: 'Save folder per category', catHelp: 'Files caught from the browser or copied links go to their category\'s folder (outside projects). Empty = the usual Downloads folder.',
    change: 'Change', clear: 'Clear', usual: 'The usual folder',
    scheduler: 'Scheduler', startAt: 'Start the queue every day at', whenDone: 'When the queue is done:',
    after: { nothing: 'Do nothing', sleep: 'Put the PC to sleep', shutdown: 'Shut down the PC (1 minute warning)' },
    afterHelp: 'Shut down waits one minute; cancel it from the K Downloader tray icon.',
    import: 'Import list', export: 'Export list', imported: (n) => `${n} links added to the queue.`, exported: (n) => `${n} links saved.`,
    more: 'More', notifyDone: 'Show a notice when a download finishes', proxy: 'Proxy for downloads (empty = none):', save: 'Save',
    proxyHelp: 'For example http://127.0.0.1:8080 or socks5://127.0.0.1:1080. Used by new downloads.', proxyBad: 'The proxy must look like http://host:port or socks5://host:port.', proxySaved: 'Saved. New downloads use it.',
    bar: (q) => `Queue: ${q.running ? 'running' : 'stopped'} · ${q.waiting} waiting · ${q.active} downloading · ${q.speed}/s · at once: ${q.max}`,
  },
  ar: {
    other: 'English', resume: 'كمّل', pause: 'إيقاف مؤقت', delete: 'مسح', moveUp: 'لفوق', moveDown: 'لتحت',
    atOnce: 'مع بعض', limit: 'حد السرعة', settings: 'الإعدادات', startQueue: '▶ شغّل الطابور', stopQueue: '■ وقّف الطابور',
    cats: { all: 'كل التحميلات', video: 'فيديو', music: 'صوت', programs: 'برامج', compressed: 'مضغوطة', documents: 'مستندات', other: 'تاني' },
    statusGroup: 'الحالة', unfinished: 'ما خلصتش', finished: 'خلصت', queue: 'الطابور (بعدين)',
    queuesGroup: 'الطوابير', mainQueue: 'الطابور الرئيسي', newQueue: '+ طابور جديد', newQueueAsk: 'اسم الطابور الجديد:', renameAsk: 'الاسم الجديد للطابور:',
    startThis: 'شغّل الطابور ده', stopThis: 'وقّف الطابور ده', renameQueue: 'غيّر الاسم…', deleteQueue: 'امسح الطابور', confirmDeleteQueue: (n) => `تمسح طابور "${n}"؟ تحميلاته هتتنقل للطابور الرئيسي.`,
    moveTo: (n) => `انقله لـ: ${n}`, schedFor: (n) => `الجدولة — ${n}`, dropHere: 'اسحب تحميل هنا عشان تنقله للطابور ده',
    cols: { name: 'اسم الملف', size: 'الحجم', progress: 'التقدّم', speed: 'السرعة', eta: 'الوقت الباقي', status: 'الحالة', folder: 'الفولدر' },
    st: { running: 'بيحمّل', queued: 'مستني', later: 'في الطابور', asking: 'اختار فين تحفظ', paused: 'متوقف مؤقتًا', error: 'وقف', done: 'خلص', cancelled: 'اتلغى', retry: 'بيحاول تاني' },
    empty: 'لسه مفيش حاجة. التحميلات اللي بتتمسك من المتصفح أو الروابط اللي بتتنسخ بتظهر هنا.',
    offline: 'مساعد K Downloader مش بيرد. هيشتغل تاني لوحده.',
    open: 'افتح', openFolder: 'افتح الفولدر', window: 'شباك التحميل', startNow: 'ابدأ دلوقتي', restart: 'ابدأ من الأول',
    addQueue: 'حطّه في الطابور (بعدين)', removeQueue: 'طلّعه من الطابور (ابدأ دلوقتي)', speedLimit: 'حد السرعة…', removeEntry: 'امسحه من القايمة', deleteFile: 'امسح الملف (سلة المحذوفات)',
    confirmCancel: (n) => `تلغي "${n}" وتمسحه؟ الجزء اللي اتنزّل هيتمسح.`, confirmEntry: (n) => `تمسح "${n}" من القايمة؟ الملف هيفضل موجود.`,
    confirmFile: (n) => `تبعت "${n}" لسلة المحذوفات وتمسحه من القايمة؟`,
    limitAsk: (n) => `حد السرعة لـ "${n}" بالكيلوبايت في الثانية (0 = من غير حد):`, ok: 'تمام', cancel: 'إلغاء',
    catFolders: 'فولدر لكل تصنيف', catHelp: 'الملفات اللي بتتمسك من المتصفح أو الروابط المنسوخة بتروح فولدر تصنيفها (برّه المشاريع). فاضي = فولدر التحميلات العادي.',
    change: 'غيّر', clear: 'امسح', usual: 'الفولدر العادي',
    scheduler: 'الجدولة', startAt: 'شغّل الطابور كل يوم الساعة', whenDone: 'لما الطابور يخلص:',
    after: { nothing: 'ولا حاجة', sleep: 'نيّم الجهاز', shutdown: 'اقفل الجهاز (بعد دقيقة تنبيه)' },
    afterHelp: 'قفل الجهاز بيستنى دقيقة، وتقدر تلغيه من أيقونة K Downloader جنب الساعة.',
    import: 'استيراد قايمة', export: 'تصدير القايمة', imported: (n) => `اتضاف ${n} رابط للطابور.`, exported: (n) => `اتحفظ ${n} رابط.`,
    more: 'حاجات تانية', notifyDone: 'إشعار لما تحميل يخلص', proxy: 'بروكسي للتحميل (فاضي = من غير):', save: 'احفظ',
    proxyHelp: 'زي http://127.0.0.1:8080 أو socks5://127.0.0.1:1080. بيتطبّق على التحميلات الجديدة.', proxyBad: 'البروكسي لازم يكون زي http://host:port أو socks5://host:port.', proxySaved: 'اتحفظ. التحميلات الجديدة هتستخدمه.',
    bar: (q) => `الطابور: ${q.running ? 'شغّال' : 'واقف'} · ${q.waiting} مستني · ${q.active} بيحمّل · ${q.speed}/ث · مع بعض: ${q.max}`,
  },
};
const CATS = ['video', 'music', 'programs', 'compressed', 'documents', 'other'];
const EXT = {
  video: 'mp4 mkv avi mov wmv flv webm m4v ts m2ts mpg mpeg 3gp mxf', music: 'mp3 m4a aac flac wav ogg opus wma aiff',
  programs: 'exe msi msix appx apk xapk dmg pkg deb rpm', compressed: 'rar zip 7z tar gz tgz bz2 xz zst iso img cab',
  documents: 'pdf doc docx xls xlsx ppt pptx txt rtf odt ods epub csv psd ai indd',
};
const catOf = (name) => {
  const n = String(name || '').toLowerCase();
  if (/\.(r\d{2}|z\d{2}|\d{3})$/.test(n)) return 'compressed';
  const ext = (n.match(/\.([a-z0-9]{1,5})$/) || [])[1];
  return CATS.find((c) => EXT[c] && ext && EXT[c].split(' ').includes(ext)) || 'other';
};

const $ = (id) => document.getElementById(id);
let L = 'en';
let rows = [];
let queue = {};
let filter = 'all';
// The queue the toolbar and the scheduler act on: the one picked in the sidebar, else the main queue.
const curQ = () => (filter.startsWith('q:') ? filter.slice(2) : 'main');
const queues = () => (queue.queues && queue.queues.length ? queue.queues : [{ id: 'main', main: true, name: '', maxParallel: queue.maxParallel || 3, running: queue.running, schedule: {} }]);
const qObj = (id) => queues().find((q) => q.id === id) || queues()[0];
const qName = (q) => (q.main && !q.name ? t('mainQueue') : q.name);
let sortKey = 'order';
let sortDir = 1;
let selected = '';
let dragKey = '';
let offline = false;
const t = (k, ...a) => { const v = k.split('.').reduce((o, p) => (o ? o[p] : undefined), T[L]); return typeof v === 'function' ? v(...a) : v == null ? k : v; };

const bytes = (b) => {
  if (!b) return '—';
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(b < 10 * 1024 ** 3 ? 2 : 1)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
};
const time = (s) => {
  if (!s || !Number.isFinite(s)) return '—';
  const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};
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
const dirOf = (file) => (file ? file.replace(/[\\/][^\\/]*$/, '') : '');
const baseName = (file) => (file ? file.replace(/^.*[\\/]/, '') : '');
const ACTIVE = ['queued', 'running', 'asking', 'paused', 'error'];

/* ---------- data ---------- */

async function refresh() {
  const r = await window.kdm.list();
  if (!r || r.offline) { offline = true; draw(); return; }
  offline = false;
  queue = r.queue || {};
  const files = new Set();
  const list = r.jobs.map((j) => {
    if (j.file) files.add(j.file.toLowerCase());
    const status = j.stage === 'asking' ? 'asking' : j.status;
    const total = j.total || j.size || 0;
    return {
      key: `j:${j.id}`, id: j.id, job: true, queue: j.queue || 'main', name: j.file ? baseName(j.file) : j.title, size: total,
      pct: j.status === 'done' ? 100 : Math.max(0, Math.min(100, j.percent || 0)), speed: j.status === 'running' ? j.speed : 0, eta: j.status === 'running' ? j.eta : 0,
      status, later: j.later, stage: j.stage, folder: j.file ? dirOf(j.file) : j.out || '', file: j.file || '', category: j.category || catOf(j.title),
      order: j.order || 0, at: 0, kind: j.kind, error: j.error, url: j.url || '',
    };
  });
  for (const h of r.history || []) {
    if (h.file && files.has(h.file.toLowerCase())) continue;
    list.push({ key: `h:${h.id}`, id: h.id, job: false, name: baseName(h.file) || h.title, size: h.size || 0, pct: 100, speed: 0, eta: 0, status: h.exists === false ? 'missing' : 'done', folder: dirOf(h.file), file: h.file || '', category: catOf(h.file || h.title), order: Infinity, at: h.at || 0 });
  }
  rows = list;
  draw();
}

const visible = () => rows.filter((r) => {
  if (filter === 'all') return true;
  if (CATS.includes(filter)) return r.category === filter;
  if (filter === 'unfinished') return ACTIVE.includes(r.status);
  if (filter === 'finished') return r.status === 'done' || r.status === 'missing';
  if (filter === 'queue') return r.later && ACTIVE.includes(r.status);
  if (filter.startsWith('q:')) return r.job && ACTIVE.includes(r.status) && r.queue === filter.slice(2);
  return true;
});

function sorted(list) {
  const k = sortKey;
  const val = (r) => (k === 'order' ? [ACTIVE.includes(r.status) ? 0 : 1, ACTIVE.includes(r.status) ? r.order : -r.at]
    : k === 'name' || k === 'folder' ? String(r[k] || '').toLowerCase() : k === 'status' ? stText(r) : k === 'progress' ? r.pct : r[k] || 0);
  return [...list].sort((a, b) => {
    const x = val(a); const y = val(b);
    if (Array.isArray(x)) return (x[0] - y[0]) || (x[1] - y[1]);
    return (x < y ? -1 : x > y ? 1 : 0) * sortDir;
  });
}

function stText(r) {
  if (r.status === 'missing') return '—';
  if (r.status === 'queued' && r.later) return `${t('st.later')} · ${qName(qObj(r.queue))}`;
  if (r.status === 'queued' && r.stage === 'retry') return t('st.retry');
  return t(`st.${r.status}`);
}

/* ---------- drawing ---------- */

const COLS = ['name', 'size', 'progress', 'speed', 'eta', 'status', 'folder'];
const WIDTH = { name: '30%', size: '9%', progress: '13%', speed: '9%', eta: '9%', status: '11%', folder: '19%' };

function drawHead() {
  $('head').replaceChildren(...COLS.map((c) => {
    const th = el('th', { class: sortKey === c ? 'sorted' : '', onclick: () => { if (sortKey === c) sortDir = -sortDir; else { sortKey = c; sortDir = 1; } draw(); } },
      t(`cols.${c}`), sortKey === c ? (sortDir > 0 ? ' ▲' : ' ▼') : '');
    th.style.width = WIDTH[c];
    return th;
  }));
}

function drawSide() {
  const count = (f) => { const keep = filter; filter = f; const n = visible().length; filter = keep; return n; };
  const b = (f, label) => el('button', { class: filter === f ? 'on' : '', type: 'button', onclick: () => { filter = f; draw(); } }, label, el('span', {}, String(count(f))));
  // Queues like IDM's: pick one to see and run it; drop a download on one to move it there; right-click for more.
  const qb = (q) => {
    const btn = b(`q:${q.id}`, `${q.running ? '▶ ' : ''}${qName(q)}`);
    btn.title = t('dropHere');
    btn.addEventListener('dragover', (e) => { if (dragKey) { e.preventDefault(); btn.classList.add('drop'); } });
    btn.addEventListener('dragleave', () => btn.classList.remove('drop'));
    btn.addEventListener('drop', async (e) => { e.preventDefault(); btn.classList.remove('drop'); const r = rows.find((x) => x.key === dragKey); dragKey = ''; if (r && r.job) await act(r, 'queue', { queue: q.id }); });
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); queueMenu(q, e.clientX, e.clientY); });
    return btn;
  };
  $('side').replaceChildren(b('all', t('cats.all')), ...CATS.map((c) => b(c, t(`cats.${c}`))), el('div', { class: 'group' }, t('statusGroup')),
    b('unfinished', t('unfinished')), b('finished', t('finished')),
    el('div', { class: 'group' }, t('queuesGroup')), ...queues().map(qb),
    el('button', { type: 'button', class: 'addq', onclick: newQueue }, t('newQueue')));
}

function drawRows() {
  const list = sorted(visible());
  $('empty').hidden = list.length > 0 && !offline;
  $('empty').textContent = offline ? t('offline') : t('empty');
  $('rows').replaceChildren(...list.map((r) => {
    const fill = el('i', { class: r.status === 'paused' ? 'paused' : r.status === 'error' ? 'error' : r.status === 'done' ? 'done' : '' });
    fill.style.width = `${r.pct}%`;
    const tr = el('tr', {
      class: selected === r.key ? 'sel' : '', draggable: r.job && ACTIVE.includes(r.status) ? 'true' : false,
      onclick: () => { selected = r.key; draw(); },
      ondblclick: () => { if (r.file && r.status === 'done') window.kdm.open(r.file); else if (r.job) window.kdm.window(r.id); },
      oncontextmenu: (e) => { e.preventDefault(); selected = r.key; draw(); menu(r, e.clientX, e.clientY); },
      ondragstart: (e) => { dragKey = r.key; e.dataTransfer.effectAllowed = 'move'; },
      ondragover: (e) => { if (dragKey && dragKey !== r.key && r.job && ACTIVE.includes(r.status)) { e.preventDefault(); tr.classList.add('drop'); } },
      ondragleave: () => tr.classList.remove('drop'),
      ondrop: (e) => { e.preventDefault(); tr.classList.remove('drop'); dropBefore(dragKey, r.key); dragKey = ''; },
    },
    el('td', { class: 'name', title: r.error || r.name }, el('span', { class: `cat ${r.category}` }), el('b', {}, r.name)),
    el('td', {}, bytes(r.size)),
    el('td', {}, el('div', { class: 'prog' }, fill, el('span', {}, `${Math.floor(r.pct)}%`))),
    el('td', {}, r.speed ? `${bytes(r.speed)}/s` : '—'),
    el('td', {}, r.status === 'running' ? time(r.eta) : '—'),
    el('td', { class: `st-${r.status === 'queued' && r.later ? 'later' : r.status}`, title: r.error || '' }, stText(r)),
    el('td', { class: 'folder', title: r.folder }, r.folder));
    return tr;
  }));
}

function drawBar() {
  const cq = qObj(curQ());
  $('q-toggle').textContent = `${cq.running ? t('stopQueue') : t('startQueue')}${cq.main ? '' : ` · ${qName(cq)}`}`;
  $('q-toggle').className = `btn ${cq.running ? 'stop' : 'primary'}`;
  if (document.activeElement !== $('max')) $('max').value = String(cq.maxParallel || 3);
  if (document.activeElement !== $('limit')) $('limit').value = String(queue.speedLimit || 0);
  const r = rows.find((x) => x.key === selected);
  const can = (fn) => Boolean(r && r.job && fn(r));
  $('b-resume').disabled = !can((x) => ['paused', 'error'].includes(x.status) || (x.status === 'queued' && x.later));
  $('b-pause').disabled = !can((x) => (x.status === 'running' || x.status === 'queued') && x.kind === 'file');
  $('b-delete').disabled = !r;
  $('b-up').disabled = !can((x) => ACTIVE.includes(x.status) && x.status !== 'running');
  $('b-down').disabled = $('b-up').disabled;
  const active = rows.filter((x) => x.status === 'running');
  $('status').textContent = t('bar', { running: queue.running, waiting: queue.waiting || 0, active: active.length, speed: bytes(active.reduce((s, x) => s + (x.speed || 0), 0)), max: queue.maxParallel || 3 });
}

let lastSchedQ = '';
function draw() {
  drawHead(); drawSide(); drawRows(); drawBar();
  if (lastSchedQ !== curQ()) { lastSchedQ = curQ(); drawSettings(); }
}

/* ---------- actions ---------- */

async function act(r, action, body) { if (r && r.job) await window.kdm.act(r.id, action, body); await refresh(); }

async function dropBefore(fromKey, toKey) {
  const active = rows.filter((x) => x.job && ACTIVE.includes(x.status)).sort((a, b) => a.order - b.order);
  const from = active.find((x) => x.key === fromKey);
  if (!from) return;
  const rest = active.filter((x) => x !== from);
  const at = rest.findIndex((x) => x.key === toKey);
  rest.splice(at < 0 ? rest.length : at, 0, from);
  await window.kdm.order(rest.map((x) => x.id));
  sortKey = 'order';
  await refresh();
}

function ask(text, value) {
  return new Promise((resolve) => {
    $('m-text').textContent = text;
    $('m-input').hidden = value === undefined;
    $('m-input').value = value === undefined ? '' : String(value);
    $('modal').hidden = false;
    (value === undefined ? $('m-ok') : $('m-input')).focus();
    const done = (v) => { $('modal').hidden = true; $('m-ok').onclick = null; $('m-cancel').onclick = null; resolve(v); };
    $('m-ok').onclick = () => done(value === undefined ? true : $('m-input').value);
    $('m-cancel').onclick = () => done(null);
  });
}

async function remove(r) {
  if (!r) return;
  if (r.job && ACTIVE.includes(r.status)) {
    if (!(await ask(t('confirmCancel', r.name)))) return;
    await window.kdm.act(r.id, 'cancel');
    setTimeout(() => window.kdm.act(r.id, 'remove').then(refresh), 1500);
  } else {
    if (!(await ask(t('confirmEntry', r.name)))) return;
    if (r.job) await window.kdm.act(r.id, 'remove');
    else await window.kdm.history(r.id, 'remove');
  }
  await refresh();
}

async function deleteFile(r) {
  if (!r || !r.file) return;
  if (!(await ask(t('confirmFile', r.name)))) return;
  if (await window.kdm.trash(r.file)) {
    if (r.job) await window.kdm.act(r.id, 'remove'); else await window.kdm.history(r.id, 'remove');
  }
  await refresh();
}

async function setLimit(r) {
  const v = await ask(t('limitAsk', r.name), 0);
  if (v === null) return;
  const kb = Math.max(0, Math.floor(Number(v) || 0));
  await act(r, 'limit', { kbps: kb });
}

function menu(r, x, y) {
  const m = $('menu');
  const item = (label, fn, ok = true) => el('button', { type: 'button', disabled: !ok, onclick: () => { m.hidden = true; fn(); } }, label);
  const active = r.job && ACTIVE.includes(r.status);
  const waiting = r.job && ['queued', 'paused', 'error'].includes(r.status);
  m.replaceChildren(
    item(t('open'), () => window.kdm.open(r.file), Boolean(r.file && r.status === 'done')),
    item(t('openFolder'), () => window.kdm.folder(r.file, r.folder), Boolean(r.file || r.folder)),
    item(t('window'), () => window.kdm.window(r.id), r.job),
    el('hr'),
    item(r.status === 'queued' && r.later ? t('startNow') : t('resume'), () => (r.status === 'queued' && r.later ? act(r, 'later', { later: false }) : act(r, 'resume')), r.job && (['paused', 'error'].includes(r.status) || (r.status === 'queued' && r.later))),
    item(t('pause'), () => act(r, 'pause'), r.job && r.kind === 'file' && ['running', 'queued'].includes(r.status)),
    item(t('restart'), () => act(r, 'restart'), r.job && !['running', 'asking'].includes(r.status)),
    item(r.later ? t('removeQueue') : t('addQueue'), () => act(r, 'later', { later: !r.later }), waiting),
    item(t('moveUp'), () => act(r, 'up'), active && r.status !== 'running'),
    item(t('moveDown'), () => act(r, 'down'), active && r.status !== 'running'),
    item(t('speedLimit'), () => setLimit(r), r.job && r.kind === 'file' && active),
    ...(r.job && active && r.status !== 'running' ? [el('hr'), ...queues().filter((q) => !(r.later && q.id === r.queue)).map((q) => item(t('moveTo', qName(q)), () => act(r, 'queue', { queue: q.id })))] : []),
    el('hr'),
    item(t('removeEntry'), () => remove(r)),
    item(t('deleteFile'), () => deleteFile(r), Boolean(r.file && r.status === 'done')),
  );
  m.hidden = false;
  const w = m.offsetWidth; const h = m.offsetHeight;
  m.style.left = `${Math.min(x, window.innerWidth - w - 6)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - h - 6)}px`;
}
function queueMenu(q, x, y) {
  const m = $('menu');
  const item = (label, fn, ok = true) => el('button', { type: 'button', disabled: !ok, onclick: () => { m.hidden = true; fn(); } }, label);
  m.replaceChildren(
    item(q.running ? t('stopThis') : t('startThis'), async () => { queue = await window.kdm.queue(q.running ? 'stop' : 'start', q.id) || queue; refresh(); }),
    item(t('renameQueue'), async () => { const n = await ask(t('renameAsk'), qName(q)); if (n && n.trim()) { queue = await window.kdm.queues('update', q.id, { name: n.trim() }) || queue; draw(); } }),
    item(t('deleteQueue'), async () => { if (await ask(t('confirmDeleteQueue', qName(q)))) { queue = await window.kdm.queues('delete', q.id) || queue; if (filter === `q:${q.id}`) filter = 'q:main'; refresh(); } }, !q.main),
  );
  m.hidden = false;
  m.style.left = `${Math.min(x, window.innerWidth - m.offsetWidth - 6)}px`;
  m.style.top = `${Math.min(y, window.innerHeight - m.offsetHeight - 6)}px`;
}
async function newQueue() {
  const n = await ask(t('newQueueAsk'), '');
  if (!n || !n.trim()) return;
  const r = await window.kdm.queues('create', '', { name: n.trim() });
  if (r && r.created) { queue = r; filter = `q:${r.created}`; drawSettings(); refresh(); }
}
document.addEventListener('click', (e) => { if (!$('menu').contains(e.target)) $('menu').hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('menu').hidden = true; if (!$('modal').hidden) $('m-cancel').click(); }
  if (e.key === 'Enter' && !$('modal').hidden) $('m-ok').click();
  if (e.key === 'Delete' && $('modal').hidden) remove(rows.find((x) => x.key === selected));
});

/* ---------- settings: categories and scheduler ---------- */

let schedule = {};
let prefs = {};
function flash(text) { $('status').textContent = text; }
function drawSettings() {
  $('cats').replaceChildren(...CATS.map((c) => {
    const dir = (queue.categories || {})[c] || '';
    return el('div', { class: 'catrow' },
      el('span', {}, t(`cats.${c}`)), el('span', { class: 'path', title: dir }, dir || t('usual')),
      el('button', { class: 'btn', type: 'button', onclick: async () => { const d = await window.kdm.browse(dir); if (d) { queue = await window.kdm.config({ categories: { [c]: d } }) || queue; drawSettings(); } } }, t('change')),
      el('button', { class: 'btn', type: 'button', disabled: !dir, onclick: async () => { queue = await window.kdm.config({ categories: { [c]: '' } }) || queue; drawSettings(); } }, t('clear')));
  }));
  const sq = qObj(curQ()); const sch = sq.schedule || {};
  $('s-title').textContent = t('schedFor', qName(sq));
  if (document.activeElement !== $('s-on')) $('s-on').checked = Boolean(sch.on);
  if (document.activeElement !== $('s-time')) $('s-time').value = sch.time || '02:00';
  if (document.activeElement !== $('s-after')) {
    $('s-after').replaceChildren(...['nothing', 'sleep', 'shutdown'].map((a) => el('option', { value: a }, t(`after.${a}`))));
    $('s-after').value = sch.after || 'nothing';
  }
  $('p-notify').checked = prefs.notifyDone !== false;
  if (document.activeElement !== $('p-proxy')) $('p-proxy').value = queue.proxy || '';
}

function applyLang() {
  document.documentElement.lang = L;
  document.body.classList.toggle('ar', L === 'ar');
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  for (const n of document.querySelectorAll('[data-title]')) n.title = t(n.dataset.title);
  $('lang').textContent = t('other');
  drawSettings();
  draw();
}

(async () => {
  const ctx = await window.kdm.init();
  if (!ctx) return;
  L = ctx.lang; queue = ctx.queue || {}; schedule = ctx.schedule || {}; prefs = { notifyDone: ctx.notifyDone };
  $('b-export').addEventListener('click', async () => { const n = await window.kdm.exportList(visible().map((r) => r.url).filter(Boolean)); if (n) flash(t('exported', n)); });
  $('b-import').addEventListener('click', async () => { const n = await window.kdm.importList(true); if (n) { flash(t('imported', n)); refresh(); } });
  $('p-notify').addEventListener('change', async (e) => { prefs = await window.kdm.prefs({ notifyDone: e.target.checked }); });
  $('p-proxy-save').addEventListener('click', async () => {
    const v = $('p-proxy').value.trim();
    const r = await window.kdm.config({ proxy: v });
    if (r && r.error) $('p-proxy-note').textContent = t('proxyBad');
    else { queue = r || queue; $('p-proxy-note').textContent = t('proxySaved'); }
  });
  $('max').replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('option', { value: String(n) }, String(n))));
  $('max').addEventListener('change', async (e) => { const n = Number(e.target.value); queue = (curQ() === 'main' ? await window.kdm.config({ maxParallel: n }) : await window.kdm.queues('update', curQ(), { maxParallel: n })) || queue; refresh(); });
  $('limit').addEventListener('change', async (e) => { queue = await window.kdm.config({ speedLimit: Math.max(0, Math.floor(Number(e.target.value) || 0)) }) || queue; refresh(); });
  $('q-toggle').addEventListener('click', async () => { const q = qObj(curQ()); queue = await window.kdm.queue(q.running ? 'stop' : 'start', q.id) || queue; refresh(); });
  const sel = () => rows.find((x) => x.key === selected);
  $('b-resume').addEventListener('click', () => { const r = sel(); if (r && r.status === 'queued' && r.later) act(r, 'later', { later: false }); else act(r, 'resume'); });
  $('b-pause').addEventListener('click', () => act(sel(), 'pause'));
  $('b-delete').addEventListener('click', () => remove(sel()));
  $('b-up').addEventListener('click', () => act(sel(), 'up'));
  $('b-down').addEventListener('click', () => act(sel(), 'down'));
  $('b-settings').addEventListener('click', () => { $('settings').hidden = !$('settings').hidden; });
  $('lang').addEventListener('click', async () => { L = await window.kdm.lang(L === 'ar' ? 'en' : 'ar'); applyLang(); });
  const setSched = async (patch) => { queue = await window.kdm.queues('update', curQ(), { schedule: patch }) || queue; drawSettings(); };
  $('s-on').addEventListener('change', (e) => setSched({ on: e.target.checked }));
  $('s-time').addEventListener('change', (e) => setSched({ time: e.target.value }));
  $('s-after').addEventListener('change', (e) => setSched({ after: e.target.value }));
  applyLang();
  await refresh();
  setInterval(refresh, 1000);
})();
