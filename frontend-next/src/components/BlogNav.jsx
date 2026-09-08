'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import { craLinkProps } from '@/lib/dashboardHandoff';
import { performLogout } from '@/lib/logout';
import { consumeLogoutHandoff } from '@/lib/logoutHandoff';

// Ported 1:1 from the CRA app's BlogNav.jsx (post-bugfix version - the
// mobile dropdown's missing `display:flex` and the Dashboard/Get-Started
// mismatch were both already fixed there before this migration).
const BlogNav = ({ t, themeMode, toggleTheme, siteSettings }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [userType, setUserType] = useState('jobseeker');

  // Auth state lives in localStorage - read after mount only, to avoid
  // hydration mismatches (SSR always renders the logged-out shell first).
  React.useEffect(() => {
    consumeLogoutHandoff();
    setIsLoggedIn(!!localStorage.getItem('vr-token'));
    setUserType(localStorage.getItem('vr-user-type') || 'jobseeker');
  }, []);

  const dashLink = userType === 'influencer' ? '/influencer-dashboard' : '/dashboard';

  return (
    <>
      <style>{`
        @media (max-width: 760px) {
          .vr-blognav-desktop { display: none !important; }
        }
        @media (min-width: 761px) {
          .vr-blognav-mobile { display: none !important; }
        }
      `}</style>
      <nav style={{
        position: 'sticky', top: 0, zIndex: 100,
        background: themeMode === 'dark' ? 'rgba(5,11,24,0.92)' : 'rgba(250,251,255,0.92)',
        backdropFilter: 'blur(16px)', borderBottom: `1px solid ${t.border}`, padding: '0 16px',
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', height: '64px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          <div style={{ flexShrink: 0 }}>
            <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} />
          </div>

          <div className="vr-blognav-desktop" style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <Link href="/" style={{ color: t.textMuted, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>Home</Link>
            <Link href="/jobs" style={{ color: t.textMuted, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>Browse Jobs</Link>
            <Link href="/pricing" style={{ color: t.textMuted, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>Pricing</Link>
            <Link href="/blog" style={{ color: t.accent, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>Blog</Link>
          </div>

          <div className="vr-blognav-desktop" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button onClick={toggleTheme} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '8px', padding: '7px 10px', cursor: 'pointer', fontSize: '14px' }}>
              {themeMode === 'dark' ? '☀️' : '🌙'}
            </button>
            {isLoggedIn ? (
              <>
                <button onClick={() => performLogout()} style={{ background: 'none', border: 'none', color: t.textMuted, fontSize: '13px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', padding: '8px 4px' }}>
                  Sign Out
                </button>
                <Link {...craLinkProps(dashLink)} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>
                  Dashboard →
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" style={{ color: t.textMuted, textDecoration: 'none', fontSize: '13px', fontWeight: 600, padding: '8px 12px' }}>Login</Link>
                <Link href="/register" style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>Get Started</Link>
              </>
            )}
          </div>

          <div className="vr-blognav-mobile" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={toggleTheme} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '9px', minWidth: '40px', minHeight: '40px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: '14px' }}>
              {themeMode === 'dark' ? '☀️' : '🌙'}
            </button>
            {isLoggedIn ? (
              <Link {...craLinkProps(dashLink)} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '11px 14px', minHeight: '40px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Dashboard →</Link>
            ) : (
              <Link href="/register" style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '11px 14px', minHeight: '40px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Get Started</Link>
            )}
            <button onClick={() => setMenuOpen(o => !o)} aria-label="Menu" style={{ background: 'transparent', border: `1.5px solid ${t.border}`, cursor: 'pointer', width: 40, height: 40, borderRadius: 9, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, flexShrink: 0 }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 16, height: 1.5, background: t.textMuted, borderRadius: 2 }} />)}
            </button>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div onClick={() => setMenuOpen(false)} className="vr-blognav-mobile" style={{ position: 'sticky', top: 64, zIndex: 99, background: t.bgCard, borderBottom: `1px solid ${t.border}`, padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>
          <Link href="/" style={{ textDecoration: 'none', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', borderBottom: `1px solid ${t.border}` }}>Home</Link>
          <Link href="/jobs" style={{ textDecoration: 'none', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', borderBottom: `1px solid ${t.border}` }}>Browse Jobs</Link>
          <Link href="/pricing" style={{ textDecoration: 'none', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', borderBottom: `1px solid ${t.border}` }}>Pricing</Link>
          <Link href="/blog" style={{ textDecoration: 'none', color: t.accent, fontSize: 15, fontWeight: 700, padding: '12px 0' }}>Blog</Link>
          {isLoggedIn ? (
            <button onClick={() => performLogout()} style={{ background: 'none', border: 'none', textAlign: 'left', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', cursor: 'pointer', fontFamily: 'inherit', borderTop: `1px solid ${t.border}` }}>Sign Out</button>
          ) : (
            <Link href="/login" style={{ color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', textDecoration: 'none', borderTop: `1px solid ${t.border}` }}>Login</Link>
          )}
        </div>
      )}
    </>
  );
};

export default BlogNav;
