const CACHE_NAME = 'yoshiafk-2048-v13';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/styles/main.css',
  '/src/prng.js',
  '/src/engine.js',
  '/src/icons.js',
  '/src/monsters.js',
  '/src/rewards.js',
  '/src/trophy-card.js',
  '/src/quest.js',
  '/src/profile.js',
  '/src/sound.js',
  '/src/particles.js',
  '/src/battle.js',
  '/src/bot.js',
  '/src/app.js',
  '/icons/favicon.svg',
  '/favicon.ico',
  '/icons/favicon-32.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept Battle multiplayer API or Vercel Web Analytics endpoints
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_vercel/'))
  ) {
    return;
  }

  if (url.origin === self.location.origin) {
    // Cache-first for static icons (immutable visuals)
    if (url.pathname.startsWith('/icons/') || url.pathname === '/favicon.ico') {
      event.respondWith(
        caches.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, copy));
            }
            return res;
          });
        })
      );
      return;
    }

    // Network-first with fast offline cache fallback for HTML, CSS, and JS
    // so updates & bugfixes take effect immediately when online.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            const cacheKey = request.mode === 'navigate' ? '/index.html' : request;
            caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
          }
          return response;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('/index.html');
          }
          return caches.match(request);
        })
    );
    return;
  }

  // Runtime cache for Google Fonts
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => new Response('', { status: 408 }));
      })
    );
  }
});
