// Einmalige Ablösung früherer Album-Installationen. Die neue App registriert keinen Worker.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const prefix = `banknotenalbum:${self.registration.scope}:`;
  try {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(prefix)).map(k => caches.delete(k)));
  } finally {
    await self.registration.unregister();
  }
})()));
