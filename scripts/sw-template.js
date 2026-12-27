/* Platzhalter werden durch make-sw.mjs nach dem Vite-Build ersetzt. */
const VERSION = __BUILD_VERSION__;
const FILES = __PRECACHE_FILES__;
const SCOPE = self.registration.scope;
const PREFIX = `banknotenalbum:${SCOPE}:`;
const CACHE = PREFIX + VERSION;
const INDEX = new URL('index.html', SCOPE).href;
const URLS = new Set(FILES.map(file => new URL(file, SCOPE).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Keine veraltete index.html aus dem normalen HTTP-Cache übernehmen.
    await cache.addAll([...URLS].map(url => new Request(url, { cache: 'reload' })));
  })());
  // Kein skipWaiting: Updates erst übernehmen, wenn alle alten App-Fenster zu sind.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isEntry = request.mode === 'navigate' && (
    url.origin + url.pathname === SCOPE || url.origin + url.pathname === INDEX
  );
  if (!isEntry && !URLS.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(isEntry ? INDEX : request) || await fetch(request);
  })());
});
