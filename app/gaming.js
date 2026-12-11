'use strict';
// Gaming mode (K10): while a full-screen game (or a presentation) is in front, the helper slows or pauses the
// downloads. Windows says so through SHQueryUserNotificationState; ONE long-lived hidden PowerShell asks it every
// 5 s (C# through Add-Type, no window, no console) and prints a line only when the state changes. The app reports
// the result to the helper with POST /queue/gaming {active}, and only while gaming mode is on (GET /queue gaming.on).
// The watcher runs only while gaming mode is on, comes back with a growing delay if it dies, and leaves with the app.

const { spawn } = require('child_process');

// QUERY_USER_NOTIFICATION_STATE: 1 not present, 2 busy (a full-screen app), 3 Direct3D full screen,
// 4 presentation mode, 5 accepts notifications, 6 quiet time, 7 a Windows Store app.
const GAMING_STATES = new Set([2, 3, 4]);
const isGaming = (state) => GAMING_STATES.has(state);

// One line of the watcher's output: "state 3" -> 3; anything else -> null.
function parseState(line) {
  const m = /^\s*state\s+(-?\d{1,3})\s*$/i.exec(String(line || ''));
  return m ? Number(m[1]) : null;
}

// Splits a stream's chunks into whole lines.
function lineSplitter(onLine) {
  let rest = '';
  return (chunk) => {
    rest += String(chunk);
    const lines = rest.split(/\r?\n/);
    rest = lines.pop();
    if (rest.length > 4096) rest = '';
    for (const l of lines) onLine(l);
  };
}

// A change counts only once it has lasted: a game starts after onMs, and ends after offMs (a quick Alt+Tab out of a
// game does not resume the downloads and pause them again a second later).
function createDebounce({ onMs = 5000, offMs = 15000, onChange, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let reported = false;
  let target = null;
  let timer = null;
  const cancel = () => { if (timer) clearTimer(timer); timer = null; target = null; };
  return {
    push(active) {
      active = Boolean(active);
      if (active === reported) { cancel(); return; }
      if (active === target) return;
      cancel();
      target = active;
      timer = setTimer(() => { timer = null; target = null; reported = active; if (onChange) onChange(active); }, active ? onMs : offMs);
    },
    reset() { cancel(); reported = false; },
    value: () => reported,
  };
}

// The watcher. It leaves by itself when the app is gone (parent process id), so a crash never leaves it behind.
const SCRIPT = (parentPid) => `$ErrorActionPreference = 'Stop'
Add-Type -Namespace KD -Name Qn -MemberDefinition '[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);'
$last = -1
while ($true) {
  try { [void][System.Diagnostics.Process]::GetProcessById(${Number(parentPid) || 0}) } catch { exit 0 }
  $s = 0
  try { if ([KD.Qn]::SHQueryUserNotificationState([ref]$s) -ne 0) { $s = 0 } } catch { $s = 0 }
  if ($s -ne $last) { [Console]::Out.WriteLine("state $s"); [Console]::Out.Flush(); $last = $s }
  Start-Sleep -Seconds 5
}`;
const psArgs = (parentPid) => ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(SCRIPT(parentPid), 'utf16le').toString('base64')];

function createGaming({ api, log, spawnFn = spawn, syncMs = 15000, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, parentPid = process.pid, debounce: dOpts = {} } = {}) {
  let proc = null;
  let wanted = false;
  let stopped = true;
  let restarts = 0;
  let restartTimer = null;
  let syncTimer = null;
  let gamingOn = false;
  const say = (t) => { if (log) log(`gaming: ${t}`); };

  async function report(active) {
    say(active ? 'a full-screen game is in front' : 'the game is gone');
    if (!gamingOn) return;
    await api('POST', '/queue/gaming', { active });
  }
  const debounce = createDebounce({ ...dOpts, setTimer, clearTimer, onChange: (a) => { report(a).catch(() => {}); } });

  function launch() {
    restartTimer = null;
    if (proc || stopped || !wanted) return;
    const startedAt = now();
    let p;
    try {
      p = spawnFn('powershell.exe', psArgs(parentPid), { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { say(`could not start: ${e.message}`); return died(startedAt); }
    proc = p;
    say('watcher started');
    if (p.stdout) p.stdout.on('data', lineSplitter((line) => { const s = parseState(line); if (s !== null) debounce.push(isGaming(s)); }));
    if (p.stderr) p.stderr.on('data', () => { /* Add-Type noise is not news */ });
    p.on('error', (e) => say(`watcher error: ${e.message}`));
    p.on('exit', (code) => {
      if (proc !== p) return;
      proc = null;
      say(`watcher exited with ${code}`);
      died(startedAt);
    });
  }
  // A watcher that ran a good while starts over at the shortest delay; one that keeps dying waits up to a minute.
  function died(startedAt) {
    if (stopped || !wanted) return;
    if (now() - startedAt > 60000) restarts = 0;
    restarts += 1;
    restartTimer = setTimer(launch, Math.min(60000, 2000 * 2 ** (restarts - 1)));
  }
  function kill() {
    if (restartTimer) { clearTimer(restartTimer); restartTimer = null; }
    const p = proc;
    proc = null;
    if (p) { try { p.kill(); } catch { /* gone */ } }
    debounce.reset();
  }

  // Every syncMs: is gaming mode on? Start or stop the watcher to match, and tell a helper that does not know yet
  // (it was restarted, or gaming mode was just switched on while a game runs).
  async function sync() {
    if (stopped) return;
    const r = await api('GET', '/queue');
    if (stopped || r.status !== 200 || !r.data) return;
    gamingOn = Boolean(r.data.gaming && r.data.gaming.on === true);
    if (gamingOn && !wanted) { wanted = true; restarts = 0; launch(); }
    else if (!gamingOn && wanted) { wanted = false; kill(); say('gaming mode off'); }
    if (gamingOn && typeof r.data.gamingActive === 'boolean' && r.data.gamingActive !== debounce.value()) {
      await api('POST', '/queue/gaming', { active: debounce.value() });
    }
  }
  function loop() {
    syncTimer = null;
    sync().catch(() => {}).then(() => { if (!stopped) syncTimer = setTimer(loop, syncMs); });
  }

  return {
    start() { if (!stopped) return; stopped = false; loop(); },
    stop() {
      stopped = true;
      wanted = false;
      if (syncTimer) { clearTimer(syncTimer); syncTimer = null; }
      kill();
    },
    sync,
    state: () => ({ running: Boolean(proc), wanted, active: debounce.value(), restarts }),
  };
}

module.exports = { createGaming, createDebounce, parseState, isGaming, lineSplitter, psArgs };
