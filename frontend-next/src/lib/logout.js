// Next.js counterpart to frontend/src/utils/logout.js (CRA). The Next app
// is marketing/blog only - real account actions happen in the CRA
// dashboard - but a reader can still be logged in while browsing the blog
// or jobs pages, and previously had no way to sign out without first
// navigating into the CRA dashboard. This gives it the same logout behavior
// as the rest of the platform: best-effort server call, full key clearing,
// hard redirect (not a soft Next router push) so nothing authenticated
// keeps running in memory after "logout".
import { API_URL } from './api';

const USER_KEYS = ['vr-token', 'vr-onboarding-complete', 'vr-profile-complete', 'vr-user-type', 'vr-username', 'vr-fullname', 'vr-whatsapp'];

export const performLogout = async (redirectTo = '/') => {
  const token = localStorage.getItem('vr-token');
  if (token) {
    fetch(`${API_URL}/api/auth/logout`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  USER_KEYS.forEach(k => localStorage.removeItem(k));
  window.location.href = redirectTo;
};
