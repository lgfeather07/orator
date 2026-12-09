// Keeps Orator's own files on the device, so the app still opens when a building's wifi is down.
// Only Orator's pages, scripts, styles, fonts and images are stored: never Supabase or any other site's data.
// Tournament data for offline use is kept by the app itself (store.tsx); ballots wait in an outbox (offlineBallots.ts).
const CACHE = 'orator-app-v1';
const PAGE = '/index.html';

// The page names its scripts and styles; store those with it.
async function storeApp() {
  const cache = await caches.open(CACHE);
  const response = await fetch('/', { cache: 'no-cache' });
  if (!response.ok) return;
  const html = await response.clone().text();
  await cache.put(PAGE, response);
  const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map(match => match[1]).filter(path => !path.startsWith('//'));
  await Promise.all(files.map(path => cache.add(path).catch(() => undefined)));
}

self.addEventListener('install', event => {
  event.waitUntil(storeApp().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('orator-app-') && name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: the newest copy when online, the stored copy when not. Every route lives in the one page (#/...).
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok && url.pathname === '/') (await caches.open(CACHE)).put(PAGE, response.clone());
        return response;
      } catch {
        return (await caches.match(PAGE)) ?? Response.error();
      }
    })());
    return;
  }

  // Built files have a fingerprint in their name, so a stored copy never goes stale.
  if (url.pathname.startsWith('/assets/') || url.pathname === '/favicon.svg') {
    event.respondWith((async () => {
      const stored = await caches.match(request);
      if (stored) return stored;
      const response = await fetch(request);
      if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
      return response;
    })());
  }
});
