const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const setLinkHref = (rel, href) => {
  if (!href) return;
  let link = document.querySelector(`link[rel="${rel}"]`);
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', rel);
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
};

// Applies the admin's Brand Assets to the live document: swaps the favicon
// and apple-touch-icon to the admin-uploaded images, and points the web
// manifest at the backend's dynamically generated one so the installed
// PWA icon can be updated without a frontend rebuild/redeploy.
//
// Call once, as early as possible (e.g. from App.js on mount), after
// fetching /api/settings.
export const applyBrandAssets = (settings = {}) => {
  if (settings.favicon_url) setLinkHref('icon', settings.favicon_url);
  if (settings.app_icon_url) setLinkHref('apple-touch-icon', settings.app_icon_url);
  // Always point at the live backend manifest, it reflects the current
  // pwa_icon_url regardless of whether settings have loaded client-side yet.
  setLinkHref('manifest', `${API}/api/manifest.json`);
};
