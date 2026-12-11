'use strict';
// Gaming mode (K10) and sounds (K2): the watcher's output is read right, a change counts only once it has lasted,
// the helper hears about it only while gaming mode is on, a dead watcher comes back, and every sound event finds a
// file. A fake process and a fake clock stand in for PowerShell and time: nothing is spawned and nothing plays.
// Run: node tests/gaming-test.js
const assert = require('assert');
const path = require('path');
const { EventEmitter } = require('events');
const { createGaming, createDebounce, parseState, isGaming, lineSplitter, psArgs } = require(path.join(__dirname, '..', 'app', 'gaming.js'));
const { createSounds, normalize, fileFor } = require(path.join(__dirname, '..', 'app', 'sounds.js'));

const tests = [];
const check = (name, fn) => tests.push([name, fn]);

// A clock that only moves when told to.
function fakeClock() {
  let t = 0;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => t,
    set: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: t + ms }); return id; },
    clear: (id) => { timers.delete(id); },
    async advance(ms) {
      const end = t + ms;
      for (;;) {
        const next = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        t = next[1].at;
        next[1].fn();
        await new Promise((r) => setImmediate(r));
      }
      t = end;
      await new Promise((r) => setImmediate(r));
    },
    pending: () => timers.size,
  };
}
function fakeProc() {
  const p = new EventEmitter();
  p.stdout = new EventEmitter();
  p.stderr = new EventEmitter();
  p.killed = false;
  p.kill = () => { if (p.killed) return; p.killed = true; setImmediate(() => p.emit('exit', null)); };
  p.say = (text) => p.stdout.emit('data', Buffer.from(text));
  return p;
}
const tick = () => new Promise((r) => setImmediate(r));

check('the watcher lines are read', () => {
  assert.strictEqual(parseState('state 3'), 3);
  assert.strictEqual(parseState('  state 5\r'), 5);
  assert.strictEqual(parseState('STATE 2'), 2);
  for (const bad of ['', 'state', 'state x', 'Add-Type: error', 'state 3 extra', null, undefined]) assert.strictEqual(parseState(bad), null, String(bad));
  assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7, 0].map(isGaming), [false, true, true, true, false, false, false, false]);
  const got = [];
  const feed = lineSplitter((l) => got.push(l));
  feed('state 5\r\nsta'); feed('te 3\n'); feed('state 2');
  assert.deepStrictEqual(got, ['state 5', 'state 3']);
  feed('\n');
  assert.deepStrictEqual(got, ['state 5', 'state 3', 'state 2']);
});

check('the PowerShell is hidden and asks SHQueryUserNotificationState', () => {
  const args = psArgs(1234);
  assert.ok(args.includes('-NonInteractive') && args.includes('-NoProfile'));
  assert.strictEqual(args[args.indexOf('-WindowStyle') + 1], 'Hidden');
  const script = Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le');
  assert.ok(script.includes('SHQueryUserNotificationState'));
  assert.ok(script.includes('GetProcessById(1234)'), 'leaves when the app is gone');
  assert.ok(script.includes('Start-Sleep -Seconds 5'));
});

check('a change counts only once it has lasted', async () => {
  const c = fakeClock();
  const seen = [];
  const d = createDebounce({ onMs: 5000, offMs: 15000, onChange: (a) => seen.push(a), setTimer: c.set, clearTimer: c.clear });
  d.push(true); await c.advance(4000);
  assert.deepStrictEqual(seen, []);
  d.push(false); await c.advance(10000); // a blink: back before it counted
  assert.deepStrictEqual(seen, []);
  d.push(true); d.push(true); await c.advance(5000);
  assert.deepStrictEqual(seen, [true]);
  assert.strictEqual(d.value(), true);
  d.push(false); await c.advance(10000); d.push(true); await c.advance(30000); // a quick Alt+Tab
  assert.deepStrictEqual(seen, [true]);
  d.push(false); await c.advance(15000);
  assert.deepStrictEqual(seen, [true, false]);
  d.push(true); d.reset(); await c.advance(10000);
  assert.deepStrictEqual(seen, [true, false]);
  assert.strictEqual(c.pending(), 0);
});

// The whole watcher: fake helper, fake PowerShell, fake clock.
function rig({ on = true, gamingActive } = {}) {
  const c = fakeClock();
  const procs = [];
  const posts = [];
  const helper = { on, gamingActive };
  const api = async (method, route, body) => {
    if (method === 'GET' && route === '/queue') return { status: 200, data: { gaming: { on: helper.on, limit: 100, pause: false }, ...(helper.gamingActive === undefined ? {} : { gamingActive: helper.gamingActive }) } };
    if (method === 'POST' && route === '/queue/gaming') { posts.push(body.active); if (helper.gamingActive !== undefined) helper.gamingActive = body.active; return { status: 200, data: {} }; }
    return { status: 404, data: {} };
  };
  const spawnFn = (cmd, args, opts) => {
    assert.strictEqual(cmd, 'powershell.exe');
    assert.strictEqual(opts.windowsHide, true);
    const p = fakeProc();
    procs.push(p);
    return p;
  };
  const g = createGaming({ api, spawnFn, syncMs: 15000, setTimer: c.set, clearTimer: c.clear, now: c.now, debounce: { onMs: 5000, offMs: 15000 } });
  return { c, procs, posts, helper, g };
}

check('a game is reported to the helper while gaming mode is on', async () => {
  const { c, procs, posts, g } = rig();
  g.start(); await tick(); await tick();
  assert.strictEqual(procs.length, 1, 'one watcher');
  procs[0].say('state 5\n'); await c.advance(20000);
  assert.deepStrictEqual(posts, []);
  procs[0].say('state 3\n'); await c.advance(6000);
  assert.deepStrictEqual(posts, [true]);
  procs[0].say('state 5\n'); await c.advance(16000);
  assert.deepStrictEqual(posts, [true, false]);
  assert.strictEqual(procs.length, 1, 'still the same one process');
  g.stop(); await tick();
  assert.ok(procs[0].killed, 'killed on quit');
  assert.strictEqual(c.pending(), 0, 'no timers left');
});

check('gaming mode off: no watcher, nothing posted', async () => {
  const { c, procs, posts, helper, g } = rig({ on: false });
  g.start(); await c.advance(60000);
  assert.strictEqual(procs.length, 0);
  helper.on = true; await c.advance(15000);
  assert.strictEqual(procs.length, 1, 'started when switched on');
  procs[0].say('state 2\n');
  helper.on = false; await g.sync(); await c.advance(15000);
  assert.ok(procs[0].killed, 'stopped when switched off');
  assert.deepStrictEqual(posts, []);
  await c.advance(120000);
  assert.strictEqual(procs.length, 1, 'not restarted while off');
  g.stop();
});

check('a dead watcher comes back, slower each time', async () => {
  const { c, procs, g } = rig();
  g.start(); await tick(); await tick();
  procs[0].emit('exit', 1); await c.advance(1999);
  assert.strictEqual(procs.length, 1);
  await c.advance(1);
  assert.strictEqual(procs.length, 2, 'back after 2 s');
  procs[1].emit('exit', 1); await c.advance(3999);
  assert.strictEqual(procs.length, 2);
  await c.advance(1);
  assert.strictEqual(procs.length, 3, 'back after 4 s');
  for (let i = 0; i < 8; i++) { procs[procs.length - 1].emit('exit', 1); await c.advance(60000); }
  assert.strictEqual(procs.length, 11, 'never waits more than a minute');
  await c.advance(120000); // this one lives: the next death starts over at 2 s
  procs[procs.length - 1].emit('exit', 1); await c.advance(2000);
  assert.strictEqual(procs.length, 12);
  g.stop(); await tick();
  procs[procs.length - 1].emit('exit', 1); await c.advance(120000);
  assert.strictEqual(procs.length, 12, 'not restarted after quit');
});

check('a helper that forgot (restarted) is told again', async () => {
  const { c, procs, posts, helper, g } = rig({ gamingActive: false });
  g.start(); await tick(); await tick();
  procs[0].say('state 3\n'); await c.advance(6000);
  assert.deepStrictEqual(posts, [true]);
  helper.gamingActive = false; await c.advance(15000);
  assert.deepStrictEqual(posts, [true, true]);
  await c.advance(30000);
  assert.deepStrictEqual(posts, [true, true], 'nothing while it agrees');
  g.stop();
});

check('sounds: settings default on, files fall back, one sound per burst', () => {
  assert.deepStrictEqual(normalize(undefined), { done: true, failed: true, queueDone: true });
  assert.deepStrictEqual(normalize({ done: false, failed: 'no', extra: 1 }), { done: false, failed: true, queueDone: true });
  const have = new Set([path.join('M', 'Windows Ding.wav'), path.join('M', 'chimes.wav')]);
  const exists = (p) => have.has(p);
  assert.strictEqual(fileFor('done', { media: 'M', exists }), path.join('M', 'Windows Ding.wav'));
  assert.strictEqual(fileFor('queueDone', { media: 'M', exists }), path.join('M', 'chimes.wav'));
  assert.strictEqual(fileFor('failed', { media: 'M', exists: () => false }), '');
  assert.strictEqual(fileFor('nope', { media: 'M', exists }), '');
  const played = [];
  let prefs = { done: true, failed: false };
  const s = createSounds({ getPrefs: () => prefs, run: (f) => played.push(path.basename(f)) });
  assert.strictEqual(s.play('failed'), false, 'switched off');
  const real = fileFor('done') !== '';
  if (real) {
    assert.strictEqual(s.play('done'), true);
    assert.strictEqual(s.play('done'), false, 'a burst makes one sound');
    assert.strictEqual(s.play('queueDone'), fileFor('queueDone') !== '', 'the end of a queue always plays');
    prefs = { queueDone: false };
    assert.strictEqual(s.play('queueDone'), false);
    for (const e of ['done', 'failed', 'queueDone']) assert.ok(fileFor(e), `a Windows sound for ${e}`);
  }
  assert.strictEqual(s.play('bogus'), false);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}\n     ${e && e.stack || e}`); }
  }
  console.log(failed ? `${failed} failed` : `all ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
