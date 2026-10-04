import React, { createContext, useContext, useState, useEffect } from 'react';

// Single source of truth for light/dark/auto mode across the entire app.
// Every page previously duplicated this exact logic (read localStorage,
// resolve system preference, listen for OS theme changes) independently,
// which meant no two pages were guaranteed to agree on the current theme
// at the same instant. This context is mounted once at the app root, so
// every page reads and writes the same value.
const ThemeContext = createContext(null);

const getSystemTheme = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const getThemeCookie = () => {
  const match = document.cookie.match(/(?:^|; )vr-theme=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
};

// No Domain attribute → host-only cookie, which browsers key by hostname
// only, not port - so this is visible to the Next.js app on a different
// localhost port too (frontend-next/src/context/ThemeContext.jsx reads
// the same cookie server-side), and to itself on future full page loads.
const setThemeCookie = (value) => {
  document.cookie = `vr-theme=${value}; path=/; max-age=31536000`;
};

export const ThemeProvider = ({ children }) => {
  // Falls back to 'light' (not 'dark') when no cookie/localStorage value
  // exists yet - matches the public Next.js site's own default (see
  // frontend-next/src/context/ThemeContext.jsx), so a user who never
  // explicitly chose dark doesn't land on a different theme just because
  // they reached a dashboard page before ever visiting the public site.
  const [mode, setMode] = useState(() => getThemeCookie() || localStorage.getItem('vr-theme') || 'light');
  const [resolved, setResolved] = useState(() => {
    const saved = getThemeCookie() || localStorage.getItem('vr-theme');
    if (saved === 'auto') return getSystemTheme(); // explicit "follow system" choice still genuinely follows it
    if (!saved) return 'light'; // no choice made yet - site default, not OS preference
    return saved;
  });

  useEffect(() => {
    localStorage.setItem('vr-theme', mode);
    setThemeCookie(mode);
    if (mode === 'auto') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      setResolved(mq.matches ? 'dark' : 'light');
      const handler = (e) => setResolved(e.matches ? 'dark' : 'light');
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    setResolved(mode);
  }, [mode]);

  // Keep multiple open tabs in sync with each other.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'vr-theme' && e.newValue) setMode(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Writes localStorage + the shared cookie synchronously, in the click
  // handler itself, instead of relying on the persistence effect above to
  // have flushed by the time something else (e.g. RedirectToNext in
  // App.js, navigating to the Next.js app a moment later) checks it.
  const toggle = () => setMode((m) => {
    const next = m === 'dark' ? 'light' : m === 'light' ? 'dark' : (resolved === 'dark' ? 'light' : 'dark');
    localStorage.setItem('vr-theme', next);
    setThemeCookie(next);
    return next;
  });

  return (
    <ThemeContext.Provider value={{ mode, setMode, resolved, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
};
