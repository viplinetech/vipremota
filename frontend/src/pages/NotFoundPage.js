import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const T = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', border: '#1A2940',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.12)',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', border: '#E2E8F0',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)',
  },
};

export default function NotFoundPage() {
  const navigate = useNavigate();
  const { resolved: themeMode } = useTheme();
  const t = T[themeMode];
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  useEffect(() => { document.title = '404: Page Not Found · VipRemota'; }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/api/settings`);
        if (!res.ok) return;
        const data = await res.json();
        const s = data.settings || data;
        setSiteSettings(s);
        setCachedSettings(s);
      } catch (e) {}
    })();
  }, []);

  const isLoggedIn = !!localStorage.getItem('vr-username');
  const userType = localStorage.getItem('vr-user-type');

  const goHome = () => {
    if (isLoggedIn) {
      if (userType === 'influencer') navigate('/influencer-dashboard');
      else navigate('/dashboard');
    } else {
      navigate('/');
    }
  };

  const S = {
    page: {
      minHeight: '100vh', background: t.bg, color: t.text,
      fontFamily: "'Inter', sans-serif",
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '40px 24px', textAlign: 'center',
    },
    logoBtn: {
      background: 'none', border: 'none', color: '#3B82F6',
      fontWeight: 800, fontSize: 18, cursor: 'pointer',
      letterSpacing: '-0.5px', marginBottom: 56,
    },
    bigNumber: {
      fontSize: 'clamp(100px, 20vw, 160px)', fontWeight: 800,
      lineHeight: 1, letterSpacing: '-6px', margin: 0,
      background: `linear-gradient(135deg, ${t.accent} 0%, #8B5CF6 100%)`,
      WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
      backgroundClip: 'text',
    },
    tagline: {
      fontSize: 'clamp(20px, 4vw, 28px)', fontWeight: 700,
      margin: '16px 0 12px', letterSpacing: '-0.5px',
    },
    sub: { fontSize: 15, color: t.textMuted, maxWidth: 420, margin: '0 auto 36px', lineHeight: 1.6 },
    btnRow: { display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' },
    btnPrimary: {
      background: t.accent, color: '#fff', border: 'none', borderRadius: 10,
      padding: '12px 24px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
    },
    btnOutline: {
      background: 'transparent', color: t.text, border: `1px solid ${t.border}`,
      borderRadius: 10, padding: '12px 24px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
    },
    helpLinks: {
      marginTop: 48, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center',
    },
    helpLink: {
      background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 10,
      padding: '10px 18px', fontSize: 13, color: t.textMuted, cursor: 'pointer',
      fontFamily: 'inherit',
    },
  };

  return (
    <div style={S.page}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet" />

      <div style={S.logoBtn}>
        <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={28} />
      </div>

      <p style={S.bigNumber}>404</p>
      <h1 style={S.tagline}>This page doesn't exist</h1>
      <p style={S.sub}>
        The link you followed might be broken, or the page may have been moved.
        Let's get you back on track.
      </p>

      <div style={S.btnRow}>
        <button style={S.btnPrimary} onClick={goHome}>
          {isLoggedIn ? '← Back to Dashboard' : '← Back to Home'}
        </button>
        <button style={S.btnOutline} onClick={() => navigate('/pricing')}>
          View Pricing
        </button>
      </div>

      <div style={S.helpLinks}>
        {[
          { label: '🔍 Browse Jobs', path: '/jobs' },
          { label: '🔐 Login', path: '/login' },
          { label: '📋 Register', path: '/register' },
          { label: '💰 Pricing', path: '/pricing' },
        ].map(({ label, path }) => (
          <button key={path} style={S.helpLink} onClick={() => navigate(path)}>{label}</button>
        ))}
      </div>
    </div>
  );
}