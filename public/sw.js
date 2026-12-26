// Shows a clear page when there is no internet. It never stores project data, and never serves an old version of the app.
const CACHE = 'offline-v1';
const FILES = ['/offline.html', '/logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  // Only opening a page is handled here. Everything else goes straight to the network.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
  else if (new URL(e.request.url).pathname === '/logo.png') e.respondWith(fetch(e.request).catch(() => caches.match('/logo.png')));
});
