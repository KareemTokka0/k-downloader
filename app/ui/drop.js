'use strict';
// The drop box (app/dropbox.js): drop a link here to download it; drag to move; double-click opens the app.
const box = document.getElementById('box');
const line = document.getElementById('line');
let L = 'en';
const T = { en: { drop: 'Drop a link', got: 'Taken', hint: 'K Downloader: drop a link here to download it. Double-click: open. Right-click: hide.' }, ar: { drop: 'اسحب رابط', got: 'اتاخد', hint: 'K Downloader: اسحب رابط هنا عشان يتحمّل. دبل كليك: افتح. كليك يمين: خبّي.' } };
const speed = (b) => (b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB/s` : `${Math.max(1, Math.round(b / 1024))} KB/s`);
let flashUntil = 0;
async function stats() {
  if (Date.now() < flashUntil) return;
  const s = await window.kdp.stats();
  line.textContent = !s || s.offline || !s.running ? T[L].drop : `${s.percent != null ? `${s.percent}% · ` : ''}${speed(s.speed || 0)}`;
}
// Dropping: the link comes as a uri-list (from a browser) or plain text.
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('over'); });
document.addEventListener('dragleave', () => box.classList.remove('over'));
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  box.classList.remove('over');
  const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '';
  if (await window.kdp.drop(text)) { flashUntil = Date.now() + 2000; line.textContent = T[L].got; box.classList.add('got'); setTimeout(() => box.classList.remove('got'), 1200); }
});
// Moving: the box follows the mouse while the button is held.
let drag = null;
box.addEventListener('pointerdown', (e) => { if (e.button !== 0) return; drag = { x: e.screenX, y: e.screenY, moved: false }; box.setPointerCapture(e.pointerId); });
box.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.screenX - drag.x; const dy = e.screenY - drag.y;
  if (!dx && !dy) return;
  drag.x = e.screenX; drag.y = e.screenY; drag.moved = true;
  window.kdp.move(dx, dy);
});
box.addEventListener('pointerup', () => { if (drag && drag.moved) window.kdp.moved(); drag = null; });
box.addEventListener('dblclick', () => window.kdp.open());
box.addEventListener('contextmenu', (e) => { e.preventDefault(); window.kdp.menu(); });
window.kdp.init().then((c) => {
  L = c && c.lang === 'ar' ? 'ar' : 'en';
  box.title = T[L].hint;
  stats();
  setInterval(stats, 2000);
});
