/* global clients */
// Lightweight PWA Service Worker — static shell caching + push notifications.
// Strictly NetworkOnly for all Supabase Auth/REST/RPC/Storage, Stripe, and API calls.

const CACHE_NAME = 'nips-shell-v1';
const SHELL_ASSETS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/favicon.jpg',
];

const STATIC_EXT_REGEX = /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|webmanifest)$/i;

function isNetworkOnlyRequest(request, url) {
  // Never intercept non-GET requests (auth logins, mutations, Stripe checkout POSTs, webhooks)
  if (request.method !== 'GET') return true;

  // Never intercept cross-origin requests (Supabase Auth/REST/RPC/Storage, Stripe, Formspree, GA)
  if (url.origin !== self.location.origin) return true;

  // Never cache API, auth, functions, or webhook paths even on same origin
  if (
    url.pathname.startsWith('/auth') ||
    url.pathname.startsWith('/rest') ||
    url.pathname.startsWith('/storage') ||
    url.pathname.startsWith('/functions') ||
    url.pathname.startsWith('/api') ||
    url.pathname.startsWith('/webhooks')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith('nips-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (isNetworkOnlyRequest(request, url)) {
    return;
  }

  // Never cache authenticated portal/admin HTML navigations; keep live session state fresh
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    return;
  }

  // Cache hashed Vite build assets (immutable) and static shell icons/images
  if (url.pathname.startsWith('/assets/') || STATIC_EXT_REGEX.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached && url.pathname.startsWith('/assets/')) {
          return cached;
        }
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

// Push notification handlers
self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json() || {};
    } catch {
      const text = typeof event.data.text === 'function' ? event.data.text() : '';
      data = text ? { body: text } : {};
    }
  }
  const title = data.title || '🔨 New Lead!';
  const options = {
    body: data.body || 'You have a new Name Your Price submission. Sign in to view.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: 'nyp-notification',
    renotify: true,
    data: { url: data.url || '/admin' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/admin';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes('/admin') && 'focus' in client) {
          return client.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
