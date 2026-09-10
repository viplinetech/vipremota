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
//
// Registered at one NARROW scope per CRA route prefix, not the whole
// origin - must stay in sync with CRA_PREFIXES in service-worker.js. In
// production this app shares one domain with a separate Next.js app (see
// deploy/nginx.conf); a single scope of '/' handed this worker every
// request on the entire site and relied on its own fetch-handler logic to
// correctly ignore anything that wasn't actually CRA's - a real source of
// several confirmed-live bugs this session. A narrow scope per prefix
// means the browser itself never invokes this worker for a Next.js page,
// structurally, regardless of what any fetch-handler rule does or doesn't
// check for.
const CRA_PREFIXES = ['/dashboard', '/influencer-dashboard', '/onboarding', '/cv-builder', '/r'];

if (!window.location.pathname.startsWith('/admin')) {
  CRA_PREFIXES.forEach((scope) => {
    // No trailing slash - scope matching is plain string-prefix matching,
    // and '/dashboard/' (with a slash) would NOT cover the bare
    // '/dashboard' page itself, only paths under it, since '/dashboard'
    // doesn't start with '/dashboard/'. Without the slash, '/dashboard'
    // correctly covers both the exact path and everything nested under it.
    serviceWorkerRegistration.register({ onUpdate: notifyUpdateReady, scope });
  });

  // Reloads once a new, auto-activating service worker actually takes
  // control, so every open tab picks up a fix automatically instead of
  // running a stale, possibly broken version until someone happens to
  // notice and tap the update toast. One listener covers every scope
  // above - 'controllerchange' fires on this page regardless of which
  // registration just took control of it. Guarded against firing twice,
  // since some browsers can fire it more than once for the same activation.
  if ('serviceWorker' in navigator) {
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    });
  }
} else {
  serviceWorkerRegistration.unregister();
}
