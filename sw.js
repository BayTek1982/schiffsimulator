/* Schiff-Simulator – erst das Netz, sonst der Zwischenspeicher (läuft dann auch ohne Verbindung) */
const CACHE = 'schiff-v1';
const FILES = [
  "./",
  "index.html",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "js/audio.js",
  "js/fx.js",
  "js/gfx.js",
  "js/harbor.js",
  "js/input.js",
  "js/main.js",
  "js/missions.js",
  "js/post.js",
  "js/ship-model.js",
  "js/ship.js",
  "js/util.js",
  "js/water.js",
  "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then((r) => { if (r && (r.ok || r.type === 'opaque')) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
