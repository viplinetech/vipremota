// Registers the service worker built from src/service-worker.js. Based on
// the standard CRA PWA template, with an onUpdate callback so the app can
// show its own "update available" prompt instead of silently serving stale
// cached JS after a deploy.
//
// Registers at NARROW scopes (one per CRA route prefix - see CRA_PREFIXES
// in service-worker.js, kept in sync manually since it's a separate
// webpack entry), not the whole origin. In production this app and the
// separate Next.js app share one domain (see deploy/nginx.conf), so a
// scope of '/' would make the browser hand THIS worker every single
// request on the entire site, Next.js pages included - relying on careful
// fetch-handler logic to correctly ignore anything not its own. That
// approach worked but proved fragile: several real bugs this session
// traced back to a gap in that filtering logic. A narrow scope is the
// structural fix - the browser itself never invokes this worker for a
// Next.js page at all, nothing to filter, nothing left to regress.
const isLocalhost = Boolean(
  window.location.hostname === 'localhost' ||
    window.location.hostname === '[::1]' ||
    window.location.hostname.match(/^127(?:\.(?:25[0-5]|2[0-4]\d|[01]?\d\d?)){3}$/)
);

export function register(config) {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;

  const publicUrl = new URL(process.env.PUBLIC_URL || '', window.location.href);
  if (publicUrl.origin !== window.location.origin) return;

  window.addEventListener('load', () => {
    const swUrl = `${process.env.PUBLIC_URL || ''}/service-worker.js`;

    if (isLocalhost) {
      checkValidServiceWorker(swUrl, config);
      navigator.serviceWorker.ready.then(() => {
        console.log('VipRemota is being served cache-first by a service worker in development.');
      });
    } else {
      registerValidSW(swUrl, config);
    }
  });
}

function registerValidSW(swUrl, config) {
  const options = config && config.scope ? { scope: config.scope } : undefined;
  navigator.serviceWorker
    .register(swUrl, options)
    .then((registration) => {
      registration.onupdatefound = () => {
        const installingWorker = registration.installing;
        if (installingWorker == null) return;
        installingWorker.onstatechange = () => {
          if (installingWorker.state === 'installed') {
            if (navigator.serviceWorker.controller) {
              // A new version has finished installing normally (Workbox's
              // own precaching has already completed by this point, so
              // this is safe - triggering skipWaiting earlier, inside the
              // worker's own install handler, races that precaching setup
              // and was confirmed live to leave the worker stuck mid-
              // activation, throwing repeated errors and breaking every
              // page on the origin). Auto-activate it immediately rather
              // than waiting for the user to notice the update toast and
              // tap Refresh - that manual step proved unreliable in
              // practice. index.js's 'controllerchange' listener reloads
              // the page once this new worker actually takes control.
              if (registration.waiting) {
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
              if (config && config.onUpdate) config.onUpdate(registration);
            } else {
              if (config && config.onSuccess) config.onSuccess(registration);
            }
          }
        };
      };
    })
    .catch((error) => {
      console.error('Service worker registration failed:', error);
    });
}

function checkValidServiceWorker(swUrl, config) {
  fetch(swUrl, { headers: { 'Service-Worker': 'script' } })
    .then((response) => {
      const contentType = response.headers.get('content-type');
      if (response.status === 404 || (contentType != null && contentType.indexOf('javascript') === -1)) {
        navigator.serviceWorker.ready.then((registration) => {
          registration.unregister().then(() => window.location.reload());
        });
      } else {
        registerValidSW(swUrl, config);
      }
    })
    .catch(() => {
      console.log('No internet connection found. VipRemota is running in offline mode.');
    });
}

export function unregister() {
  // getRegistrations(), not .ready - with multiple narrow-scoped
  // registrations now in play, .ready only ever resolves the one relevant
  // to the current page. Admin needs all of them gone regardless of which
  // scope a user arrived from.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations()
      .then((registrations) => Promise.all(registrations.map((r) => r.unregister())))
      .catch((error) => console.error(error.message));
  }
}
