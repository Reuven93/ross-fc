// Offline cache: the game works without internet after the first visit.
const V = 'rossfc27-v3';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/match.js', 'js/render.js', 'js/audio.js', 'js/input.js', 'js/ui.js', 'js/data.js', 'js/data-pl.js', 'js/data-ucl.js', 'js/store.js', 'js/cards.js', 'js/looks.js', 'js/photos.js', 'js/portrait.js', 'js/career.js', 'js/net.js', 'js/netui.js', 'js/netplay.js', 'js/vendor/qr.js', 'js/vendor/qrcode.js', 'js/vendor/jsqr.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// network first (so updates arrive), cache when offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
