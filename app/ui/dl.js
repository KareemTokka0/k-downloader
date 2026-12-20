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
    starting: 'Starting...', asking: 'Waiting for your answer', queued: 'In the queue', running: 'Downloading', paused: 'Paused', pausing: 'Pausing…', diskBusy: 'Preparing space on the disk…',
    done: 'Done', cancelled: 'Cancelled', error: 'Stopped', gone: 'This download was removed from the list.', offline: 'Reconnecting to the download…',
    receiving: 'Receiving data', connecting: 'Connecting…', processing: 'Finishing the file…', stalled: 'Waiting for network', retryIn: (n) => `Retrying in ${n} s`, netRetry: (n) => `Waiting for network · retrying in ${n} s`,
    resumable: 'Resume capability', yes: 'Yes', no: 'No', conns: 'Connections', colN: '#', colDone: 'Downloaded', colInfo: 'Info',
    cReceiving: 'Receiving data…', cWaiting: 'Waiting for data…', cPaused: 'Paused', cStopped: 'Not connected', graph: (m) => `Speed, last minute · peak ${m}/s`,
    moveTo: (d, f) => `Save on ${d} (${f} free)`, of: (a, b) => `${a} of ${b}`,
    confirmCancel: 'Cancel this download? The part already downloaded is deleted.', savedIn: (p) => `Saved in ${p}`, savingIn: (p) => `Saving in ${p}`,
    ckTitle: 'Check the file (SHA-256 / MD5)', ckAuto: 'Auto', ckPlace: 'SHA-256 or MD5 from the site (optional)',
    ckHelp: 'When it is done, the file is compared with this code: you see if it arrived whole.',
    ckBad: 'This does not look like a SHA-256 (64 characters) or MD5 (32 characters) code.', ckBadLen: (a, n) => `${a} is ${n} characters long. Pick the other type, or check the code.`,
    ckLabel: 'Check', scanLabel: 'Scan', extractLabel: 'Extract',
    verifyRunning: 'Comparing the file with the code…', verifyOk: 'Matches 100%', verifyBad: 'Different: the file is damaged or tampered with',
    scanRunning: 'Scanning with Windows Defender…', scanClean: '✅ Clean', scanInfected: '⚠️ Virus found and quarantined',
    scanSkipped: 'Not scanned (Windows Defender is not on this PC)', scanError: 'The scan did not finish',
    extractedTo: (d) => `Extracted to ${d}`, extractFailed: (e) => `Could not extract: ${e}`, openIt: 'Open',
    refreshText: 'Copy a fresh link of the same file from the site (or the page that gave it) and paste it here: the download goes on from where it is, with the new link.',
    refreshLinkBtn: 'Refresh link…', early: (d, s) => `Already downloading while you choose: ${d}${s ? ` · ${s}/s` : ''}. It goes on in the folder you pick.`,
    expiredText: 'The site\'s link expired in the middle. Copy a fresh link of the same file from the site and paste it here: the download goes on from where it stopped.',
    newUrlPlace: 'Paste the new link here', refreshLink: 'Refresh link', refreshing: 'Checking the new link…',
    urlBad: 'This is not a web link (it starts with http:// or https://).',
    sizeDiffers: (a, b) => `This link is a different file: its size is ${a}, this download is ${b}. Copy the link of the same file.`,
    refreshFailed: (e) => `The link could not be used: ${e}`,
    haveTitle: 'You already have this file', haveText: (s, d) => `${s}, downloaded on ${d}. It is still here:`, haveKeep: 'Keep this one', haveAnyway: 'Download anyway',
    listTitle: 'This file is already in your list', listText: (s, p) => `${s}${p ? ` · ${p}%` : ''}`, listGo: 'Go to it',
    haveRest: 'The new copy waits after its first 512 MB until you choose. If you keep this one, the new part is deleted.',
    hadGone: (d) => `You downloaded this file on ${d}; it is not there any more.`, hadBad: (d) => `The copy from ${d} was damaged.`,
    silentNext: 'Next time start right away, without this window:', silentHost: (h) => `files from ${h}`, silentExt: (x) => `every .${x} file`,
    adviceHdd: (d, b) => `${d} is a hard disk: a big file starts and writes slower there. ${b} is an SSD with room.`, adviceHddOnly: (d) => `${d} is a hard disk: a big file starts and writes slower there.`,
    adviceSpace: (d, b) => `${d} does not have room for this file; ${b} does.`, adviceUse: (b) => `Save on ${b}`, ssd: 'SSD', hdd: 'HDD',
    mirrorBtn: 'Add mirror…', mirrorText: 'Another address of the same file (a mirror, from another server of the site): parts are then taken from both, and the download goes on if one stops. Its size is checked first.',
    mirrorPlace: 'Paste the other address here', mirrorAdd: 'Add', mirrorBad: 'This is not a web link (it starts with http:// or https://).', mirrorChecking: 'Checking the size…',
    mirrorOk: (n) => `Added. This download now uses ${n} addresses.`, mirrorSize: (a, b) => `That address is another file (${a}; this one is ${b}). It was not added.`, mirrorFail: (e) => `Not added: ${e}`, mirrorsN: (n) => `${n} addresses`,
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
    starting: 'بيبدأ...', asking: 'مستني ردّك', queued: 'في الطابور', running: 'بيحمّل', paused: 'متوقف مؤقتًا', pausing: 'بيتوقف…', diskBusy: 'بيجهّز مكان الملف على الهارد…',
    done: 'خلص', cancelled: 'اتلغى', error: 'وقف', gone: 'التحميل ده اتشال من القايمة.', offline: 'بيرجع يتصل بالتحميل…',
    receiving: 'بيستقبل البيانات', connecting: 'بيتصل…', processing: 'بيجهّز الملف…', stalled: 'مستني الشبكة', retryIn: (n) => `هيجرّب تاني بعد ${n} ث`, netRetry: (n) => `مستني الشبكة · هيجرّب تاني بعد ${n} ث`,
    resumable: 'ينفع يكمّل بعد التوقف', yes: 'أيوه', no: 'لأ', conns: 'الاتصالات', colN: '#', colDone: 'اتنزّل', colInfo: 'الحالة',
    cReceiving: 'بيستقبل البيانات…', cWaiting: 'مستني بيانات…', cPaused: 'متوقف', cStopped: 'مش متصل', graph: (m) => `السرعة في آخر دقيقة · أعلى سرعة ${m}/ث`,
    moveTo: (d, f) => `احفظ على ${d} (${f} فاضي)`, of: (a, b) => `${a} من ${b}`,
    confirmCancel: 'تلغي التحميل ده؟ الجزء اللي اتنزّل هيتمسح.', savedIn: (p) => `اتحفظ في ${p}`, savingIn: (p) => `بيتحفظ في ${p}`,
    ckTitle: 'اتأكد من الملف (SHA-256 / MD5)', ckAuto: 'تلقائي', ckPlace: 'كود SHA-256 أو MD5 من الموقع (اختياري)',
    ckHelp: 'لما يخلص، الملف هيتقارن بالكود ده: تعرف إذا كان وصل سليم.',
    ckBad: 'ده مش شكل كود SHA-256 (64 حرف) أو MD5 (32 حرف).', ckBadLen: (a, n) => `${a} طوله ${n} حرف. اختار النوع التاني، أو راجع الكود.`,
    ckLabel: 'المطابقة', scanLabel: 'الفحص', extractLabel: 'فك الضغط',
    verifyRunning: 'بيقارن الملف بالكود…', verifyOk: 'سليم 100%', verifyBad: 'مختلف — الملف بايظ أو متلاعب فيه',
    scanRunning: 'بيفحص بـ Windows Defender…', scanClean: '✅ نضيف', scanInfected: '⚠️ فيه فيروس واتحجز',
    scanSkipped: 'ما اتفحصش (Windows Defender مش موجود على الجهاز)', scanError: 'الفحص ما كملش',
    extractedTo: (d) => `اتفك في ${d}`, extractFailed: (e) => `ما اتفكش: ${e}`, openIt: 'افتح',
    refreshText: 'انسخ رابط جديد لنفس الملف من الموقع (أو الصفحة اللي جابته) والصقه هنا: التحميل هيكمّل من مكانه بالرابط الجديد.',
    refreshLinkBtn: 'حدّث الرابط…', early: (d, s) => `بيحمّل من دلوقتي وانت بتختار: ${d}${s ? ` · ${s}/ث` : ''}. هيكمّل في الفولدر اللي هتختاره.`,
    expiredText: 'رابط الموقع انتهى في النص. انسخ رابط جديد لنفس الملف من الموقع والصقه هنا: التحميل هيكمّل من مكان ما وقف.',
    newUrlPlace: 'الصق الرابط الجديد هنا', refreshLink: 'حدّث الرابط', refreshing: 'بيشيك على الرابط الجديد…',
    urlBad: 'ده مش رابط (لازم يبدأ بـ http:// أو https://).',
    sizeDiffers: (a, b) => `الرابط ده لملف تاني: حجمه ${a} والتحميل ده ${b}. انسخ رابط نفس الملف.`,
    refreshFailed: (e) => `الرابط ما نفعش: ${e}`,
    haveTitle: 'الملف ده عندك قبل كده', haveText: (s, d) => `${s}، نزل يوم ${d}، ولسه موجود هنا:`, haveKeep: 'خليني على ده', haveAnyway: 'حمّله برضه',
    listTitle: 'الملف ده في القايمة دلوقتي', listText: (s, p) => `${s}${p ? ` · ${p}%` : ''}`, listGo: 'روح له',
    haveRest: 'النسخة الجديدة بتستنى بعد أول 512 ميجا لحد ما تختار. لو خليك على اللي عندك، الجزء الجديد بيتمسح.',
    hadGone: (d) => `الملف ده نزلته يوم ${d}، وما بقاش موجود.`, hadBad: (d) => `النسخة بتاعة ${d} كانت بايظة.`,
    silentNext: 'المرة الجاية ابدأ على طول من غير الشباك ده:', silentHost: (h) => `الملفات من ${h}`, silentExt: (x) => `كل ملف .${x}`,
    adviceHdd: (d, b) => `${d} هارد عادي (HDD): الملف الكبير بيبدأ ويتكتب أبطأ عليه. ${b} SSD وفيه مكان.`, adviceHddOnly: (d) => `${d} هارد عادي (HDD): الملف الكبير بيبدأ ويتكتب أبطأ عليه.`,
    adviceSpace: (d, b) => `${d} مفيهوش مكان للملف ده، و${b} فيه.`, adviceUse: (b) => `احفظ على ${b}`, ssd: 'SSD', hdd: 'HDD',
    mirrorBtn: 'ضيف مرآة…', mirrorText: 'عنوان تاني لنفس الملف (مرآة، من سيرفر تاني للموقع): الأجزاء بتتاخد من الاتنين، والتحميل بيكمّل لو واحد وقف. الحجم بيتشيك الأول.',
    mirrorPlace: 'الصق العنوان التاني هنا', mirrorAdd: 'ضيف', mirrorBad: 'ده مش رابط موقع (بيبدأ بـ http:// أو https://).', mirrorChecking: 'بيشيك الحجم…',
    mirrorOk: (n) => `اتضاف. التحميل ده بيستخدم ${n} عناوين دلوقتي.`, mirrorSize: (a, b) => `العنوان ده لملف تاني (${a}، والملف ده ${b}). ما اتضافش.`, mirrorFail: (e) => `ما اتضافش: ${e}`, mirrorsN: (n) => `${n} عناوين`,
  },
};

const $ = (id) => document.getElementById(id);
const MIN_FREE = 512 * 1024 ** 2;
let L = 'en';
let ctx = null; // from kdw.init
let drives = [];
let job = null;
let mode = 'ask';
let timer = null;
let haveOpen = false; // the file is here already: that question comes before the form
let overwrite = false; // the user chose to replace a file of the same name
let dupFor = '';
let target = ''; // the folder chosen in the progress window for Try again / Resume (empty = where it was)
let diskAt = 0;
let linkOpen = false; // "Refresh link…" was clicked: the box for a new link stays open
let mirrorOpen = false; // "Add mirror…" was clicked
const t = (k, ...a) => { const v = T[L][k]; return typeof v === 'function' ? v(...a) : v || k; };

// In Arabic a size keeps its own left-to-right order ("24 MB", not "MB 24").
const ltr = (s) => (L === 'ar' ? `\u2066${s}\u2069` : s);
const bytes = (b) => ltr(plainBytes(b));
const plainBytes = (b) => {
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
  $('ck-value').placeholder = t('ckPlace');
  $('new-url').placeholder = t('newUrlPlace');
  $('mirror-url').placeholder = t('mirrorPlace');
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
      el('b', {}, d.drive, d.kind === 'ssd' || d.kind === 'hdd' ? el('span', { class: `kind ${d.kind}` }, t(d.kind)) : null, small ? el('em', {}, ` · ${t('tooSmall')}`) : null), el('small', {}, t('free', bytes(d.free))), el('span', { class: 'meter' }, meter));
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

const dayOf = (at) => (at ? new Date(at).toLocaleDateString(L === 'ar' ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
// 3.16.2: the same file is on the disk, or in the list now. One question, before the form; the download goes on behind it.
function renderHave() {
  const p = ctx.params; const x = p.have; const inList = x.state === 'list';
  $('title').textContent = p.name || p.title || '';
  $('meta').textContent = p.size ? t('size', bytes(p.size)) : '';
  $('have-title').textContent = t(inList ? 'listTitle' : 'haveTitle');
  $('have-text').textContent = inList ? t('listText', t(x.status), x.percent) : t('haveText', bytes(x.size), dayOf(x.at));
  $('have-file').textContent = inList ? x.name : x.file;
  $('have-early').textContent = t('haveRest');
  $('buttons').replaceChildren(
    ...(inList ? [] : [button(t('openFolder'), () => window.kdw.showFile(x.file, ''))]),
    button(t('haveAnyway'), () => { haveOpen = false; show(); }),
    button(t(inList ? 'listGo' : 'haveKeep'), () => window.kdw.answer({ cancel: true, keep: true, go: inList }), 'btn primary'),
  );
}
function renderAsk() {
  const p = ctx.params;
  $('have').hidden = !haveOpen; $('ask').hidden = haveOpen;
  if (haveOpen) { renderHave(); return; }
  const had = p.have && ['gone', 'bad'].includes(p.have.state) ? p.have : null;
  $('had').hidden = !had;
  if (had) $('had').textContent = t(had.state === 'gone' ? 'hadGone' : 'hadBad', dayOf(had.at));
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
  $('ck').hidden = !file;
  const ckOk = !file || checksumState().ok;
  $('buttons').replaceChildren(...[
    button(t('cancel'), () => window.kdw.answer({ cancel: true })),
    ...(file ? queuePicker(valid) : []),
    file ? Object.assign(button(t('later'), () => answer(true), 'btn', !valid || !ckOk), { id: 'qadd' }) : null,
    Object.assign(button(t('start'), () => answer(false), 'btn primary', !ok || !ckOk), { id: 'qstart' }),
  ].filter(Boolean));
  updateQueueButton();
  if (file) drawChecksum();
  drawSilent();
  askAdvice();
}

// 3.16.0: the drive that suits this download best (an SSD with room before a hard disk), asked once per folder.
let adviceFor = '';
let adviceBest = '';
const dname = (x) => (typeof x === 'string' ? x : (x && x.drive) || '');
async function askAdvice() {
  const folder = $('folder').value.trim();
  if (!validDir(folder) || folder === adviceFor) return;
  adviceFor = folder;
  const a = await window.kdw.advice(ctx.params.size || 0, folder);
  if (folder !== adviceFor) return;
  const box = $('advice');
  const target = dname(a && a.target); const best = dname(a && a.best);
  adviceBest = best && best.toUpperCase() !== target.toUpperCase() ? best : '';
  if (!a || !a.warn) { box.hidden = true; return; }
  $('advice-text').textContent = a.warn === 'space' ? t('adviceSpace', target, best) : adviceBest ? t('adviceHdd', target, adviceBest) : t('adviceHddOnly', target);
  $('advice-use').hidden = !adviceBest;
  $('advice-use').textContent = adviceBest ? t('adviceUse', adviceBest) : '';
  box.className = `note advice ${a.warn === 'space' ? 'err' : 'warn'}`;
  box.hidden = false;
}
// 3.16.0: "Next time start right away, without this window" for this site or this file type.
function drawSilent() {
  const file = ctx.params.kind === 'file';
  const opts = [ctx.host ? ['host', ctx.host, t('silentHost', ctx.host)] : null, ctx.ext ? ['ext', ctx.ext, t('silentExt', ctx.ext)] : null].filter(Boolean);
  $('silent-row').hidden = !file || !opts.length;
  const sel = $('silent-kind');
  const keep = sel.value;
  sel.replaceChildren(...opts.map(([type, value, label]) => el('option', { value: `${type}:${value}` }, label)));
  if (keep && opts.some(([type, value]) => `${type}:${value}` === keep)) sel.value = keep;
}

// K4: an optional SHA-256 / MD5 code from the site. Empty = no check. The type is guessed from the length
// (64 = SHA-256, 32 = MD5) unless picked; a code that cannot be either keeps Start disabled and says why.
function checksumState() {
  const value = $('ck-value').value.replace(/\s+/g, '').toLowerCase();
  const picked = $('ck-algo').value;
  if (!value) return { ok: true, sum: null };
  if (!/^[a-f0-9]+$/.test(value) || (value.length !== 64 && value.length !== 32)) return { ok: false, msg: t('ckBad') };
  const algo = value.length === 64 ? 'sha256' : 'md5';
  if (picked && picked !== algo) return { ok: false, msg: t('ckBadLen', picked === 'sha256' ? 'SHA-256' : 'MD5', value.length) };
  return { ok: true, sum: { algo, value } };
}
function drawChecksum() {
  const s = checksumState();
  const n = $('ck-note');
  n.className = `note small-note ${s.ok ? 'muted' : 'err'}`;
  n.textContent = s.ok ? t('ckHelp') : s.msg;
  for (const b of [document.getElementById('qstart'), document.getElementById('qadd')]) if (b && !s.ok) b.disabled = true;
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
  if (b && queuePick === '+new') b.disabled = !newQueueName.trim() || !checksumState().ok;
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
  if (ctx.params.kind === 'file' && $('silent').checked && !$('silent-row').hidden) {
    const [type, ...rest] = $('silent-kind').value.split(':');
    if (type && rest.length) r.remember = { type, value: rest.join(':') };
  }
  if (ctx.params.kind === 'file') {
    const s = checksumState();
    if (!s.ok) return;
    if (s.sum) r.checksum = s.sum;
  }
  await window.kdw.answer(r);
  if (later || r.remember) return;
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
  if (j.status === 'queued') {
    if (j.stage === 'asking') return t('asking');
    if (j.stage === 'retry') return j.waitingNetwork ? t('netRetry', j.retryIn) : t('retryIn', j.retryIn);
    return t('queued');
  }
  if (j.pausing) return t('pausing');
  if (j.diskBusy) return t('diskBusy');
  if (j.status === 'running') {
    if (j.stage === 'prepare') return t('connecting');
    if (j.stage !== 'download') return t('processing');
    // No bytes for a few seconds: the line is down or the site stopped answering.
    if (j.speed > 0) { lastBytes = Date.now(); return t('receiving'); }
    if (!lastBytes) lastBytes = Date.now();
    return Date.now() - lastBytes > 5000 ? t('stalled') : t('connecting');
  }
  return t(j.status) || j.status;
}

// The speed of the last minute, one point a second.
let lastBytes = 0;
const SAMPLES = 60;
let speeds = [];
function drawGraph(j) {
  const on = j && ['running', 'queued', 'paused'].includes(j.status) && speeds.length > 1;
  $('graph-box').hidden = !on;
  if (!on) return;
  const max = Math.max(...speeds, 1);
  const x = (i) => (300 - (speeds.length - 1 - i) * (300 / (SAMPLES - 1))).toFixed(1);
  const pts = speeds.map((v, i) => `${x(i)},${(58 - (v / max) * 52).toFixed(1)}`).join(' ');
  $('graph-line').setAttribute('points', pts);
  $('graph-area').setAttribute('points', `${x(0)},60 ${pts} 300,60`);
  $('graph-cap').textContent = t('graph', bytes(Math.max(...speeds)));
}

// The pieces of the file: what is on the disk, and one row for each connection writing to it.
let segKey = '';
function drawSegments(j) {
  const s = j && j.segments;
  const total = (s && s.total) || 0;
  const on = Boolean(s && total && j.status !== 'done' && (s.ranges.length || s.rows.length));
  $('segs').hidden = !on;
  $('conns').hidden = !on;
  if (!on) { segKey = ''; return; }
  const key = JSON.stringify([L, j.status, s]);
  if (key === segKey) return;
  segKey = key;
  const pct = (v) => (v / total) * 100;
  $('segs-g').replaceChildren(...s.ranges.map(([a, b]) => svg('rect', { x: pct(a), y: 0, width: Math.max(0.15, pct(b) - pct(a)), height: 10, class: 'got' })),
    ...s.rows.map((r) => svg('rect', { x: Math.max(0, pct(r.at) - 0.2), y: 0, width: 0.4, height: 10, class: r.active ? 'head on' : 'head' })));
  const info = (r) => (j.status === 'paused' ? t('cPaused') : j.status !== 'running' ? t('cStopped') : r.active ? t('cReceiving') : t('cWaiting'));
  const live = j.status === 'running' ? s.rows.filter((r) => r.active).length : 0;
  $('conns-cap').textContent = `${t('conns')}: ${live}`;
  $('conns-body').replaceChildren(...s.rows.map((r, i) => el('tr', { class: r.active ? 'on' : '' }, el('td', {}, i + 1), el('td', {}, bytes(r.bytes)), el('td', {}, info(r)))));
}
function svg(tag, attrs) { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; }

// No news of the download: nothing on the window may look live. The size and how far it got stay, marked as old.
function renderLost(j) {
  $('progress').classList.add('stale');
  $('state').textContent = j ? t(j.status) : t('starting');
  $('speed').textContent = '—';
  $('eta').textContent = '—';
  $('graph-box').hidden = true; $('conns').hidden = true; $('segs').hidden = true; segKey = '';
  speeds = []; lastBytes = 0;
  for (const k of ['error', 'expired', 'pdrives', 'pnote', 'change']) $(k).hidden = true;
  document.title = j ? t(j.status) : 'K Downloader';
  $('buttons').replaceChildren(button(t('close'), () => window.kdw.close()));
}

function renderProgress() {
  const j = job;
  if (!j || j.status === 'gone' || j.status === 'offline') {
    renderLost(j);
    return;
  }
  $('title').textContent = j.title || '';
  $('progress').classList.remove('stale');
  const total = j.total || j.size || 0;
  // The exact bytes on the disk when they are known, else the percentage.
  const exact = j.done && total && j.status !== 'done' ? j.done : 0;
  const pct = j.status === 'done' ? 100 : Math.max(0, Math.min(100, exact ? (exact / total) * 100 : j.percent || 0));
  $('meta').textContent = total ? t('size', bytes(total)) : '';
  $('fill').style.width = `${pct}%`;
  $('fill').classList.toggle('paused', j.status === 'paused');
  $('state').textContent = `${stateText(j)}${j.status === 'running' ? ` · ${Math.floor(pct)}%` : ''}`;
  $('done').textContent = total ? t('of', bytes(exact || total * pct / 100), bytes(total)) : `${Math.floor(pct)}%`;
  $('speed').textContent = j.status === 'running' && j.speed ? ltr(`${plainBytes(j.speed)}/s`) : '—';
  $('eta').textContent = j.status === 'running' && j.speed ? time(j.eta) : '—';
  $('resumable').textContent = j.kind !== 'file' || j.resumable == null ? '—' : t(j.resumable ? 'yes' : 'no');
  $('resumable').className = j.resumable === false ? 'warn' : '';
  drawGraph(j);
  drawSegments(j);
  const stopped = j.kind === 'file' && (j.status === 'error' || j.status === 'paused') && !j.pausing;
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
  // K7: the file host's link died mid-download; a fresh link of the same file continues it.
  const expired = j.status === 'error' && Boolean(j.expired);
  if (['done', 'cancelled'].includes(j.status) || j.kind !== 'file') linkOpen = false;
  const linkBox = expired || linkOpen;
  if (!linkBox && !$('expired').hidden) { $('new-url-note').hidden = true; $('new-url').value = ''; }
  $('expired').hidden = !linkBox;
  $('expired-text').textContent = t(expired ? 'expiredText' : 'refreshText');
  if (['done', 'cancelled', 'error'].includes(j.status) || j.kind !== 'file') mirrorOpen = false;
  if (!mirrorOpen && !$('mirror').hidden) { $('mirror-note').hidden = true; $('mirror-url').value = ''; }
  $('mirror').hidden = !mirrorOpen;
  drawChecks(j);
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
  // Like IDM: a new link for the same file at any time, not only when the old one expired.
  if (file && ['running', 'queued', 'paused', 'error'].includes(j.status) && !(j.status === 'error' && j.expired)) {
    b.push(button(t('refreshLinkBtn'), () => { linkOpen = !linkOpen; renderProgress(); if (linkOpen) $('new-url').focus(); }, linkOpen ? 'btn on' : 'btn'));
  }
  // 3.16.0: another address of the same file.
  if (file && ['running', 'queued', 'paused'].includes(j.status)) {
    const n = Array.isArray(j.mirrors) ? j.mirrors.length : 0;
    const mb = button(n ? `${t('mirrorBtn')} (${t('mirrorsN', n + 1)})` : t('mirrorBtn'), () => { mirrorOpen = !mirrorOpen; renderProgress(); if (mirrorOpen) $('mirror-url').focus(); }, mirrorOpen ? 'btn on' : 'btn');
    b.push(mb);
  }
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

// After the download: the checksum comparison (K4), the Windows Defender scan (K5) and the extracted folder (K6).
function drawChecks(j) {
  const lines = [];
  const line = (k, cls, text, extra) => el('div', { class: 'ln' }, el('span', { class: 'k' }, t(k)), el('span', { class: `v ${cls}` }, text), extra || null);
  const V = { running: ['wait', 'verifyRunning'], ok: ['ok', 'verifyOk'], bad: ['bad', 'verifyBad'] };
  if (V[j.verify]) lines.push(line('ckLabel', V[j.verify][0], t(V[j.verify][1])));
  const S = { running: ['wait', 'scanRunning'], clean: ['ok', 'scanClean'], infected: ['bad', 'scanInfected'], skipped: ['wait', 'scanSkipped'], error: ['wait', 'scanError'] };
  if (S[j.scan]) lines.push(line('scanLabel', S[j.scan][0], t(S[j.scan][1])));
  const x = j.extracted;
  if (x && x.ok && x.dir) lines.push(line('extractLabel', 'ok', t('extractedTo', x.dir), button(t('openIt'), () => window.kdw.showFile('', x.dir), 'link')));
  else if (x && x.ok === false) lines.push(line('extractLabel', 'bad', t('extractFailed', x.error || t('error'))));
  // Redrawn every second: only when something changed, so a click on "Open" is never lost.
  const key = JSON.stringify([L, j.verify, j.scan, x]);
  const box = $('checks');
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.hidden = !lines.length;
  box.replaceChildren(...lines);
}

async function refreshLink() {
  const url = $('new-url').value.trim();
  const note = $('new-url-note');
  note.hidden = false;
  if (!/^https?:\/\/\S+$/i.test(url)) { note.className = 'note small-note err'; note.textContent = t('urlBad'); return; }
  note.className = 'note small-note muted'; note.textContent = t('refreshing');
  $('new-url-go').disabled = true;
  const r = await window.kdw.refreshUrl(url);
  $('new-url-go').disabled = false;
  if (r && r.status === 200) { note.hidden = true; $('new-url').value = ''; linkOpen = false; await poll(); return; }
  note.className = 'note small-note err';
  const d = (r && r.data) || {};
  if (r && r.status === 409) note.textContent = t('sizeDiffers', d.size ? bytes(d.size) : '?', bytes((job && (job.total || job.size)) || 0));
  else note.textContent = r && r.status === 0 ? t('offline') : t('refreshFailed', d.error || (r && r.status) || '?');
}

async function addMirror() {
  const url = $('mirror-url').value.trim();
  const note = $('mirror-note');
  note.hidden = false;
  if (!/^https?:\/\/\S+$/i.test(url)) { note.className = 'note small-note err'; note.textContent = t('mirrorBad'); return; }
  note.className = 'note small-note muted'; note.textContent = t('mirrorChecking');
  $('mirror-go').disabled = true;
  const r = await window.kdw.mirror(url);
  $('mirror-go').disabled = false;
  const d = (r && r.data) || {};
  if (r && r.status === 200) { note.className = 'note small-note ok'; note.textContent = t('mirrorOk', (Array.isArray(d.mirrors) ? d.mirrors.length : 1) + 1); $('mirror-url').value = ''; await poll(); return; }
  note.className = 'note small-note err';
  if (r && r.status === 409 && d.error === 'size') note.textContent = t('mirrorSize', d.size ? bytes(d.size) : '?', bytes((job && (job.total || job.size)) || 0));
  else note.textContent = r && r.status === 0 ? t('offline') : t('mirrorFail', d.error || (r && r.status) || '?');
}

// Try again / Resume: in the newly chosen folder when one was picked here, else where it was.
async function go() {
  const dir = target;
  target = '';
  if (dir && dir.toLowerCase() !== String(job && job.out || '').toLowerCase()) await act('move', { dir });
  else await act('resume');
}

async function act(action, body) {
  await window.kdw.act(action, body);
  await poll();
}

// One question at a time: a slow answer never lands on top of a newer one.
let polling = false;
let goneSince = 0;
async function poll() {
  if (polling) return;
  polling = true;
  try {
    const j = await window.kdw.job().catch(() => ({ status: 'offline' })) || { status: 'offline' };
    const lost = j.status === 'gone' || j.status === 'offline';
    // A finished (or cancelled) download stays as it was when the list no longer has it.
    if (lost && job && ['done', 'cancelled'].includes(job.status)) return;
    // Right after the helper restarts its list is still filling: "removed" is said only when it stays away.
    if (j.status === 'gone') { goneSince = goneSince || Date.now(); if (Date.now() - goneSince < 8000) j.status = 'offline'; } else if (!lost) goneSince = 0;
    if (j.status === 'running') speeds = [...speeds, j.stage === 'download' ? j.speed || 0 : 0].slice(-SAMPLES);
    else if (j.status === 'queued' && speeds.length) speeds = [...speeds, 0].slice(-SAMPLES);
    job = j;
    renderProgress();
  } finally { polling = false; }
}

function render() {
  if (!ctx) return;
  if (mode === 'ask') renderAsk(); else renderProgress();
}

// Like IDM, a file starts downloading while this window waits for an answer: it says how much has arrived.
let earlyTimer = null;
async function pollEarly() {
  if (mode !== 'ask') { clearInterval(earlyTimer); earlyTimer = null; return; }
  const j = await window.kdw.job().catch(() => null);
  const got = j && j.total ? (j.total * (j.percent || 0)) / 100 : 0;
  $('early').hidden = !(got > 0 || (j && j.speed > 0));
  if (!$('early').hidden) $('early').textContent = t('early', bytes(got), j.speed ? bytes(j.speed) : '');
}

function show() {
  $('ask').hidden = mode !== 'ask';
  if (mode !== 'ask') $('have').hidden = true;
  $('progress').hidden = mode !== 'progress';
  render();
  if (mode === 'progress' && !timer) { poll(); timer = setInterval(poll, 1000); }
  if (mode === 'ask' && !earlyTimer && ctx && ctx.params && ctx.params.kind === 'file') earlyTimer = setInterval(pollEarly, 1000);
}

(async () => {
  ctx = await window.kdw.init();
  if (!ctx) return;
  L = ctx.lang;
  drives = ctx.drives || [];
  mode = ctx.asking ? 'ask' : 'progress';
  if (ctx.asking) {
    const p = ctx.params;
    haveOpen = Boolean(p.have && ['have', 'list'].includes(p.have.state));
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
  $('ck-value').addEventListener('input', renderAsk);
  $('ck-algo').addEventListener('change', renderAsk);
  $('new-url-go').addEventListener('click', refreshLink);
  $('mirror-go').addEventListener('click', addMirror);
  $('mirror-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addMirror(); } });
  $('advice-use').addEventListener('click', () => { if (adviceBest) { $('folder').value = folderFor(adviceBest); renderAsk(); } });
  $('new-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); refreshLink(); } });
  $('change').addEventListener('click', async () => { const d = await window.kdw.browse(target || (job && job.out) || ''); if (d) { target = d; renderProgress(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (mode === 'ask') window.kdw.answer({ cancel: true }); else window.kdw.close(); }
    if (e.key === 'Enter' && mode === 'ask' && document.activeElement !== $('browse')) { const s = [...$('buttons').querySelectorAll('.primary')].pop(); if (s && !s.disabled) s.click(); }
  });
})();
