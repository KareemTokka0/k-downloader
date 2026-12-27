'use strict';
// K Downloader desktop app: a tray icon, a window, and the helper running as a child process.
// The renderer never touches the network itself; every helper call goes through here with the pairing code.

const { app, BrowserWindow, Tray, Menu, ipcMain, shell, dialog, nativeImage, clipboard, Notification, screen, powerMonitor } = require('electron');
const { spawn, execFile } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const createBrowser = require('./browser.js');
const createScraper = require('./scraper.js');
const createUpdater = require('./updater.js');

const PORT = 17653;
const DEV = process.argv.includes('--dev');
// Hidden: started by the sign-in task, or started again by an update that began while the app was in the tray.
let START_HIDDEN = process.argv.includes('--hidden');
const RESOURCES = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, 'payload');
const BIN = path.join(RESOURCES, 'bin');
const HELPER = path.join(RESOURCES, 'helper', 'server.js');
const MCP = path.join(RESOURCES, 'helper', 'mcp.js');
const NODE = path.join(BIN, 'node.exe');
const DATA = path.join(process.env.LOCALAPPDATA || os.homedir(), 'K Downloader');
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const TOKEN_FILE = path.join(DATA, 'pairing-code.txt');
const ICON = path.join(__dirname, 'icon.ico');
const APP_ID = 'com.kareemwaheed.kdownloader';
// 3.17.2: the taskbar and the Start menu take the app's icon from its shortcut, which pointed into K Downloader.exe.
// On some PCs that exe cannot be read by other programs while it runs (Karim's: "access denied" for Explorer too), so
// Windows drew a plain window icon. The same K icon as a loose file in resources\assets can always be read.
const SHELL_ICON = path.join(RESOURCES, 'assets', 'logo.ico');
function useShellIcon() {
  if (!app.isPackaged || !fs.existsSync(SHELL_ICON)) return;
  const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'K Downloader.lnk');
  try {
    if (!fs.existsSync(lnk)) return;
    const now = shell.readShortcutLink(lnk);
    if (now.icon === SHELL_ICON) return;
    const ok = shell.writeShortcutLink(lnk, 'update', { icon: SHELL_ICON, iconIndex: 0, appUserModelId: APP_ID });
    logLine(`Start menu shortcut icon -> assets\\logo.ico: ${ok ? 'done' : 'refused'}`);
  } catch (e) { logLine(`Start menu shortcut icon: ${e.message}`); }
}
// Every window, the main one and the small ones, tells the taskbar the same app and the same readable icon.
app.on('browser-window-created', (e, w) => {
  if (!app.isPackaged || !fs.existsSync(SHELL_ICON)) return;
  try { w.setAppDetails({ appId: APP_ID, appIconPath: SHELL_ICON, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: 'K Downloader' }); } catch { /* an older Windows */ }
});
const SCRIPT_URL = `http://127.0.0.1:${PORT}/kareem-downloader.user.js`;

let tray = null;
let win = null;
let helper = null;
let helperRestarts = 0;
let quitting = false;
let browser = null;
let scraper = null;
let updater = null;

/* ---------- settings ---------- */

// cache: where partial downloads, speech models and the GPU engine live (empty = the data folder).
// projects: an optional root of project folders; downloads can be aimed at a project instead of Downloads.
// askWhere: a Save-as window for every download started in the browser (like a download manager).
// partials: where unfinished downloads are written ('beside' = next to the file, on the drive the user chose).
// keepDays: unfinished downloads nobody resumed are deleted after this many days (0 = never).
// clipWatch: a copied download link (a file, a file-host page or a video page) offers to download it.
const defaults = () => ({ out: path.join(os.homedir(), 'Downloads', 'K Downloader'), startWithWindows: true, firstRunDone: false, updateSource: '', autoInstall: true, cache: '', projects: '', setupDone: false, askWhere: true, partials: 'beside', keepDays: 3, clipWatch: true });
function loadSettings() {
  try {
    return { ...defaults(), ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
  } catch {
    return defaults();
  }
}
let settings = loadSettings();
function saveSettings(patch) {
  settings = { ...settings, ...patch };
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
}

const token = () => {
  try {
    return fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  } catch {
    return '';
  }
};

/* ---------- helper process ---------- */

function health() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/health', timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (d) => { body += d; });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch { resolve(null); }
      });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

// Older installs ran the helper from a Startup shortcut; that copy would keep the port and serve old code.
function stopForeignHelpers() {
  return new Promise((resolve) => {
    const script = `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*helper\\server.js*' -and $_.ExecutablePath -ne '${NODE.replace(/'/g, "''")}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true }, () => resolve());
  });
}

function startHelper() {
  if (helper || quitting) return;
  // The sign-in task can start us without a usable TEMP; the helper and its tools must never fall back to System32.
  const temp = process.env.TEMP && fs.existsSync(process.env.TEMP) ? process.env.TEMP : app.getPath('temp');
  helper = spawn(NODE, [HELPER], {
    env: { ...process.env, TEMP: temp, TMP: temp, KD_OUT: settings.out, KD_PORT: String(PORT), KD_CACHE: settings.cache || '', KD_PROJECTS: settings.projects || '',
      KD_ASK: settings.askWhere === false ? '0' : '1', KD_PARTIALS: settings.partials === 'cache' ? 'cache' : 'beside', KD_KEEP_DAYS: String(settings.keepDays == null ? 3 : settings.keepDays) },
    cwd: path.dirname(NODE), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  helper.stdout.on('data', (d) => { if (DEV) process.stdout.write(`[helper] ${d}`); });
  helper.stderr.on('data', (d) => { if (DEV) process.stderr.write(`[helper] ${d}`); });
  helper.on('exit', (code) => {
    helper = null;
    logLine(`helper exited with ${code}${quitting ? ' (quitting)' : ''}`);
    if (quitting) return;
    // A busy port means another helper answered; otherwise come back, slower each time.
    helperRestarts += 1;
    setTimeout(async () => {
      if (await health()) return;
      startHelper();
    }, Math.min(30000, 1000 * helperRestarts));
  });
}

async function restartHelper() {
  if (helper) {
    const proc = helper;
    helper = null;
    quitting = true;
    proc.kill();
    await new Promise((r) => proc.once('exit', r));
    quitting = false;
  }
  helperRestarts = 0;
  startHelper();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await health()) break;
  }
}

/* ---------- helper API for the renderer ---------- */

function api(method, route, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: route, method, timeout: route.startsWith('/images/search') || route === '/grab' ? 240000 : 70000,
      headers: { 'Content-Type': 'application/json', 'X-KD-Token': token(), 'X-KD-Paths': '1', ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}) },
    }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* status tells */ }
        resolve({ status: res.statusCode, data: json });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => resolve({ status: 0, data: { error: e.code === 'ECONNREFUSED' ? 'offline' : e.message } }));
    if (data) req.write(data);
    req.end();
  });
}

/* ---------- Claude Code registration ---------- */

// Registers the MCP server wherever Claude lives on this PC, every time the app starts, so a Claude installed
// later is picked up too: Claude Code (user scope, ~/.claude.json) and the Claude desktop app
// (%APPDATA%\Claude\claude_desktop_config.json). ~/.claude.json is created when missing, so the entry is
// already there the first time Claude Code runs.
function registerIn(file, create, key) {
  try {
    if (!fs.existsSync(file)) { if (!create) return 'absent'; fs.mkdirSync(path.dirname(file), { recursive: true }); }
    const cfg = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8') || '{}') : {};
    cfg[key] = cfg[key] || {};
    const current = cfg[key]['k-downloader'];
    if (current && current.command === NODE && current.args && current.args[0] === MCP) return 'ok';
    cfg[key]['k-downloader'] = { type: 'stdio', command: NODE, args: [MCP], env: {} };
    fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
    return 'ok';
  } catch {
    return 'error';
  }
}
function registerMcp() {
  const code = registerIn(path.join(os.homedir(), '.claude.json'), true, 'mcpServers');
  const desktopFile = path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json');
  const desktop = registerIn(desktopFile, fs.existsSync(path.dirname(desktopFile)), 'mcpServers');
  return code === 'ok' || desktop === 'ok';
}
// What the setup guide shows about Claude on this PC.
function claudeStatus() {
  const codeInstalled = fs.existsSync(path.join(os.homedir(), '.claude')) || fs.existsSync(path.join(os.homedir(), '.claude.json'));
  const desktopInstalled = fs.existsSync(path.join(app.getPath('appData'), 'Claude'));
  const has = (file) => { try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); return Boolean(c.mcpServers && c.mcpServers['k-downloader']); } catch { return false; } };
  return { codeInstalled, desktopInstalled, codeRegistered: has(path.join(os.homedir(), '.claude.json')), desktopRegistered: has(path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json')) };
}
// Opens a browser straight on its extensions page, so loading the extension is two clicks.
function openExtensionsPage(which) {
  const candidates = which === 'edge'
    ? [path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(process.env.ProgramFiles || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe')]
    : [path.join(process.env.ProgramFiles || '', 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(process.env['ProgramFiles(x86)'] || '', 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe')];
  const exe = candidates.find((p) => p && fs.existsSync(p));
  if (!exe) return false;
  spawn(exe, [which === 'edge' ? 'edge://extensions/' : 'chrome://extensions/'], { detached: true, stdio: 'ignore' }).unref();
  clipboard.writeText(path.join(RESOURCES, 'extension'));
  return true;
}

/* ---------- autostart and first run ---------- */

// Startup is a Task Scheduler task rather than a plain login item: it starts the app hidden 15 s after sign-in and
// starts it again, up to three times, if it ever crashes. Test builds (win-unpacked) never register themselves.
const TASK_NAME = 'K Downloader';
const TASK_XML = path.join(DATA, 'startup-task.xml');
function taskXml() {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const user = `${process.env.USERDOMAIN || os.hostname()}\\${os.userInfo().username}`;
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.4" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Starts K Downloader hidden at sign-in and starts it again if it stops.</Description></RegistrationInfo>
  <Triggers>
    <LogonTrigger><Enabled>true</Enabled><UserId>${esc(user)}</UserId><Delay>PT15S</Delay>
      <Repetition><Interval>PT10M</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition></LogonTrigger>
  </Triggers>
  <Principals><Principal id="Author"><UserId>${esc(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>false</AllowHardTerminate><StartWhenAvailable>true</StartWhenAvailable><RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand><Enabled>true</Enabled><Hidden>false</Hidden><RunOnlyIfIdle>false</RunOnlyIfIdle><WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit><Priority>7</Priority>
    <RestartOnFailure><Interval>PT1M</Interval><Count>3</Count></RestartOnFailure>
  </Settings>
  <Actions Context="Author"><Exec><Command>${esc(process.execPath)}</Command><Arguments>--hidden</Arguments><WorkingDirectory>${esc(path.dirname(process.execPath))}</WorkingDirectory></Exec></Actions>
</Task>`;
}
function schtasks(args) {
  return new Promise((resolve) => execFile('schtasks.exe', args, { windowsHide: true }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout}${stderr}` })));
}
async function applyAutostart() {
  // Older versions used a login item; the task replaces it.
  app.setLoginItemSettings({ openAtLogin: false, args: ['--hidden'] });
  const installed = app.isPackaged && !/win-unpacked/i.test(process.execPath);
  if (!installed) return;
  if (settings.startWithWindows) {
    fs.mkdirSync(DATA, { recursive: true });
    fs.writeFileSync(TASK_XML, `﻿${taskXml()}`, 'utf16le');
    const r = await schtasks(['/Create', '/TN', TASK_NAME, '/XML', TASK_XML, '/F']);
    if (!r.ok && DEV) console.error('task:', r.out);
  } else {
    await schtasks(['/Delete', '/TN', TASK_NAME, '/F']);
  }
}

// Every 45 s the helper has to answer; a hung helper is restarted, a missing one started.
let helperSilent = 0;
function watchHelper() {
  setInterval(async () => {
    if (quitting) return;
    if (await health()) { helperSilent = 0; return; }
    helperSilent += 1;
    if (!helper) { startHelper(); return; }
    if (helperSilent >= 2) {
      helperSilent = 0;
      const proc = helper;
      helper = null;
      proc.kill();
    }
  }, 45000).unref();
}

function firstRun() {
  // The script-only install left a Startup shortcut; the app owns startup now.
  const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'Kareem Downloader.lnk');
  try { fs.rmSync(link, { force: true }); } catch { /* not there */ }
  saveSettings({ firstRunDone: true });
}

/* ---------- window and tray ---------- */

function createWindow() {
  win = new BrowserWindow({
    width: 1040, height: 720, minWidth: 820, minHeight: 540, show: false,
    backgroundColor: '#17181b', icon: ICON, title: 'K Downloader', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  browser = createBrowser({
    win, api,
    onState: (state) => { if (win && !win.isDestroyed()) win.webContents.send('kd:browserState', state); },
    onCapture: ({ url, name, referer }) => {
      api('POST', '/download', { url, title: name || url, option: { kind: 'file', name, referer }, ask: true }).then(() => { if (win && !win.isDestroyed()) win.webContents.send('kd:toast', `Downloading ${name || url}`); });
    },
  });
  // Every window that asks to prove you are human is logged: which site, why (a search from the app or from Claude, or
  // Check now), and how it ended.
  scraper = createScraper({ onVerify: (site, why, end) => {
    logLine(`human check: ${site} ${end ? `window closed, ${end}` : 'opened a window'} (${why})`);
    const name = site.replace(/video$/, '').replace(/^./, (c) => c.toUpperCase());
    if (!end && win && !win.isDestroyed()) win.webContents.send('kd:toast', `${name} wants you to confirm you're human. Answer in the window.`);
  }, parent: () => win });
  // The helper hands over Claude's browser requests and image searches; the app answers them here.
  setInterval(async () => {
    const { status, data } = await api('GET', '/app/commands');
    if (status !== 200 || !data.commands) return;
    // Each command runs on its own, so a slow image site never holds up the others.
    for (const c of data.commands) {
      (c.type === 'ask.save' ? { run: (t, p) => askSave(p) } : c.type === 'dl.show' ? { run: async (t, p) => downloadWindows.show(p.id) } : c.type.startsWith('images.') ? scraper : browser).run(c.type, c.params || {})
        .then((result) => api('POST', `/app/commands/${c.id}/result`, { result }), (e) => api('POST', `/app/commands/${c.id}/result`, { error: e.message }));
    }
  }, 700);
  win.once('ready-to-show', () => {
    if (START_HIDDEN) return;
    win.show();
    // Right after installing, the setup guide comes first.
    if (!settings.setupDone) win.webContents.send('kd:navigate', 'setup');
  });
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

function showWindow(page) {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (page) {
    const send = () => { if (win && !win.isDestroyed()) win.webContents.send('kd:navigate', page); };
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
  }
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(ICON));
  tray.setToolTip('K Downloader by Kareem Waheed');
  tray.on('click', () => showWindow());
  trayPanel.start(); // the downloads' own icon, only while something downloads
  const menu = () => Menu.buildFromTemplate([
    { label: 'Open K Downloader', click: () => showWindow() },
    { label: 'Downloads', click: () => showWindow('downloads') },
    ...(manager.shutdownPending() ? [{ label: 'Cancel shutdown', click: () => { manager.cancelShutdown(); createTrayMenu(); } }] : []),
    { label: 'Paste links', click: () => showWindow('links') },
    { label: 'Open downloads folder', click: () => { fs.mkdirSync(settings.out, { recursive: true }); shell.openPath(settings.out); } },
    { type: 'separator' },
    { label: 'Start with Windows', type: 'checkbox', checked: Boolean(settings.startWithWindows), click: (item) => { saveSettings({ startWithWindows: item.checked }); applyAutostart(); } },
    ...(updater && updater.state().ready ? [{ label: `Install update ${updater.state().available.version}`, click: () => installUpdate() }] : []),
    { type: 'separator' },
    { label: 'Quit', click: () => { logLine('quit from tray menu'); quitting = true; app.quit(); } },
  ]);
  createTrayMenu = () => tray.setContextMenu(menu());
  createTrayMenu();
  tray.on('right-click', createTrayMenu);
}
let createTrayMenu = () => {};

/* ---------- download window for browser downloads ---------- */

// Asks where to save (with every drive's free space), then shows that download's progress: app/dlwindow.js.
const downloadWindows = require('./dlwindow.js')({ api, getSettings: () => settings, saveSettings, icon: ICON, log: (t) => logLine(t) });
const askSave = (p) => downloadWindows.ask(p);
// The Downloads page's side in the app (the list, the queue, category folders, logins, the scheduler, the "Download
// complete" box): app/manager.js. Since 3.16.0 the list is the main window's home page, not a window of its own.
const doneBox = require('./donebox.js')({ icon: ICON, getLang: () => uiLang(), saveSettings, showMain: (p) => showWindow(p), log: (t) => logLine(t) });
// A damaged archive or a damaged download list is always told: app/noticebox.js.
const noticeBox = require('./noticebox.js')({ icon: ICON, getLang: () => uiLang(), api, showMain: (p) => showWindow(p), showDownload: (id) => downloadWindows.show(id), above: () => doneBox.isOpen(), log: (t) => logLine(t) });
const manager = require('./manager.js')({
  api, getSettings: () => settings, saveSettings, icon: ICON, showDownload: (id) => downloadWindows.show(id), log: (t) => logLine(t),
  getWin: () => win, showMain: (p) => showWindow(p), onPrefs: () => dropBox.apply(), doneBox, noticeBox, isWindowOpen: (id) => downloadWindows.isOpen(id),
});
// Gaming mode: a full-screen game slows or pauses the downloads (app/gaming.js). Started once the helper is up.
const gaming = require('./gaming.js').createGaming({ api, log: (t) => logLine(t) });

// A copied download link offers itself in a small popup: app/clipwatch.js. A file opens the download window (name,
// size, folder) even when "Ask where to save" is off; a video page opens the app on it to pick a quality.
const uiLang = () => (settings.lang === 'ar' || settings.lang === 'en' ? settings.lang : /^ar\b/i.test(app.getLocale() || '') ? 'ar' : 'en');
const clipWatch = require('./clipwatch.js').createClipWatch({
  clipboard, BrowserWindow, screen, icon: ICON, log: logLine,
  getSettings: () => settings, getLang: uiLang,
  onDownload: async (item) => {
    if (item.kind === 'video') {
      showWindow('download');
      if (win && !win.isDestroyed()) {
        const send = () => win.webContents.send('kd:lookup', item.url);
        if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
      }
      return;
    }
    const r = await api('POST', '/download', { url: item.url, title: item.name || item.url, option: { kind: 'file', name: item.name }, ask: 'always' });
    if (r.status !== 200) notify('K Downloader', (r.data && r.data.error) || `Could not start ${item.name || item.url}`);
  },
});
// A link dropped on the drop box (app/dropbox.js): a file downloads (with the Save-as window when that is on); a
// video page, or any other page, opens the app on it to pick a quality.
async function downloadLink(url) {
  const c = require('./clipwatch.js').classify(url);
  if (c && c.kind === 'file') {
    const r = await api('POST', '/download', { url: c.url, title: c.name || c.url, option: { kind: 'file', name: c.name }, ask: true });
    if (r.status !== 200) notify('K Downloader', (r.data && r.data.error) || `Could not start ${c.name || c.url}`);
    return;
  }
  showWindow('downloads');
  const send = () => { if (win && !win.isDestroyed()) win.webContents.send('kd:lookup', url); };
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
}
const dropBox = require('./dropbox.js')({ getSettings: () => settings, saveSettings, getLang: () => uiLang(), api, onLink: downloadLink, showMain: (p) => showWindow(p), log: (t) => logLine(t) });
// The downloads' own tray icon and its panel: app/traypanel.js. The fixed id lets Windows remember where the user put
// the icon although it comes and goes; Windows ties such an id to one program file, so only the installed app uses it.
const DOWNLOADS_ICON_ID = '6f0c1f0e-3b7a-4c52-9d41-2a8e5b7c9d13';
const installedHere = () => path.dirname(process.execPath).toLowerCase() === path.join(process.env.LOCALAPPDATA || '', 'Programs', 'K Downloader').toLowerCase();
const makeDownloadsTray = () => {
  const image = nativeImage.createFromPath(path.join(__dirname, 'tray-down.ico'));
  return installedHere() ? new Tray(image, DOWNLOADS_ICON_ID) : new Tray(image);
};
const trayPanel = require('./traypanel.js').createTrayPanel({ api, BrowserWindow, ipcMain, screen, icon: ICON, makeTray: makeDownloadsTray, getLang: uiLang, showDownload: (id) => downloadWindows.show(id), showApp: () => showWindow(), showManager: () => showWindow('downloads'), log: (t) => logLine(t) });
ipcMain.handle('kdc:init', (e) => clipWatch.init(e.sender));
ipcMain.handle('kdc:answer', (e, yes) => clipWatch.answer(e.sender, yes));

/* ---------- ipc ---------- */

ipcMain.handle('kd:api', (e, method, route, body) => api(method, route, body));
ipcMain.handle('kd:settings', () => ({ ...settings, version: app.getVersion(), data: DATA, cacheDir: settings.cache || DATA, scriptUrl: SCRIPT_URL, pairingCode: token(), extensionDir: path.join(RESOURCES, 'extension') }));
ipcMain.handle('kd:setStartup', async (e, on) => { saveSettings({ startWithWindows: Boolean(on) }); await applyAutostart(); return settings.startWithWindows; });
// which: out (downloads), cache (partials, models, engines) or projects (root of project folders). Each change restarts the helper.
const FOLDER_TITLES = { out: 'Where should downloads go?', cache: 'Where should the cache live? (partial downloads, speech models, engines)', projects: 'Which folder holds your projects?' };
ipcMain.handle('kd:chooseFolder', async (e, which = 'out') => {
  const key = FOLDER_TITLES[which] ? which : 'out';
  const r = await dialog.showOpenDialog(win, { title: FOLDER_TITLES[key], defaultPath: settings[key] || settings.out, properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return settings[key] || '';
  saveSettings({ [key]: r.filePaths[0] });
  await restartHelper();
  return settings[key];
});
// Download options read by the helper at start: each change restarts it.
ipcMain.handle('kd:setOption', async (e, key, value) => {
  if (key === 'clipWatch') { saveSettings({ clipWatch: Boolean(value) }); return settings; }
  if (key === 'askWhere') saveSettings({ askWhere: Boolean(value) });
  else if (key === 'partials') saveSettings({ partials: value === 'cache' ? 'cache' : 'beside' });
  else if (key === 'keepDays' && [0, 1, 3, 7, 30].includes(Number(value))) saveSettings({ keepDays: Number(value) });
  else return settings;
  await restartHelper();
  return settings;
});
ipcMain.handle('kd:clearFolder', async (e, which) => {
  if (!['cache', 'projects'].includes(which)) return '';
  saveSettings({ [which]: '' });
  await restartHelper();
  return '';
});
ipcMain.handle('kd:openPath', (e, p) => (p ? shell.openPath(p) : shell.openPath(settings.out)));
ipcMain.handle('kd:showItem', (e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); else shell.openPath(settings.out); });
ipcMain.handle('kd:openExternal', (e, url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
ipcMain.handle('kd:copy', (e, text) => { clipWatch.ignore(String(text || '')); clipboard.writeText(String(text || '')); });
ipcMain.handle('kd:readClipboard', () => clipboard.readText());
ipcMain.handle('kd:registerMcp', () => registerMcp());
ipcMain.handle('kd:claudeStatus', () => ({ ...claudeStatus(), registered: registerMcp() }));
ipcMain.handle('kd:openExtensionsPage', (e, which) => openExtensionsPage(which === 'edge' ? 'edge' : 'chrome'));
ipcMain.handle('kd:setupDone', () => { saveSettings({ setupDone: true }); return true; });
ipcMain.handle('kd:restartHelper', () => restartHelper());
ipcMain.handle('kd:update', async (e, action, value) => {
  if (action === 'setSource') { saveSettings({ updateSource: String(value || '').trim() }); await updater.check(); }
  if (action === 'autoInstall') saveSettings({ autoInstall: Boolean(value) });
  if (action === 'check') await updater.check();
  if (action === 'install') await installUpdate();
  return { ...updater.state(), autoInstall: settings.autoInstall };
});
ipcMain.handle('kd:downloadWindow', (e, id) => downloadWindows.show(id));
ipcMain.handle('kd:browser', (e, action, arg) => (browser ? browser.command(action, arg) : null));
ipcMain.handle('kd:browserShow', (e, on) => { if (browser) browser.show(Boolean(on)); });
ipcMain.handle('kd:browserBounds', (e, b) => { if (browser && b) browser.setBounds(b); });

/* ---------- updates ---------- */

function notify(title, body) {
  try { if (Notification.isSupported()) new Notification({ title, body, icon: ICON, silent: true }).show(); } catch { /* no notifications */ }
}

// Says so, starts the installer, and quits so it can replace the files; the installer starts the app again, hidden
// when it was hidden. When Windows refuses to start the installer the app stays and the Settings page says why.
let installing = false;
// Something is downloading, asking where to save, or waiting its turn in a queue that runs. No answer from the helper
// counts as busy: an update never risks a download.
async function downloadsBusy() {
  const [j, q] = await Promise.all([api('GET', '/jobs'), api('GET', '/queue')]);
  if (j.status !== 200 || !j.data || q.status !== 200 || !q.data) return true;
  const running = new Set((q.data.queues || [{ id: 'main', running: q.data.running }]).filter((x) => x.running).map((x) => x.id));
  const busy = (j.data.jobs || []).some((x) => ['running', 'asking'].includes(x.status) || x.pausing
    || (x.status === 'queued' && (!x.later || running.has(x.queue || 'main'))));
  if (busy) logLine('update waits: downloads are running');
  return busy;
}

async function installUpdate({ hidden } = {}) {
  const st = updater && updater.state();
  if (installing || !st || !st.ready) return false;
  installing = true;
  const version = st.available && st.available.version;
  const wasHidden = hidden !== undefined ? hidden : !(win && !win.isDestroyed() && win.isVisible());
  logLine(`installing update ${version}${wasHidden ? ' (hidden)' : ''}`);
  notify('Updating K Downloader', `Installing version ${version}. K Downloader will be back in a few seconds.`);
  await new Promise((r) => setTimeout(r, 1200));
  const started = await updater.install({ hidden: wasHidden });
  if (!started) {
    installing = false;
    notify('K Downloader did not update', `Version ${version} could not start its installer. Open Settings for details.`);
    return false;
  }
  quitting = true;
  app.quit();
  return true;
}

/* ---------- lifecycle ---------- */

// A short log of starts, exits and helper restarts, so "it was not running this morning" has an answer.
function logLine(text) {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    const file = path.join(DATA, 'app.log');
    if (fs.existsSync(file) && fs.statSync(file).size > 512 * 1024) fs.renameSync(file, path.join(DATA, 'app.previous.log'));
    fs.appendFileSync(file, `${new Date().toISOString()} ${text}${os.EOL}`);
  } catch { /* the log never stops the app */ }
}

if (!app.requestSingleInstanceLock()) {
  // The sign-in task also fires every 10 minutes as a safety net; when the app is already up, this copy leaves.
  app.quit();
} else {
  logLine(`start v${app.getVersion()} ${process.argv.slice(1).join(' ')}`);
  process.on('uncaughtException', (e) => { logLine(`uncaught: ${e && e.stack || e}`); });
  process.on('unhandledRejection', (e) => { logLine(`unhandled: ${e && e.stack || e}`); });
  app.on('will-quit', () => logLine('quit'));
  app.on('render-process-gone', (e, wc, d) => logLine(`renderer gone: ${d.reason}`));
  app.on('child-process-gone', (e, d) => logLine(`child gone: ${d.type} ${d.reason}`));
  // The sign-in task starts a hidden copy every 10 minutes as a safety net: that one must not open the window.
  app.on('second-instance', (e, argv) => { if (!argv.includes('--hidden')) showWindow(); });
  app.whenReady().then(async () => {
    app.setAppUserModelId(APP_ID);
    useShellIcon();
    fs.mkdirSync(DATA, { recursive: true });
    if (!settings.firstRunDone) firstRun();
    applyAutostart();
    registerMcp();
    await stopForeignHelpers();
    if (!(await health())) startHelper();
    watchHelper();
    gaming.start();
    // Back from sleep: downloads waiting to retry a lost connection try again now, not minutes later.
    // Back from sleep or hibernate: downloads waiting for the network try again by themselves, no click. The network
    // can take a while to come back after hibernate, so the helper is woken a few times; it also checks by itself
    // every few seconds while downloads wait for the connection.
    powerMonitor.on('resume', () => { logLine('resume from sleep'); for (const ms of [5000, 20000, 60000]) setTimeout(() => api('POST', '/queue/wake', {}), ms); });
    updater = createUpdater({ getSource: () => settings.updateSource, dataDir: DATA, log: logLine, onChange: (st) => { if (win && !win.isDestroyed()) win.webContents.send('kd:update', { ...st, autoInstall: settings.autoInstall }); if (tray) createTrayMenu(); } });
    const updated = updater.updated();
    if (updated) {
      logLine(`updated ${updated.from} -> ${updated.version}${updated.hidden ? ' (hidden)' : ''}`);
      if (updated.hidden) START_HIDDEN = true;
      notify('K Downloader updated', `Version ${updated.version} is ready.`);
    } else if (updater.state().failed) {
      notify('K Downloader did not update', `Version ${updater.state().failed} did not install. Open K Downloader, Settings, to try again.`);
    }
    createTray();
    dropBox.apply();
    createWindow();
    clipWatch.start();
    // At sign-in the app is hidden, so an installer already checked and waiting can run before anyone notices.
    // Never while something downloads: after a crash the app also starts hidden, with the queue coming back.
    if (START_HIDDEN && settings.autoInstall) {
      await updater.check();
      if (updater.state().ready && !(await downloadsBusy()) && (await installUpdate({ hidden: true }))) return;
    }
    updater.schedule();
    // A waiting update installs by itself once nothing downloads and the window is closed (checked every 10 minutes).
    setInterval(async () => {
      if (!settings.autoInstall || !updater.state().ready || (win && !win.isDestroyed() && win.isVisible())) return;
      if (await downloadsBusy()) return;
      await installUpdate({ hidden: true });
    }, 10 * 60 * 1000);
  });
  app.on('before-quit', () => {
    quitting = true;
    // The search windows only hide when closed (so a human check can be answered later): left alone they kept Quit from
    // closing the app, which then stayed half alive without its helper (Karim, 3.16.3).
    if (scraper) scraper.destroy();
    // Whatever else may hold it (a window that refuses to close), Quit ends the app: never half alive without a helper.
    setTimeout(() => { logLine('quit: still here after 3 s, ending'); app.exit(0); }, 3000);
    gaming.stop();
    trayPanel.stop();
    if (helper) helper.kill();
  });
  app.on('window-all-closed', () => { /* stays in the tray */ });
}
