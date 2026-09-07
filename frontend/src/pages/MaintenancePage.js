import React, { useEffect } from 'react';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';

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

export default function MaintenancePage({ siteSettings, message }) {
  const { resolved: themeMode } = useTheme();
  const t = T[themeMode];

  useEffect(() => { document.title = 'Under Maintenance · VipRemota'; }, []);

  const S = {
    page: {
      minHeight: '100vh', background: t.bg, color: t.text,
      fontFamily: "'Inter', sans-serif",
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '40px 24px', textAlign: 'center',
    },
    logoBtn: { marginBottom: 40 },
    iconWrap: {
      width: 84, height: 84, borderRadius: '50%', background: t.accentBg,
      border: `1px solid ${t.accent}30`, display: 'flex', alignItems: 'center',
      justifyContent: 'center', fontSize: 38, marginBottom: 28,
    },
    tagline: { fontSize: 'clamp(22px, 4vw, 30px)', fontWeight: 800, margin: '0 0 12px', letterSpacing: '-0.5px' },
    sub: { fontSize: 15, color: t.textMuted, maxWidth: 440, margin: '0 auto', lineHeight: 1.7 },
    card: {
      marginTop: 32, background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 14,
      padding: '18px 24px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: t.textMuted,
    },
  };

  return (
    <div style={S.page}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet" />
      <div style={S.logoBtn}>
        <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={28} />
      </div>
      <div style={S.iconWrap}>🛠️</div>
      <h1 style={S.tagline}>We're making things better</h1>
      <p style={S.sub}>{message || 'VipRemota is currently undergoing scheduled maintenance. We will be back shortly, thank you for your patience.'}</p>
      <div style={S.card}>
        <span role="img" aria-label="pulse">🟢</span>
        <span>Follow our socials for live updates, we'll be back soon.</span>
      </div>
    </div>
  );
}
