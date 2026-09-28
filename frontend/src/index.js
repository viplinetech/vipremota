import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './authFetch';
import App from './App';
import reportWebVitals from './reportWebVitals';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';
import { notifyUpdateReady } from './components/PwaPrompts';
import { consumeSessionHandoff } from './utils/sessionHandoff';
import { disablePinchZoom } from './utils/disablePinchZoom';

consumeSessionHandoff();
disablePinchZoom();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();

// Opt in to PWA behavior: precached app shell, offline support, and an
// in-app "update available" prompt instead of CRA's default silent unregister().
// Skipped on /admin - the admin panel has no use for offline mode, install
// prompts, or push notifications (those exist for the User/Influencer
// dashboards' job alerts), and precaching an internal tool's JS/CSS only
// adds a real, confirmed-live failure mode: a stale cached bundle silently
// served after every redeploy until someone manually clears it.
if (!window.location.pathname.startsWith('/admin')) {
  // One-time cleanup: a brief, now-reverted deploy registered several
  // additional NARROW-scoped copies of this same worker (/dashboard,
  // /influencer-dashboard, etc.) alongside the original '/' one, instead
  // of replacing it - confirmed live to make things actively worse
  // (multiple independent worker instances fighting over the same shared
  // Cache Storage/IndexedDB simultaneously). Any device that loaded the
  // site during that window needs those extra registrations explicitly
  // removed; reverting the code that created them doesn't remove ones a
  // browser already has. Harmless no-op for every device that never saw
  // that version.
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => {
        if (r.scope !== `${window.location.origin}/`) r.unregister().catch(() => {});
      });
    }).catch(() => {});
  }

  // Silent background updates: a new version installs and activates on its
  // own, with no popup and no forced reload of whatever the user is
  // currently doing. It simply becomes the version served the next time
  // they naturally reload or reopen the app - no interruption, no lost
  // context. See PwaPrompts.jsx's notifyUpdateReady for the activation
  // itself; there used to also be a `controllerchange` listener here that
  // force-reloaded the CURRENT tab (and, since a service worker's
  // controller is shared across every open tab of the same origin, every
  // OTHER open tab too) the instant any new version activated - completely
  // bypassing the update toast's own "ask first" design and confirmed live
  // as the cause of sudden full-page reload flashes (mistaken for a
  // full-screen popup) and lost in-progress context. Removed entirely.
  serviceWorkerRegistration.register({ onUpdate: notifyUpdateReady });
} else {
  serviceWorkerRegistration.unregister();
}
