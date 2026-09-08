import React, { useEffect, useState, useLayoutEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, useParams, Navigate } from 'react-router-dom';
import MaintenancePage from './pages/MaintenancePage';
import OnboardingPage from './pages/OnboardingPage';
import UserDashboard from './pages/UserDashboard';
import InfluencerDashboard from './pages/InfluencerDashboard';
import AdminDashboard from './pages/AdminDashboard';
import AdminLoginPage from './pages/AdminLoginPage';
import AICVBuilderPage from './pages/AICVBuilderPage';
import ProtectedRoute from './components/ProtectedRoute';
import AdminProtectedRoute from './components/AdminProtectedRoute';
import { UpdateToast, InstallPrompt } from './components/PwaPrompts';
import WhatsAppSupportButton from './components/WhatsAppSupportButton';
import { applyBrandAssets } from './utils/applyBrandAssets';
import { ThemeProvider } from './context/ThemeContext';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// Empty in production - both apps share one origin behind Nginx there
// (see deploy/nginx.conf), so a relative path is enough. Set to
// http://localhost:3000 in local dev, where the Next.js app runs on a
// different port. See frontend-next's dashboardHandoff.js for the mirror
// of this on the other side.
const NEXT_URL = process.env.REACT_APP_NEXT_URL || '';

// Every page that isn't still CRA-only (dashboard/admin/onboarding/CV
// builder) now lives on the Next.js app - landing, jobs, blog, pricing,
// faq, login, register, forgot/reset-password, terms/privacy/refund, and
// 404. Rather than keep a second, stale copy of each here, this forwards
// the full path + query string straight to its Next.js equivalent, so
// there's exactly one live copy of each of those pages.
function RedirectToNext() {
  const location = useLocation();
  useLayoutEffect(() => {
    // Theme doesn't need special handling here - both apps read/write the
    // same host-only 'vr-theme' cookie (see ThemeContext.js), which the
    // browser sends on this navigation regardless of port, so the Next.js
    // app's server already renders the right theme on the very first
    // response. No query param needed.
    window.location.replace(`${NEXT_URL}${location.pathname}${location.search}${location.hash}`);
  }, [location]);
  return null;
}

// Short, memorable influencer link: vipremota.com/r/CODE - silently carries
// the coupon straight into registration, where it attaches to the new
// account and applies itself (prefilled, read-only) on the first purchase.
// An already-registered visitor can't be "referred" a second time, so this
// bounces them to their own dashboard instead - they can still manually
// enter the same coupon code at checkout on their first subscription if
// they want to, that path was never blocked, just not auto-attached here.
function CouponRedirect() {
  const { code } = useParams();
  const isLoggedIn = !!localStorage.getItem('vr-token');
  useLayoutEffect(() => {
    if (!isLoggedIn) window.location.replace(`${NEXT_URL}/register?coupon=${encodeURIComponent(code || '')}`);
  }, [isLoggedIn, code]);
  if (isLoggedIn) return <Navigate to="/dashboard" replace />;
  return null;
}

function AppContent() {
  const location = useLocation();
  const [siteSettings, setSiteSettings] = useState(null);
  const [maintenance, setMaintenance] = useState({ active: false, message: '' });

  useEffect(() => {
    fetch(`${API}/api/settings`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data?.settings) return;
        applyBrandAssets(data.settings);
        setSiteSettings(data.settings);
        setMaintenance({
          active: data.settings.maintenance_mode === 'true',
          message: data.settings.maintenance_message,
        });
      })
      .catch(() => {});
  }, []);

  const isAdminRoute = location.pathname.startsWith('/admin');

  if (maintenance.active && !isAdminRoute) {
    return <MaintenancePage siteSettings={siteSettings} message={maintenance.message} />;
  }

  return (
      <div className="min-h-screen bg-gray-50">
        <UpdateToast />
        {!isAdminRoute && <InstallPrompt />}
        {!isAdminRoute && <WhatsAppSupportButton siteSettings={siteSettings} />}
        <Routes>
          <Route path="/r/:code"             element={<CouponRedirect />}       />
          <Route path="/onboarding"          element={<OnboardingPage />}       />
          <Route path="/dashboard"           element={<ProtectedRoute><UserDashboard /></ProtectedRoute>}        />
          <Route path="/dashboard/:section"  element={<ProtectedRoute><UserDashboard /></ProtectedRoute>}        />
          <Route path="/influencer-dashboard" element={<ProtectedRoute><InfluencerDashboard /></ProtectedRoute>} />
          <Route path="/influencer-dashboard/:section" element={<ProtectedRoute><InfluencerDashboard /></ProtectedRoute>} />
          {/* Bare /admin has no dedicated page - without this it fell through
              to the catch-all RedirectToNext below, which replace()s the URL
              with this same same-origin path, landing back on /admin and
              looping forever (confirmed live). */}
          <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
          <Route path="/admin/dashboard" element={<AdminProtectedRoute><AdminDashboard /></AdminProtectedRoute>} />
          <Route path="/admin/dashboard/:section" element={<AdminProtectedRoute><AdminDashboard /></AdminProtectedRoute>} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/cv-builder" element={<AICVBuilderPage />} />
          <Route path="*" element={<RedirectToNext />} />
        </Routes>
      </div>
  );
}

function App() {
  return (
    <ThemeProvider>
      <Router>
        <AppContent />
      </Router>
    </ThemeProvider>
  );
}

export default App;