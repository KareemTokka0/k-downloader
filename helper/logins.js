'use strict';
// Site logins (HTTP authentication) for plain-file downloads, like IDM's "Site logins".
// logins.json holds [{ id, host, user, secret }]: `secret` is the password encrypted with Windows DPAPI for this
// Windows user (ProtectedData, CurrentUser), base64. The password goes to PowerShell on stdin only; it is never in a
// command line, never written to disk in the clear, never logged. Decrypted passwords live in memory only.

const fs = require('fs');
const crypto = require('crypto');
const { powershell } = require('./ps.js');

// Base64 in, base64 out: the password's UTF-8 bytes never pass through the console's code page.
const PROTECT = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $i=[Console]::In.ReadToEnd().Trim(); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($i),$null,'CurrentUser'))";
const UNPROTECT = "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $i=[Console]::In.ReadToEnd().Trim(); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String($i),$null,'CurrentUser'))";

// A host name like files.example.com (or an IPv4 address). No scheme, port, path or wildcard.
const HOST = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
const validHost = (h) => typeof h === 'string' && HOST.test(h.trim().toLowerCase());
// Basic auth: the user name cannot hold ':'; neither may hold a line break (aria2 reads its input file by lines).
const validUser = (u) => typeof u === 'string' && u.length >= 1 && u.length <= 200 && !/[:\u0000-\u001f\u007f]/.test(u);
const validPassword = (p) => typeof p === 'string' && p.length >= 1 && p.length <= 1000 && !/[\u0000-\u001f\u007f]/.test(p);

function create(file) {
  const plain = new Map(); // id -> password, this process only
  // Every password (and Basic token) this process has held, so mask() still hides one whose login was deleted.
  const secrets = new Set();
  const remember = (user, pw) => { for (const t of [pw, encodeURIComponent(pw), Buffer.from(`${user}:${pw}`).toString('base64')]) if (t && t.length >= 3) secrets.add(t); };
  const load = () => {
    try {
      const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
      return (Array.isArray(j) ? j : []).filter((x) => x && /^[a-f0-9]{12}$/.test(x.id) && validHost(x.host) && validUser(x.user) && typeof x.secret === 'string' && x.secret.length > 8);
    } catch { return []; }
  };
  let list = load();
  const save = () => {
    const next = `${file}.tmp`;
    fs.writeFileSync(next, JSON.stringify(list, null, 1));
    fs.renameSync(next, file);
  };
  const publicList = () => list.map((x) => ({ id: x.id, host: x.host, user: x.user }));

  async function add({ host, user, password }) {
    if (!validHost(host)) throw Object.assign(new Error('The site must be a host name like files.example.com (no http://, port or path).'), { http: 400 });
    if (!validUser(user)) throw Object.assign(new Error('The user name must be 1 to 200 characters, without ":" or line breaks.'), { http: 400 });
    if (!validPassword(password)) throw Object.assign(new Error('The password must be 1 to 1000 characters, without line breaks.'), { http: 400 });
    const h = host.trim().toLowerCase();
    let secret;
    try { secret = await powershell(PROTECT, Buffer.from(password, 'utf8').toString('base64')); } catch (e) {
      throw Object.assign(new Error(`Windows could not encrypt the password (${e.message}).`), { http: 500 });
    }
    if (!/^[A-Za-z0-9+/=]{16,}$/.test(secret)) throw Object.assign(new Error('Windows could not encrypt the password.'), { http: 500 });
    // One login per site and user name: a new password replaces the old one.
    for (const x of list.filter((y) => y.host === h && y.user === user)) plain.delete(x.id);
    list = list.filter((y) => !(y.host === h && y.user === user));
    const entry = { id: crypto.randomBytes(6).toString('hex'), host: h, user, secret };
    list.push(entry);
    save();
    plain.set(entry.id, password);
    remember(user, password);
    return { id: entry.id, host: entry.host, user: entry.user };
  }

  function remove(id) {
    const before = list.length;
    list = list.filter((x) => x.id !== id);
    plain.delete(id);
    if (list.length === before) return false;
    save();
    return true;
  }

  // The login for a link: its host is the stored host or a subdomain of it; the most specific one wins.
  function match(url) {
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
    const hits = list.filter((x) => host === x.host || host.endsWith(`.${x.host}`));
    return hits.sort((a, b) => b.host.length - a.host.length)[0] || null;
  }

  // { id, user, password } for a link, or null. Decrypted once, then kept in memory.
  async function credentials(url) {
    const entry = match(url);
    if (!entry) return null;
    if (!plain.has(entry.id)) {
      const out = await powershell(UNPROTECT, entry.secret);
      plain.set(entry.id, Buffer.from(out, 'base64').toString('utf8'));
      remember(entry.user, plain.get(entry.id));
    }
    return { id: entry.id, user: entry.user, password: plain.get(entry.id) };
  }

  // Any known password (and its Basic token) in a text becomes ••••.
  function mask(text) {
    let s = String(text === undefined || text === null ? '' : text);
    for (const t of [...secrets].sort((a, b) => b.length - a.length)) s = s.split(t).join('••••');
    return s;
  }

  return { list: publicList, add, remove, match, credentials, mask };
}

module.exports = { create, validHost };
