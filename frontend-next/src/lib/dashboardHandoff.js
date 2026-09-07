// Routes that still live on the CRA app (Tier 3: authenticated dashboards,
// not migrated to Next.js). NEXT_PUBLIC_DASHBOARD_URL points at that app -
// empty/unset in production, where Nginx serves both apps from one origin
// (see deploy/nginx.conf) and localStorage is already shared; set to
// http://localhost:3001 in local dev, where the two apps are on different
// ports and a plain client-side navigation can't carry localStorage across.
export const DASHBOARD_URL = process.env.NEXT_PUBLIC_DASHBOARD_URL || '';

const CRA_PREFIXES = ['/dashboard', '/influencer-dashboard', '/onboarding', '/admin', '/cv-builder', '/r/'];

export function isCraPath(path) {
  if (!path) return false;
  const clean = path.split('?')[0].split('#')[0];
  return CRA_PREFIXES.some((p) => clean === p || clean.startsWith(p + '/'));
}

// Navigates to a CRA-only route, carrying the just-established session
// across origins via one-time URL params when needed. `session` fields
// mirror what applySessionAndRedirect() already writes to localStorage.
//
// Always a full page navigation (window.location), never router.push -
// Next.js's client-side router only knows about Next.js's own routes, so
// router.push('/dashboard') would hit Next's 404 even in production where
// both apps share one origin (Nginx only routes real HTTP requests, not
// in-page client-side navigations).
export function goToDashboard(path, session) {
  // Safety guard, not just documentation: this dev-only handoff puts the
  // real session JWT directly in a URL (browser history, server access
  // logs, and any third-party resource's Referer header on the
  // destination page can all capture it - confirmed live-exploitable by a
  // security audit). Production is designed to never need this path (same
  // origin, shared localStorage) - if NEXT_PUBLIC_DASHBOARD_URL were ever
  // accidentally set on a real deployment, this refuses to run it rather
  // than silently leaking a live session token into a URL.
  if (DASHBOARD_URL && process.env.NODE_ENV === 'production') {
    console.error('[dashboardHandoff] NEXT_PUBLIC_DASHBOARD_URL is set in a production build - refusing to embed the session token in a URL. Falling back to a same-origin navigation; if the two apps are genuinely on different origins in this deployment, this handoff needs the same-origin/reverse-proxy setup described in DASHBOARD_URL\'s own comment instead.');
    window.location.href = path;
    return;
  }

  if (!DASHBOARD_URL) {
    // Same origin in production - localStorage is already shared, plain nav is enough.
    window.location.href = path;
    return;
  }

  // Theme doesn't need to travel in this query string - both apps read
  // and write the same host-only 'vr-theme' cookie (see ThemeContext),
  // which the browser sends on this navigation regardless of port.
  const qs = new URLSearchParams({
    vr_handoff: '1',
    token: session.token || '',
    username: session.username || '',
    fullname: session.fullname || '',
    user_type: session.userType || '',
    whatsapp: session.whatsapp || '',
    onboarding_complete: session.onboardingComplete ? '1' : '',
    profile_complete: session.profileComplete ? '1' : '',
  });

  const sep = path.includes('?') ? '&' : '?';
  window.location.href = `${DASHBOARD_URL}${path}${sep}${qs.toString()}`;
}

// Reads the session already sitting in this origin's localStorage (set at
// login time) - used when navigating to a CRA route from somewhere other
// than the login flow itself (e.g. an already-logged-in user clicking
// "Dashboard" on the landing/jobs/pricing page).
export function sessionFromStorage() {
  if (typeof window === 'undefined') return {};
  return {
    token: localStorage.getItem('vr-token') || '',
    username: localStorage.getItem('vr-username') || '',
    fullname: localStorage.getItem('vr-fullname') || '',
    userType: localStorage.getItem('vr-user-type') || '',
    whatsapp: localStorage.getItem('vr-whatsapp') || '',
    onboardingComplete: localStorage.getItem('vr-onboarding-complete') === 'true',
    profileComplete: localStorage.getItem('vr-profile-complete') === 'true',
  };
}

// Convenience one-liner for onClick handlers / router.push replacements:
// goToDashboard(path) using whatever session is currently in localStorage.
export function goCra(path) {
  goToDashboard(path, sessionFromStorage());
}

// Spread onto a <Link>/<a> that points at a CRA-only route - keeps the
// real href (so right-click/open-in-new-tab and no-JS fallback still work)
// but intercepts the click to go through goCra() instead of Next's router.
export function craLinkProps(path) {
  return {
    href: path,
    onClick: (e) => { e.preventDefault(); goCra(path); },
  };
}
