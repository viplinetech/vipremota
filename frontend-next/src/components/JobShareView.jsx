'use client';

import React from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import { useTheme } from '@/context/ThemeContext';

const themes = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526',
    border: '#1A2940', text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.1)',
    gold: '#F59E0B', goldBg: 'rgba(245,158,11,0.1)',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF',
    border: '#E2E8F0', text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)',
    gold: '#D97706', goldBg: 'rgba(217,119,6,0.08)',
  },
};

const fmtPosted = (iso) => {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });
};

// Deliberately renders ONLY the job's title and high-level attributes
// (category, employment type, remote/location, posted date) - never the
// hiring company, salary, description, or apply link, even though some of
// those already come back from the API. This page exists specifically to
// be the "External apply" destination for a job posted through LinkedIn's
// own free job-posting tool (see Admin Dashboard's "Share Link" button),
// so it needs to stand on its own as a professional teaser that converts
// a LinkedIn visitor into a signed-up VipRemota user - showing everything
// here would remove the reason to sign up at all.
export default function JobShareView({ job, siteSettings }) {
  const { resolved } = useTheme();
  const t = themes[resolved] || themes.dark;

  const redirectTarget = '/dashboard';
  const registerHref = `/register?redirect=${encodeURIComponent(redirectTarget)}&source=share`;
  const loginHref = `/login?redirect=${encodeURIComponent(redirectTarget)}`;

  const posted = fmtPosted(job.posted_date);

  return (
    <div style={{
      minHeight: '100vh', background: t.bg, color: t.text,
      fontFamily: "'Inter',-apple-system,BlinkMacSystemFont,sans-serif",
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      padding: '48px 20px',
    }}>
      <div style={{ marginBottom: 40 }}>
        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} height={32} mobileHeight={26} />
      </div>

      <div style={{
        width: '100%', maxWidth: 480, background: t.bgCard, border: `1px solid ${t.border}`,
        borderRadius: 20, padding: '36px 32px', boxShadow: '0 16px 48px rgba(0,0,0,0.18)', textAlign: 'center',
      }}>
        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 20,
          background: t.accentBg, color: t.accent, fontSize: 12, fontWeight: 700, marginBottom: 18,
        }}>
          💼 Remote Job
        </div>

        <h1 style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.3, marginBottom: 14 }}>{job.title}</h1>

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 24 }}>
          {job.category && (
            <span style={{ fontSize: 12, fontWeight: 600, color: t.textMuted, background: `${t.textMuted}12`, padding: '5px 12px', borderRadius: 20 }}>{job.category}</span>
          )}
          {job.employment_type && (
            <span style={{ fontSize: 12, fontWeight: 600, color: t.textMuted, background: `${t.textMuted}12`, padding: '5px 12px', borderRadius: 20 }}>{job.employment_type}</span>
          )}
          <span style={{ fontSize: 12, fontWeight: 600, color: t.gold, background: t.goldBg, padding: '5px 12px', borderRadius: 20 }}>🌍 Remote</span>
          {posted && (
            <span style={{ fontSize: 12, fontWeight: 600, color: t.textFaint }}>Posted {posted}</span>
          )}
        </div>

        <div style={{
          background: `${t.accent}08`, border: `1px solid ${t.accent}25`, borderRadius: 14,
          padding: '16px 18px', marginBottom: 24, textAlign: 'left',
        }}>
          <p style={{ fontSize: 13.5, color: t.textMuted, lineHeight: 1.6, margin: 0 }}>
            🔒 <strong style={{ color: t.text }}>Company, salary, and how to apply are visible after you sign up.</strong> VipRemota screens every listing for scams and matches you with roles fitting your profile, free of charge.
          </p>
        </div>

        <Link href={registerHref} style={{
          display: 'block', width: '100%', padding: '14px', borderRadius: 12,
          background: t.accent, color: '#fff', fontSize: 15, fontWeight: 700,
          textDecoration: 'none', marginBottom: 12,
        }}>
          Sign Up Free to View & Apply →
        </Link>

        <p style={{ fontSize: 13, color: t.textMuted, margin: 0 }}>
          Already have an account? <Link href={loginHref} style={{ color: t.accent, fontWeight: 700, textDecoration: 'none' }}>Sign in</Link>
        </p>
      </div>

      <p style={{ fontSize: 12, color: t.textFaint, marginTop: 32, textAlign: 'center', maxWidth: 420, lineHeight: 1.6 }}>
        VipRemota finds verified remote jobs for Africans that pay in USD, screened for scams. New roles added daily.
      </p>
    </div>
  );
}
