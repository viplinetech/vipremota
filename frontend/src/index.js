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
  serviceWorkerRegistration.register({ onUpdate: notifyUpdateReady });

  // Reloads once the new, auto-activating service worker (see
  // service-worker.js's install handler) actually takes control, so every
  // open tab picks up a fix automatically instead of running a stale,
  // possibly broken version until someone happens to notice and tap the
  // update toast. Guarded against firing twice, since some browsers can
  // fire 'controllerchange' more than once for the same activation.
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
