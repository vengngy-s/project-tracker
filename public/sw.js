// Shows a clear page when there is no internet. It never stores project data, and never serves an old version of the app.
// Other sites can share this address on GitHub Pages, so the name is ours alone, and only our own caches are ever removed.
const OURS = 'project-tracker-';
const CACHE = `${OURS}offline-v2`;
const PAGE = new URL('offline.html', self.location).href, LOGO = new URL('logo.png', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([PAGE, LOGO])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.startsWith(OURS)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  // Only opening a page is handled here. Everything else goes straight to the network.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(PAGE)));
  else if (e.request.url === LOGO) e.respondWith(fetch(e.request).catch(() => caches.match(LOGO)));
});
