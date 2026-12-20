const CACHE = 'horrormeet-v75';
const PAGES = 'horrormeet-pages-v1';
const SHELL = ['./index.html', './offline.html', './signin.html', './join.html', './styles.css?v=30', './app.js?v=35', './nav.js?v=11', './pwa.js?v=1', './search.html', './press.html', './rules.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const MAX_PAGES = 60;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PAGES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
async function trim() {
  const c = await caches.open(PAGES);
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_PAGES; i++) await c.delete(keys[i]);
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // never cache API calls
  if (req.mode === 'navigate') {
    // pages: network first, remember the last 60 visited so they open offline
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put(req, copy)).then(trim); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./offline.html'))));
    return;
  }
  e.respondWith(fetch(req).catch(() => caches.match(req)));
});
