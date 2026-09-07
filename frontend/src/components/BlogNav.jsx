import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BrandLogo from './BrandLogo';

// Shared header for the blog's public pages, matching the same sticky,
// blurred, login-aware nav pattern used on Pricing and Job Listings (logo,
// Home, theme toggle, Dashboard if signed in, Login/Get Started if not) - 
// so the blog reads as the same site, not a bolted-on page with its own look.
// Mobile collapses into a hamburger dropdown, same pattern as LandingPage's nav.
const BlogNav = ({ t, themeMode, toggleTheme, siteSettings }) => {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const token = localStorage.getItem('vr-token');
  const isLoggedIn = !!token;
  const userType = localStorage.getItem('vr-user-type') || 'jobseeker';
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
          <div style={{ cursor: 'pointer', flexShrink: 0 }} onClick={() => navigate('/')}>
            <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} />
          </div>

          {/* Desktop links */}
          <div className="vr-blognav-desktop" style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <Link to="/" style={{ color: t.textMuted, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>Home</Link>
            <Link to="/jobs" style={{ color: t.textMuted, textDecoration: 'none', fontSize: 13, fontWeight: 600 }}>Browse Jobs</Link>
            <Link to="/blog" style={{ color: t.accent, textDecoration: 'none', fontSize: 13, fontWeight: 700 }}>Blog</Link>
          </div>

          {/* Desktop right side */}
          <div className="vr-blognav-desktop" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button onClick={toggleTheme} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '8px', padding: '7px 10px', cursor: 'pointer', fontSize: '14px' }}>
              {themeMode === 'dark' ? '☀️' : '🌙'}
            </button>
            {isLoggedIn ? (
              <Link to={dashLink} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>
                Dashboard →
              </Link>
            ) : (
              <>
                <Link to="/login" style={{ color: t.textMuted, textDecoration: 'none', fontSize: '13px', fontWeight: 600, padding: '8px 12px' }}>Login</Link>
                <Link to="/register" style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>Get Started</Link>
              </>
            )}
          </div>

          {/* Mobile controls */}
          <div className="vr-blognav-mobile" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={toggleTheme} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '9px', padding: '7px 9px', cursor: 'pointer', fontSize: '14px' }}>
              {themeMode === 'dark' ? '☀️' : '🌙'}
            </button>
            {isLoggedIn ? (
              <Link to={dashLink} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Dashboard →</Link>
            ) : (
              <Link to="/register" style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 14px', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>Get Started</Link>
            )}
            <button onClick={() => setMenuOpen(o => !o)} aria-label="Menu" style={{ background: 'transparent', border: `1.5px solid ${t.border}`, cursor: 'pointer', width: 38, height: 38, borderRadius: 9, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, flexShrink: 0 }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 16, height: 1.5, background: t.textMuted, borderRadius: 2 }} />)}
            </button>
          </div>
        </div>
      </nav>

      {menuOpen && (
        <div onClick={() => setMenuOpen(false)} className="vr-blognav-mobile" style={{ position: 'sticky', top: 64, zIndex: 99, background: t.bgCard, borderBottom: `1px solid ${t.border}`, padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px rgba(0,0,0,0.2)' }}>
          <Link to="/" style={{ textDecoration: 'none', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', borderBottom: `1px solid ${t.border}` }}>Home</Link>
          <Link to="/jobs" style={{ textDecoration: 'none', color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', borderBottom: `1px solid ${t.border}` }}>Browse Jobs</Link>
          <Link to="/blog" style={{ textDecoration: 'none', color: t.accent, fontSize: 15, fontWeight: 700, padding: '12px 0' }}>Blog</Link>
          {!isLoggedIn && (
            <Link to="/login" style={{ color: t.textMuted, fontSize: 15, fontWeight: 500, padding: '12px 0', textDecoration: 'none', borderTop: `1px solid ${t.border}` }}>Login</Link>
          )}
        </div>
      )}
    </>
  );
};

export default BlogNav;
