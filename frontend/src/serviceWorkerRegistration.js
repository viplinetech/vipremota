// Registers the service worker built from src/service-worker.js. Based on
// the standard CRA PWA template, with an onUpdate callback so the app can
// show its own "update available" prompt instead of silently serving stale
// cached JS after a deploy.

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
  navigator.serviceWorker
    .register(swUrl)
    .then((registration) => {
      registration.onupdatefound = () => {
        const installingWorker = registration.installing;
        if (installingWorker == null) return;
        installingWorker.onstatechange = () => {
          if (installingWorker.state === 'installed') {
            if (navigator.serviceWorker.controller) {
              // A new version has finished installing and is sitting in
              // 'waiting' - just show the toast (config.onUpdate) and STOP
              // there. This used to auto-send SKIP_WAITING immediately,
              // which activates the new worker and fires index.js's
              // 'controllerchange' listener, force-reloading the page with
              // no say from the user at all - confirmed live as an actual
              // auto-refresh-while-you're-mid-task complaint, not the
              // intended "ask first" behavior the toast's own Not now /
              // Refresh now buttons imply. The real fix for the white-
              // screen/reload-loop saga this auto-activation was originally
              // added for turned out to be Workbox's directoryIndex default
              // (see service-worker.js), which is unrelated to *when*
              // skipWaiting is sent - so there's no longer a reason to skip
              // asking. PwaPrompts.jsx's UpdateToast now owns sending
              // SKIP_WAITING itself, only when the user actually clicks
              // "Refresh now".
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
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((registration) => registration.unregister())
      .catch((error) => console.error(error.message));
  }
}
