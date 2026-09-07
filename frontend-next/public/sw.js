// Minimal service worker: no offline precaching (Next.js already hashes and
// serves its own build assets efficiently), just enough for the site to be
// a genuinely installable PWA and to support the in-app "update available"
// flow the same way the CRA dashboard app does.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Network-only pass-through - never intercepts a request, just satisfies
// the "has a fetch handler" requirement some browsers use for installability.
self.addEventListener('fetch', () => {});

// Allows the app to trigger skipWaiting via
// registration.waiting.postMessage({type: 'SKIP_WAITING'}) once the user
// confirms an "update available" prompt.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
