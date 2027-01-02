# Changelog

## 3.17.3 (2027-01-02)
- **Footage:** the word "null" no longer shows between Subtitles and Cut when Subtitles is "No subtitles", in the
  bar above the results and in Settings for this video.
- **Chrome extension 1.3.3:** the link box in the popup stays inside the popup (its right end was cut off); the popup
  keeps its size.
- Includes 3.17.2 (Settings App button, taskbar icon), which was not published on its own.

## 3.17.2 (2026-12-28)
- **Settings, App button:** it no longer pushes the whole app up with black below it. The section buttons scroll
  the settings page only, and the window itself never scrolls.
- **Taskbar icon:** the K shows in the taskbar and Start menu again instead of a plain window. On some PCs
  K Downloader.exe cannot be read by other programs while it runs, so Windows could not take its icon from it; the
  Start menu shortcut and every window now take the same K icon from resources\assets\logo.ico.

## 3.17.1 (2026-12-28)
- **Pixabay Videos gives results again** (none since 25 December): Pixabay now lists the clips inside its results page's
  data, one level deeper; every clip is read wherever it sits, with its page, length, size and author. Clip lengths
  were always 0 before (the length was misread); they are right now.
- **The "are you human" check is quick.** Only for a search you start in the app: the site's window comes up in front,
  over the app, and the app says "Pixabay wants you to confirm you're human. Answer in the window." You answer it; the
  window closes by itself as soon as the results are there and they show. Closed, or not answered in 90 s: that site
  only is skipped, "skipped: not confirmed", with Try again; the other sources' results stay. A search from Claude
  never opens it. The notes now sit right under the source chips.

## 3.17.0 (2026-12-27)
- **Footage: what to make of the selected videos.** A bar above the results applies to every selected video: the video,
  an MP3 only, or both; the quality; subtitles made on this PC from the speech, as an SRT file beside the video or burned
  into the picture, translated to Arabic or English if wanted; and a cut that fits videos of any length: the first, the
  last or the middle N seconds, or N seconds off the start and the end. A video shorter than the cut comes whole, and
  the page says how many did. Each selected card has a ⚙ button for its own settings, with an exact from–to cut; such
  cards are marked. The bar remembers its last choice.
- Stock clips without speech (most of them) are downloaded without subtitles and say so, instead of failing.
- **Images and Footage show each source's results as soon as it answers.** Before, the page waited for the slowest:
  an Arabic search on Pixabay Images waited 158 s for a human check while Pexels had answered in 4.5 s.
- **An Arabic search reaches the stock sites in English** (Openverse and Wikimedia found nothing in Arabic, Pixabay asked
  for a human check), with a note and "Search as typed" to switch it off. Reference sites keep the words as typed.
- A search site's window is used again for the next search instead of a new one.
- **Footage results come as each source answers**, instead of waiting for the slowest. Each source's chip says how
  its search went: searching, how many clips, failed, or asks you to confirm you're human; YouTube and Dailymotion
  get a time limit. A site whose human check was not answered says so plainly; the other sources' clips still show.
- Fixed: Quit did not close the app while a search site's "are you human" window existed; the app stayed half open,
  without its helper, and clicking the tray icon failed.
- Fixed: a file that needed no conversion could be deleted when it was "moved" onto itself.

## 3.16.3 (2026-12-26)
- **No more "are you human" windows out of nowhere.** The search sites are no longer checked on a timer (3 minutes after
  every start of the helper, then daily), which opened such windows for Pixabay, Yandex and others while nobody was
  searching. A site is asked only when someone searches, or presses Check now (Claude: check_sources with run). Each
  real search keeps the sites' health up to date, so a broken site is still named.
- Every window that asks to prove you are human writes a line to app.log: the site, why (a search from the app or from
  Claude, or Check now) and how it ended.

## 3.16.2 (2026-12-20)
- **A damaged archive is told, and fixed with one click.** When a finished rar, zip or 7z fails its test, a box names the
  damaged part and offers **Download again**: from the first byte, with new parts; the damaged file is replaced only when
  the new one is complete. The same button is on its row in the Downloads list. The box waits while a game runs and comes
  back after a restart until it was seen.
- **A damaged download list loses nothing in silence.** Every readable entry comes back, the rest is filled from the copy
  saved just before (`queue.last-good.json`), the damaged file is kept as `queue.damaged-<time>.json`, and a box says how
  many downloads could not be read. The list is also written through to the disk, for power cuts.
- **You already have it.** When the download window opens for a file that is already on the disk (same link, or same name
  and size), it says where, how big and from when, with **Open folder**, **Keep this one** and **Download anyway**. A file
  in the list now is offered instead. The new copy rests after 512 MB until the choice, and keeping the old file deletes
  only the new part. A copy that was deleted or damaged gets one quiet line. Batches and queues get a mark on the row.
- Restart uses new parts too, so it never meets old ones that are still being deleted.

Found by random tests of the helper's sensitive rules (`helper/rules.js`, `tests/contracts-test.js`,
`tests/resume-fuzz-test.js`):
- A site that sends ".." as the file name no longer stops the helper; a link with a broken % is saved instead of failing.
- A site that cannot continue a file: an interrupted download starts over instead of trying again for a day without end.
- A final answer such as HTTP 400, 410 or 451 stops the download at once, also after some bytes and for video links.
- A web page that begins with a comment, a PHP error or UTF-16 is no longer saved as the file.
- The queue is written whole and at most 0.3 s after a change: two quick restarts no longer lose it. A damaged queue,
  settings, history or unfinished file no longer stops the helper at every start, nor does a temp folder still in use.
- Parts whose progress file is missing or damaged are not trusted: the download starts over. Before, it could end at its
  full size with zeros inside, or try for ever.
- A finished download is no longer shown as failed when another program has the history file open, and the queue and the
  history are saved as soon as that program lets go.
- A batch of more than 50 downloads: each one stays listed for two hours after it ends, so Claude's tools count them all.
- A link that ends in a Windows device name (NUL) is saved as "_NUL".

## 3.16.1 (2026-12-14)
- A finished download whose file was deleted or moved outside the app says **File missing** in the Downloads list
  (it said "—") and is no longer counted under Finished; it still shows under All and its category.
- **Back by itself after a short outage.** A download that lost its connection now starts again as soon as its site
  answers, even when the outage was too short for the 5-second check to see the site down (on a busy PC this was
  missed, and the download waited for its next retry).
- The 3.16 helper test can run one case alone (`KD_ONLY`), and `KD_DEBUG_NET` logs every network check.

## 3.16.0 (2026-12-14)
- **One window.** The Downloads manager is no longer a separate window: **Downloads** is the app's first page, with the
  link box at the top, the list below it and its filters and queues in the sidebar, beside Links, Browser, Images,
  Footage and History. The tray, the tray panel and everything that opened the manager now open this page. The
  manager's settings moved into the one **Settings** page, which has quick links to its sections. The whole window
  follows the language chosen in Settings, Arabic right to left or English left to right.
- **Download complete box** with Open, Open folder and Close, also for downloads started without their window
  (Settings can turn it off; it stays away while you play).
- **Drop box** (Settings, off by default): drop a link on it from the browser and it downloads.
- **Site logins** for sites that ask for a user name and password (HTTP), saved encrypted with Windows (DPAPI).
- **Mirrors:** Add mirror… in the download window gives aria2 a second link to the same file (the size is checked).
- **Start without the window** for a site or a file type, chosen in the download window.
- **Archive test** after rar, zip and 7z downloads, at the lowest priority: Archive OK or Damaged in the list.
- **Disk advice:** SSD or HDD on each drive in the download window, and a note when a hard disk or a full drive is picked.
- **Move to another drive…** for a finished download: copy, check the size, delete the original.
- **Downloads go on by themselves** after sleep and when the network comes back.
- **Queue report** when a queue finishes: done, failed and free space per drive, as a notification and in History.
- A direct file link pasted on the Downloads page downloads as a file at once. The Refresh link prompt takes a link
  again (it only took numbers in 3.15.4).

## 3.15.4 (2026-12-14)
- **Big files on a hard disk start at once.** A 20 GB file on D: (a hard disk) stood on "Preparing space on the disk"
  for more than 30 s with no data, because each of the 16 connections wrote far into the file and Windows first
  filled the gap with zeros. Big files are now taken in order, in 8 MB pieces, so the writes stay near the front:
  speed shows after about 1 s and never stops for more than about 1 s. Two big downloads on the same disk no longer
  slow each other down this way.
- **Cancel works at once in every state.** It no longer says "Waiting for network" while aria2 closes: the download
  shows Cancelled as you press it (aria2 itself was gone after 0.4 s instead of 29 s in the same test).
- **The next download in the queue starts by itself** when the one before it is cancelled or paused, without waiting
  for it to close.
- **Like IDM, a file starts while its window is open.** A file from the browser downloads from the moment its window
  appears; the window says how much has arrived, and the folder and name you choose apply to it. Cancel deletes it.
- **Refresh link… anywhere.** In the download window (a button) and in the Downloads manager (right-click), at any time,
  not only when the link expired. A running download pauses for a moment, takes the new link and goes on; a link to
  another file is refused and the old one is kept.
- **Connections** in the Downloads manager's toolbar: how many connections one file uses (1, 2, 4, 8 or 16).

## 3.15.3 (2026-12-12)
- **Downloads have their own tray icon, like IDM.** While something downloads, a green arrow icon appears beside the
  clock: hover it for how many and how fast, click it for the downloads panel. It goes away when nothing downloads.
  The app's own icon opens the app again.
- **Pause answers at once.** When a connection writes far into a large file, Windows first fills the gap with zeros, and
  aria2 cannot stop in the middle of that (more than 10 s for a 24 GB file on a hard disk). The app kept showing the
  old speed until then. Now the download is paused as you press it ("Pausing…" until aria2 has closed), and Resume,
  Cancel, Remove, Restart and a new folder work meanwhile. Cancel right after Pause is no longer ignored.
- While the disk prepares that space the window says so, instead of standing on the old speed.

## 3.15.2 (2026-12-12)
- **The downloads panel above the clock is no longer covered.** When the K Downloader icon is among Windows' hidden
  icons, the panel now opens beside that popup; before, the popup stayed open on top of it.
- **Its rows stay in place while it is open.** Pausing a download moved it down the list, and the next click could
  reach another download.
- The panel stays open if Windows takes the focus back as its popup closes, and app.log says when it opened and closed.

## 3.15.1 (2026-12-12)
- **The download window no longer freezes.** When the helper restarted, a running download came back under a new id
  and its window stayed on the old numbers, saying it was no longer in the list. Downloads now keep their id, and a
  window that loses its download finds it again by its link or file. While there is no news it says “Reconnecting”
  and shows no speed or time left.
- **More in the download window, like IDM:** a clear status (Receiving data / Waiting for network / Retrying in N s /
  Paused), “Resume capability”, the speed of the last minute, the pieces of the file, and a row for each connection.
- **Downloads above the clock.** Hover the tray icon for “N downloading · X MB/s”; click it for a small panel with
  every active download: progress, speed, time left, pause / resume, and its own window.
- **A lost connection never starts a large file over.** When the connection dropped, the fallback for hosts that
  refuse several connections deleted the parts already downloaded; they are now always kept.

## 3.15.0 (2026-12-11)
- **Left alone for days.** A lost connection (Wi-Fi gone, line down, the PC slept) is waited out for up to a day,
  trying again after 10 s, 30 s, 1, 2, then every 5 minutes; waking from sleep tries at once. An update that is
  ready never installs while something downloads: it waits until the queues are idle and the window is closed.
- **Site Grabber.** Downloads → Grab from site…: every file of the types you pick from a page or site (depth 0–3,
  same site only, at most N files), shown first with checkboxes.
- **Batch pattern** like IDM: `file[001-100].jpg`, letters, several ranges, with a live count.
- **Check the file:** an optional SHA-256 / MD5 in the download window, compared when it is done (“Matches 100%” or
  “Different: damaged or tampered with”).
- **Scan after download:** Windows Defender scans every finished file (“Clean”, or “Virus found and quarantined”);
  each result is written to scans.log. Can be switched off.
- **Auto-extract** archives into a folder beside them, per category; deleting the archive afterwards is optional
  (off by default, and it goes to the Recycle Bin).
- **Refresh link:** when a file-host link expires in the middle, paste the new one and the download continues from
  its parts if the size is the same.
- **Speed by time of day** (for example slower 09:00–17:00) and **gaming mode** (a full-screen game slows or pauses
  the downloads; they go on when it ends).
- **Sounds** when a file is done, fails, or a queue is done (each can be switched off).
- **Weekdays** for each queue's scheduler; **search** in the downloads manager and in History.

## 3.14.6 (2026-12-10)
- **A copied download link is offered again.** With Electron 45 the clipboard text arrives a moment later, and the
  clipboard watcher never saw it, so no popup appeared. It now waits for the text.

## 3.14.5 (2026-12-10)
- **Named queues, like IDM.** The download window has **Start now** and **Add to queue** with a list of queues and
  **+ New queue…** to make one right there. Every queue has its own name, how many at once, order, start / stop and
  scheduler (start time, and nothing / sleep / shut down when it is done). The main queue is always there.
- Downloads manager: the queues are in the sidebar; drag a download onto a queue to move it, right-click a queue to
  start / stop, rename or delete it (its downloads go to the main queue). "Move to: …" in a download's menu.
- Queues, their items and schedules survive a restart.
- **The Save-as window waits for you.** It no longer gives up after 10 minutes and starts the download in the usual
  folder by itself; if K Downloader closes before you answer, the download waits, paused, in the list.

## 3.14.4 (2026-12-10)
- The download window's buttons (Cancel / Download later / Start download) always show: with the same-name
  notice and the space notes the middle of the window scrolls instead of pushing them out. The window is a little taller.

## 3.14.3 (2026-12-10)
- **The download window comes to the front.** When K Downloader sits hidden in the tray, Windows kept the window it
  opened behind the browser, so nothing seemed to happen. The window now goes on top of everything for a few
  seconds (the Save-as window until it is answered) and its taskbar button flashes.

## 3.14.2 (2026-12-10)
- **Downloads manager window** (tray menu, Settings, or "Manager" above the Downloads list): every download in one
  list with name, size, progress, speed, time left, status and folder; filters by category (Video, Music,
  Programs, Compressed, Documents, Other) and by status; sort by any column; drag to reorder; right-click menu
  (open, open folder, download window, resume / start now, pause, restart, add to or remove from the queue, move
  up / down, speed limit, delete from the list, delete the file to the Recycle Bin). Arabic or English.
- **Download queue:** how many run at once (1–8, default 3), the rest wait in order. "Download later" puts a file
  in the queue, which runs with Start queue (or the scheduler) and stops by itself when it is empty. Stop queue
  pauses its running files; Start queue continues them. The queue, its order, paused items and limits survive a
  restart or a crash, and files continue from their parts.
- **Speed limit** for all downloads (shared by the running ones) and per download; a new limit reaches running
  files at once.
- **Save folder per category**, for files from the browser or copied links (outside projects).
- **Scheduler:** start the queue every day at a set time; when the queue is done do nothing, sleep, or shut down
  the PC after a one-minute warning that the tray icon can cancel.
- **Same file name in the chosen folder:** the download window offers rename, overwrite, or open the existing file.
- `docs/مقارنة IDM.md`: what IDM has and where K Downloader stands.
- **The download window opens by itself for every file the browser hands over**, before anything is written,
  whatever version of the extension Chrome is still running (Chrome keeps an unpacked extension's old code until
  it is reloaded, and older copies did not ask for the window).
- **One file, one entry.** The same file caught again (even with a new signed link) brings up its window instead
  of adding a second or third entry; a stopped one takes the fresh link.
- **A download that stopped for space is never a dead end.** Its window opens by itself and shows Change folder
  (Windows' folder picker) and every drive with its free space; drives too small for the file are marked and
  cannot be picked. Try again / Resume uses the folder chosen there, and the unfinished parts go there too. When no
  drive is big enough it says how much to free on the biggest one, or to pick another folder. "Download later"
  stays possible in the first window when space is short.

## 3.14.1 (2026-12-10)
- **Download window, like a download manager.** A file the browser hands over opens a K Downloader window: name
  (can be changed), size, the folder (Browse, recent folders) and every drive with its free space, then Start,
  Later or Cancel. The same window then shows the progress: speed, time left, downloaded of total, Pause / Resume,
  and Open file / Open folder when done. Arabic or English (button at the top; follows Windows by default).
- **Copied links offer themselves.** Copy a link to a file (.rar, .zip, .exe, .iso, .mp4…), a file-host page
  (MediaFire, MEGA, Google Drive, Dropbox…) or a video page, and a small popup in the corner asks "Download this
  link?". Download opens the download window (files) or the app on that video (to pick a quality); Ignore or 20
  seconds closes it. It never takes the focus, ignores ordinary text and other links, and never asks twice about
  the same link. Settings > "Offer copied download links" switches it off.
- **Not enough space is no longer a dead end:** the window says how much the file needs and how much is free, picks
  a drive with room by itself, and a download that stopped for space offers "Save on D: (81 GB free)". The Downloads
  list shows the full sentence instead of "Not enough disk space."
- Downloads list: Pause / Resume for files, "Window" opens a download's window, and "Later" downloads wait paused.
- The helper started by Claude Code (MCP) now follows the app's settings (ask where to save, download folder, cache,
  unfinished parts). Before, a browser download caught while that helper ran never asked where to save.
- The same file link pressed twice while it is still waiting or running is one download, not two.

## 3.14.0 (not released; tested on Karim's PC)
- **Updates install silently and come back.** Windows' Defender rule against unknown programs blocked the old
  version's uninstaller, which electron-builder copies to %TEMP% and runs on every update: the update stopped with
  exit code 2 and the app was gone. The installer now removes the old program files itself (no program runs from
  %TEMP%), and the app starts the installer directly from its updates folder, so no console window appears.
- After an update the app comes back the way it was: hidden in the tray if it was hidden. A notice says
  "Updating K Downloader" before it closes and "K Downloader updated" when it is back; if Windows refuses to
  start the installer the app stays open and says why.
- **Updates download only what changed** (about 1 MB instead of 280 MB) from GitHub, using the installer's
  blockmap and the installer of the installed version, checked against latest.json's SHA-256 like before. The
  first update after 3.14.0 is still a whole download. Releases publish the blockmap, and latest.json names it.
- An update keeps the startup task and the browser-extension choice (the old uninstaller deleted the task and the
  installer ticked Chrome again).
- No Desktop shortcut any more (Windows' protected-folders setting blocks it); the Start menu one stays.
- The sign-in task's safety-net start every 10 minutes no longer opens the window when the app is already running.
- Build: the copy into dist\review and the extension zip are written by Node (Controlled Folder Access blocked cmd and
  PowerShell there). New test: tests\update-test.js.
- Settings: the update-source box and nine other spots lost their look (white box, unreadable text) because the
  page's security policy ignores inline styles. All styles moved to app.css; the build now fails if one returns.
- App updates: the update downloads with progress ("Downloading 120 / 268 MB") instead of a long "Checking...",
  and if the installer was blocked the app says so after it comes back instead of silently staying on the old version.
- Installing an update first closes K Downloader's own background programs (the download helper Claude Code
  starts, yt-dlp, aria2): they held files and made the silent installer hang, so the app never came back.

## 3.13.1 (2026-12-10)
- Every release publishes `files.json`: the SHA-256 of every installed file. K Guard (same maker) uses it and
  the release's `latest.json` to recognise the official K Downloader (installer, updates, engine tools, browser
  extension) and stays out of its way, without trusting names or folders.

## 3.13.0 (2026-12-10)
- **Unfinished downloads no longer fill C:.** Parts are written into a hidden `.kd-partial` folder next to the
  file, on the drive it is saved to (not in the cache on C:), and moved into place without a cross-drive copy.
  A failed plain-file download used to stay in `cache\files` forever (one user had 56 GB of half files there).
- **Space check before writing:** a file bigger than the drive's free space is refused at once with how much it
  needs and how much is free; media downloads refuse a drive that is nearly full.
- **Save-as window** (Settings > Ask where to save each download, on by default): browser downloads open
  Windows' own Save-as / folder window showing the size and every drive's free space. Claude and playlist
  downloads are not asked.
- **Settings > Unfinished downloads:** every download that stopped, with its size, Resume (continues from where it
  stopped) and Delete; deleted by itself after 3 days (1/3/7/30/never). Old leftovers in `cache\files` are listed
  too. Cancelling deletes the parts at once.
- Settings: where files that are still downloading go (next to the file / cache folder), and free space per drive.
- Tests: `tests\partials-test.js` (also in the build and in GitHub Actions).

## 3.12.1 (2026-11-23)
- The browser extension takes only downloads it can repeat: a file link, or a file of 20 MB and more. Small
  generated files (invoices, reports, exports behind a login) stay in the browser.
- A 4xx answer other than 401/404/405/410/429 is final; only rate limits and server errors are retried.

## 3.12.0 (2026-11-23)
- Never a fake backup again: every saved file is checked (HTML where a .gz/.zip/.pdf/.sql was promised, wrong
  magic bytes) and refused with `html-instead-of-file`; the download goes back to the browser.
- The extension records each request's method and headers; POST (form) downloads, cPanel/WHM/webmail ports,
  `/cpsess`, phpMyAdmin and account/security pages are never captured.
- yt-dlp trusts the Windows certificate store, so antivirus HTTPS scanning (Avast and others) no longer breaks it.
- `app.log` in the data folder records starts, quits and helper restarts; the start-up task retries every
  10 minutes if the app is not running.
- Builds land in `dist\review`; `app\release.cmd` publishes after review.

## 3.11.x (2026-11-12 to 11-14)
- Files behind a login download with the page's cookies (extension 1.2); file jobs show file-specific errors.
- Temp folder pinned for every tool (fixes "Permission denied: System32" after sign-in start).
- Form (POST) downloads and account/security pages left to the browser (HTTP 405 handling).

## 3.10.0 (2026-11-08)
- Branded installer with developer credit, first-run setup page, automatic Claude Code and Claude Desktop
  registration, start-up task with restart, source health, queue persistence and retries, projects and cache
  folders, Premiere/DaVinci formats and proxies, social presets, free footage search, reference-only video sources.
