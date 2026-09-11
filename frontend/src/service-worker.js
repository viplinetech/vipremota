/* eslint-disable no-restricted-globals */
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate, NetworkFirst, CacheFirst } from 'workbox-strategies';

clientsClaim();

// Precache everything Webpack's build emitted (app shell: JS/CSS bundles, etc).
//
// `directoryIndex: null` is the actual fix for the white-screen reload
// loop this entire investigation was chasing - Workbox's precaching
// module has a DEFAULT behavior (directoryIndex: 'index.html') that
// automatically treats any directory-style navigation, including the
// bare root '/', as equivalent to '/index.html' and serves CRA's own
// cached shell for it. This happens inside precacheAndRoute's own
// internal routing, BEFORE any of the custom registerRoute rules below
// ever get a chance to run - confirmed live via the precache manifest
// itself (contains {url:'/index.html'}) and a Network-tab trace showing
// '/' repeatedly served by "(ServiceWorker)" with CRA's own
// main.[hash].js/css, on a device that had never visited the site
// before. Every previous fix in this file (the navigation-rule CRA_PREFIXES
// check, the asset-caching isNextAsset check, narrower registration
// scopes) operated at a level below this default and could never have
// touched it - '/' was never actually reaching those rules to begin with.
precacheAndRoute(self.__WB_MANIFEST, { directoryIndex: null });

const fileExtensionRegexp = new RegExp('/[^/?]+\\.[^/]+$');

// This service worker registers at scope '/' - the whole origin, not just
// CRA's own pages - because in production Nginx serves both this CRA app
// and the separate Next.js app from one shared domain (see deploy/nginx.conf).
// The old matcher here treated ANY navigation as "ours" as long as it wasn't
// a file or a Next.js internal path, which meant navigating to a genuinely
// Next.js-owned page (/login, /jobs, /pricing, the landing page, etc. - most
// visibly right after logout, which hard-navigates to /login) got hijacked:
// this service worker served CRA's own cached index.html instead of letting
// the request reach Next.js, React Router found no matching route, bounced
// to RedirectToNext, which got hijacked again on its own retry - an infinite
// white-page reload loop, confirmed live. Only intercept navigations that
// are actually CRA's own routes; everything else must fall through to the
// network so Nginx can route it to the right app.
const CRA_PREFIXES = ['/dashboard', '/influencer-dashboard', '/onboarding', '/cv-builder', '/r'];
const isCraPath = (pathname) => CRA_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));

// Serve index.html for navigation requests within CRA's own routes only
// (client-side routing) - not for requests that look like a static file, an
// API/admin path, or (see above) any path this app doesn't actually own.
registerRoute(
  ({ request, url }) => {
    if (request.mode !== 'navigate') return false;
    if (url.pathname.startsWith('/_')) return false;
    if (url.pathname.match(fileExtensionRegexp)) return false;
    return isCraPath(url.pathname);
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

// These two rules match by request type only (image / style / font /
// script), with no path check - which meant they also caught Next.js's own
// asset requests (its JS chunks are same-origin <script> requests too,
// under /_next/static/...). A response Workbox couldn't cleanly write to
// its Cache API for any reason on one of those (opaque response, an
// unusual Vary/Cache-Control header Next.js sometimes sends) could leave
// that chunk never resolving - Next's own hydration JS then never runs,
// and the page sits blank/"loading" forever even though the initial HTML
// arrived fine. Excluding /_next/ (Next.js's own build-asset prefix,
// distinct from CRA's own /static/) guarantees this worker never touches
// anything Next.js serves, regardless of request type.
const isNextAsset = (pathname) => pathname.startsWith('/_next/');

// Images: cache-first, they rarely change once fetched (company logos, brand assets).
registerRoute(
  ({ request, url }) => request.destination === 'image' && !isNextAsset(url.pathname),
  new CacheFirst({
    cacheName: 'vipremota-images',
    plugins: [new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  })
);

// Fonts and other static assets: stale-while-revalidate for a fast repeat load
// that still quietly updates in the background.
registerRoute(
  ({ request, url }) => (request.destination === 'style' || request.destination === 'font' || request.destination === 'script') && !isNextAsset(url.pathname),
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
