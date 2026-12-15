/**
 * Service worker: keeps a full copy of the app so it opens with no network (in the gym basement).
 *
 * Every version of the app gets its own cache, filled in one go at install time and then served
 * as-is. A phone therefore always runs one complete version, never a mix of old and new files.
 * The deploy workflow stamps the commit id into BUILD, so each deploy is a new version on its own.
 * When testing locally, bump VERSION after changing files.
 */
const VERSION = 7;
const BUILD = '__BUILD__';
const CACHE = `gym-log-v${VERSION}-${BUILD}`;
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
  './js/sound.js',
  './js/screen-train.js',
  './js/screen-paste.js',
  './js/screen-history.js',
  './js/screen-progress.js',
  './js/screen-body.js',
  './js/screen-settings.js',
  './js/workout.js',
  './js/sets-ui.js',
  './js/week-ui.js',
  './js/cardio.js',
  './js/screen-cardio.js',
  './js/progress-cardio.js',
  './js/editor.js',
  './js/util.js',
  './js/library.js',
  './js/parser.js',
  './js/store.js',
  './js/stats.js',
  './js/report.js',
  './js/programs.js',
  './js/screen-programs.js',
  './js/screen-template.js',
  './js/rx-editor.js',
  './js/screen-program-edit.js',
  './data/programs.json',
  './js/chart.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's HTTP cache (GitHub Pages lets it keep files for 10 min),
  // which could otherwise hand us old files for the new version.
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Serve this version's copy; go to the network only for files it doesn't have.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: true });
    if (cached) return cached;
    try { return await fetch(req); } catch { return Response.error(); }
  })());
});
