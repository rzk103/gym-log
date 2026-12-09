/**
 * Service worker: caches the app shell so the app opens with no network (in the gym basement).
 * Strategy: cache-first for our own files, refreshed in the background (stale-while-revalidate).
 * Bump CACHE when you change files, so phones pick up the new version.
 */
const CACHE = 'gym-log-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/core.js',
  './js/ui.js',
  './js/icons.js',
  './js/numpad.js',
  './js/swipe.js',
  './js/rest.js',
  './js/screen-train.js',
  './js/screen-paste.js',
  './js/screen-history.js',
  './js/screen-progress.js',
  './js/screen-body.js',
  './js/screen-settings.js',
  './js/workout.js',
  './js/editor.js',
  './js/util.js',
  './js/library.js',
  './js/parser.js',
  './js/store.js',
  './js/stats.js',
  './js/report.js',
  './js/chart.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (cached) { event.waitUntil(network); return cached; }
      const res = await network;
      return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    }),
  );
});
