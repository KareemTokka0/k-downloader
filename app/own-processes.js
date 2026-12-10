'use strict';
// The programs of ours still running from the install folder: the download helper that Claude Code's MCP server
// starts (resources\bin\node.exe) and its yt-dlp / aria2 / ffmpeg children. They hold files the installer must
// replace; on 10 Dec 2026 five of them made the silent installer hang and the app never came back.
// The app's own Electron processes ("K Downloader.exe") are left alone: the app quits by itself.
const { execFileSync } = require('child_process');

function list(dir) {
  const d = String(dir).replace(/[\\/]+$/, '').replace(/'/g, "''") + '\\';
  const ps = "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('" + d +
    "', 'OrdinalIgnoreCase') -and -not $_.ExecutablePath.EndsWith('\\K Downloader.exe', 'OrdinalIgnoreCase') } | " +
    "ForEach-Object { '' + $_.ProcessId + '|' + $_.Name }";
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
  return out.split(/\r?\n/).filter(Boolean).map((l) => { const [pid, name] = l.split('|'); return { pid: Number(pid), name }; }).filter((p) => p.pid && p.pid !== process.pid);
}

function stop(dir) {
  try { for (const p of list(dir)) { try { process.kill(p.pid); } catch { /* already gone */ } } } catch { /* the installer still runs */ }
}

module.exports = { list, stop };
