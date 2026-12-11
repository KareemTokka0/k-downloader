'use strict';
// Sounds for a finished download, a failed one and a finished queue (K2): Windows' own sounds from C:\Windows\Media,
// played by a hidden PowerShell (no window, no console). Each event tries a few files in order, so a trimmed-down
// Windows that lacks one still plays something; when none exists the event is silent.

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(process.env.SystemRoot || process.env.windir || 'C:\\Windows', 'Media');
const FILES = {
  done: ['Windows Notify System Generic.wav', 'Windows Notify.wav', 'notify.wav', 'Windows Ding.wav', 'ding.wav'],
  failed: ['Windows Critical Stop.wav', 'Windows Exclamation.wav', 'Windows Ding.wav', 'ding.wav'],
  queueDone: ['tada.wav', 'chimes.wav', 'Windows Notify Calendar.wav', 'Windows Notify.wav'],
};
const EVENTS = Object.keys(FILES);
const defaults = () => ({ done: true, failed: true, queueDone: true });

// Settings may hold a partial or broken object; every event comes back as a boolean, on unless switched off.
function normalize(s) {
  const out = defaults();
  if (s && typeof s === 'object') for (const k of EVENTS) if (typeof s[k] === 'boolean') out[k] = s[k];
  return out;
}

function fileFor(event, { media = MEDIA, exists = fs.existsSync } = {}) {
  for (const name of FILES[event] || []) {
    const p = path.join(media, name);
    if (exists(p)) return p;
  }
  return '';
}

function createSounds({ getPrefs, log, media = MEDIA, run } = {}) {
  let lastAt = 0;
  // The file goes in an environment variable, so no path is ever quoted into the command line.
  const play = run || ((file) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', '(New-Object Media.SoundPlayer $env:KD_WAV).PlaySync()'], {
      env: { ...process.env, KD_WAV: file }, windowsHide: true, stdio: 'ignore',
    });
    p.on('error', (e) => { if (log) log(`sound: ${e.message}`); });
    const t = setTimeout(() => { try { p.kill(); } catch { /* gone */ } }, 15000);
    p.on('exit', () => clearTimeout(t));
  });
  return {
    // Several events at once (ten files done in the same second) make one sound, not ten; the end of a queue, which
    // comes right after its last file, always plays.
    play(event) {
      if (!EVENTS.includes(event)) return false;
      if (getPrefs && !normalize(getPrefs())[event]) return false;
      const now = Date.now();
      if (event !== 'queueDone' && now - lastAt < 1500) return false;
      const file = fileFor(event, { media });
      if (!file) return false;
      lastAt = now;
      try { play(file); } catch (e) { if (log) log(`sound: ${e.message}`); return false; }
      return true;
    },
  };
}

module.exports = { createSounds, normalize, fileFor, EVENTS, FILES };
