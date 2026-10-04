'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

// Single source of truth for light/dark/auto mode across the entire app.
// Mounted once at the app root (see app/layout.js), so every page reads
// and writes the same value. Ported as-is from the CRA app.
const ThemeContext = createContext(null);

const getSystemTheme = () =>
  window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';

const setThemeCookie = (value) => {
  // No Domain attribute → host-only cookie, which browsers key by hostname
  // only, not port - so this is visible to the CRA app on a different
  // localhost port too (frontend/src/context/ThemeContext.js writes the
  // same cookie), and to itself across full page loads/production.
  document.cookie = `vr-theme=${value}; path=/; max-age=31536000`;
};

// initialTheme comes from the 'vr-theme' cookie, read server-side in
// app/layout.js - since the server rendered using this same value, the
// client's first render matches exactly, so there's no post-hydration
// flash and no hydration mismatch.
export const ThemeProvider = ({ children, initialTheme }) => {
  const startMode = initialTheme || 'light';
  const [mode, setMode] = useState(startMode);
  const [resolved, setResolved] = useState(startMode === 'auto' ? 'dark' : startMode);
  const [mounted, setMounted] = useState(false);

  // 'auto' can only be resolved to light/dark in the browser (matchMedia
  // isn't available server-side) - do that once after mount. Also covers
  // the case where no cookie/localStorage exists yet at all.
  useEffect(() => {
    const saved = initialTheme || localStorage.getItem('vr-theme') || 'light';
    setMode(saved);
    setResolved(saved === 'auto' ? getSystemTheme() : saved);
    setMounted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mounted) return;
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
  }, [mode, mounted]);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'vr-theme' && e.newValue) setMode(e.newValue);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const toggle = () => setMode((m) => (m === 'dark' ? 'light' : m === 'light' ? 'dark' : (resolved === 'dark' ? 'light' : 'dark')));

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
