'use strict';
// Arabic for the main window. The page and app.js are written in English; when the app is set to Arabic, every text,
// placeholder and tooltip that matches an entry below is shown in Arabic instead, also texts drawn later (a
// MutationObserver follows the page). Switching back to English puts the original texts back. The Downloads page and
// the download settings have their own two-language strings (downloads.js), so they are not listed here. File names,
// links and folders never match an entry, so they are never touched.

(() => {
  const AR = {
    // sidebar and pages
    'Downloads': 'التحميلات', 'Tools': 'أدوات', 'Links': 'روابط', 'Browser': 'المتصفح', 'Images': 'صور', 'Footage': 'فيديوهات',
    'History': 'السجل', 'Settings': 'الإعدادات', 'Helper': 'المساعد', 'Developed by': 'تطوير', 'Kareem Downloader Tool': 'أداة كريم للتحميل',
    'Paste': 'الصق', 'Download': 'حمّل', 'Paste from clipboard': 'الصق من الحافظة',
    'Paste a link (a video page or a file) and press Enter': 'الصق رابط (صفحة فيديو أو ملف) واضغط Enter',
    // links page
    'Download a list of links': 'حمّل قايمة روابط', 'Every link downloads with the same settings. Links from any supported site work.': 'كل رابط بيتحمّل بنفس الإعدادات. روابط أي موقع مدعوم شغّالة.',
    'Download all': 'حمّل الكل', 'Paste links here, one per line': 'الصق الروابط هنا، كل رابط في سطر',
    // browser page
    'Download this page': 'حمّل الصفحة دي', 'Sign in to sites here once. Downloads and Claude then use these logins.': 'سجّل دخولك في المواقع هنا مرة واحدة، والتحميلات وClaude هيستخدموا الدخول ده.',
    'Sign out of everything': 'اخرج من كل المواقع', 'Back': 'رجوع', 'Forward': 'قدام', 'Reload': 'تحديث', 'Search or paste a link': 'دوّر أو الصق رابط',
    'Download the video on this page': 'حمّل الفيديو اللي في الصفحة دي', 'Open in your normal browser': 'افتحها في المتصفح العادي',
    'Signed out of every site in the built-in browser.': 'خرجت من كل المواقع في المتصفح الداخلي.',
    // images and footage
    'Any shape': 'أي شكل', 'Landscape': 'عرضي', 'Portrait': 'طولي', 'Square': 'مربع', 'Search': 'دوّر', 'Select all': 'اختار الكل', 'Select none': 'ولا واحد',
    'Small (~1000px)': 'صغير (~1000px)', 'Medium (~1900px)': 'متوسط (~1900px)', 'Large (~3800px)': 'كبير (~3800px)', 'Original': 'الأصلي',
    'Download selected': 'حمّل المختار', 'Load more': 'هات كمان', 'Any length': 'أي طول', 'Up to 10 s': 'لحد 10 ث', '10 to 30 s': 'من 10 لـ 30 ث', 'Over 30 s': 'أكتر من 30 ث',
    'Best available': 'أحسن جودة موجودة',
    // 3.17: the Footage page's download choices
    'search not available': 'البحث مش متاح',
    'Stock sites searched as typed.': 'مواقع الصور والفيديو المجانية اتدوّر فيها بالكلام زي ما اتكتب.', 'Search as typed': 'دوّر بالكلام زي ما اتكتب', 'Search them in English': 'دوّر فيهم بالإنجليزي',
    'Nothing came back. See the note above.': 'مفيش حاجة رجعت. شوف الملاحظة فوق.',
    'Try again': 'جرّب تاني',
    'Type': 'النوع', 'Quality': 'الجودة', 'Subtitles': 'الترجمة', 'Cut': 'القص', 'Video': 'فيديو', 'MP3 audio only': 'صوت MP3 بس', 'Video and MP3': 'فيديو و MP3',
    'No subtitles': 'من غير ترجمة', 'SRT file beside it': 'ملف SRT جنبه', 'Burned into the picture': 'محروقة على الصورة',
    'No translation': 'من غير ترجمة لغة تانية', 'Translate to Arabic': 'ترجمها للعربي', 'Translate to English': 'ترجمها للإنجليزي', 'Translate subtitles to': 'ترجم الترجمة لـ',
    'Whole video': 'الفيديو كله', 'The first part': 'أول جزء', 'The last part': 'آخر جزء', 'From the middle': 'من النص', 'Trim the start and end': 'شيل من الأول والآخر', 'Exact from–to': 'من - لحد بالظبط',
    'seconds': 'ثانية', 'Seconds': 'ثواني', 's from the start,': 'ث من الأول،', 's from the end': 'ث من الآخر', 'From': 'من', 'to': 'لحد',
    'For the selected video': 'للفيديو المختار', 'Select videos, then choose what to download': 'اختار الفيديوهات، وبعدين اختار هتنزّل إيه', 'Settings for this video': 'إعدادات الفيديو ده', 'This video has its own settings': 'الفيديو ده ليه إعدادات خاصة', 'Own settings': 'إعدادات خاصة',
    'Use the settings above the grid': 'استخدم الإعدادات اللي فوق', 'Cancel': 'إلغاء', 'Save': 'حفظ',
    'Subtitles are made on this PC from the speech; a clip without speech is downloaded without them. A video shorter than the cut comes whole.': 'الترجمة بتتعمل على الجهاز ده من الكلام؛ الفيديو اللي مفيهوش كلام بينزل من غيرها. والفيديو الأقصر من القص بينزل كامل.', 'Describe the photo, e.g. girl with blue eyes': 'اوصف الصورة، زي: girl with blue eyes', 'Describe the clip, e.g. olive harvest drone': 'اوصف الفيديو، زي: olive harvest drone',
    'Reference only: no licence comes with these, never publish them': 'مرجع بس: مفيش ترخيص معاها، ما تنشرهاش أبدًا',
    'This source needs the K Downloader app running.': 'المصدر ده محتاج برنامج K Downloader يكون شغّال.', 'Open source page': 'افتح صفحة المصدر', 'No more results.': 'مفيش نتايج تانية.',
    'Nothing found. Try other words or turn on more sources.': 'مالقيناش حاجة. جرّب كلام تاني أو شغّل مصادر أكتر.',
    "Reference only: other people's videos, for inspiration, never publish them": 'مرجع بس: فيديوهات ناس تانية للإلهام، ما تنشرهاش أبدًا',
    'Free to use, also commercially': 'مجاني حتى للاستخدام التجاري', 'Needs the K Downloader app running': 'محتاج برنامج K Downloader يكون شغّال', 'Nothing found. Try other words.': 'مالقيناش حاجة. جرّب كلام تاني.',
    // history
    'Search by name, link or folder': 'دوّر بالاسم أو الرابط أو الفولدر', 'No results.': 'مفيش نتايج.', 'No downloads yet.': 'لسه مفيش تحميلات.', 'File deleted': 'الملف اتمسح', 'Show': 'اظهر', 'Remove': 'شيل',
    // setup
    'Welcome to K Downloader': 'أهلًا بيك في K Downloader',
    'Three short steps and everything works by itself from then on. You can come back here any time from Settings.': 'تلات خطوات قصيرة وبعدها كل حاجة بتشتغل لوحدها. تقدر ترجع هنا في أي وقت من الإعدادات.',
    'Browser button and download manager': 'زرار المتصفح ومدير التحميل',
    "Open your browser's extensions page, turn on Developer mode (top right), press Load unpacked and paste the folder path (it is already copied to your clipboard). The extension connects by itself.": 'افتح صفحة الإضافات في المتصفح، شغّل Developer mode (فوق على اليمين)، دوس Load unpacked والصق مسار الفولدر (اتنسخ خلاص في الحافظة). الإضافة بتتوصل لوحدها.',
    'Open Chrome extensions': 'افتح إضافات Chrome', 'Open Edge extensions': 'افتح إضافات Edge', 'Copy folder path': 'انسخ مسار الفولدر', 'Checking...': 'بيشيك...',
    'Where files go': 'الملفات بتروح فين', 'Change folder': 'غيّر الفولدر', 'Done': 'خلاص', 'Developed by Kareem Waheed · linkedin.com/in/kareemtokka': 'تطوير كريم وحيد · linkedin.com/in/kareemtokka',
    'Claude Code: registered. Restart Claude Code once and ask it to download something.': 'Claude Code: متسجّل. اقفل Claude Code وافتحه مرة واطلب منه يحمّل حاجة.',
    'Claude Code found but not registered; press Register again in Settings.': 'Claude Code موجود بس مش متسجّل؛ دوس سجّل تاني في الإعدادات.',
    'Claude desktop app: registered. Restart it once.': 'برنامج Claude للكمبيوتر: متسجّل. اقفله وافتحه مرة.', 'Claude desktop app found but not registered.': 'برنامج Claude للكمبيوتر موجود بس مش متسجّل.',
    'Claude is not installed on this PC yet. Nothing to do: K Downloader registers itself the moment Claude is installed and the app starts.': 'Claude لسه مش متسطّب على الجهاز ده. مش محتاج تعمل حاجة: K Downloader بيسجّل نفسه أول ما Claude يتسطّب والبرنامج يشتغل.',
    'Could not check.': 'ما عرفناش نشيك.', 'Chrome opened on its extensions page; the folder path is in your clipboard.': 'Chrome اتفتح على صفحة الإضافات، ومسار الفولدر في الحافظة.',
    'Chrome was not found on this PC.': 'Chrome مش موجود على الجهاز ده.', 'Edge opened on its extensions page; the folder path is in your clipboard.': 'Edge اتفتح على صفحة الإضافات، ومسار الفولدر في الحافظة.',
    'Edge was not found on this PC.': 'Edge مش موجود على الجهاز ده.', 'Folder path copied and the folder opened.': 'مسار الفولدر اتنسخ والفولدر اتفتح.',
    // settings (app part)
    'Downloads folder': 'فولدر التحميلات', 'Open': 'افتح', 'Change': 'غيّر', 'Projects folder': 'فولدر المشاريع', 'Off': 'اقفل',
    'Optional. A folder of project folders; pick a project below and downloads land inside it (01 Brief, 02 References, 03 Footage, 04 Photos, 05 Exports) instead of Downloads.': 'اختياري. فولدر فيه فولدرات المشاريع؛ اختار مشروع تحت والتحميلات تنزل جواه (01 Brief، 02 References، 03 Footage، 04 Photos، 05 Exports) بدل التحميلات.',
    'Optional. A folder of project folders; pick a project and downloads land inside it (01 Brief, 02 References, 03 Footage, 04 Photos, 05 Exports) instead of Downloads.': 'اختياري. فولدر فيه فولدرات المشاريع؛ اختار مشروع والتحميلات تنزل جواه (01 Brief، 02 References، 03 Footage، 04 Photos، 05 Exports) بدل التحميلات.',
    'Downloads folder (no project)': 'فولدر التحميلات (من غير مشروع)', 'Pick a project to aim downloads at it, or leave Downloads.': 'اختار مشروع عشان التحميلات تروحله، أو سيبها على التحميلات.', 'Not set': 'مش متحدد',
    'Start with Windows': 'اشتغل مع الويندوز', 'Runs quietly in the tray at sign-in, so the browser button and Claude Code always work.': 'بيشتغل في الخلفية جنب الساعة أول ما تدخل الويندوز، عشان زرار المتصفح وClaude Code يشتغلوا على طول.',
    'Ask where to save each download': 'اسأل فين يتحفظ كل تحميل',
    'Like a download manager: a Save-as window for every file or video you start from the browser, showing its size and how much space each drive has. Claude and playlist downloads go straight to their folder.': 'زي مدير التحميل: شباك "احفظ في" لكل ملف أو فيديو بتبدأه من المتصفح، بيوريك حجمه والمساحة الفاضية في كل هارد. تحميلات Claude والقوايم بتروح على فولدرها على طول.',
    'Offer copied download links': 'اعرض الروابط المنسوخة للتحميل',
    'When you copy a link to a file (.rar, .zip, .exe, .iso, .mp4…), a file-host page or a video page, a small popup in the corner asks whether to download it. It never takes the focus, closes by itself, and never asks twice about the same link.': 'لما تنسخ رابط ملف (.rar أو .zip أو .exe أو .iso أو .mp4…) أو صفحة موقع رفع أو صفحة فيديو، شباك صغير في الركن بيسألك تحمّله ولا لأ. عمره ما بياخد التركيز، وبيقفل لوحده، وما بيسألش مرتين على نفس الرابط.',
    'Files that are still downloading': 'الملفات اللي لسه بتتحمّل',
    'Next to the file (recommended): written into a hidden .kd-partial folder on the drive you save to, so C: never fills up behind your back and nothing is copied at the end. Cache folder: the old way.': 'جنب الملف (أحسن): بتتكتب في فولدر مخفي .kd-partial على نفس الهارد اللي بتحفظ عليه، فـ C: عمره ما يتملي من وراك ومفيش نسخ في الآخر. فولدر الكاش: الطريقة القديمة.',
    'Next to the file': 'جنب الملف', 'In the cache folder': 'في فولدر الكاش', 'Cache folder': 'فولدر الكاش', 'Default': 'الافتراضي',
    'Speech models, the GPU engine and, if you chose so above, files that are still downloading. Move it to a bigger drive if you like; the helper restarts.': 'موديلات الكلام، ومحرك كارت الشاشة، ولو اخترت كده فوق، الملفات اللي لسه بتتحمّل. انقله لهارد أكبر لو تحب؛ المساعد هيعيد تشغيل نفسه.',
    'Unfinished downloads': 'تحميلات ما خلصتش', 'Downloads that stopped before the end (no space, connection lost, closed). Resume continues from where it stopped; Delete frees the space at once.': 'تحميلات وقفت قبل ما تخلص (مفيش مساحة، النت فصل، اتقفلت). كمّل بيكمّل من مكان ما وقف؛ امسح بيفضّي المساحة على طول.',
    'Delete after': 'امسح بعد', '1 day': 'يوم', '3 days': '3 أيام', '7 days': '7 أيام', '30 days': '30 يوم', 'Never': 'أبدًا',
    'Nothing unfinished. A download that stops before the end (no space, connection lost) shows up here to resume or delete.': 'مفيش حاجة ما خلصتش. أي تحميل يقف قبل ما يخلص (مفيش مساحة، النت فصل) بيظهر هنا تكمّله أو تمسحه.',
    'Resume': 'كمّل', 'Could not resume': 'ما عرفش يكمّل', 'Delete': 'امسح',
    'Free space': 'المساحة الفاضية', 'Checking the drives...': 'بيشيك على الهاردات...', 'The helper is not answering.': 'المساعد مش بيرد.',
    'Source health': 'حالة المصادر', 'Every search site is tried once a day with a fixed phrase. A site that used to answer and now gives nothing is marked broken.': 'كل موقع بحث بيتجرّب مرة في اليوم بنفس الجملة. الموقع اللي كان بيرد ودلوقتي مش بيدي حاجة بيتعلّم عليه إنه بايظ.',
    'Check now': 'شيك دلوقتي', 'Checking every source now, this takes a minute or two...': 'بيشيك على كل المصادر دلوقتي، ده بياخد دقيقة أو اتنين...',
    'Chrome extension': 'إضافة Chrome',
    "The Download button on YouTube, Facebook, Instagram and more, plus a download manager for every file you save in Chrome. Open chrome://extensions, turn on Developer mode, press Load unpacked and pick this folder. Then click the K icon in Chrome and press Connect. After an update, press the reload arrow on the extension's card.": 'زرار التحميل على يوتيوب وفيسبوك وإنستجرام وغيرهم، ومدير تحميل لكل ملف بتحفظه في Chrome. افتح chrome://extensions، شغّل Developer mode، دوس Load unpacked واختار الفولدر ده. بعدها دوس على أيقونة K في Chrome ودوس Connect. بعد أي تحديث، دوس سهم إعادة التحميل على كارت الإضافة.',
    'Open folder': 'افتح الفولدر', 'Userscript (optional)': 'سكريبت المتصفح (اختياري)', 'The same Download button for browsers without the extension, through OrangeMonkey or Tampermonkey.': 'نفس زرار التحميل للمتصفحات اللي من غير الإضافة، عن طريق OrangeMonkey أو Tampermonkey.',
    'Install script': 'سطّب السكريبت', 'Claude': 'Claude',
    'Registered automatically in Claude Code and the Claude desktop app every time K Downloader starts. Restart Claude once after installing.': 'بيتسجّل لوحده في Claude Code وبرنامج Claude للكمبيوتر كل مرة K Downloader يشتغل. اقفل Claude وافتحه مرة بعد التسطيب.',
    'Register again': 'سجّل تاني', 'Setup guide': 'دليل التجهيز', 'Registered. Restart Claude Code once, then ask it to download something.': 'اتسجّل. اقفل Claude Code وافتحه مرة، وبعدين اطلب منه يحمّل حاجة.',
    'Image sources': 'مصادر الصور',
    "No keys needed: the app reads each site's own search page in a hidden browser window. Green sources (Pexels, Pixabay, Unsplash) are free to use; Openverse and Wikimedia show the licence per photo; the grey sources (Google, Bing, Yandex, Pinterest) are reference only and must never be published; paid stock sites are left out on purpose. Sign in to Pinterest or Google on the Browser page to get their full results. A site that asks to check you are human opens a window once.": 'مش محتاج مفاتيح: البرنامج بيقرا صفحة البحث بتاعة كل موقع في شباك متصفح مخفي. المصادر الخضرا (Pexels وPixabay وUnsplash) مجانية؛ Openverse وWikimedia بيوروا ترخيص كل صورة؛ والرمادي (Google وBing وYandex وPinterest) مرجع بس وممنوع تتنشر أبدًا؛ ومواقع الصور المدفوعة متشالة قصد. سجّل دخولك في Pinterest أو Google من صفحة المتصفح عشان تاخد نتايجهم كلها. الموقع اللي يطلب يتأكد إنك إنسان بيفتح شباك مرة.',
    'Pairing code': 'كود الربط', 'Only needed if the browser script asks for it.': 'مش محتاجه غير لو سكريبت المتصفح طلبه.', 'Copy': 'انسخ',
    'App updates': 'تحديثات البرنامج',
    "Point this at the team's shared folder (or a web address) that holds the newest Setup file and latest.json. The app checks every 6 hours and installs quietly at sign-in.": 'حط هنا فولدر الفريق المشترك (أو عنوان ويب) اللي فيه أحدث ملف تسطيب وlatest.json. البرنامج بيشيك كل 6 ساعات وبيتسطّب في هدوء أول ما تدخل الويندوز.',
    'Install update': 'سطّب التحديث', 'Save': 'احفظ', 'Install updates automatically at sign-in': 'سطّب التحديثات لوحدها أول ما تدخل الويندوز',
    'GPU speech engine': 'محرك الكلام على كارت الشاشة', 'Checking the graphics card...': 'بيشيك على كارت الشاشة...', 'Install (650 MB)': 'سطّب (650 ميجا)',
    'No NVIDIA card found. Subtitles are made on the processor.': 'مفيش كارت NVIDIA. الترجمة بتتعمل على البروسيسور.', 'Downloading the GPU engine, see the Downloads list.': 'بيحمّل محرك كارت الشاشة، شوف قايمة التحميلات.',
    'Helper offline.': 'المساعد مش شغّال.', 'Helper offline': 'المساعد مش شغّال',
    'Download engine': 'محرك التحميل', 'Updates itself once a day.': 'بيحدّث نفسه مرة في اليوم.', 'Update now': 'حدّث دلوقتي', 'Updating...': 'بيحدّث...', 'Up to date.': 'محدّث.', 'Update failed.': 'التحديث فشل.',
    'Data folder': 'فولدر البيانات',
    // download page: qualities and options
    'MP3 High quality': 'MP3 جودة عالية', 'MP3 Smaller file': 'MP3 ملف أصغر', 'Original quality when possible': 'الجودة الأصلية لو ينفع', 'WAV for editing': 'WAV للمونتاج', 'Large file': 'ملف كبير',
    'Fastest, no conversion': 'الأسرع، من غير تحويل', 'Small, opens everywhere': 'صغير، بيفتح في أي حتة', 'Smoothest timeline, very large': 'أنعم تايم لاين، كبير جدًا', 'Smooth timeline, very large': 'تايم لاين ناعم، كبير جدًا',
    'Video up to 4K': 'فيديو لحد 4K', 'Video up to 2K': 'فيديو لحد 2K', 'Video 1080p': 'فيديو 1080p', 'Video 720p': 'فيديو 720p', 'Video 480p': 'فيديو 480p',
    'Audio MP3 320': 'صوت MP3 320', 'Audio MP3 192': 'صوت MP3 192', 'Audio M4A': 'صوت M4A', 'Audio WAV': 'صوت WAV',
    'This site or link is not supported.': 'الموقع أو الرابط ده مش مدعوم.', "This video is DRM protected and can't be downloaded.": 'الفيديو ده محمي بـ DRM ومينفعش يتحمّل.',
    'This video needs a login. See the cookies.txt section in the README.': 'الفيديو ده محتاج تسجيل دخول. شوف جزء cookies.txt في README.', 'The site refused the download (HTTP 403).': 'الموقع رفض التحميل (HTTP 403).',
    'This video is unavailable or was removed.': 'الفيديو ده مش متاح أو اتشال.', 'Not enough disk space.': 'مفيش مساحة كفاية على الهارد.', 'Connection problem. Try again.': 'مشكلة في الاتصال. جرّب تاني.',
    'The site changed how it works. Press Update now in Settings, then try again.': 'الموقع غيّر طريقة شغله. دوس حدّث دلوقتي في الإعدادات وبعدين جرّب تاني.',
    'No subtitles in this language for this part of the video.': 'مفيش ترجمة باللغة دي للجزء ده من الفيديو.', 'The site is limiting requests. Wait a while and try again.': 'الموقع بيحدّد الطلبات. استنى شوية وجرّب تاني.',
    'The helper is not running. It restarts by itself; if this stays, restart K Downloader.': 'المساعد مش شغّال. هيشتغل تاني لوحده؛ لو فضل كده، اقفل K Downloader وافتحه.', 'Something unexpected went wrong.': 'حصلت حاجة غلط مش متوقعة.',
    'Editing format': 'صيغة المونتاج', 'Edit format': 'صيغة المونتاج', 'Write the time like 1:30 or 90.': 'اكتب الوقت زي 1:30 أو 90.', 'The end must be after the start.': 'النهاية لازم تكون بعد البداية.',
    'The start is after the end of the video.': 'البداية بعد آخر الفيديو.', 'Cut start': 'بداية القص', 'Cut end': 'نهاية القص', 'Selected': 'المختار', 'From': 'من', 'To': 'لـ', 'Cut a part': 'قص جزء', 'Video or audio': 'فيديو أو صوت',
    'Inside the file (can be turned off)': 'جوه الملف (تقدر تقفلها)', 'Burned into the picture': 'محروقة في الصورة', 'No subtitles': 'من غير ترجمة', 'AI subtitles, made on this PC': 'ترجمة بالذكاء الاصطناعي، بتتعمل على الجهاز ده',
    'Arabic': 'عربي', 'English': 'English', 'Detect language': 'اعرف اللغة لوحدك', 'No translation': 'من غير ترجمة', 'Translate to English': 'ترجم للإنجليزي', 'Translate to Arabic': 'ترجم للعربي',
    '✓ Downloaded': '✓ اتحمّل', 'Getting available qualities...': 'بيجيب الجودات المتاحة...', 'Downloading it as a file. It is in the list below.': 'بيتحمّل كملف. هتلاقيه في القايمة تحت.',
    'Try again': 'جرّب تاني', 'Download as a file instead': 'حمّله كملف بدل كده', 'Show file': 'اظهر الملف', 'Download again': 'حمّل تاني', 'Cancel': 'إلغاء', 'OK': 'تمام',
    'Video': 'فيديو', 'Audio only': 'صوت بس', 'Other files': 'ملفات تانية', 'Frame as PNG': 'كادر PNG', 'Turn on Cut a part and set From': 'شغّل قص جزء وحدد من',
    'Turn on "Cut a part" and drag the start handle to the frame you want.': 'شغّل "قص جزء" واسحب علامة البداية للكادر اللي عايزه.', 'Thumbnail': 'الصورة المصغرة', 'Best quality · JPG': 'أحسن جودة · JPG',
    'SRT · made on this PC': 'SRT · بتتعمل على الجهاز ده', 'No downloadable qualities found.': 'مالقيناش جودات تتحمّل.', 'Live stream: the file is saved when the stream ends.': 'بث مباشر: الملف بيتحفظ لما البث يخلص.',
    'Subtitles': 'الترجمة', 'Audio': 'صوت', 'Archive OK': 'الأرشيف سليم', 'Queue report': 'تقرير الطابور',
  };
  // Texts with numbers or names in them.
  const PAT = [
    [/^Download all \((\d+)\)$/, (n) => `حمّل الكل (${n})`],
    [/^Adding (\d+) of (\d+)\.\.\.$/, (a, b) => `بيضيف ${a} من ${b}...`],
    [/^Added (\d+)(.*)$/, (a, rest) => `اتضاف ${a}${rest.replace(/ · Skipped (\d+) already downloaded/, ' · اتساب $1 متحمّل قبل كده').replace(/ · (\d+) links not accepted/, ' · $1 رابط ما اتقبلش')}`],
    [/^Download selected \((\d+)\)$/, (n) => `حمّل المختار (${n})`],
    [/^(\d+) images queued into (.+)$/, (n, f) => `${n} صورة في الطابور لـ ${f}`],
    [/^(\d+) clips queued into ([^·]+)$/, (n, f) => `${n} فيديو في الطابور لـ ${f}`],
    [/^Downloading (.+)$/, (n) => `بيحمّل ${n}`],
    [/^Total (.+)$/, (n) => `الكل ${n}`],
    [/^Selected$/, () => 'المختار'],
    [/^You already downloaded this version: (.+)$/, (n) => `انت حمّلت النسخة دي قبل كده: ${n}`],
    [/^about (.+)$/, (n) => `حوالي ${n}`],
    [/^Audio only · source about (\d+) kbps$/, (n) => `صوت بس · المصدر حوالي ${n} kbps`],
    [/^at (.+) \(cut start\)$/, (n) => `عند ${n} (بداية القص)`],
    [/^Commercial use: (.+)$/, (n) => `الاستخدام التجاري: ${n}`],
    [/^Downloads go to (.+)\. A projects folder can be set later in Settings\.$/, (n) => `التحميلات بتروح ${n}. فولدر المشاريع تقدر تحدده بعدين من الإعدادات.`],
    [/^Last check (.+)$/, (n) => `آخر مرة اتشيك ${n}`],
    [/^Last check: never\.(.*)$/, (r) => `آخر مراجعة: لسه.${trRest(r)}`],
    [/^Last check: (.+?)\.(.*)$/, (w, r) => `آخر مراجعة: ${w}.${trRest(r)}`],
    [/^You have the latest version \(([^)]+)\)(.*)$/, (v, w) => `عندك آخر نسخة (${v})${w.replace(' · checked ', ' · اتشيك ')}`],
    [/^Version (\S+)\. Set the update source below to get new versions automatically\.$/, (v) => `النسخة ${v}. حدد مصدر التحديث تحت عشان النسخ الجديدة توصلك لوحدها.`],
    [/^Version (\S+) is downloaded and ready\. It installs at the next sign-in, or press Install update\.$/, (v) => `النسخة ${v} اتحمّلت وجاهزة. هتتسطّب أول ما تدخل الويندوز المرة الجاية، أو دوس سطّب التحديث.`],
    [/^Downloading version (\S*): (.+)$/, (v, p) => `بيحمّل النسخة ${v}: ${p}`],
    [/^Installed\. Subtitles use the (.+) \(driver (.+)\)\.$/, (n, d) => `متسطّب. الترجمة بتستخدم ${n} (تعريف ${d}).`],
    [/^(.+) found \(driver (.+)\)\. The GPU build of the speech engine makes subtitles several times faster\.(.*)$/, (n, d, r) => `لقينا ${n} (تعريف ${d}). نسخة كارت الشاشة من محرك الكلام بتعمل الترجمة أسرع كذا مرة.${r ? ' حدّث تعريف NVIDIA لـ 551 أو أحدث الأول.' : ''}`],
    [/^Active project: (.+)\. New downloads go into its folders\.$/, (n) => `المشروع الشغّال: ${n}. التحميلات الجديدة بتروح فولدراته.`],
    [/^(\d+) unfinished, (.+?) in all\. Resume continues from where it stopped; Delete frees the space at once\.(.*)$/, (n, s, r) => `${n} ما خلصوش، ${s} في المجموع. كمّل بيكمّل من مكان ما وقف؛ امسح بيفضّي المساحة على طول.${r.replace(/ Not resumed within (\d+) days?, they are deleted by themselves\./, ' اللي ما يكمّلش خلال $1 يوم بيتمسح لوحده.')}`],
    [/^(\d+) done, (\d+) failed$/, (d, f) => `${d} خلص، ${f} فشل`],
    [/^Free: (.+)$/, (s) => `فاضي: ${s}`],
    [/^(.+) asked you to confirm you're human\. Search again to open its check, or use the other sources\.$/, (n) => `${n} طلب تأكيد إنك إنسان. دوّر تاني عشان يفتح شباك التأكيد، أو استخدم المصادر التانية.`],
    [/^(.+): \1 did not answer within (\d+) s$/, (n, s) => `${n}: ما ردّش خلال ${s} ث`],
    [/^Stock sites searched in English: “(.+)”$/, (q) => `مواقع الصور والفيديو المجانية اتدوّر فيها بالإنجليزي: “${q}”`],
    [/^(.+) wants you to confirm you're human\. Answer in the window\.$/, (n) => `${n} عاوز يتأكد إنك إنسان. جاوب في الشباك.`],
    [/^(.+) skipped: not confirmed$/, (n) => `${n} اتساب: ما اتأكدش إنك إنسان`],
    [/^For the (\d+) selected videos$/, (n) => `للـ ${n} فيديو المختارين`],
    [/^1 has its own settings \(⚙\)$/, () => 'واحد ليه إعدادات خاصة (⚙)'],
    [/^(\d+) have their own settings \(⚙\)$/, (n) => `${n} ليهم إعدادات خاصة (⚙)`],
    [/^(\d+) clips queued into (.+?) · (\d+) shorter than the cut, downloaded whole$/, (n, f, w) => `${n} فيديو في الطابور في ${f} · ${w} أقصر من القص، نازلين كاملين`],
    [/^Queue report: (.+)$/, (n) => `تقرير الطابور: ${n}`],
    [/^Damaged: (.*)$/, (n) => `بايظ: ${n}`],
    [/^Resuming (.+)$/, (n) => `بيكمّل ${n}`],
    [/^(\d+) results · (.+) s$/, (n, s) => `${n} نتيجة · ${s} ث`],
    [/^needs the app$/, () => 'محتاج البرنامج'],
    [/^no results$/, () => 'مفيش نتايج'],
    [/^Version (\S+) did not install: Windows or K Guard blocked the installer\. K Guard checks official versions and allows them within 2 minutes; press Install update again\. (.*)$/, (v, r) => `النسخة ${v} ما اتسطّبتش: الويندوز أو K Guard وقّف ملف التسطيب. K Guard بيشيك النسخ الرسمية وبيسمح بيها خلال دقيقتين؛ دوس سطّب التحديث تاني. ${r}`],
  ];
  const trRest = (r) => r.replace(/ Broken: (.+)\./, ' بايظ: $1.').replace(' All sources that could be checked answered.', ' كل المصادر اللي اتشيكت ردّت.');
  // The free space line: "C: 20 GB free of 100 GB · D: … — downloads go to D:, cache on C:".
  PAT.push([/^(.+ free of .+) — downloads go to (\S+), cache on (\S+)(.*)$/, (list, o, c, r) => `${list.replace(/ free of /g, ' فاضي من ')} — التحميلات على ${o}، والكاش على ${c}${r.replace(/\. (\S+) is almost full: change the Downloads folder to another drive\./, '. $1 قرّب يتملي: غيّر فولدر التحميلات لهارد تاني.')}`]);

  let L = 'en';
  const orig = new WeakMap(); // text node -> its English text; element -> { attr: English }
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT']);
  function tr(s) {
    const k = s.trim();
    if (!k || !/[A-Za-z]/.test(k)) return null;
    if (Object.prototype.hasOwnProperty.call(AR, k)) return s.replace(k, AR[k]);
    for (const [re, f] of PAT) { const m = re.exec(k); if (m) return s.replace(k, f(...m.slice(1))); }
    return null;
  }
  // The Downloads list, the queue texts and the download settings speak for themselves (downloads.js).
  const own = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return Boolean(e && e.closest('[data-t], [data-own], #rows, #dl-side, #dl-status, #menu, #modal, #grab, #pat, td, .catrow, .rule, #login-list, #silent-list')); };
  function textNode(n) {
    if (L === 'ar') {
      if (orig.has(n) && n.data === orig.get(n).ar) return;
      if (own(n)) return;
      const v = tr(n.data);
      if (v !== null) { orig.set(n, { en: n.data, ar: v }); n.data = v; }
    } else if (orig.has(n)) {
      const o = orig.get(n);
      if (n.data === o.ar) n.data = o.en;
      orig.delete(n);
    }
  }
  const ATTRS = ['placeholder', 'title', 'aria-label'];
  function element(e) {
    for (const a of ATTRS) {
      const v = e.getAttribute(a);
      if (v == null) continue;
      const key = `__kd_${a}`;
      if (L === 'ar') {
        if (e[key] && e[key].ar === v) continue;
        if (e.hasAttribute('data-title') && a === 'title') continue;
        const t = tr(v);
        if (t !== null) { e[key] = { en: v, ar: t }; e.setAttribute(a, t); }
      } else if (e[key]) {
        if (v === e[key].ar) e.setAttribute(a, e[key].en);
        e[key] = null;
      }
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!SKIP.has(root.parentElement && root.parentElement.tagName)) textNode(root); return; }
    if (root.nodeType !== 1) return;
    element(root);
    if (SKIP.has(root.tagName)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n = w.nextNode();
    while (n) {
      if (n.nodeType === 3) { if (!SKIP.has(n.parentElement && n.parentElement.tagName)) textNode(n); } else element(n);
      n = w.nextNode();
    }
  }
  let busy = false;
  const observer = new MutationObserver((list) => {
    if (L !== 'ar' || busy) return;
    busy = true;
    try {
      for (const m of list) {
        if (m.type === 'characterData') textNode(m.target);
        else if (m.type === 'attributes') element(m.target);
        else for (const n of m.addedNodes) walk(n);
      }
    } finally { busy = false; }
  });
  window.I18N = {
    get lang() { return L; },
    t: (s) => (L === 'ar' ? tr(s) || s : s),
    set(lang) {
      const next = lang === 'ar' ? 'ar' : 'en';
      if (next === L && next === 'en') return;
      L = next;
      busy = true;
      try { walk(document.body); } finally { busy = false; }
      if (L === 'ar') observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
      else observer.disconnect();
    },
  };
})();
