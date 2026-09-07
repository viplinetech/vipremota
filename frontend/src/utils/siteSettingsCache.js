const CACHE_KEY = 'vr-site-settings-cache';

// Reads the last-known site settings synchronously, before any network
// request completes, so BrandLogo (and anything else that depends on
// settings) can render the real uploaded logo on the very first paint
// instead of flashing the text fallback on every hard refresh while the
// fresh fetch is still in flight.
export const getCachedSettings = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setCachedSettings = (settings) => {
  try {
    if (settings) localStorage.setItem(CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or unavailable, safe to ignore, this is only a cache.
  }
};
