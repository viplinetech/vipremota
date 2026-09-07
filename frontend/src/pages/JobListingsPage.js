import React, { useState, useMemo, useEffect, useCallback } from 'react';
import BrandLogo from '../components/BrandLogo';
import { Link, useNavigate } from 'react-router-dom';
import AdBanner from '../components/AdBanner';
import UpgradeGateModal from '../components/UpgradeGateModal';
import FreePlanNotice from '../components/FreePlanNotice';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = (process.env.REACT_APP_API_URL || 'http://localhost:5000') + '/api';

// ─── THEMES ───────────────────────────────────────────────────────────────────
const themes = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', bgHover: '#111E33',
    border: '#1A2940', borderHover: '#2A4060',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.1)',
    gold: '#F59E0B', goldBg: 'rgba(245,158,11,0.1)',
    success: '#22C55E', successBg: 'rgba(34,197,94,0.1)',
    danger: '#EF4444', pill: '#0A1628', pillBorder: '#1E3A5F',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', bgHover: '#F4F7FE',
    border: '#E2E8F0', borderHover: '#CBD5E1',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)',
    gold: '#D97706', goldBg: 'rgba(217,119,6,0.08)',
    success: '#16A34A', successBg: 'rgba(22,163,74,0.08)',
    danger: '#DC2626', pill: '#EEF2FF', pillBorder: '#C7D2FE',
  },
};

const DEFAULT_CATEGORIES = [
  'Tech & Development','Design & Creative','Marketing & Growth',
  'Writing & Content','Customer Support','Sales & Business Dev','Business & Operations',
  'Virtual & Executive Assistant','Project & Program Management','Product',
  'Data & Analytics','Finance & Accounting','HR & Recruiting','Education & Training',
];
const JOB_TYPES = ['All Types','Full-time','Part-time','Contract','Freelance'];
const EXPERIENCE_LEVELS = ['All Levels','Entry-level','Mid-level','Senior'];
const SORT_OPTIONS = ['Newest First','Most Relevant'];
const PAGE_SIZE = 50;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const stripHtml = (str = '') =>
  str
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&hellip;/g, '...').replace(/&mdash;/g, '-').replace(/&ndash;/g, '-')
    .replace(/&#[0-9]+;/g, ' ').replace(/\n{3,}/g, '\n\n').trim();

// Renders **bold** markers as <strong> section headers and groups consecutive
// bullet lines (•, -, *) into a real <ul><li> list with a clean, professional
// dot marker - rather than dumping the bullet characters as flat text.
const renderInline = (line, keyPrefix) => {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, partIdx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={`${keyPrefix}-${partIdx}`} style={{ fontWeight: 700, color: 'inherit' }}>{part.slice(2, -2)}</strong>;
    }
    return part ? <span key={`${keyPrefix}-${partIdx}`}>{part}</span> : null;
  });
};

const BULLET_RE = /^[•*-]\s+/;

const renderDescription = (text = '') => {
  if (!text) return null;
  const lines = text.split('\n');
  const blocks = [];
  let bulletBuffer = [];

  const flushBullets = () => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} style={{ margin: '4px 0 12px', paddingLeft: '20px', listStyle: 'none' }}>
        {bulletBuffer.map((line, i) => (
          <li key={i} style={{ position: 'relative', paddingLeft: '16px', marginBottom: '6px', lineHeight: 1.6 }}>
            <span style={{ position: 'absolute', left: 0, top: '9px', width: '5px', height: '5px', borderRadius: '50%', background: 'currentColor', opacity: 0.65 }} />
            {renderInline(line.replace(BULLET_RE, ''), `li-${blocks.length}-${i}`)}
          </li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed) { flushBullets(); blocks.push(<br key={`br-${lineIdx}`} />); return; }
    if (BULLET_RE.test(trimmed)) { bulletBuffer.push(trimmed); return; }
    flushBullets();
    if (trimmed.startsWith('**') && trimmed.endsWith('**')) {
      blocks.push(
        <span key={`h-${lineIdx}`} style={{ display: 'block', marginTop: '12px', marginBottom: '4px', fontSize: '14px' }}>
          {renderInline(trimmed, `h-${lineIdx}`)}
        </span>
      );
      return;
    }
    blocks.push(<span key={`p-${lineIdx}`} style={{ display: 'block' }}>{renderInline(trimmed, `p-${lineIdx}`)}</span>);
  });
  flushBullets();
  return blocks;
};

const normalizeJob = (j) => ({
  ...j,
  companyLogo: (j.company || 'J').substring(0, 2).toUpperCase(),
  type:        j.employment_type || j.type || 'Full-time',
  location:    !j.country || j.country === 'Worldwide'
                 ? 'Remote, Worldwide'
                 : j.country === 'Africa Friendly'
                   ? 'Remote, Africa Friendly 🌍'
                   : 'Remote, ' + j.country,
  posted:      j.posted_date
                 ? new Date(j.posted_date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })
                 : 'Recently',
  tags:        Array.isArray(j.tags)
                 ? j.tags
                 : (j.tags ? j.tags.split(',').map(tg => tg.trim()).filter(Boolean) : []),
  hashtags:    Array.isArray(j.hashtags)
                 ? j.hashtags
                 : (j.hashtags ? j.hashtags.split(',').map(tg => tg.trim()).filter(Boolean) : []),
  description: j.description ? stripHtml(j.description) : '',
  verified:    j.is_verified || false,
  hot:         j.is_hot      || false,
  saved:       false,
  experience:  j.experience_level || 'Mid-level',
  apply_link:  j.apply_link || j.apply_url || null,
});

// ─── COMPANY AVATAR ───────────────────────────────────────────────────────────
function CompanyAvatar({ initials, t }) {
  const colors = ['#3B82F6','#8B5CF6','#EC4899','#14B8A6','#F59E0B','#EF4444','#22C55E','#F97316'];
  const color = colors[(initials || 'J').charCodeAt(0) % colors.length];
  return (
    <div style={{
      width: '48px', height: '48px', borderRadius: '12px',
      background: `${color}22`, border: `1.5px solid ${color}44`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontWeight: 800, fontSize: '14px', color, flexShrink: 0,
      fontFamily: 'Inter, sans-serif', letterSpacing: '0.5px',
    }}>{initials}</div>
  );
}

// ─── JOB CARD ─────────────────────────────────────────────────────────────────
function JobCard({ job, t, onSave, onView }) {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => onView(job)}
      style={{
        background: t.bgCard, border: `1px solid ${hovered ? t.borderHover : t.border}`,
        borderRadius: '16px', padding: '20px', cursor: 'pointer',
        transition: 'all 0.18s ease',
        transform: hovered ? 'translateY(-2px)' : 'translateY(0)',
        boxShadow: hovered ? '0 8px 32px rgba(0,0,0,0.15)' : 'none',
        position: 'relative', overflow: 'hidden',
      }}
    >
      {job.hot && (
        <div style={{
          position: 'absolute', top: 0, right: 0, width: '120px', height: '120px',
          background: `radial-gradient(circle at top right, ${t.gold}18, transparent 70%)`,
          pointerEvents: 'none',
        }} />
      )}
      {/* Top row */}
      <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start', marginBottom: '14px' }}>
        <CompanyAvatar initials={job.companyLogo} t={t} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '3px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: t.text, margin: 0, lineHeight: 1.3 }}>{job.title}</h3>
            {job.hot && (
              <span style={{ fontSize: '10px', fontWeight: 700, background: t.goldBg, color: t.gold, border: `1px solid ${t.gold}44`, borderRadius: '6px', padding: '2px 7px' }}>🔥 HOT</span>
            )}
          </div>
          {job.is_gated ? (
            <p style={{ fontSize: '13px', color: t.textMuted, margin: 0, display: 'flex', alignItems: 'center', gap: 5 }}>
              <span>🔒</span>
              <span style={{ filter: 'blur(4px)', userSelect: 'none' }}>Confidential Employer</span>
            </p>
          ) : (
            <p style={{ fontSize: '13px', color: t.textMuted, margin: 0 }}>{job.company}</p>
          )}
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onSave(job.id); }}
          title={job.saved ? 'Remove from saved' : 'Save Job'}
          style={{
            background: job.saved ? t.accentBg : 'transparent',
            border: `1px solid ${job.saved ? t.accent : t.border}`,
            borderRadius: '8px', padding: '6px 8px', cursor: 'pointer',
            color: job.saved ? t.accent : t.textMuted, fontSize: '15px',
            flexShrink: 0, transition: 'all 0.15s', lineHeight: 1,
          }}
        >🔖</button>
      </div>
      {/* Meta */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '12px', fontSize: '12px' }}>
        <span style={{ color: t.textMuted }}>📍 {job.location}</span>
        <span style={{ color: t.textMuted }}>⏰ {job.type}</span>
        <span style={{ color: t.textMuted }}>🕐 {job.posted}</span>
      </div>
      {job.verified && (
        <div style={{ marginBottom: '12px' }}>
          <span style={{ fontSize: '11px', fontWeight: 600, color: t.success, background: t.successBg, border: `1px solid ${t.success}33`, borderRadius: '6px', padding: '3px 8px' }}>
            ✅ Verified
          </span>
        </div>
      )}
      {/* Tags */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {job.tags.slice(0, 4).map(tag => (
          <span key={tag} style={{ fontSize: '11px', fontWeight: 600, color: t.accent, background: t.accentBg, border: `1px solid ${t.accent}33`, borderRadius: '20px', padding: '3px 10px' }}>
            {tag}
          </span>
        ))}
        <span style={{ fontSize: '11px', color: t.textFaint, background: t.pill, border: `1px solid ${t.pillBorder}`, borderRadius: '20px', padding: '3px 10px' }}>
          {job.experience}
        </span>
      </div>
    </div>
  );
}

// ─── SHARE BAR ────────────────────────────────────────────────────────────────
// Ready-to-copy hashtags plus one-tap share to WhatsApp/X/LinkedIn, mirroring
// the blog's share bar so the pattern is consistent across the site.
const SHARE_ICONS = {
  whatsapp: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12.001 2C6.478 2 2 6.478 2 12c0 1.85.505 3.58 1.382 5.065L2 22l5.077-1.362A9.94 9.94 0 0012.001 22C17.523 22 22 17.523 22 12S17.523 2 12.001 2zm5.4 14.15c-.225.63-1.316 1.21-1.816 1.24-.5.03-.9.19-3.02-.63-2.55-1-4.16-3.6-4.29-3.77-.13-.17-1.02-1.36-1.02-2.6 0-1.24.65-1.85.88-2.1.23-.25.5-.31.66-.31.17 0 .33 0 .48.01.15.01.36-.06.56.43.2.5.68 1.72.74 1.85.06.13.1.28.02.45-.08.17-.12.28-.24.43-.12.15-.25.34-.36.46-.12.13-.24.26-.1.51.14.25.62 1.03 1.34 1.67.92.82 1.7 1.08 1.95 1.2.25.12.4.1.55-.06.15-.17.63-.73.8-.98.17-.25.34-.2.56-.12.23.08 1.44.68 1.69.8.25.13.41.19.47.3.06.11.06.63-.16 1.24z"/></svg>
  ),
  twitter: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
  ),
  linkedin: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.03-1.85-3.03-1.85 0-2.14 1.45-2.14 2.94v5.66H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.07 2.07 0 11.02-4.13 2.07 2.07 0 01-.02 4.13zM7.12 20.45H3.56V9h3.56z"/></svg>
  ),
};

function JobShareBar({ job, t }) {
  const [copied, setCopied] = useState(false);
  const applyUrl = job.apply_link || `https://www.vipremota.com/jobs`;
  const hashtagLine = (job.hashtags || []).join(' ');
  const shareText = `${job.title} at ${job.company} - remote, apply here: ${applyUrl}${hashtagLine ? `\n\n${hashtagLine}` : ''}`;
  const shareLinks = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(shareText)}`,
    twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(applyUrl)}`,
  };
  const copyHashtags = () => {
    navigator.clipboard.writeText(hashtagLine).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  if ((job.hashtags || []).length === 0) return null;

  return (
    <div style={{ marginBottom: '24px', background: t.bg, border: `1px solid ${t.border}`, borderRadius: '12px', padding: '14px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10 }}>
        <h4 style={{ fontSize: '13px', fontWeight: 700, color: t.text, margin: 0 }}>Share this job</h4>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {[['whatsapp','#25D366'],['twitter','#000000'],['linkedin','#0A66C2']].map(([key,color]) => (
            <a key={key} href={shareLinks[key]} target="_blank" rel="noopener noreferrer" aria-label={`Share on ${key}`}
              style={{ width: 32, height: 32, borderRadius: '50%', border: `1px solid ${t.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textMuted, transition: 'all 0.18s', flexShrink: 0 }}
              onMouseEnter={e => { e.currentTarget.style.background = color; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = color; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = t.textMuted; e.currentTarget.style.borderColor = t.border; }}
            >{SHARE_ICONS[key]}</a>
          ))}
          <button onClick={copyHashtags} style={{ fontSize: '11px', fontWeight: 700, padding: '6px 10px', borderRadius: '8px', border: `1px solid ${copied ? t.accent : t.border}`, background: copied ? t.accentBg : 'transparent', color: copied ? t.accent : t.textMuted, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
            {copied ? '✓ Copied' : 'Copy tags'}
          </button>
        </div>
      </div>
      <p style={{ fontSize: '12px', color: t.textMuted, lineHeight: 1.7, margin: 0, wordBreak: 'break-word' }}>{hashtagLine}</p>
    </div>
  );
}

// ─── JOB DETAIL MODAL ─────────────────────────────────────────────────────────
function JobDetailModal({ job, t, onClose, onSave, isLoggedIn, dashLink, onUnlock }) {
  if (!job) return null;
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '20px' }}
      onClick={onClose}
    >
      <div
        style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '20px', padding: '32px', maxWidth: '620px', width: '100%', maxHeight: '85vh', overflowY: 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <CompanyAvatar initials={job.companyLogo} t={t} />
            <div>
              <h2 style={{ fontSize: '20px', fontWeight: 800, color: t.text, margin: '0 0 4px' }}>{job.title}</h2>
              {job.is_gated ? (
                <p style={{ fontSize: '14px', color: t.textMuted, margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span>🔒</span><span style={{ filter: 'blur(4px)', userSelect: 'none' }}>Confidential Employer</span>
                </p>
              ) : (
                <p style={{ fontSize: '14px', color: t.textMuted, margin: 0 }}>{job.company}</p>
              )}
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: `1px solid ${t.border}`, borderRadius: '8px', padding: '6px 10px', cursor: 'pointer', color: t.textMuted, fontSize: '16px' }}>✕</button>
        </div>

        {/* Badges */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '20px' }}>
          {job.hot      && <span style={{ fontSize: '11px', fontWeight: 700, background: t.goldBg, color: t.gold, border: `1px solid ${t.gold}44`, borderRadius: '6px', padding: '3px 9px' }}>🔥 HOT JOB</span>}
          {job.verified && <span style={{ fontSize: '11px', fontWeight: 600, color: t.success, background: t.successBg, border: `1px solid ${t.success}33`, borderRadius: '6px', padding: '3px 9px' }}>✅ Verified Employer</span>}
          <span style={{ fontSize: '11px', fontWeight: 600, color: t.textMuted, background: t.pill, border: `1px solid ${t.pillBorder}`, borderRadius: '6px', padding: '3px 9px' }}>{job.type}</span>
          <span style={{ fontSize: '11px', fontWeight: 600, color: t.textMuted, background: t.pill, border: `1px solid ${t.pillBorder}`, borderRadius: '6px', padding: '3px 9px' }}>{job.experience}</span>
        </div>

        {/* Info grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '24px' }}>
          {[
            { label: 'Location', value: job.location,                    color: t.text },
            { label: 'Category', value: job.category,                    color: t.text },
            { label: 'Posted',   value: job.posted,                      color: t.text },
          ].map(item => (
            <div key={item.label} style={{ background: t.bg, borderRadius: '10px', padding: '12px 14px', border: `1px solid ${t.border}` }}>
              <p style={{ fontSize: '11px', color: t.textMuted, margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>{item.label}</p>
              <p style={{ fontSize: '13px', fontWeight: 700, color: item.color, margin: 0 }}>{item.value}</p>
            </div>
          ))}
        </div>

        {/* Description */}
        <div style={{ marginBottom: '24px' }}>
          <h4 style={{ fontSize: '14px', fontWeight: 700, color: t.text, margin: '0 0 10px' }}>About this role</h4>
          {job.description && job.description.trim() ? (
            <div style={{ fontSize: '14px', color: t.textMuted, lineHeight: 1.8, margin: 0 }}>
              {renderDescription(job.description)}
            </div>
          ) : (
            <p style={{ fontSize: '14px', color: t.textFaint, fontStyle: 'italic', margin: 0 }}>
              No description available. Click Apply Now to view full job details on the employer website.
            </p>
          )}
        </div>

        {/* Skills */}
        {job.tags.length > 0 && (
          <div style={{ marginBottom: '28px' }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, color: t.text, margin: '0 0 10px' }}>Skills required</h4>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {job.tags.map(tag => (
                <span key={tag} style={{ fontSize: '12px', fontWeight: 600, color: t.accent, background: t.accentBg, border: `1px solid ${t.accent}33`, borderRadius: '20px', padding: '4px 12px' }}>{tag}</span>
              ))}
            </div>
          </div>
        )}

        <JobShareBar job={job} t={t} />

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: '12px' }}>
          {job.is_gated ? (
            <button
              onClick={onUnlock}
              style={{ flex: 1, background: t.accent, color: '#fff', borderRadius: '12px', padding: '14px', textAlign: 'center', fontWeight: 700, fontSize: '15px', border: 'none', cursor: 'pointer', fontFamily: 'inherit' }}
            >🔒 Unlock to Apply →</button>
          ) : isLoggedIn ? (
            job.apply_link ? (
              <a
                href={job.apply_link} target="_blank" rel="noopener noreferrer"
                onClick={() => {
                  const token = localStorage.getItem('vr-token');
                  if (!token) return;
                  fetch(`${API}/applications`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      job_id: job.id,
                      job_title: job.title,
                      company: job.company,
                      apply_url: job.apply_link,
                      status: 'applied',
                    }),
                  }).catch(() => {});
                }}
                style={{ flex: 1, background: t.accent, color: '#fff', borderRadius: '12px', padding: '14px', textAlign: 'center', fontWeight: 700, fontSize: '15px', textDecoration: 'none', display: 'block' }}
              >Apply Now →</a>
            ) : (
              <Link
                to={dashLink}
                style={{ flex: 1, background: t.accent, color: '#fff', borderRadius: '12px', padding: '14px', textAlign: 'center', fontWeight: 700, fontSize: '15px', textDecoration: 'none', display: 'block' }}
              >Apply via Dashboard →</Link>
            )
          ) : (
            <Link
              to="/login?redirect=/jobs"
              style={{ flex: 1, background: t.accent, color: '#fff', borderRadius: '12px', padding: '14px', textAlign: 'center', fontWeight: 700, fontSize: '15px', textDecoration: 'none', display: 'block' }}
            >🔐 Login to Apply →</Link>
          )}
          <button
            onClick={() => onSave(job.id)}
            style={{
              background: job.saved ? t.accentBg : 'transparent',
              border: `1px solid ${job.saved ? t.accent : t.border}`,
              color: job.saved ? t.accent : t.textMuted,
              borderRadius: '12px', padding: '14px 18px',
              cursor: 'pointer', fontWeight: 700, fontSize: '14px',
            }}
          >{job.saved ? '🔖 Saved' : '🔖 Save'}</button>
        </div>

        {/* Scam warning */}
        <div style={{ marginTop: '16px', background: t.goldBg, border: `1px solid ${t.gold}33`, borderRadius: '10px', padding: '10px 14px', fontSize: '12px', color: t.gold }}>
          🛡️ <strong>Scam Alert:</strong> Never pay money to get a job. Legitimate employers do not charge application fees.
        </div>
      </div>
    </div>
  );
}

// ─── MAIN PAGE ─────────────────────────────────────────────────────────────────
export default function JobListingsPage() {
  const { resolved: themeMode, toggle: toggleTheme } = useTheme();
  const t = themes[themeMode] || themes.dark;

  const [jobs, setJobs]                   = useState([]);
  const [loading, setLoading]             = useState(true);
  const [loadError, setLoadError]         = useState('');
  const [totalCount, setTotalCount]       = useState(0);
  const [search, setSearch]               = useState('');
  const [category, setCategory]           = useState('All Categories');
  const [jobType, setJobType]             = useState('All Types');
  const [experience, setExperience]       = useState('All Levels');
  const [hotOnly, setHotOnly]             = useState(false);
  const [sortBy, setSortBy]               = useState('Newest First');
  const [selectedJob, setSelectedJob]     = useState(null);
  const [showUpgradeGate, setShowUpgradeGate] = useState(false);
  const [effectivePlan, setEffectivePlan] = useState(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [page, setPage]                   = useState(1);
  const [adBannerConfig, setAdBannerConfig] = useState(null);
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  const adminCategories = Array.isArray(siteSettings?.job_categories_json)
    ? siteSettings.job_categories_json.filter(c => c.active !== false).map(c => c.name).filter(Boolean)
    : [];
  const CATEGORIES = ['All Categories', ...(adminCategories.length ? adminCategories : DEFAULT_CATEGORIES)];

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/settings`);
        if (!res.ok) return;
        const data = await res.json();
        const s = data.settings || data;
        setSiteSettings(s);
        setCachedSettings(s);
        let adBanners = s.ad_banners_json;
        if (typeof adBanners === 'string') { try { adBanners = JSON.parse(adBanners); } catch { adBanners = null; } }
        if (adBanners?.job_listings) setAdBannerConfig(adBanners.job_listings);
      } catch (e) {}
    })();
  }, []);

  const navigate   = useNavigate();
  const token      = localStorage.getItem('vr-token');
  const isLoggedIn = !!token;
  const username   = localStorage.getItem('vr-username') || 'Dashboard';
  const userType   = localStorage.getItem('vr-user-type') || 'jobseeker';
  const dashLink   = userType === 'influencer' ? '/influencer-dashboard' : '/dashboard';

  // ── FETCH ALL JOBS IN BATCHES ──────────────────────────────────────────────
  const fetchJobs = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const headers = token ? { Authorization: 'Bearer ' + token } : {};
      const BATCH   = 500;
      let allJobs   = [];
      let offset    = 0;
      let total     = null;

      while (true) {
        const res = await fetch(`${API}/jobs?limit=${BATCH}&offset=${offset}`, { headers });
        if (!res.ok) throw new Error('Failed to load jobs');
        const data  = await res.json();
        const batch = data.jobs || data.data || [];
        if (total === null) total = data.total || batch.length;
        if (data.effective_plan) setEffectivePlan(data.effective_plan);
        allJobs = [...allJobs, ...batch];
        offset += BATCH;
        if (batch.length < BATCH || allJobs.length >= total) break;
      }

      setJobs(allJobs.map(normalizeJob));
      setTotalCount(allJobs.length);
    } catch (e) {
      console.error('Jobs fetch error:', e.message);
      setLoadError('Could not load jobs. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  // ── SAVE / UNSAVE JOB ─────────────────────────────────────────────────────
  const toggleSave = async (id) => {
    const job = jobs.find(j => j.id === id);
    if (!job) return;
    const wasSaved = job.saved;
    setJobs(prev => prev.map(j => j.id === id ? { ...j, saved: !j.saved } : j));
    if (selectedJob?.id === id) setSelectedJob(prev => ({ ...prev, saved: !prev.saved }));
    try {
      if (!token) { navigate('/login?redirect=/jobs'); return; }
      await fetch(`${API}/jobs/save/${id}`, {
        method: wasSaved ? 'DELETE' : 'POST',
        headers: { Authorization: 'Bearer ' + token },
      });
    } catch (e) {}
  };

  // ── FILTER + SORT ─────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let result = [...jobs];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(j =>
        j.title.toLowerCase().includes(q) ||
        j.company.toLowerCase().includes(q) ||
        j.tags.some(tg => tg.toLowerCase().includes(q))
      );
    }
    if (category !== 'All Categories') result = result.filter(j => j.category === category);
    if (jobType  !== 'All Types')      result = result.filter(j => j.type === jobType);
    if (experience !== 'All Levels')   result = result.filter(j => j.experience === experience);
    if (hotOnly) result = result.filter(j => j.hot);
    return result;
  }, [jobs, search, category, jobType, experience, hotOnly, sortBy]);

  // Reset to page 1 when filters change
  useEffect(() => { setPage(1); }, [search, category, jobType, experience, hotOnly, sortBy]);

  const visibleJobs = filtered.slice(0, page * PAGE_SIZE);
  const hasMore     = visibleJobs.length < filtered.length;
  const savedCount  = jobs.filter(j => j.saved).length;

  // ── INLINE COMPONENTS ─────────────────────────────────────────────────────
  const FilterChip = ({ label, active, onClick }) => (
    <button onClick={onClick} style={{
      background: active ? t.accent : 'transparent',
      color: active ? '#fff' : t.textMuted,
      border: `1px solid ${active ? t.accent : t.border}`,
      borderRadius: '20px', padding: '6px 14px', fontSize: '12px',
      fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
      transition: 'all 0.15s', fontFamily: 'Inter, sans-serif',
    }}>{label}</button>
  );

  const SelectFilter = ({ value, onChange, options }) => (
    <select value={value} onChange={e => onChange(e.target.value)} style={{
      background: t.bgCard, color: t.text, border: `1px solid ${t.border}`,
      borderRadius: '10px', padding: '9px 14px', fontSize: '13px',
      fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif',
      outline: 'none', width: '100%',
    }}>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );

  // ── RENDER ────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', background: `radial-gradient(ellipse 1000px 620px at 12% -6%, ${t.accent}${themeMode==='dark'?'2b':'16'}, transparent 62%), radial-gradient(ellipse 800px 560px at 94% 2%, ${t.gold}${themeMode==='dark'?'22':'12'}, transparent 56%), ${t.bg}`, fontFamily: 'Inter, sans-serif', color: t.text }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${t.border}; border-radius: 3px; }
        @media (max-width: 768px) {
          .jobs-layout { flex-direction: column !important; }
          .sidebar-filters { display: none !important; }
          .sidebar-filters.open { display: flex !important; }
          .jobs-grid { grid-template-columns: 1fr !important; }
          .mobile-filter-btn { display: block !important; }
          .nav-search { display: none !important; }
        }
      `}</style>

      {/* ── NAV ── */}
      <nav style={{
        position: 'sticky', top: 0, zIndex: 100,
        background: themeMode === 'dark' ? 'rgba(5,11,24,0.92)' : 'rgba(250,251,255,0.92)',
        backdropFilter: 'blur(16px)', borderBottom: `1px solid ${t.border}`, padding: '0 24px',
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto', height: '64px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
          {/* Logo */}
          <div style={{ flexShrink: 0 }}>
            <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} />
          </div>

          {/* Search bar */}
          <div className="nav-search" style={{ flex: 1, maxWidth: '440px', position: 'relative' }}>
            <span style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: t.textMuted, fontSize: '15px' }}>🔍</span>
            <input
              value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search jobs, skills, companies..."
              style={{
                width: '100%', background: t.bgCard, border: `1px solid ${t.border}`,
                borderRadius: '10px', padding: '9px 14px 9px 40px',
                color: t.text, fontSize: '13px', fontFamily: 'Inter, sans-serif', outline: 'none',
              }}
            />
          </div>

          {/* Nav right */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Link to="/blog" style={{ textDecoration: 'none', fontSize: '13px', fontWeight: 600, color: t.textMuted, padding: '8px 4px' }}>Blog</Link>
            {isLoggedIn && savedCount > 0 && (
              <Link to={dashLink} style={{ textDecoration: 'none', fontSize: '12px', fontWeight: 700, color: t.accent, background: t.accentBg, border: `1px solid ${t.accent}33`, borderRadius: '8px', padding: '6px 12px' }}>
                🔖 {savedCount} Saved
              </Link>
            )}
            <button onClick={toggleTheme} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '8px', padding: '7px 10px', cursor: 'pointer', fontSize: '14px' }}>
              {themeMode === 'dark' ? '☀️' : '🌙'}
            </button>
            {isLoggedIn ? (
              <Link to={dashLink} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>
                👤 {username}
              </Link>
            ) : (
              <>
                <Link to="/login" style={{ color: t.textMuted, textDecoration: 'none', fontSize: '13px', fontWeight: 600, padding: '8px 12px' }}>Login</Link>
                <Link to="/register" style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '10px', padding: '8px 16px', fontSize: '13px', fontWeight: 700 }}>Get Started</Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* ── HERO STRIP ── */}
      <div style={{ background: `linear-gradient(135deg, ${t.accent}18 0%, transparent 60%)`, borderBottom: `1px solid ${t.border}`, padding: '28px 24px' }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <h1 style={{ fontSize: '22px', fontWeight: 900, color: t.text, letterSpacing: '-0.5px', marginBottom: '4px' }}>
                Remote Jobs, Verified for Africa 🌍
              </h1>
              <p style={{ fontSize: '14px', color: t.textMuted }}>
                {loading ? 'Loading...' : `${visibleJobs.length} of ${filtered.length} verified remote jobs`} · All paying in USD or foreign currency
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <FilterChip label="🔥 Hot Jobs"  active={hotOnly} onClick={() => setHotOnly(v => !v)} />
              <FilterChip label="💼 Full-time" active={jobType === 'Full-time'} onClick={() => setJobType(jobType === 'Full-time' ? 'All Types' : 'Full-time')} />
              <button
                onClick={() => setMobileFiltersOpen(v => !v)}
                className="mobile-filter-btn"
                style={{ display: 'none', background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '20px', padding: '6px 14px', fontSize: '12px', fontWeight: 600, cursor: 'pointer', color: t.textMuted, fontFamily: 'Inter, sans-serif' }}
              >⚙️ Filters</button>
            </div>
          </div>
        </div>
      </div>

      {/* ── LOADING STATE ── */}
      {loading && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px', color: t.textMuted }}>
          <div style={{ fontSize: 40, marginBottom: 16 }}>🔍</div>
          <p style={{ fontSize: 16, fontWeight: 700, color: t.text, marginBottom: 6 }}>Loading verified jobs...</p>
          <p style={{ fontSize: 13 }}>Fetching remote opportunities for you</p>
        </div>
      )}

      {/* ── ERROR STATE ── */}
      {!loading && loadError && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 24px' }}>
          <div style={{ fontSize: 40, marginBottom: 16 }}>⚠️</div>
          <p style={{ fontSize: 16, fontWeight: 700, color: t.danger, marginBottom: 6 }}>{loadError}</p>
          <button onClick={fetchJobs} style={{ marginTop: 8, background: t.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 24px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>Try Again</button>
        </div>
      )}

      {/* ── MAIN CONTENT ── */}
      {!loading && !loadError && (
        <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px' }}>
          <div className="jobs-layout" style={{ display: 'flex', gap: '24px', alignItems: 'flex-start' }}>

            {/* ── SIDEBAR ── */}
            <aside className={`sidebar-filters${mobileFiltersOpen ? ' open' : ''}`} style={{
              width: '260px', flexShrink: 0, position: 'sticky', top: '80px',
              background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '16px',
              padding: '20px', display: 'flex', flexDirection: 'column', gap: '20px',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '14px', fontWeight: 800, color: t.text }}>Filters</h3>
                <button onClick={() => { setCategory('All Categories'); setJobType('All Types'); setExperience('All Levels'); setSearch(''); }}
                  style={{ background: 'none', border: 'none', color: t.accent, fontSize: '12px', fontWeight: 600, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
                  Clear all
                </button>
              </div>

              {/* Category */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '8px' }}>Category</label>
                <SelectFilter value={category} onChange={setCategory} options={CATEGORIES} />
              </div>

              {/* Job Type */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '8px' }}>Job Type</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {JOB_TYPES.filter(tp => tp !== 'All Types').map(tp => (
                    <label key={tp} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: jobType === tp ? t.accent : t.textMuted, fontWeight: jobType === tp ? 700 : 500 }}>
                      <input type="radio" name="jobType" value={tp} checked={jobType === tp} onChange={() => setJobType(tp)} style={{ accentColor: t.accent }} />
                      {tp}
                    </label>
                  ))}
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: jobType === 'All Types' ? t.accent : t.textMuted, fontWeight: jobType === 'All Types' ? 700 : 500 }}>
                    <input type="radio" name="jobType" value="All Types" checked={jobType === 'All Types'} onChange={() => setJobType('All Types')} style={{ accentColor: t.accent }} />
                    All Types
                  </label>
                </div>
              </div>

              {/* Experience */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '8px' }}>Experience Level</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {EXPERIENCE_LEVELS.map(lvl => (
                    <label key={lvl} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', color: experience === lvl ? t.accent : t.textMuted, fontWeight: experience === lvl ? 700 : 500 }}>
                      <input type="radio" name="exp" value={lvl} checked={experience === lvl} onChange={() => setExperience(lvl)} style={{ accentColor: t.accent }} />
                      {lvl}
                    </label>
                  ))}
                </div>
              </div>


              {/* Sort */}
              <div>
                <label style={{ fontSize: '12px', fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: '0.5px', display: 'block', marginBottom: '8px' }}>Sort By</label>
                <SelectFilter value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
              </div>
            </aside>

            {/* ── JOB LISTINGS ── */}
            <main style={{ flex: 1, minWidth: 0 }}>
              {/* Sort bar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
                <p style={{ fontSize: '13px', color: t.textMuted }}>
                  Showing <strong style={{ color: t.text }}>{visibleJobs.length}</strong> of <strong style={{ color: t.text }}>{filtered.length}</strong> jobs
                  {search && <> for "<strong style={{ color: t.accent }}>{search}</strong>"</>}
                </p>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {SORT_OPTIONS.map(s => <FilterChip key={s} label={s} active={sortBy === s} onClick={() => setSortBy(s)} />)}
                </div>
              </div>

              {effectivePlan==='free' && <FreePlanNotice t={t} isLoggedIn={isLoggedIn} />}

              <AdBanner config={adBannerConfig} />

              {/* Empty state */}
              {filtered.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '64px 24px', background: t.bgCard, borderRadius: '16px', border: `1px solid ${t.border}` }}>
                  <p style={{ fontSize: '40px', marginBottom: '16px' }}>🔍</p>
                  <h3 style={{ fontSize: '18px', fontWeight: 800, color: t.text, marginBottom: '8px' }}>No jobs found</h3>
                  <p style={{ fontSize: '14px', color: t.textMuted, marginBottom: '20px' }}>Try adjusting your filters or search terms</p>
                  <button onClick={() => { setSearch(''); setCategory('All Categories'); setJobType('All Types'); setExperience('All Levels'); }}
                    style={{ background: t.accent, color: '#fff', border: 'none', borderRadius: '10px', padding: '10px 20px', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
                    Clear Filters
                  </button>
                </div>
              ) : (
                <div className="jobs-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
                  {visibleJobs.map(job => (
                    <JobCard key={job.id} job={job} t={t} onSave={toggleSave} onView={setSelectedJob} />
                  ))}
                </div>
              )}

              {/* Load More */}
              {hasMore && (
                <div style={{ textAlign: 'center', marginTop: '32px' }}>
                  <button onClick={() => setPage(p => p + 1)} style={{
                    background: 'transparent', border: `1px solid ${t.border}`,
                    borderRadius: '12px', padding: '12px 32px', color: t.textMuted,
                    fontSize: '14px', fontWeight: 600, cursor: 'pointer',
                    fontFamily: 'Inter, sans-serif', transition: 'all 0.15s',
                  }}>
                    Load More Jobs ({filtered.length - visibleJobs.length} remaining)
                  </button>
                  <p style={{ fontSize: '12px', color: t.textFaint, marginTop: '10px' }}>
                    Showing {visibleJobs.length} of {filtered.length} jobs
                  </p>
                </div>
              )}
              {!hasMore && filtered.length > 0 && (
                <p style={{ textAlign: 'center', fontSize: '12px', color: t.textFaint, marginTop: '24px' }}>
                  ✅ All {filtered.length} jobs loaded · New jobs added twice daily
                </p>
              )}
            </main>
          </div>

          {/* ── SCAM PROTECTION BANNER ── */}
          <div style={{ marginTop: '40px', background: t.goldBg, border: `1px solid ${t.gold}44`, borderRadius: '16px', padding: '20px 24px', display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
            <span style={{ fontSize: '28px', flexShrink: 0 }}>🛡️</span>
            <div>
              <h4 style={{ fontSize: '15px', fontWeight: 800, color: t.gold, marginBottom: '6px' }}>VipRemota Scam Protection</h4>
              <p style={{ fontSize: '13px', color: t.textMuted, lineHeight: 1.6, margin: 0 }}>
                All jobs on VipRemota are filtered for Africa and Nigeria eligibility. We automatically screen out country-restricted roles and flag suspicious listings.
                <strong style={{ color: t.gold }}> Never pay money to get a job</strong>: legitimate employers do not charge application fees.
                If you spot a suspicious listing, report it immediately.
              </p>
            </div>
          </div>

          {/* ── UPGRADE NUDGE ── */}
          <div style={{ marginTop: '20px', background: `linear-gradient(135deg, ${t.accent}18, ${t.accent}08)`, border: `1px solid ${t.accent}33`, borderRadius: '16px', padding: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
            <div>
              <p style={{ fontSize: '12px', fontWeight: 700, color: t.accent, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '6px' }}>Upgrade to Pro</p>
              <h4 style={{ fontSize: '17px', fontWeight: 800, color: t.text, marginBottom: '4px' }}>Get priority email alerts for new jobs</h4>
              <p style={{ fontSize: '13px', color: t.textMuted }}>Be the first to apply, before jobs fill up{siteSettings?.plans_json?.basic?.price ? ` · Starting at ₦${Number(siteSettings.plans_json.basic.price).toLocaleString('en-NG')}/month` : ''}</p>
            </div>
            <Link to={isLoggedIn ? dashLink : '/register'} style={{ background: t.accent, color: '#fff', textDecoration: 'none', borderRadius: '12px', padding: '12px 24px', fontWeight: 700, fontSize: '14px', whiteSpace: 'nowrap', flexShrink: 0 }}>
              {isLoggedIn ? 'Upgrade Plan →' : 'Get Started Free →'}
            </Link>
          </div>
        </div>
      )}

      {/* ── FOOTER ── */}
      <footer style={{ borderTop: `1px solid ${t.border}`, padding: '24px', marginTop: '48px', textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
          <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={24} />
        </div>
        <p style={{ fontSize: '13px', color: t.textFaint, marginBottom: 8 }}>
          {siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited'))} · Africa's Verified Remote Job Platform
        </p>
        <p style={{ fontSize: '12px', color: t.textFaint, margin: 0 }}>
          <Link to="/privacy" style={{ color: t.textFaint, textDecoration: 'none' }}>Privacy</Link> &nbsp;·&nbsp;
          <Link to="/terms" style={{ color: t.textFaint, textDecoration: 'none' }}>Terms</Link> &nbsp;·&nbsp;
          <Link to="/refund" style={{ color: t.textFaint, textDecoration: 'none' }}>Refund Policy</Link>
        </p>
      </footer>

      {/* ── JOB MODAL ── */}
      <JobDetailModal
        job={selectedJob} t={t}
        onClose={() => setSelectedJob(null)}
        onSave={toggleSave}
        isLoggedIn={isLoggedIn}
        dashLink={dashLink}
        onUnlock={() => setShowUpgradeGate(true)}
      />

      {showUpgradeGate && (
        <UpgradeGateModal t={t} isLoggedIn={isLoggedIn} onClose={() => setShowUpgradeGate(false)} />
      )}
    </div>
  );
}