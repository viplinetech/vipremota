// Single source of truth for logging out - every logout button on the site
// (user dashboard, influencer dashboard, admin) calls this instead of each
// hand-rolling its own localStorage.removeItem list. Three earlier logout
// implementations existed independently and had all drifted slightly out of
// sync with each other, which is exactly the kind of thing that makes a
// "session not fully clearing" bug report hard to pin down.
//
// WHY A HARD REDIRECT (window.location.href), NOT React Router's navigate():
// A soft client-side route change never unmounts the app - any setInterval
// polling loop, in-flight fetch, or cached component state from the
// authenticated session keeps running in memory after "logout" until
// something else forces a reload. A full navigation tears all of that down
// unconditionally, which is what actually "kills" the session client-side,
// not just the token.

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const USER_KEYS = ['vr-token', 'vr-onboarding-complete', 'vr-profile-complete', 'vr-user-type', 'vr-username', 'vr-fullname', 'vr-whatsapp'];
const ADMIN_KEYS = ['vr-admin-auth', 'vr-admin-role', 'vr-admin-token', 'vr-admin-permissions'];

// scope: 'user' (default) clears the regular session, 'admin' clears the
// admin session. redirectTo: where to hard-navigate after clearing.
export const performLogout = async ({ scope = 'user', redirectTo = '/login' } = {}) => {
  const keys = scope === 'admin' ? ADMIN_KEYS : USER_KEYS;
  const token = localStorage.getItem(scope === 'admin' ? 'vr-admin-token' : 'vr-token');

  // Best-effort - the JWT is stateless so there's nothing to actually
  // revoke server-side, but this is where a real invalidation (or an audit
  // log entry) would hook in later. Never let a failed/slow request delay
  // or block the client-side logout the user is waiting on.
  if (token && scope !== 'admin') {
    fetch(`${API}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }

  keys.forEach(k => localStorage.removeItem(k));

  // Self-healing for browsers that already installed the old, wider-scoped
  // service worker (before it was fixed to stop intercepting Next.js pages)
  // - unregistering here means every user gets cleaned up automatically on
  // their next logout, without needing to manually clear site data. Kept to
  // a short timeout since this must never delay the actual redirect below.
  if ('serviceWorker' in navigator) {
    try {
      const regs = await Promise.race([
        navigator.serviceWorker.getRegistrations(),
        new Promise((resolve) => setTimeout(() => resolve([]), 300)),
      ]);
      await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
    } catch { /* best-effort - never block logout on this */ }
  }

  // CRA and the Next.js marketing/blog app are separate origins in local
  // dev (different ports = different localStorage), so clearing CRA's copy
  // above doesn't touch Next's copy - without this marker, the Home/Blog/
  // Pricing pages kept showing "Dashboard / Sign Out" after logout since
  // they read their own still-present vr-token. CRA's own catch-all route
  // already forwards any unmatched path (including /login) straight to the
  // Next.js app with its full query string intact (see App.js
  // RedirectToNext), so appending this marker is enough - Next's
  // logoutHandoff.js consumes it and clears its own keys on arrival. In
  // production (shared origin) this is a harmless no-op, the storage is
  // already the same one that was just cleared above.
  if (scope !== 'admin') {
    const sep = redirectTo.includes('?') ? '&' : '?';
    redirectTo = `${redirectTo}${sep}vr_logout=1`;
  }

  window.location.href = redirectTo;
};
