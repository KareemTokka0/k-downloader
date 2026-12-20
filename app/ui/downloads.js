'use strict';
// The Downloads page of the main window (the app's home), with its filters in the sidebar, and the download settings
// on the Settings page: every download in one list, the queue's controls, category folders, the scheduler, site
// logins. Talks to app/manager.js through window.kdm; nothing here touches the network or files directly. Its own
// texts are in T (English and Arabic); the rest of the window is translated by i18n.js.

const T = {
  en: {
    other: 'عربي', resume: 'Resume', refreshShort: 'Refresh link', running: 'Running', catsGroup: 'Categories', toolsGroup: 'Tools',
    setGeneral: 'General', setQueue: 'Downloads and queue', setConnect: 'Browser, Claude and sources', setApp: 'App', language: 'Language',
    doneDialog: 'Show the "Download complete" box', doneDialogHelp: 'A small box with Open, Open folder and Close when a download finishes, also for downloads started without their window.',
    dropBox: 'Drop box', dropBoxHelp: 'A small box that stays on top of every window: drop a link on it from the browser and it downloads. Drag it anywhere; right-click it to hide it.',
    proxyTitle: 'Proxy for downloads', archiveTest: 'Test archives after downloading', archiveHelp: 'Each finished rar, zip or 7z is read through once at the lowest priority (about one minute for 8 to 10 GB), paused while you play or while another download writes to the same disk. The list then says Archive OK or Damaged.',
    logins: 'Site logins', loginsHelp: 'A user name and password for a site that asks for them before it gives a file (HTTP login). Saved encrypted with your Windows account; never written in plain text or in the log.',
    loginHost: 'site, e.g. files.example.com', loginUser: 'user name', loginPass: 'password', loginNone: 'No logins saved.', loginBad: 'Write the site, the user name and the password.', loginAdded: (h) => `Saved for ${h}.`, loginFail: (e) => `Not saved: ${e}`,
    silentTitle: 'Start without the window', silentHelp: 'Sites and file types for which a download starts right away, without the Save-as window, in the usual folder. Chosen in the download window.', silentNone: 'None yet. Tick "Next time start right away" in a download window to add one.', silentHost: (h) => `Every file from ${h}`, silentExt: (x) => `Every .${x} file`, removeIt: 'Remove',
    again: 'Download again', againOk: 'It downloads again from the start; the damaged file is replaced when the new one is complete.', againNo: 'It could not start. The link may be gone: download the file again from its site.',
    moveDrive: 'Move to another drive…', moveAsk: 'Pick the folder to move it to', moving: (p, d) => `Moving ${p}% to ${d}`, moveFail: (e) => `Move failed: ${e}`, moved: (d) => `Moved to ${d}.`,
    rep: (n, d, f) => `${n}: ${d} done, ${f} failed`, missing: 'File missing', pause: 'Pause', delete: 'Delete', moveUp: 'Move up', moveDown: 'Move down',
    atOnce: 'At once', conns: 'Connections', connsTitle: 'Connections for one file. Fewer is kinder to a slow line or a strict site.', limit: 'Speed limit', settings: 'Settings', startQueue: '▶ Start queue', stopQueue: '■ Stop queue',
    cats: { all: 'All downloads', video: 'Video', music: 'Music', programs: 'Programs', compressed: 'Compressed', documents: 'Documents', other: 'Other' },
    statusGroup: 'Status', unfinished: 'Unfinished', finished: 'Finished', queue: 'Queue (later)',
    queuesGroup: 'Queues', mainQueue: 'Main queue', newQueue: '+ New queue', newQueueAsk: 'Name of the new queue:', renameAsk: 'New name for the queue:',
    startThis: 'Start this queue', stopThis: 'Stop this queue', renameQueue: 'Rename…', deleteQueue: 'Delete queue', confirmDeleteQueue: (n) => `Delete the queue "${n}"? Its downloads move to the main queue.`,
    moveTo: (n) => `Move to: ${n}`, schedFor: (n) => `Scheduler — ${n}`, dropHere: 'Drop a download here to move it to this queue',
    cols: { name: 'File name', size: 'Size', progress: 'Progress', speed: 'Speed', eta: 'Time left', status: 'Status', folder: 'Folder' },
    st: { running: 'Downloading', pausing: 'Pausing…', diskBusy: 'Preparing disk space…', queued: 'Waiting', later: 'In queue', asking: 'Choose where to save', paused: 'Paused', error: 'Stopped', done: 'Done', cancelled: 'Cancelled', retry: 'Retrying' },
    empty: 'Nothing here yet. Downloads caught from the browser or copied links show up in this list.',
    offline: 'K Downloader\'s helper is not answering. It restarts by itself.',
    open: 'Open', openFolder: 'Open folder', window: 'Download window', startNow: 'Start now', restart: 'Restart from the beginning',
    addQueue: 'Add to queue (later)', removeQueue: 'Remove from queue (start now)', speedLimit: 'Speed limit…', removeEntry: 'Delete from the list', deleteFile: 'Delete the file (Recycle Bin)',
    confirmCancel: (n) => `Cancel and remove "${n}"? The part already downloaded is deleted.`, confirmEntry: (n) => `Remove "${n}" from the list? The file stays.`,
    confirmFile: (n) => `Move "${n}" to the Recycle Bin and remove it from the list?`,
    refreshLink: 'Refresh link…', refreshAsk: (n) => `A fresh link of "${n}" (copy it again from the site). The download goes on from where it is:`,
    refreshOk: 'New link taken: the download goes on.', refreshBad: 'This link is not a web address.', refreshSize: (a, b) => `That link is another file (${a}, this one is ${b}). The old link was kept.`, refreshFail: (e) => `The new link was not taken: ${e}`,
    limitAsk: (n) => `Speed limit for "${n}" in KB/s (0 = no limit):`, ok: 'OK', cancel: 'Cancel',
    catFolders: 'Save folder per category', catHelp: 'Files caught from the browser or copied links go to their category\'s folder (outside projects). Empty = the usual Downloads folder.',
    change: 'Change', clear: 'Clear', usual: 'The usual folder',
    scheduler: 'Scheduler', whenDone: 'When the queue is done:',
    after: { nothing: 'Do nothing', sleep: 'Put the PC to sleep', shutdown: 'Shut down the PC (1 minute warning)' },
    afterHelp: 'Shut down waits one minute; cancel it from the K Downloader tray icon.',
    import: 'Import list', export: 'Export list', imported: (n) => `${n} links added to the queue.`, exported: (n) => `${n} links saved.`,
    more: 'More', notifyDone: 'Show a notice when a download finishes', proxy: 'Proxy for downloads (empty = none):', save: 'Save',
    proxyHelp: 'For example http://127.0.0.1:8080 or socks5://127.0.0.1:1080. Used by new downloads.', proxyBad: 'The proxy must look like http://host:port or socks5://host:port.', proxySaved: 'Saved. New downloads use it.',
    bar: (q) => `Queue: ${q.running ? 'running' : 'stopped'} · ${q.waiting} waiting · ${q.active} downloading · ${q.speed}/s · at once: ${q.max}`,
    search: 'Search name, link or folder', noMatch: (s) => `Nothing matches "${s}".`,
    grab: 'Grab from site…', pattern: 'Batch pattern…', close: 'Close', add: 'Add', toQueue: 'Queue', startNowBox: 'Start right away',
    grabTitle: 'Grab files from a site', grabHelp: 'Paste a page address: K Downloader reads its links (and the pages it links to, up to the depth) and lists the files. You pick which ones to download.',
    depth: 'Depth', depthN: (n) => (n === 0 ? '0 · this page only' : `${n} · pages ${n} link${n > 1 ? 's' : ''} away`), maxFiles: 'Max files', sameDomain: 'Same site only',
    types: 'Types:', extPlace: 'other: ext ext', allTypes: 'none ticked = all file types',
    tcat: { video: 'Video', music: 'Music', images: 'Pictures', programs: 'Programs', compressed: 'Compressed', documents: 'Documents' },
    findLinks: 'Find files', finding: 'Reading the pages… (a big site takes a minute)', found: (n, p) => `${n} files on ${p} page${p === 1 ? '' : 's'}.`,
    noLinks: 'No files of these types on this page. Try a bigger depth or other types.', grabFailed: (e) => `Could not read the site: ${e}`,
    urlBad: 'Paste a web address that starts with http:// or https://.', chosen: (a, b) => `${a} of ${b} chosen`, addChosen: 'Add chosen',
    added: (n) => `${n} downloads added.`, addFailed: (e) => `Could not add them: ${e}`,
    patTitle: 'Batch download from a pattern', patHelp: 'Put a range in brackets where the link changes: [001-100] keeps the zeros, [1-20] or [a-z]. Several ranges multiply. Up to 1000 links.',
    patCount: (n) => `${n} links`, patFirst: 'first', patLast: 'last', patNone: 'Write a link with a range in brackets, like file[01-10].jpg.', patTooMany: 'Too many links: the most is 1000.', patBad: (e) => `This pattern does not work: ${e}`,
    startAt: 'Start the queue at', daysHelp: 'Days it starts on. None ticked = every day.',
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    speedRules: 'Speed by time of day', speedRulesHelp: 'Between these hours this limit replaces the speed limit above (0 = no limit).',
    from: 'from', to: 'to', addRule: '+ Add a time', noRules: 'No times set: the speed limit above applies all day.', removeRule: 'Remove',
    nowLimit: (v) => `Now: ${v ? `${v} KB/s` : 'no limit'}`,
    gaming: 'Gaming mode', gamingOn: 'When a game or a full-screen app is in front', gamingLimit: 'Slow downloads to', gamingPause: 'Pause downloads until it closes',
    gamingActive: 'A game is running now: gaming mode is on.', gamingIdle: 'No game right now.',
    safety: 'After a download', scanAfter: 'Scan each finished file with Windows Defender', scanHelp: 'A file with a virus is quarantined by Defender, and the list says so.',
    extractIn: 'Extract archives (zip, rar, 7z) by themselves, in:', extractDelete: 'Delete the archive after extracting',
    sounds: 'Sounds', soundDone: 'A download finished', soundFailed: 'A download failed', soundQueue: 'The queue finished',
    mk: { have: 'Already here', inList: 'Twice in the list', archiveOk: 'Archive OK', archiveBad: 'Damaged', archiveRun: 'Testing', archiveWait: 'Test waits', moveErr: 'Move failed', verifyOk: 'Matches', verifyBad: 'Differs', verifyRun: 'Checking', scanClean: 'Clean', scanInfected: 'Virus', scanRun: 'Scanning', expired: 'Link expired', extracted: 'Extracted' },
    mkTitle: { archiveOk: 'Every file inside the archive was read without an error', archiveRun: 'Reading the archive through at low priority', archiveWait: 'Waits for the game or the other download on this disk', verifyOk: 'The file matches its SHA-256 / MD5 code 100%', verifyBad: 'Different from its code: the file is damaged or tampered with', scanClean: 'Windows Defender: clean', scanInfected: 'Windows Defender found a virus and quarantined it', expired: 'The site\'s link expired: open the download window and paste a fresh link' },
  },
  ar: {
    other: 'English', resume: 'كمّل', refreshShort: 'حدّث الرابط', running: 'شغّال', catsGroup: 'التصنيفات', toolsGroup: 'أدوات',
    setGeneral: 'عام', setQueue: 'التحميل والطابور', setConnect: 'المتصفح وClaude والمصادر', setApp: 'البرنامج', language: 'اللغة',
    doneDialog: 'اظهر مربع "التحميل خلص"', doneDialogHelp: 'مربع صغير فيه افتح وافتح الفولدر وإغلاق لما تحميل يخلص، حتى التحميلات اللي بدأت من غير شباكها.',
    dropBox: 'صندوق الإسقاط', dropBoxHelp: 'مربع صغير فوق كل الشبابيك: اسحب عليه رابط من المتصفح ويتحمّل. حرّكه مكان ما تحب، وكليك يمين عليه عشان تخفيه.',
    proxyTitle: 'بروكسي للتحميل', archiveTest: 'اختبر الملفات المضغوطة بعد التحميل', archiveHelp: 'كل rar أو zip أو 7z يخلص بيتقري مرة على أقل أولوية (حوالي دقيقة لكل 8 لـ 10 جيجا)، وبيقف وانت بتلعب أو لما تحميل تاني بيكتب على نفس الهارد. القايمة بعدها بتقول سليم أو بايظ.',
    logins: 'حسابات المواقع', loginsHelp: 'اسم مستخدم وباسورد لموقع بيطلبهم قبل ما يدي الملف (دخول HTTP). بيتحفظوا متشفرين بحساب الويندوز بتاعك، ولا بيتكتبوا عادي ولا في السجل.',
    loginHost: 'الموقع، زي files.example.com', loginUser: 'اسم المستخدم', loginPass: 'الباسورد', loginNone: 'مفيش حسابات محفوظة.', loginBad: 'اكتب الموقع واسم المستخدم والباسورد.', loginAdded: (h) => `اتحفظ لـ ${h}.`, loginFail: (e) => `ما اتحفظش: ${e}`,
    silentTitle: 'ابدأ من غير الشباك', silentHelp: 'مواقع وأنواع ملفات التحميل بيبدأ فيها على طول من غير شباك الحفظ، في الفولدر العادي. بتختارها من شباك التحميل.', silentNone: 'لسه مفيش. علّم على "المرة الجاية ابدأ على طول" في شباك تحميل عشان تضيف.', silentHost: (h) => `كل ملف من ${h}`, silentExt: (x) => `كل ملف .${x}`, removeIt: 'شيل',
    again: 'حمّله تاني', againOk: 'بينزل تاني من الأول، والملف البايظ هيتستبدل لما الجديد يخلص.', againNo: 'ما بدأش. ممكن اللينك يكون انتهى: حمّل الملف تاني من موقعه.',
    moveDrive: 'انقله لهارد تاني…', moveAsk: 'اختار الفولدر اللي هيتنقل له', moving: (p, d) => `بيتنقل ${p}% لـ ${d}`, moveFail: (e) => `النقل فشل: ${e}`, moved: (d) => `اتنقل لـ ${d}.`,
    rep: (n, d, f) => `${n}: ${d} خلص، ${f} فشل`, missing: 'الملف مش موجود', pause: 'إيقاف مؤقت', delete: 'مسح', moveUp: 'لفوق', moveDown: 'لتحت',
    atOnce: 'مع بعض', conns: 'الاتصالات', connsTitle: 'عدد الاتصالات للملف الواحد. الأقل أريح لخط بطيء أو موقع بيزعل.', limit: 'حد السرعة', settings: 'الإعدادات', startQueue: '▶ شغّل الطابور', stopQueue: '■ وقّف الطابور',
    cats: { all: 'كل التحميلات', video: 'فيديو', music: 'صوت', programs: 'برامج', compressed: 'مضغوطة', documents: 'مستندات', other: 'تاني' },
    statusGroup: 'الحالة', unfinished: 'ما خلصتش', finished: 'خلصت', queue: 'الطابور (بعدين)',
    queuesGroup: 'الطوابير', mainQueue: 'الطابور الرئيسي', newQueue: '+ طابور جديد', newQueueAsk: 'اسم الطابور الجديد:', renameAsk: 'الاسم الجديد للطابور:',
    startThis: 'شغّل الطابور ده', stopThis: 'وقّف الطابور ده', renameQueue: 'غيّر الاسم…', deleteQueue: 'امسح الطابور', confirmDeleteQueue: (n) => `تمسح طابور "${n}"؟ تحميلاته هتتنقل للطابور الرئيسي.`,
    moveTo: (n) => `انقله لـ: ${n}`, schedFor: (n) => `الجدولة — ${n}`, dropHere: 'اسحب تحميل هنا عشان تنقله للطابور ده',
    cols: { name: 'اسم الملف', size: 'الحجم', progress: 'التقدّم', speed: 'السرعة', eta: 'الوقت الباقي', status: 'الحالة', folder: 'الفولدر' },
    st: { running: 'بيحمّل', pausing: 'بيتوقف…', diskBusy: 'بيجهّز مكان على الهارد…', queued: 'مستني', later: 'في الطابور', asking: 'اختار فين تحفظ', paused: 'متوقف مؤقتًا', error: 'وقف', done: 'خلص', cancelled: 'اتلغى', retry: 'بيحاول تاني' },
    empty: 'لسه مفيش حاجة. التحميلات اللي بتتمسك من المتصفح أو الروابط اللي بتتنسخ بتظهر هنا.',
    offline: 'مساعد K Downloader مش بيرد. هيشتغل تاني لوحده.',
    open: 'افتح', openFolder: 'افتح الفولدر', window: 'شباك التحميل', startNow: 'ابدأ دلوقتي', restart: 'ابدأ من الأول',
    addQueue: 'حطّه في الطابور (بعدين)', removeQueue: 'طلّعه من الطابور (ابدأ دلوقتي)', speedLimit: 'حد السرعة…', removeEntry: 'امسحه من القايمة', deleteFile: 'امسح الملف (سلة المحذوفات)',
    confirmCancel: (n) => `تلغي "${n}" وتمسحه؟ الجزء اللي اتنزّل هيتمسح.`, confirmEntry: (n) => `تمسح "${n}" من القايمة؟ الملف هيفضل موجود.`,
    confirmFile: (n) => `تبعت "${n}" لسلة المحذوفات وتمسحه من القايمة؟`,
    refreshLink: 'حدّث الرابط…', refreshAsk: (n) => `رابط جديد لـ "${n}" (انسخه تاني من الموقع). التحميل هيكمّل من مكانه:`,
    refreshOk: 'الرابط الجديد اتاخد: التحميل مكمّل.', refreshBad: 'ده مش رابط موقع.', refreshSize: (a, b) => `الرابط ده لملف تاني (${a}، والملف ده ${b}). فضل الرابط القديم.`, refreshFail: (e) => `الرابط الجديد ما اتاخدش: ${e}`,
    limitAsk: (n) => `حد السرعة لـ "${n}" بالكيلوبايت في الثانية (0 = من غير حد):`, ok: 'تمام', cancel: 'إلغاء',
    catFolders: 'فولدر لكل تصنيف', catHelp: 'الملفات اللي بتتمسك من المتصفح أو الروابط المنسوخة بتروح فولدر تصنيفها (برّه المشاريع). فاضي = فولدر التحميلات العادي.',
    change: 'غيّر', clear: 'امسح', usual: 'الفولدر العادي',
    scheduler: 'الجدولة', whenDone: 'لما الطابور يخلص:',
    after: { nothing: 'ولا حاجة', sleep: 'نيّم الجهاز', shutdown: 'اقفل الجهاز (بعد دقيقة تنبيه)' },
    afterHelp: 'قفل الجهاز بيستنى دقيقة، وتقدر تلغيه من أيقونة K Downloader جنب الساعة.',
    import: 'استيراد قايمة', export: 'تصدير القايمة', imported: (n) => `اتضاف ${n} رابط للطابور.`, exported: (n) => `اتحفظ ${n} رابط.`,
    more: 'حاجات تانية', notifyDone: 'إشعار لما تحميل يخلص', proxy: 'بروكسي للتحميل (فاضي = من غير):', save: 'احفظ',
    proxyHelp: 'زي http://127.0.0.1:8080 أو socks5://127.0.0.1:1080. بيتطبّق على التحميلات الجديدة.', proxyBad: 'البروكسي لازم يكون زي http://host:port أو socks5://host:port.', proxySaved: 'اتحفظ. التحميلات الجديدة هتستخدمه.',
    bar: (q) => `الطابور: ${q.running ? 'شغّال' : 'واقف'} · ${q.waiting} مستني · ${q.active} بيحمّل · ${q.speed}/ث · مع بعض: ${q.max}`,
    search: 'دوّر بالاسم أو الرابط أو الفولدر', noMatch: (s) => `مفيش حاجة فيها "${s}".`,
    grab: 'اسحب من موقع…', pattern: 'روابط بنمط…', close: 'إغلاق', add: 'ضيف', toQueue: 'الطابور', startNowBox: 'ابدأ على طول',
    grabTitle: 'اسحب ملفات من موقع', grabHelp: 'الصق عنوان صفحة: K Downloader بيقرا روابطها (والصفحات اللي بتشاور عليها لحد العمق اللي تختاره) ويعرض الملفات. انت تختار تحمّل أنهي.',
    depth: 'العمق', depthN: (n) => (n === 0 ? '0 · الصفحة دي بس' : `${n} · صفحات على بعد ${n}`), maxFiles: 'أقصى عدد', sameDomain: 'نفس الموقع بس',
    types: 'الأنواع:', extPlace: 'غيرها: ext ext', allTypes: 'لو مفيش اختيار = كل الأنواع',
    tcat: { video: 'فيديو', music: 'صوت', images: 'صور', programs: 'برامج', compressed: 'مضغوطة', documents: 'مستندات' },
    findLinks: 'دوّر على الملفات', finding: 'بيقرا الصفحات… (الموقع الكبير بياخد دقيقة)', found: (n, p) => `${n} ملف في ${p} صفحة.`,
    noLinks: 'مفيش ملفات من الأنواع دي في الصفحة. جرّب عمق أكبر أو أنواع تانية.', grabFailed: (e) => `ما عرفناش نقرا الموقع: ${e}`,
    urlBad: 'الصق عنوان بيبدأ بـ http:// أو https://.', chosen: (a, b) => `${a} من ${b} متختار`, addChosen: 'ضيف اللي اخترته',
    added: (n) => `اتضاف ${n} تحميل.`, addFailed: (e) => `ما اتضافوش: ${e}`,
    patTitle: 'تحميل روابط بنمط', patHelp: 'حط مدى بين قوسين مكان الجزء اللي بيتغيّر في الرابط: [001-100] بيحافظ على الأصفار، أو [1-20] أو [a-z]. أكتر من مدى بيتضربوا في بعض. لحد 1000 رابط.',
    patCount: (n) => `${n} رابط`, patFirst: 'أول واحد', patLast: 'آخر واحد', patNone: 'اكتب رابط فيه مدى بين قوسين، زي file[01-10].jpg.', patTooMany: 'روابط كتير أوي: الحد 1000.', patBad: (e) => `النمط ده مش شغّال: ${e}`,
    startAt: 'شغّل الطابور الساعة', daysHelp: 'الأيام اللي يشتغل فيها. لو مفيش اختيار = كل يوم.',
    days: ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'],
    speedRules: 'السرعة حسب الوقت', speedRulesHelp: 'في الساعات دي الحد ده بيحل محل حد السرعة اللي فوق (0 = من غير حد).',
    from: 'من', to: 'لـ', addRule: '+ ضيف وقت', noRules: 'مفيش أوقات: حد السرعة اللي فوق شغّال طول اليوم.', removeRule: 'شيل',
    nowLimit: (v) => `دلوقتي: ${v ? `${v} KB/s` : 'من غير حد'}`,
    gaming: 'وضع الألعاب', gamingOn: 'لما لعبة أو برنامج شاشة كاملة يكون قدامك', gamingLimit: 'هدّي التحميل لـ', gamingPause: 'وقّف التحميل لحد ما تقفل',
    gamingActive: 'فيه لعبة شغّالة دلوقتي: وضع الألعاب شغّال.', gamingIdle: 'مفيش لعبة دلوقتي.',
    safety: 'بعد التحميل', scanAfter: 'افحص كل ملف يخلص بـ Windows Defender', scanHelp: 'الملف اللي فيه فيروس Defender بيحجزه، والقايمة بتقول كده.',
    extractIn: 'فك الملفات المضغوطة (zip و rar و 7z) لوحدها، في:', extractDelete: 'امسح الملف المضغوط بعد ما يتفك',
    sounds: 'الأصوات', soundDone: 'تحميل خلص', soundFailed: 'تحميل فشل', soundQueue: 'الطابور خلص',
    mk: { have: 'عندك قبل كده', inList: 'متكرر في القايمة', archiveOk: 'المضغوط سليم', archiveBad: 'بايظ', archiveRun: 'بيتختبر', archiveWait: 'الاختبار مستني', moveErr: 'النقل فشل', verifyOk: 'سليم', verifyBad: 'مختلف', verifyRun: 'بيتشيك', scanClean: 'نضيف', scanInfected: 'فيروس', scanRun: 'بيتفحص', expired: 'الرابط انتهى', extracted: 'اتفك' },
    mkTitle: { archiveOk: 'كل ملف جوه المضغوط اتقرا من غير غلط', archiveRun: 'بيقرا المضغوط على أقل أولوية', archiveWait: 'مستني اللعبة أو التحميل التاني على نفس الهارد يخلص', verifyOk: 'الملف مطابق لكود SHA-256 / MD5 بتاعه 100%', verifyBad: 'مختلف عن الكود — الملف بايظ أو متلاعب فيه', scanClean: 'Windows Defender: نضيف', scanInfected: 'Windows Defender لقى فيروس وحجزه', expired: 'رابط الموقع انتهى: افتح شباك التحميل والصق رابط جديد' },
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

// $ (getElementById) comes from app.js, loaded first in the same window.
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
  // The window lives on hidden in the tray: nothing is asked of the helper while nobody can see it.
  if (document.hidden) return;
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
      status, pausing: Boolean(j.pausing), diskBusy: Boolean(j.diskBusy), later: j.later, stage: j.stage, folder: j.file ? dirOf(j.file) : j.out || '', file: j.file || '', category: j.category || catOf(j.title),
      order: j.order || 0, at: 0, kind: j.kind, error: j.error, url: j.url || '',
      verify: j.verify || null, scan: j.scan || null, extracted: j.extracted || null, expired: Boolean(j.expired),
      have: j.have || null, archive: j.archive || null, moving: j.moving || null, moveError: j.moveError || '',
    };
  });
  for (const h of r.history || []) {
    // A queue's report is a History entry, not a download.
    if (h.kind === 'report') continue;
    if (h.file && files.has(h.file.toLowerCase())) continue;
    list.push({ key: `h:${h.id}`, id: h.id, job: false, name: baseName(h.file) || h.title, size: h.size || 0, pct: 100, speed: 0, eta: 0, status: h.exists === false ? 'missing' : 'done', folder: dirOf(h.file), file: h.file || '', category: catOf(h.file || h.title), order: Infinity, at: h.at || 0, url: h.url || '', archive: h.archive || null, moving: h.moving || null, moveError: h.moveError || '' });
  }
  rows = list;
  draw();
}

// K11: the search box keeps the rows whose name, link or folder holds every word typed.
let search = '';
const matches = (r) => {
  if (!search) return true;
  const hay = `${r.name || ''} ${r.url || ''} ${r.folder || ''} ${r.file || ''}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
};
const visible = () => rows.filter((r) => matches(r) && inFilter(r));
const inFilter = (r) => {
  if (filter === 'all') return true;
  if (filter === 'running') return r.status === 'running';
  if (CATS.includes(filter)) return r.category === filter;
  if (filter === 'unfinished') return ACTIVE.includes(r.status);
  // A finished download whose file was deleted or moved outside the app is listed (All, its category) but not
  // counted as Finished.
  if (filter === 'finished') return r.status === 'done';
  if (filter === 'queue') return r.later && ACTIVE.includes(r.status);
  if (filter.startsWith('q:')) return r.job && ACTIVE.includes(r.status) && r.queue === filter.slice(2);
  return true;
};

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
  if (r.moving) return t('moving', Math.floor(r.moving.percent || 0), r.moving.to || '');
  if (r.status === 'missing') return t('missing');
  if (r.status === 'queued' && r.later) return `${t('st.later')} · ${qName(qObj(r.queue))}`;
  if (r.status === 'queued' && r.stage === 'retry') return t('st.retry');
  if (r.pausing || r.diskBusy) return t(r.pausing ? 'st.pausing' : 'st.diskBusy');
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

const onPage = () => $('page-downloads').classList.contains('on');
function drawSide() {
  const count = (f) => { const keep = filter; filter = f; const n = visible().length; filter = keep; return n; };
  const b = (f, label, cls = '') => el('button', { class: `sub ${cls} ${filter === f && onPage() ? 'on' : ''}`, type: 'button', onclick: () => { filter = f; go('downloads'); draw(); } }, el('span', { class: 'lbl' }, label), el('span', { class: 'n' }, String(count(f))));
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
  // Categories fold away like a download manager's tree; the choice is kept.
  const open = localStorage.getItem('catsOpen') !== '0';
  const head = el('button', { class: 'subgroup fold', type: 'button', 'aria-expanded': String(open), onclick: () => { localStorage.setItem('catsOpen', open ? '0' : '1'); drawSide(); } }, `${open ? '▾' : '▸'} ${t('catsGroup')}`);
  $('dl-side').replaceChildren(b('all', t('cats.all')), b('running', t('running')), head, ...(open ? CATS.map((c) => b(c, t(`cats.${c}`), 'deep')) : []),
    b('finished', t('finished')), b('unfinished', t('unfinished')),
    el('div', { class: 'subgroup' }, t('queuesGroup')), ...queues().map((q) => { const x = qb(q); x.classList.add('deep'); return x; }),
    el('button', { type: 'button', class: 'sub deep addq', onclick: newQueue }, t('newQueue')));
}

function drawRows() {
  const list = sorted(visible());
  $('empty').hidden = list.length > 0 && !offline;
  $('empty').textContent = offline ? t('offline') : search ? t('noMatch', search) : t('empty');
  $('rows').replaceChildren(...list.map((r) => {
    const fill = el('i', { class: r.status === 'paused' ? 'paused' : r.status === 'error' ? 'error' : r.status === 'done' ? 'done' : r.status === 'missing' ? 'paused' : '' });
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
    el('td', { class: 'name', title: r.error || r.name }, el('div', { class: 'nm' }, el('span', { class: `cat ${r.category}` }), el('b', {}, r.name), el('span', { class: 'marks' }, ...marks(r)))),
    el('td', { class: 'n' }, bytes(r.size)),
    el('td', {}, el('div', { class: 'prog' }, fill, el('span', {}, `${Math.floor(r.pct)}%`))),
    el('td', { class: 'n' }, r.speed ? `${bytes(r.speed)}/s` : '—'),
    el('td', { class: 'n' }, r.status === 'running' ? time(r.eta) : '—'),
    el('td', { class: `st-${r.status === 'queued' && r.later ? 'later' : r.status}`, title: r.error || '' }, stText(r)),
    el('td', { class: 'folder', title: r.folder }, r.folder));
    return tr;
  }));
}

const isDamaged = (r) => r.status === 'done' && (r.verify === 'bad' || Boolean(r.archive && r.archive.state === 'bad'));
// A damaged file, from its first byte; it replaces the damaged one when it is complete.
async function again(r) {
  const res = r.job ? await window.kdm.act(r.id, 'again') : await window.kdm.history(r.id, 'again');
  flash(t(res && res.status === 200 ? 'againOk' : 'againNo'));
  await refresh();
}
// Small marks after the name: checksum (K4), Defender scan (K5), extracted (K6), expired link (K7).
function marks(r) {
  const m = (cls, k, tk) => el('span', { class: `mark ${cls}`, title: tk ? t(`mkTitle.${tk}`) : t(`mk.${k}`) }, t(`mk.${k}`));
  const out = [];
  // First, so a narrow column never cuts it.
  if (isDamaged(r)) out.push(el('button', { type: 'button', class: 'mark act', onclick: (e) => { e.stopPropagation(); again(r); } }, t('again')));
  if (r.have) { const x = m('warn', r.have.state === 'list' ? 'inList' : 'have'); x.title = r.have.file || r.have.name || ''; out.push(x); }
  if (r.verify === 'ok') out.push(m('ok', 'verifyOk', 'verifyOk'));
  else if (r.verify === 'bad') out.push(m('bad', 'verifyBad', 'verifyBad'));
  else if (r.verify === 'running') out.push(m('', 'verifyRun'));
  if (r.scan === 'clean') out.push(m('ok', 'scanClean', 'scanClean'));
  else if (r.scan === 'infected') out.push(m('bad', 'scanInfected', 'scanInfected'));
  else if (r.scan === 'running') out.push(m('', 'scanRun'));
  if (r.extracted && r.extracted.ok) { const x = m('ok', 'extracted'); x.title = r.extracted.dir || ''; out.push(x); }
  if (r.expired && r.status === 'error') out.push(m('warn', 'expired', 'expired'));
  // 3.16.0: the archive test and a move to another drive.
  const a = r.archive;
  if (a && a.state === 'ok') out.push(m('ok', 'archiveOk', 'archiveOk'));
  else if (a && a.state === 'bad') { const x = m('bad', 'archiveBad'); x.textContent = a.detail ? `${t('mk.archiveBad')}: ${a.detail}` : t('mk.archiveBad'); x.title = a.detail || ''; out.push(x); }
  else if (a && a.state === 'running') out.push(m('', 'archiveRun', 'archiveRun'));
  else if (a && a.state === 'waiting') out.push(m('', 'archiveWait', 'archiveWait'));
  if (r.moveError) { const x = m('bad', 'moveErr'); x.title = r.moveError; out.push(x); }
  return out;
}

function drawBar() {
  const cq = qObj(curQ());
  $('q-toggle').textContent = `${cq.running ? t('stopQueue') : t('startQueue')}${cq.main ? '' : ` · ${qName(cq)}`}`;
  $('q-toggle').className = `btn ${cq.running ? 'stop' : 'primary'}`;
  if (document.activeElement !== $('max')) $('max').value = String(cq.maxParallel || 3);
  if (document.activeElement !== $('conns')) $('conns').value = String(queue.connections || 16);
  if (document.activeElement !== $('limit')) $('limit').value = String(queue.speedLimit || 0);
  const r = rows.find((x) => x.key === selected);
  const can = (fn) => Boolean(r && r.job && fn(r));
  $('b-resume').disabled = !can((x) => ['paused', 'error'].includes(x.status) || (x.status === 'queued' && x.later));
  $('b-pause').disabled = !can((x) => (x.status === 'running' || x.status === 'queued') && x.kind === 'file');
  $('b-delete').disabled = !r;
  $('b-refresh').disabled = !can((x) => x.kind === 'file' && ['running', 'queued', 'paused', 'error'].includes(x.status));
  const active = rows.filter((x) => x.status === 'running');
  if (Date.now() > flashUntil) $('dl-status').textContent = t('bar', { running: queue.running, waiting: queue.waiting || 0, active: active.length, speed: bytes(active.reduce((s, x) => s + (x.speed || 0), 0)), max: queue.maxParallel || 3 });
}

function draw() {
  drawHead(); drawSide(); drawRows(); drawBar(); drawLive();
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
    $('m-input').type = typeof value === 'number' ? 'number' : 'text';
    $('m-input').dir = typeof value === 'number' ? '' : 'auto';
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

// Like IDM's "Refresh download address": a fresh link for the same file, at any time; the parts are kept.
async function refreshLink(r) {
  const v = await ask(t('refreshAsk', r.name), '');
  if (v === null || !String(v).trim()) return;
  const url = String(v).trim();
  if (!/^https?:\/\/\S+$/i.test(url)) { flash(t('refreshBad')); return; }
  const res = await window.kdm.act(r.id, 'url', { url });
  const d = (res && res.data) || {};
  if (res && res.status === 200) flash(t('refreshOk'));
  else if (res && res.status === 409 && d.error === 'size') flash(t('refreshSize', d.size ? bytes(d.size) : '?', bytes(r.size || 0)));
  else flash(t('refreshFail', d.error || (res && res.status) || '?'));
  await refresh();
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
    item(t('refreshLink'), () => refreshLink(r), r.job && r.kind === 'file' && ['running', 'queued', 'paused', 'error'].includes(r.status)),
    ...(r.job && active && r.status !== 'running' ? [el('hr'), ...queues().filter((q) => !(r.later && q.id === r.queue)).map((q) => item(t('moveTo', qName(q)), () => act(r, 'queue', { queue: q.id })))] : []),
    ...(isDamaged(r) ? [item(t('again'), () => again(r))] : []),
    el('hr'),
    item(t('removeEntry'), () => remove(r)),
    item(t('moveDrive'), () => moveTo(r), Boolean(r.file && r.status === 'done' && !r.moving)),
    item(t('deleteFile'), () => deleteFile(r), Boolean(r.file && r.status === 'done')),
  );
  place(m, x, y);
}
function place(m, x, y) {
  m.hidden = false;
  const w = m.offsetWidth; const h = m.offsetHeight;
  m.style.left = `${Math.max(6, Math.min(x, window.innerWidth - w - 6))}px`;
  m.style.top = `${Math.min(y, window.innerHeight - h - 6)}px`;
}
// 3.16.0: move a finished download to another drive (copy, check the size, delete the original, with progress).
async function moveTo(r) {
  const d = await window.kdm.browse(r.folder);
  if (!d) return;
  const res = r.job ? await window.kdm.act(r.id, 'moveto', { dir: d }) : await window.kdm.history(r.id, 'move', { dir: d });
  if (!res || res.status !== 200) flash(t('moveFail', (res && res.data && res.data.error) || (res && res.status) || '?'));
  await refresh();
}
// The quiet toolbar's More menu: everything used now and then.
function moreMenu() {
  const m = $('menu');
  const r = rows.find((x) => x.key === selected);
  const movable = Boolean(r && r.job && ACTIVE.includes(r.status) && r.status !== 'running');
  const item = (label, fn, ok = true) => el('button', { type: 'button', disabled: !ok, onclick: () => { m.hidden = true; fn(); } }, label);
  m.replaceChildren(item(t('grab'), openGrab), item(t('pattern'), openPattern), el('hr'),
    item(t('import'), async () => { const n = await window.kdm.importList(true); if (n) { flash(t('imported', n)); refresh(); } }),
    item(t('export'), async () => { const n = await window.kdm.exportList(visible().map((x) => x.url).filter(Boolean)); if (n) flash(t('exported', n)); }),
    el('hr'), item(t('moveUp'), () => act(r, 'up'), movable), item(t('moveDown'), () => act(r, 'down'), movable));
  const b = $('b-more').getBoundingClientRect();
  m.hidden = false;
  place(m, L === 'ar' ? b.left : b.right - m.offsetWidth, b.bottom + 4);
}
function queueMenu(q, x, y) {
  const m = $('menu');
  const item = (label, fn, ok = true) => el('button', { type: 'button', disabled: !ok, onclick: () => { m.hidden = true; fn(); } }, label);
  m.replaceChildren(
    item(q.running ? t('stopThis') : t('startThis'), async () => { queue = await window.kdm.queue(q.running ? 'stop' : 'start', q.id) || queue; refresh(); }),
    item(t('renameQueue'), async () => { const n = await ask(t('renameAsk'), qName(q)); if (n && n.trim()) { queue = await window.kdm.queues('update', q.id, { name: n.trim() }) || queue; draw(); } }),
    item(t('deleteQueue'), async () => { if (await ask(t('confirmDeleteQueue', qName(q)))) { queue = await window.kdm.queues('delete', q.id) || queue; if (filter === `q:${q.id}`) filter = 'q:main'; refresh(); } }, !q.main),
  );
  place(m, x, y);
}
async function newQueue() {
  const n = await ask(t('newQueueAsk'), '');
  if (!n || !n.trim()) return;
  const r = await window.kdm.queues('create', '', { name: n.trim() });
  if (r && r.created) { queue = r; filter = `q:${r.created}`; drawSettings(); refresh(); }
}
document.addEventListener('click', (e) => { if (!$('menu').contains(e.target) && !$('b-more').contains(e.target)) $('menu').hidden = true; });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { $('menu').hidden = true; if (!$('modal').hidden) $('m-cancel').click(); else { $('grab').hidden = true; $('pat').hidden = true; } }
  if (e.key === 'Enter' && !$('modal').hidden) $('m-ok').click();
  // Delete removes the selected row only from the list itself, never while typing in a box.
  if (e.key === 'Delete' && onPage() && $('modal').hidden && $('grab').hidden && $('pat').hidden && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target && e.target.tagName) || '')) remove(rows.find((x) => x.key === selected));
});

/* ---------- settings: categories and scheduler ---------- */

let prefs = {};
// A short message in the status bar, kept for a few seconds before the queue line comes back.
let flashUntil = 0;
function flash(text) { flashUntil = Date.now() + 5000; $('dl-status').textContent = text; }
function drawSettings() {
  $('cats').replaceChildren(...CATS.map((c) => {
    const dir = (queue.categories || {})[c] || '';
    return el('div', { class: 'catrow' },
      el('span', {}, t(`cats.${c}`)), el('span', { class: 'path', title: dir }, dir || t('usual')),
      el('button', { class: 'btn', type: 'button', onclick: async () => { const d = await window.kdm.browse(dir); if (d) { queue = await window.kdm.config({ categories: { [c]: d } }) || queue; drawSettings(); } } }, t('change')),
      el('button', { class: 'btn', type: 'button', disabled: !dir, onclick: async () => { queue = await window.kdm.config({ categories: { [c]: '' } }) || queue; drawSettings(); } }, t('clear')));
  }));
  // The scheduler acts on the queue picked beside its title.
  const qsel = $('s-queue');
  if (document.activeElement !== qsel) { const keep = qsel.value || curQ(); qsel.replaceChildren(...queues().map((q) => el('option', { value: q.id }, qName(q)))); qsel.value = queues().some((q) => q.id === keep) ? keep : 'main'; }
  const sq = qObj(qsel.value || 'main'); const sch = sq.schedule || {};
  $('s-title').textContent = t('scheduler');
  if (document.activeElement !== $('s-on')) $('s-on').checked = Boolean(sch.on);
  if (document.activeElement !== $('s-time')) $('s-time').value = sch.time || '02:00';
  if (document.activeElement !== $('s-after')) {
    $('s-after').replaceChildren(...['nothing', 'sleep', 'shutdown'].map((a) => el('option', { value: a }, t(`after.${a}`))));
    $('s-after').value = sch.after || 'nothing';
  }
  // K3: the weekdays this queue starts on (0 = Sunday; none = every day).
  const days = Array.isArray(sch.days) ? sch.days : [];
  $('s-days').replaceChildren(...t('days').map((name, d) => {
    const box = el('input', { type: 'checkbox', checked: days.includes(d), onchange: (e) => {
      const next = e.target.checked ? [...new Set([...days, d])].sort() : days.filter((x) => x !== d);
      setSched({ days: next });
    } });
    return el('label', { class: days.includes(d) ? 'on' : '', title: name }, box, name);
  }));
  drawRules();
  // K10 gaming mode, K5 scan, K6 extract (queue-wide settings in the helper).
  const g = queue.gaming || {};
  $('g-on').checked = Boolean(g.on);
  $('g-limit-r').checked = !g.pause; $('g-pause-r').checked = Boolean(g.pause);
  if (document.activeElement !== $('g-limit')) $('g-limit').value = String(g.limit == null ? 200 : g.limit);
  for (const n of [$('g-limit-r'), $('g-pause-r'), $('g-limit')]) n.disabled = !g.on;
  $('scan-after').checked = queue.scanAfter !== false;
  // The helper also knows "archives" as another name for the compressed category: both are kept in step.
  const x = queue.extract || {}; const xc = x.cats || {};
  $('x-cats').replaceChildren(...CATS.map((c) => el('label', { class: 'check' },
    el('input', { type: 'checkbox', checked: Boolean(xc[c] || (c === 'compressed' && xc.archives)), onchange: (e) => setExtract({ cats: { ...xc, [c]: e.target.checked, ...(c === 'compressed' ? { archives: e.target.checked } : {}) } }) }), t(`cats.${c}`))));
  $('x-delete').checked = Boolean(x.deleteAfter);
  // K2 sounds (app settings).
  const snd = prefs.sounds || {};
  $('snd-done').checked = snd.done !== false; $('snd-failed').checked = snd.failed !== false; $('snd-queue').checked = snd.queueDone !== false;
  $('p-notify').checked = prefs.notifyDone !== false;
  $('p-done-dialog').checked = prefs.doneDialog !== false;
  $('p-dropbox').checked = Boolean(prefs.dropBox);
  $('a-test').checked = queue.archiveTest !== false;
  if (document.activeElement !== $('p-proxy')) $('p-proxy').value = queue.proxy || '';
  drawLive();
}

async function setSched(patch) { queue = await window.kdm.queues('update', $('s-queue').value || 'main', { schedule: patch }) || queue; drawSettings(); }
async function setConfig(patch) { const r = await window.kdm.config(patch); if (r && !r.error) queue = r; drawSettings(); }
function setExtract(patch) { const x = queue.extract || {}; return setConfig({ extract: { cats: { ...(x.cats || {}) }, deleteAfter: Boolean(x.deleteAfter), ...patch } }); }
function setGaming(patch) { const g = queue.gaming || {}; return setConfig({ gaming: { on: Boolean(g.on), limit: g.limit == null ? 200 : g.limit, pause: Boolean(g.pause), ...patch } }); }
async function setSounds(patch) { const p = await window.kdm.prefs({ sounds: { ...(prefs.sounds || {}), ...patch } }); if (p) prefs = p; drawSettings(); }

// K9: speed by time of day. Each rule: from, to (HH:MM, may pass midnight), limit in KB/s (0 = none).
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// 24-hour times typed loosely: 9 -> 09:00, 930 -> 09:30, 9.30 -> 09:30; anything else is kept for the user to fix.
const hm = (v) => {
  const m = /^(\d{1,2})(?:[:.\s]?(\d{2}))?$/.exec(String(v).trim());
  if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return String(v).trim();
  return `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
};
let rulesDraft = null; // the rules being edited, until saved
function drawRules() {
  if ($('rules').contains(document.activeElement)) return;
  const rules = rulesDraft || (Array.isArray(queue.speedRules) ? queue.speedRules : []);
  if (!rules.length) { $('rules').replaceChildren(el('div', { class: 'none' }, t('noRules'))); return; }
  $('rules').replaceChildren(...rules.map((r, i) => {
    const upd = (k, v) => { const next = rules.map((x) => ({ ...x })); next[i][k] = v; saveRules(next); };
    return el('div', { class: 'rule' },
      el('span', { class: 'u' }, t('from')),
      el('input', { type: 'text', class: 'num hm', dir: 'ltr', maxlength: '5', placeholder: 'HH:MM', value: r.from || '09:00', onchange: (e) => { e.target.value = hm(e.target.value); e.target.classList.toggle('bad', !HHMM.test(e.target.value)); upd('from', e.target.value); } }),
      el('span', { class: 'u' }, t('to')),
      el('input', { type: 'text', class: 'num hm', dir: 'ltr', maxlength: '5', placeholder: 'HH:MM', value: r.to || '17:00', onchange: (e) => { e.target.value = hm(e.target.value); e.target.classList.toggle('bad', !HHMM.test(e.target.value)); upd('to', e.target.value); } }),
      el('span', { class: 'kb' }, el('input', { type: 'number', min: '0', step: '50', class: 'num', value: String(r.limit || 0), title: 'KB/s', onchange: (e) => upd('limit', Math.max(0, Math.floor(Number(e.target.value) || 0))) })),
      el('button', { class: 'btn x', type: 'button', title: t('removeRule'), onclick: () => saveRules(rules.filter((_, j) => j !== i)) }, '×'));
  }));
}
async function saveRules(next) {
  rulesDraft = next;
  // An unfinished time stays in the editor; only complete rules go to the helper.
  if (next.every((r) => HHMM.test(r.from || '') && HHMM.test(r.to || ''))) {
    const r = await window.kdm.config({ speedRules: next.map((x) => ({ from: x.from, to: x.to, limit: x.limit || 0, days: Array.isArray(x.days) ? x.days : [] })) });
    if (r && !r.error) { queue = r; rulesDraft = null; }
  }
  drawRules(); drawLive();
}
// What changes by itself (the limit in force now, a game running) is redrawn with the list every second.
function drawLive() {
  const eff = queue.effectiveLimit;
  $('rule-now').textContent = eff == null ? '' : t('nowLimit', eff);
  const g = queue.gaming || {};
  $('g-state').textContent = g.on ? (queue.gamingActive ? t('gamingActive') : t('gamingIdle')) : '';
  $('g-state').className = `small tight ${queue.gamingActive ? 'st-later' : 'muted'}`;
}

/* ---------- K1 grab from a site, K8 batch pattern ---------- */

const TYPES = {
  video: 'mp4 mkv avi mov wmv flv webm m4v ts mpg mpeg 3gp', music: 'mp3 m4a aac flac wav ogg opus wma',
  images: 'jpg jpeg png gif webp bmp tif tiff svg heic', programs: 'exe msi apk dmg',
  compressed: 'zip rar 7z tar gz tgz bz2 xz iso', documents: 'pdf doc docx xls xlsx ppt pptx txt csv epub',
};
const typesOn = new Set();
// kdm.grab / batch / pattern answer like the helper's api(): { status, data }. 200 gives the data; status 0 (the
// helper is not answering) gives null; anything else gives { error }.
const unwrap = (r) => {
  if (!r || typeof r.status !== 'number' || !('data' in r)) return r || null;
  if (r.status === 0) return null;
  return r.status === 200 ? (r.data || {}) : { error: (r.data && r.data.error) || `HTTP ${r.status}` };
};
const okUrl = (u) => /^https?:\/\/[^\s/]+\S*$/i.test(u);
function queueOptions(sel) {
  const keep = sel.value || curQ();
  sel.replaceChildren(...queues().map((q) => el('option', { value: q.id }, qName(q))));
  sel.value = queues().some((q) => q.id === keep) ? keep : 'main';
}
let grabbed = [];
function openGrab() {
  $('g-depth').replaceChildren(...[0, 1, 2, 3].map((n) => el('option', { value: String(n) }, t('depthN', n))));
  if (!$('g-depth').dataset.set) { $('g-depth').value = '1'; $('g-depth').dataset.set = '1'; } else $('g-depth').value = $('g-depth').dataset.v || '1';
  drawTypes();
  queueOptions($('g-queue'));
  $('grab').hidden = false;
  $('g-url').focus();
}
function drawTypes() {
  $('g-types').replaceChildren(...Object.keys(TYPES).map((k) => el('label', { class: typesOn.has(k) ? 'on' : '', title: TYPES[k] },
    el('input', { type: 'checkbox', checked: typesOn.has(k), onchange: (e) => { if (e.target.checked) typesOn.add(k); else typesOn.delete(k); drawTypes(); } }), t(`tcat.${k}`))));
  $('g-ext').placeholder = t('extPlace');
  $('g-ext').title = t('allTypes');
}
async function findLinks() {
  const url = $('g-url').value.trim();
  const note = $('g-note');
  note.className = 'muted small grow now';
  if (!okUrl(url)) { note.className = 'err small grow now'; note.textContent = t('urlBad'); return; }
  const types = [...new Set([...[...typesOn].flatMap((k) => TYPES[k].split(' ')), ...$('g-ext').value.toLowerCase().split(/[\s,;.]+/).filter((x) => /^[a-z0-9]{1,6}$/.test(x))])];
  const body = { url, depth: Number($('g-depth').value) || 0, types, sameDomain: $('g-same').checked, maxFiles: Math.max(1, Math.min(1000, Math.floor(Number($('g-max').value) || 200))) };
  $('g-depth').dataset.v = $('g-depth').value;
  note.textContent = t('finding');
  $('g-find').disabled = true; $('g-add').disabled = true;
  const r = unwrap(await window.kdm.grab(body));
  $('g-find').disabled = false;
  if (!r || r.error || !Array.isArray(r.links)) { note.className = 'err small grow now'; note.textContent = !r ? t('offline') : t('grabFailed', r.error || '?'); $('g-res').hidden = true; return; }
  grabbed = r.links.map((l) => ({ ...l, on: true }));
  note.textContent = grabbed.length ? t('found', grabbed.length, r.pages || 1) : t('noLinks');
  $('g-res').hidden = !grabbed.length;
  $('grab').classList.toggle('found', grabbed.length > 0);
  drawGrabbed();
}
function drawGrabbed() {
  $('g-list').replaceChildren(...grabbed.map((l) => el('label', { title: l.url },
    el('input', { type: 'checkbox', checked: l.on, onchange: (e) => { l.on = e.target.checked; grabCount(); } }),
    el('span', { class: 'ext' }, l.ext || '?'),
    el('span', { class: 'lk' }, l.name || l.url, l.name ? el('small', {}, l.url) : null))));
  grabCount();
}
function grabCount() {
  const n = grabbed.filter((l) => l.on).length;
  $('g-count').textContent = t('chosen', n, grabbed.length);
  $('g-all').checked = n === grabbed.length; $('g-all').indeterminate = n > 0 && n < grabbed.length;
  $('g-add').disabled = !n;
}
async function addBatch(body, note, close) {
  const r = unwrap(await window.kdm.batch(body));
  if (!r || r.error || !(r.count >= 0)) { note.className = note.id === 'p-count' ? 'pcount err small' : 'err small grow now'; note.textContent = !r ? t('offline') : t('addFailed', r.error || '?'); return; }
  close();
  flash(t('added', r.count));
  refresh();
}

let patTimer = null; let patSeq = 0;
function openPattern() { queueOptions($('p-queue')); $('pat').hidden = false; $('p-pat').focus(); patPreview(); }
function patPreview() {
  clearTimeout(patTimer);
  patTimer = setTimeout(async () => {
    const p = $('p-pat').value.trim(); const box = $('p-count'); const seq = ++patSeq;
    $('p-add').disabled = true;
    if (!p || !/\[[^\]]+-[^\]]+\]/.test(p)) { box.className = 'pcount muted small'; box.textContent = t('patNone'); return; }
    const r = unwrap(await window.kdm.pattern(p));
    if (seq !== patSeq) return;
    if (!r || r.error || !(r.count > 0)) {
      box.className = 'pcount err small';
      box.textContent = !r ? t('offline') : /too many/i.test(r.error || '') ? t('patTooMany') : t('patBad', r.error || '0');
      return;
    }
    box.className = 'pcount muted small';
    box.replaceChildren(el('b', {}, t('patCount', r.count)), el('br'), `${t('patFirst')}: `, el('span', { class: 'u' }, r.first || ''), el('br'), `${t('patLast')}: `, el('span', { class: 'u' }, r.last || ''));
    $('p-add').disabled = !okUrl(r.first || p) || r.count > 1000;
  }, 250);
}

/* ---------- 3.16.0 settings: site logins, start without the window ---------- */

async function drawLogins() {
  const r = await window.kdm.logins('list');
  const list = (r && r.data && Array.isArray(r.data.logins)) ? r.data.logins : [];
  $('login-list').replaceChildren(...(list.length ? list.map((x) => el('div', { class: 'unf-row' },
    el('span', { dir: 'ltr' }, `${x.host} · ${x.user}`),
    el('button', { class: 'btn', type: 'button', onclick: async () => { await window.kdm.logins('delete', { id: x.id }); drawLogins(); } }, t('removeIt'))))
    : [el('div', { class: 'muted small' }, t('loginNone'))]));
}
async function addLogin() {
  const host = $('lg-host').value.trim(); const user = $('lg-user').value.trim(); const password = $('lg-pass').value;
  const note = $('lg-note');
  if (!host || !user || !password) { note.className = 'err small'; note.textContent = t('loginBad'); return; }
  $('lg-pass').value = '';
  const r = await window.kdm.logins('add', { host, user, password });
  if (r && r.status === 200) { note.className = 'muted small'; note.textContent = t('loginAdded', (r.data && r.data.host) || host); $('lg-host').value = ''; $('lg-user').value = ''; }
  else { note.className = 'err small'; note.textContent = t('loginFail', (r && r.data && r.data.error) || (r && r.status) || '?'); }
  drawLogins();
}
async function drawSilent() {
  const list = (await window.kdm.rules('list')) || [];
  $('silent-list').replaceChildren(...(list.length ? list.map((x, i) => el('div', { class: 'unf-row' },
    el('span', {}, t(x.type === 'host' ? 'silentHost' : 'silentExt', x.value)),
    el('button', { class: 'btn', type: 'button', onclick: async () => { await window.kdm.rules('remove', i); drawSilent(); } }, t('removeIt'))))
    : [el('div', { class: 'muted small' }, t('silentNone'))]));
}
async function setPrefs(patch) { const p = await window.kdm.prefs(patch); if (p) prefs = p; drawSettings(); }

function applyLang() {
  document.documentElement.lang = L;
  document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr';
  document.body.classList.toggle('ar', L === 'ar');
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t(n.dataset.t);
  for (const n of document.querySelectorAll('[data-title]')) n.title = t(n.dataset.title);
  $('dl-search').placeholder = t('search');
  $('lang-toggle').textContent = t('other');
  $('lang-select').value = L;
  $('lg-host').placeholder = t('loginHost'); $('lg-user').placeholder = t('loginUser'); $('lg-pass').placeholder = t('loginPass');
  if (window.I18N) window.I18N.set(L);
  if (!$('grab').hidden) { openGrab(); if (grabbed.length) drawGrabbed(); }
  drawSettings();
  draw();
  if ($('page-settings').classList.contains('on')) { drawLogins(); drawSilent(); }
}
async function setLang(l) { L = await window.kdm.lang(l); applyLang(); }

(async () => {
  const ctx = await window.kdm.init();
  if (!ctx) return;
  L = ctx.lang; queue = ctx.queue || {}; prefs = { notifyDone: ctx.notifyDone, sounds: ctx.sounds, doneDialog: ctx.doneDialog, dropBox: ctx.dropBox };
  if (!ctx.sounds) { const p = await window.kdm.prefs({}); if (p) prefs = { ...prefs, ...p }; }
  $('dl-search').addEventListener('input', (e) => { search = e.target.value.trim(); draw(); });
  $('rule-add').addEventListener('click', () => { const cur = rulesDraft || (Array.isArray(queue.speedRules) ? queue.speedRules : []); saveRules([...cur, { from: '09:00', to: '17:00', limit: 500, days: [] }]); });
  $('g-on').addEventListener('change', (e) => setGaming({ on: e.target.checked }));
  $('g-limit-r').addEventListener('change', () => setGaming({ pause: false }));
  $('g-pause-r').addEventListener('change', () => setGaming({ pause: true }));
  $('g-limit').addEventListener('change', (e) => setGaming({ limit: Math.max(0, Math.floor(Number(e.target.value) || 0)) }));
  $('scan-after').addEventListener('change', (e) => setConfig({ scanAfter: e.target.checked }));
  $('a-test').addEventListener('change', (e) => setConfig({ archiveTest: e.target.checked }));
  $('x-delete').addEventListener('change', (e) => setExtract({ deleteAfter: e.target.checked }));
  $('snd-done').addEventListener('change', (e) => setSounds({ done: e.target.checked }));
  $('snd-failed').addEventListener('change', (e) => setSounds({ failed: e.target.checked }));
  $('snd-queue').addEventListener('change', (e) => setSounds({ queueDone: e.target.checked }));
  $('p-notify').addEventListener('change', (e) => setPrefs({ notifyDone: e.target.checked }));
  $('p-done-dialog').addEventListener('change', (e) => setPrefs({ doneDialog: e.target.checked }));
  $('p-dropbox').addEventListener('change', (e) => setPrefs({ dropBox: e.target.checked }));
  $('lg-add').addEventListener('click', addLogin);
  $('lg-pass').addEventListener('keydown', (e) => { if (e.key === 'Enter') addLogin(); });
  // K1 grab from a site.
  const closeGrab = () => { $('grab').hidden = true; };
  $('g-cancel').addEventListener('click', closeGrab);
  $('g-find').addEventListener('click', findLinks);
  $('g-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findLinks(); } });
  $('g-all').addEventListener('change', (e) => { for (const l of grabbed) l.on = e.target.checked; drawGrabbed(); });
  $('g-add').addEventListener('click', () => {
    const urls = grabbed.filter((l) => l.on).map((l) => l.url);
    if (urls.length) addBatch({ urls, queue: $('g-queue').value, later: !$('g-now').checked }, $('g-note'), closeGrab);
  });
  // K8 batch pattern.
  const closePat = () => { $('pat').hidden = true; };
  $('p-cancel').addEventListener('click', closePat);
  $('p-pat').addEventListener('input', patPreview);
  $('p-pat').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !$('p-add').disabled) { e.preventDefault(); $('p-add').click(); } });
  $('p-add').addEventListener('click', () => addBatch({ pattern: $('p-pat').value.trim(), queue: $('p-queue').value, later: !$('p-now').checked }, $('p-count'), closePat));
  $('p-proxy-save').addEventListener('click', async () => {
    const v = $('p-proxy').value.trim();
    const r = await window.kdm.config({ proxy: v });
    if (r && r.error) $('p-proxy-note').textContent = t('proxyBad');
    else { queue = r || queue; $('p-proxy-note').textContent = t('proxySaved'); }
  });
  // Connections for one file (IDM's "Max. connections number"): fewer is kinder to a slow line or a strict site.
  $('conns').replaceChildren(...[1, 2, 4, 8, 16].map((n) => el('option', { value: String(n) }, String(n))));
  $('conns').addEventListener('change', async (e) => { queue = await window.kdm.config({ connections: Number(e.target.value) }) || queue; refresh(); });
  $('max').replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => el('option', { value: String(n) }, String(n))));
  $('max').addEventListener('change', async (e) => { const n = Number(e.target.value); queue = (curQ() === 'main' ? await window.kdm.config({ maxParallel: n }) : await window.kdm.queues('update', curQ(), { maxParallel: n })) || queue; refresh(); });
  $('limit').addEventListener('change', async (e) => { queue = await window.kdm.config({ speedLimit: Math.max(0, Math.floor(Number(e.target.value) || 0)) }) || queue; refresh(); });
  $('q-toggle').addEventListener('click', async () => { const q = qObj(curQ()); queue = await window.kdm.queue(q.running ? 'stop' : 'start', q.id) || queue; refresh(); });
  const sel = () => rows.find((x) => x.key === selected);
  $('b-resume').addEventListener('click', () => { const r = sel(); if (r && r.status === 'queued' && r.later) act(r, 'later', { later: false }); else act(r, 'resume'); });
  $('b-pause').addEventListener('click', () => act(sel(), 'pause'));
  $('b-delete').addEventListener('click', () => remove(sel()));
  $('b-refresh').addEventListener('click', () => { const r = sel(); if (r) refreshLink(r); });
  $('b-more').addEventListener('click', () => { if ($('menu').hidden) moreMenu(); else $('menu').hidden = true; });
  $('lang-toggle').addEventListener('click', () => setLang(L === 'ar' ? 'en' : 'ar'));
  $('lang-select').addEventListener('change', (e) => setLang(e.target.value));
  window.kdm.onLang((l) => { if (l !== L) { L = l; applyLang(); } });
  $('s-queue').addEventListener('change', () => drawSettings());
  $('s-on').addEventListener('change', (e) => setSched({ on: e.target.checked }));
  $('s-time').addEventListener('change', (e) => setSched({ time: e.target.value }));
  $('s-after').addEventListener('change', (e) => setSched({ after: e.target.value }));
  // app.js calls these when its pages open.
  window.onDownloadsPage = () => { refresh(); };
  window.onSettingsPage = async () => { const q = await window.kdm.init(); if (q) { queue = q.queue || queue; prefs = { ...prefs, notifyDone: q.notifyDone, sounds: q.sounds, doneDialog: q.doneDialog, dropBox: q.dropBox }; } drawSettings(); drawLogins(); drawSilent(); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  applyLang();
  await refresh();
  setInterval(refresh, 1000);
})();
