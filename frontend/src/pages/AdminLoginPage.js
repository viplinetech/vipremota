import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const AdminLoginPage = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { resolved: theme, toggle: toggleTheme } = useTheme();
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  useEffect(() => {
    if (localStorage.getItem('vr-admin-auth') === 'true') {
      navigate('/admin/dashboard');
    }
  }, [navigate]);

  useEffect(() => {
    (async () => {
      try {
        const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
        const res = await fetch(`${API_URL}/api/settings`);
        if (!res.ok) return;
        const data = await res.json();
        const s = data.settings || data;
        setSiteSettings(s);
        setCachedSettings(s);
      } catch (e) {}
    })();
  }, []);

  const colors = theme === 'dark' ? {
    bg: '#050B18',
    card: '#0D1526',
    border: '#1A2940',
    text: '#F0F6FF',
    muted: '#7B90B2',
    accent: '#3B82F6',
    danger: '#EF4444',
    inputBg: '#0A1020',
  } : {
    bg: '#F1F5FF',
    card: '#FFFFFF',
    border: '#E2E8F0',
    text: '#0F172A',
    muted: '#475569',
    accent: '#2563EB',
    danger: '#DC2626',
    inputBg: '#F8FAFC',
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');

    if (!email || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setLoading(true);

    try {
      const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
      const res = await fetch(`${API_URL}/api/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || 'Invalid email or password. Access denied.');
        setLoading(false);
        return;
      }

      // Store admin session
      localStorage.setItem('vr-admin-auth', 'true');
      localStorage.setItem('vr-admin-token', data.token);  // ← admin token only - never overwrites vr-token
      localStorage.setItem('vr-admin-name', data.admin.name);
      localStorage.setItem('vr-admin-role', data.admin.role);
      localStorage.setItem('vr-admin-email', data.admin.email);
      localStorage.setItem('vr-admin-permissions', JSON.stringify(data.admin.permissions || []));

      navigate('/admin/dashboard');

    } catch (err) {
      setError('Cannot connect to server. Make sure the backend is running on port 5000.');
      setLoading(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: colors.bg,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'Inter', sans-serif",
      padding: '24px',
      position: 'relative',
    }}>

      {/* Google Font */}
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />

      {/* Subtle background grid */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 0, pointerEvents: 'none',
        backgroundImage: theme === 'dark'
          ? 'linear-gradient(rgba(59,130,246,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(59,130,246,0.03) 1px, transparent 1px)'
          : 'linear-gradient(rgba(37,99,235,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(37,99,235,0.04) 1px, transparent 1px)',
        backgroundSize: '40px 40px',
      }} />

      {/* Top corner theme toggle */}
      <button
        onClick={toggleTheme}
        style={{
          position: 'fixed', top: 20, right: 20,
          background: colors.card, border: `1px solid ${colors.border}`,
          borderRadius: 10, padding: '8px 14px',
          color: colors.muted, cursor: 'pointer', fontSize: 13,
          zIndex: 10,
        }}
      >
        {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
      </button>

      {/* Card */}
      <div style={{
        position: 'relative', zIndex: 1,
        background: colors.card,
        border: `1px solid ${colors.border}`,
        borderRadius: 20,
        padding: '48px 44px',
        width: '100%',
        maxWidth: 420,
        boxShadow: theme === 'dark'
          ? '0 24px 64px rgba(0,0,0,0.5)'
          : '0 24px 64px rgba(0,0,0,0.08)',
      }}>

        {/* Logo + Brand */}
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div style={{
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: 56, height: 56, borderRadius: 14,
            background: 'linear-gradient(135deg, #1D4ED8, #3B82F6)',
            marginBottom: 16,
            boxShadow: '0 8px 24px rgba(59,130,246,0.3)',
          }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
              <path d="M12 2L2 7l10 5 10-5-10-5z" fill="white" opacity="0.9"/>
              <path d="M2 17l10 5 10-5M2 12l10 5 10-5" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <BrandLogo siteSettings={siteSettings} mode={theme} accentColor={colors.accent} onClick={() => {}} />
          </div>
          <div style={{
            fontSize: 11, fontWeight: 600, letterSpacing: 2,
            color: colors.accent, textTransform: 'uppercase', marginTop: 4,
          }}>
            Admin Portal
          </div>
        </div>

        {/* Heading */}
        <div style={{ marginBottom: 28 }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: colors.text, margin: 0, marginBottom: 6 }}>
            Sign in to Admin
          </h1>
          <p style={{ fontSize: 13, color: colors.muted, margin: 0, lineHeight: 1.5 }}>
            Restricted access. Authorised personnel only.
          </p>
        </div>

        {/* Error */}
        {error && (
          <div style={{
            background: theme === 'dark' ? 'rgba(239,68,68,0.1)' : '#FEF2F2',
            border: `1px solid ${theme === 'dark' ? 'rgba(239,68,68,0.3)' : '#FECACA'}`,
            borderRadius: 10, padding: '11px 14px',
            color: colors.danger, fontSize: 13, marginBottom: 20,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span>⚠️</span> {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleLogin}>
          {/* Email */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: colors.text, marginBottom: 7 }}>
              Admin Email
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="xxx@xxx.com"
              autoComplete="username"
              style={{
                width: '100%', boxSizing: 'border-box',
                background: colors.inputBg,
                border: `1px solid ${colors.border}`,
                borderRadius: 10, padding: '12px 14px',
                color: colors.text, fontSize: 14,
                outline: 'none', transition: 'border 0.2s',
              }}
              onFocus={e => e.target.style.borderColor = colors.accent}
              onBlur={e => e.target.style.borderColor = colors.border}
            />
          </div>

          {/* Password */}
          <div style={{ marginBottom: 24 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, color: colors.text, marginBottom: 7 }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                style={{
                  width: '100%', boxSizing: 'border-box',
                  background: colors.inputBg,
                  border: `1px solid ${colors.border}`,
                  borderRadius: 10, padding: '12px 44px 12px 14px',
                  color: colors.text, fontSize: 14,
                  outline: 'none', transition: 'border 0.2s',
                }}
                onFocus={e => e.target.style.borderColor = colors.accent}
                onBlur={e => e.target.style.borderColor = colors.border}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute', right: 12, top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none', border: 'none',
                  color: colors.muted, cursor: 'pointer', fontSize: 16,
                  padding: 4,
                }}
              >
                {showPassword ? '🙈' : '👁️'}
              </button>
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              background: loading
                ? colors.border
                : 'linear-gradient(135deg, #1D4ED8, #3B82F6)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              padding: '13px',
              fontSize: 15,
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              transition: 'opacity 0.2s, transform 0.1s',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
            onMouseEnter={e => { if (!loading) e.target.style.opacity = '0.92'; }}
            onMouseLeave={e => { e.target.style.opacity = '1'; }}
          >
            {loading ? (
              <>
                <span style={{
                  width: 16, height: 16, borderRadius: '50%',
                  border: '2px solid rgba(255,255,255,0.3)',
                  borderTopColor: '#fff',
                  display: 'inline-block',
                  animation: 'spin 0.7s linear infinite',
                }} />
                Verifying...
              </>
            ) : (
              'Sign In to Admin'
            )}
          </button>
        </form>

        {/* Footer note */}
        <p style={{
          textAlign: 'center', fontSize: 12,
          color: colors.muted, marginTop: 24, lineHeight: 1.6,
        }}>
          🔒 This portal is for VipRemota administrators only.<br />
          Unauthorised access attempts are logged.
        </p>
      </div>

      {/* Back to site link */}
      <a
        href="/"
        style={{
          position: 'relative', zIndex: 1,
          marginTop: 20, fontSize: 13,
          color: colors.muted, textDecoration: 'none',
        }}
        onMouseEnter={e => e.target.style.color = colors.accent}
        onMouseLeave={e => e.target.style.color = colors.muted}
      >
        ← Back to VipRemota
      </a>

      {/* Spinner animation */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
};

export default AdminLoginPage;