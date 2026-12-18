const CACHE_NAME = 'keysense-v6';
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg'];
const TAILWIND_CDN = 'https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(ASSETS).then(() =>
          fetch(new Request(TAILWIND_CDN, { mode: 'no-cors' }))
            .then((res) => {
              if (res && (res.status === 200 || res.type === 'opaque')) {
                return cache.put(TAILWIND_CDN, res);
              }
            })
            .catch(() => {})
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Cache-first for Tailwind CDN (opaque no-cors) and immutable Salamander Yamaha C5 audio samples
// so styling and Grand Piano work 100% offline; network-first for app shell with offline fallback.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url;

  if (url === TAILWIND_CDN) {
    event.respondWith(
      caches.match(TAILWIND_CDN).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(TAILWIND_CDN, copy)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  if (url.includes('/salamander/') && url.endsWith('.mp3')) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request).then((res) => {
        if (res && res.status === 200 && res.type !== 'opaque') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type !== 'opaque') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return undefined;
        })
      )
  );
});
