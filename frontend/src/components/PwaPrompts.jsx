import React, { useState, useEffect } from 'react';

// Two small, self-contained UI pieces for the PWA:
// 1. An "update available" toast that appears when a new service worker
//    has installed in the background, so users are never silently stuck
//    running stale cached JS after a deploy.
// 2. A branded "Add to Home Screen" prompt, covering every major browser
//    family since only Chromium-based browsers (Chrome, Edge, Samsung
//    Internet, desktop Opera) actually fire beforeinstallprompt. Firefox,
//    Safari/iOS, and Opera Mini all need their own manual-instruction
//    fallback, detected directly.
//
// Both render as a compact floating card, with a short attention-grabbing
// line that stays visible even in the shrunk mobile layout.

let waitingWorker = null;

export const notifyUpdateReady = (registration) => {
  waitingWorker = registration.waiting;
  window.dispatchEvent(new Event('vr-update-available'));
};

// Set by UserDashboard.js whenever the job detail modal opens/closes. The
// update toast's own "Refresh now" triggers a real page reload, which loses
// whatever got someone into that modal in the first place (a pending job
// from the landing page, mid-application) - so the toast simply doesn't
// interrupt while that modal is open, and reveals itself the moment it
// closes instead of being lost entirely.
let jobModalOpen = false;
export const setJobModalOpen = (open) => {
  jobModalOpen = open;
  if (!open) window.dispatchEvent(new Event('vr-job-modal-closed'));
};

const PromptCard = ({ variant, icon, title, message, mobileMessage, primaryLabel, onPrimary, onDismiss }) => (
  <>
    <style>{`
      @keyframes vr-pwa-slide-up { from { opacity: 0; transform: translate(-50%, 16px); } to { opacity: 1; transform: translate(-50%, 0); } }
      @keyframes vr-pwa-slide-down { from { opacity: 0; transform: translate(-50%, -16px); } to { opacity: 1; transform: translate(-50%, 0); } }
      .vr-pwa-card { animation: ${variant === 'update' ? 'vr-pwa-slide-down' : 'vr-pwa-slide-up'} 0.35s cubic-bezier(0.16,1,0.3,1); }
      @media (max-width: 560px) {
        .vr-pwa-card {
          width: calc(100vw - 24px) !important; max-width: 300px !important;
          padding: 12px 14px !important; gap: 10px !important; border-radius: 14px !important;
          ${variant === 'update' ? 'top: max(76px, calc(env(safe-area-inset-top) + 76px)) !important;' : 'bottom: max(12px, env(safe-area-inset-bottom)) !important;'}
        }
        .vr-pwa-icon { width: 30px !important; height: 30px !important; font-size: 15px !important; border-radius: 9px !important; }
        .vr-pwa-title { font-size: 13px !important; }
        .vr-pwa-message-full { display: none !important; }
        .vr-pwa-message-mobile { display: block !important; }
        .vr-pwa-actions button { padding: 7px 12px !important; font-size: 12px !important; }
      }
    `}</style>
    <div
      className="vr-pwa-card"
      style={{
        position: 'fixed', left: '50%', transform: 'translateX(-50%)', zIndex: 1000,
        // "update" sits below the fixed dashboard header (64px tall) instead
        // of overlapping it - "install" stays anchored to the bottom.
        [variant === 'update' ? 'top' : 'bottom']: variant === 'update' ? '92px' : '20px',
        width: '360px', maxWidth: 'calc(100vw - 32px)',
        display: 'flex', flexDirection: 'column', gap: '12px',
        padding: '16px 18px', borderRadius: '16px',
        background: 'rgba(13,21,38,0.82)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        border: '1px solid rgba(255,255,255,0.1)',
        boxShadow: '0 16px 40px rgba(0,0,0,0.4), 0 1px 0 rgba(255,255,255,0.06) inset',
        fontFamily: "'Inter', -apple-system, sans-serif", color: '#F0F6FF',
      }}
    >
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <div className="vr-pwa-icon" style={{
          flexShrink: 0, width: '36px', height: '36px', borderRadius: '10px',
          background: variant === 'update' ? 'linear-gradient(135deg,rgba(59,130,246,0.28),rgba(59,130,246,0.1))' : 'linear-gradient(135deg,rgba(245,158,11,0.28),rgba(245,158,11,0.1))',
          border: `1px solid ${variant === 'update' ? 'rgba(59,130,246,0.35)' : 'rgba(245,158,11,0.35)'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '17px',
        }}>{icon}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="vr-pwa-title" style={{ margin: 0, fontSize: '13.5px', fontWeight: 700, color: '#fff', lineHeight: 1.35 }}>{title}</p>
          <p className="vr-pwa-message-full" style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#8FA2C2', lineHeight: 1.45 }}>{message}</p>
          <p className="vr-pwa-message-mobile" style={{ display: 'none', margin: '3px 0 0', fontSize: '11.5px', fontWeight: 600, color: variant === 'update' ? '#93C5FD' : '#FCD34D', lineHeight: 1.4 }}>{mobileMessage}</p>
        </div>
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          style={{
            flexShrink: 0, background: 'transparent', border: 'none', color: '#5B6E8C',
            fontSize: '16px', lineHeight: 1, cursor: 'pointer', padding: '2px',
          }}
        >×</button>
      </div>
      <div className="vr-pwa-actions" style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        <button
          onClick={onDismiss}
          style={{
            background: 'rgba(255,255,255,0.06)', color: '#B7C4DB', border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '9px', padding: '8px 14px', fontSize: '12.5px', fontWeight: 600, cursor: 'pointer',
          }}
        >Not now</button>
        <button
          onClick={onPrimary}
          style={{
            background: variant === 'update' ? 'linear-gradient(135deg,#3B82F6,#2563EB)' : 'linear-gradient(135deg,#F59E0B,#D97706)',
            color: '#fff', border: 'none', borderRadius: '9px', padding: '8px 16px',
            fontSize: '12.5px', fontWeight: 700, cursor: 'pointer',
            boxShadow: variant === 'update' ? '0 4px 14px rgba(59,130,246,0.4)' : '0 4px 14px rgba(245,158,11,0.4)',
          }}
        >{primaryLabel}</button>
      </div>
    </div>
  </>
);

export const UpdateToast = () => {
  const [visible, setVisible] = useState(false);
  const [deferred, setDeferred] = useState(false);

  useEffect(() => {
    const reveal = () => { if (jobModalOpen) setDeferred(true); else setVisible(true); };
    const onModalClosed = () => { if (deferred) { setDeferred(false); setVisible(true); } };
    window.addEventListener('vr-update-available', reveal);
    window.addEventListener('vr-job-modal-closed', onModalClosed);
    return () => {
      window.removeEventListener('vr-update-available', reveal);
      window.removeEventListener('vr-job-modal-closed', onModalClosed);
    };
  }, [deferred]);

  if (!visible) return null;

  const reload = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      waitingWorker.addEventListener('statechange', (e) => {
        if (e.target.state === 'activated') window.location.reload();
      });
    } else {
      window.location.reload();
    }
  };

  return (
    <PromptCard
      variant="update"
      icon="🔄"
      title="A new version of VipRemota is ready"
      message="Refresh to get the latest features and fixes."
      mobileMessage="Refresh for the latest updates"
      primaryLabel="Refresh now"
      onPrimary={reload}
      onDismiss={() => setVisible(false)}
    />
  );
};

// Browser detection: only Chromium-based browsers (Chrome, Edge, Samsung
// Internet, desktop/Android Opera) reliably fire beforeinstallprompt.
// Everyone else needs a manual-instruction fallback.
const ua = () => window.navigator.userAgent;
const isIos = () => /iphone|ipad|ipod/i.test(ua());
const isAndroid = () => /android/i.test(ua());
const isOperaMini = () => /opera mini/i.test(ua());
const isFirefox = () => /firefox|fxios/i.test(ua()) && !/seamonkey/i.test(ua());
const isChromiumBased = () => /chrome|chromium|crios|edga|edgios|opr|samsungbrowser/i.test(ua()) && !isOperaMini();
const isInStandaloneMode = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

// Persistent (survives closing the tab, unlike sessionStorage) so a skip
// genuinely means "leave me alone for a day," not "leave me alone until I
// close this tab." Once actually installed, the flag is permanent - this
// prompt must never appear again on this device.
const INSTALLED_KEY = 'vr-pwa-installed';
const LAST_DISMISSED_KEY = 'vr-pwa-install-last-dismissed';
const SNOOZE_MS = 24 * 60 * 60 * 1000; // ~1 day

const isPermanentlyInstalled = () => localStorage.getItem(INSTALLED_KEY) === '1';
const markInstalled = () => localStorage.setItem(INSTALLED_KEY, '1');
const isSnoozed = () => {
  const last = Number(localStorage.getItem(LAST_DISMISSED_KEY) || 0);
  return last > 0 && Date.now() - last < SNOOZE_MS;
};
const snooze = () => localStorage.setItem(LAST_DISMISSED_KEY, String(Date.now()));

const INSTALL_VARIANTS = {
  ios: {
    icon: '📤',
    title: 'Add VipRemota to your Home Screen',
    message: "Tap the Share icon in Safari's toolbar, then scroll down and choose Add to Home Screen.",
    mobileMessage: 'Tap Share, then Add to Home Screen',
    primaryLabel: 'Got it',
  },
  operaMini: {
    icon: '🌐',
    title: 'Opera Mini has limited app support',
    message: 'Opera Mini cannot install web apps. Open VipRemota in Chrome, Samsung Internet, or Edge for the full app experience.',
    mobileMessage: 'Open in Chrome for the full app experience',
    primaryLabel: 'Got it',
  },
  firefoxAndroid: {
    icon: '📲',
    title: 'Install VipRemota',
    message: "Tap the menu icon (⋮) in Firefox, then choose Install.",
    mobileMessage: 'Tap ⋮ in Firefox, then Install',
    primaryLabel: 'Got it',
  },
  generic: {
    icon: '📲',
    title: 'Install VipRemota',
    message: 'Look for an "Install app" or "Add to Home Screen" option in your browser menu.',
    mobileMessage: 'Check your browser menu to install',
    primaryLabel: 'Got it',
  },
  native: {
    icon: '📲',
    title: 'Install VipRemota',
    message: 'Get quicker access, job alerts, and an app-like experience on your device.',
    mobileMessage: '⚡ Faster access, alerts & offline use',
    primaryLabel: 'Install app',
  },
};

export const InstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [mode, setMode] = useState(null);

  useEffect(() => {
    // Already running as an installed app, or already known to be
    // installed on this device: never show this again, full stop.
    if (isInStandaloneMode()) { markInstalled(); return; }
    if (isPermanentlyInstalled()) return;
    // Skipped recently: respect the cooldown before nagging again.
    if (isSnoozed()) return;

    if (isIos()) { setMode('ios'); return; }
    if (isOperaMini()) { setMode('operaMini'); return; }
    if (isFirefox()) {
      // Only Firefox Android has a real, actionable install step (⋮ menu ->
      // Install). Desktop Firefox has no install path at all, so nothing is
      // shown there rather than telling the user their browser can't do it.
      if (isAndroid()) setMode('firefoxAndroid');
      return;
    }

    // Chromium-based (and any unrecognized) browsers: wait for the real
    // install event, but if it never fires within a few seconds and this
    // isn't a known Chromium browser, fall back to a generic instruction
    // card rather than showing nothing at all.
    let firedNative = false;
    const onBeforeInstall = (e) => {
      e.preventDefault();
      firedNative = true;
      setDeferredPrompt(e);
      setMode('native');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // Fires even if the user installs via the browser's own menu instead of
    // our card - catching that here means the prompt still never returns.
    const onAppInstalled = () => { markInstalled(); setMode(null); };
    window.addEventListener('appinstalled', onAppInstalled);

    const fallbackTimer = setTimeout(() => {
      if (!firedNative && !isChromiumBased()) setMode('generic');
    }, 3500);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      clearTimeout(fallbackTimer);
    };
  }, []);

  const dismiss = () => {
    setMode(null);
    snooze();
  };

  const handlePrimary = async () => {
    if (mode === 'native' && deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      setMode(null);
      if (choice?.outcome === 'accepted') markInstalled();
      else snooze();
      return;
    }
    // Manual-instruction variants (iOS/Firefox/generic) have no way to
    // detect actual completion, so "Got it" is treated as a skip: it goes
    // quiet for the cooldown period rather than nagging again immediately,
    // but isn't assumed to mean the app was actually installed.
    dismiss();
  };

  if (!mode) return null;
  const v = INSTALL_VARIANTS[mode];

  return (
    <PromptCard
      variant="install"
      icon={v.icon}
      title={v.title}
      message={v.message}
      mobileMessage={v.mobileMessage}
      primaryLabel={v.primaryLabel}
      onPrimary={handlePrimary}
      onDismiss={dismiss}
    />
  );
};
