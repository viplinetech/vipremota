// Consumes the one-time session handoff from the Next.js app (frontend-next)
// after a successful login/registration. In production both apps share one
// origin, so localStorage is already shared and this is a no-op - but in
// local dev they run on different ports (3000 vs 3001), so the Next.js side
// carries the session across as URL params and this writes it into this
// origin's localStorage before any route (esp. ProtectedRoute) reads it.
//
// Must run synchronously before the first render - ProtectedRoute checks
// localStorage during render, not in an effect.
export function consumeSessionHandoff() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('vr_handoff') !== '1') return;

  const set = (param, key, transform = (v) => v) => {
    const v = params.get(param);
    if (v) localStorage.setItem(key, transform(v));
  };

  set('token', 'vr-token');
  set('username', 'vr-username');
  set('fullname', 'vr-fullname');
  set('user_type', 'vr-user-type');
  set('whatsapp', 'vr-whatsapp');
  // Theme isn't carried here - both apps read/write the same host-only
  // 'vr-theme' cookie (see ThemeContext.js), shared across ports already.
  if (params.get('onboarding_complete') === '1') localStorage.setItem('vr-onboarding-complete', 'true');
  if (params.get('profile_complete') === '1') localStorage.setItem('vr-profile-complete', 'true');

  ['vr_handoff', 'token', 'username', 'fullname', 'user_type', 'whatsapp', 'onboarding_complete', 'profile_complete']
    .forEach((k) => params.delete(k));

  const qs = params.toString();
  const cleanUrl = window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash;
  window.history.replaceState({}, '', cleanUrl);
}
