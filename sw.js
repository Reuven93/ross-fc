// Offline cache: the game works without internet after the first visit.
// Every request asks the server "is this file still current?" (cache: 'no-cache'), so after an update
// the iPad never mixes old and new files (GitHub Pages lets browsers keep files 10 min otherwise).
const V = 'rossfc27-v6';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/match.js', 'js/render.js', 'js/audio.js', 'js/input.js', 'js/ui.js', 'js/data.js', 'js/data-pl.js', 'js/data-ucl.js', 'js/store.js', 'js/cards.js', 'js/looks.js', 'js/photos.js', 'js/portrait.js', 'js/career.js', 'js/net.js', 'js/netui.js', 'js/netplay.js', 'js/vendor/qr.js', 'js/vendor/qrcode.js', 'js/vendor/jsqr.js',
  'js/view3d.js', 'js/vendor/three/three.module.min.js', 'js/vendor/three/three.core.min.js', 'js/vendor/three/GLTFLoader.js', 'js/vendor/three/SkeletonUtils.js', 'js/vendor/three/BufferGeometryUtils.js', 'models/player.glb'];
// one missing file must not stop the whole install
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then(c => Promise.all(FILES.map(f => fetch(f, { cache: 'no-cache' }).then(r => r.ok && c.put(f, r)).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// network first (fresh copy, checked with the server), cache only when offline
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(req, copy)); } return r; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || Response.error())));
});
