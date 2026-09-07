// Global fetch wrapper - installed once at app startup (see index.js).
// If any authenticated API call comes back 401 (invalid/expired token, or the
// account behind that token no longer exists / was suspended), this clears the
// stale session locally and bounces to the right login page. Without this,
// a deleted/suspended user's browser just kept showing the dashboard with
// silently failing requests until they manually logged out.
const USER_KEYS = ['vr-token','vr-onboarding-complete','vr-profile-complete','vr-user-type','vr-username','vr-fullname','vr-whatsapp'];
const ADMIN_KEYS = ['vr-admin-auth','vr-admin-role','vr-admin-token'];

const nativeFetch = window.fetch.bind(window);

window.fetch = async (...args) => {
  const response = await nativeFetch(...args);

  if (response.status === 401) {
    const [, init] = args;
    const authHeader = init?.headers?.Authorization || init?.headers?.authorization || '';
    const token = authHeader.replace('Bearer ', '');
    const path = window.location.pathname;

    if (token && token === localStorage.getItem('vr-admin-token') && !path.startsWith('/admin/login')) {
      ADMIN_KEYS.forEach(k => localStorage.removeItem(k));
      window.location.href = '/admin/login';
    } else if (token && token === localStorage.getItem('vr-token') && path !== '/login' && !path.startsWith('/admin')) {
      USER_KEYS.forEach(k => localStorage.removeItem(k));
      window.location.href = '/login';
    }
  }

  return response;
};
