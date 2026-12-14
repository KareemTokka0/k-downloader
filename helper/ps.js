'use strict';
// Runs one short PowerShell command, hidden. The command is plain text in the arguments (no script file, no encoded
// command, no execution-policy change); anything secret goes in on stdin, never in the command line, and nothing is
// written to disk. Commands must not contain double quotes.

const { spawn } = require('child_process');

function powershell(script, input = '', timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    if (script.includes('"')) { reject(new Error('PowerShell command with a double quote')); return; }
    let proc;
    try {
      proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    } catch (e) { reject(e); return; }
    let out = '';
    let err = '';
    const timer = setTimeout(() => { try { proc.kill(); } catch { /* gone */ } reject(new Error('PowerShell did not answer in time.')); }, timeoutMs);
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');
    proc.stdout.on('data', (d) => { out += d; });
    proc.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    proc.on('error', (e) => { clearTimeout(timer); reject(e); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out.trim());
      else reject(new Error((err.trim().split(/\r?\n/)[0] || `PowerShell exited with code ${code}`).slice(0, 300)));
    });
    proc.stdin.on('error', () => {});
    proc.stdin.end(input);
  });
}

module.exports = { powershell };
