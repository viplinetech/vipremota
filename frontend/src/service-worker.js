/* eslint-disable no-restricted-globals */
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate, NetworkFirst, CacheFirst } from 'workbox-strategies';

clientsClaim();

// Precache everything Webpack's build emitted (app shell: JS/CSS bundles, etc).
precacheAndRoute(self.__WB_MANIFEST);

const fileExtensionRegexp = new RegExp('/[^/?]+\\.[^/]+$');

// Serve index.html for navigation requests (client-side routing), except for
// requests that look like they're for a static file or an API/admin path.
registerRoute(
  ({ request, url }) => {
    if (request.mode !== 'navigate') return false;
    if (url.pathname.startsWith('/_')) return false;
    if (url.pathname.match(fileExtensionRegexp)) return false;
    return true;
  },
  createHandlerBoundToURL(process.env.PUBLIC_URL + '/index.html')
);

// Job data, settings, and other API reads: try the network first so users
// always see fresh listings when online, falling back to the last-known
// response when offline instead of failing outright.
registerRoute(
  ({ url }) => url.origin !== self.location.origin && url.pathname.startsWith('/api'),
  new NetworkFirst({
    cacheName: 'vipremota-api',
    networkTimeoutSeconds: 8,
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 60 * 60 })],
  })
);
registerRoute(
  ({ url }) => url.pathname.startsWith('/api'),
  new NetworkFirst({
    cacheName: 'vipremota-api',
    networkTimeoutSeconds: 8,
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 60 * 60 })],
  })
);

// Images: cache-first, they rarely change once fetched (company logos, brand assets).
registerRoute(
  ({ request }) => request.destination === 'image',
  new CacheFirst({
    cacheName: 'vipremota-images',
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  })
);

// Fonts and other static assets: stale-while-revalidate for a fast repeat load
// that still quietly updates in the background.
registerRoute(
  ({ request }) => request.destination === 'style' || request.destination === 'font' || request.destination === 'script',
  new StaleWhileRevalidate({ cacheName: 'vipremota-static-resources' })
);

// Allow the web app to trigger skipWaiting via
// registration.waiting.postMessage({type: 'SKIP_WAITING'}) once the user
// confirms an "update available" prompt.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── Push notifications ───────────────────────────────────────────────────
// Fired even when the app is fully closed. Shows a real system notification
// and, where the Badging API is supported, updates the number on the home
// screen app icon so it behaves like a native app's unread count.
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload;
  try { payload = event.data.json(); } catch { payload = { title: 'VipRemota', body: event.data.text() }; }

  const { title = 'VipRemota', body = '', url = '/', badgeCount } = payload;

  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body,
      icon: '/logo192.png',
      badge: '/logo192.png',
      data: { url },
      tag: 'vipremota-notification',
      renotify: true,
    });
    if ('setAppBadge' in self.navigator && typeof badgeCount === 'number') {
      if (badgeCount > 0) self.navigator.setAppBadge(badgeCount).catch(() => {});
      else self.navigator.clearAppBadge().catch(() => {});
    }
  })());
});

// Clicking the notification focuses an existing tab if one is open,
// otherwise opens a new one at the relevant URL.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil((async () => {
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = allClients.find((c) => c.url.includes(self.location.origin));
    if (existing) {
      existing.focus();
      existing.navigate(targetUrl);
    } else {
      self.clients.openWindow(targetUrl);
    }
  })());
});
