// Mirror of frontend/src/utils/sessionHandoff.js, but for the opposite
// direction: CRA (the dashboard app) telling the Next.js app "the user just
// logged out, clear your own copy of the session too."
//
// WHY THIS EXISTS: in local dev, CRA runs on :3001 and Next.js runs on :3000
// - genuinely separate origins, so they each have their OWN localStorage.
// Logging out inside the CRA dashboard only ever cleared CRA's copy of
// vr-token. The Next.js marketing/blog/home pages kept reading their own
// still-present vr-token and kept showing "Dashboard / Sign Out" as if
// nothing had happened - exactly the bug this closes. (In production both
// apps share one origin behind Nginx, so this is a no-op there - the
// storage is already shared - but it's harmless to run unconditionally.)
//
// frontend/src/utils/logout.js appends ?vr_logout=1 to the /login redirect
// it sends the browser to; CRA's own catch-all route already forwards that
// full path+query to the Next.js app (see App.js RedirectToNext), so this
// just has to consume the marker once Next.js receives it.
const USER_KEYS = ['vr-token', 'vr-onboarding-complete', 'vr-profile-complete', 'vr-user-type', 'vr-username', 'vr-fullname', 'vr-whatsapp'];

export const consumeLogoutHandoff = () => {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (params.get('vr_logout') !== '1') return;

  USER_KEYS.forEach(k => localStorage.removeItem(k));

  params.delete('vr_logout');
  const qs = params.toString();
  window.history.replaceState({}, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
};
