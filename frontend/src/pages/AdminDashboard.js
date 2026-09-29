// At the top with other imports:
import BatchJobImporter from '../components/BatchJobImporter';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, CartesianGrid,
} from 'recharts';
import { LEGAL_TABS, legalSectionsToHtml } from './TermsPrivacyPage';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';
import { getEffectivePlan } from '../utils/planStatus';
import { performLogout } from '../utils/logout';

// ─── CONFIG ───────────────────────────────────────────────────────────────────
const API = (process.env.REACT_APP_API_URL || 'http://localhost:5000') + '/api';
// The public Next.js site (frontend-next), NOT this CRA admin app - used to
// build shareable links (e.g. the LinkedIn job-teaser link) that point at
// public pages living on that separate app.
const SITE_URL = process.env.REACT_APP_SITE_URL || 'https://www.vipremota.com';
const getToken = () => localStorage.getItem('vr-admin-token');
const authHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` });

// ─── THEME ────────────────────────────────────────────────────────────────────
const themes = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', bgHover: '#111E33',
    border: '#1A2940', borderHover: '#2A4060',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.1)',
    gold: '#F59E0B', goldBg: 'rgba(245,158,11,0.12)',
    success: '#22C55E', successBg: 'rgba(34,197,94,0.1)',
    danger: '#EF4444', dangerBg: 'rgba(239,68,68,0.1)',
    warning: '#F59E0B', warningBg: 'rgba(245,158,11,0.1)',
    purple: '#A855F7', purpleBg: 'rgba(168,85,247,0.1)',
    sidebar: '#080F1F', sidebarBorder: '#0F1E35',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', bgHover: '#F4F7FE',
    border: '#E2E8F0', borderHover: '#CBD5E1',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)',
    gold: '#D97706', goldBg: 'rgba(217,119,6,0.08)',
    success: '#16A34A', successBg: 'rgba(22,163,74,0.08)',
    danger: '#DC2626', dangerBg: 'rgba(220,38,38,0.08)',
    warning: '#D97706', warningBg: 'rgba(217,119,6,0.08)',
    purple: '#7C3AED', purpleBg: 'rgba(124,58,237,0.08)',
    sidebar: '#F1F5FB', sidebarBorder: '#E2E8F0',
  },
};

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt      = (n) => '₦' + Number(n || 0).toLocaleString('en-NG');
const fmtShort = (n) => { n = Number(n||0); return n>=1000000?'₦'+(n/1000000).toFixed(1)+'M':'₦'+(n/1000).toFixed(0)+'K'; };
const fmtDate  = (d) => d ? new Date(d).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}) : '-';

// ─── SHARED UI COMPONENTS ─────────────────────────────────────────────────────
const Toggle = ({ label, sublabel, value, onChange, t }) => (
  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 0', borderBottom:`1px solid ${t.border}` }}>
    <div>
      <div style={{ fontSize:14, fontWeight:600, color:t.text }}>{label}</div>
      {sublabel && <div style={{ fontSize:12, color:t.textMuted, marginTop:2 }}>{sublabel}</div>}
    </div>
    <div onClick={onChange} style={{ width:46, height:26, borderRadius:13, cursor:'pointer', background:value?t.success:t.border, position:'relative', transition:'background 0.2s', flexShrink:0 }}>
      <div style={{ width:20, height:20, borderRadius:'50%', background:'#fff', position:'absolute', top:3, left:value?23:3, transition:'left 0.2s', boxShadow:'0 1px 4px rgba(0,0,0,0.3)' }} />
    </div>
  </div>
);

const SaveBtn = ({ onClick, saving, t, label='💾 Save Changes', savingLabel }) => (
  <button onClick={onClick} disabled={saving}
    style={{ padding:'11px 28px', borderRadius:10, border:'none', background:saving?t.border:t.accent,
      color:saving?t.textMuted:'#fff', cursor:saving?'not-allowed':'pointer', fontSize:14, fontWeight:700, transition:'all 0.2s' }}>
    {saving ? `⏳ ${savingLabel || 'Saving...'}` : label}
  </button>
);

const SectionHeader = ({ title, sub, t }) => (
  <div style={{ marginBottom:24 }}>
    <div style={{ fontSize:16, fontWeight:800, color:t.text }}>{title}</div>
    {sub && <div style={{ fontSize:13, color:t.textMuted, marginTop:3 }}>{sub}</div>}
  </div>
);

const PlanBadge = ({ plan, t }) => {
  const cfg = {
    elite:{ bg:t.goldBg, color:t.gold, border:t.gold }, Elite:{ bg:t.goldBg, color:t.gold, border:t.gold },
    pro:  { bg:t.accentBg, color:t.accent, border:t.accent }, Pro:{ bg:t.accentBg, color:t.accent, border:t.accent },
    basic:{ bg:t.successBg, color:t.success, border:t.success }, Basic:{ bg:t.successBg, color:t.success, border:t.success },
    trial:{ bg:t.purpleBg, color:t.purple, border:t.purple }, Trial:{ bg:t.purpleBg, color:t.purple, border:t.purple },
  };
  const c = cfg[plan] || { bg:'rgba(100,100,100,0.1)', color:t.textMuted, border:t.border };
  return <span style={{ padding:'2px 10px', borderRadius:20, fontSize:11, fontWeight:700, background:c.bg, color:c.color, border:`1px solid ${c.border}` }}>{plan?plan.charAt(0).toUpperCase()+plan.slice(1):'Free'}</span>;
};

// ─── PREMIUM BULK-SELECT PRIMITIVES ───────────────────────────────────────────
// Shared across every admin table that supports bulk actions (Job Listings
// first, others to follow the same pattern) - one styled checkbox, one
// floating action bar, so every table gets identical, polished behavior
// instead of each screen reinventing its own version.

// Custom-styled checkbox (not the bare browser default) with a real
// indeterminate state for "some but not all selected" on a header checkbox.
const PremiumCheckbox = ({ checked, indeterminate, onChange, t, size = 18 }) => {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!indeterminate && !checked; }, [indeterminate, checked]);
  const active = checked || indeterminate;
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', cursor: 'pointer', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
      <input ref={ref} type="checkbox" checked={!!checked} onChange={onChange}
        style={{ position: 'absolute', opacity: 0, width: size, height: size, margin: 0, cursor: 'pointer' }} />
      <span style={{
        width: size, height: size, borderRadius: 6, flexShrink: 0,
        border: `1.5px solid ${active ? t.accent : t.border}`,
        background: active ? t.accent : 'transparent',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        transition: 'all 0.15s ease',
      }}>
        {checked && (
          <svg width={size - 6} height={size - 6} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5" />
          </svg>
        )}
        {indeterminate && !checked && (
          <span style={{ width: size - 9, height: 2, borderRadius: 1, background: '#fff' }} />
        )}
      </span>
    </label>
  );
};

// Floating toolbar that slides in once ≥1 row is selected. `actions` is an
// array of { key, label, icon, onClick, tone } - tone 'danger' renders red,
// anything else uses the accent color. Disabled entirely (with a tooltip)
// while `busy` holds the key of an in-flight action.
const BulkActionBar = ({ t, count, total, onSelectAllTotal, onClear, actions, busy }) => {
  if (!count) return null;
  return (
    <div style={{
      position: 'sticky', top: 0, zIndex: 5,
      display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
      background: t.bgCard, border: `1px solid ${t.accent}`, borderRadius: 14,
      padding: '12px 18px', marginBottom: 16,
      boxShadow: `0 8px 24px ${t.accent}22`,
      animation: 'vr-bulkbar-in 0.18s ease',
    }}>
      <style>{`@keyframes vr-bulkbar-in { from { opacity:0; transform:translateY(-6px); } to { opacity:1; transform:translateY(0); } }`}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{
          minWidth: 24, height: 24, padding: '0 7px', borderRadius: 20,
          background: t.accent, color: '#fff', fontSize: 12, fontWeight: 800,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>{count}</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: t.text }}>selected</span>
      </div>

      {total != null && count < total && onSelectAllTotal && (
        <button onClick={onSelectAllTotal} style={{ background: 'none', border: 'none', color: t.accent, fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}>
          Select all {total}
        </button>
      )}

      <div style={{ flex: 1 }} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {actions.map(a => (
          <button key={a.key} onClick={a.onClick} disabled={!!busy}
            title={a.title}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 14px', borderRadius: 9, fontSize: 12.5, fontWeight: 700,
              cursor: busy ? 'wait' : 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
              border: a.tone === 'danger' ? `1px solid ${t.danger}` : 'none',
              background: a.tone === 'danger' ? 'transparent' : (a.tone === 'ghost' ? 'none' : t.accent),
              color: a.tone === 'danger' ? t.danger : (a.tone === 'ghost' ? t.textMuted : '#fff'),
              opacity: busy && busy !== a.key ? 0.5 : 1,
              transition: 'all 0.15s',
            }}>
            <span>{busy === a.key ? '⏳' : a.icon}</span>
            {busy === a.key ? (a.busyLabel || 'Working…') : a.label}
          </button>
        ))}
        <button onClick={onClear} disabled={!!busy} title="Clear selection" style={{
          width: 32, height: 32, borderRadius: 9, border: `1px solid ${t.border}`, background: 'none',
          color: t.textMuted, cursor: busy ? 'wait' : 'pointer', fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>✕</button>
      </div>
    </div>
  );
};

const StatusDot = ({ status, t }) => {
  const cfg = { active:t.success, trial:t.purple, expired:t.danger, inactive:t.textMuted, pending:t.gold, paid:t.success, approved:t.success, rejected:t.danger, suspended:t.danger, paused:t.gold, banned:t.danger };
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
      <span style={{ width:7, height:7, borderRadius:'50%', background:cfg[status]||t.textMuted, flexShrink:0 }} />
      <span style={{ fontSize:12, color:cfg[status]||t.textMuted, textTransform:'capitalize', fontWeight:600 }}>{status}</span>
    </span>
  );
};

const StatCard = ({ label, value, sub, color, icon, t }) => (
  <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:'20px 22px', display:'flex', flexDirection:'column', gap:6 }}>
    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
      <span style={{ fontSize:13, color:t.textMuted, fontWeight:500 }}>{label}</span>
      <span style={{ fontSize:22 }}>{icon}</span>
    </div>
    <div style={{ fontSize:28, fontWeight:800, color:color||t.text }}>{value}</div>
    {sub && <div style={{ fontSize:12, color:t.textMuted }}>{sub}</div>}
  </div>
);

// Gemini request/token usage this month, tracked SEPARATELY for the
// free-tier key (a second, no-billing Google project - confirmed LIVE
// against a real 429 response at 20 req/day for gemini-3.6-flash, not the
// ~1,500/day this used to claim, which was Google's general Flash figure,
// never verified against this specific model) and the paid key - they're
// genuinely different quotas/bills, which is why
// this card shows them as two side-by-side tiers rather than one combined
// figure. Self-accumulated from each real call's usageMetadata (see
// utils/geminiUsage.js), not a live balance API (Google doesn't expose
// one) - powers CV/Cover Letter generation and batch job-import vision.
const GeminiTierStat = ({ label, stats, t, color }) => {
  const fmtTokens = (n) => n >= 1000 ? `${(n/1000).toFixed(1)}k` : String(n || 0);
  return (
    <div style={{ flex:1, minWidth:150, background:t.bgSecondary, border:`1px solid ${t.border}`, borderRadius:12, padding:14 }}>
      <div style={{ fontSize:12, fontWeight:700, color, marginBottom:10 }}>{label}</div>
      <div style={{ display:'flex', alignItems:'baseline', gap:6, marginBottom:10 }}>
        <span style={{ fontSize:22, fontWeight:800, color:t.text }}>{stats?.requests || 0}</span>
        <span style={{ fontSize:12, color:t.textMuted }}>requests</span>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
        <div>
          <div style={{ fontSize:11, color:t.textFaint, marginBottom:2 }}>Input Tokens</div>
          <div style={{ fontSize:13, fontWeight:700, color:t.text }}>{fmtTokens(stats?.promptTokens)}</div>
        </div>
        <div>
          <div style={{ fontSize:11, color:t.textFaint, marginBottom:2 }}>Output Tokens</div>
          <div style={{ fontSize:13, fontWeight:700, color:t.text }}>{fmtTokens((stats?.outputTokens||0) + (stats?.thoughtsTokens||0))}</div>
        </div>
      </div>
    </div>
  );
};

const GeminiUsageCard = ({ usage, t }) => {
  if (!usage) return null;
  const totalRequests = (usage.free?.requests || 0) + (usage.paid?.requests || 0);

  return (
    <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text }}>✦ Gemini Usage This Month</div>
        <span style={{ fontSize:11, color:t.textFaint, fontFamily:'monospace' }}>{usage.month}</span>
      </div>

      <div style={{ display:'flex', alignItems:'baseline', gap:8, marginBottom:14 }}>
        <span style={{ fontSize:26, fontWeight:800, color:t.text }}>{totalRequests}</span>
        <span style={{ fontSize:13, color:t.textMuted }}>total requests (free + paid)</span>
      </div>

      <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginBottom:14 }}>
        <GeminiTierStat
          label={`🆓 Free Tier${usage.freeConfigured ? '' : ' (not configured)'}`}
          stats={usage.free} t={t} color={t.success}
        />
        <GeminiTierStat
          label={`💳 Paid Tier${usage.paidConfigured ? '' : ' (not configured)'}`}
          stats={usage.paid} t={t} color={t.gold}
        />
      </div>

      {usage.freeConfigured && usage.freeLimitKind === 'rpm' && usage.freeWindow && (() => {
        const { used, limit, resetInMs } = usage.freeWindow;
        const pct = Math.min(100, Math.round((used / limit) * 100));
        const barColor = pct >= 90 ? t.danger : pct >= 70 ? t.gold : t.success;
        return (
          <div style={{ marginBottom:14 }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', marginBottom:6 }}>
              <span style={{ fontSize:12, fontWeight:700, color:t.textMuted }}>Free tier this minute</span>
              <span style={{ fontSize:12, fontWeight:700, color:barColor }}>
                {used} / {limit}{used > 0 ? ` · resets in ${Math.ceil(resetInMs / 1000)}s` : ''}
              </span>
            </div>
            <div style={{ height:6, borderRadius:3, background:t.border, overflow:'hidden' }}>
              <div style={{ height:'100%', width:`${pct}%`, background:barColor, borderRadius:3, transition:'width 0.3s' }} />
            </div>
          </div>
        );
      })()}

      {usage.freeConfigured && (
        <div style={{ fontSize:11, color:t.textMuted, marginBottom:10 }}>
          {usage.freeLimitKind === 'rpm'
            ? `Free tier's real limit (confirmed live): ${usage.freeRpmLimit} requests per MINUTE, a burst cap that resets every 60 seconds - not a daily allowance. Today's total (${usage.freeRequestsToday}) is informational, not a direct predictor of when paid gets used - a request-per-minute burst is.`
            : `Free tier's daily allowance: ${usage.freeDailyRequestLimit} requests/day (confirmed live against a real quota error). Today so far: ${usage.freeRequestsToday}.`}
          {' '}The free key is tried first on every CV, Cover Letter, and batch-import call, falling back to the paid key automatically once it's exhausted.
        </div>
      )}

      {usage.byFeature && Object.keys(usage.byFeature).length > 0 && (
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', paddingTop:10, borderTop:`1px solid ${t.border}` }}>
          {Object.entries(usage.byFeature).map(([feature, count]) => (
            <span key={feature} style={{ fontSize:11, color:t.textMuted, background:t.bgSecondary, border:`1px solid ${t.border}`, borderRadius:8, padding:'3px 8px' }}>
              {feature}: {count}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

// Groq's real, live rate-limit snapshot (its own x-ratelimit-* response
// headers, captured on the most recent real Groq call) - unlike the
// Gemini card, this is authoritative data straight from Groq itself, not
// a self-estimated tracker. Covers every feature sharing groqJSON.js
// (achievements, blog, LinkedIn Optimizer, Content Calendar, etc.).
const GroqUsageCard = ({ snapshot, t }) => {
  if (!snapshot) {
    return (
      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:8 }}>⚡ Groq Rate Limits</div>
        <div style={{ fontSize:12, color:t.textMuted }}>No Groq call has been made yet this session - the snapshot appears after the first real request.</div>
      </div>
    );
  }
  const reqPct = snapshot.limitRequests ? Math.round(100 - (snapshot.remainingRequests / snapshot.limitRequests) * 100) : 0;
  const tokPct = snapshot.limitTokens ? Math.round(100 - (snapshot.remainingTokens / snapshot.limitTokens) * 100) : 0;
  const barColor = (pct) => pct >= 90 ? t.danger : pct >= 70 ? t.gold : t.success;
  const ago = (() => {
    const mins = Math.round((Date.now() - new Date(snapshot.capturedAt).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    return `${Math.round(mins/60)}h ago`;
  })();

  return (
    <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text }}>⚡ Groq Rate Limits</div>
        <span style={{ fontSize:11, color:t.textFaint, fontFamily:'monospace' }}>{snapshot.model} · updated {ago}</span>
      </div>
      <div style={{ marginBottom:14 }}>
        <div style={{ display:'flex', justifyContent:'space-between', fontSize:12, color:t.textMuted, marginBottom:4 }}>
          <span>Requests today</span>
          <span>{snapshot.remainingRequests?.toLocaleString()} / {snapshot.limitRequests?.toLocaleString()} left</span>
        </div>
        <div style={{ height:8, borderRadius:4, background:t.border, overflow:'hidden' }}>
          <div style={{ height:'100%', width:`${reqPct}%`, background:barColor(reqPct), borderRadius:4, transition:'width 0.3s' }} />
        </div>
      </div>
      <div>
        <div style={{ display:'flex', justifyContent:'space-between', fontSize:12, color:t.textMuted, marginBottom:4 }}>
          <span>Tokens this minute</span>
          <span>{snapshot.remainingTokens?.toLocaleString()} / {snapshot.limitTokens?.toLocaleString()} left</span>
        </div>
        <div style={{ height:8, borderRadius:4, background:t.border, overflow:'hidden' }}>
          <div style={{ height:'100%', width:`${tokPct}%`, background:barColor(tokPct), borderRadius:4, transition:'width 0.3s' }} />
        </div>
      </div>
      {(reqPct >= 90 || tokPct >= 90) && (
        <div style={{ marginTop:14, padding:'10px 12px', borderRadius:10, background:`${t.danger}18`, border:`1px solid ${t.danger}`, fontSize:12, color:t.danger, fontWeight:600 }}>
          ⚠️ Close to a Groq rate limit - features sharing this account (achievements, blog, LinkedIn Optimizer, Content Calendar) may start failing until it resets.
        </div>
      )}
    </div>
  );
};

const Spinner = ({ t }) => (
  <div style={{ display:'flex', alignItems:'center', justifyContent:'center', padding:48 }}>
    <div style={{ width:32, height:32, border:`3px solid ${t.border}`, borderTopColor:t.accent, borderRadius:'50%', animation:'spin 0.8s linear infinite' }} />
    <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
  </div>
);

const ErrorBox = ({ msg, t, onRetry }) => (
  <div style={{ background:t.dangerBg, border:`1px solid ${t.danger}`, borderRadius:12, padding:20, margin:28 }}>
    <div style={{ color:t.danger, fontWeight:700, marginBottom:8 }}>⚠️ {msg}</div>
    {onRetry && <button onClick={onRetry} style={{ padding:'8px 18px', borderRadius:8, border:'none', background:t.danger, color:'#fff', cursor:'pointer', fontSize:13, fontWeight:600 }}>Retry</button>}
  </div>
);

const ModalWrap = ({ onClose, children, t, maxWidth=480 }) => (
  <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.75)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:16 }}>
    <div className="vr-modal-box" style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:20, padding:'24px 20px', width:'100%', maxWidth, maxHeight:'90vh', overflowY:'auto', overflowX:'hidden', boxSizing:'border-box' }}>
      {children}
    </div>
    <style>{`@media (min-width:640px){ .vr-modal-box{ padding:32px !important; } }`}</style>
  </div>
);

const ModalHeader = ({ title, onClose, t }) => (
  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:24 }}>
    <h3 style={{ color:t.text, fontSize:18, fontWeight:700, margin:0 }}>{title}</h3>
    <button onClick={onClose} style={{ background:'none', border:'none', color:t.textMuted, cursor:'pointer', fontSize:22, lineHeight:1 }}>✕</button>
  </div>
);

const FL = ({ label, t }) => <label style={{ display:'block', fontSize:13, fontWeight:600, color:t.textMuted, marginBottom:6 }}>{label}</label>;

const FInput = ({ label, value, onChange, placeholder, type='text', t, disabled=false }) => (
  <div style={{ marginBottom:14 }}>
    {label && <FL label={label} t={t} />}
    <input type={type} value={value} onChange={onChange} placeholder={placeholder} disabled={disabled}
      style={{ width:'100%', padding:'10px 13px', borderRadius:9, border:`1px solid ${t.border}`, background:disabled?t.bg:t.bgCard,
        color:disabled?t.textMuted:t.text, fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif', opacity:disabled?0.6:1 }} />
  </div>
);

// ─── MARK PAID MODAL ──────────────────────────────────────────────────────────
const MarkPaidModal = ({ withdrawal, onClose, onConfirm, t, saving }) => {
  const [ref, setRef] = useState('');
  const [step, setStep] = useState(1);
  if (!withdrawal) return null;
  return (
    <ModalWrap onClose={onClose} t={t}>
      {step===1 ? (
        <>
          <ModalHeader title="Mark as Paid" onClose={onClose} t={t} />
          <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:12, padding:14, marginBottom:20 }}>
            <div style={{ color:t.gold, fontWeight:700, fontSize:13, marginBottom:6 }}>⚠️ Confirm Payment Details</div>
            <div style={{ color:t.textMuted, fontSize:13, lineHeight:1.6 }}>
              Send <strong style={{ color:t.text }}>{fmt(withdrawal.amount)}</strong> to <strong style={{ color:t.text }}>{withdrawal.account_number} ({withdrawal.bank_name})</strong> for <strong style={{ color:t.text }}>{withdrawal.influencer_name}</strong> via Flutterwave before marking as paid.
            </div>
          </div>
          <FL label="Flutterwave Reference Number *" t={t} />
          <input value={ref} onChange={e=>setRef(e.target.value)} placeholder="e.g. FLW-REF-20260601-KA"
            style={{ width:'100%', padding:'12px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bg, color:t.text, fontSize:14, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif' }} />
          <div style={{ display:'flex', gap:10, marginTop:20 }}>
            <button onClick={onClose} style={{ flex:1, padding:'12px', borderRadius:10, border:`1px solid ${t.border}`, background:'none', color:t.textMuted, cursor:'pointer', fontSize:14, fontWeight:600 }}>Cancel</button>
            <button onClick={async()=>{ if(ref.trim()){await onConfirm(withdrawal.id,ref); setStep(2);}}} disabled={!ref.trim()||saving}
              style={{ flex:2, padding:'12px', borderRadius:10, border:'none', background:ref.trim()?t.success:t.border, color:ref.trim()?'#fff':t.textFaint, cursor:ref.trim()?'pointer':'not-allowed', fontSize:14, fontWeight:700 }}>
              {saving?'⏳ Processing...':'✓ Confirm & Mark as Paid'}
            </button>
          </div>
        </>
      ) : (
        <div style={{ textAlign:'center', padding:'16px 0' }}>
          <div style={{ fontSize:48, marginBottom:12 }}>✅</div>
          <h3 style={{ color:t.text, fontSize:20, fontWeight:800, marginBottom:8 }}>Marked as Paid!</h3>
          <p style={{ color:t.textMuted, fontSize:14, marginBottom:4 }}>{fmt(withdrawal.amount)} to {withdrawal.influencer_name}</p>
          <p style={{ color:t.success, fontSize:13, marginBottom:24 }}>Reference saved successfully.</p>
          <button onClick={onClose} style={{ padding:'12px 32px', borderRadius:10, border:'none', background:t.success, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>Done</button>
        </div>
      )}
    </ModalWrap>
  );
};

// ─── APPROVE MODAL ────────────────────────────────────────────────────────────
const ApproveModal = ({ application, onClose, onApprove, onReject, t, saving }) => {
  const [commission, setCommission] = useState(12);
  const [useCustomDiscount, setUseCustomDiscount] = useState(false);
  const [discPct, setDiscPct] = useState(10);
  const [step, setStep] = useState('review');

  // This modal instance is reused across every application reviewed in one
  // sitting, so reset back to the review screen whenever a new one opens
  // rather than showing a stale 'approved'/'rejected' state from the last.
  useEffect(() => { if (application) setStep('review'); }, [application?.id, application?.user_id]);

  // A few seconds to read the confirmation, then close on its own - the
  // admin lands back on the Applications list, where this one has already
  // moved out of "Pending" and the sidebar badge count is refreshing.
  useEffect(() => {
    if (step !== 'approved' && step !== 'rejected') return;
    const id = setTimeout(onClose, 3000);
    return () => clearTimeout(id);
  }, [step, onClose]);

  if (!application) return null;
  return (
    <ModalWrap onClose={onClose} t={t} maxWidth={500}>
      {step==='review' && (
        <>
          <ModalHeader title="Influencer Application" onClose={onClose} t={t} />
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:16 }}>
            {[
              ['Name',application.full_name||application.name],
              ['Platform',application.inf_platform||application.platform||'-'],
              ['Handle',application.inf_handle||application.handle||application.social_handle||'-'],
              ['Audience',application.inf_audience_size||application.audience_size||'-'],
              ['Niche',application.inf_niche||application.niche||'-'],
            ].map(([k,v])=>(
              <div key={k} style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'10px 14px' }}>
                <div style={{ fontSize:11, color:t.textMuted, marginBottom:3 }}>{k}</div>
                <div style={{ fontSize:13, fontWeight:600, color:t.text }}>{v}</div>
              </div>
            ))}
          </div>
          <div style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'12px 14px', marginBottom:16 }}>
            <div style={{ fontSize:11, color:t.textMuted, marginBottom:4 }}>Community Description</div>
            <div style={{ fontSize:13, color:t.text, lineHeight:1.6 }}>{application.inf_community_desc||application.description||'-'}</div>
          </div>
          {(() => {
            const rawPhone = application.inf_whatsapp||application.whatsapp_number||application.whatsapp||'';
            const digits = rawPhone.replace(/[^\d]/g,'');
            if (!digits) return null;
            const msg = `Hi ${application.full_name||application.name||'there'}, thanks for applying to be a VipRemota influencer! We'd love to learn a bit more about your ${application.inf_platform||application.platform||'platform'} community.`;
            return (
              <a href={`https://wa.me/${digits}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer"
                style={{ display:'flex', alignItems:'center', gap:10, background:'#25D36615', border:'1px solid #25D366', borderRadius:10, padding:'12px 14px', marginBottom:20, textDecoration:'none' }}>
                <span style={{ fontSize:20 }}>📲</span>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:'#25D366' }}>Message on WhatsApp</div>
                  <div style={{ fontSize:12, color:t.textMuted }}>{rawPhone}</div>
                </div>
              </a>
            );
          })()}
          <FL label="Set Commission Rate" t={t} />
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:20 }}>
            <input type="range" min={5} max={25} value={commission} onChange={e=>setCommission(+e.target.value)} style={{ flex:1, accentColor:t.gold }} />
            <span style={{ fontSize:22, fontWeight:800, color:t.gold, minWidth:46 }}>{commission}%</span>
          </div>

          <label style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', marginBottom:10 }}>
            <input type="checkbox" checked={useCustomDiscount} onChange={e=>setUseCustomDiscount(e.target.checked)} style={{ cursor:'pointer', accentColor:t.accent }} />
            <span style={{ fontSize:13, fontWeight:700, color:t.text }}>Give her a custom first-purchase discount %</span>
          </label>
          {useCustomDiscount && (
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8 }}>
              <input type="range" min={0} max={50} value={discPct} onChange={e=>setDiscPct(+e.target.value)} style={{ flex:1, accentColor:t.accent }} />
              <span style={{ fontSize:20, fontWeight:800, color:t.accent, minWidth:46 }}>{discPct}%</span>
            </div>
          )}
          <div style={{ fontSize:11, color:t.textFaint, marginBottom:24 }}>
            {useCustomDiscount ? `Only her coupon/link gives ${discPct}% off. Everyone else uses the platform default.` : 'Leave off to use the platform-wide default discount %, editable anytime from her profile later.'}
          </div>

          <div style={{ display:'flex', gap:10 }}>
            <button onClick={async()=>{const ok=await onReject(application.user_id||application.id); if(ok) setStep('rejected');}} disabled={saving}
              style={{ flex:1, padding:'12px', borderRadius:10, border:`1px solid ${t.danger}`, background:t.dangerBg, color:t.danger, cursor:'pointer', fontSize:14, fontWeight:700 }}>✕ Reject</button>
            <button onClick={async()=>{const ok=await onApprove(application.user_id||application.id,commission,useCustomDiscount?discPct:null); if(ok) setStep('approved');}} disabled={saving}
              style={{ flex:2, padding:'12px', borderRadius:10, border:'none', background:t.success, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>
              {saving ? '⏳ Saving...' : `✓ Approve at ${commission}%`}
            </button>
          </div>
        </>
      )}
      {step==='approved' && (
        <div style={{ textAlign:'center', padding:'16px 0' }}>
          <div style={{ fontSize:48, marginBottom:12 }}>🎉</div>
          <h3 style={{ color:t.text, fontSize:20, fontWeight:800, marginBottom:8 }}>Application Approved!</h3>
          <p style={{ color:t.textMuted, fontSize:14, marginBottom:8 }}>{application.full_name||application.name} is now an influencer at {commission}% commission.</p>
          <p style={{ color:t.textFaint, fontSize:12, marginBottom:24 }}>Returning to Applications...</p>
          <button onClick={onClose} style={{ padding:'12px 32px', borderRadius:10, border:'none', background:t.success, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>Done</button>
        </div>
      )}
      {step==='rejected' && (
        <div style={{ textAlign:'center', padding:'16px 0' }}>
          <div style={{ fontSize:48, marginBottom:12 }}>❌</div>
          <h3 style={{ color:t.text, fontSize:20, fontWeight:800, marginBottom:8 }}>Application Rejected</h3>
          <p style={{ color:t.textMuted, fontSize:14, marginBottom:8 }}>The applicant's status has been updated.</p>
          <p style={{ color:t.textFaint, fontSize:12, marginBottom:24 }}>Returning to Applications...</p>
          <button onClick={onClose} style={{ padding:'12px 32px', borderRadius:10, border:'none', background:t.danger, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>Close</button>
        </div>
      )}
    </ModalWrap>
  );
};

// ─── NEW: USER EDIT MODAL ─────────────────────────────────────────────────────
const UserEditModal = ({ user, onClose, onSaved, t }) => {
  const [tab,        setTab]        = useState('overview');
  const [plan,       setPlan]       = useState(user?.subscription_plan||'trial');
  const [expiry,     setExpiry]     = useState('');
  const [bonusAmt,   setBonusAmt]   = useState('');
  const [bonusNote,  setBonusNote]  = useState('');
  const [msgText,    setMsgText]    = useState('');
  const [suspend,    setSuspend]    = useState(user?.is_suspended||false);
  const [saving,     setSaving]     = useState(false);
  const [done,       setDone]       = useState('');
  const [editName,   setEditName]   = useState(user?.full_name||user?.name||'');

  // Full professional profile - CVs generated, cover letters, applications,
  // saved jobs, referrals, wallet balance - none of which lives on the
  // plain user row, so it's a separate fetch per open rather than baked
  // into the users list (which stays light for the table view).
  const [details,        setDetails]        = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError,   setDetailsError]   = useState('');

  useEffect(() => {
    if (!user?.id) return;
    setTab('overview');
    setSuspend(user.is_suspended||false);
    setDetails(null);
    setDetailsError('');
    setDetailsLoading(true);
    (async () => {
      try {
        const res = await fetch(`${API}/admin/users/${user.id}/details`, { headers: authHeaders() });
        if (!res.ok) throw new Error((await res.json()).message || 'Failed to load user details');
        setDetails(await res.json());
      } catch (e) {
        setDetailsError(e.message);
      } finally {
        setDetailsLoading(false);
      }
    })();
  }, [user?.id]);

  if (!user) return null;

  const save = async (action, payload) => {
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/users/${user.id}/${action}`, {
        method:'POST', headers: authHeaders(), body: JSON.stringify(payload),
      });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      // Reflect the change immediately in this still-open modal - the parent
      // list refresh below is real but arrives on its own schedule, and
      // without this the Account Control tab kept showing the pre-action
      // state (reading the stale `user` prop) until the modal was closed
      // and reopened.
      if (action === 'toggle-suspend') setSuspend(payload.suspend);
      setDone(action);
      setTimeout(()=>{ setDone(''); onSaved && onSaved(); }, 2000);
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const TABS = [
    { id:'overview', label:'📊 Overview' },
    { id:'plan',     label:'📋 Plan & Subscription' },
    { id:'bonus',    label:'🎁 Give Bonus Credit' },
    { id:'message',  label:'💬 Send Message' },
    { id:'account',  label:'🔒 Account Control' },
  ];

  return (
    <ModalWrap onClose={onClose} t={t} maxWidth={560}>
      <ModalHeader title={`Manage: ${user.full_name||user.name}`} onClose={onClose} t={t} />

      {/* User quick info */}
      <div style={{ display:'flex', gap:10, marginBottom:20, padding:'12px 14px', background:t.bg, borderRadius:12, border:`1px solid ${t.border}` }}>
        <div style={{ width:40, height:40, borderRadius:'50%', background:t.accentBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:16, fontWeight:800, color:t.accent, flexShrink:0 }}>
          {(user.full_name||user.name||'U').charAt(0)}
        </div>
        <div>
          <div style={{ fontSize:14, fontWeight:700, color:t.text }}>{user.full_name||user.name}</div>
          <div style={{ fontSize:12, color:t.textMuted }}>{user.email} · {user.whatsapp_number||'-'}</div>
        </div>
        <div style={{ marginLeft:'auto' }}><PlanBadge plan={user.subscription_plan||'trial'} t={t} /></div>
      </div>

      {/* Tabs */}
      <div style={{ display:'flex', gap:4, marginBottom:20, flexWrap:'wrap' }}>
        {TABS.map(tb=>(
          <button key={tb.id} onClick={()=>setTab(tb.id)}
            style={{ padding:'7px 12px', borderRadius:8, border:`1px solid ${tab===tb.id?t.accent:t.border}`, background:tab===tb.id?t.accentBg:'none',
              color:tab===tb.id?t.accent:t.textMuted, cursor:'pointer', fontSize:12, fontWeight:tab===tb.id?700:500 }}>
            {tb.label}
          </button>
        ))}
      </div>

      {/* Success flash */}
      {done && (
        <div style={{ background:t.successBg, border:`1px solid ${t.success}`, borderRadius:10, padding:'10px 14px', marginBottom:16, color:t.success, fontSize:13, fontWeight:600 }}>
          ✅ {done==='upgrade-plan'?'Plan updated successfully!':done==='give-bonus'?'Bonus credit added!':done==='send-message'?'Message sent!':done==='toggle-suspend'?(suspend?'Account suspended.':'Account unsuspended - access restored.'):done==='edit-name'?'Name updated!':'Done!'}
        </div>
      )}

      {/* ── TAB: Overview ── */}
      {tab==='overview' && (
        <div>
          {detailsLoading && <div style={{ textAlign:'center', padding:'24px 0', color:t.textMuted, fontSize:13 }}>Loading full profile...</div>}
          {detailsError && <div style={{ background:t.dangerBg, border:`1px solid ${t.danger}`, borderRadius:10, padding:'10px 14px', marginBottom:16, color:t.danger, fontSize:13 }}>⚠️ {detailsError}</div>}
          {details && (() => {
            const d = details.user;
            const s = details.stats;
            const expired = d.subscription_expires && new Date(d.subscription_expires) < new Date();
            const StatBox = ({ label, value, icon }) => (
              <div style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'12px 14px' }}>
                <div style={{ fontSize:11, color:t.textMuted, marginBottom:4 }}>{icon} {label}</div>
                <div style={{ fontSize:20, fontWeight:800, color:t.text }}>{value}</div>
              </div>
            );
            return (
              <div>
                {/* Subscription status */}
                <div style={{ background: expired ? t.dangerBg : t.successBg, border:`1px solid ${expired ? t.danger : t.success}`, borderRadius:12, padding:16, marginBottom:16 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:10, flexWrap:'wrap' }}>
                    <div>
                      <div style={{ fontSize:14, fontWeight:700, color: expired ? t.danger : t.success, marginBottom:4 }}>
                        {expired ? '⚠️ Subscription Expired' : '✅ Subscription Active'}
                      </div>
                      <div style={{ fontSize:12, color:t.textMuted }}>
                        {d.subscription_expires ? `${expired ? 'Expired' : 'Renews/expires'} ${fmtDate(d.subscription_expires)}` : 'No expiry date set (trial or lifetime)'}
                      </div>
                    </div>
                    <PlanBadge plan={d.subscription_plan||'trial'} t={t} />
                  </div>
                </div>

                {/* Activity stats grid */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10, marginBottom:16 }}>
                  <StatBox label="CVs Generated"  icon="📄" value={s.cv_count} />
                  <StatBox label="Cover Letters"  icon="✉️" value={s.cover_letter_count} />
                  <StatBox label="Jobs Applied"   icon="💼" value={s.applications_count} />
                  <StatBox label="Saved Jobs"     icon="🔖" value={s.saved_jobs_count} />
                  <StatBox label="Referrals"      icon="👥" value={s.referrals_count} />
                  <StatBox label="Wallet Balance" icon="💰" value={fmt(s.wallet_balance)} />
                </div>

                {/* Account meta */}
                <div style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'12px 14px', marginBottom:16, fontSize:12, color:t.textMuted, display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                  <div>Joined: <span style={{ color:t.text, fontWeight:600 }}>{fmtDate(d.created_at)}</span></div>
                  <div>Last seen: <span style={{ color:t.text, fontWeight:600 }}>{d.last_seen_at ? fmtDate(d.last_seen_at) : 'Never'}</span></div>
                  <div>Onboarding: <span style={{ color:t.text, fontWeight:600 }}>{d.onboarding_complete ? 'Complete' : 'Incomplete'}</span></div>
                  <div>Verified: <span style={{ color:t.text, fontWeight:600 }}>{d.is_verified ? 'Yes' : 'No'}</span></div>
                  <div>Account: <span style={{ color: d.is_suspended ? t.danger : t.success, fontWeight:600 }}>{d.is_suspended ? 'Suspended' : 'Active'}</span></div>
                  <div>Type: <span style={{ color:t.text, fontWeight:600, textTransform:'capitalize' }}>{d.user_type || (d.inf_application_status ? 'Influencer' : 'Job Seeker')}</span></div>
                </div>

                {/* Recent applications */}
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:8 }}>Recent Applications</div>
                  {(details.recent_applications||[]).length === 0 ? (
                    <div style={{ fontSize:12, color:t.textMuted, padding:'8px 0' }}>No applications yet.</div>
                  ) : (
                    <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                      {details.recent_applications.map(a => (
                        <div key={a.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 10px', background:t.bg, border:`1px solid ${t.border}`, borderRadius:8, fontSize:12 }}>
                          <span style={{ color:t.text, fontWeight:600 }}>{a.jobs?.title || 'Untitled role'} {a.jobs?.company ? `@ ${a.jobs.company}` : ''}</span>
                          <span style={{ display:'flex', alignItems:'center', gap:8 }}>
                            <span style={{ color:t.textMuted, textTransform:'capitalize' }}>{a.status}</span>
                            <span style={{ color:t.textFaint }}>{fmtDate(a.applied_at)}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ── TAB: Plan & Subscription ── */}
      {tab==='plan' && (
        <div>
          <FL label="New Plan" t={t} />
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, marginBottom:16 }}>
            {['trial','basic','pro','elite'].map(p=>(
              <button key={p} onClick={()=>setPlan(p)}
                style={{ padding:'10px 4px', borderRadius:10, border:`2px solid ${plan===p?t.accent:t.border}`, background:plan===p?t.accentBg:'none',
                  color:plan===p?t.accent:t.textMuted, cursor:'pointer', fontSize:12, fontWeight:700, textTransform:'capitalize' }}>
                {p==='trial'?'🆓 Trial':p==='basic'?'🟢 Basic':p==='pro'?'🔵 Pro':'👑 Elite'}
              </button>
            ))}
          </div>
          <FInput label="Subscription Expiry Date (optional)" value={expiry} onChange={e=>setExpiry(e.target.value)} type="date" t={t} />
          <div style={{ background:t.accentBg, border:`1px solid ${t.accent}`, borderRadius:10, padding:'10px 14px', marginBottom:16, fontSize:12, color:t.accent }}>
            💡 This manually overrides the user's plan. A notification will be sent to their dashboard.
          </div>
          <SaveBtn onClick={()=>save('upgrade-plan',{plan,expiry_date:expiry||null})} saving={saving} t={t} label="✅ Update Plan" savingLabel="Updating Plan..." />
        </div>
      )}

      {/* ── TAB: Give Bonus Credit ── */}
      {tab==='bonus' && (
        <div>
          <FInput label="Bonus Amount (₦)" value={bonusAmt} onChange={e=>setBonusAmt(e.target.value)} placeholder="e.g. 500" type="number" t={t} />
          <div style={{ marginBottom:14 }}>
            <FL label="Reason / Note (shown to user)" t={t} />
            <textarea value={bonusNote} onChange={e=>setBonusNote(e.target.value)} rows={3}
              placeholder="e.g. Loyalty bonus for being an active subscriber for 6 months"
              style={{ width:'100%', padding:'10px 13px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif', resize:'vertical' }} />
          </div>
          <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:10, padding:'10px 14px', marginBottom:16, fontSize:12, color:t.gold }}>
            💰 Credit will be added to the user's wallet and shown in their Activity History as "Admin Bonus".
          </div>
          <SaveBtn onClick={()=>save('give-bonus',{amount:Number(bonusAmt),note:bonusNote})} saving={saving} t={t} label="🎁 Send Bonus Credit" savingLabel="Sending Bonus Credit..." />
        </div>
      )}

      {/* ── TAB: Send Message ── */}
      {tab==='message' && (
        <div>
          <div style={{ marginBottom:14 }}>
            <FL label="Message to User" t={t} />
            <textarea value={msgText} onChange={e=>setMsgText(e.target.value)} rows={4}
              placeholder="Type your message to this user: it will appear in their Activity & Notifications feed."
              style={{ width:'100%', padding:'10px 13px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif', resize:'vertical' }} />
          </div>
          <div style={{ background:t.accentBg, border:`1px solid ${t.accent}`, borderRadius:10, padding:'10px 14px', marginBottom:16, fontSize:12, color:t.accent }}>
            📬 Message will appear in the user's dashboard notifications and be emailed to them. WhatsApp delivery will be added in Phase 4.
          </div>
          <SaveBtn onClick={()=>save('send-message',{message:msgText})} saving={saving} t={t} label="📨 Send Message" savingLabel="Sending Message..." />
        </div>
      )}

      {/* ── TAB: Account Control ── */}
      {tab==='account' && (
        <div>
          <div style={{ background:suspend?t.dangerBg:t.successBg, border:`1px solid ${suspend?t.danger:t.success}`, borderRadius:12, padding:16, marginBottom:20 }}>
            <div style={{ fontSize:14, fontWeight:700, color:suspend?t.danger:t.success, marginBottom:4 }}>
              {suspend ? '🚫 Account Currently Suspended' : '✅ Account Currently Active'}
            </div>
            <div style={{ fontSize:12, color:t.textMuted }}>
              {suspend ? 'This user cannot log in or access the platform.' : 'This user has full access to the platform.'}
            </div>
          </div>
          <div style={{ display:'flex', gap:10 }}>
            <button onClick={()=>save('toggle-suspend',{suspend:!suspend})} disabled={saving}
              style={{ flex:1, padding:'12px', borderRadius:10, border:`1px solid ${suspend?t.success:t.danger}`,
                background:suspend?t.successBg:t.dangerBg, color:suspend?t.success:t.danger,
                cursor:'pointer', fontSize:14, fontWeight:700 }}>
              {saving?'⏳...':`${suspend?'✅ Unsuspend':'🚫 Suspend'} Account`}
            </button>
          </div>
          <div style={{ marginTop:16, padding:'12px 14px', background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, fontSize:12, color:t.textMuted }}>
            ⚠️ Suspending will immediately log the user out and block all access. All their data is preserved.
          </div>

          <div style={{ marginTop:24, paddingTop:20, borderTop:`1px solid ${t.border}` }}>
            <FL label="✏️ Edit Name (Admin Override)" t={t} />
            <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:10, padding:'10px 14px', marginBottom:12, fontSize:12, color:t.gold, lineHeight:1.6 }}>
              A user's name is permanently locked once they have an influencer application on file, so their bank-payout identity check can't be bypassed. Only use this to correct a genuine typo or legal name change, and only after verifying the user's real identity yourself (e.g. a government ID or proof of bank ownership sent via support) - this bypasses that protection entirely.
            </div>
            <FInput label="Full Name" value={editName} onChange={e=>setEditName(e.target.value)} t={t} />
            <SaveBtn onClick={()=>editName.trim() && save('edit-name',{name:editName})} saving={saving} t={t} label="✏️ Update Name" savingLabel="Updating Name..." />
          </div>
        </div>
      )}
    </ModalWrap>
  );
};

// ─── NEW: INFLUENCER VIEW MODAL ───────────────────────────────────────────────
const InfluencerViewModal = ({ influencer, onClose, onSaveCommission, onAddBonus, onRevoke, t }) => {
  const [tab,        setTab]     = useState('overview');
  const [pct,        setPct]     = useState(influencer?.commission_rate||10);
  const [useCustomDiscount, setUseCustomDiscount] = useState(influencer?.discount_pct !== null && influencer?.discount_pct !== undefined);
  const [discPct,    setDiscPct] = useState(influencer?.discount_pct ?? 10);
  const [bonusAmt,   setBonusAmt]= useState('');
  const [bonusNote,  setBonusNote]= useState('');
  const [couponCode, setCouponCode]= useState(influencer?.coupon_code||'');
  const [editName,   setEditName]= useState(influencer?.user?.name||influencer?.full_name||'');
  const [saving,     setSaving]  = useState(false);
  const [done,       setDone]    = useState('');
  const [subscribers, setSubscribers] = useState([]);
  const [subsLoading, setSubsLoading] = useState(false);

  useEffect(() => {
    if (tab !== 'subscribers' || !influencer?.id) return;
    setSubsLoading(true);
    fetch(`${API}/admin/influencers/${influencer.id}/subscribers`, { headers: authHeaders() })
      .then(r => r.json())
      .then(d => setSubscribers(d.subscribers || []))
      .catch(() => {})
      .finally(() => setSubsLoading(false));
  }, [tab, influencer?.id]);

  if (!influencer) return null;

  const flash = (msg) => { setDone(msg); setTimeout(()=>setDone(''),2500); };

  const saveCommission = async () => {
    setSaving(true);
    try { await onSaveCommission(influencer.id, pct, useCustomDiscount ? discPct : null); flash('Commission updated!'); }
    catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const saveCoupon = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/influencers/${influencer.id}/coupon`, {
        method:'PUT', headers:authHeaders(), body:JSON.stringify({ coupon_code: couponCode.toUpperCase().trim() }),
      });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      flash('Coupon code saved!');
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const saveBonus = async () => {
    setSaving(true);
    try { await onAddBonus(influencer.id, Number(bonusAmt), bonusNote); flash('Bonus added!'); setBonusAmt(''); setBonusNote(''); }
    catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const inf = influencer;
  const name = inf.user?.name || inf.full_name || inf.handle || 'Influencer';
  const TABS = [{id:'overview',label:'📊 Overview'},{id:'subscribers',label:'🧾 Subscribers'},{id:'commission',label:'💰 Commission'},{id:'coupon',label:'🏷️ Coupon Code'},{id:'bonus',label:'🎁 Add Bonus'},{id:'identity',label:'✏️ Edit Name'},{id:'danger',label:'⚠️ Revoke Status'}];

  const saveName = async () => {
    if (!editName.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/users/${inf.user_id}/edit-name`, {
        method:'POST', headers:authHeaders(), body:JSON.stringify({ name: editName }),
      });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      flash('Name updated!');
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const revoke = async () => {
    if (!window.confirm(`Permanently revoke ${name}'s influencer status?\n\nThis deletes their commission rate, coupon code, and earnings record, and unlocks their name field. This cannot be undone - they would need to reapply from scratch.`)) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/influencers/${influencer.id}/revoke`, { method:'DELETE', headers:authHeaders() });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      onRevoke && onRevoke();
      // Give the admin a visible confirmation before the modal disappears -
      // it used to close instantly with no feedback at all that anything
      // happened.
      setDone('🚫 Influencer access revoked.');
      setTimeout(onClose, 1400);
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const isPaused = inf.status === 'paused';

  const pauseOrResume = async () => {
    const action = isPaused ? 'resume' : 'pause';
    if (!isPaused && !window.confirm(`Temporarily pause ${name}'s influencer access?\n\nTheir coupon code will stop applying a discount and no new commissions will be tracked. Their commission rate, coupon code, and earnings history are all kept - this can be reversed anytime.`)) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/influencers/${influencer.id}/${action}`, { method:'POST', headers:authHeaders() });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      onRevoke && onRevoke();
      setDone(isPaused ? '✅ Influencer access resumed.' : '⏸ Influencer access paused.');
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  const ban = async () => {
    if (!window.confirm(`Permanently BAN ${name} from being an influencer?\n\nThis deletes their commission rate, coupon code, and earnings record, unlocks their name field, AND blocks them from ever submitting a new influencer application again. This is more severe than Revoke and cannot be undone.`)) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/influencers/${influencer.id}/ban`, { method:'POST', headers:authHeaders() });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
      onRevoke && onRevoke();
      setDone('⛔ Influencer permanently banned.');
      setTimeout(onClose, 1400);
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  return (
    <ModalWrap onClose={onClose} t={t} maxWidth={580}>
      <ModalHeader title={`Influencer: ${name}`} onClose={onClose} t={t} />

      {/* Header stats strip */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8, marginBottom:20 }}>
        {[
          ['Commission', `${inf.commission_rate||0}%`, t.gold],
          ['Referrals',  inf.total_referrals||0,       t.accent],
          ['Active Subs',inf.active_referrals||0,      t.success],
          ['Earnings',   fmtShort(inf.total_earnings||0), t.purple],
        ].map(([label,value,color])=>(
          <div key={label} style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'10px 12px', textAlign:'center' }}>
            <div style={{ fontSize:18, fontWeight:800, color }}>{value}</div>
            <div style={{ fontSize:11, color:t.textMuted, marginTop:2 }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display:'flex', gap:4, marginBottom:20, flexWrap:'wrap' }}>
        {TABS.map(tb=>(
          <button key={tb.id} onClick={()=>setTab(tb.id)}
            style={{ padding:'7px 12px', borderRadius:8, border:`1px solid ${tab===tb.id?t.accent:t.border}`, background:tab===tb.id?t.accentBg:'none',
              color:tab===tb.id?t.accent:t.textMuted, cursor:'pointer', fontSize:12, fontWeight:tab===tb.id?700:500 }}>
            {tb.label}
          </button>
        ))}
      </div>

      {done && <div style={{ background:t.successBg, border:`1px solid ${t.success}`, borderRadius:10, padding:'10px 14px', marginBottom:16, color:t.success, fontSize:13, fontWeight:600 }}>✅ {done}</div>}

      {/* ── Overview ── */}
      {tab==='overview' && (
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          {[
            ['Handle',        inf.handle||'-'],
            ['Platform',      inf.platform||'-'],
            ['Audience Size', (inf.audience_size||0).toLocaleString()+' followers'],
            ['Coupon Code',   inf.coupon_code||'Not set'],
            ['Niche',         inf.niche||'-'],
            ['Status',        inf.status||'active'],
            ['Available Balance', fmt(inf.available_balance||0)],
            ['Withdrawn',     fmt(inf.withdrawn_amount||0)],
            ['Joined',        fmtDate(inf.created_at)],
            ['Approved By',   inf.approved_by||'-'],
          ].map(([k,v])=>(
            <div key={k} style={{ display:'flex', justifyContent:'space-between', padding:'8px 0', borderBottom:`1px solid ${t.border}` }}>
              <span style={{ fontSize:13, color:t.textMuted }}>{k}</span>
              <span style={{ fontSize:13, fontWeight:600, color:t.text }}>{v}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Subscribers: what each referred customer paid and the commission it produced ── */}
      {tab==='subscribers' && (
        <div>
          <p style={{ fontSize:12, color:t.textMuted, marginBottom:14, lineHeight:1.6 }}>
            "Amount Paid" is what the customer was actually charged, after any first-time coupon discount. Commission is {inf.commission_rate||0}% of that figure, not of the plan's full price.
          </p>
          {subsLoading ? (
            <div style={{ textAlign:'center', padding:30, color:t.textMuted, fontSize:13 }}>Loading…</div>
          ) : subscribers.length===0 ? (
            <div style={{ textAlign:'center', padding:30, color:t.textMuted, fontSize:13 }}>No subscribers from this influencer yet.</div>
          ) : (
            <div style={{ overflowX:'auto' }}>
              <table style={{ width:'100%', borderCollapse:'collapse', minWidth:480 }}>
                <thead>
                  <tr>{['Customer','Plan','Status','Amount Paid','Rate','Commission'].map(h=>(
                    <th key={h} style={{ fontSize:10, fontWeight:700, color:t.textFaint, textTransform:'uppercase', letterSpacing:0.5, padding:'8px 10px', textAlign:'left', borderBottom:`2px solid ${t.border}` }}>{h}</th>
                  ))}</tr>
                </thead>
                <tbody>
                  {subscribers.map(s=>(
                    <tr key={s.id} style={{ borderBottom:`1px solid ${t.border}` }}>
                      <td style={{ padding:'9px 10px', fontSize:12, color:t.text }}>{s.name}<br/><span style={{fontSize:10,color:t.textFaint}}>{s.email}</span></td>
                      <td style={{ padding:'9px 10px', fontSize:12, color:t.textMuted }}>{s.plan||'-'}</td>
                      <td style={{ padding:'9px 10px', fontSize:11, fontWeight:700, color:s.status==='Active'?t.success:t.textFaint }}>{s.status}</td>
                      <td style={{ padding:'9px 10px', fontSize:12, color:t.text }}>₦{(s.amountPaid||0).toLocaleString()}</td>
                      <td style={{ padding:'9px 10px', fontSize:12, color:t.textMuted }}>{inf.commission_rate||0}%</td>
                      <td style={{ padding:'9px 10px', fontSize:12, fontWeight:700, color:t.gold }}>₦{(s.commission||0).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Commission ── */}
      {tab==='commission' && (
        <div>
          <FL label="Commission Percentage" t={t} />
          <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8 }}>
            <input type="range" min={5} max={30} value={pct} onChange={e=>setPct(+e.target.value)} style={{ flex:1, accentColor:t.gold }} />
            <span style={{ fontSize:28, fontWeight:800, color:t.gold, minWidth:58 }}>{pct}%</span>
          </div>
          <div style={{ fontSize:12, color:t.textMuted, marginBottom:20 }}>
            Influencer earns {pct}% of each referred subscriber's plan price on every renewal.
          </div>
          <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:10, padding:'10px 14px', marginBottom:20, fontSize:12 }}>
            <div style={{ color:t.gold, fontWeight:700, marginBottom:4 }}>💡 Earnings Estimate</div>
            <div style={{ color:t.textMuted }}>At {pct}% commission with {inf.active_referrals||0} active Pro subscribers (₦5,000/mo): <strong style={{ color:t.text }}>{fmt((inf.active_referrals||0)*5000*pct/100)}/mo</strong></div>
          </div>

          <div style={{ borderTop:`1px solid ${t.border}`, paddingTop:16, marginBottom:20 }}>
            <label style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', marginBottom:12 }}>
              <input type="checkbox" checked={useCustomDiscount} onChange={e=>setUseCustomDiscount(e.target.checked)} style={{ cursor:'pointer', accentColor:t.accent }} />
              <span style={{ fontSize:13, fontWeight:700, color:t.text }}>Give this influencer her own first-purchase discount %</span>
            </label>
            {useCustomDiscount ? (
              <>
                <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:8 }}>
                  <input type="range" min={0} max={50} value={discPct} onChange={e=>setDiscPct(+e.target.value)} style={{ flex:1, accentColor:t.accent }} />
                  <span style={{ fontSize:24, fontWeight:800, color:t.accent, minWidth:52 }}>{discPct}%</span>
                </div>
                <div style={{ fontSize:12, color:t.textMuted }}>
                  Overrides the platform-wide discount for anyone using her coupon code or influencer link, unique to her only. Everyone else still gets the default set in Settings → Commission.
                </div>
              </>
            ) : (
              <div style={{ fontSize:12, color:t.textMuted }}>
                Off - her coupon uses the platform-wide default discount % (set in Settings → Commission).
              </div>
            )}
          </div>

          <SaveBtn onClick={saveCommission} saving={saving} t={t} label="💾 Save Commission" savingLabel="Saving Commission..." />
        </div>
      )}

      {/* ── Coupon Code ── */}
      {tab==='coupon' && (
        <div>
          <div style={{ background:t.accentBg, border:`1px solid ${t.accent}`, borderRadius:10, padding:'12px 14px', marginBottom:16, fontSize:12, color:t.accent }}>
            🏷️ The influencer sets their own coupon code from their dashboard. You can also set or override it here. Must be unique across all influencers.
          </div>
          <FInput label="Coupon Code" value={couponCode} onChange={e=>setCouponCode(e.target.value.toUpperCase())} placeholder="e.g. LINDA20" t={t} />
          <div style={{ fontSize:12, color:t.textMuted, marginBottom:20 }}>
            Users enter this at checkout to get 10% off their first payment. Influencer earns commission on that payment.
          </div>
          <SaveBtn onClick={saveCoupon} saving={saving} t={t} label="🏷️ Save Coupon Code" savingLabel="Saving Coupon Code..." />
        </div>
      )}

      {/* ── Add Bonus ── */}
      {tab==='bonus' && (
        <div>
          <FInput label="Bonus Amount (₦)" value={bonusAmt} onChange={e=>setBonusAmt(e.target.value)} placeholder="e.g. 5000" type="number" t={t} />
          <div style={{ marginBottom:14 }}>
            <FL label="Reason / Note (shown to influencer)" t={t} />
            <textarea value={bonusNote} onChange={e=>setBonusNote(e.target.value)} rows={3}
              placeholder="e.g. Top performer bonus for June: 10 new referrals this month!"
              style={{ width:'100%', padding:'10px 13px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif', resize:'vertical' }} />
          </div>
          <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:10, padding:'10px 14px', marginBottom:16, fontSize:12, color:t.gold }}>
            💰 Bonus is added to their available_balance and appears in their dashboard as "Admin Bonus".
          </div>
          <SaveBtn onClick={saveBonus} saving={saving} t={t} label="🎁 Add Bonus" savingLabel="Sending Bonus..." />
        </div>
      )}

      {/* ── Edit Name (Admin Override) ── */}
      {tab==='identity' && (
        <div>
          <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:10, padding:'10px 14px', marginBottom:12, fontSize:12, color:t.gold, lineHeight:1.6 }}>
            {name}'s name is permanently locked from self-service editing once an influencer application is on file, so their bank-payout identity check can't be bypassed. Only use this to correct a genuine typo or legal name change, and only after verifying their real identity yourself (e.g. a government ID or proof of bank ownership sent via support).
          </div>
          <FInput label="Full Name" value={editName} onChange={e=>setEditName(e.target.value)} t={t} />
          <SaveBtn onClick={saveName} saving={saving} t={t} label="✏️ Update Name" savingLabel="Updating Name..." />
        </div>
      )}

      {/* ── Danger Zone: Pause / Revoke / Ban ── */}
      {tab==='danger' && (
        <div>
          {/* Reversible: Pause / Resume */}
          <div style={{ background:isPaused?t.goldBg:t.bg, border:`1px solid ${isPaused?t.gold:t.border}`, borderRadius:12, padding:16, marginBottom:14 }}>
            <div style={{ fontSize:14, fontWeight:700, color:isPaused?t.gold:t.text, marginBottom:6 }}>
              {isPaused ? '⏸ Access is currently paused' : 'Temporarily pause access'}
            </div>
            <ul style={{ margin:0, paddingLeft:18, fontSize:12, color:t.textMuted, lineHeight:1.8 }}>
              <li>Reversible - resume access anytime, nothing is deleted</li>
              <li>Coupon code stops applying a discount while paused</li>
              <li>No new referral commissions are tracked while paused</li>
              <li>Commission rate, coupon code, and earnings history stay intact</li>
            </ul>
          </div>
          <button onClick={pauseOrResume} disabled={saving}
            style={{ width:'100%', padding:'12px', borderRadius:10, border:`1px solid ${isPaused?t.success:t.gold}`, background:isPaused?t.successBg:t.goldBg, color:isPaused?t.success:t.gold, cursor:saving?'wait':'pointer', fontSize:14, fontWeight:700, marginBottom:24 }}>
            {saving?'⏳ Working...':isPaused?'✅ Resume Influencer Access':'⏸ Pause Influencer Access'}
          </button>

          {/* Revoke - permanent removal, but reapplication allowed */}
          <div style={{ background:t.dangerBg, border:`1px solid ${t.danger}`, borderRadius:12, padding:16, marginBottom:14 }}>
            <div style={{ fontSize:14, fontWeight:700, color:t.danger, marginBottom:6 }}>⚠️ Revoke: removes {name}'s influencer status</div>
            <ul style={{ margin:0, paddingLeft:18, fontSize:12, color:t.textMuted, lineHeight:1.8 }}>
              <li>Deletes their commission rate, coupon code, and earnings record</li>
              <li>Downgrades their account back to a plain jobseeker</li>
              <li>Unlocks their name field (was locked for payout-fraud protection)</li>
              <li>They may submit a brand new application to become an influencer again</li>
            </ul>
          </div>
          <button onClick={revoke} disabled={saving}
            style={{ width:'100%', padding:'12px', borderRadius:10, border:`1px solid ${t.danger}`, background:t.dangerBg, color:t.danger, cursor:saving?'wait':'pointer', fontSize:14, fontWeight:700, marginBottom:24 }}>
            {saving?'⏳ Working...':'🗑 Revoke Influencer Status'}
          </button>

          {/* Ban - permanent, blocks reapplication */}
          <div style={{ background:t.dangerBg, border:`2px solid ${t.danger}`, borderRadius:12, padding:16, marginBottom:14 }}>
            <div style={{ fontSize:14, fontWeight:800, color:t.danger, marginBottom:6 }}>⛔ Ban: everything Revoke does, permanently</div>
            <ul style={{ margin:0, paddingLeft:18, fontSize:12, color:t.textMuted, lineHeight:1.8 }}>
              <li>Same as Revoke, plus: they can never submit a new influencer application again</li>
              <li>Use this for fraud, abuse, or policy violations - not routine offboarding</li>
              <li>Cannot be undone</li>
            </ul>
          </div>
          <button onClick={ban} disabled={saving}
            style={{ width:'100%', padding:'12px', borderRadius:10, border:'none', background:t.danger, color:'#fff', cursor:saving?'wait':'pointer', fontSize:14, fontWeight:700 }}>
            {saving?'⏳ Working...':'⛔ Permanently Ban Influencer'}
          </button>
        </div>
      )}
    </ModalWrap>
  );
};

// ─── NEW: BULK MESSAGE MODAL ──────────────────────────────────────────────────
const BulkMessageModal = ({ onClose, t }) => {
  const [segment,  setSegment]  = useState('all');
  const [message,  setMessage]  = useState('');
  const [title,    setTitle]    = useState('');
  const [saving,   setSaving]   = useState(false);
  const [sent,     setSent]     = useState(false);
  const [preview,  setPreview]  = useState(false);

  const SEGMENTS = [
    { id:'all',        label:'👥 All Users',             desc:'Everyone on the platform (trial + subscribers)' },
    { id:'active',     label:'✅ Active Subscribers',    desc:'Currently paying subscribers (Basic, Pro, Elite)' },
    { id:'trial',      label:'🆓 Trial Users',           desc:'Users currently on free trial' },
    { id:'expired',    label:'⏰ Expired / Inactive',    desc:'Users whose trial or subscription has ended' },
    { id:'influencers',label:'⭐ All Influencers',       desc:'All approved influencers' },
  ];

  const handleSend = async () => {
    if (!message.trim() || !title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/send-bulk-message`, {
        method:'POST', headers:authHeaders(),
        body:JSON.stringify({ segment, title, message }),
      });
      if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed to send'); }
      setSent(true);
    } catch(e) { alert(e.message); }
    finally { setSaving(false); }
  };

  return (
    <ModalWrap onClose={onClose} t={t} maxWidth={580}>
      {sent ? (
        <div style={{ textAlign:'center', padding:'24px 0' }}>
          <div style={{ fontSize:56, marginBottom:16 }}>📨</div>
          <h3 style={{ color:t.text, fontSize:20, fontWeight:800, marginBottom:8 }}>Message Sent!</h3>
          <p style={{ color:t.textMuted, fontSize:14, marginBottom:8 }}>
            Your message has been delivered to all <strong style={{ color:t.text }}>{SEGMENTS.find(s=>s.id===segment)?.label}</strong>.
          </p>
          <p style={{ color:t.success, fontSize:13, marginBottom:24 }}>It will appear in each user's dashboard notification feed.</p>
          <button onClick={onClose} style={{ padding:'12px 32px', borderRadius:10, border:'none', background:t.success, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>Done</button>
        </div>
      ) : (
        <>
          <ModalHeader title="📢 Send Bulk Message" onClose={onClose} t={t} />

          {/* Segment selector */}
          <div style={{ marginBottom:20 }}>
            <FL label="Send To" t={t} />
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {SEGMENTS.map(seg=>(
                <div key={seg.id} onClick={()=>setSegment(seg.id)}
                  style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 14px', borderRadius:10, cursor:'pointer',
                    border:`2px solid ${segment===seg.id?t.accent:t.border}`, background:segment===seg.id?t.accentBg:'none' }}>
                  <div style={{ width:18, height:18, borderRadius:'50%', border:`2px solid ${segment===seg.id?t.accent:t.border}`,
                    background:segment===seg.id?t.accent:'none', flexShrink:0, display:'flex', alignItems:'center', justifyContent:'center' }}>
                    {segment===seg.id && <div style={{ width:8, height:8, borderRadius:'50%', background:'#fff' }} />}
                  </div>
                  <div>
                    <div style={{ fontSize:13, fontWeight:700, color:segment===seg.id?t.accent:t.text }}>{seg.label}</div>
                    <div style={{ fontSize:11, color:t.textMuted }}>{seg.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Message fields */}
          <FInput label="Notification Title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Important Update from VipRemota" t={t} />
          <div style={{ marginBottom:14 }}>
            <FL label="Message Body" t={t} />
            <textarea value={message} onChange={e=>setMessage(e.target.value)} rows={5}
              placeholder="Type your message here. It will appear in every selected user's dashboard notification feed..."
              style={{ width:'100%', padding:'10px 13px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text,
                fontSize:13, boxSizing:'border-box', outline:'none', fontFamily:'Inter,sans-serif', resize:'vertical', lineHeight:1.6 }} />
            <div style={{ fontSize:11, color:t.textMuted, marginTop:4 }}>{message.length} characters</div>
          </div>

          {/* Preview */}
          {message && title && (
            <div style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:12, padding:16, marginBottom:16 }}>
              <div style={{ fontSize:11, color:t.textMuted, fontWeight:600, marginBottom:8, textTransform:'uppercase', letterSpacing:0.5 }}>Preview</div>
              <div style={{ display:'flex', gap:10 }}>
                <div style={{ width:36, height:36, borderRadius:'50%', background:t.accentBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:16, flexShrink:0 }}>📣</div>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:3 }}>{title}</div>
                  <div style={{ fontSize:12, color:t.textMuted, lineHeight:1.6 }}>{message}</div>
                  <div style={{ fontSize:11, color:t.textFaint, marginTop:4 }}>From VipRemota Admin · just now</div>
                </div>
              </div>
            </div>
          )}

          <div style={{ background:t.warningBg, border:`1px solid ${t.warning}`, borderRadius:10, padding:'10px 14px', marginBottom:20, fontSize:12, color:t.warning }}>
            ⚠️ This will send to ALL users in the selected segment. This action cannot be undone.
          </div>

          <div style={{ display:'flex', gap:10 }}>
            <button onClick={onClose} style={{ flex:1, padding:'12px', borderRadius:10, border:`1px solid ${t.border}`, background:'none', color:t.textMuted, cursor:'pointer', fontSize:14, fontWeight:600 }}>Cancel</button>
            <button onClick={handleSend} disabled={!message.trim()||!title.trim()||saving}
              style={{ flex:2, padding:'12px', borderRadius:10, border:'none',
                background:(message.trim()&&title.trim())&&!saving?t.accent:t.border,
                color:(message.trim()&&title.trim())&&!saving?'#fff':t.textFaint,
                cursor:(message.trim()&&title.trim())&&!saving?'pointer':'not-allowed', fontSize:14, fontWeight:700 }}>
              {saving?'⏳ Sending...':'📨 Send Message'}
            </button>
          </div>
        </>
      )}
    </ModalWrap>
  );
};

// ─── SIDEBAR ──────────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id:'overview',      label:'Overview',          icon:'📊' },
  { id:'traffic',       label:'Traffic Analytics', icon:'🌐' },
  { id:'users',         label:'Users',             icon:'👥' },
  { id:'influencers',   label:'Influencers',       icon:'⭐' },
  { id:'applications',  label:'Applications',      icon:'📝' },
  { id:'withdrawals',   label:'Withdrawals',       icon:'💸' },
  { id:'jobs',          label:'Job Listings',      icon:'💼' },
  { id:'scam-reports',  label:'Scam Reports',      icon:'🚩' },
  { id:'knowledge-base',label:'FAQs Knowledgebase', icon:'🧠' },
  { id:'blog',          label:'Blog',              icon:'📝' },
  { id:'batch-import',  label:'Post Jobs',         icon:'📸' },
  { id:'manual-jobs',   label:'Manual Jobs',       icon:'🗂️' },
  { id:'job-leads',     label:'Job Leads',         icon:'🔗' },
  { id:'subscriptions', label:'Subscriptions',     icon:'💳' },
  { id:'messaging',     label:'Bulk Messaging',    icon:'📢' },
  { id:'marketing-content', label:'Marketing Content', icon:'✍️' },
  { id:'settings',      label:'Settings & Config', icon:'⚙️' },
];

// Superadmin-only nav entry for managing sub-admins and their permissions.
const ADMINS_NAV_ITEM = { id:'admins', label:'Admins', icon:'🛡️' };

const Sidebar = ({ active, setActive, collapsed, setCollapsed, t, isSuperAdmin, permissions, badges, siteSettings, themeMode }) => {
  // A sub-admin only ever sees the sections their superadmin actually granted.
  // Sections not in `permissions` are simply absent from this list, not just
  // hidden with CSS, so there is nothing in the DOM to inspect or click into.
  const visibleItems = isSuperAdmin
    ? [...NAV_ITEMS, ADMINS_NAV_ITEM]
    : NAV_ITEMS.filter(item => (permissions||[]).includes(item.id));

  return (
  <div style={{ width:collapsed?64:240, flexShrink:0, background:t.sidebar, borderRight:`1px solid ${t.sidebarBorder}`, height:'100vh', position:'sticky', top:0, display:'flex', flexDirection:'column', transition:'width 0.2s', overflow:'hidden' }}>
    <div style={{ padding:collapsed?'20px 0':'20px 20px', borderBottom:`1px solid ${t.sidebarBorder}`, display:'flex', alignItems:'center', justifyContent:collapsed?'center':'space-between' }}>
      {!collapsed && (
        <div>
          <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={22} onClick={()=>{}} />
          <div style={{ fontSize:11, color:t.gold, fontWeight:600, letterSpacing:1.5, textTransform:'uppercase', marginTop:2 }}>Admin Panel</div>
        </div>
      )}
      {collapsed && <span style={{ fontSize:18, fontWeight:900, color:t.accent }}>V</span>}
      <button onClick={()=>setCollapsed(!collapsed)} style={{ background:'none', border:'none', color:t.textMuted, cursor:'pointer', fontSize:16, padding:4, flexShrink:0 }}>{collapsed?'→':'←'}</button>
    </div>
    <nav style={{ flex:1, padding:'12px 0', overflowY:'auto' }}>
      {visibleItems.map(item=>{
        const isActive = active===item.id;
        const badge = badges?.[item.id]||0;
        return (
          <button key={item.id} onClick={()=>setActive(item.id)} title={collapsed?item.label:undefined}
            style={{ width:'100%', display:'flex', alignItems:'center', gap:collapsed?0:10, padding:collapsed?'11px 0':'11px 18px',
              justifyContent:collapsed?'center':'flex-start', background:isActive?t.accentBg:'none', border:'none',
              borderLeft:isActive?`3px solid ${t.accent}`:'3px solid transparent', color:isActive?t.accent:t.textMuted,
              cursor:'pointer', fontSize:14, fontWeight:isActive?700:500, transition:'all 0.15s', textAlign:'left' }}>
            <span style={{ fontSize:18, flexShrink:0 }}>{item.icon}</span>
            {!collapsed && (
              <>
                <span style={{ flex:1 }}>{item.label}</span>
                {badge>0 && <span style={{ background:t.danger, color:'#fff', borderRadius:10, fontSize:11, fontWeight:700, padding:'1px 6px', minWidth:18, textAlign:'center' }}>{badge}</span>}
              </>
            )}
          </button>
        );
      })}
    </nav>
    {!collapsed && (
      <div style={{ padding:'16px 20px', borderTop:`1px solid ${t.sidebarBorder}` }}>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ width:34, height:34, borderRadius:'50%', background:t.accentBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:14 }}>👑</div>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:t.text }}>{isSuperAdmin?'Super Admin':'Admin'}</div>
            <div style={{ fontSize:11, color:t.textMuted }}>{isSuperAdmin?'Full Access':'Limited Access'}</div>
          </div>
        </div>
      </div>
    )}
  </div>
  );
};

// ─── TOPBAR ───────────────────────────────────────────────────────────────────
const Topbar = ({ section, themeMode, setThemeMode, onLogout, t }) => {
  const labels = { overview:'Overview', users:'Users', influencers:'Influencers', applications:'Influencer Applications',
    withdrawals:'Withdrawal Requests', jobs:'Job Listings', 'batch-import':'Post Jobs (Batch Importer)', 'job-leads':'Job Leads (JSearch Review Queue)', subscriptions:'Subscriptions', messaging:'Bulk Messaging', settings:'Settings & Config', admins:'Admins', blog:'Blog' };
  return (
    <div style={{ padding:'16px 28px', borderBottom:`1px solid ${t.border}`, display:'flex', alignItems:'center', justifyContent:'space-between', background:t.bgCard, position:'sticky', top:0, zIndex:10 }}>
      <div>
        <h1 style={{ fontSize:20, fontWeight:800, color:t.text, margin:0 }}>{labels[section]}</h1>
        <div style={{ fontSize:12, color:t.textMuted, marginTop:2 }}>VipRemota Admin: {new Date().toLocaleDateString('en-NG',{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</div>
      </div>
      <div style={{ display:'flex', gap:10, alignItems:'center' }}>
        <button onClick={()=>setThemeMode(m=>m==='dark'?'light':'dark')} style={{ padding:'8px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:'none', color:t.text, cursor:'pointer', fontSize:16 }}>
          {themeMode==='dark'?'☀️':'🌙'}
        </button>
        <div style={{ padding:'8px 16px', borderRadius:10, background:t.dangerBg, border:`1px solid ${t.danger}`, color:t.danger, fontSize:13, fontWeight:700 }}>🔴 Live</div>
        <button onClick={onLogout} style={{ padding:'8px 16px', borderRadius:10, border:`1px solid ${t.border}`, background:'none', color:t.textMuted, cursor:'pointer', fontSize:13, fontWeight:600 }}>Sign Out</button>
      </div>
    </div>
  );
};

// ─── OVERVIEW SECTION ─────────────────────────────────────────────────────────
const OverviewSection = ({ t, onNavigate }) => {
  const [stats,   setStats]   = useState(null);
  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [pendingTestimonials, setPendingTestimonials] = useState(0);
  const [pendingLeads, setPendingLeads] = useState(0);
  const [geminiUsage, setGeminiUsage] = useState(null);
  const [groqSnapshot, setGroqSnapshot] = useState(null);
  const load = useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const [sRes,uRes,tRes,lRes,cRes,gRes] = await Promise.all([
        fetch(`${API}/admin/stats`,{headers:authHeaders()}),
        fetch(`${API}/admin/users?limit=5`,{headers:authHeaders()}),
        fetch(`${API}/admin/testimonial-submissions`,{headers:authHeaders()}),
        fetch(`${API}/admin/job-leads/count`,{headers:authHeaders()}),
        fetch(`${API}/admin/gemini-usage`,{headers:authHeaders()}),
        fetch(`${API}/admin/groq-usage`,{headers:authHeaders()}),
      ]);
      if (!sRes.ok) throw new Error('Failed to load stats');
      const sData = await sRes.json();
      setStats(sData.stats||sData);
      if (uRes.ok) { const uData=await uRes.json(); setUsers((uData.users||uData).slice(0,5)); }
      if (tRes.ok) { const tData=await tRes.json(); setPendingTestimonials((tData.submissions||[]).length); }
      if (lRes.ok) { const lData=await lRes.json(); setPendingLeads(lData.total||0); }
      if (cRes.ok) { setGeminiUsage(await cRes.json()); }
      if (gRes.ok) { const gData=await gRes.json(); setGroqSnapshot(gData.snapshot||null); }
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  // Light polling just for the Gemini free-tier rolling-window indicator -
  // that number only means something if it's close to live, unlike the
  // rest of this page's stats. Separate from `load` above so a stray
  // network hiccup here never triggers the page's full error/retry state.
  useEffect(() => {
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`${API}/admin/gemini-usage`, { headers: authHeaders() });
        if (res.ok) setGeminiUsage(await res.json());
      } catch (e) {}
    }, 3000);
    return () => clearInterval(poll);
  }, []);

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;
  if (!stats)  return null;
  const pendingAmount = Number(stats.pending_withdrawal_amount||stats.pendingAmount||0);
  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(340px,1fr))', gap:16, marginBottom:20 }}>
        <GeminiUsageCard usage={geminiUsage} t={t} />
        <GroqUsageCard snapshot={groqSnapshot} t={t} />
      </div>
      {pendingTestimonials>0 && (
        <div onClick={()=>onNavigate?.('settings')} style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:12, padding:'14px 18px', marginBottom:20, cursor:'pointer', display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap' }}>
          <div>
            <div style={{ color:t.gold, fontWeight:700, fontSize:14, marginBottom:2 }}>💬 {pendingTestimonials} testimonial{pendingTestimonials>1?'s':''} awaiting review</div>
            <div style={{ color:t.textMuted, fontSize:12 }}>Users have shared their stories. Review and approve them in Settings → Testimonials &amp; FAQs.</div>
          </div>
          <span style={{ color:t.gold, fontWeight:700, fontSize:13, whiteSpace:'nowrap' }}>Review Now →</span>
        </div>
      )}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', gap:16, marginBottom:28 }}>
        <StatCard label="Total Users"         value={Number(stats.total_users||stats.totalUsers||0).toLocaleString()}        sub={`+${stats.new_users_this_month||0} this month`}          icon="👥" t={t} />
        <StatCard label="Active Subscribers"  value={Number(stats.active_subscribers||stats.activeSubscribers||0).toLocaleString()} sub={`${stats.trial_users||stats.trialUsers||0} on trial`} icon="✅" color={t.success} t={t} />
        <StatCard label="Monthly Revenue"     value={fmtShort(stats.monthly_revenue||0)}                                     sub={`↑ ${stats.revenue_growth||0}% vs last month`}          icon="💰" color={t.gold} t={t} />
        <StatCard label="Total Jobs"          value={stats.total_jobs||stats.totalJobs||0}                                  sub={`${stats.active_jobs||stats.activeJobs||0} active`}      icon="💼" color={t.accent} t={t} />
        <StatCard label="Influencers"         value={stats.total_influencers||stats.totalInfluencers||0}                     sub={`${stats.pending_applications||stats.pendingApplications||0} pending`} icon="⭐" color={t.purple} t={t} />
        <StatCard label="Pending Withdrawals" value={stats.pending_withdrawals||stats.pendingWithdrawals||0}                 sub={`${fmtShort(pendingAmount)} total`}                     icon="💸" color={t.danger} t={t} />
        <div onClick={()=>onNavigate?.('jobs?status=expired')} style={{ cursor:'pointer' }}>
          <StatCard label="Expired Jobs"      value={stats.expired_jobs||stats.expiredJobs||0}                              sub="Awaiting cleanup"                                       icon="⏰" color={t.textMuted} t={t} />
        </div>
        <div onClick={()=>onNavigate?.('job-leads')} style={{ cursor:'pointer' }}>
          <StatCard label="Job Leads"         value={stats.pending_leads||pendingLeads||0}                                  sub="Pending review"                                         icon="🔗" color={t.gold} t={t} />
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))', gap:16 }}>
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
          <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:14 }}>Recent Signups</div>
          {users.length===0 ? <div style={{ color:t.textMuted, fontSize:13, textAlign:'center', padding:16 }}>No users yet</div>
          : users.map(u=>(
            <div key={u.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'9px 0', borderBottom:`1px solid ${t.border}` }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:32, height:32, borderRadius:'50%', background:t.accentBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, color:t.accent }}>
                  {(u.full_name||u.name||'U').charAt(0)}
                </div>
                <div>
                  <div style={{ fontSize:13, fontWeight:600, color:t.text }}>{u.full_name||u.name}</div>
                  <div style={{ fontSize:11, color:t.textMuted }}>{fmtDate(u.created_at)}</div>
                </div>
              </div>
              <PlanBadge plan={u.subscription_plan||'trial'} t={t} />
            </div>
          ))}
        </div>
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
          <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:14 }}>Action Required</div>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {[
              [t.danger,  `💸 ${stats.pending_withdrawals||stats.pendingWithdrawals||0} Withdrawal Requests`, `${fmtShort(pendingAmount)} awaiting payment`, 'withdrawals'],
              [t.purple,  `📝 ${stats.pending_applications||stats.pendingApplications||0} Influencer Applications`, 'Awaiting your review', 'influencers'],
              [t.gold,    '📅 1st of Month Payout', 'Bulk payouts due on the 1st', null],
              [t.success, `✅ ${stats.active_subscribers||stats.activeSubscribers||0} Active Subscribers`, 'Revenue flowing normally', null],
            ].map(([color,title,sub,section])=>(
              <div key={title} onClick={section?()=>onNavigate?.(section):undefined}
                style={{ padding:'12px 14px', borderRadius:12, background:`${color}18`, border:`1px solid ${color}`, cursor:section?'pointer':'default' }}>
                <div style={{ fontSize:13, fontWeight:700, color }}>{title}</div>
                <div style={{ fontSize:12, color:t.textMuted, marginTop:3 }}>{sub}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ─── TRAFFIC ANALYTICS SECTION ─────────────────────────────────────────────────
// Self-hosted, lightweight pageview tracking (see backend/routes/
// trackingRoutes.js + frontend-next's TrafficTracker.jsx) - a Google-
// Analytics-style overview built from VipRemota's own database instead of
// a third-party script, so there's no external dependency or extra load
// on the page for visitors. One API call returns everything already
// aggregated server-side (see get_traffic_overview() in
// migrations/VipRemota_TrafficAnalytics.sql).
const TRAFFIC_PIE_COLORS = ['#3B82F6','#22C55E','#F59E0B','#8B5CF6','#EF4444','#06B6D4','#EC4899','#84CC16'];

// Converts a 2-letter ISO country code into its flag emoji via Unicode
// regional indicator symbols - no image assets/library needed.
const countryFlag = (code) => {
  if (!code || code.length !== 2) return '🌐';
  return String.fromCodePoint(...[...code.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
};

const timeAgo = (iso) => {
  if (!iso) return '-';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
};

const DEVICE_ICONS = { Desktop: '🖥️', Mobile: '📱', Tablet: '📟' };

const TrafficAnalyticsSection = ({ t }) => {
  const [data,    setData]    = useState(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [device,  setDevice]  = useState('all');
  const [days,    setDays]    = useState(30);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (device !== 'all') params.set('device', device);
      const res = await fetch(`${API}/admin/analytics/traffic?${params}`, { headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to load traffic analytics');
      const d = await res.json();
      setData(d.analytics);
    } catch (e) { setError(e.message || 'Could not load traffic analytics'); }
    finally { setLoading(false); }
  }, [device, days]);
  useEffect(() => { load(); }, [load]);

  const card = { background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 };
  const sectionLabel = { fontSize:14, fontWeight:700, color:t.text, marginBottom:14, display:'block' };

  const StatBox = ({ label, value, icon, color }) => (
    <div style={{ ...card, display:'flex', flexDirection:'column', gap:6 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
        <span style={{ fontSize:13, color:t.textMuted, fontWeight:500 }}>{label}</span>
        <span style={{ fontSize:20 }}>{icon}</span>
      </div>
      <span style={{ fontSize:26, fontWeight:800, color: color||t.text }}>{Number(value||0).toLocaleString()}</span>
    </div>
  );

  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:12, marginBottom:20 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, color:t.text, margin:0 }}>🌐 Traffic Analytics</h2>
          <p style={{ fontSize:13, color:t.textMuted, margin:'4px 0 0' }}>Real visitors to the public site - self-hosted, no third-party script.</p>
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          {/* Device filter - re-scopes every number on this screen, not just the visitor list */}
          {['all','Desktop','Mobile','Tablet'].map(d=>(
            <button key={d} onClick={()=>setDevice(d)} style={{
              padding:'8px 14px', borderRadius:20, cursor:'pointer', fontSize:12.5, fontWeight:700, fontFamily:'inherit',
              border:`1.5px solid ${device===d?t.accent:t.border}`,
              background:device===d?t.accent:'none',
              color:device===d?'#fff':t.textMuted,
            }}>{d==='all'?'All Devices':`${DEVICE_ICONS[d]} ${d}`}</button>
          ))}
          <select value={days} onChange={e=>setDays(Number(e.target.value))} style={{ padding:'8px 12px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:12.5, fontWeight:600, outline:'none', cursor:'pointer' }}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
        </div>
      </div>

      {loading && !data ? (
        <div style={{ textAlign:'center', padding:'60px 0', color:t.textMuted, fontSize:13 }}>Loading traffic data...</div>
      ) : error ? (
        <div style={{ background:t.dangerBg, border:`1px solid ${t.danger}`, borderRadius:12, padding:16, color:t.danger, fontSize:13 }}>⚠️ {error}</div>
      ) : data && (
        <>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:16, marginBottom:20 }}>
            <StatBox label="Unique Visitors Today" value={data.today_unique} icon="📅" color={t.success} />
            <StatBox label="Unique Visitors This Week" value={data.week_unique} icon="📈" color={t.accent} />
            <StatBox label="Unique Visitors This Month" value={data.month_unique} icon="🗓️" color={t.purple} />
            <StatBox label={`Total Pageviews (${days}d)`} value={data.total_pageviews} icon="👁️" color={t.gold} />
          </div>

          <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr', gap:16, marginBottom:20 }} className="dash-charts-grid">
            <div style={card}>
              <span style={sectionLabel}>Daily Unique Visitors</span>
              {data.daily_series.length===0 ? (
                <div style={{ height:220, display:'flex', alignItems:'center', justifyContent:'center', color:t.textFaint, fontSize:13 }}>No traffic recorded yet</div>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={data.daily_series}>
                    <CartesianGrid stroke={t.border} strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" tick={{ fill:t.textMuted, fontSize:11 }} axisLine={false} tickLine={false}
                      tickFormatter={v => new Date(v).toLocaleDateString('en-NG',{day:'numeric',month:'short'})} />
                    <YAxis tick={{ fill:t.textMuted, fontSize:11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:10, color:t.text }}
                      labelFormatter={v => new Date(v).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})} />
                    <Bar dataKey="unique_visitors" fill={t.accent} radius={[6,6,0,0]} name="Unique Visitors" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div style={card}>
              <span style={sectionLabel}>Top Countries</span>
              {data.top_countries.length===0 ? (
                <div style={{ height:220, display:'flex', alignItems:'center', justifyContent:'center', color:t.textFaint, fontSize:13 }}>No data yet</div>
              ) : (
                <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                  <div style={{ width:130, height:130, flexShrink:0 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={data.top_countries} cx="50%" cy="50%" innerRadius={38} outerRadius={62} paddingAngle={2} dataKey="unique_visitors">
                          {data.top_countries.map((_,i)=><Cell key={i} fill={TRAFFIC_PIE_COLORS[i%TRAFFIC_PIE_COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:10, color:t.text }} formatter={(v,n,p)=>[v, p.payload.country]} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={{ flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:8, maxHeight:180, overflowY:'auto' }}>
                    {data.top_countries.map((c,i)=>(
                      <div key={c.country} style={{ display:'flex', alignItems:'center', gap:8, fontSize:12.5 }}>
                        <span style={{ width:9, height:9, borderRadius:'50%', background:TRAFFIC_PIE_COLORS[i%TRAFFIC_PIE_COLORS.length], flexShrink:0 }} />
                        <span style={{ flexShrink:0 }}>{countryFlag(c.country_code)}</span>
                        <span style={{ color:t.text, fontWeight:600, flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{c.country}</span>
                        <span style={{ color:t.textMuted, flexShrink:0 }}>{c.unique_visitors}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Device breakdown - also acts as a shortcut to the filter above */}
          <div style={{ ...card, marginBottom:20 }}>
            <span style={sectionLabel}>Devices</span>
            <div style={{ display:'flex', gap:12, flexWrap:'wrap' }}>
              {data.device_breakdown.length===0 ? (
                <span style={{ fontSize:13, color:t.textFaint }}>No data yet</span>
              ) : data.device_breakdown.map(dv=>(
                <button key={dv.device} onClick={()=>setDevice(dv.device)} style={{
                  display:'flex', alignItems:'center', gap:10, padding:'12px 18px', borderRadius:12, cursor:'pointer', fontFamily:'inherit',
                  border:`1.5px solid ${device===dv.device?t.accent:t.border}`,
                  background:device===dv.device?t.accentBg:t.bg,
                }}>
                  <span style={{ fontSize:20 }}>{DEVICE_ICONS[dv.device]||'🌐'}</span>
                  <div style={{ textAlign:'left' }}>
                    <div style={{ fontSize:16, fontWeight:800, color:t.text }}>{Number(dv.unique_visitors).toLocaleString()}</div>
                    <div style={{ fontSize:11.5, color:t.textMuted, fontWeight:600 }}>{dv.device}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Latest 20 visitors */}
          <div style={card}>
            <span style={sectionLabel}>Latest Visitors</span>
            {data.latest_visitors.length===0 ? (
              <div style={{ textAlign:'center', padding:'24px 0', color:t.textFaint, fontSize:13 }}>No visitors recorded yet</div>
            ) : (
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', minWidth:640 }}>
                  <thead>
                    <tr style={{ borderBottom:`1px solid ${t.border}` }}>
                      {['Country','IP Address','Device','Browser','Page Visited','When'].map(h=>(
                        <th key={h} style={{ textAlign:'left', padding:'8px 10px', fontSize:11.5, fontWeight:700, color:t.textMuted, textTransform:'uppercase', letterSpacing:'0.02em' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.latest_visitors.map((v,i)=>(
                      <tr key={i} style={{ borderBottom:`1px solid ${t.border}` }}>
                        <td style={{ padding:'10px', fontSize:13, color:t.text, whiteSpace:'nowrap' }}>{countryFlag(v.country_code)} {v.country||'Unknown'}</td>
                        <td style={{ padding:'10px', fontSize:12.5, color:t.textMuted, fontFamily:'monospace' }}>{v.ip||'-'}</td>
                        <td style={{ padding:'10px', fontSize:13, color:t.text }}>{DEVICE_ICONS[v.device]||''} {v.device||'-'}</td>
                        <td style={{ padding:'10px', fontSize:13, color:t.textMuted }}>{v.browser||'-'}</td>
                        <td style={{ padding:'10px', fontSize:12.5, color:t.accent, maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={v.path}>{v.path||'-'}</td>
                        <td style={{ padding:'10px', fontSize:12.5, color:t.textFaint, whiteSpace:'nowrap' }}>{timeAgo(v.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

// ─── USERS SECTION (upgraded with Edit modal) ─────────────────────────────────
const UsersSection = ({ t }) => {
  const [users,        setUsers]        = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState('');
  const [search,       setSearch]       = useState('');
  const [filterPlan,   setFilterPlan]   = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [editUser,     setEditUser]     = useState(null);
  const [selected,     setSelected]     = useState(new Set());
  const [bulkBusy,     setBulkBusy]     = useState(null);

  const load = useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/admin/users`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load users');
      const data = await res.json();
      setUsers(data.users||data);
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  // Real account status: an expiry-aware derivation, not a DB column that
  // doesn't exist. A user's raw subscription_plan never expires on its own,
  // so "active" vs "expired" has to be computed from subscription_expires.
  const deriveStatus = (u) => {
    if (u.is_suspended) return 'suspended';
    const effective = getEffectivePlan(u.subscription_plan, u.subscription_expires);
    if (effective === 'trial') return 'trial';
    if (effective === 'free') return (u.subscription_plan && u.subscription_plan !== 'trial') ? 'expired' : 'inactive';
    return 'active'; // basic/pro/elite, currently within subscription_expires
  };

  const filtered = useMemo(()=>(users||[]).filter(u=>{
    const name   = (u.full_name||u.name||'').toLowerCase();
    const email  = (u.email||'').toLowerCase();
    const plan   = (u.subscription_plan||'').toLowerCase();
    const status = deriveStatus(u);
    return (name.includes(search.toLowerCase())||email.includes(search.toLowerCase())) &&
      (filterPlan==='all'||plan===filterPlan) && (filterStatus==='all'||status===filterStatus);
  }),[users,search,filterPlan,filterStatus]);

  // Selection is cleared whenever the visible set changes (search/filter),
  // so a stale checkbox never silently points at a row that's scrolled out
  // of the current view.
  useEffect(()=>{ setSelected(new Set()); },[search,filterPlan,filterStatus]);

  const toggleOne=(id)=>setSelected(prev=>{
    const next=new Set(prev);
    next.has(id)?next.delete(id):next.add(id);
    return next;
  });
  const allVisibleSelected = filtered.length>0 && filtered.every(u=>selected.has(u.id));
  const someVisibleSelected = filtered.some(u=>selected.has(u.id));
  const toggleAllVisible=()=>setSelected(prev=>{
    if (allVisibleSelected) {
      const next=new Set(prev);
      filtered.forEach(u=>next.delete(u.id));
      return next;
    }
    const next=new Set(prev);
    filtered.forEach(u=>next.add(u.id));
    return next;
  });

  const runBulkAction=async(action)=>{
    const ids=[...selected];
    if (!ids.length) return;
    if (action==='suspend' && !window.confirm(`Suspend ${ids.length} user${ids.length!==1?'s':''}?\n\nThey will immediately lose access to their account until unsuspended.`)) return;
    setBulkBusy(action);
    try {
      const res=await fetch(`${API}/admin/users/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids,action})});
      const data=await res.json();
      if (!res.ok) throw new Error(data.message||'Bulk action failed');
      setUsers(prev=>prev.map(u=>ids.includes(u.id)?{...u,is_suspended:action==='suspend'}:u));
      setSelected(new Set());
    } catch(e){ alert(e.message); }
    finally{ setBulkBusy(null); }
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'flex', gap:12, marginBottom:20, flexWrap:'wrap' }}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Search by name or email..."
          style={{ flex:1, minWidth:200, padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:14, outline:'none', fontFamily:'Inter,sans-serif' }} />
        {[['Plan',['all','elite','pro','basic','trial'],setFilterPlan],['Status',['all','active','trial','expired','inactive'],setFilterStatus]].map(([label,opts,setter])=>(
          <select key={label} onChange={e=>setter(e.target.value)} style={{ padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:14, outline:'none', cursor:'pointer' }}>
            {opts.map(o=><option key={o} value={o}>{label}: {o.charAt(0).toUpperCase()+o.slice(1)}</option>)}
          </select>
        ))}
        <div style={{ padding:'10px 16px', borderRadius:10, background:t.accentBg, border:`1px solid ${t.accent}`, color:t.accent, fontSize:13, fontWeight:700 }}>{filtered.length} users</div>
      </div>

      <BulkActionBar
        t={t}
        count={selected.size}
        busy={bulkBusy}
        onClear={()=>setSelected(new Set())}
        actions={[
          { key:'unsuspend', icon:'✅', label:'Unsuspend', busyLabel:'Unsuspending…', onClick:()=>runBulkAction('unsuspend') },
          { key:'suspend',   icon:'⛔', label:'Suspend',   busyLabel:'Suspending…',   onClick:()=>runBulkAction('suspend'), tone:'danger' },
        ]}
      />

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead>
              <tr style={{ borderBottom:`1px solid ${t.border}` }}>
                <th style={{ padding:'12px 16px', width:1 }}>
                  <PremiumCheckbox t={t} checked={allVisibleSelected} indeterminate={someVisibleSelected} onChange={toggleAllVisible} />
                </th>
                {['Name','Email','WhatsApp','Plan','Status','Joined','Credits','Actions'].map(h=>(
                  <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:t.textMuted, whiteSpace:'nowrap', textTransform:'uppercase', letterSpacing:0.5 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length===0 ? <tr><td colSpan={9} style={{ padding:32, textAlign:'center', color:t.textMuted }}>No users found</td></tr>
              : filtered.map((u,i)=>(
                <tr key={u.id} onClick={()=>toggleOne(u.id)} style={{ borderBottom:`1px solid ${t.border}`, background:selected.has(u.id)?t.accentBg:(i%2===0?'transparent':`${t.bg}66`), cursor:'pointer', transition:'background 0.12s' }}>
                  <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                    <PremiumCheckbox t={t} checked={selected.has(u.id)} onChange={()=>toggleOne(u.id)} />
                  </td>
                  <td style={{ padding:'12px 16px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <div style={{ width:32, height:32, borderRadius:'50%', background:t.accentBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, color:t.accent, flexShrink:0 }}>
                        {(u.full_name||u.name||'U').charAt(0)}
                      </div>
                      <span style={{ fontSize:13, fontWeight:600, color:t.text }}>{u.full_name||u.name}</span>
                    </div>
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:13, color:t.textMuted }}>{u.email}</td>
                  <td style={{ padding:'12px 16px', fontSize:13, color:t.textMuted }}>{u.whatsapp_number||u.whatsapp||'-'}</td>
                  <td style={{ padding:'12px 16px' }}><PlanBadge plan={getEffectivePlan(u.subscription_plan,u.subscription_expires)} t={t} /></td>
                  <td style={{ padding:'12px 16px' }}><StatusDot status={deriveStatus(u)} t={t} /></td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{fmtDate(u.created_at)}</td>
                  <td style={{ padding:'12px 16px', fontSize:13, fontWeight:600, color:t.success }}>{fmt(u.credits||0)}</td>
                  <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                    <button onClick={()=>setEditUser(u)}
                      style={{ padding:'5px 14px', borderRadius:8, border:'none', background:t.accent, color:'#fff', cursor:'pointer', fontSize:12, fontWeight:700 }}>
                      ✏️ Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <UserEditModal user={editUser} onClose={()=>setEditUser(null)} onSaved={load} t={t} />
    </div>
  );
};

// ─── INFLUENCERS SECTION (compact table + View modal) ─────────────────────────
const InfluencersSection = ({ t }) => {
  const [influencers,   setInfluencers]   = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState('');
  const [viewInfluencer,setViewInfluencer]= useState(null);
  const [search,        setSearch]        = useState('');
  const [selected,      setSelected]      = useState(new Set());
  const [bulkBusy,      setBulkBusy]      = useState(null);

  const load = useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/admin/influencers`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load influencers');
      const data = await res.json();
      setInfluencers(data.influencers||data);
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  const handleSaveCommission = async (id, pct, discountPct) => {
    const res = await fetch(`${API}/admin/influencers/${id}/commission`,{
      method:'PUT', headers:authHeaders(), body:JSON.stringify({commission_pct:pct, discount_pct:discountPct}),
    });
    if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
    setInfluencers(prev=>prev.map(inf=>inf.id===id?{...inf,commission_rate:pct,discount_pct:discountPct}:inf));
  };

  const handleAddBonus = async (id, amount, note) => {
    const res = await fetch(`${API}/admin/influencers/${id}/bonus`,{
      method:'POST', headers:authHeaders(), body:JSON.stringify({amount,note}),
    });
    if (!res.ok) { const d=await res.json(); throw new Error(d.message||'Failed'); }
  };

  const filtered = useMemo(()=>(influencers||[]).filter(inf=>{
    const name   = (inf.user?.name||inf.full_name||inf.handle||'').toLowerCase();
    const handle = (inf.handle||'').toLowerCase();
    return name.includes(search.toLowerCase())||handle.includes(search.toLowerCase());
  }),[influencers,search]);

  useEffect(()=>{ setSelected(new Set()); },[search]);

  const toggleOne=(id)=>setSelected(prev=>{
    const next=new Set(prev);
    next.has(id)?next.delete(id):next.add(id);
    return next;
  });
  const allVisibleSelected = filtered.length>0 && filtered.every(inf=>selected.has(inf.id));
  const someVisibleSelected = filtered.some(inf=>selected.has(inf.id));
  const toggleAllVisible=()=>setSelected(prev=>{
    if (allVisibleSelected) {
      const next=new Set(prev);
      filtered.forEach(inf=>next.delete(inf.id));
      return next;
    }
    const next=new Set(prev);
    filtered.forEach(inf=>next.add(inf.id));
    return next;
  });

  const runBulkAction=async(action)=>{
    const ids=[...selected];
    if (!ids.length) return;
    if (action==='suspend' && !window.confirm(`Suspend ${ids.length} influencer${ids.length!==1?'s':''}?\n\nTheir coupon codes and referral links will stop earning commission until reactivated.`)) return;
    setBulkBusy(action);
    try {
      const res=await fetch(`${API}/admin/influencers/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids,action})});
      const data=await res.json();
      if (!res.ok) throw new Error(data.message||'Bulk action failed');
      setInfluencers(prev=>prev.map(inf=>ids.includes(inf.id)?{...inf,status:action==='activate'?'active':'suspended'}:inf));
      setSelected(new Set());
    } catch(e){ alert(e.message); }
    finally{ setBulkBusy(null); }
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  const totalEarnings  = influencers.reduce((a,i)=>a+Number(i.total_earnings||0),0);
  const totalReferrals = influencers.reduce((a,i)=>a+Number(i.total_referrals||0),0);

  return (
    <div style={{ padding:28 }}>
      {/* Summary cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', gap:16, marginBottom:24 }}>
        <StatCard label="Total Influencers" value={influencers.length} sub={`${influencers.filter(i=>i.status==='active').length} active`} icon="⭐" color={t.gold} t={t} />
        <StatCard label="Total Referrals"   value={totalReferrals}    sub="All time"                                                       icon="🔗" t={t} />
        <StatCard label="Total Commissions" value={fmtShort(totalEarnings)} sub="All time"                                                 icon="💰" color={t.success} t={t} />
      </div>

      {/* Search */}
      <div style={{ display:'flex', gap:12, marginBottom:16 }}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Search by name or handle..."
          style={{ flex:1, padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:14, outline:'none', fontFamily:'Inter,sans-serif' }} />
        <div style={{ padding:'10px 16px', borderRadius:10, background:t.accentBg, border:`1px solid ${t.accent}`, color:t.accent, fontSize:13, fontWeight:700 }}>{filtered.length} influencers</div>
      </div>

      <BulkActionBar
        t={t}
        count={selected.size}
        busy={bulkBusy}
        onClear={()=>setSelected(new Set())}
        actions={[
          { key:'activate', icon:'✅', label:'Activate', busyLabel:'Activating…', onClick:()=>runBulkAction('activate') },
          { key:'suspend',  icon:'⛔', label:'Suspend',  busyLabel:'Suspending…', onClick:()=>runBulkAction('suspend'), tone:'danger' },
        ]}
      />

      {/* Compact table */}
      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead>
              <tr style={{ borderBottom:`1px solid ${t.border}` }}>
                <th style={{ padding:'12px 16px', width:1 }}>
                  <PremiumCheckbox t={t} checked={allVisibleSelected} indeterminate={someVisibleSelected} onChange={toggleAllVisible} />
                </th>
                {['Influencer','Platform','Coupon Code','Commission','Referrals','Active Subs','Earnings','Status','Actions'].map(h=>(
                  <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:t.textMuted, whiteSpace:'nowrap', textTransform:'uppercase', letterSpacing:0.5 }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length===0 ? <tr><td colSpan={10} style={{ padding:32, textAlign:'center', color:t.textMuted }}>No influencers found</td></tr>
              : filtered.map((inf,i)=>{
                const name = inf.user?.name||inf.full_name||inf.handle||'-';
                return (
                  <tr key={inf.id} onClick={()=>toggleOne(inf.id)} style={{ borderBottom:`1px solid ${t.border}`, background:selected.has(inf.id)?t.accentBg:(i%2===0?'transparent':`${t.bg}66`), cursor:'pointer', transition:'background 0.12s' }}>
                    <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                      <PremiumCheckbox t={t} checked={selected.has(inf.id)} onChange={()=>toggleOne(inf.id)} />
                    </td>
                    <td style={{ padding:'12px 16px' }}>
                      <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <div style={{ width:34, height:34, borderRadius:'50%', background:t.goldBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:800, color:t.gold, flexShrink:0 }}>
                          {name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontSize:13, fontWeight:700, color:t.text }}>{name}</div>
                          <div style={{ fontSize:11, color:t.textMuted }}>{inf.handle}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{inf.platform||'-'}</td>
                    <td style={{ padding:'12px 16px' }}>
                      {inf.coupon_code
                        ? <span style={{ fontFamily:'monospace', fontSize:12, fontWeight:700, color:t.accent, background:t.accentBg, padding:'2px 8px', borderRadius:6 }}>{inf.coupon_code}</span>
                        : <span style={{ fontSize:12, color:t.textFaint }}>Not set</span>}
                    </td>
                    <td style={{ padding:'12px 16px', fontSize:14, fontWeight:800, color:t.gold }}>{inf.commission_rate||0}%</td>
                    <td style={{ padding:'12px 16px', fontSize:13, color:t.text, textAlign:'center' }}>{inf.total_referrals||0}</td>
                    <td style={{ padding:'12px 16px', fontSize:13, fontWeight:700, color:t.success, textAlign:'center' }}>{inf.active_referrals||0}</td>
                    <td style={{ padding:'12px 16px', fontSize:13, fontWeight:700, color:t.accent }}>{fmtShort(inf.total_earnings||0)}</td>
                    <td style={{ padding:'12px 16px' }}><StatusDot status={inf.status||'active'} t={t} /></td>
                    <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                      <button onClick={()=>setViewInfluencer(inf)}
                        style={{ padding:'5px 14px', borderRadius:8, border:'none', background:t.gold, color:'#000', cursor:'pointer', fontSize:12, fontWeight:700 }}>
                        👁 View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <InfluencerViewModal
        influencer={viewInfluencer}
        onClose={()=>setViewInfluencer(null)}
        onSaveCommission={handleSaveCommission}
        onAddBonus={handleAddBonus}
        onRevoke={load}
        t={t}
      />
    </div>
  );
};

// ─── APPLICATIONS SECTION ─────────────────────────────────────────────────────
const ApplicationsSection = ({ t }) => {
  const [applications,setApplications]=useState([]);
  const [loading,     setLoading]     =useState(true);
  const [error,       setError]       =useState('');
  const [reviewing,   setReviewing]   =useState(null);
  const [decided,     setDecided]     =useState({});
  const [saving,      setSaving]      =useState(false);
  const load=useCallback(async(silent)=>{
    if(!silent){ setLoading(true); setError(''); }
    try {
      const res=await fetch(`${API}/admin/influencer-applications`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load applications');
      const data=await res.json();
      setApplications(data.applications||data);
    } catch(e){ if(!silent) setError(e.message); }
    finally{ if(!silent) setLoading(false); }
  },[]);
  useEffect(()=>{
    load();
    const id=setInterval(()=>load(true),45000);
    return ()=>clearInterval(id);
  },[load]);
  const handleApprove=async(userId,commission,discountPct)=>{
    setSaving(true);
    try {
      const res=await fetch(`${API}/admin/influencer-applications/${userId}/approve`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({commission_pct:commission, discount_pct:discountPct})});
      if (!res.ok) { const d=await res.json().catch(()=>({})); throw new Error(d.message || `Failed to approve (${res.status})`); }
      setDecided(p=>({...p,[userId]:'approved'}));
      window.dispatchEvent(new Event('vr-admin-refresh-badges'));
      return true;
    } catch(e){ alert(e.message); return false; }
    finally{ setSaving(false); }
  };
  const handleReject=async(userId)=>{
    setSaving(true);
    try {
      const res=await fetch(`${API}/admin/influencer-applications/${userId}/reject`,{method:'PUT',headers:authHeaders()});
      if (!res.ok) { const d=await res.json().catch(()=>({})); throw new Error(d.message || `Failed to reject (${res.status})`); }
      setDecided(p=>({...p,[userId]:'rejected'}));
      window.dispatchEvent(new Event('vr-admin-refresh-badges'));
      return true;
    } catch(e){ alert(e.message); return false; }
    finally{ setSaving(false); }
  };
  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;
  const pending=applications.filter(a=>!decided[a.user_id||a.id]);
  const done=applications.filter(a=>decided[a.user_id||a.id]);
  return (
    <div style={{ padding:28 }}>
      {pending.length===0 ? (
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:48, textAlign:'center' }}>
          <div style={{ fontSize:48, marginBottom:12 }}>✅</div>
          <div style={{ fontSize:16, fontWeight:700, color:t.text, marginBottom:6 }}>All caught up!</div>
          <div style={{ fontSize:13, color:t.textMuted }}>No pending influencer applications.</div>
        </div>
      ) : (
        <>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:20 }}>
            <div style={{ fontSize:15, fontWeight:700, color:t.text }}>Pending Applications</div>
            <span style={{ background:t.dangerBg, color:t.danger, border:`1px solid ${t.danger}`, borderRadius:10, fontSize:12, fontWeight:700, padding:'2px 8px' }}>{pending.length}</span>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            {pending.map(app=>(
              <div key={app.id} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, flexWrap:'wrap' }}>
                  <div style={{ display:'flex', gap:14, alignItems:'center' }}>
                    <div style={{ width:48, height:48, borderRadius:'50%', background:t.purpleBg, display:'flex', alignItems:'center', justifyContent:'center', fontSize:18, fontWeight:800, color:t.purple, flexShrink:0 }}>
                      {(app.full_name||app.name||'A').charAt(0)}
                    </div>
                    <div>
                      <div style={{ fontSize:15, fontWeight:700, color:t.text }}>{app.full_name||app.name}</div>
                      <div style={{ fontSize:13, color:t.textMuted }}>{app.email} · {app.inf_whatsapp||app.whatsapp_number||app.whatsapp}</div>
                      <div style={{ fontSize:12, color:t.textFaint }}>{app.inf_handle||app.handle} on {app.inf_platform||app.platform} · Applied {fmtDate(app.inf_applied_at||app.created_at)}</div>
                    </div>
                  </div>
                  <button onClick={()=>setReviewing(app)} style={{ padding:'9px 20px', borderRadius:10, border:'none', background:t.accent, color:'#fff', cursor:'pointer', fontSize:13, fontWeight:700 }}>Review →</button>
                </div>
                {(app.inf_community_desc||app.description) && (
                  <div style={{ marginTop:14, padding:'12px 14px', background:t.bg, border:`1px solid ${t.border}`, borderRadius:10 }}>
                    <div style={{ fontSize:12, color:t.textMuted, marginBottom:4 }}>Their message:</div>
                    <div style={{ fontSize:13, color:t.text, lineHeight:1.6 }}>{app.inf_community_desc||app.description}</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      {done.length>0 && (
        <div style={{ marginTop:28 }}>
          <div style={{ fontSize:13, fontWeight:700, color:t.textMuted, marginBottom:12, textTransform:'uppercase', letterSpacing:1 }}>Reviewed Today</div>
          {done.map(app=>(
            <div key={app.id} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:12, padding:14, marginBottom:8, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
              <span style={{ fontSize:13, color:t.textMuted }}>{app.full_name||app.name}</span>
              <StatusDot status={decided[app.user_id||app.id]} t={t} />
            </div>
          ))}
        </div>
      )}
      <ApproveModal application={reviewing} onClose={()=>setReviewing(null)} onApprove={handleApprove} onReject={handleReject} t={t} saving={saving} />
    </div>
  );
};

// ─── WITHDRAWALS SECTION ──────────────────────────────────────────────────────
const WithdrawalsSection = ({ t }) => {
  const [withdrawals,setWithdrawals]=useState([]);
  const [loading,    setLoading]    =useState(true);
  const [error,      setError]      =useState('');
  const [paying,     setPaying]     =useState(null);
  const [saving,     setSaving]     =useState(false);
  const [tab,        setTab]        =useState('pending');
  const load=useCallback(async(silent)=>{
    if(!silent){ setLoading(true); setError(''); }
    try {
      const res=await fetch(`${API}/admin/withdrawals`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load withdrawals');
      const data=await res.json();
      setWithdrawals(data.withdrawals||data);
    } catch(e){ if(!silent) setError(e.message); }
    finally{ if(!silent) setLoading(false); }
  },[]);
  useEffect(()=>{
    load();
    const id=setInterval(()=>load(true),45000);
    return ()=>clearInterval(id);
  },[load]);
  const handleConfirmPaid=async(id,reference)=>{
    setSaving(true);
    try {
      const res=await fetch(`${API}/admin/withdrawals/${id}/mark-paid`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({reference})});
      if (!res.ok) throw new Error('Failed to mark as paid');
      setWithdrawals(prev=>prev.map(w=>w.id===id?{...w,status:'paid',flw_reference:reference,paid_at:new Date().toISOString()}:w));
      setPaying(null);
    } catch(e){ alert(e.message); }
    finally{ setSaving(false); }
  };
  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;
  const filtered=withdrawals.filter(w=>tab==='all'||w.status===tab);
  const pendingTotal=withdrawals.filter(w=>w.status==='pending').reduce((a,w)=>a+Number(w.amount||0),0);
  return (
    <div style={{ padding:28 }}>
      <div style={{ background:t.goldBg, border:`1px solid ${t.gold}`, borderRadius:12, padding:'14px 18px', marginBottom:20 }}>
        <div style={{ color:t.gold, fontWeight:700, fontSize:14, marginBottom:4 }}>📅 Monthly Payout Reminder</div>
        <div style={{ color:t.textMuted, fontSize:13 }}>Withdrawals are paid manually on the <strong style={{ color:t.text }}>1st of each month</strong>. Open Flutterwave, send each amount, enter the reference, then click "Mark as Paid".</div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))', gap:12, marginBottom:24 }}>
        <StatCard label="Pending Requests" value={withdrawals.filter(w=>w.status==='pending').length} sub={fmt(pendingTotal)+' total'} icon="⏳" color={t.danger}  t={t} />
        <StatCard label="Paid This Month"  value={withdrawals.filter(w=>w.status==='paid').length}    sub="Processed"                 icon="✅" color={t.success} t={t} />
        <StatCard label="Pending Amount"   value={fmtShort(pendingTotal)}                             sub="To be paid"                icon="💰" color={t.gold}    t={t} />
      </div>
      <div style={{ display:'flex', gap:4, marginBottom:16, background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:12, padding:4, width:'fit-content' }}>
        {['pending','paid','all'].map(tb=>(
          <button key={tb} onClick={()=>setTab(tb)} style={{ padding:'8px 18px', borderRadius:9, border:'none', cursor:'pointer', fontSize:13, fontWeight:600, background:tab===tb?t.accent:'none', color:tab===tb?'#fff':t.textMuted, transition:'all 0.15s' }}>
            {tb.charAt(0).toUpperCase()+tb.slice(1)}
            {tb==='pending'&&<span style={{ marginLeft:6, background:t.danger, color:'#fff', borderRadius:8, fontSize:11, padding:'1px 5px', fontWeight:700 }}>{withdrawals.filter(w=>w.status==='pending').length}</span>}
          </button>
        ))}
      </div>
      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead><tr style={{ borderBottom:`1px solid ${t.border}` }}>
              {['Influencer','Amount','Account','Requested','Status','Reference','Action'].map(h=>(
                <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:t.textMuted, whiteSpace:'nowrap', textTransform:'uppercase', letterSpacing:0.5 }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {filtered.length===0 ? <tr><td colSpan={7} style={{ padding:32, textAlign:'center', color:t.textMuted }}>No withdrawals found</td></tr>
              : filtered.map((w,i)=>(
                <tr key={w.id} style={{ borderBottom:`1px solid ${t.border}`, background:i%2===0?'transparent':`${t.bg}66` }}>
                  <td style={{ padding:'12px 16px', fontSize:13, fontWeight:600, color:t.text }}>{w.influencer_name||w.influencer}</td>
                  <td style={{ padding:'12px 16px', fontSize:14, fontWeight:800, color:t.gold }}>{fmt(w.amount)}</td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{w.bank_name}, {w.account_number}</td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{fmtDate(w.created_at)}</td>
                  <td style={{ padding:'12px 16px' }}><StatusDot status={w.status} t={t} /></td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:w.flw_reference?t.success:t.textFaint, fontFamily:'monospace' }}>{w.flw_reference||w.reference||'-'}</td>
                  <td style={{ padding:'12px 16px' }}>
                    {w.status==='pending'
                      ? <button onClick={()=>setPaying(w)} style={{ padding:'6px 14px', borderRadius:8, border:'none', background:t.success, color:'#fff', cursor:'pointer', fontSize:12, fontWeight:700 }}>Mark as Paid</button>
                      : <span style={{ fontSize:12, color:t.textFaint }}>Paid {fmtDate(w.paid_at)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <MarkPaidModal withdrawal={paying} onClose={()=>setPaying(null)} onConfirm={handleConfirmPaid} t={t} saving={saving} />
    </div>
  );
};

// ─── SCAM REPORTS SECTION ─────────────────────────────────────────────────────
// ─── JOB LEADS (JSearch review queue) ─────────────────────────────────────────
// Links extracted by the International Remote (JSearch) fetcher - never
// touches the jobs table. Admin clicks through each link, verifies the
// company/role is real, then uses the Post Jobs (batch importer) screenshot
// flow to actually publish it. Dismiss just removes a lead from view - it
// won't come back on its own since the fetcher upserts by unique apply_link.
// Auto-extraction (the "Publish" button) is supported for leads whose apply
// link is on one of these domains - each has a real public API/structured-
// data source, matching backend/jobs/shared/leadExtractors.js.
const PUBLISH_SUPPORTED_DOMAINS = ['remote.com', 'realworkfromanywhere.com', 'jobs.ashbyhq.com', 'job-boards.greenhouse.io', 'boards.greenhouse.io', 'japan-dev.com', 'opentrain.ai'];
const APPLYTOJOB_RE = /^https?:\/\/([^./]+)\.applytojob\.com\//i;
const supportsAutoPublish = (applyLink) => {
  try {
    const host = new URL(applyLink).hostname.replace(/^www\./, '').toLowerCase();
    return PUBLISH_SUPPORTED_DOMAINS.includes(host) || APPLYTOJOB_RE.test(applyLink);
  } catch { return false; }
};

// Domains where "apply" doesn't reliably reach the employer directly -
// prompt for a confirmed destination link instead of trusting the lead's
// own URL by default. Verified live: japan-dev.com has no visible external
// apply link, opentrain.ai's "Apply" redirects back to another opentrain.ai
// page. Ashby/Greenhouse/applytojob.com ARE the employer's own chosen ATS,
// not gated.
const GATED_PUBLISH_DOMAINS = ['remote.com', 'realworkfromanywhere.com', 'japan-dev.com', 'opentrain.ai'];
const isGatedPublishSource = (applyLink) => {
  try {
    return GATED_PUBLISH_DOMAINS.includes(new URL(applyLink).hostname.replace(/^www\./, '').toLowerCase());
  } catch { return false; }
};

const JobLeadsSection = ({ t }) => {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState({});
  const [tab, setTab] = useState('pending');
  const [selected, setSelected] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(null);
  const [clearingAll, setClearingAll] = useState(false);
  const [blockedDomainMsg, setBlockedDomainMsg] = useState(null);

  const load = useCallback(async (silent) => {
    if (!silent) { setLoading(true); setError(''); }
    try {
      const res = await fetch(`${API}/admin/job-leads?status=${tab}`, { headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to load job leads');
      const data = await res.json();
      setLeads(data.leads || []);
    } catch (e) { if (!silent) setError(e.message); }
    finally { if (!silent) setLoading(false); }
  }, [tab]);

  useEffect(() => {
    load();
    setSelected(new Set()); // clear selection whenever the tab changes
    const id = setInterval(() => load(true), 45000);
    return () => clearInterval(id);
  }, [load]);

  const toggleSelected = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () => {
    setSelected(prev => prev.size === leads.length ? new Set() : new Set(leads.map(l => l.id)));
  };

  const selectedLeads = leads.filter(l => selected.has(l.id));
  // Publish is a bulk option only when EVERY selected lead supports it - a
  // mixed selection (some Remote.com, some not) hides it rather than
  // silently skipping the ones that don't qualify.
  // Bulk publish skips the per-lead confirmation prompt and uses each lead's
  // own URL as the apply link - only safe for sources that aren't gated
  // (Ashby/Greenhouse/applytojob.com). Gated sources (remote.com, japan-dev,
  // opentrain) need the single-item Publish button so each one's real
  // destination gets confirmed individually.
  // "Publishable" = every lead that shows a 🚀 Publish button at all (i.e.
  // supportsAutoPublish), matching exactly what the per-row button checks -
  // gated sources (remote.com/japan-dev/opentrain) still have a Publish
  // button, they just default to the lead's own page as the apply link
  // instead of prompting per-item for a confirmed one during a bulk run.
  const canBulkPublish = selectedLeads.length > 0 && selectedLeads.every(l => supportsAutoPublish(l.apply_link));

  // One-click shortcut: select every currently-listed lead that has a
  // Publish button so an admin doesn't have to hand-pick checkboxes one at a
  // time before bulk-publishing/dismissing/marking imported.
  const publishableLeads = leads.filter(l => supportsAutoPublish(l.apply_link));
  const selectAllPublishable = () => setSelected(new Set(publishableLeads.map(l => l.id)));

  const bulkAct = async (action) => {
    const ids = [...selected];
    if (!ids.length) return;
    setBulkBusy(action);
    try {
      const results = await Promise.allSettled(ids.map(id =>
        fetch(`${API}/admin/job-leads/${id}/${action}`, { method: 'PUT', headers: authHeaders() })
      ));
      const failed = results.filter(r => r.status === 'rejected' || !r.value.ok).length;
      // Same domain-blocking side effect as the single-item dismiss above -
      // collect however many distinct domains got newly blocked across this
      // whole batch and surface them together, same reasoning: this
      // shouldn't happen silently.
      if (action === 'dismiss') {
        const blockedDomains = new Set();
        for (const r of results) {
          if (r.status !== 'fulfilled' || !r.value.ok) continue;
          // eslint-disable-next-line no-await-in-loop
          const data = await r.value.json().catch(() => null);
          if (data?.blockedDomain) blockedDomains.add(data.blockedDomain);
        }
        if (blockedDomains.size) {
          setBlockedDomainMsg(`🚫 ${[...blockedDomains].join(', ')} blocked - won't surface as leads again.`);
          setTimeout(() => setBlockedDomainMsg(null), 6000);
        }
      }
      setLeads(prev => prev.filter(l => !selected.has(l.id)));
      setSelected(new Set());
      if (failed) alert(`${failed} of ${ids.length} failed to ${action}.`);
    } catch (e) { alert(e.message); }
    finally { setBulkBusy(null); }
  };

  // Bulk publish uses each lead's own Remote.com URL as-is (no per-job
  // confirmed override) - reviewing and confirming each one's real apply
  // link individually is what the single-item Publish button is for.
  const bulkPublish = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    const gatedCount = selectedLeads.filter(l => isGatedPublishSource(l.apply_link)).length;
    const warn = gatedCount
      ? ` ${gatedCount} of these are from a source that doesn't reliably link straight to the employer (Remote.com/Japan Dev/OpenTrain) - those will publish using their own listing page as the apply link with no per-item confirmation.`
      : '';
    if (!window.confirm(`Publish ${ids.length} lead(s) using each one's own page as the apply link (no individual confirmation)?${warn} Use this only if you've already spot-checked them.`)) return;
    setBulkBusy('publish');
    try {
      const results = await Promise.allSettled(ids.map(async id => {
        const r = await fetch(`${API}/admin/job-leads/${id}/publish`, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
        const data = await r.json().catch(() => ({}));
        return { ok: r.ok, alreadyExists: !!data.alreadyExists };
      }));
      const failed   = results.filter(r => r.status === 'rejected' || !r.value.ok).length;
      const skipped  = results.filter(r => r.status === 'fulfilled' && r.value.alreadyExists).length;
      const published = ids.length - failed - skipped;
      setLeads(prev => prev.filter(l => !selected.has(l.id)));
      setSelected(new Set());
      alert(`${published} published, ${skipped} skipped (already existed), ${failed} failed.`);
    } catch (e) { alert(e.message); }
    finally { setBulkBusy(null); }
  };

  // Permanently deletes the selected leads (dismissed/imported history only
  // - the pending queue uses dismiss/mark-imported/publish instead).
  const bulkDelete = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    if (!window.confirm(`Permanently delete ${ids.length} selected ${tab} lead(s)? This can't be undone.`)) return;
    setBulkBusy('delete');
    try {
      const res = await fetch(`${API}/admin/job-leads/bulk`, {
        method: 'DELETE', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message || 'Failed to delete leads'); }
      setLeads(prev => prev.filter(l => !selected.has(l.id)));
      setSelected(new Set());
    } catch (e) { alert(e.message); }
    finally { setBulkBusy(null); }
  };

  // Wipes the ENTIRE history for the current tab (dismissed or imported),
  // not just the current page of results - clears server-side by status.
  const clearAllHistory = async () => {
    if (!window.confirm(`Permanently clear ALL ${tab} leads (${leads.length}+)? This removes the entire ${tab} history and can't be undone.`)) return;
    setClearingAll(true);
    try {
      const res = await fetch(`${API}/admin/job-leads/clear?status=${tab}`, { method: 'DELETE', headers: authHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to clear history');
      setLeads([]);
      setSelected(new Set());
      alert(data.message || 'History cleared');
    } catch (e) { alert(e.message); }
    finally { setClearingAll(false); }
  };

  const act = async (id, action) => {
    setBusy(p => ({ ...p, [id]: action }));
    try {
      const res = await fetch(`${API}/admin/job-leads/${id}/${action}`, { method: 'PUT', headers: authHeaders() });
      if (!res.ok) throw new Error(`Failed to ${action} lead`);
      // Dismissing a lead also blocks its whole domain going forward (see
      // backend/jobs/shared/leadDomainBlocklist.js) - surface that plainly
      // rather than letting it happen silently, so it's clear the domain is
      // now excluded from every future leads run, not just this one lead.
      if (action === 'dismiss') {
        const data = await res.json().catch(() => null);
        if (data?.blockedDomain) {
          setBlockedDomainMsg(`🚫 "${data.blockedDomain}" blocked - it won't surface as a lead again.`);
          setTimeout(() => setBlockedDomainMsg(null), 5000);
        }
      }
      setLeads(prev => prev.filter(l => l.id !== id));
    } catch (e) { alert(e.message); }
    finally { setBusy(p => ({ ...p, [id]: undefined })); }
  };

  // Auto-extracts title/description/salary/category from the lead's own
  // page (remote.com, Ashby, or Greenhouse). For remote.com specifically,
  // "Quick Apply"'s real destination is decided by client-side JS per
  // employer and can't be determined automatically - confirm where it
  // actually goes before publishing. Ashby/Greenhouse host the real
  // application directly, so their own URL is normally fine to leave as-is.
  const publish = async (lead) => {
    const confirmedLink = window.prompt(
      isGatedPublishSource(lead.apply_link)
        ? "Paste the confirmed final application link (where the real \"Apply\" click actually took you - e.g. a Lever/Greenhouse/company careers URL). This source doesn't reliably link straight to the employer, so please verify before publishing."
        : "Confirm or edit the application link for this job.",
      lead.apply_link
    );
    if (confirmedLink === null) return; // cancelled
    setBusy(p => ({ ...p, [lead.id]: 'publish' }));
    try {
      const res = await fetch(`${API}/admin/job-leads/${lead.id}/publish`, {
        method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ applyLink: confirmedLink.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to publish lead');
      alert(`${data.alreadyExists ? '⏭️' : '✅'} ${data.message}`);
      setLeads(prev => prev.filter(l => l.id !== lead.id));
    } catch (e) { alert(e.message); }
    finally { setBusy(p => ({ ...p, [lead.id]: undefined })); }
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  return (
    <div style={{ padding: 28 }}>
      <div style={{ background: t.accentBg, border: `1px solid ${t.accent}`, borderRadius: 12, padding: '14px 18px', marginBottom: 20 }}>
        <div style={{ color: t.accent, fontWeight: 700, fontSize: 14, marginBottom: 4 }}>🔗 Job Leads from JSearch</div>
        <div style={{ color: t.textMuted, fontSize: 13 }}>These are candidate links only, none of them are live on the site. Click a link and verify the company/role are real - for Remote.com leads specifically, also click through to confirm where "Quick Apply" actually goes (some hand off to the employer's real ATS, others stay in Remote.com's own gated form) - then use the 🚀 Publish button to auto-extract everything else. For other sources, publish manually via Post Jobs (screenshot importer). Dismiss anything not worth pursuing.</div>
      </div>

      {blockedDomainMsg && (
        <div style={{ background: t.dangerBg || '#fff5f5', border: `1px solid ${t.danger}`, borderRadius: 12, padding: '12px 18px', marginBottom: 20, color: t.danger, fontWeight: 600, fontSize: 13 }}>
          {blockedDomainMsg}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {[['pending','Pending'],['dismissed','Dismissed'],['imported','Imported']].map(([id,label]) => (
          <button key={id} onClick={() => setTab(id)} style={{
            padding: '8px 16px', borderRadius: 9, cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
            border: `1px solid ${tab === id ? t.accent : t.border}`,
            background: tab === id ? t.accentBg : 'none',
            color: tab === id ? t.accent : t.textMuted,
          }}>{label}</button>
        ))}
      </div>

      {leads.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
          background: selected.size ? t.accentBg : t.bgCard, border: `1px solid ${selected.size ? t.accent : t.border}`,
          borderRadius: 12, padding: '10px 16px', marginBottom: 16,
        }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 700, color: t.text, cursor: 'pointer' }}>
            <input type="checkbox" checked={selected.size === leads.length && leads.length > 0} onChange={toggleSelectAll} />
            {selected.size > 0 ? `${selected.size} selected` : 'Select all'}
          </label>
          {tab === 'pending' && publishableLeads.length > 0 && (
            <button onClick={selectAllPublishable} disabled={!!bulkBusy}
              title="Select every lead below that has a Publish button, then use Publish/Dismiss/Mark Imported above to act on all of them at once"
              style={{ padding: '7px 14px', borderRadius: 8, border: `1px solid ${t.accent}`, background: 'none', color: t.accent, cursor: bulkBusy ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
              🚀 Select All Publishable ({publishableLeads.length})
            </button>
          )}
          {selected.size > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {tab === 'pending' && (
                <>
                  <button onClick={() => bulkAct('dismiss')} disabled={!!bulkBusy}
                    style={{ padding: '7px 14px', borderRadius: 8, border: `1px solid ${t.border}`, background: 'none', color: t.textMuted, cursor: bulkBusy ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                    {bulkBusy === 'dismiss' ? 'Dismissing…' : `Dismiss (${selected.size})`}
                  </button>
                  {canBulkPublish && (
                    <button onClick={bulkPublish} disabled={!!bulkBusy}
                      style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: t.accent, color: '#fff', cursor: bulkBusy ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                      {bulkBusy === 'publish' ? 'Publishing…' : `🚀 Publish (${selected.size})`}
                    </button>
                  )}
                  <button onClick={() => bulkAct('mark-imported')} disabled={!!bulkBusy}
                    style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: t.success, color: '#fff', cursor: bulkBusy ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                    {bulkBusy === 'mark-imported' ? 'Saving…' : `✓ Mark Imported (${selected.size})`}
                  </button>
                </>
              )}
              {(tab === 'dismissed' || tab === 'imported') && (
                <button onClick={bulkDelete} disabled={!!bulkBusy}
                  style={{ padding: '7px 14px', borderRadius: 8, border: 'none', background: t.danger || '#e53e3e', color: '#fff', cursor: bulkBusy ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                  {bulkBusy === 'delete' ? 'Deleting…' : `🗑️ Delete (${selected.size})`}
                </button>
              )}
            </div>
          )}
          {(tab === 'dismissed' || tab === 'imported') && (
            <button onClick={clearAllHistory} disabled={clearingAll || !!bulkBusy}
              title={`Permanently delete every ${tab} lead, not just this page`}
              style={{ marginLeft: 'auto', padding: '7px 14px', borderRadius: 8, border: `1px solid ${t.danger || '#e53e3e'}`, background: 'none', color: t.danger || '#e53e3e', cursor: clearingAll ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
              {clearingAll ? 'Clearing…' : `🧹 Clear All ${tab === 'dismissed' ? 'Dismissed' : 'Imported'} History`}
            </button>
          )}
        </div>
      )}

      {leads.length === 0 ? (
        <div style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 16, padding: 48, textAlign: 'center', color: t.textMuted }}>
          {tab === 'pending' ? '✅ No pending leads right now.' : `No ${tab} leads.`}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {leads.map(l => (
            <div key={l.id} style={{ background: t.bgCard, border: `1px solid ${selected.has(l.id) ? t.accent : t.border}`, borderRadius: 14, padding: '18px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220, display: 'flex', gap: 12 }}>
                  <input type="checkbox" checked={selected.has(l.id)} onChange={() => toggleSelected(l.id)} style={{ marginTop: 3, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 4 }}>{l.title}</div>
                  <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 8 }}>{l.company || 'Unknown company'}</div>
                  <a href={l.apply_link} target="_blank" rel="noreferrer" style={{ fontSize: 12, fontWeight: 700, color: t.accent, textDecoration: 'none', wordBreak: 'break-all' }}>
                    {l.apply_link} ↗
                  </a>
                  <div style={{ fontSize: 11, color: t.textFaint, marginTop: 10 }}>
                    {l.publisher || 'Unknown source'} · "{l.search_query}" ({l.search_country}) · fetched {fmtDate(l.fetched_at)}
                  </div>
                  </div>
                </div>
                {tab === 'pending' && (
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
                    <button onClick={() => act(l.id, 'dismiss')} disabled={!!busy[l.id]}
                      style={{ padding: '8px 16px', borderRadius: 9, border: `1px solid ${t.border}`, background: 'none', color: t.textMuted, cursor: busy[l.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                      {busy[l.id] === 'dismiss' ? 'Dismissing…' : 'Dismiss'}
                    </button>
                    {supportsAutoPublish(l.apply_link) && (
                      <button onClick={() => publish(l)} disabled={!!busy[l.id]} title="Auto-extract title/description/salary/category from this page, using your confirmed application link"
                        style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: t.accent, color: '#fff', cursor: busy[l.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                        {busy[l.id] === 'publish' ? 'Publishing…' : '🚀 Publish'}
                      </button>
                    )}
                    <button onClick={() => act(l.id, 'mark-imported')} disabled={!!busy[l.id]}
                      style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: t.success, color: '#fff', cursor: busy[l.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                      {busy[l.id] === 'mark-imported' ? 'Saving…' : '✓ Mark Imported'}
                    </button>
                  </div>
                )}
                {(tab === 'dismissed' || tab === 'imported') && (
                  <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                    <button onClick={async () => {
                        if (!window.confirm('Permanently delete this lead?')) return;
                        setBusy(p => ({ ...p, [l.id]: 'delete' }));
                        try {
                          const res = await fetch(`${API}/admin/job-leads/${l.id}`, { method: 'DELETE', headers: authHeaders() });
                          if (!res.ok) throw new Error('Failed to delete lead');
                          setLeads(prev => prev.filter(x => x.id !== l.id));
                        } catch (e) { alert(e.message); }
                        finally { setBusy(p => ({ ...p, [l.id]: undefined })); }
                      }}
                      disabled={!!busy[l.id]}
                      style={{ padding: '8px 16px', borderRadius: 9, border: `1px solid ${t.danger || '#e53e3e'}`, background: 'none', color: t.danger || '#e53e3e', cursor: busy[l.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                      {busy[l.id] === 'delete' ? 'Deleting…' : '🗑️ Delete'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const ScamReportsSection = ({ t }) => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [busy,    setBusy]    = useState({});

  const load = useCallback(async (silent) => {
    if (!silent) { setLoading(true); setError(''); }
    try {
      const res = await fetch(`${API}/admin/scam-reports`, { headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to load scam reports');
      const data = await res.json();
      setReports(data.reports || []);
    } catch (e) { if (!silent) setError(e.message); }
    finally { if (!silent) setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    const id = setInterval(() => load(true), 45000);
    return () => clearInterval(id);
  }, [load]);

  const dismiss = async (id) => {
    setBusy(p => ({ ...p, [id]: 'dismiss' }));
    try {
      const res = await fetch(`${API}/admin/scam-reports/${id}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to dismiss report');
      setReports(prev => prev.filter(r => r.id !== id));
    } catch (e) { alert(e.message); }
    finally { setBusy(p => ({ ...p, [id]: undefined })); }
  };

  const unpublish = async (id) => {
    if (!window.confirm('This will take the reported job down immediately. Continue?')) return;
    setBusy(p => ({ ...p, [id]: 'unpublish' }));
    try {
      const res = await fetch(`${API}/admin/scam-reports/${id}/unpublish-job`, { method: 'PUT', headers: authHeaders() });
      if (!res.ok) throw new Error('Failed to unpublish job');
      setReports(prev => prev.filter(r => r.id !== id));
    } catch (e) { alert(e.message); }
    finally { setBusy(p => ({ ...p, [id]: undefined })); }
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  return (
    <div style={{ padding: 28 }}>
      <div style={{ background: t.dangerBg, border: `1px solid ${t.danger}`, borderRadius: 12, padding: '14px 18px', marginBottom: 20 }}>
        <div style={{ color: t.danger, fontWeight: 700, fontSize: 14, marginBottom: 4 }}>🚩 User-Reported Jobs</div>
        <div style={{ color: t.textMuted, fontSize: 13 }}>These jobs were flagged as suspicious by real users. Review each report, then either take the job down or dismiss the report if it checks out fine.</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 12, marginBottom: 24 }}>
        <StatCard label="Open Reports" value={reports.length} sub="Awaiting review" icon="🚩" color={t.danger} t={t} />
      </div>
      {reports.length === 0 ? (
        <div style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 16, padding: 48, textAlign: 'center', color: t.textMuted }}>
          ✅ No open scam reports. Nothing needs your review right now.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reports.map(r => (
            <div key={r.id} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 14, padding: '18px 20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{r.job?.title || 'Job removed'}</span>
                    {r.job?.status && <StatusDot status={r.job.status} t={t} />}
                  </div>
                  <div style={{ fontSize: 12, color: t.textMuted, marginBottom: 10 }}>{r.job?.company || 'Unknown company'}</div>
                  <div style={{ fontSize: 13, color: t.text, marginBottom: 4 }}><strong>Reason:</strong> {r.reason}</div>
                  {r.details && <div style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.6 }}>{r.details}</div>}
                  <div style={{ fontSize: 11, color: t.textFaint, marginTop: 10 }}>
                    Reported by {r.reporter?.name || r.reporter?.email || 'a user'} · {fmtDate(r.reported_at || r.created_at)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button onClick={() => dismiss(r.id)} disabled={!!busy[r.id]}
                    style={{ padding: '8px 16px', borderRadius: 9, border: `1px solid ${t.border}`, background: 'none', color: t.textMuted, cursor: busy[r.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                    {busy[r.id] === 'dismiss' ? 'Dismissing…' : 'Dismiss'}
                  </button>
                  <button onClick={() => unpublish(r.id)} disabled={!!busy[r.id]}
                    style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: t.danger, color: '#fff', cursor: busy[r.id] ? 'wait' : 'pointer', fontSize: 12, fontWeight: 700 }}>
                    {busy[r.id] === 'unpublish' ? 'Unpublishing…' : '🚫 Take Job Down'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── PENDING TESTIMONIAL SUBMISSIONS (embedded in Testimonials & FAQs tab) ────
const PendingTestimonialsCard = ({ t, card, onApproved }) => {
  const [subs, setSubs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/admin/testimonial-submissions`, { headers: authHeaders() });
      if (res.ok) { const data = await res.json(); setSubs(data.submissions || []); }
    } catch (e) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (sub, action) => {
    setBusy(p => ({ ...p, [sub.id]: action }));
    try {
      const res = await fetch(`${API}/admin/testimonial-submissions/${sub.id}/${action}`, { method: 'PUT', headers: authHeaders() });
      if (res.ok) {
        setSubs(prev => prev.filter(s => s.id !== sub.id));
        // Mirrors exactly what the backend just prepended into testimonials_json,
        // so it appears live on the page immediately without a reload.
        if (action === 'approve' && onApproved) {
          onApproved({ id: Date.now(), name: sub.name, role: sub.role || '', quote: sub.quote, stars: sub.stars || 5, active: true });
        }
      }
    } catch (e) {} finally { setBusy(p => ({ ...p, [sub.id]: undefined })); }
  };

  if (loading) return null;
  if (subs.length === 0) return null;

  return card(<>
    <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>🕓 Pending Submissions ({subs.length})</div>
    <div style={{fontSize:12,color:t.textMuted,marginBottom:16}}>Testimonials users submitted themselves. Approve to publish live, reject to discard.</div>
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {subs.map(s => (
        <div key={s.id} style={{background:t.bg,border:`1px solid ${t.border}`,borderRadius:12,padding:16}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
            <div style={{flex:1,minWidth:220}}>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:6}}>
                <span style={{fontSize:14,fontWeight:700,color:t.text}}>{s.name}</span>
                {s.role && <span style={{fontSize:12,color:t.textMuted}}>· {s.role}</span>}
                <span style={{color:t.gold,fontSize:12}}>{'★'.repeat(s.stars||5)}</span>
              </div>
              <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6}}>&ldquo;{s.quote}&rdquo;</p>
            </div>
            <div style={{display:'flex',gap:8,flexShrink:0}}>
              <button onClick={()=>act(s,'reject')} disabled={!!busy[s.id]} style={{padding:'7px 14px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:12,fontWeight:700}}>
                {busy[s.id]==='reject'?'…':'Reject'}
              </button>
              <button onClick={()=>act(s,'approve')} disabled={!!busy[s.id]} style={{padding:'7px 14px',borderRadius:8,border:'none',background:t.success,color:'#fff',cursor:'pointer',fontSize:12,fontWeight:700}}>
                {busy[s.id]==='approve'?'…':'✅ Approve'}
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  </>);
};

// ─── Compact FAQ row (used inside Knowledge Base's Manual FAQs list) ─────────
const FaqRow = ({ faq, t, onToggle, onDelete, onSave }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ q: faq.q, a: faq.a });
  const iStyle=(extra={})=>({width:'100%',padding:'8px 12px',borderRadius:8,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:13,boxSizing:'border-box',outline:'none',fontFamily:'Inter,sans-serif',...extra});

  if (editing) {
    return (
      <div style={{background:t.bg,border:`1px solid ${t.border}`,borderRadius:10,padding:12}}>
        <input value={draft.q} onChange={e=>setDraft(p=>({...p,q:e.target.value}))} style={{...iStyle(),marginBottom:8}}/>
        <textarea value={draft.a} onChange={e=>setDraft(p=>({...p,a:e.target.value}))} rows={3} style={{...iStyle(),resize:'vertical',lineHeight:1.6,marginBottom:8}}/>
        <div style={{display:'flex',gap:8}}>
          <button onClick={()=>{onSave(draft);setEditing(false);}} style={{padding:'6px 14px',borderRadius:7,border:'none',background:t.success,color:'#fff',cursor:'pointer',fontSize:11,fontWeight:700}}>Save</button>
          <button onClick={()=>{setDraft({q:faq.q,a:faq.a});setEditing(false);}} style={{padding:'6px 14px',borderRadius:7,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:11}}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div style={{display:'flex',alignItems:'center',gap:10,background:t.bg,border:`1px solid ${faq.active?t.border:t.danger+'40'}`,borderRadius:10,padding:'10px 12px',opacity:faq.active?1:0.55}}>
      <div style={{flex:1,minWidth:0}}>
        <div style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:13,fontWeight:700,color:t.text}}>{faq.q}</span>
          {!faq.active && <span style={{fontSize:11,fontWeight:700,color:t.danger,background:t.dangerBg,padding:'1px 6px',borderRadius:20}}>HIDDEN</span>}
        </div>
        <p style={{fontSize:12,color:t.textMuted,marginTop:2,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{faq.a}</p>
      </div>
      <div style={{display:'flex',gap:6,flexShrink:0}}>
        <button onClick={()=>setEditing(true)} style={{padding:'9px 13px',borderRadius:7,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:11,fontWeight:600}}>Edit</button>
        <button onClick={onToggle} style={{padding:'9px 13px',borderRadius:7,border:`1px solid ${t.border}`,background:'none',color:faq.active?t.textMuted:t.success,cursor:'pointer',fontSize:11,fontWeight:600}}>{faq.active?'Hide':'Show'}</button>
        <button onClick={onDelete} style={{padding:'9px 12px',borderRadius:7,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:12,fontWeight:700}}>✕</button>
      </div>
    </div>
  );
};

// ─── BLOG (AI-generated career content) ───────────────────────────────────────
const BLOG_CATEGORY_LABELS = {
  'job-search-strategy':'Job Search Strategy','interview-prep':'Interview Prep',
  'cv-and-cover-letters':'CV & Cover Letters','remote-work-skills':'Remote Work Skills',
  'scam-awareness':'Scam Awareness','salary-and-negotiation':'Salary & Negotiation',
  'freelancing':'Freelancing','career-growth':'Career Growth','platform-insights':'Platform Insights',
};

const BLOG_QUILL_MODULES = {
  toolbar: [
    [{ header: [2, 3, false] }],
    ['bold', 'italic', 'underline'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    ['blockquote', 'link'],
    ['clean'],
  ],
};

const emptyBlogDraft = () => ({
  title: '', excerpt: '', content_html: '', category: Object.keys(BLOG_CATEGORY_LABELS)[0],
  tags: '', status: 'draft', cover_image_url: '',
});

const BlogSection = ({ t }) => {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [genMsg, setGenMsg] = useState('');
  const [postDraft, setPostDraft] = useState(null); // { id? , title, excerpt, content_html, category, tags(string), status, cover_image_url }
  const [editSaving, setEditSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [frequency, setFrequency] = useState('off'); // 'off' | 'daily' | 'weekly'
  const [autoPublish, setAutoPublish] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);

  const card = (children, extra={}) => <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,padding:24,marginBottom:20,...extra}}>{children}</div>;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, s] = await Promise.all([
        fetch(`${API}/admin/blog`, { headers: authHeaders() }),
        fetch(`${API}/admin/settings`, { headers: authHeaders() }),
      ]);
      if (p.ok) { const d = await p.json(); setPosts(d.posts || []); }
      if (s.ok) {
        const d = await s.json();
        if (d.settings?.blog_frequency) setFrequency(d.settings.blog_frequency);
        if (d.settings?.blog_auto_publish !== undefined) setAutoPublish(d.settings.blog_auto_publish !== 'false');
      }
    } catch (e) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveBlogSettings = async (nextFreq, nextAutoPublish) => {
    setSettingsSaving(true);
    try {
      await fetch(`${API}/admin/settings`, { method:'POST', headers:authHeaders(), body:JSON.stringify({ blog_frequency: nextFreq, blog_auto_publish: String(nextAutoPublish) }) });
    } catch (e) {} finally { setSettingsSaving(false); }
  };

  const generateNow = async () => {
    setGenerating(true); setGenMsg('');
    try {
      const res = await fetch(`${API}/admin/blog/generate`, { method:'POST', headers:authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Generation failed');
      setGenMsg(`✅ ${data.message}: "${data.post.title}"`);
      load();
    } catch (e) {
      setGenMsg(`❌ ${e.message}`);
    } finally {
      setGenerating(false);
      setTimeout(() => setGenMsg(''), 6000);
    }
  };

  const togglePublish = async (post) => {
    const nextStatus = post.status === 'published' ? 'draft' : 'published';
    setPosts(prev => prev.map(p => p.id === post.id ? { ...p, status: nextStatus } : p));
    try {
      const res = await fetch(`${API}/admin/blog/${post.id}`, { method:'PUT', headers:authHeaders(), body:JSON.stringify({ status: nextStatus }) });
      if (!res.ok) throw new Error('Update failed');
    } catch (e) {
      // roll back the optimistic flip - the server never actually applied it
      setPosts(prev => prev.map(p => p.id === post.id ? { ...p, status: post.status } : p));
      alert('Could not update publish status. Please try again.');
    }
  };

  const deletePost = async (id) => {
    if (!window.confirm('Delete this post permanently?')) return;
    const prevPosts = posts;
    setPosts(prev => prev.filter(p => p.id !== id));
    try {
      const res = await fetch(`${API}/admin/blog/${id}`, { method:'DELETE', headers:authHeaders() });
      if (!res.ok) throw new Error('Delete failed');
    } catch (e) {
      setPosts(prevPosts); // restore - it wasn't actually deleted server-side
      alert('Could not delete this post. Please try again.');
    }
  };

  const openEdit = async (id) => {
    try {
      const res = await fetch(`${API}/admin/blog/${id}`, { headers:authHeaders() });
      const data = await res.json();
      if (res.ok) setPostDraft({ ...data.post, tags: (data.post.tags||[]).join(', '), cover_image_url: data.post.cover_image_url || '' });
    } catch (e) {}
  };

  const openCreate = () => setPostDraft(emptyBlogDraft());

  const uploadCover = async (file) => {
    if (!file) return;
    setUploadingCover(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API}/admin/blog/upload-image`, { method:'POST', headers:{ Authorization:`Bearer ${getToken()}` }, body: formData });
      const data = await res.json();
      if (res.ok) setPostDraft(p => ({ ...p, cover_image_url: data.url }));
    } catch (e) {} finally { setUploadingCover(false); }
  };

  const savePost = async (publish) => {
    setEditSaving(true);
    try {
      const isNew = !postDraft.id;
      const body = {
        title: postDraft.title, excerpt: postDraft.excerpt, content_html: postDraft.content_html,
        category: postDraft.category,
        tags: postDraft.tags.split(',').map(s=>s.trim()).filter(Boolean),
        cover_image_url: postDraft.cover_image_url || null,
        status: publish ? 'published' : (postDraft.status || 'draft'),
      };
      const res = await fetch(isNew ? `${API}/admin/blog` : `${API}/admin/blog/${postDraft.id}`, {
        method: isNew ? 'POST' : 'PUT', headers:authHeaders(), body:JSON.stringify(body),
      });
      if (res.ok) { setPostDraft(null); load(); }
    } catch (e) {} finally { setEditSaving(false); }
  };

  if (loading) return <div style={{padding:28,textAlign:'center',color:t.textMuted}}>Loading blog posts…</div>;

  const publishedPosts = posts.filter(p => p.status === 'published');
  const totalViews = publishedPosts.reduce((sum, p) => sum + (p.view_count || 0), 0);
  const totalLikes = publishedPosts.reduce((sum, p) => sum + (p.like_count || 0), 0);
  const mostViewed = publishedPosts.length ? [...publishedPosts].sort((a,b) => (b.view_count||0)-(a.view_count||0))[0] : null;

  return (
    <div style={{padding:28}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:16,marginBottom:20}}>
        <StatCard label="Published Posts" value={publishedPosts.length} sub={`${posts.length-publishedPosts.length} draft${posts.length-publishedPosts.length!==1?'s':''}`} icon="📝" color={t.accent} t={t} />
        <StatCard label="Total Views" value={totalViews.toLocaleString()} sub={mostViewed ? `Top: "${mostViewed.title.slice(0,28)}${mostViewed.title.length>28?'…':''}"` : 'Across all published posts'} icon="👁️" color={t.gold} t={t} />
        <StatCard label="Total Likes" value={totalLikes.toLocaleString()} sub="Across all published posts" icon="❤️" color={t.danger} t={t} />
      </div>
      {card(<>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:14,marginBottom:16}}>
          <div>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>Automatic Blog Generation</div>
            <div style={{fontSize:12,color:t.textMuted}}>Picks a fresh, non-repeating topic and writes a full article in a strict human voice, no filler, no AI-sounding phrasing.</div>
          </div>
          <button onClick={generateNow} disabled={generating} style={{padding:'11px 20px',borderRadius:10,border:'none',background:t.accent,color:'#fff',fontSize:13,fontWeight:700,cursor:generating?'default':'pointer',opacity:generating?0.7:1,whiteSpace:'nowrap'}}>
            {generating ? '✨ Writing article…' : '✨ Generate Post Now'}
          </button>
        </div>
        {genMsg && <div style={{fontSize:12,color:genMsg.startsWith('✅')?t.success:t.danger,marginBottom:14}}>{genMsg}</div>}
        <div style={{display:'flex',gap:20,flexWrap:'wrap',alignItems:'center',paddingTop:14,borderTop:`1px solid ${t.border}`}}>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:t.text,marginBottom:6}}>Publishing schedule</div>
            <div style={{display:'flex',gap:6}}>
              {['off','daily','weekly'].map(f => (
                <button key={f} onClick={()=>{setFrequency(f);saveBlogSettings(f,autoPublish);}} disabled={settingsSaving}
                  style={{padding:'7px 14px',borderRadius:8,border:`1px solid ${frequency===f?t.accent:t.border}`,background:frequency===f?`${t.accent}15`:'none',color:frequency===f?t.accent:t.textMuted,fontSize:12,fontWeight:600,cursor:'pointer',textTransform:'capitalize'}}>
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:t.text,marginBottom:6}}>New posts</div>
            <div style={{display:'flex',gap:6}}>
              {[{v:true,l:'Auto-publish'},{v:false,l:'Save as draft'}].map(o => (
                <button key={String(o.v)} onClick={()=>{setAutoPublish(o.v);saveBlogSettings(frequency,o.v);}} disabled={settingsSaving}
                  style={{padding:'7px 14px',borderRadius:8,border:`1px solid ${autoPublish===o.v?t.accent:t.border}`,background:autoPublish===o.v?`${t.accent}15`:'none',color:autoPublish===o.v?t.accent:t.textMuted,fontSize:12,fontWeight:600,cursor:'pointer'}}>
                  {o.l}
                </button>
              ))}
            </div>
          </div>
        </div>
        {frequency!=='off' && <p style={{fontSize:11,color:t.textFaint,marginTop:12}}>Runs automatically at 8:00 AM WAT{frequency==='weekly'?' every Monday':' every day'}.</p>}
      </>)}

      {card(<>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:14,marginBottom:16}}>
          <div style={{fontSize:15,fontWeight:700,color:t.text}}>All Posts ({posts.length})</div>
          <button onClick={openCreate} style={{padding:'9px 16px',borderRadius:9,border:'none',background:t.accent,color:'#fff',fontSize:12,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>+ New Post</button>
        </div>
        {posts.length === 0 ? (
          <p style={{fontSize:13,color:t.textMuted,textAlign:'center',padding:'24px 0'}}>No posts yet. Generate your first one above.</p>
        ) : (
          <div style={{display:'grid',gap:10}}>
            {posts.map(p => (
              <div key={p.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:14,padding:'14px 16px',borderRadius:10,border:`1px solid ${t.border}`,flexWrap:'wrap'}}>
                <div style={{flex:1,minWidth:200}}>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4,flexWrap:'wrap'}}>
                    <span style={{fontSize:13,fontWeight:700,color:t.text}}>{p.title}</span>
                    <span style={{fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:20,background:p.status==='published'?`${t.success}18`:`${t.gold}18`,color:p.status==='published'?t.success:t.gold,textTransform:'uppercase'}}>{p.status}</span>
                    {p.generated && <span style={{fontSize:11,fontWeight:700,color:t.textFaint}}>✨ AI</span>}
                  </div>
                  <p style={{fontSize:12,color:t.textMuted}}>{BLOG_CATEGORY_LABELS[p.category]||p.category} · {p.reading_minutes} min · {new Date(p.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'})}</p>
                </div>
                <div style={{display:'flex',gap:8,flexShrink:0}}>
                  <button onClick={()=>openEdit(p.id)} style={{padding:'6px 12px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.text,fontSize:11,fontWeight:600,cursor:'pointer'}}>Edit</button>
                  <button onClick={()=>togglePublish(p)} style={{padding:'6px 12px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:p.status==='published'?t.textMuted:t.success,fontSize:11,fontWeight:600,cursor:'pointer'}}>{p.status==='published'?'Unpublish':'Publish'}</button>
                  <button onClick={()=>deletePost(p.id)} style={{padding:'9px 13px',borderRadius:8,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,fontSize:12,fontWeight:700,cursor:'pointer'}}>✕</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </>)}

      {postDraft && (
        <div onClick={()=>setPostDraft(null)} style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.6)',zIndex:500,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'100%',maxWidth:760,maxHeight:'88vh',overflowY:'auto',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:18,padding:26}}>
            <div style={{fontSize:16,fontWeight:800,color:t.text,marginBottom:18}}>{postDraft.id ? 'Edit Post' : 'Write New Post'}</div>

            <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Title</label>
            <input value={postDraft.title} onChange={e=>setPostDraft(p=>({...p,title:e.target.value}))} placeholder="Post title"
              style={{width:'100%',padding:'10px 12px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bg,color:t.text,fontSize:14,marginBottom:14,boxSizing:'border-box'}}/>

            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14,marginBottom:14}}>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Category</label>
                <select value={postDraft.category} onChange={e=>setPostDraft(p=>({...p,category:e.target.value}))}
                  style={{width:'100%',padding:'10px 12px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bg,color:t.text,fontSize:13,boxSizing:'border-box'}}>
                  {Object.entries(BLOG_CATEGORY_LABELS).map(([k,label])=><option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Tags (comma-separated)</label>
                <input value={postDraft.tags} onChange={e=>setPostDraft(p=>({...p,tags:e.target.value}))} placeholder="remote work, cv tips"
                  style={{width:'100%',padding:'10px 12px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bg,color:t.text,fontSize:13,boxSizing:'border-box'}}/>
              </div>
            </div>

            <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Excerpt (meta description)</label>
            <textarea value={postDraft.excerpt} onChange={e=>setPostDraft(p=>({...p,excerpt:e.target.value}))} rows={2} placeholder="One sentence summary, shown in previews and search results"
              style={{width:'100%',padding:'10px 12px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bg,color:t.text,fontSize:13,marginBottom:14,boxSizing:'border-box',resize:'vertical'}}/>

            <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Featured Image</label>
            <div style={{display:'flex',alignItems:'center',gap:14,marginBottom:18}}>
              {postDraft.cover_image_url ? (
                <img src={postDraft.cover_image_url} alt="Cover preview" style={{width:120,height:63,objectFit:'cover',borderRadius:8,border:`1px solid ${t.border}`,flexShrink:0}}/>
              ) : (
                <div style={{width:120,height:63,borderRadius:8,border:`1px dashed ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,color:t.textFaint,flexShrink:0,textAlign:'center',padding:4}}>No image (auto-generated cover will be used)</div>
              )}
              <div>
                <input type="file" accept="image/*" id="blog-cover-upload" style={{display:'none'}} onChange={e=>uploadCover(e.target.files[0])}/>
                <label htmlFor="blog-cover-upload" style={{padding:'8px 14px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.text,fontSize:12,fontWeight:600,cursor:'pointer',display:'inline-block'}}>
                  {uploadingCover ? 'Uploading…' : postDraft.cover_image_url ? 'Replace Image' : 'Upload Image'}
                </label>
                {postDraft.cover_image_url && (
                  <button onClick={()=>setPostDraft(p=>({...p,cover_image_url:''}))} style={{marginLeft:8,padding:'8px 12px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,fontSize:12,cursor:'pointer'}}>Remove</button>
                )}
              </div>
            </div>

            <label style={{fontSize:12,fontWeight:700,color:t.textMuted,display:'block',marginBottom:6}}>Content</label>
            <div style={{background:'#fff',borderRadius:12,overflow:'hidden',border:`1px solid ${t.border}`,marginBottom:18}}>
              <ReactQuill theme="snow" value={postDraft.content_html} onChange={html=>setPostDraft(p=>({...p,content_html:html}))}
                modules={BLOG_QUILL_MODULES} style={{minHeight:260}}/>
            </div>
            <p style={{fontSize:11,color:t.textFaint,marginTop:-10,marginBottom:18}}>Formatting (headings, bold, lists, quotes, links) automatically matches the site's blog styling - nothing here changes fonts or colors on the live page.</p>

            <div style={{display:'flex',gap:10,justifyContent:'flex-end',flexWrap:'wrap'}}>
              <button onClick={()=>setPostDraft(null)} style={{padding:'10px 18px',borderRadius:9,border:`1px solid ${t.border}`,background:'none',color:t.text,fontSize:13,cursor:'pointer'}}>Cancel</button>
              <button onClick={()=>savePost(false)} disabled={editSaving} style={{padding:'10px 18px',borderRadius:9,border:`1px solid ${t.border}`,background:'none',color:t.text,fontSize:13,fontWeight:700,cursor:'pointer',opacity:editSaving?0.7:1}}>{editSaving?'Saving…':'Save as Draft'}</button>
              <button onClick={()=>savePost(true)} disabled={editSaving} style={{padding:'10px 18px',borderRadius:9,border:'none',background:t.accent,color:'#fff',fontSize:13,fontWeight:700,cursor:'pointer',opacity:editSaving?0.7:1}}>{editSaving?'Saving…':'Publish'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── KNOWLEDGE BASE & AI FAQ SECTION ──────────────────────────────────────────
const KnowledgeBaseSection = ({ t }) => {
  const [articles, setArticles] = useState([]);
  const [unanswered, setUnanswered] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title:'', content:'' });
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState('');
  const fileInputRef = useRef();

  // ── Manual curated FAQs (faqs_json) - shown as "Popular Questions" on the
  // public FAQ page and homepage. Separate from the AI-generated categorized
  // FAQs, which come from the Articles below instead. ──
  const [faqs, setFaqs] = useState([]);
  const [newFaq, setNewFaq] = useState({ q:'', a:'' });
  const [faqPersisting, setFaqPersisting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, u, s] = await Promise.all([
        fetch(`${API}/admin/kb-articles`, { headers: authHeaders() }),
        fetch(`${API}/admin/faq-unanswered`, { headers: authHeaders() }),
        fetch(`${API}/admin/settings`, { headers: authHeaders() }),
      ]);
      if (a.ok) { const d = await a.json(); setArticles(d.articles || []); }
      if (u.ok) { const d = await u.json(); setUnanswered(d.questions || []); }
      if (s.ok) { const d = await s.json(); if (d.settings?.faqs_json) try { setFaqs(JSON.parse(d.settings.faqs_json)); } catch (e) {} }
    } catch (e) {} finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const persistFaqs = async (next) => {
    setFaqs(next);
    setFaqPersisting(true);
    try {
      await fetch(`${API}/admin/settings`, { method:'POST', headers:authHeaders(), body:JSON.stringify({ faqs_json:JSON.stringify(next) }) });
    } catch (e) {} finally { setFaqPersisting(false); }
  };

  const uploadFile = async (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf','docx','txt'].includes(ext)) {
      setUploadResult('❌ Please upload a PDF, .docx or .txt file.');
      return;
    }
    setUploading(true); setUploadResult('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API}/admin/kb-articles/upload`, {
        method:'POST', headers:{ Authorization:`Bearer ${getToken()}` }, body: formData,
      });
      const data = await res.json();
      setUploadResult(res.ok ? `✅ ${data.message}` : `❌ ${data.message}${data.error ? `: ${data.error}` : ''}`);
      if (res.ok) load();
    } catch (e) {
      setUploadResult('❌ Failed to reach the server.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveEdit = async (id) => {
    setSaving(true);
    try {
      const res = await fetch(`${API}/admin/kb-articles/${id}`, { method:'PUT', headers:authHeaders(), body:JSON.stringify(editDraft) });
      if (res.ok) { setEditingId(null); load(); }
    } catch (e) {} finally { setSaving(false); }
  };

  const deleteArticle = async (id) => {
    if (!window.confirm('Delete this knowledge base article?')) return;
    try {
      const res = await fetch(`${API}/admin/kb-articles/${id}`, { method:'DELETE', headers:authHeaders() });
      if (res.ok) setArticles(prev => prev.filter(a => a.id !== id));
    } catch (e) {}
  };

  const generateFaqs = async () => {
    setGenerating(true); setGenResult('');
    try {
      const res = await fetch(`${API}/admin/kb-articles/generate-faqs`, { method:'POST', headers:authHeaders() });
      const data = await res.json();
      setGenResult(res.ok ? `✅ ${data.message}` : `❌ ${data.message}`);
    } catch (e) { setGenResult('❌ Failed to reach the server.'); }
    finally { setGenerating(false); }
  };

  const resolveQuestion = async (id) => {
    try {
      const res = await fetch(`${API}/admin/faq-unanswered/${id}/resolve`, { method:'PUT', headers:authHeaders() });
      if (res.ok) setUnanswered(prev => prev.filter(q => q.id !== id));
    } catch (e) {}
  };

  const iStyle=(extra={})=>({width:'100%',padding:'10px 13px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:13,boxSizing:'border-box',outline:'none',fontFamily:'Inter,sans-serif',...extra});

  if (loading) return <Spinner t={t} />;

  return (
    <div style={{ padding:28 }}>
      <div style={{ marginBottom:24 }}>
        <div style={{ fontSize:16, fontWeight:800, color:t.text }}>FAQs Knowledgebase</div>
        <div style={{ fontSize:13, color:t.textMuted, marginTop:3 }}>
          Add everything true about VipRemota here (policies, pricing logic, how features work). The AI on the public FAQ page answers strictly from what you write below, and generates the categorized FAQ list from it too.
        </div>
      </div>

      <div style={{ background:t.bgCard, border:`1px dashed ${t.accent}60`, borderRadius:16, padding:24, marginBottom:20 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:4 }}>📄 Upload a Document</div>
        <div style={{ fontSize:12, color:t.textMuted, marginBottom:16 }}>PDF, Word (.docx) or .txt. The text is extracted automatically and added as a new article below, ready to generate FAQs from.</div>
        <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" style={{display:'none'}} onChange={e=>uploadFile(e.target.files[0])}/>
        <button onClick={()=>fileInputRef.current?.click()} disabled={uploading}
          style={{padding:'10px 20px',borderRadius:9,border:`1px solid ${t.accent}`,background:t.accentBg,color:t.accent,cursor:uploading?'wait':'pointer',fontSize:13,fontWeight:700}}>
          {uploading?'⏳ Extracting text…':'⬆️ Choose File'}
        </button>
        {uploadResult && <div style={{fontSize:12,color:uploadResult.startsWith('✅')?t.success:t.danger,marginTop:12}}>{uploadResult}</div>}
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:24, marginBottom:20 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4 }}>
          <div style={{ fontSize:14, fontWeight:700, color:t.text }}>Manual FAQs ({faqs.filter(f=>f.active).length} active, {faqs.length} total)</div>
          {faqPersisting && <span style={{fontSize:11,color:t.textFaint}}>Saving…</span>}
        </div>
        <div style={{ fontSize:12, color:t.textMuted, marginBottom:16 }}>Shown as "Popular Questions" on the public FAQ page and homepage. Changes save instantly.</div>
        {faqs.length===0 ? (
          <div style={{textAlign:'center',color:t.textMuted,padding:20,fontSize:13,marginBottom:16}}>No manual FAQs yet. Add one below.</div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:8,marginBottom:20}}>
            {faqs.map((faq,i) => (
              <FaqRow key={faq.id} faq={faq} t={t}
                onToggle={()=>persistFaqs(faqs.map((x,j)=>j===i?{...x,active:!x.active}:x))}
                onDelete={()=>{if(window.confirm('Delete this FAQ?'))persistFaqs(faqs.filter((_,j)=>j!==i));}}
                onSave={(next)=>persistFaqs(faqs.map((x,j)=>j===i?{...x,...next}:x))}
              />
            ))}
          </div>
        )}
        <div style={{background:t.bg,border:`1px dashed ${t.border}`,borderRadius:12,padding:16}}>
          <div style={{fontSize:13,fontWeight:700,color:t.textMuted,marginBottom:10}}>+ Add FAQ</div>
          <input value={newFaq.q} onChange={e=>setNewFaq(p=>({...p,q:e.target.value}))} placeholder="Question, e.g. How do withdrawals work?" style={iStyle({padding:'8px 12px',fontSize:13,marginBottom:8})}/>
          <textarea value={newFaq.a} onChange={e=>setNewFaq(p=>({...p,a:e.target.value}))} rows={2} placeholder="Answer" style={iStyle({resize:'vertical',fontSize:13,lineHeight:1.6,marginBottom:10})}/>
          <button onClick={()=>{if(!newFaq.q.trim()||!newFaq.a.trim())return;persistFaqs([...faqs,{...newFaq,id:Date.now(),active:true}]);setNewFaq({q:'',a:''});}}
            style={{padding:'9px 20px',borderRadius:10,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700}}>Add FAQ</button>
        </div>
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:24, marginBottom:20 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10 }}>
          <div style={{ fontSize:14, fontWeight:700, color:t.text }}>Articles ({articles.length})</div>
          <button onClick={generateFaqs} disabled={generating || articles.length===0} style={{padding:'9px 18px',borderRadius:9,border:'none',background:t.gold,color:'#fff',cursor:generating?'wait':'pointer',fontSize:12,fontWeight:700}}>
            {generating?'✨ Generating…':'✨ Generate FAQs from Knowledge Base'}
          </button>
        </div>
        {genResult && <div style={{fontSize:12,color:t.textMuted,marginBottom:14}}>{genResult}</div>}
        {articles.length===0 ? (
          <div style={{textAlign:'center',color:t.textMuted,padding:24,fontSize:13}}>No articles yet. Add your first one above.</div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            {articles.map(a => (
              <div key={a.id} style={{background:t.bg,border:`1px solid ${t.border}`,borderRadius:12,padding:14}}>
                {editingId===a.id ? (
                  <>
                    <input value={editDraft.title} onChange={e=>setEditDraft(p=>({...p,title:e.target.value}))} style={iStyle({marginBottom:8})}/>
                    <textarea value={editDraft.content} onChange={e=>setEditDraft(p=>({...p,content:e.target.value}))} rows={4} style={iStyle({resize:'vertical',lineHeight:1.6,marginBottom:8})}/>
                    <div style={{display:'flex',gap:8}}>
                      <button onClick={()=>saveEdit(a.id)} disabled={saving} style={{padding:'7px 16px',borderRadius:8,border:'none',background:t.success,color:'#fff',cursor:'pointer',fontSize:12,fontWeight:700}}>Save</button>
                      <button onClick={()=>setEditingId(null)} style={{padding:'7px 16px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:12}}>Cancel</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:10}}>
                      <div style={{flex:1}}>
                        <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>{a.title}</p>
                        <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,whiteSpace:'pre-wrap'}}>{a.content.length>220?a.content.slice(0,220)+'…':a.content}</p>
                      </div>
                      <div style={{display:'flex',gap:6,flexShrink:0}}>
                        <button onClick={()=>{setEditingId(a.id);setEditDraft({title:a.title,content:a.content});}} style={{padding:'6px 12px',borderRadius:8,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:11,fontWeight:700}}>Edit</button>
                        <button onClick={()=>deleteArticle(a.id)} style={{padding:'6px 12px',borderRadius:8,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:11,fontWeight:700}}>Delete</button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:24 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:4 }}>❓ Questions the AI Couldn't Answer ({unanswered.length})</div>
        <div style={{ fontSize:12, color:t.textMuted, marginBottom:16 }}>Real questions users asked that weren't covered by your knowledge base. Add the missing info above, then mark resolved.</div>
        {unanswered.length===0 ? (
          <div style={{textAlign:'center',color:t.textMuted,padding:20,fontSize:13}}>Nothing outstanding. 🎉</div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {unanswered.map(q => (
              <div key={q.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,background:t.bg,border:`1px solid ${t.border}`,borderRadius:10,padding:'10px 14px'}}>
                <div>
                  <p style={{fontSize:13,color:t.text}}>{q.question}</p>
                  <p style={{fontSize:11,color:t.textFaint,marginTop:2}}>{fmtDate(q.created_at)}</p>
                </div>
                <button onClick={()=>resolveQuestion(q.id)} style={{padding:'6px 14px',borderRadius:8,border:'none',background:t.success,color:'#fff',cursor:'pointer',fontSize:11,fontWeight:700,flexShrink:0}}>✓ Resolved</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ─── JOBS SECTION ─────────────────────────────────────────────────────────────
const JobsSection = ({ t }) => {
  // The Overview page's "Expired Jobs" stat card links here as
  // /admin/dashboard/jobs?status=expired so clicking it actually lands on
  // the filtered view, not just the Jobs tab in general.
  const initialStatus = new URLSearchParams(useLocation().search).get('status') || 'all';
  const [jobs,setJobs]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [filterStatus,setFilterStatus]=useState(initialStatus);
  const [actionLoading,setActionLoading]=useState({});
  const [selected,setSelected]=useState(new Set());
  const [bulkBusy,setBulkBusy]=useState(null);
  const [copiedPostId,setCopiedPostId]=useState(null);

  // LinkedIn requires paid promotion for job posts from accounts it
  // classifies as staffing/recruiting (confirmed live - changing the Page's
  // declared Industry didn't remove the requirement, so this is a
  // behavioral detection, not just the label). A regular Company Page post
  // (not the Jobs tool) stays free and unrestricted, so this builds a
  // ready-to-paste post instead: a personal, hopeful hook aimed straight at
  // a Nigerian who is tired of searching, then a short summary of the real
  // job description, then the public share link as the call to action.
  // That link is the SAME /jobs/share/[id] teaser page already built for
  // this - clicking it lets someone sign up or log in first, and either
  // way lands them straight back on this exact job's full details ready to
  // apply (see frontend-next/src/app/jobs/share/[id]/page.js and
  // JobShareView.jsx's sessionStorage handoff). Never swap that link for
  // anything else.
  //
  // Wording rules, per explicit request:
  // - 3-4 lines max for the hook itself: personal and hopeful in tone,
  //   speaks directly to the reader, creates real urgency, and ends by
  //   pointing at the details below rather than trailing off.
  // - No em dashes anywhere. No AI-sounding phrasing ("unlock", "elevate",
  //   "seamless", "game-changer", etc). Reads like a real person typed it.
  // - Never says "Africa" or "Africa-friendly" anywhere.
  // - Several distinct hook variants (with/without a known employer
  //   country) rather than one fixed script - picked by a stable hash of
  //   the job's own id, so re-copying the SAME job always gives the same
  //   hook, but different jobs land on different phrasings.
  const HOOKS_WITH_COUNTRY = [
    (title, country) => `If you have been searching for a way to work abroad without leaving Nigeria, this might be it.\nA company in ${country} is hiring a ${title}, and the role is fully remote.\nYou get to work with an international team while staying right where you are.\nFull details are below.`,
    (title, country) => `Still job hunting and starting to feel worn out? This one deserves your attention.\nA ${title} role just opened with a company in ${country}, fully remote, no relocation needed.\nIt could be exactly what you have been waiting for.\nTake a look below.`,
    (title, country) => `Roles like this do not stay open for long, so do not scroll past it.\nA company in ${country} needs a ${title}, fully remote and open to someone in Nigeria right now.\nIf you have been waiting for the right opportunity, this could be it.\nSee the details below before it closes.`,
    (title, country) => `To every Nigerian who keeps applying and hearing nothing back, this one is for you.\nA ${title} position just opened with a company in ${country}. It is fully remote, so you work from home in Nigeria.\nOpportunities like this do not last forever.\nCheck the details below.`,
    (title, country) => `You do not need to relocate to build an international career.\nA company in ${country} is looking for a ${title}, fully remote and open to Nigerians right now.\nIf you are tired of searching, this is worth your time today.\nDetails are below.`,
  ];
  const HOOKS_GENERIC = [
    (title) => `If you have been searching for a way to work internationally without leaving Nigeria, this might be it.\nA ${title} role just opened, and it is fully remote.\nYou get to build your career while staying right where you are.\nFull details are below.`,
    (title) => `Still job hunting and starting to feel worn out? This one deserves your attention.\nA ${title} role just opened, fully remote, with no relocation needed.\nIt could be exactly what you have been waiting for.\nTake a look below.`,
    (title) => `Roles like this do not stay open for long, so do not scroll past it.\nA ${title} role is fully remote and open to someone in Nigeria right now.\nIf you have been waiting for the right opportunity, this could be it.\nSee the details below before it closes.`,
    (title) => `To every Nigerian who keeps applying and hearing nothing back, this one is for you.\nA ${title} role just opened. It is fully remote, so you work from home in Nigeria.\nOpportunities like this do not last forever.\nCheck the details below.`,
    (title) => `You do not need to relocate to build an international career.\nA ${title} role is open right now, fully remote and open to Nigerians.\nIf you are tired of searching, this is worth your time today.\nDetails are below.`,
  ];
  const hashString = (s) => {
    let h = 0;
    for (let i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; }
    return Math.abs(h);
  };

  // Short, plain-text summary pulled straight from the job's own
  // description - strips HTML/markdown, collapses whitespace, and trims to
  // roughly one or two sentences so the post stays readable rather than
  // dumping the full listing into LinkedIn.
  const summarizeDescription = (desc = '') => {
    const plain = String(desc)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!plain) return '';
    if (plain.length <= 220) return plain;
    const cut = plain.slice(0, 220);
    const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '));
    return (lastStop > 80 ? cut.slice(0, lastStop + 1) : cut.trim() + '...');
  };

  const buildLinkedInPost = (job) => {
    const title = String(job.title || 'role').trim().replace(/\s+/g, ' ');
    const country = job.country ? String(job.country).trim() : '';
    const variants = country ? HOOKS_WITH_COUNTRY : HOOKS_GENERIC;
    const pick = variants[hashString(String(job.id || title)) % variants.length];
    const hook = country ? pick(title, country) : pick(title);
    const summary = summarizeDescription(job.description);

    // Same public teaser link used everywhere else - signing up or logging
    // in from here takes the reader straight back to this job's full
    // details, ready to apply. Never change this to a different link.
    const shareUrl = `${SITE_URL}/jobs/share/${job.id}`;
    const categoryTag = job.category ? '#' + job.category.replace(/[^a-zA-Z0-9]/g, '') : '';

    return [
      hook,
      summary,
      `Apply for free on VipRemota below. If you are not registered yet, you can sign up in under a minute, and it will bring you straight back to this job to apply.`,
      shareUrl,
      `#RemoteJobs #NigeriaJobs #WorkFromHome${categoryTag ? ' ' + categoryTag : ''}`,
    ].filter(Boolean).join('\n\n');
  };

  const copyLinkedInPost = (job) => {
    const text = buildLinkedInPost(job);
    navigator.clipboard.writeText(text).then(() => {
      setCopiedPostId(job.id);
      setTimeout(() => setCopiedPostId(null), 2000);
    }).catch(() => alert('Could not copy. Here is the post text:\n\n' + text));
  };

  const load=useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const res=await fetch(`${API}/admin/jobs`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load jobs');
      const data=await res.json();
      setJobs(data.jobs||data);
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  const handleVerify=async(id,currentVerified)=>{
    try {
      await fetch(`${API}/admin/jobs/${id}/verify`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({verified:!currentVerified})});
      setJobs(prev=>prev.map(j=>j.id===id?{...j,is_verified:!currentVerified}:j));
    } catch(e){ alert(e.message); }
  };

  const handleApprove=async(id)=>{
    setActionLoading(prev=>({...prev,[id]:'approving'}));
    try {
      const res=await fetch(`${API}/admin/batch-import/${id}/approve`,{method:'PUT',headers:authHeaders()});
      if(!res.ok) throw new Error('Failed to approve');
      setJobs(prev=>prev.map(j=>j.id===id?{...j,status:'active'}:j));
    } catch(e){ alert(e.message); }
    finally{ setActionLoading(prev=>({...prev,[id]:null})); }
  };

  const handleDelete=async(id,title)=>{
    if(!window.confirm(`Delete "${title}"?\n\nThis cannot be undone.`)) return;
    setActionLoading(prev=>({...prev,[id]:'deleting'}));
    try {
      const res=await fetch(`${API}/admin/batch-import/${id}/reject`,{method:'PUT',headers:authHeaders()});
      if(!res.ok) throw new Error('Failed to delete');
      setJobs(prev=>prev.filter(j=>j.id!==id));
    } catch(e){ alert(e.message); }
    finally{ setActionLoading(prev=>({...prev,[id]:null})); }
  };

  const filtered=useMemo(()=>(jobs||[]).filter(j=>{
    const title=(j.title||'').toLowerCase(); const company=(j.company||'').toLowerCase();
    return (title.includes(search.toLowerCase())||company.includes(search.toLowerCase())) && (filterStatus==='all'||j.status===filterStatus);
  }),[jobs,search,filterStatus]);

  // Selection is cleared whenever the visible set changes (search/filter),
  // so a stale checkbox never silently points at a row that's scrolled out
  // of the current view.
  useEffect(()=>{ setSelected(new Set()); },[search,filterStatus]);

  const toggleOne=(id)=>setSelected(prev=>{
    const next=new Set(prev);
    next.has(id)?next.delete(id):next.add(id);
    return next;
  });
  const allVisibleSelected = filtered.length>0 && filtered.every(j=>selected.has(j.id));
  const someVisibleSelected = filtered.some(j=>selected.has(j.id));
  const toggleAllVisible=()=>setSelected(prev=>{
    if (allVisibleSelected) {
      const next=new Set(prev);
      filtered.forEach(j=>next.delete(j.id));
      return next;
    }
    const next=new Set(prev);
    filtered.forEach(j=>next.add(j.id));
    return next;
  });

  const runBulkAction=async(action)=>{
    const ids=[...selected];
    if (!ids.length) return;
    if (action==='delete' && !window.confirm(`Permanently delete ${ids.length} job${ids.length!==1?'s':''}?\n\nThis cannot be undone.`)) return;
    setBulkBusy(action);
    try {
      const res=await fetch(`${API}/admin/jobs/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids,action})});
      const data=await res.json();
      if (!res.ok) throw new Error(data.message||'Bulk action failed');
      if (action==='delete') setJobs(prev=>prev.filter(j=>!selected.has(j.id)));
      else if (action==='verify') setJobs(prev=>prev.map(j=>selected.has(j.id)?{...j,is_verified:true}:j));
      else if (action==='unpublish') setJobs(prev=>prev.map(j=>selected.has(j.id)?{...j,status:'draft'}:j));
      setSelected(new Set());
    } catch(e){ alert(e.message); }
    finally{ setBulkBusy(null); }
  };

  const draftCount=useMemo(()=>jobs.filter(j=>j.status==='draft'||j.status==='needs_review').length,[jobs]);

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;
  return (
    <div style={{ padding:28 }}>
      {draftCount>0&&(
        <div style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 18px', background:t.dangerBg||'#fff5f5', border:`1px solid ${t.danger}`, borderRadius:10, marginBottom:20 }}>
          <span style={{ fontSize:20 }}>⚠️</span>
          <span style={{ color:t.danger, fontWeight:700, fontSize:14 }}>{draftCount} job{draftCount!==1?'s':''} awaiting your review</span>
          <button onClick={()=>setFilterStatus('draft')} style={{ marginLeft:'auto', padding:'6px 14px', background:t.danger, color:'#fff', border:'none', borderRadius:7, cursor:'pointer', fontWeight:600, fontSize:13 }}>
            View Draft Jobs
          </button>
        </div>
      )}
      <div style={{ display:'flex', gap:12, marginBottom:20, alignItems:'center', flexWrap:'wrap' }}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="🔍 Search jobs..." style={{ flex:1, minWidth:200, padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:14, outline:'none', fontFamily:'Inter,sans-serif' }} />
        <select value={filterStatus} onChange={e=>setFilterStatus(e.target.value)} style={{ padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:14, outline:'none', cursor:'pointer' }}>
          {['all','active','draft','needs_review','expired'].map(o=><option key={o} value={o}>Status: {o==='needs_review'?'Needs Review':o.charAt(0).toUpperCase()+o.slice(1)}</option>)}
        </select>
        <div style={{ padding:'10px 16px', borderRadius:10, background:t.accentBg, border:`1px solid ${t.accent}`, color:t.accent, fontSize:13, fontWeight:700 }}>{filtered.length} jobs</div>
      </div>

      <BulkActionBar
        t={t}
        count={selected.size}
        busy={bulkBusy}
        onClear={()=>setSelected(new Set())}
        actions={[
          { key:'verify',    icon:'✅', label:'Verify',     busyLabel:'Verifying…',    onClick:()=>runBulkAction('verify') },
          { key:'unpublish', icon:'📤', label:'Unpublish',  busyLabel:'Unpublishing…', onClick:()=>runBulkAction('unpublish'), tone:'ghost' },
          { key:'delete',    icon:'🗑', label:'Delete',     busyLabel:'Deleting…',     onClick:()=>runBulkAction('delete'), tone:'danger' },
        ]}
      />

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead><tr style={{ borderBottom:`1px solid ${t.border}` }}>
              <th style={{ padding:'12px 16px', width:1 }}>
                <PremiumCheckbox t={t} checked={allVisibleSelected} indeterminate={someVisibleSelected} onChange={toggleAllVisible} />
              </th>
              {['Job Title','Category','Status','Source','Posted','Actions'].map(h=>(
                <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:t.textMuted, whiteSpace:'nowrap', textTransform:'uppercase', letterSpacing:0.5 }}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {filtered.length===0 ? <tr><td colSpan={7} style={{ padding:32, textAlign:'center', color:t.textMuted }}>No jobs found</td></tr>
              : filtered.map((j,i)=>(
                <tr key={j.id} onClick={()=>toggleOne(j.id)} style={{ borderBottom:`1px solid ${t.border}`, background:selected.has(j.id)?t.accentBg:(i%2===0?'transparent':`${t.bg}66`), cursor:'pointer', transition:'background 0.12s' }}>
                  <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                    <PremiumCheckbox t={t} checked={selected.has(j.id)} onChange={()=>toggleOne(j.id)} />
                  </td>
                  <td style={{ padding:'12px 16px', minWidth:180 }}>
                    <div style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:2 }}>{j.title}</div>
                
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{j.category}</td>
                  <td style={{ padding:'12px 16px' }}><StatusDot status={j.status||'active'} t={t} /></td>
                  <td style={{ padding:'12px 16px', fontSize:11, color:t.textMuted }}>
                    <div style={{ fontWeight:600 }}>{j.source_name||j.source||'-'}</div>
                    {j.attribution&&<div style={{ fontSize:11, opacity:0.7 }}>{j.attribution}</div>}
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted, whiteSpace:'nowrap' }}>{fmtDate(j.posted_date||j.created_at)}</td>
                  <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                    <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap' }}>
                      {/* View source button - opens Himalayas/Working Nomads page */}
                      {(j.source_url||j.apply_link||j.apply_url)&&(
                        <a
                          href={j.source_url||j.apply_link||j.apply_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`View on ${j.source_name||'source'}`}
                          style={{ padding:'9px 13px', borderRadius:7, background:t.accentBg, color:t.accent, fontSize:11, fontWeight:600, textDecoration:'none', whiteSpace:'nowrap' }}
                        >
                          🔗 View
                        </a>
                      )}
                      {/* Copy a ready-to-paste LinkedIn post (hook + short
                          summary + the share link above) - LinkedIn requires
                          paid promotion for job posts from accounts it
                          classifies as staffing/recruiting (confirmed even
                          after changing the Page's Industry), so a regular
                          Company Page post using this text stays free. */}
                      <button onClick={()=>copyLinkedInPost(j)} title="Copy a ready-to-paste LinkedIn post: hook + summary + share link" style={{ padding:'9px 13px', borderRadius:7, border:`1px solid ${t.border}`, cursor:'pointer', fontSize:11, fontWeight:700, background:copiedPostId===j.id?t.successBg:'transparent', color:copiedPostId===j.id?t.success:t.textMuted, whiteSpace:'nowrap' }}>
                        {copiedPostId===j.id?'✓ Copied!':'📋 LinkedIn Post'}
                      </button>
                      {/* Verify toggle */}
                      <button onClick={()=>handleVerify(j.id,j.is_verified||j.verified)} style={{ padding:'9px 13px', borderRadius:7, border:'none', cursor:'pointer', fontSize:11, fontWeight:700, background:(j.is_verified||j.verified)?t.successBg:t.dangerBg, color:(j.is_verified||j.verified)?t.success:t.danger, whiteSpace:'nowrap' }}>
                        {(j.is_verified||j.verified)?'✅ Verified':'○ Verify'}
                      </button>
                      {/* Approve button - only for draft/needs_review */}
                      {(j.status==='draft'||j.status==='needs_review')&&(
                        <button
                          onClick={()=>handleApprove(j.id)}
                          disabled={actionLoading[j.id]==='approving'}
                          style={{ padding:'9px 13px', borderRadius:7, border:'none', cursor:'pointer', fontSize:11, fontWeight:700, background:'#48bb78', color:'#fff', whiteSpace:'nowrap', opacity:actionLoading[j.id]?0.6:1 }}
                        >
                          {actionLoading[j.id]==='approving'?'...':'✅ Approve'}
                        </button>
                      )}
                      {/* Delete button - always available */}
                      <button
                        onClick={()=>handleDelete(j.id,j.title)}
                        disabled={actionLoading[j.id]==='deleting'}
                        style={{ padding:'9px 13px', borderRadius:7, border:'1px solid #feb2b2', cursor:'pointer', fontSize:11, fontWeight:700, background:'#fff5f5', color:'#e53e3e', whiteSpace:'nowrap', opacity:actionLoading[j.id]?0.6:1 }}
                      >
                        {actionLoading[j.id]==='deleting'?'...':'🗑 Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ─── MANUAL JOBS SECTION ──────────────────────────────────────────────────────
// Only the admin's own screenshot-curated jobs (source='batch_import') -
// separate from the full Job Listings table so an admin managing manually
// posted roles doesn't have to sift through every automatically fetched
// job to find the ones they're personally responsible for. The one thing
// this workflow genuinely needs that Job Listings doesn't have front and
// center: a fast way to open the ORIGINAL posting in a new tab and check
// whether it's still live, then mark it expired or delete it - one at a
// time or in bulk.
const ManualJobsSection = ({ t }) => {
  const [jobs,setJobs]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState(new Set());
  const [bulkBusy,setBulkBusy]=useState(null);
  const [rowBusy,setRowBusy]=useState({});

  const load=useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const res=await fetch(`${API}/admin/jobs?source=batch_import`,{headers:authHeaders()});
      if (!res.ok) throw new Error('Failed to load manual jobs');
      const data=await res.json();
      const rows = data.jobs||data;
      // Oldest posted first - this list exists specifically to work through
      // manually posted jobs and check whether each is still live, so the
      // ones that have had the longest to go stale surface first, instead
      // of being buried under whatever was posted most recently.
      rows.sort((a,b) => new Date(a.posted_date||0) - new Date(b.posted_date||0));
      setJobs(rows);
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  // Expired jobs leave this list entirely rather than sitting here relabeled
  // - once marked expired there's nothing left to check on it here, so
  // keeping it around would just be clutter. It isn't deleted though -
  // still visible/manageable from the main Job Listings table.
  const filtered = useMemo(() => {
    const notExpired = jobs.filter(j => j.status !== 'expired');
    const q = search.trim().toLowerCase();
    if (!q) return notExpired;
    return notExpired.filter(j => (j.title||'').toLowerCase().includes(q) || (j.company||'').toLowerCase().includes(q));
  }, [jobs, search]);

  const allVisibleSelected = filtered.length>0 && filtered.every(j=>selected.has(j.id));
  const someVisibleSelected = filtered.some(j=>selected.has(j.id));
  const toggleOne = (id) => setSelected(prev=>{ const next=new Set(prev); next.has(id)?next.delete(id):next.add(id); return next; });
  const toggleAllVisible=()=>setSelected(prev=>{
    if (allVisibleSelected) { const next=new Set(prev); filtered.forEach(j=>next.delete(j.id)); return next; }
    const next=new Set(prev); filtered.forEach(j=>next.add(j.id)); return next;
  });

  const runBulkAction=async(action)=>{
    const ids=[...selected];
    if (!ids.length) return;
    if (action==='delete' && !window.confirm(`Permanently delete ${ids.length} manually posted job${ids.length!==1?'s':''}?\n\nThis cannot be undone.`)) return;
    if (action==='expire' && !window.confirm(`Mark ${ids.length} job${ids.length!==1?'s':''} as expired?\n\nThey will be hidden from every public listing but kept for record-keeping.`)) return;
    setBulkBusy(action);
    try {
      const res=await fetch(`${API}/admin/jobs/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids,action})});
      const data=await res.json();
      if (!res.ok) throw new Error(data.message||'Bulk action failed');
      if (action==='delete') setJobs(prev=>prev.filter(j=>!selected.has(j.id)));
      else if (action==='expire') setJobs(prev=>prev.map(j=>selected.has(j.id)?{...j,status:'expired'}:j));
      setSelected(new Set());
    } catch(e){ alert(e.message); }
    finally{ setBulkBusy(null); }
  };

  const expireOne = async (id) => {
    setRowBusy(prev=>({...prev,[id]:'expiring'}));
    try {
      const res=await fetch(`${API}/admin/jobs/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids:[id],action:'expire'})});
      if (!res.ok) throw new Error((await res.json()).message||'Failed to mark expired');
      setJobs(prev=>prev.map(j=>j.id===id?{...j,status:'expired'}:j));
    } catch(e){ alert(e.message); }
    finally{ setRowBusy(prev=>({...prev,[id]:null})); }
  };

  const deleteOne = async (id, title) => {
    if (!window.confirm(`Permanently delete "${title}"?\n\nThis cannot be undone.`)) return;
    setRowBusy(prev=>({...prev,[id]:'deleting'}));
    try {
      const res=await fetch(`${API}/admin/jobs/bulk-action`,{method:'PUT',headers:authHeaders(),body:JSON.stringify({ids:[id],action:'delete'})});
      if (!res.ok) throw new Error((await res.json()).message||'Failed to delete');
      setJobs(prev=>prev.filter(j=>j.id!==id));
    } catch(e){ alert(e.message); }
    finally{ setRowBusy(prev=>({...prev,[id]:null})); }
  };

  const STATUS_STYLE = {
    active:  { bg:t.successBg||'#f0fdf4', color:t.success||'#16a34a', label:'Active' },
    expired: { bg:t.dangerBg||'#fff5f5',  color:t.danger||'#e53e3e',  label:'Expired' },
    draft:   { bg:'#fffbeb', color:'#b45309', label:'Draft' },
    needs_review: { bg:'#fffbeb', color:'#b45309', label:'Needs Review' },
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:20, flexWrap:'wrap', gap:12 }}>
        <div>
          <h2 style={{ fontSize:20, fontWeight:800, color:t.text, margin:0 }}>🗂️ Manual Jobs</h2>
          <p style={{ fontSize:13, color:t.textMuted, margin:'4px 0 0' }}>Only jobs you posted yourself via screenshot import ({jobs.filter(j=>j.status!=='expired').length} still active, oldest first) - check each one's original posting and keep this list current.</p>
        </div>
        <input
          type="text" placeholder="Search by title or company…" value={search}
          onChange={e=>setSearch(e.target.value)}
          style={{ padding:'9px 14px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bgCard, color:t.text, fontSize:13, minWidth:220 }}
        />
      </div>

      <div style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 16px', background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:10, marginBottom:16 }}>
        <label style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', fontSize:13, color:t.textMuted, fontWeight:600 }}>
          <input type="checkbox" checked={allVisibleSelected} onChange={toggleAllVisible} style={{ width:16, height:16, cursor:'pointer' }} />
          {someVisibleSelected ? `${selected.size} selected` : 'Select all'}
        </label>
        {someVisibleSelected && (
          <div style={{ marginLeft:'auto', display:'flex', gap:8 }}>
            <button onClick={()=>runBulkAction('expire')} disabled={!!bulkBusy} style={{ padding:'8px 14px', borderRadius:8, border:'none', cursor:bulkBusy?'wait':'pointer', fontSize:12, fontWeight:700, background:'#fffbeb', color:'#b45309', opacity:bulkBusy&&bulkBusy!=='expire'?0.5:1 }}>
              {bulkBusy==='expire'?'Marking…':'⏰ Mark as Expired'}
            </button>
            <button onClick={()=>runBulkAction('delete')} disabled={!!bulkBusy} style={{ padding:'8px 14px', borderRadius:8, border:'1px solid #feb2b2', cursor:bulkBusy?'wait':'pointer', fontSize:12, fontWeight:700, background:'#fff5f5', color:'#e53e3e', opacity:bulkBusy&&bulkBusy!=='delete'?0.5:1 }}>
              {bulkBusy==='delete'?'Deleting…':'🗑 Delete Selected'}
            </button>
          </div>
        )}
      </div>

      {filtered.length===0 ? (
        <div style={{ textAlign:'center', padding:'60px 20px', color:t.textMuted }}>
          <p style={{ fontSize:32, marginBottom:10 }}>🗂️</p>
          <p style={{ fontSize:14 }}>
            {jobs.length===0
              ? 'No manually posted jobs yet - use Post Jobs to add some.'
              : search.trim()
                ? 'No jobs match your search.'
                : 'Every manually posted job has been marked expired or deleted - nothing left to review.'}
          </p>
        </div>
      ) : (
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:12, overflow:'hidden' }}>
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead>
                <tr style={{ borderBottom:`1px solid ${t.border}`, background:t.bg }}>
                  <th style={{ padding:'12px 16px', width:36 }}></th>
                  {['Job Title','Category','Status','Posted','Actions'].map(h=>(
                    <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, letterSpacing:0.5, textTransform:'uppercase', color:t.textFaint }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((j,i)=>{
                  const originalUrl = j.apply_link || j.source_url;
                  const st = STATUS_STYLE[j.status] || { bg:t.bg, color:t.textMuted, label:j.status||'Unknown' };
                  return (
                    <tr key={j.id} onClick={()=>toggleOne(j.id)} style={{ borderBottom:`1px solid ${t.border}`, background:selected.has(j.id)?t.accentBg:(i%2===0?'transparent':`${t.bg}66`), cursor:'pointer' }}>
                      <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                        <input type="checkbox" checked={selected.has(j.id)} onChange={()=>toggleOne(j.id)} style={{ width:16, height:16, cursor:'pointer' }} />
                      </td>
                      <td style={{ padding:'12px 16px' }}>
                        <p style={{ fontSize:13.5, fontWeight:700, color:t.text, margin:0 }}>{j.title}</p>
                        <p style={{ fontSize:12, color:t.textFaint, margin:'2px 0 0' }}>{j.company}</p>
                      </td>
                      <td style={{ padding:'12px 16px', fontSize:12.5, color:t.textMuted }}>{j.category}</td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ fontSize:11, fontWeight:700, padding:'3px 10px', borderRadius:20, background:st.bg, color:st.color }}>{st.label}</span>
                      </td>
                      <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted, whiteSpace:'nowrap' }}>
                        {j.posted_date ? new Date(j.posted_date).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}) : '-'}
                      </td>
                      <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                          {originalUrl ? (
                            <a href={originalUrl} target="_blank" rel="noopener noreferrer" title="Open the original posting in a new tab to check if it's still live"
                              style={{ padding:'8px 12px', borderRadius:7, background:t.accentBg, color:t.accent, fontSize:11, fontWeight:700, textDecoration:'none', whiteSpace:'nowrap' }}>
                              🔗 View Original
                            </a>
                          ) : (
                            <span style={{ padding:'8px 12px', borderRadius:7, background:t.bg, color:t.textFaint, fontSize:11, fontWeight:600 }}>No link</span>
                          )}
                          {j.status!=='expired' && (
                            <button onClick={()=>expireOne(j.id)} disabled={rowBusy[j.id]==='expiring'} style={{ padding:'8px 12px', borderRadius:7, border:'none', cursor:'pointer', fontSize:11, fontWeight:700, background:'#fffbeb', color:'#b45309', whiteSpace:'nowrap', opacity:rowBusy[j.id]?0.6:1 }}>
                              {rowBusy[j.id]==='expiring'?'...':'⏰ Mark Expired'}
                            </button>
                          )}
                          <button onClick={()=>deleteOne(j.id,j.title)} disabled={rowBusy[j.id]==='deleting'} style={{ padding:'8px 12px', borderRadius:7, border:'1px solid #feb2b2', cursor:'pointer', fontSize:11, fontWeight:700, background:'#fff5f5', color:'#e53e3e', whiteSpace:'nowrap', opacity:rowBusy[j.id]?0.6:1 }}>
                            {rowBusy[j.id]==='deleting'?'...':'🗑 Delete'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ─── SUBSCRIPTIONS SECTION ────────────────────────────────────────────────────
const SubscriptionsSection = ({ t }) => {
  const [subs,setSubs]=useState([]);
  const [plansJson,setPlansJson]=useState({});
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const load=useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const [usersRes,settingsRes]=await Promise.all([
        fetch(`${API}/admin/users?limit=100000`,{headers:authHeaders()}),
        fetch(`${API}/settings`),
      ]);
      if (!usersRes.ok) throw new Error('Failed to load');
      const data=await usersRes.json(); setSubs(data.users||data);
      if (settingsRes.ok) {
        const s=await settingsRes.json();
        const raw=s.settings?.plans_json;
        try { setPlansJson(typeof raw==='string'?JSON.parse(raw):(raw||{})); } catch(e){}
      }
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);
  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  // Effective plan (expiry-aware) so a lapsed Pro subscriber is correctly
  // counted as Free, not still billed as an active subscriber.
  const effectivePlans = subs.map(u => getEffectivePlan(u.subscription_plan, u.subscription_expires));
  const planColors={elite:t.gold,pro:t.accent,basic:t.success,trial:t.purple,free:t.textMuted};
  const plans=['Elite','Pro','Basic','Trial','Free'].map(name=>{
    const key=name.toLowerCase();
    const count=effectivePlans.filter(p=>p===key).length;
    const price=Number(plansJson?.[key]?.price)||0;
    return {name,count,price,color:planColors[key]||t.textMuted};
  });
  const totalRevenue=plans.reduce((a,p)=>a+p.price*p.count,0);
  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))', gap:16, marginBottom:28 }}>
        {plans.map(p=>(
          <div key={p.name} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20 }}>
            <div style={{ fontSize:13, color:t.textMuted, marginBottom:4 }}>{p.name} Plan</div>
            <div style={{ fontSize:32, fontWeight:900, color:p.color }}>{p.count}</div>
            <div style={{ fontSize:12, color:t.textMuted }}>{p.price>0?fmt(p.price)+'/mo each':(p.name==='Trial'?'Free trial':'No active subscription')}</div>
            {p.price>0&&<div style={{ fontSize:13, fontWeight:700, color:p.color, marginTop:8 }}>{fmt(p.price*p.count)}/mo</div>}
          </div>
        ))}
      </div>
      <div style={{ background:t.bgCard, border:`2px solid ${t.gold}`, borderRadius:16, padding:24 }}>
        <div style={{ fontSize:14, color:t.textMuted }}>Total Subscription Revenue (live MRR)</div>
        <div style={{ fontSize:36, fontWeight:900, color:t.gold, marginTop:6 }}>{fmt(totalRevenue)}/mo</div>
        <div style={{ fontSize:13, color:t.textMuted, marginTop:4 }}>From {subs.length} total users · expired subscriptions excluded, prices live from Pricing &amp; Plans settings</div>
      </div>
    </div>
  );
};

// ─── NEW: BULK MESSAGING SECTION ──────────────────────────────────────────────
const MessagingSection = ({ t }) => {
  const [showModal, setShowModal] = useState(false);
  const [history,   setHistory]   = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [runningAlerts, setRunningAlerts] = useState(null);
  const [alertResult,   setAlertResult]   = useState('');
  const [alertOk,       setAlertOk]       = useState(true);

  const runJobAlertsNow = async (type) => {
    setRunningAlerts(type); setAlertResult('');
    try {
      const res = await fetch(`${API}/admin/run-job-alerts`, { method:'POST', headers:authHeaders(), body:JSON.stringify({ type }) });
      const data = await res.json();
      setAlertOk(res.ok);
      setAlertResult(res.ok ? data.message : (data.message||'Failed to run'));
    } catch(e) { setAlertOk(false); setAlertResult('Failed to reach the server.'); }
    finally { setRunningAlerts(null); }
  };

  useEffect(()=>{
    // Load message history from notifications sent by admin
    (async()=>{
      try {
        const res=await fetch(`${API}/admin/message-history`,{headers:authHeaders()});
        if (res.ok) { const data=await res.json(); setHistory(data.messages||[]); }
      } catch(e){}
      finally{ setLoading(false); }
    })();
  },[]);

  const SEGMENT_INFO = {
    all:        { label:'All Users',           icon:'👥', color:t.accent },
    active:     { label:'Active Subscribers',  icon:'✅', color:t.success },
    trial:      { label:'Trial Users',         icon:'🆓', color:t.purple },
    expired:    { label:'Expired / Inactive',  icon:'⏰', color:t.danger },
    influencers:{ label:'All Influencers',     icon:'⭐', color:t.gold },
  };

  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:24 }}>
        <div>
          <div style={{ fontSize:16, fontWeight:800, color:t.text }}>Bulk Messaging</div>
          <div style={{ fontSize:13, color:t.textMuted, marginTop:3 }}>Send notifications to user segments. Messages appear in their dashboard notification feed and are emailed to them.</div>
        </div>
        <button onClick={()=>setShowModal(true)}
          style={{ padding:'11px 22px', borderRadius:10, border:'none', background:t.accent, color:'#fff', cursor:'pointer', fontSize:14, fontWeight:700 }}>
          📢 New Message
        </button>
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:14, padding:'18px 20px', marginBottom:24 }}>
        <div style={{ fontSize:14, fontWeight:700, color:t.text, marginBottom:4 }}>📬 Job Alerts & Weekly Digest</div>
        <div style={{ fontSize:12, color:t.textMuted, marginBottom:14 }}>
          Daily alerts run automatically at 7:00 AM WAT, and the weekly digest every Monday at 8:00 AM WAT, for users who've opted in under their Notification Preferences. Trigger a batch manually here to test.
        </div>
        <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
          <button onClick={()=>runJobAlertsNow('daily')} disabled={!!runningAlerts}
            style={{ padding:'9px 18px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bg, color:t.text, cursor:runningAlerts?'wait':'pointer', fontSize:12, fontWeight:700 }}>
            {runningAlerts==='daily' ? 'Running…' : '▶️ Run Daily Job Alerts Now'}
          </button>
          <button onClick={()=>runJobAlertsNow('weekly')} disabled={!!runningAlerts}
            style={{ padding:'9px 18px', borderRadius:9, border:`1px solid ${t.border}`, background:t.bg, color:t.text, cursor:runningAlerts?'wait':'pointer', fontSize:12, fontWeight:700 }}>
            {runningAlerts==='weekly' ? 'Running…' : '▶️ Run Weekly Digest Now'}
          </button>
        </div>
        {alertResult && <div style={{ marginTop:12, fontSize:12, color:alertOk?t.success:t.danger }}>{alertResult}</div>}
      </div>

      {/* Segment quick cards */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))', gap:12, marginBottom:28 }}>
        {Object.entries(SEGMENT_INFO).map(([key,seg])=>(
          <div key={key} onClick={()=>setShowModal(true)} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:14, padding:16, cursor:'pointer', transition:'border 0.15s' }}
            onMouseEnter={e=>e.currentTarget.style.borderColor=seg.color}
            onMouseLeave={e=>e.currentTarget.style.borderColor=t.border}>
            <div style={{ fontSize:24, marginBottom:8 }}>{seg.icon}</div>
            <div style={{ fontSize:13, fontWeight:700, color:t.text }}>{seg.label}</div>
            <div style={{ fontSize:11, color:seg.color, fontWeight:600, marginTop:4 }}>Click to message →</div>
          </div>
        ))}
      </div>

      {/* Message history */}
      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ padding:'16px 20px', borderBottom:`1px solid ${t.border}`, display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <div style={{ fontSize:14, fontWeight:700, color:t.text }}>Message History</div>
          <div style={{ fontSize:12, color:t.textMuted }}>{history.length} sent</div>
        </div>
        {loading ? <Spinner t={t} /> : history.length===0 ? (
          <div style={{ padding:40, textAlign:'center', color:t.textMuted, fontSize:13 }}>
            <div style={{ fontSize:40, marginBottom:12 }}>📬</div>
            No messages sent yet. Click "New Message" to get started.
          </div>
        ) : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead><tr style={{ borderBottom:`1px solid ${t.border}` }}>
                {['Title','Segment','Message','Sent To','Date'].map(h=>(
                  <th key={h} style={{ padding:'12px 16px', textAlign:'left', fontSize:11, fontWeight:700, color:t.textMuted, whiteSpace:'nowrap', textTransform:'uppercase', letterSpacing:0.5 }}>{h}</th>
                ))}
              </tr></thead>
              <tbody>
                {history.map((msg,i)=>{
                  const seg = SEGMENT_INFO[msg.segment]||{label:msg.segment,icon:'📢',color:t.accent};
                  return (
                    <tr key={msg.id||i} style={{ borderBottom:`1px solid ${t.border}`, background:i%2===0?'transparent':`${t.bg}66` }}>
                      <td style={{ padding:'12px 16px', fontSize:13, fontWeight:700, color:t.text }}>{msg.title}</td>
                      <td style={{ padding:'12px 16px' }}>
                        <span style={{ fontSize:12, fontWeight:600, color:seg.color }}>{seg.icon} {seg.label}</span>
                      </td>
                      <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted, maxWidth:300, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{msg.message}</td>
                      <td style={{ padding:'12px 16px', fontSize:13, fontWeight:600, color:t.accent }}>{msg.recipients_count||'-'}</td>
                      <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted }}>{fmtDate(msg.created_at||msg.sent_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && <BulkMessageModal onClose={()=>setShowModal(false)} t={t} />}
    </div>
  );
};

// ─── LINKEDIN MARKETING CONTENT SECTION ────────────────────────────────────────
// Generates posts in VipRemota's own brand voice (promoting the platform
// itself, adapted per platform) - distinct from the per-subscriber Content
// Calendar, which writes as the individual user about their own career.
const MC_PLATFORM_INFO = {
  linkedin:  { label:'LinkedIn',    icon:'💼' },
  twitter:   { label:'X / Twitter', icon:'✖️' },
  instagram: { label:'Instagram',   icon:'📸' },
  threads:   { label:'Threads',     icon:'🧵' },
  medium:    { label:'Medium',      icon:'📰' },
  quora:     { label:'Quora',       icon:'❓' },
  reddit:    { label:'Reddit',      icon:'👽' },
  substack:  { label:'Substack',    icon:'✉️' },
};

const MarketingContentSection = ({ t }) => {
  const [error,       setError]       = useState('');

  // Copy-prompt + paste-back flow: no AI call happens on this page
  // anymore. The admin copies a prompt, runs it in Gemini's own free chat
  // app (which writes the posts AND generates the images natively, at
  // zero cost to VipRemota's billed API keys), then pastes the JSON block
  // back in to save it. The list below is read-only (no generate/
  // regenerate buttons, that workflow is gone) - just a way to actually
  // see and copy what got saved, since without it a saved post is
  // invisible and unusable. See backend/routes/adminRoutes.js
  // marketing-content routes.
  const [days, setDays] = useState(31);
  const [month, setMonth] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);
  const [buildingPrompt, setBuildingPrompt] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState('');

  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [activeTab, setActiveTab] = useState({});
  const [copiedField, setCopiedField] = useState('');
  const [clearing, setClearing] = useState(false);

  const loadPosts = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin/marketing-content/history`, { headers: authHeaders() });
      if (res.ok) { const data = await res.json(); setPosts(data.posts || []); }
    } catch (e) {}
    finally { setLoadingPosts(false); }
  }, []);

  useEffect(() => { loadPosts(); }, [loadPosts]);

  const copyPrompt = async () => {
    setBuildingPrompt(true); setError('');
    try {
      const qs = new URLSearchParams({ days: String(days), ...(month.trim() ? { month: month.trim() } : {}) });
      const res = await fetch(`${API}/admin/marketing-content/prompt-template?${qs}`, { headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to build prompt');
      await navigator.clipboard.writeText(data.prompt);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    } catch (e) { setError(e.message); }
    finally { setBuildingPrompt(false); }
  };

  const importPosts = async () => {
    setImporting(true); setError(''); setImportMsg('');
    try {
      // Admins may paste the whole Gemini reply, including the ```json
      // fence and the image labels below it, pull out just the JSON block.
      const match = pasteText.match(/\{[\s\S]*\}/);
      if (!match) throw new Error('Could not find a JSON object in what you pasted. Copy the whole ```json block from Gemini\'s reply.');
      const parsed = JSON.parse(match[0]);
      const res = await fetch(`${API}/admin/marketing-content/import`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ posts: parsed.posts, month: month.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Import failed');
      setImportMsg(data.message);
      setPasteText('');
      loadPosts();
    } catch (e) { setError(e.message || 'Could not parse that as valid JSON.'); }
    finally { setImporting(false); }
  };

  const clearPosts = async (scopeMonth) => {
    const label = scopeMonth ? `all saved posts for "${scopeMonth}"` : 'ALL saved posts (every month)';
    if (!window.confirm(`Clear ${label}? This can't be undone.`)) return;
    setClearing(true); setError('');
    try {
      const qs = scopeMonth ? `?month=${encodeURIComponent(scopeMonth)}` : '';
      const res = await fetch(`${API}/admin/marketing-content/clear${qs}`, { method: 'DELETE', headers: authHeaders() });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Clear failed');
      setImportMsg(data.message);
      loadPosts();
    } catch (e) { setError(e.message); }
    finally { setClearing(false); }
  };

  const copy = (text, field) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      setTimeout(() => setCopiedField(''), 1500);
    });
  };

  // Group saved posts by their month tag (oldest posts, saved before this
  // feature existed, have no month - grouped under "Unlabeled"), each
  // group's posts sorted by day so Day 1 always leads.
  const groupedPosts = (() => {
    const groups = {};
    posts.forEach(p => {
      const key = p.month || 'Unlabeled';
      if (!groups[key]) groups[key] = [];
      groups[key].push(p);
    });
    Object.values(groups).forEach(list => list.sort((a, b) => (a.day || 0) - (b.day || 0)));
    return groups;
  })();
  const monthLabels = Object.keys(groupedPosts);

  return (
    <div style={{ padding:28 }}>
      <div style={{ marginBottom:20 }}>
        <div style={{ fontSize:16, fontWeight:800, color:t.text }}>Marketing Content Generator</div>
        <div style={{ fontSize:13, color:t.textMuted, marginTop:3 }}>Career advice content in VipRemota's brand voice, written Nigeria-first for LinkedIn, X, Instagram, Threads, Medium, Quora, Reddit and Substack at once, each adapted to how content actually spreads on that platform, rotating across job-seeking tips, interview prep, application strategy, scam warnings and more. Generation runs for free in Gemini's own chat app instead of the site's billed API - copy the prompt, paste the result back in to save and browse it here.</div>
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20, marginBottom:20 }}>
        <div style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:12 }}>Step 1 - Copy the prompt</div>
        <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap', marginBottom:14 }}>
          <label style={{ fontSize:13, color:t.textMuted }}>Days to generate</label>
          <input type="number" min="1" max="31" value={days} onChange={e=>setDays(Math.min(31, Math.max(1, Number(e.target.value)||1)))}
            style={{ width:70, padding:'8px 10px', borderRadius:8, border:`1px solid ${t.border}`, background:t.bg, color:t.text, fontSize:13, fontFamily:'inherit' }} />
          <label style={{ fontSize:13, color:t.textMuted }}>Month</label>
          <input type="text" value={month} onChange={e=>setMonth(e.target.value)} placeholder="e.g. October 2026"
            style={{ width:150, padding:'8px 10px', borderRadius:8, border:`1px solid ${t.border}`, background:t.bg, color:t.text, fontSize:13, fontFamily:'inherit' }} />
          <button onClick={copyPrompt} disabled={buildingPrompt}
            style={{ padding:'11px 22px', borderRadius:10, border:'none', background:buildingPrompt?t.border:t.accent, color:buildingPrompt?t.textMuted:'#fff', cursor:buildingPrompt?'not-allowed':'pointer', fontSize:14, fontWeight:700, whiteSpace:'nowrap' }}>
            {buildingPrompt ? '⏳ Building...' : promptCopied ? '✅ Copied!' : `📋 Copy ${days}-Day Prompt`}
          </button>
        </div>
        <p style={{ fontSize:12, color:t.textFaint, lineHeight:1.7, margin:0 }}>
          Paste this into <a href="https://gemini.google.com" target="_blank" rel="noreferrer" style={{ color:t.accent }}>Gemini's chat app</a>. It will write all {days} days as one JSON block, then generate an actual image for each post right in the same conversation, no separate step needed. Save/download the images from the chat yourself once it's done.
        </p>
      </div>

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:20, marginBottom:24 }}>
        <div style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:12 }}>Step 2 - Paste Gemini's reply back in</div>
        <textarea value={pasteText} onChange={e=>setPasteText(e.target.value)}
          placeholder="Paste Gemini's full reply here (the ```json block and everything else - only the JSON part gets used)"
          style={{ width:'100%', minHeight:120, padding:'12px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bg, color:t.text, fontSize:13, fontFamily:'monospace', resize:'vertical', boxSizing:'border-box', marginBottom:12 }} />
        <button onClick={importPosts} disabled={importing || !pasteText.trim()}
          style={{ padding:'11px 22px', borderRadius:10, border:'none', background:(importing||!pasteText.trim())?t.border:t.accent, color:(importing||!pasteText.trim())?t.textMuted:'#fff', cursor:(importing||!pasteText.trim())?'not-allowed':'pointer', fontSize:14, fontWeight:700 }}>
          {importing ? '⏳ Saving...' : '💾 Save Record'}
        </button>
        {importMsg && <span style={{ marginLeft:12, fontSize:13, color:t.success, fontWeight:600 }}>✅ {importMsg}</span>}
      </div>

      {error && (
        <div style={{ background:t.dangerBg, border:`1px solid ${t.danger}`, borderRadius:10, padding:'12px 14px', marginBottom:20, color:t.danger, fontSize:13, fontWeight:600 }}>
          ⚠️ {error}
        </div>
      )}

      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12, flexWrap:'wrap', gap:10 }}>
        <div style={{ fontSize:13, fontWeight:700, color:t.text }}>Saved Posts {posts.length > 0 && `(${posts.length})`}</div>
        {posts.length > 0 && (
          <button onClick={()=>clearPosts(null)} disabled={clearing}
            style={{ padding:'6px 12px', borderRadius:8, border:`1px solid ${t.danger}`, background:'none', color:t.danger, cursor:clearing?'not-allowed':'pointer', fontSize:12, fontWeight:600 }}>
            {clearing ? 'Clearing...' : '🗑️ Clear All Saved Posts'}
          </button>
        )}
      </div>

      {loadingPosts ? <Spinner t={t} /> : posts.length === 0 ? (
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:36, textAlign:'center' }}>
          <div style={{ fontSize:13, color:t.textMuted }}>Nothing saved yet - copy a prompt above, run it in Gemini, then paste the result back in.</div>
        </div>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:22 }}>
          {monthLabels.map(label => (
            <div key={label}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                <div style={{ fontSize:12, fontWeight:700, color:t.textMuted, textTransform:'uppercase', letterSpacing:0.5 }}>
                  📅 {label} ({groupedPosts[label].length})
                </div>
                {label !== 'Unlabeled' && (
                  <button onClick={()=>clearPosts(label)} disabled={clearing}
                    style={{ padding:'4px 10px', borderRadius:7, border:`1px solid ${t.border}`, background:'none', color:t.textMuted, cursor:clearing?'not-allowed':'pointer', fontSize:11, fontWeight:600 }}>
                    🗑️ Clear {label}
                  </button>
                )}
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                {groupedPosts[label].map(post => {
                  const isOpen = expandedId === post.id;
                  const platforms = post.platforms || {};
                  const availablePlatforms = Object.keys(MC_PLATFORM_INFO).filter(p => platforms[p]);
                  const currentTab = activeTab[post.id] || availablePlatforms[0] || 'linkedin';
                  const currentText = platforms[currentTab] || '';
                  return (
                    <div key={post.id} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:12, overflow:'hidden' }}>
                      <button onClick={()=>setExpandedId(isOpen ? null : post.id)}
                        style={{ width:'100%', display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, padding:'12px 16px', background:'none', border:'none', cursor:'pointer', textAlign:'left' }}>
                        <span style={{ fontSize:13, fontWeight:700, color:t.text }}>
                          {post.day ? `Day ${post.day} - ` : ''}{post.content_type || 'Unspecified'}
                        </span>
                        <span style={{ display:'flex', alignItems:'center', gap:10 }}>
                          <span style={{ fontSize:11, color:t.textFaint }}>{fmtDate(post.created_at)}</span>
                          <span style={{ fontSize:12, color:t.textMuted }}>{isOpen ? '▲' : '▼'}</span>
                        </span>
                      </button>

                      {isOpen && (
                        <div style={{ padding:'0 16px 16px' }}>
                          {availablePlatforms.length > 1 && (
                            <div style={{ display:'flex', gap:4, marginBottom:12, background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:4, width:'fit-content' }}>
                              {availablePlatforms.map(p => (
                                <button key={p} onClick={()=>setActiveTab(prev=>({...prev,[post.id]:p}))}
                                  style={{ padding:'6px 12px', borderRadius:8, border:'none', cursor:'pointer', fontSize:12, fontWeight:700,
                                    background:currentTab===p?t.accent:'transparent', color:currentTab===p?'#fff':t.textMuted }}>
                                  {MC_PLATFORM_INFO[p].icon} {MC_PLATFORM_INFO[p].label}
                                </button>
                              ))}
                            </div>
                          )}
                          {currentTab === 'medium' && post.medium_title && (
                            <div style={{ fontSize:14, fontWeight:800, color:t.text, marginBottom:8 }}>📰 {post.medium_title}</div>
                          )}
                          {currentTab === 'medium' && post.medium_tags?.length > 0 && (
                            <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:10 }}>
                              {post.medium_tags.map((tag,i) => <span key={i} style={{ fontSize:11, fontWeight:600, color:t.textMuted, background:t.bg, border:`1px solid ${t.border}`, borderRadius:100, padding:'3px 10px' }}>{tag}</span>)}
                            </div>
                          )}
                          {currentTab === 'quora' && post.quora_question && (
                            <div style={{ fontSize:13, fontWeight:700, color:t.accent, marginBottom:8 }}>❓ {post.quora_question}</div>
                          )}
                          {currentTab === 'reddit' && post.reddit_subreddit && (
                            <div style={{ fontSize:12, fontWeight:700, color:t.textMuted, marginBottom:8 }}>👽 Suggested: {post.reddit_subreddit} (always check that community's own rules first)</div>
                          )}
                          {currentTab === 'substack' && post.substack_title && (
                            <div style={{ fontSize:14, fontWeight:800, color:t.text, marginBottom:8 }}>✉️ {post.substack_title}</div>
                          )}
                          <div style={{ background:t.bg, border:`1px solid ${t.border}`, borderRadius:10, padding:'14px 16px', marginBottom:10, whiteSpace:'pre-wrap', fontSize:13, color:t.text, lineHeight:1.7 }}>
                            {currentText}
                          </div>
                          {['linkedin','twitter','instagram'].includes(currentTab) && post.hashtags?.length > 0 && (
                            <div style={{ display:'flex', gap:8, flexWrap:'wrap', marginBottom:10 }}>
                              {post.hashtags.map((tag,i) => <span key={i} style={{ fontSize:12, fontWeight:600, color:t.accent }}>{tag}</span>)}
                            </div>
                          )}
                          {post.image_prompt && (
                            <div style={{ background:t.accentBg, border:`1px solid ${t.accent}30`, borderRadius:10, padding:'10px 14px', marginBottom:10 }}>
                              <div style={{ fontSize:11, fontWeight:700, color:t.accent, marginBottom:4, textTransform:'uppercase', letterSpacing:0.5 }}>🎨 Image Prompt (image itself is in your Gemini chat)</div>
                              <div style={{ fontSize:12, color:t.textMuted, lineHeight:1.6 }}>{post.image_prompt}</div>
                            </div>
                          )}
                          <button onClick={()=>copy(currentText, `${post.id}-${currentTab}`)}
                            style={{ padding:'7px 14px', borderRadius:8, border:`1px solid ${t.border}`, background:'none', color:t.text, cursor:'pointer', fontSize:12, fontWeight:600 }}>
                            {copiedField===`${post.id}-${currentTab}` ? '✅ Copied!' : `📋 Copy ${MC_PLATFORM_INFO[currentTab]?.label || 'Post'}`}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── SETTINGS SECTION ─────────────────────────────────────────────────────────
// Defined at module scope (not inside SettingsSection) so their identity
// stays stable across re-renders - a component redefined inline inside its
// parent's render body gets a new function reference every render, which
// makes React unmount/remount the DOM node on every keystroke and drops
// input focus after a single character.
const AssetRow=({label,sublabel,url,setUrl,field,accept='image/*',t,uploading,handleUpload})=>{
  const fileRef=useRef();
  return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 0',borderBottom:`1px solid ${t.border}`,gap:12,flexWrap:'wrap'}}>
      <div style={{flex:1}}>
        <div style={{fontSize:14,fontWeight:600,color:t.text}}>{label}</div>
        <div style={{fontSize:12,color:t.textMuted,marginTop:2}}>{sublabel}</div>
        {url&&<div style={{fontSize:11,color:t.success,marginTop:4}}>✅ Uploaded</div>}
      </div>
      <div style={{display:'flex',gap:8,alignItems:'center'}}>
        {url&&<img src={url} alt={label} onError={e=>e.target.style.display='none'} style={{width:40,height:40,borderRadius:8,objectFit:'contain',border:`1px solid ${t.border}`,background:t.bg}}/>}
        <input ref={fileRef} type="file" accept={accept} style={{display:'none'}} onChange={e=>handleUpload(field,e.target.files[0],setUrl)}/>
        <button onClick={()=>fileRef.current.click()} disabled={uploading[field]} style={{padding:'8px 16px',borderRadius:9,border:`1px solid ${t.accent}`,background:t.accentBg,color:t.accent,cursor:uploading[field]?'wait':'pointer',fontSize:13,fontWeight:600,whiteSpace:'nowrap'}}>
          {uploading[field]?'⏳ Uploading...':url?'🔄 Replace':'⬆️ Upload'}
        </button>
        {url&&<button onClick={()=>setUrl('')} style={{padding:'8px 12px',borderRadius:9,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:13,fontWeight:600}}>✕</button>}
      </div>
    </div>
  );
};

const ApiKeyRow=({keyId,label,isText=false,testable=false,provider,live=false,t,apiKeys,setApiKeys,visibleKeys,setVisibleKeys,testingApi,testResults,testMessages,handleTestApi})=>{
  const isV=visibleKeys[keyId]; const isTesting=testingApi[keyId]; const result=testResults[keyId]; const msg=testMessages[keyId];
  const iStyle={width:'100%',padding:'10px 13px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:13,boxSizing:'border-box',outline:'none',fontFamily:'Inter,sans-serif'};
  return (
    <div style={{marginBottom:16}}>
      <FL label={label} t={t}/>
      <div style={{display:'flex',gap:8}}>
        <div style={{flex:1,position:'relative'}}>
          <input type={isText||isV?'text':'password'} value={apiKeys[keyId]} onChange={e=>setApiKeys(p=>({...p,[keyId]:e.target.value}))} placeholder={isText?`Enter ${label}`:'sk-••••••••'} style={{...iStyle,paddingRight:44}}/>
          {!isText&&<button onClick={()=>setVisibleKeys(p=>({...p,[keyId]:!p[keyId]}))} style={{position:'absolute',right:0,top:'50%',transform:'translateY(-50%)',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',background:'none',border:'none',cursor:'pointer',fontSize:16,color:t.textMuted}}>{isV?'🙈':'👁️'}</button>}
        </div>
        {testable && (
          <button onClick={()=>handleTestApi(keyId,provider)} disabled={isTesting||!apiKeys[keyId]}
            style={{padding:'10px 14px',borderRadius:9,border:`1px solid ${result==='success'?t.success:result==='error'?t.danger:t.border}`,background:result==='success'?t.successBg:result==='error'?t.dangerBg:'none',color:result==='success'?t.success:result==='error'?t.danger:t.textMuted,cursor:isTesting||!apiKeys[keyId]?'not-allowed':'pointer',fontSize:12,fontWeight:600,whiteSpace:'nowrap',minWidth:80}}>
            {isTesting?'Testing...':result==='success'?'✅ OK':result==='error'?'❌ Fail':'Test'}
          </button>
        )}
      </div>
      {!live && <p style={{fontSize:11,color:t.textFaint,marginTop:5}}>⚠️ Not yet integrated into the platform's live code, saving this has no effect on functionality yet.</p>}
      {msg && <p style={{fontSize:11,color:result==='success'?t.success:t.danger,marginTop:5}}>{msg}</p>}
    </div>
  );
};

const SettingsSection = ({ t, isSuperAdmin, initialTab }) => {
  const [activeTab, setActiveTab] = useState(initialTab || 'site');
  const [saving,    setSaving]    = useState(false);
  const [savedMsg,  setSavedMsg]  = useState('');
  const [loading,   setLoading]   = useState(true);

  // ── Security tab: self-service change-password - separate state/flow from
  // the shared site-settings save() below, since it hits its own endpoint
  // and shouldn't be tangled up with the "Save Changes" button on every
  // other tab. ─────────────────────────────────────────────────────────────
  const [pwForm, setPwForm]       = useState({ current:'', next:'', confirm:'' });
  const [pwShow, setPwShow]       = useState({ current:false, next:false, confirm:false });
  const [pwSaving, setPwSaving]   = useState(false);
  const [pwMsg, setPwMsg]         = useState(null); // { type:'success'|'error', text }

  const [siteName,          setSiteName]          = useState('VipRemota');
  const [siteTagline,       setSiteTagline]       = useState("Africa's Verified Remote Job Platform");
  const [supportWhatsapp,   setSupportWhatsapp]   = useState('');
  const [whatsappWidgetOn,  setWhatsappWidgetOn]  = useState(true);
  const [whatsappWidgetMsg, setWhatsappWidgetMsg] = useState("Hi VipRemota, I'd like some help.");
  const [supportEmail,      setSupportEmail]      = useState('support@vipremota.com');
  const [trialDays,         setTrialDays]         = useState('7');
  const [referralCredit,    setReferralCredit]    = useState('200');
  const [minWithdrawal,     setMinWithdrawal]     = useState('5000');
  const [payoutDay,         setPayoutDay]         = useState('1');
  const [whatsappOtp,       setWhatsappOtp]       = useState(true);
  const [maintenanceMode,   setMaintenanceMode]   = useState(false);
  const [maintenanceMsg,    setMaintenanceMsg]    = useState('We are performing scheduled maintenance. We will be back shortly.');
  const [couponDiscountPct, setCouponDiscountPct] = useState('10');
  const [couponCommissionPct,setCouponCommissionPct]=useState('15');

  const [logoLightUrl, setLogoLightUrl] = useState('');
  const [logoDarkUrl,  setLogoDarkUrl]  = useState('');
  const [faviconUrl,   setFaviconUrl]   = useState('');
  const [pwaIconUrl,   setPwaIconUrl]   = useState('');
  const [ogImageUrl,   setOgImageUrl]   = useState('');
  const [emailLogoUrl, setEmailLogoUrl] = useState('');
  const [appIconUrl,   setAppIconUrl]   = useState('');
  const [uploading,    setUploading]    = useState({});

  // cv_per_month / coverletter_per_month are the REAL enforced limits (-1 =
  // unlimited) - checkCVLimit() on the backend reads these directly, so
  // setting them here isn't just display copy, it's the actual gate a
  // user hits. The "AI CV Builder" / "AI Cover Letter Builder" lines are
  // deliberately NOT part of the free-text features list below - they're
  // auto-generated on the pricing page from these two numbers, so there is
  // no way for the displayed number and the enforced number to drift apart.
  const [plans, setPlans] = useState({
    trial: { name:'Free Trial', cv_per_month:2, coverletter_per_month:1, features:['Full Pro access for 7 days','Unlimited job matches','Unlimited job saves','Email Job Alerts','LinkedIn Profile Optimizer','No credit card required'] },
    basic: { name:'Basic', price:2000, popular:false, cv_per_month:5,  coverletter_per_month:3,  features:['Access to all remote job listings','Save unlimited jobs','Email Job Alerts','Referral credits','Email support'] },
    pro:   { name:'Pro',   price:5000, popular:true,  cv_per_month:30, coverletter_per_month:15, features:['Everything in Basic','Priority Email Job Alerts','Dedicated job matching','Priority support'] },
    elite: { name:'Elite', price:10000,popular:false, cv_per_month:60, coverletter_per_month:30, features:['Everything in Pro','Monthly Zoom coaching session','Verified profile badge','Early access to new features','1-on-1 career consultation','WhatsApp group access'] },
  });
  const [popularPlan, setPopularPlan] = useState('pro');
  const [quarterlyDiscPct, setQuarterlyDiscPct] = useState(17);
  const [annualDiscPct,    setAnnualDiscPct]    = useState(25);

  const [apiKeys, setApiKeys] = useState({
    flw_secret_key:'', flw_public_key:'', flw_encryption_key:'',
    paystack_secret_key:'', paystack_public_key:'',
    rapidapi_key:'', rapidapi_host:'jsearch.p.rapidapi.com',
    whatsapp_api_url:'', whatsapp_api_token:'', whatsapp_phone_number_id:'',
    payment_redirect_url:'http://localhost:3000/payment/verify', frontend_url:'http://localhost:3000',
    resend_api_key:'', resend_from_name:'VipRemota', resend_from_email:'', resend_reply_to:'',
    aws_ses_access_key_id:'', aws_ses_secret_access_key:'', aws_ses_region:'us-east-1', aws_ses_from_email:'',
  });
  const [visibleKeys, setVisibleKeys] = useState({});
  const [testingApi,  setTestingApi]  = useState({});
  const [testResults, setTestResults] = useState({});
  const [testMessages,setTestMessages]= useState({});

  const [categories, setCategories] = useState([
    {id:'tech',name:'Tech & Development',icon:'💻',active:true},{id:'design',name:'Design & Creative',icon:'🎨',active:true},
    {id:'marketing',name:'Marketing & Growth',icon:'📈',active:true},{id:'writing',name:'Writing & Content',icon:'✍️',active:true},
    {id:'support',name:'Customer Support',icon:'🎧',active:true},{id:'sales',name:'Sales & Business Dev',icon:'🤝',active:true},
    {id:'business',name:'Business & Operations',icon:'⚙️',active:true},{id:'product',name:'Product',icon:'📦',active:true},
    {id:'ea',name:'Virtual & Executive Assistant',icon:'🗂️',active:true},{id:'projectmgmt',name:'Project & Program Management',icon:'📋',active:true},
    {id:'data',name:'Data & Analytics',icon:'📊',active:true},{id:'finance',name:'Finance & Accounting',icon:'💰',active:true},
    {id:'hr',name:'HR & Recruiting',icon:'👥',active:true},{id:'education',name:'Education & Training',icon:'🎓',active:true},
  ]);
  const [newCategory, setNewCategory] = useState({name:'',icon:'🏢'});

  const [announcementText,   setAnnouncementText]   = useState('');
  const [announcementType,   setAnnouncementType]   = useState('info');
  const [announcementActive, setAnnouncementActive] = useState(false);
  const [dashboardNotice,    setDashboardNotice]    = useState('');

  const emptyAdBanner = () => ({active:false,type:'image',image_url:'',headline:'',subtext:'',cta_text:'',link_url:'',bg_color:'#1E293B',text_color:'#FFFFFF'});
  const [adBanners, setAdBanners] = useState({dashboard:emptyAdBanner(),landing:emptyAdBanner(),job_listings:emptyAdBanner()});
  const updateAdBanner = (place,field,val) => setAdBanners(p=>({...p,[place]:{...p[place],[field]:val}}));

  const [defaultCommission, setDefaultCommission] = useState('10');
  // ── Footer & Company state ──
  const [companyName,       setCompanyName]       = useState('VipRemota');
  const [companyTagline,    setCompanyTagline]    = useState("Africa's Verified Remote Job Platform");
  const [footerDescription, setFooterDescription] = useState('Helping Nigerians and Africans find legitimate remote jobs that pay in foreign currency.');
  const [footerCopyright,   setFooterCopyright]   = useState('');
  const [socialTwitter,     setSocialTwitter]     = useState('');
  const [socialLinkedin,    setSocialLinkedin]    = useState('');
  const [socialInstagram,   setSocialInstagram]   = useState('');
  const [socialFacebook,    setSocialFacebook]    = useState('');
  const [commissionMethod,  setCommissionMethod]  = useState('monthly');
  // ── Testimonials section gating (Landing Page) ──
  const [testimonialsEnabled,    setTestimonialsEnabled]    = useState(true);
  const [testimonialsLaunchDate, setTestimonialsLaunchDate] = useState('');

  // Starts empty, never fabricated defaults: these are published as real
  // customer endorsements on the live site, so until the admin actually
  // writes real ones (or the backend returns saved ones), there must be
  // nothing here that could be mistaken for genuine customer quotes.
  const [testimonials, setTestimonials] = useState([]);
  const [newTestimonial, setNewTestimonial] = useState({name:'',role:'',quote:'',stars:5});
  const [viewTestimonial, setViewTestimonial] = useState(null);
  const [testimonialPersisting, setTestimonialPersisting] = useState(false);
  // Persists testimonial changes (hide/show, delete, edit, add) immediately
  // instead of waiting for the tab's generic Save button, so the public
  // Landing Page / Dashboard reflect the change right away.
  const persistTestimonials = async (nextTestimonials) => {
    setTestimonials(nextTestimonials);
    setTestimonialPersisting(true);
    try {
      await fetch(`${API}/admin/settings`,{
        method:'POST', headers:authHeaders(),
        body:JSON.stringify({ testimonials_json:JSON.stringify(nextTestimonials) }),
      });
    } catch(e) {}
    finally { setTestimonialPersisting(false); }
  };

  // ── Legal Pages CMS (Privacy / Terms / Refund, extensible) ──
  const LEGAL_PAGE_DEFS = [
    {slug:'terms', label:'Terms of Service'},
    {slug:'privacy', label:'Privacy Policy'},
    {slug:'refund', label:'Refund Policy'},
  ];
  const [legalPages, setLegalPages] = useState({});
  const [activeLegalSlug, setActiveLegalSlug] = useState('privacy');
  const activeLegalPage = legalPages[activeLegalSlug] || (() => {
    const def = LEGAL_TABS.find(p=>p.slug===activeLegalSlug);
    return {title:def?.docTitle||'', html:legalSectionsToHtml(def?.fallback)};
  })();
  const updateActiveLegalPage = (fields) => setLegalPages(p=>({...p,[activeLegalSlug]:{...activeLegalPage,...fields,updated_at:new Date().toISOString()}}));

  // ── NEW: Message Templates state ──
  const [templates, setTemplates] = useState([
    {id:1, title:'Win Back Inactive Referrals', category:'retention', platform:'whatsapp', active:true,
      message:"Hey! It's {{influencer_name}} 👋 Just a reminder: VipRemota has fresh remote jobs paying in USD this {{month}}. Don't miss out! Use my code {{coupon_code}} to get 10% off when you re-subscribe. Sign up at {{register_url}} 🚀"},
    {id:2, title:'New Jobs Alert', category:'jobs', platform:'whatsapp', active:true,
      message:"🔥 New remote jobs just dropped on VipRemota! Companies are hiring Nigerians for USD-paying roles right now. Use my code {{coupon_code}} to get 10% off your first month. Check it out: {{register_url}}"},
    {id:3, title:'Trial Ending Reminder', category:'trial', platform:'whatsapp', active:true,
      message:"Hey! Your free trial on VipRemota ends soon. Don't lose access to verified remote jobs paying in USD 💰 Use my code {{coupon_code}} at checkout for 10% off. Subscribe here: {{register_url}}"},
    {id:4, title:'General Motivation', category:'motivation', platform:'instagram', active:true,
      message:"Remote work is real and Nigerians are getting hired every day 🌍💼 I use VipRemota to find verified remote jobs, no scams, just real opportunities. Use code {{coupon_code}} for 10% off. Link in bio ☝️"},
  ]);
  const [newTemplate, setNewTemplate] = useState({title:'',category:'retention',platform:'whatsapp',message:'',active:true});
  const [previewTemplate, setPreviewTemplate] = useState(null);

  useEffect(()=>{
    (async()=>{
      try {
        const res=await fetch(`${API}/admin/settings`,{headers:authHeaders()});
        if (!res.ok) return;
        const data=await res.json(); const s=data.settings||{};
        if(s.site_name)setSiteName(s.site_name);
        if(s.site_tagline)setSiteTagline(s.site_tagline);
        if(s.support_whatsapp)setSupportWhatsapp(s.support_whatsapp);
        if(s.whatsapp_widget_enabled!==undefined)setWhatsappWidgetOn(s.whatsapp_widget_enabled==='true');
        if(s.whatsapp_widget_message)setWhatsappWidgetMsg(s.whatsapp_widget_message);
        if(s.support_email)setSupportEmail(s.support_email);
        if(s.trial_days)setTrialDays(String(s.trial_days));
        if(s.referral_credit)setReferralCredit(String(s.referral_credit));
        if(s.min_withdrawal)setMinWithdrawal(String(s.min_withdrawal));
        if(s.payout_day)setPayoutDay(String(s.payout_day));
        if(s.whatsapp_otp_enabled!==undefined)setWhatsappOtp(s.whatsapp_otp_enabled==='true'||s.whatsapp_otp_enabled===true);
        if(s.maintenance_mode!==undefined)setMaintenanceMode(s.maintenance_mode==='true'||s.maintenance_mode===true);
        if(s.maintenance_message)setMaintenanceMsg(s.maintenance_message);
        if(s.coupon_discount_pct)setCouponDiscountPct(String(s.coupon_discount_pct));
        if(s.coupon_commission_pct)setCouponCommissionPct(String(s.coupon_commission_pct));
        if(s.logo_light_url)setLogoLightUrl(s.logo_light_url);
        if(s.logo_dark_url)setLogoDarkUrl(s.logo_dark_url);
        if(s.favicon_url)setFaviconUrl(s.favicon_url);
        if(s.pwa_icon_url)setPwaIconUrl(s.pwa_icon_url);
        if(s.og_image_url)setOgImageUrl(s.og_image_url);
        if(s.email_logo_url)setEmailLogoUrl(s.email_logo_url);
        if(s.app_icon_url)setAppIconUrl(s.app_icon_url);
        if(s.company_name)setCompanyName(s.company_name);
        if(s.company_tagline)setCompanyTagline(s.company_tagline);
        if(s.footer_description)setFooterDescription(s.footer_description);
        if(s.footer_copyright)setFooterCopyright(s.footer_copyright);
        if(s.social_twitter)setSocialTwitter(s.social_twitter);
        if(s.social_linkedin)setSocialLinkedin(s.social_linkedin);
        if(s.social_instagram)setSocialInstagram(s.social_instagram);
        if(s.social_facebook)setSocialFacebook(s.social_facebook);
        if(s.testimonials_enabled!==undefined)setTestimonialsEnabled(s.testimonials_enabled!=='false');
        if(s.testimonials_launch_date)setTestimonialsLaunchDate(s.testimonials_launch_date);
        if(s.plans_json){try{
          const p=JSON.parse(s.plans_json);
          // Backfill cv_per_month/coverletter_per_month for plans saved
          // before these fields existed, so the number inputs never show
          // blank - falls back to the same defaults the backend itself
          // uses when no override is set.
          const FALLBACK_LIMITS={trial:{cv:2,coverletter:1},basic:{cv:5,coverletter:3},pro:{cv:30,coverletter:15},elite:{cv:60,coverletter:30}};
          // Legacy saves may predate the 'trial' key entirely - backfill it
          // from the current default so Free Trial admin controls never
          // disappear just because an older save didn't include them.
          if(!p.trial) p.trial={name:'Free Trial',cv_per_month:2,coverletter_per_month:1,features:['Full Pro access for 7 days','Unlimited job matches','Unlimited job saves','Email Job Alerts','LinkedIn Profile Optimizer','No credit card required']};
          Object.keys(p).forEach(k=>{
            const fb=FALLBACK_LIMITS[k]||{cv:5,coverletter:3};
            if(p[k].cv_per_month===undefined) p[k].cv_per_month=fb.cv;
            if(p[k].coverletter_per_month===undefined) p[k].coverletter_per_month=fb.coverletter;
          });
          setPlans(p);setPopularPlan(Object.keys(p).find(k=>k!=='trial'&&p[k].popular)||'pro');
        }catch(e){}}
        if(s.quarterly_discount_pct) setQuarterlyDiscPct(Number(s.quarterly_discount_pct));
        if(s.annual_discount_pct)    setAnnualDiscPct(Number(s.annual_discount_pct));
        if(s.announcement_text)setAnnouncementText(s.announcement_text);
        if(s.announcement_type)setAnnouncementType(s.announcement_type);
        if(s.announcement_active!==undefined)setAnnouncementActive(s.announcement_active==='true'||s.announcement_active===true);
        if(s.dashboard_notice)setDashboardNotice(s.dashboard_notice);
        if(s.default_commission)setDefaultCommission(String(s.default_commission));
        if(s.commission_method)setCommissionMethod(s.commission_method);
        if(s.testimonials_json){try{setTestimonials(JSON.parse(s.testimonials_json));}catch(e){}}
        if(s.job_categories_json){try{setCategories(JSON.parse(s.job_categories_json));}catch(e){}}
        if(s.ad_banners_json){try{setAdBanners(p=>({...p,...JSON.parse(s.ad_banners_json)}));}catch(e){}}
        if(s.message_templates_json){try{setTemplates(JSON.parse(s.message_templates_json));}catch(e){}}
        if(s.legal_pages_json){try{setLegalPages(JSON.parse(s.legal_pages_json));}catch(e){}}
        if(isSuperAdmin){const keyFields=['flw_secret_key','flw_public_key','flw_encryption_key','paystack_secret_key','paystack_public_key','rapidapi_key','rapidapi_host','whatsapp_api_url','whatsapp_api_token','whatsapp_phone_number_id','payment_redirect_url','frontend_url','resend_api_key','resend_from_name','resend_from_email','resend_reply_to','aws_ses_access_key_id','aws_ses_secret_access_key','aws_ses_region','aws_ses_from_email'];const updates={};keyFields.forEach(k=>{if(s[k])updates[k]=s[k];});if(Object.keys(updates).length)setApiKeys(p=>({...p,...updates}));}
      } catch(e){}
      finally{setLoading(false);}
    })();
  },[isSuperAdmin]);

  const showSaved=(msg='Changes saved successfully!')=>{setSavedMsg(msg);setSaving(false);setTimeout(()=>setSavedMsg(''),3000);};

  const buildPayload=(tab)=>({
    site:{site_name:siteName,site_tagline:siteTagline,support_whatsapp:supportWhatsapp,whatsapp_widget_enabled:String(whatsappWidgetOn),whatsapp_widget_message:whatsappWidgetMsg,support_email:supportEmail,trial_days:trialDays,referral_credit:referralCredit,min_withdrawal:minWithdrawal,payout_day:payoutDay,whatsapp_otp_enabled:String(whatsappOtp),maintenance_mode:String(maintenanceMode),maintenance_message:maintenanceMsg,coupon_discount_pct:couponDiscountPct,coupon_commission_pct:couponCommissionPct,company_name:companyName,company_tagline:companyTagline,footer_description:footerDescription,footer_copyright:footerCopyright,social_twitter:socialTwitter,social_linkedin:socialLinkedin,social_instagram:socialInstagram,social_facebook:socialFacebook},
    brand:{logo_light_url:logoLightUrl,logo_dark_url:logoDarkUrl,favicon_url:faviconUrl,pwa_icon_url:pwaIconUrl,og_image_url:ogImageUrl,email_logo_url:emailLogoUrl,app_icon_url:appIconUrl},
    pricing:{plans_json:JSON.stringify(Object.fromEntries(Object.entries(plans).map(([k,p])=>[k,{...p,features:p.features.map(f=>f.trim()).filter(Boolean)}]))),quarterly_discount_pct:quarterlyDiscPct,annual_discount_pct:annualDiscPct},
    apikeys:apiKeys,
    categories:{job_categories_json:JSON.stringify(categories)},
    announcements:{announcement_text:announcementText,announcement_type:announcementType,announcement_active:String(announcementActive),dashboard_notice:dashboardNotice},
    ads:{ad_banners_json:JSON.stringify(adBanners)},
    commission:{default_commission:defaultCommission,commission_method:commissionMethod},
    content:{testimonials_json:JSON.stringify(testimonials),testimonials_enabled:String(testimonialsEnabled),testimonials_launch_date:testimonialsLaunchDate},
    templates:{message_templates_json:JSON.stringify(templates)},
    legal:{legal_pages_json:JSON.stringify(legalPages)},
  }[tab]||{});

  const handleSave=async()=>{
    setSaving(true);
    try {
      const res=await fetch(`${API}/admin/settings`,{method:'POST',headers:authHeaders(),body:JSON.stringify(buildPayload(activeTab))});
      if (!res.ok) throw new Error('Save failed');
      showSaved();
    } catch(e){setSaving(false);alert(e.message);}
  };

  const handleUpload=async(field,file,setUrl)=>{
    if(!file)return; setUploading(p=>({...p,[field]:true}));
    try {
      const formData=new FormData(); formData.append('file',file); formData.append('field',field);
      const res=await fetch(`${API}/admin/upload-asset`,{method:'POST',headers:{Authorization:`Bearer ${getToken()}`},body:formData});
      if(!res.ok){
        const data=await res.json().catch(()=>({}));
        throw new Error(data.message||'Upload failed');
      }
      const data=await res.json(); setUrl(data.url); showSaved('Asset uploaded!');
    } catch(e){
      // A blob: URL only exists in this browser tab - staging it as if
      // upload succeeded would silently break for every other user (and
      // this one, after a refresh) the moment it's saved. Surface the
      // real failure instead so the admin knows to retry.
      alert(e.message||'Upload failed. Please try again.');
    }
    finally{setUploading(p=>({...p,[field]:false}));}
  };

  const EXTRA_FIELD_BY_PROVIDER = {rapidapi:'rapidapi_host', ses:'aws_ses_secret_access_key'};
  const handleTestApi=async(key,provider)=>{
    setTestingApi(p=>({...p,[key]:true}));
    setTestMessages(p=>({...p,[key]:undefined}));
    try{
      const res=await fetch(`${API}/admin/test-api-key`,{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:`Bearer ${getToken()}`},
        body:JSON.stringify({provider,key:apiKeys[key],extra:apiKeys[EXTRA_FIELD_BY_PROVIDER[provider]||'rapidapi_host'],region:apiKeys.aws_ses_region}),
      });
      const data=await res.json();
      setTestResults(p=>({...p,[key]:data.success?'success':'error'}));
      setTestMessages(p=>({...p,[key]:data.message}));
    }catch(e){
      setTestResults(p=>({...p,[key]:'error'}));
      setTestMessages(p=>({...p,[key]:'Could not reach the server to test this key.'}));
    }
    setTestingApi(p=>({...p,[key]:false}));
    setTimeout(()=>{setTestResults(p=>({...p,[key]:undefined}));setTestMessages(p=>({...p,[key]:undefined}));},8000);
  };

  const iStyle=(extra={})=>({width:'100%',padding:'10px 13px',borderRadius:9,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:13,boxSizing:'border-box',outline:'none',fontFamily:'Inter,sans-serif',...extra});
  const card=(children,extra={})=><div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,padding:24,marginBottom:20,...extra}}>{children}</div>;

  // 0-4 score purely client-side, for immediate feedback as the admin
  // types - the real length/security floor is still enforced server-side
  // regardless of what this shows.
  const pwStrength = (pw) => {
    if (!pw) return { score:0, label:'', color:t.border };
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
    const levels = [
      { label:'Too short', color:t.danger },
      { label:'Weak',      color:t.danger },
      { label:'Fair',      color:t.gold   },
      { label:'Good',      color:t.gold   },
      { label:'Strong',    color:t.success},
    ];
    return { score, ...levels[score] };
  };

  const handleChangePassword = async () => {
    setPwMsg(null);
    const { current, next, confirm } = pwForm;
    if (!current || !next || !confirm) { setPwMsg({ type:'error', text:'Fill in all three fields.' }); return; }
    if (next.length < 8) { setPwMsg({ type:'error', text:'New password must be at least 8 characters.' }); return; }
    if (next === current) { setPwMsg({ type:'error', text:'New password must be different from your current password.' }); return; }
    if (next !== confirm) { setPwMsg({ type:'error', text:'New password and confirmation don\'t match.' }); return; }

    setPwSaving(true);
    try {
      const res = await fetch(`${API}/admin/change-password`, {
        method:'PUT', headers:authHeaders(),
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json();
      if (!res.ok) { setPwMsg({ type:'error', text: data.message || 'Failed to change password' }); return; }
      setPwForm({ current:'', next:'', confirm:'' });
      // The password change just revoked every token for this account,
      // including the one this tab is using (see adminAuth.js
      // adminProtect) - continuing to use it would just start failing on
      // the next request, so log out proactively with a clear reason
      // instead of leaving the admin logged in on a technicality until
      // their next click fails.
      setPwMsg({ type:'success', text:'Password changed. Signing you out for security - please log back in with your new password…' });
      setTimeout(() => performLogout({ scope:'admin', redirectTo:'/admin/login' }), 1800);
      return;
    } catch (e) {
      setPwMsg({ type:'error', text:'Network error - please try again.' });
    } finally {
      setPwSaving(false);
    }
  };

  const PLACEHOLDER_LEGEND = [
    ['{{influencer_name}}','Influencer\'s name (e.g. Linda)'],
    ['{{coupon_code}}','Their unique coupon code (e.g. LINDA20)'],
    ['{{discount_pct}}','Discount % (from settings)'],
    ['{{platform_name}}','VipRemota'],
    ['{{month}}','Current month (e.g. July)'],
    ['{{register_url}}','vipremota.com/register'],
  ];

  const previewMessage=(msg)=>{
    const now=new Date();
    return msg
      .replace(/{{influencer_name}}/g,'Linda')
      .replace(/{{coupon_code}}/g,'LINDA20')
      .replace(/{{discount_pct}}/g,couponDiscountPct)
      .replace(/{{platform_name}}/g,'VipRemota')
      .replace(/{{month}}/g,now.toLocaleString('default',{month:'long'}))
      .replace(/{{register_url}}/g,'vipremota.com/register');
  };

  const TABS=[
    {id:'security',label:'Security',icon:'🔒'},
    {id:'site',label:'Site Settings',icon:'🌐'},
    {id:'brand',label:'Brand Assets',icon:'🎨'},
    {id:'pricing',label:'Pricing & Plans',icon:'💳'},
    ...(isSuperAdmin?[{id:'apikeys',label:'Payment & API Keys',icon:'🔑'}]:[]),
    {id:'categories',label:'Job Categories',icon:'📂'},
    {id:'announcements',label:'Announcements',icon:'📢'},
    {id:'ads',label:'Advertisements',icon:'📣'},
    {id:'commission',label:'Commission',icon:'💰'},
    {id:'templates',label:'Message Templates',icon:'📝'},
    {id:'content',label:'Testimonials',icon:'💬'},
    {id:'legal',label:'Legal Pages',icon:'📄'},
  ];


  const renderTab=()=>{
    switch(activeTab){
      case 'security': return (
        <div>
          <SectionHeader title="Security" sub="Manage your own admin account password" t={t}/>

          {card(<>
            <div style={{display:'flex',alignItems:'center',gap:14,marginBottom:22,paddingBottom:20,borderBottom:`1px solid ${t.border}`}}>
              <div style={{width:48,height:48,borderRadius:'50%',background:t.accentBg,display:'flex',alignItems:'center',justifyContent:'center',fontSize:20,fontWeight:800,color:t.accent,flexShrink:0}}>
                {(localStorage.getItem('vr-admin-name')||'A').charAt(0).toUpperCase()}
              </div>
              <div style={{minWidth:0}}>
                <div style={{fontSize:15,fontWeight:700,color:t.text}}>{localStorage.getItem('vr-admin-name')||'Admin'}</div>
                <div style={{fontSize:13,color:t.textMuted}}>{localStorage.getItem('vr-admin-email')||''}</div>
              </div>
              <span style={{marginLeft:'auto',fontSize:11,fontWeight:700,padding:'5px 12px',borderRadius:20,background:t.accentBg,color:t.accent,textTransform:'capitalize',whiteSpace:'nowrap'}}>
                {localStorage.getItem('vr-admin-role')||'admin'}
              </span>
            </div>

            <div style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:4}}>Change Password</div>
            <div style={{fontSize:12,color:t.textMuted,marginBottom:20}}>Choose something you don't use anywhere else. You'll need your current password to confirm the change.</div>

            {pwMsg && (
              <div style={{
                background: pwMsg.type==='success' ? t.successBg : t.dangerBg,
                border: `1px solid ${pwMsg.type==='success' ? t.success : t.danger}`,
                color: pwMsg.type==='success' ? t.success : t.danger,
                borderRadius:10, padding:'11px 14px', fontSize:13, fontWeight:600, marginBottom:18,
                display:'flex', alignItems:'center', gap:8,
              }}>
                <span>{pwMsg.type==='success' ? '✅' : '⚠️'}</span>{pwMsg.text}
              </div>
            )}

            {[
              { key:'current', label:'Current Password', placeholder:'Enter your current password' },
              { key:'next',    label:'New Password',      placeholder:'At least 8 characters' },
              { key:'confirm', label:'Confirm New Password', placeholder:'Re-enter your new password' },
            ].map(f=>(
              <div key={f.key} style={{marginBottom: f.key==='next' ? 8 : 18}}>
                <label style={{fontSize:12,fontWeight:700,color:t.textMuted,marginBottom:6,display:'block'}}>{f.label}</label>
                <div style={{position:'relative'}}>
                  <input
                    type={pwShow[f.key] ? 'text' : 'password'}
                    value={pwForm[f.key]}
                    onChange={e=>setPwForm(p=>({...p,[f.key]:e.target.value}))}
                    onKeyDown={e=>e.key==='Enter' && handleChangePassword()}
                    placeholder={f.placeholder}
                    autoComplete={f.key==='current' ? 'current-password' : 'new-password'}
                    style={iStyle({paddingRight:40})}
                  />
                  <button type="button" onClick={()=>setPwShow(s=>({...s,[f.key]:!s[f.key]}))}
                    style={{position:'absolute',right:0,top:'50%',transform:'translateY(-50%)',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',background:'none',border:'none',cursor:'pointer',fontSize:15,color:t.textMuted}}>
                    {pwShow[f.key] ? '🙈' : '👁️'}
                  </button>
                </div>
                {f.key==='confirm' && pwForm.confirm && (
                  <div style={{fontSize:11,fontWeight:600,marginTop:6,color: pwForm.confirm===pwForm.next ? t.success : t.danger}}>
                    {pwForm.confirm===pwForm.next ? '✓ Passwords match' : '✗ Passwords don\'t match'}
                  </div>
                )}
              </div>
            ))}

            {/* Live strength meter for the new-password field */}
            {pwForm.next && (
              <div style={{marginBottom:20}}>
                <div style={{display:'flex',gap:4,marginBottom:6}}>
                  {[0,1,2,3].map(i=>(
                    <div key={i} style={{flex:1,height:4,borderRadius:2,background: i < pwStrength(pwForm.next).score ? pwStrength(pwForm.next).color : t.border,transition:'background 0.2s'}}/>
                  ))}
                </div>
                <div style={{fontSize:11,fontWeight:700,color:pwStrength(pwForm.next).color}}>{pwStrength(pwForm.next).label}</div>
              </div>
            )}

            <button onClick={handleChangePassword} disabled={pwSaving}
              style={{padding:'11px 28px',borderRadius:10,border:'none',background:pwSaving?t.border:t.accent,color:pwSaving?t.textMuted:'#fff',cursor:pwSaving?'not-allowed':'pointer',fontSize:14,fontWeight:700,transition:'all 0.2s'}}>
              {pwSaving ? '⏳ Updating…' : '🔒 Update Password'}
            </button>
          </>)}

          {card(<>
            <div style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:10}}>💡 Good password hygiene</div>
            <ul style={{margin:0,paddingLeft:18,color:t.textMuted,fontSize:12,lineHeight:1.9}}>
              <li>Use a unique password you don't reuse on any other site.</li>
              <li>Longer is stronger: aim for 12+ characters with a mix of letters, numbers and symbols.</li>
              <li>Consider a password manager instead of trying to memorize a complex one.</li>
              <li>If you ever suspect your account was accessed without your knowledge, change your password immediately and let a superadmin know.</li>
            </ul>
          </>)}
        </div>
      );

      case 'site': return (
        <div>
          <SectionHeader title="Site Settings" sub="Core platform configuration" t={t}/>
          {card(<>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
              <div><FL label="Site Name" t={t}/><input value={siteName} onChange={e=>setSiteName(e.target.value)} style={iStyle()}/></div>
              <div><FL label="Support Email" t={t}/><input value={supportEmail} onChange={e=>setSupportEmail(e.target.value)} style={iStyle()}/></div>
            </div>
            <div style={{marginTop:14}}><FL label="Site Tagline" t={t}/><input value={siteTagline} onChange={e=>setSiteTagline(e.target.value)} style={iStyle()}/></div>
            <div style={{marginTop:14}}><FL label="Support WhatsApp" t={t}/><input value={supportWhatsapp} onChange={e=>setSupportWhatsapp(e.target.value)} placeholder="+2348012345678" style={iStyle()}/></div>
            <div style={{marginTop:14}}><FL label="WhatsApp Chat Bubble Pre-filled Message" t={t}/><input value={whatsappWidgetMsg} onChange={e=>setWhatsappWidgetMsg(e.target.value)} placeholder="Hi VipRemota, I'd like some help." style={iStyle()}/></div>
            <div style={{marginTop:14}}><Toggle label="Show Floating WhatsApp Chat Bubble" sublabel="Appears on every public and logged-in page, opens a chat to the number above" value={whatsappWidgetOn} onChange={()=>setWhatsappWidgetOn(p=>!p)} t={t}/></div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:12,marginTop:14}}>
              {[['Trial Days',trialDays,setTrialDays],['Referral Credit (₦)',referralCredit,setReferralCredit],['Min Withdrawal (₦)',minWithdrawal,setMinWithdrawal],['Payout Day',payoutDay,setPayoutDay]].map(([lbl,val,setter])=>(
                <div key={lbl}><FL label={lbl} t={t}/><input type="number" value={val} onChange={e=>setter(e.target.value)} style={iStyle()}/></div>
              ))}
            </div>
          </>)}
          {card(<>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>Coupon Code Settings</div>
            <div style={{fontSize:12,color:t.textMuted,marginBottom:16}}>Applied globally to all influencer coupon codes. First payment only.</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
              <div>
                <FL label="Discount % for Users (first payment)" t={t}/>
                <div style={{display:'flex',alignItems:'center',gap:12}}>
                  <input type="range" min={5} max={30} value={couponDiscountPct} onChange={e=>setCouponDiscountPct(e.target.value)} style={{flex:1,accentColor:t.accent}}/>
                  <span style={{fontSize:22,fontWeight:800,color:t.accent,minWidth:46}}>{couponDiscountPct}%</span>
                </div>
              </div>
              <div>
                <FL label="Commission % for Influencer (per coupon use)" t={t}/>
                <div style={{display:'flex',alignItems:'center',gap:12}}>
                  <input type="range" min={5} max={30} value={couponCommissionPct} onChange={e=>setCouponCommissionPct(e.target.value)} style={{flex:1,accentColor:t.gold}}/>
                  <span style={{fontSize:22,fontWeight:800,color:t.gold,minWidth:46}}>{couponCommissionPct}%</span>
                </div>
              </div>
            </div>
          </>)}
          {card(<>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>Company & Footer</div>
            <div style={{fontSize:12,color:t.textMuted,marginBottom:16}}>Appears in the footer across all pages: Landing, Pricing, Login, Register</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginBottom:14}}>
              <div><FL label="Company Name" t={t}/><input value={companyName} onChange={e=>setCompanyName(e.target.value)} style={iStyle()} placeholder="VipRemota"/></div>
              <div><FL label="Company Tagline" t={t}/><input value={companyTagline} onChange={e=>setCompanyTagline(e.target.value)} style={iStyle()} placeholder="Africa's Verified Remote Job Platform"/></div>
            </div>
            <div style={{marginBottom:14}}>
              <FL label="Footer Description" t={t}/>
              <textarea value={footerDescription} onChange={e=>setFooterDescription(e.target.value)} rows={2} style={{...iStyle(),resize:'vertical'}} placeholder="Helping Nigerians and Africans find legitimate remote jobs..."/>
            </div>
            <div style={{marginBottom:14}}>
              <FL label="Copyright Text (leave blank to auto-generate)" t={t}/>
              <input value={footerCopyright} onChange={e=>setFooterCopyright(e.target.value)} style={iStyle()} placeholder="e.g. 2026 Vipline Technologies Limited. All rights reserved."/>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
              <div><FL label="Twitter / X" t={t}/><input value={socialTwitter} onChange={e=>setSocialTwitter(e.target.value)} style={iStyle()} placeholder="https://twitter.com/vipremota"/></div>
              <div><FL label="LinkedIn" t={t}/><input value={socialLinkedin} onChange={e=>setSocialLinkedin(e.target.value)} style={iStyle()} placeholder="https://linkedin.com/company/vipremota"/></div>
              <div><FL label="Instagram" t={t}/><input value={socialInstagram} onChange={e=>setSocialInstagram(e.target.value)} style={iStyle()} placeholder="https://instagram.com/vipremota"/></div>
              <div><FL label="Facebook" t={t}/><input value={socialFacebook} onChange={e=>setSocialFacebook(e.target.value)} style={iStyle()} placeholder="https://facebook.com/vipremota"/></div>
            </div>
          </>)}
          {card(<>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>System Toggles</div>
            <Toggle label="WhatsApp OTP Verification" sublabel="Require OTP on registration" value={whatsappOtp} onChange={()=>setWhatsappOtp(p=>!p)} t={t}/>
            <Toggle label="Maintenance Mode" sublabel="Show maintenance page to all visitors" value={maintenanceMode} onChange={()=>setMaintenanceMode(p=>!p)} t={t}/>
            {maintenanceMode&&<div style={{marginTop:14}}><FL label="Maintenance Message" t={t}/><textarea value={maintenanceMsg} onChange={e=>setMaintenanceMsg(e.target.value)} rows={3} style={{...iStyle(),resize:'vertical'}}/></div>}
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'brand': return (
        <div>
          <SectionHeader title="Brand Assets" sub="Uploaded to Supabase Storage and served publicly" t={t}/>
          {card(<>
            <div style={{background:t.goldBg,border:`1px solid ${t.gold}`,borderRadius:10,padding:'12px 14px',marginBottom:20}}>
              <div style={{color:t.gold,fontWeight:700,fontSize:13}}>📁 Supabase Storage Bucket: brand-assets</div>
              <div style={{color:t.textMuted,fontSize:12,marginTop:3}}>Max 5MB. Supported: PNG, JPG, SVG, WebP, ICO</div>
            </div>
            <AssetRow label="Light Mode Logo" sublabel="Shown on light-theme pages. Rectangular, transparent PNG or SVG (e.g. 995×236px)" url={logoLightUrl} setUrl={setLogoLightUrl} field="logo-light" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="Dark Mode Logo" sublabel="Shown on dark-theme pages. Rectangular, transparent PNG or SVG (e.g. 995×236px)" url={logoDarkUrl} setUrl={setLogoDarkUrl} field="logo-dark" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="Favicon" sublabel="Browser tab icon. Square, e.g. 500×500px ICO or PNG" url={faviconUrl} setUrl={setFaviconUrl} field="favicon" accept="image/x-icon,image/png" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="PWA Icon" sublabel="Installed app / home screen icon and push notification icon. Square, 512×512px PNG" url={pwaIconUrl} setUrl={setPwaIconUrl} field="pwa-icon" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="OG Image" sublabel="Social media link preview. 1200×630px JPG" url={ogImageUrl} setUrl={setOgImageUrl} field="og-image" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="Email Logo" sublabel="Notification emails. 300×80px PNG" url={emailLogoUrl} setUrl={setEmailLogoUrl} field="email-logo" t={t} uploading={uploading} handleUpload={handleUpload}/>
            <AssetRow label="App Icon" sublabel="Reserved for a future native app store icon. Square, 512×512px PNG" url={appIconUrl} setUrl={setAppIconUrl} field="app-icon" t={t} uploading={uploading} handleUpload={handleUpload}/>
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'pricing': return (
        <div>
          <SectionHeader title="Pricing & Plans" sub="Changes update LandingPage, PricingPage, and UserDashboard simultaneously" t={t}/>
          <div style={{background:t.goldBg,border:`1px solid ${t.gold}`,borderRadius:10,padding:'12px 14px',marginBottom:20}}>
            <div style={{color:t.gold,fontWeight:700,fontSize:13}}>⚠️ Price changes only affect new subscribers.</div>
          </div>
          <div style={{marginBottom:16}}>
            <FL label='"Most Popular" Badge, Move to:' t={t}/>
            <div style={{display:'flex',gap:8}}>
              {['basic','pro','elite'].map(p=>(
                <button key={p} onClick={()=>{setPopularPlan(p);setPlans(prev=>Object.fromEntries(Object.entries(prev).map(([k,v])=>[k,{...v,popular:k===p}])));}}
                  style={{padding:'9px 20px',borderRadius:10,border:`1px solid ${popularPlan===p?t.gold:t.border}`,background:popularPlan===p?t.goldBg:'none',color:popularPlan===p?t.gold:t.textMuted,cursor:'pointer',fontSize:13,fontWeight:700,textTransform:'capitalize'}}>
                  {popularPlan===p?'⭐ ':''}{p}
                </button>
              ))}
            </div>
          </div>
          <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,padding:20,marginBottom:20}}>
            <div style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:4}}>Billing Period Discounts</div>
            <div style={{fontSize:12,color:t.textMuted,marginBottom:16}}>Powers the Monthly / Quarterly / Annual toggle on the Pricing page and the User Dashboard's upgrade screen.</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
              <div>
                <FL label="Quarterly Discount (%)" t={t}/>
                <input type="number" min={0} max={100} value={quarterlyDiscPct} onChange={e=>setQuarterlyDiscPct(+e.target.value)} style={iStyle({fontSize:13})}/>
              </div>
              <div>
                <FL label="Annual Discount (%)" t={t}/>
                <input type="number" min={0} max={100} value={annualDiscPct} onChange={e=>setAnnualDiscPct(+e.target.value)} style={iStyle({fontSize:13})}/>
              </div>
            </div>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(300px,1fr))',gap:16}}>
            {Object.entries(plans).map(([key,plan])=>(
              <div key={key} style={{background:t.bgCard,border:`2px solid ${key==='trial'?t.accent:(plan.popular?t.gold:t.border)}`,borderRadius:16,padding:20}}>
                {key==='trial'&&<div style={{fontSize:11,fontWeight:700,color:t.accent,marginBottom:8,textTransform:'uppercase',letterSpacing:1}}>🎁 Free Trial</div>}
                {plan.popular&&<div style={{fontSize:11,fontWeight:700,color:t.gold,marginBottom:8,textTransform:'uppercase',letterSpacing:1}}>⭐ Most Popular</div>}
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:16}}>
                  <div><FL label="Plan Name" t={t}/><input value={plan.name} onChange={e=>setPlans(p=>({...p,[key]:{...p[key],name:e.target.value}}))} style={iStyle({fontSize:13})}/></div>
                  {key==='trial'
                    ? <div><FL label="Trial Days" t={t}/><input type="number" min={1} value={trialDays} onChange={e=>setTrialDays(e.target.value)} style={iStyle({fontSize:13})}/></div>
                    : <div><FL label="Price (₦/month)" t={t}/><input type="number" value={plan.price} onChange={e=>setPlans(p=>({...p,[key]:{...p[key],price:+e.target.value}}))} style={iStyle({fontSize:13})}/></div>}
                </div>

                {/* ── REAL enforced limits - checkCVLimit() on the backend
                    reads these two numbers directly to decide when a user
                    actually gets blocked. This is not display copy, this
                    IS the gate. -1 = unlimited. The pricing page's "AI CV
                    Builder (X/month)" line is generated from these values
                    automatically, so it can never say something different
                    from what's actually enforced. ── */}
                <div style={{background:`${t.gold}0D`,border:`1px solid ${t.gold}30`,borderRadius:10,padding:12,marginBottom:16}}>
                  <div style={{fontSize:11,fontWeight:700,color:t.gold,marginBottom:8,textTransform:'uppercase',letterSpacing:0.5}}>⚙️ Real Enforced Limits</div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
                    <div>
                      <FL label="AI CV Builder / month" t={t}/>
                      <input type="number" value={plan.cv_per_month} onChange={e=>setPlans(p=>({...p,[key]:{...p[key],cv_per_month:+e.target.value}}))} style={iStyle({fontSize:13})}/>
                      <div style={{fontSize:11,color:t.textMuted,marginTop:3}}>-1 = unlimited</div>
                    </div>
                    <div>
                      <FL label="Cover Letter Builder / month" t={t}/>
                      <input type="number" value={plan.coverletter_per_month} onChange={e=>setPlans(p=>({...p,[key]:{...p[key],coverletter_per_month:+e.target.value}}))} style={iStyle({fontSize:13})}/>
                      <div style={{fontSize:11,color:t.textMuted,marginTop:3}}>-1 = unlimited</div>
                    </div>
                  </div>
                </div>

                <div style={{fontSize:13,fontWeight:600,color:t.textMuted,marginBottom:4}}>Other Features (one per line)</div>
                <div style={{fontSize:11,color:t.textFaint,marginBottom:8}}>Don't add CV/Cover Letter Builder lines here - they're generated automatically from the real limits above.</div>
                <textarea value={plan.features.join('\n')} onChange={e=>setPlans(p=>({...p,[key]:{...p[key],features:e.target.value.split('\n')}}))} rows={6} style={iStyle({resize:'vertical',fontSize:12,lineHeight:1.7})}/>
                <div style={{fontSize:11,color:t.textMuted,marginTop:6}}>{plan.features.filter(f=>f.trim()).length} features</div>
              </div>
            ))}
          </div>
          <div style={{marginTop:20}}><SaveBtn onClick={handleSave} saving={saving} t={t}/></div>
        </div>
      );

      case 'apikeys': return (
        <div>
          <SectionHeader title="Payment & API Keys" sub="Superadmin only. All keys masked by default." t={t}/>
          <div style={{background:t.dangerBg,border:`1px solid ${t.danger}`,borderRadius:10,padding:'12px 14px',marginBottom:20}}>
            <div style={{color:t.danger,fontWeight:700,fontSize:13}}>🔒 Never share these keys publicly. Backend .env must also be updated.</div>
          </div>
          <div style={{background:t.accentBg,border:`1px solid ${t.accent}`,borderRadius:12,padding:'16px 18px',marginBottom:16}}>
            <div style={{color:t.accent,fontWeight:700,fontSize:13,marginBottom:8}}>📧 Getting email out of spam: domain verification is required</div>
            <div style={{color:t.textMuted,fontSize:12,lineHeight:1.8}}>
              Sending from an unverified domain (or a free Gmail/Yahoo address) is the single biggest reason transactional email lands in spam. To fix this permanently:
              <ol style={{margin:'8px 0 0',paddingLeft:18}}>
                <li>In your <strong style={{color:t.text}}>Resend dashboard</strong>, add and verify the domain you want to send from (e.g. <code>vipremota.com</code>).</li>
                <li>Add the SPF, DKIM and DMARC DNS records Resend gives you to your domain's DNS settings, these prove to inboxes that VipRemota is really you.</li>
                <li>Set <strong style={{color:t.text}}>From Address</strong> below to an address on that verified domain (e.g. <code>notifications@vipremota.com</code>), never a free Gmail/Yahoo/Outlook address.</li>
                <li>Use <strong style={{color:t.text}}>Test</strong> on the API Key below to confirm the key itself is valid before relying on it.</li>
              </ol>
              <div style={{marginTop:10,paddingTop:10,borderTop:`1px solid ${t.accent}30`}}>
                <strong style={{color:t.text}}>Automatic failover:</strong> every email tries Resend first. If Resend isn't configured, rejects the send, or its quota is exhausted, VipRemota automatically retries the same email through Amazon SES below, no manual switch needed. Configure both for zero-downtime email delivery.
              </div>
            </div>
          </div>
          {[
            {group:'Flutterwave',live:true,provider:'flutterwave',keys:[{id:'flw_secret_key',label:'Secret Key',testable:true},{id:'flw_public_key',label:'Public Key'},{id:'flw_encryption_key',label:'Encryption Key'},{id:'payment_redirect_url',label:'Redirect URL',isText:true},{id:'frontend_url',label:'Frontend URL',isText:true}]},
            {group:'RapidAPI / JSearch',live:true,provider:'rapidapi',keys:[{id:'rapidapi_key',label:'RapidAPI Key',testable:true},{id:'rapidapi_host',label:'Host',isText:true}]},
            {group:'Resend (Email - primary)',live:true,provider:'resend',keys:[{id:'resend_api_key',label:'API Key',testable:true},{id:'resend_from_name',label:'From Name',isText:true},{id:'resend_from_email',label:'From Address (must be on a verified domain)',isText:true},{id:'resend_reply_to',label:'Reply-To Address (optional)',isText:true}]},
            {group:'Amazon SES (Email - automatic fallback)',live:true,provider:'ses',keys:[{id:'aws_ses_access_key_id',label:'Access Key ID',testable:true},{id:'aws_ses_secret_access_key',label:'Secret Access Key'},{id:'aws_ses_region',label:'Region (e.g. us-east-1)',isText:true},{id:'aws_ses_from_email',label:'From Address (leave blank to reuse Resend\'s From Address)',isText:true}]},
            {group:'Paystack (bank-resolve fallback for banks Flutterwave can\'t verify)',live:true,provider:'paystack',keys:[{id:'paystack_secret_key',label:'Secret Key'},{id:'paystack_public_key',label:'Public Key'}]},
            {group:'WhatsApp API',live:false,provider:'whatsapp',keys:[{id:'whatsapp_api_url',label:'API URL',isText:true},{id:'whatsapp_api_token',label:'Access Token'},{id:'whatsapp_phone_number_id',label:'Phone Number ID',isText:true}]},
          ].map(({group,keys,provider,live})=>(
            <div key={group} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,padding:24,marginBottom:16}}>
              <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:20,paddingBottom:12,borderBottom:`1px solid ${t.border}`}}>
                <span style={{fontSize:14,fontWeight:800,color:t.text}}>{group}</span>
                {live
                  ? <span style={{fontSize:11,fontWeight:700,color:t.success,background:t.successBg,padding:'2px 8px',borderRadius:20}}>● LIVE</span>
                  : <span style={{fontSize:11,fontWeight:700,color:t.textFaint,background:t.bg,border:`1px solid ${t.border}`,padding:'2px 8px',borderRadius:20}}>NOT YET INTEGRATED</span>}
              </div>
              {keys.map(k=><ApiKeyRow key={k.id} keyId={k.id} label={k.label} isText={k.isText} testable={k.testable} provider={provider} live={live} t={t} apiKeys={apiKeys} setApiKeys={setApiKeys} visibleKeys={visibleKeys} setVisibleKeys={setVisibleKeys} testingApi={testingApi} testResults={testResults} testMessages={testMessages} handleTestApi={handleTestApi}/>)}
            </div>
          ))}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'categories': return (
        <div>
          <SectionHeader title="Job Categories" sub="Manage categories shown across the platform" t={t}/>
          {card(<>
            <div style={{display:'flex',gap:10,marginBottom:16,flexWrap:'wrap'}}>
              <input value={newCategory.icon} onChange={e=>setNewCategory(p=>({...p,icon:e.target.value}))} placeholder="🏢" style={{...iStyle(),width:60,textAlign:'center',fontSize:20}}/>
              <input value={newCategory.name} onChange={e=>setNewCategory(p=>({...p,name:e.target.value}))} placeholder="Category name" style={{...iStyle(),flex:1}}/>
              <button onClick={()=>{if(!newCategory.name.trim())return;setCategories(p=>[...p,{id:newCategory.name.toLowerCase().replace(/\s+/g,'-'),name:newCategory.name,icon:newCategory.icon||'📁',active:true}]);setNewCategory({name:'',icon:'🏢'});}}
                style={{padding:'10px 20px',borderRadius:10,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700,whiteSpace:'nowrap'}}>+ Add</button>
            </div>
            <div style={{display:'flex',flexDirection:'column',gap:8}}>
              {categories.map((cat,i)=>(
                <div key={cat.id} style={{display:'flex',alignItems:'center',gap:10,padding:'10px 12px',background:cat.active?t.bg:`${t.dangerBg}`,border:`1px solid ${cat.active?t.border:t.danger}`,borderRadius:10,opacity:cat.active?1:0.6}}>
                  <input value={cat.icon} onChange={e=>setCategories(p=>p.map((c,j)=>j===i?{...c,icon:e.target.value}:c))} style={{width:46,padding:'5px',borderRadius:7,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:18,textAlign:'center',outline:'none'}}/>
                  <input value={cat.name} onChange={e=>setCategories(p=>p.map((c,j)=>j===i?{...c,name:e.target.value}:c))} style={{flex:1,...iStyle({padding:'7px 11px'})}}/>
                  <Toggle label="" value={cat.active} onChange={()=>setCategories(p=>p.map((c,j)=>j===i?{...c,active:!c.active}:c))} t={t}/>
                  <button onClick={()=>setCategories(p=>p.filter((_,j)=>j!==i))} style={{padding:'9px 12px',borderRadius:7,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:12,fontWeight:700}}>✕</button>
                </div>
              ))}
            </div>
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'announcements': return (
        <div>
          <SectionHeader title="Announcements & Notices" sub="Control banners shown to all users" t={t}/>
          {card(<>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:16}}>Site-Wide Announcement Banner</div>
            <Toggle label="Show Announcement Banner" sublabel="Displays at top of all pages" value={announcementActive} onChange={()=>setAnnouncementActive(p=>!p)} t={t}/>
            {announcementActive&&(
              <div style={{marginTop:16}}>
                <FL label="Banner Type" t={t}/>
                <div style={{display:'flex',gap:8,marginBottom:14}}>
                  {[['info','🔵 Info',t.accent],['warning','⚠️ Warning',t.gold],['success','✅ Success',t.success],['danger','🔴 Alert',t.danger]].map(([val,label,color])=>(
                    <button key={val} onClick={()=>setAnnouncementType(val)} style={{padding:'8px 14px',borderRadius:9,border:`1px solid ${announcementType===val?color:t.border}`,background:announcementType===val?`${color}20`:'none',color:announcementType===val?color:t.textMuted,cursor:'pointer',fontSize:13,fontWeight:600}}>{label}</button>
                  ))}
                </div>
                <FL label="Announcement Text" t={t}/>
                <textarea value={announcementText} onChange={e=>setAnnouncementText(e.target.value)} rows={2} style={{...iStyle(),resize:'vertical'}}/>
              </div>
            )}
          </>)}
          {card(<>
            <div style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:16}}>Dashboard Notice for Users</div>
            <FL label="Notice Text (leave empty to hide)" t={t}/>
            <textarea value={dashboardNotice} onChange={e=>setDashboardNotice(e.target.value)} rows={2} style={{...iStyle(),resize:'vertical'}}/>
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'ads': return (
        <div>
          <SectionHeader title="Advertisements" sub="Manage banner ads shown on the Landing Page, Job Listings, and User Dashboard (each placement is independent)" t={t}/>
          {[
            {key:'dashboard',    label:'User Dashboard',  sub:'Shown once at the top of every dashboard section'},
            {key:'landing',      label:'Landing Page',    sub:'Shown between the live jobs preview and the features section'},
            {key:'job_listings', label:'Job Listings Page', sub:'Shown above the job results grid'},
          ].map(({key,label,sub})=>{
            const ad = adBanners[key];
            return (
              <div key={key} style={{marginBottom:20}}>
                {card(<>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:16,flexWrap:'wrap',gap:8}}>
                    <div>
                      <div style={{fontSize:15,fontWeight:700,color:t.text}}>{label}</div>
                      <div style={{fontSize:12,color:t.textMuted,marginTop:2}}>{sub}</div>
                    </div>
                  </div>
                  <Toggle label="Show this ad" sublabel="Turn this placement on or off" value={ad.active} onChange={()=>updateAdBanner(key,'active',!ad.active)} t={t}/>
                  {ad.active&&(
                    <div style={{marginTop:16}}>
                      <FL label="Ad Type" t={t}/>
                      <div style={{display:'flex',gap:8,marginBottom:16}}>
                        {[['image','🖼️ Image Banner'],['text','📝 Text Banner']].map(([val,lbl])=>(
                          <button key={val} onClick={()=>updateAdBanner(key,'type',val)} style={{padding:'8px 14px',borderRadius:9,border:`1px solid ${ad.type===val?t.accent:t.border}`,background:ad.type===val?t.accentBg:'none',color:ad.type===val?t.accent:t.textMuted,cursor:'pointer',fontSize:13,fontWeight:600}}>{lbl}</button>
                        ))}
                      </div>

                      {ad.type==='image' ? (
                        <AssetRow label="Banner Image" sublabel="Recommended: wide format, under 2MB" url={ad.image_url} setUrl={(url)=>updateAdBanner(key,'image_url',url)} field={`ad_banner_${key}_image`} t={t} uploading={uploading} handleUpload={handleUpload}/>
                      ) : (
                        <>
                          <FL label="Headline" t={t}/>
                          <input value={ad.headline} onChange={e=>updateAdBanner(key,'headline',e.target.value)} placeholder="e.g. Upgrade to Pro for unlimited AI CVs" style={{...iStyle(),marginBottom:14}}/>
                          <FL label="Subtext (optional)" t={t}/>
                          <input value={ad.subtext} onChange={e=>updateAdBanner(key,'subtext',e.target.value)} placeholder="A short supporting line" style={{...iStyle(),marginBottom:14}}/>
                          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:14}}>
                            <div>
                              <FL label="Background Color" t={t}/>
                              <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                                {['#1E293B','#0F172A','#1D4ED8','#065F46','#7C2D12','#4C1D95'].map(c=>(
                                  <button key={c} onClick={()=>updateAdBanner(key,'bg_color',c)} style={{width:28,height:28,borderRadius:8,background:c,border:ad.bg_color===c?`2px solid ${t.accent}`:'2px solid transparent',cursor:'pointer'}}/>
                                ))}
                              </div>
                            </div>
                            <div>
                              <FL label="Text Color" t={t}/>
                              <div style={{display:'flex',gap:6}}>
                                {['#FFFFFF','#0F172A'].map(c=>(
                                  <button key={c} onClick={()=>updateAdBanner(key,'text_color',c)} style={{width:28,height:28,borderRadius:8,background:c,border:ad.text_color===c?`2px solid ${t.accent}`:`2px solid ${t.border}`,cursor:'pointer'}}/>
                                ))}
                              </div>
                            </div>
                          </div>
                        </>
                      )}

                      <FL label="Button Text (optional)" t={t}/>
                      <input value={ad.cta_text} onChange={e=>updateAdBanner(key,'cta_text',e.target.value)} placeholder="e.g. Learn More" style={{...iStyle(),marginBottom:14}}/>
                      <FL label="Link URL (optional, makes the ad clickable)" t={t}/>
                      <input value={ad.link_url} onChange={e=>updateAdBanner(key,'link_url',e.target.value)} placeholder="https://..." style={{...iStyle(),marginBottom:16}}/>

                      <div style={{fontSize:11,fontWeight:700,color:t.textMuted,textTransform:'uppercase',letterSpacing:1,marginBottom:8}}>Preview</div>
                      <div style={{borderRadius:14,overflow:'hidden',border:`1px solid ${t.border}`}}>
                        {ad.type==='image'&&ad.image_url ? (
                          <img src={ad.image_url} alt="" style={{width:'100%',height:120,objectFit:'cover',display:'block'}}/>
                        ) : ad.type==='text' ? (
                          <div style={{padding:'18px 24px',minHeight:120,background:ad.bg_color,color:ad.text_color,display:'flex',flexDirection:'column',justifyContent:'center',gap:6}}>
                            {ad.headline&&<div style={{fontSize:16,fontWeight:800}}>{ad.headline}</div>}
                            {ad.subtext&&<div style={{fontSize:13,opacity:0.9}}>{ad.subtext}</div>}
                            {ad.cta_text&&<span style={{marginTop:4,fontSize:12,fontWeight:700,padding:'6px 14px',borderRadius:20,background:'rgba(255,255,255,0.18)',width:'fit-content'}}>{ad.cta_text} →</span>}
                          </div>
                        ) : (
                          <div style={{padding:24,textAlign:'center',color:t.textFaint,fontSize:13}}>Upload an image to preview</div>
                        )}
                      </div>
                    </div>
                  )}
                </>)}
              </div>
            );
          })}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'commission': return (
        <div>
          <SectionHeader title="Commission Defaults" sub="Applied when a new influencer is approved" t={t}/>
          {card(<>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16}}>
              <div>
                <FL label="Default Commission % for New Influencers" t={t}/>
                <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:6}}>
                  <input type="range" min={5} max={30} value={defaultCommission} onChange={e=>setDefaultCommission(e.target.value)} style={{flex:1,accentColor:t.gold}}/>
                  <span style={{fontSize:24,fontWeight:800,color:t.gold,minWidth:50}}>{defaultCommission}%</span>
                </div>
                <div style={{fontSize:12,color:t.textMuted}}>Per-influencer overrides set in Influencers section.</div>
              </div>
              <div>
                <FL label="Commission Calculation Method" t={t}/>
                <select value={commissionMethod} onChange={e=>setCommissionMethod(e.target.value)} style={{...iStyle(),cursor:'pointer'}}>
                  <option value="monthly">Monthly (recurring per active referral)</option>
                  <option value="one-time">One-time (on first subscription only)</option>
                </select>
              </div>
            </div>
            <div style={{marginTop:20,padding:'14px 16px',background:t.accentBg,border:`1px solid ${t.accent}`,borderRadius:10}}>
              <div style={{fontSize:13,fontWeight:700,color:t.accent,marginBottom:4}}>💡 How Commission Works</div>
              <div style={{fontSize:13,color:t.textMuted,lineHeight:1.7}}>
                {commissionMethod==='monthly'?`Influencer earns ${defaultCommission}% of each referred subscriber's plan price every month they stay active.`:`Influencer earns ${defaultCommission}% of the first payment only.`}
              </div>
            </div>
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      // ── NEW: MESSAGE TEMPLATES TAB ──
      case 'templates': return (
        <div>
          <SectionHeader title="Message Templates" sub="Influencers copy these to share on their own WhatsApp, Instagram, TikTok etc." t={t}/>
          <div style={{background:t.accentBg,border:`1px solid ${t.accent}`,borderRadius:10,padding:'12px 14px',marginBottom:20}}>
            <div style={{fontSize:13,fontWeight:700,color:t.accent,marginBottom:6}}>📋 Available Placeholders</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6}}>
              {PLACEHOLDER_LEGEND.map(([ph,desc])=>(
                <div key={ph} style={{fontSize:12,color:t.textMuted}}>
                  <code style={{background:t.accentBg,color:t.accent,padding:'1px 5px',borderRadius:4,fontSize:11}}>{ph}</code>: {desc}
                </div>
              ))}
            </div>
          </div>

          {/* Existing templates */}
          <div style={{display:'flex',flexDirection:'column',gap:16,marginBottom:24}}>
            {templates.map((tpl,i)=>(
              <div key={tpl.id} style={{background:t.bgCard,border:`1px solid ${tpl.active?t.border:t.danger}`,borderRadius:14,padding:20,opacity:tpl.active?1:0.65}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,marginBottom:12,flexWrap:'wrap'}}>
                  <div style={{flex:1}}>
                    <input value={tpl.title} onChange={e=>setTemplates(p=>p.map((x,j)=>j===i?{...x,title:e.target.value}:x))}
                      style={{...iStyle({fontSize:14,fontWeight:700,marginBottom:8})}}/>
                    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                      {/* Category */}
                      <select value={tpl.category} onChange={e=>setTemplates(p=>p.map((x,j)=>j===i?{...x,category:e.target.value}:x))}
                        style={{...iStyle({width:'auto',padding:'9px 13px',fontSize:12}),cursor:'pointer'}}>
                        {['retention','jobs','trial','motivation','general'].map(c=><option key={c} value={c}>{c.charAt(0).toUpperCase()+c.slice(1)}</option>)}
                      </select>
                      {/* Platform */}
                      <select value={tpl.platform} onChange={e=>setTemplates(p=>p.map((x,j)=>j===i?{...x,platform:e.target.value}:x))}
                        style={{...iStyle({width:'auto',padding:'9px 13px',fontSize:12}),cursor:'pointer'}}>
                        {['whatsapp','instagram','tiktok','twitter','facebook','general'].map(p=><option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{display:'flex',gap:8,alignItems:'center'}}>
                    <button onClick={()=>setPreviewTemplate(tpl)}
                      style={{padding:'6px 12px',borderRadius:8,border:`1px solid ${t.accent}`,background:t.accentBg,color:t.accent,cursor:'pointer',fontSize:12,fontWeight:600}}>👁 Preview</button>
                    <Toggle label="" value={tpl.active} onChange={()=>setTemplates(p=>p.map((x,j)=>j===i?{...x,active:!x.active}:x))} t={t}/>
                    <button onClick={()=>setTemplates(p=>p.filter((_,j)=>j!==i))}
                      style={{padding:'9px 13px',borderRadius:8,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:12,fontWeight:700}}>✕</button>
                  </div>
                </div>
                <textarea value={tpl.message} onChange={e=>setTemplates(p=>p.map((x,j)=>j===i?{...x,message:e.target.value}:x))}
                  rows={4} placeholder="Write the template message here. Use placeholders like {{coupon_code}}, {{influencer_name}} etc."
                  style={{...iStyle({resize:'vertical',fontSize:13,lineHeight:1.7})}}/>
                <div style={{fontSize:11,color:t.textFaint,marginTop:4}}>{tpl.message.length} characters</div>
              </div>
            ))}
          </div>

          {/* Add new template */}
          <div style={{background:t.bg,border:`1px dashed ${t.border}`,borderRadius:14,padding:20,marginBottom:20}}>
            <div style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:14}}>+ Add New Template</div>
            <FInput label="Template Title" value={newTemplate.title} onChange={e=>setNewTemplate(p=>({...p,title:e.target.value}))} placeholder="e.g. Monthly Job Digest" t={t}/>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}}>
              <div>
                <FL label="Category" t={t}/>
                <select value={newTemplate.category} onChange={e=>setNewTemplate(p=>({...p,category:e.target.value}))} style={{...iStyle(),cursor:'pointer'}}>
                  {['retention','jobs','trial','motivation','general'].map(c=><option key={c} value={c}>{c.charAt(0).toUpperCase()+c.slice(1)}</option>)}
                </select>
              </div>
              <div>
                <FL label="Platform" t={t}/>
                <select value={newTemplate.platform} onChange={e=>setNewTemplate(p=>({...p,platform:e.target.value}))} style={{...iStyle(),cursor:'pointer'}}>
                  {['whatsapp','instagram','tiktok','twitter','facebook','general'].map(p=><option key={p} value={p}>{p.charAt(0).toUpperCase()+p.slice(1)}</option>)}
                </select>
              </div>
            </div>
            <div style={{marginBottom:14}}>
              <FL label="Message (use placeholders)" t={t}/>
              <textarea value={newTemplate.message} onChange={e=>setNewTemplate(p=>({...p,message:e.target.value}))} rows={4}
                placeholder="Hey! It's {{influencer_name}} 👋 Use my code {{coupon_code}} for {{discount_pct}}% off on {{platform_name}}! Sign up: {{register_url}}"
                style={{...iStyle({resize:'vertical',lineHeight:1.7})}}/>
            </div>
            <button onClick={()=>{if(!newTemplate.title||!newTemplate.message)return;setTemplates(p=>[...p,{...newTemplate,id:Date.now()}]);setNewTemplate({title:'',category:'retention',platform:'whatsapp',message:'',active:true});}}
              style={{padding:'10px 22px',borderRadius:10,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700}}>
              + Add Template
            </button>
          </div>

          <SaveBtn onClick={handleSave} saving={saving} t={t}/>

          {/* Preview modal */}
          {previewTemplate && (
            <ModalWrap onClose={()=>setPreviewTemplate(null)} t={t} maxWidth={500}>
              <ModalHeader title={`Preview: ${previewTemplate.title}`} onClose={()=>setPreviewTemplate(null)} t={t}/>
              <div style={{background:t.goldBg,border:`1px solid ${t.gold}`,borderRadius:10,padding:'10px 14px',marginBottom:16,fontSize:12,color:t.gold}}>
                👁 Preview shows how it looks for an influencer named "Linda" with coupon code "LINDA20"
              </div>
              <div style={{background:t.bg,border:`1px solid ${t.border}`,borderRadius:12,padding:20}}>
                <div style={{fontSize:11,color:t.textMuted,marginBottom:8,textTransform:'uppercase',letterSpacing:0.5}}>
                  {previewTemplate.platform} · {previewTemplate.category}
                </div>
                <div style={{fontSize:14,color:t.text,lineHeight:1.8,whiteSpace:'pre-wrap'}}>
                  {previewMessage(previewTemplate.message)}
                </div>
              </div>
              <div style={{marginTop:16,textAlign:'right'}}>
                <button onClick={()=>{navigator.clipboard.writeText(previewMessage(previewTemplate.message));}}
                  style={{padding:'9px 20px',borderRadius:9,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700}}>
                  📋 Copy Preview
                </button>
              </div>
            </ModalWrap>
          )}
        </div>
      );

      case 'content': return (
        <div>
          <SectionHeader title="Testimonials" sub="Manage testimonials shown on Landing Page and Dashboard" t={t}/>
          {card(<>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:6}}>
              <div>
                <div style={{fontSize:15,fontWeight:700,color:t.text}}>Show Testimonials Section on Landing Page</div>
                <div style={{fontSize:12,color:t.textMuted,marginTop:2}}>Turns the whole "Real Results" section on or off, independent of individual testimonials below.</div>
              </div>
              <label style={{position:'relative',display:'inline-block',width:44,height:24,flexShrink:0,marginLeft:16}}>
                <input type="checkbox" checked={testimonialsEnabled} onChange={e=>setTestimonialsEnabled(e.target.checked)} style={{opacity:0,width:0,height:0}}/>
                <span style={{position:'absolute',cursor:'pointer',inset:0,background:testimonialsEnabled?t.accent:t.border,borderRadius:24,transition:'0.2s'}}>
                  <span style={{position:'absolute',height:18,width:18,left:testimonialsEnabled?23:3,bottom:3,background:'#fff',borderRadius:'50%',transition:'0.2s'}}/>
                </span>
              </label>
            </div>
            {testimonialsEnabled && (
              <div style={{marginTop:14,paddingTop:14,borderTop:`1px solid ${t.border}`}}>
                <FL label="Don't show until (optional launch date)" t={t}/>
                <input type="date" value={testimonialsLaunchDate} onChange={e=>setTestimonialsLaunchDate(e.target.value)} style={iStyle({maxWidth:220})}/>
                <p style={{fontSize:11,color:t.textFaint,marginTop:6}}>Leave blank to show immediately. Useful if you want a few weeks of real activity before this section appears, set a future date and it stays hidden until then, even with the toggle on.</p>
              </div>
            )}
          </>)}
          <PendingTestimonialsCard t={t} card={card} onApproved={(tm)=>setTestimonials(p=>[tm,...p])}/>
          {card(<>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
              <div style={{fontSize:15,fontWeight:700,color:t.text}}>Testimonials ({testimonials.filter(x=>x.active).length} active, {testimonials.length} total)</div>
              {testimonialPersisting && <span style={{fontSize:11,color:t.textFaint}}>Saving…</span>}
            </div>
            {testimonials.length===0 ? (
              <div style={{textAlign:'center',color:t.textMuted,padding:24,fontSize:13}}>No testimonials yet. Add one below, or approve a user submission above.</div>
            ) : (
              <div style={{display:'flex',flexDirection:'column',gap:8,marginBottom:20}}>
                {testimonials.map((tm,i)=>(
                  <div key={tm.id} style={{display:'flex',alignItems:'center',gap:10,background:t.bg,border:`1px solid ${tm.active?t.border:t.danger+'40'}`,borderRadius:10,padding:'10px 12px',opacity:tm.active?1:0.55}}>
                    <div style={{width:30,height:30,borderRadius:'50%',background:t.accentBg,color:t.accent,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:800,flexShrink:0}}>{(tm.name||'?')[0]}</div>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                        <span style={{fontSize:13,fontWeight:700,color:t.text}}>{tm.name}</span>
                        {tm.role && <span style={{fontSize:11,color:t.textMuted}}>· {tm.role}</span>}
                        <span style={{color:t.gold,fontSize:11}}>{'★'.repeat(Math.max(1,Math.min(5,Number(tm.stars)||5)))}</span>
                        {!tm.active && <span style={{fontSize:11,fontWeight:700,color:t.danger,background:t.dangerBg,padding:'1px 6px',borderRadius:20}}>HIDDEN</span>}
                      </div>
                      <p style={{fontSize:12,color:t.textMuted,marginTop:2,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{tm.quote}</p>
                    </div>
                    <div style={{display:'flex',gap:6,flexShrink:0}}>
                      <button onClick={()=>setViewTestimonial(tm)} style={{padding:'9px 13px',borderRadius:7,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:11,fontWeight:600}}>Read more</button>
                      <button onClick={()=>persistTestimonials(testimonials.map((x,j)=>j===i?{...x,active:!x.active}:x))} style={{padding:'9px 13px',borderRadius:7,border:`1px solid ${t.border}`,background:'none',color:tm.active?t.textMuted:t.success,cursor:'pointer',fontSize:11,fontWeight:600}}>{tm.active?'Hide':'Show'}</button>
                      <button onClick={()=>{if(window.confirm('Delete this testimonial permanently?'))persistTestimonials(testimonials.filter((_,j)=>j!==i));}} style={{padding:'9px 12px',borderRadius:7,border:`1px solid ${t.danger}`,background:t.dangerBg,color:t.danger,cursor:'pointer',fontSize:12,fontWeight:700}}>✕</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div style={{background:t.bg,border:`1px dashed ${t.border}`,borderRadius:12,padding:16}}>
              <div style={{fontSize:13,fontWeight:700,color:t.textMuted,marginBottom:10}}>+ Add Testimonial</div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:10}}>
                <input value={newTestimonial.name} onChange={e=>setNewTestimonial(p=>({...p,name:e.target.value}))} placeholder="Name" style={iStyle({padding:'8px 12px',fontSize:13})}/>
                <input value={newTestimonial.role} onChange={e=>setNewTestimonial(p=>({...p,role:e.target.value}))} placeholder="Role" style={iStyle({padding:'8px 12px',fontSize:13})}/>
              </div>
              <textarea value={newTestimonial.quote} onChange={e=>setNewTestimonial(p=>({...p,quote:e.target.value}))} rows={2} placeholder="Their testimonial..." style={iStyle({resize:'vertical',fontSize:13,lineHeight:1.6,marginBottom:10})}/>
              <button onClick={()=>{if(!newTestimonial.name||!newTestimonial.quote)return;persistTestimonials([...testimonials,{...newTestimonial,id:Date.now(),active:true}]);setNewTestimonial({name:'',role:'',quote:'',stars:5});}}
                style={{padding:'9px 20px',borderRadius:10,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700}}>Add Testimonial</button>
            </div>
          </>)}
          {viewTestimonial && (
            <div onClick={()=>setViewTestimonial(null)} style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:400,display:'flex',alignItems:'center',justifyContent:'center',padding:20}}>
              <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,padding:24,maxWidth:480,width:'100%'}}>
                <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:14}}>
                  <div style={{width:40,height:40,borderRadius:'50%',background:t.accentBg,color:t.accent,display:'flex',alignItems:'center',justifyContent:'center',fontSize:15,fontWeight:800}}>{(viewTestimonial.name||'?')[0]}</div>
                  <div>
                    <p style={{fontSize:14,fontWeight:700,color:t.text}}>{viewTestimonial.name}</p>
                    {viewTestimonial.role && <p style={{fontSize:12,color:t.textMuted}}>{viewTestimonial.role}</p>}
                  </div>
                </div>
                <div style={{color:t.gold,fontSize:14,marginBottom:14}}>{'★'.repeat(Math.max(1,Math.min(5,Number(viewTestimonial.stars)||5)))}</div>
                <textarea value={viewTestimonial.quote} onChange={e=>setViewTestimonial(v=>({...v,quote:e.target.value}))} rows={5}
                  style={iStyle({resize:'vertical',lineHeight:1.7,marginBottom:16})}/>
                <div style={{display:'flex',gap:10}}>
                  <button onClick={()=>setViewTestimonial(null)} style={{flex:1,padding:'11px',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:13,fontFamily:'inherit'}}>Close</button>
                  <button onClick={()=>{persistTestimonials(testimonials.map(x=>x.id===viewTestimonial.id?{...x,quote:viewTestimonial.quote}:x));setViewTestimonial(null);}}
                    style={{flex:1,padding:'11px',borderRadius:10,border:'none',background:t.accent,color:'#fff',cursor:'pointer',fontSize:13,fontWeight:700,fontFamily:'inherit'}}>Save Changes</button>
                </div>
              </div>
            </div>
          )}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      case 'legal': return (
        <div>
          <SectionHeader title="Legal Pages" sub="Edit Privacy Policy, Terms of Service and Refund Policy shown on the public legal page" t={t}/>
          {card(<>
            <div style={{display:'flex',gap:8,marginBottom:20,flexWrap:'wrap'}}>
              {LEGAL_PAGE_DEFS.map(p=>(
                <button key={p.slug} onClick={()=>setActiveLegalSlug(p.slug)}
                  style={{padding:'11px 16px',minHeight:'40px',boxSizing:'border-box',borderRadius:10,border:`1px solid ${activeLegalSlug===p.slug?t.accent:t.border}`,background:activeLegalSlug===p.slug?t.accentBg:'none',color:activeLegalSlug===p.slug?t.accent:t.textMuted,cursor:'pointer',fontSize:13,fontWeight:activeLegalSlug===p.slug?700:500}}>
                  {p.label}
                </button>
              ))}
            </div>
            <div style={{fontSize:13,fontWeight:700,color:t.textMuted,marginBottom:8}}>Page Title</div>
            <input value={activeLegalPage.title} onChange={e=>updateActiveLegalPage({title:e.target.value})}
              placeholder="Page title" style={iStyle({padding:'10px 13px',fontSize:14,marginBottom:20})}/>
            <div style={{fontSize:13,fontWeight:700,color:t.textMuted,marginBottom:8}}>Content</div>
            <div style={{background:'#fff',borderRadius:12,overflow:'hidden',border:`1px solid ${t.border}`}}>
              <ReactQuill
                theme="snow"
                value={activeLegalPage.html}
                onChange={html=>updateActiveLegalPage({html})}
                modules={{toolbar:[
                  [{header:[1,2,3,false]}],
                  ['bold','italic','underline'],
                  [{list:'ordered'},{list:'bullet'}],
                  ['link'],
                  ['clean'],
                ]}}
                style={{minHeight:280}}
              />
            </div>
            <div style={{fontSize:12,color:t.textFaint,marginTop:12}}>
              Changes save to the "{activeLegalPage.title||LEGAL_PAGE_DEFS.find(p=>p.slug===activeLegalSlug)?.label}" page. Switch tabs above to edit another policy before saving.
            </div>
          </>)}
          <SaveBtn onClick={handleSave} saving={saving} t={t}/>
        </div>
      );

      default: return null;
    }
  };

  return (
    <div style={{padding:28}}>
      {savedMsg&&<div style={{position:'fixed',bottom:24,right:24,background:t.success,color:'#fff',padding:'12px 20px',borderRadius:12,fontSize:14,fontWeight:700,zIndex:9999,boxShadow:'0 4px 20px rgba(0,0,0,0.3)'}}>✅ {savedMsg}</div>}
      {loading&&<div style={{position:'fixed',bottom:24,left:24,background:t.accentBg,border:`1px solid ${t.accent}`,color:t.accent,padding:'10px 16px',borderRadius:10,fontSize:13,fontWeight:600}}>⏳ Loading settings...</div>}
      <div style={{display:'flex',gap:4,marginBottom:24,flexWrap:'wrap'}}>
        {TABS.map(tab=>(
          <button key={tab.id} onClick={()=>setActiveTab(tab.id)}
            style={{padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',borderRadius:10,border:`1px solid ${activeTab===tab.id?t.accent:t.border}`,background:activeTab===tab.id?t.accentBg:'none',color:activeTab===tab.id?t.accent:t.textMuted,cursor:'pointer',fontSize:12,fontWeight:activeTab===tab.id?700:500,transition:'all 0.15s',display:'flex',alignItems:'center',gap:5}}>
            <span>{tab.icon}</span>{tab.label}
            {tab.id==='apikeys'&&<span style={{fontSize:11,background:t.gold,color:'#000',padding:'1px 5px',borderRadius:4,fontWeight:700}}>SUPER</span>}
          </button>
        ))}
      </div>
      {renderTab()}
    </div>
  );
};

// ─── ADMINS (Super Admin only) ────────────────────────────────────────────────
// Create, edit, and remove sub-admin accounts, and grant each one an explicit
// list of sections. Enforcement is server-side (requirePermission on every
// route) - this UI is only where a superadmin manages that grant list.
const AdminsSection = ({ t }) => {
  const [admins,  setAdmins]  = useState([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing,  setEditing]  = useState(null); // admin object being edited, or null for create
  const [saving,   setSaving]   = useState(false);
  const [formErr,  setFormErr]  = useState('');
  const [selected, setSelected] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [perms, setPerms] = useState([]);

  const load = useCallback(async()=>{
    setLoading(true); setError('');
    try {
      const res = await fetch(`${API}/admin/admins`,{headers:authHeaders()});
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Failed to load admins');
      setAdmins(data.admins||[]);
    } catch(e){ setError(e.message); }
    finally{ setLoading(false); }
  },[]);
  useEffect(()=>{ load(); },[load]);

  const openCreate = () => { setEditing(null); setName(''); setEmail(''); setPassword(''); setPerms([]); setFormErr(''); setShowForm(true); };
  const openEdit = (a) => { setEditing(a); setName(a.name); setEmail(a.email); setPassword(''); setPerms(a.permissions||[]); setFormErr(''); setShowForm(true); };
  const togglePerm = (id) => setPerms(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);

  const save = async () => {
    setFormErr('');
    if (!editing && (!name.trim()||!email.trim()||!password)) { setFormErr('Name, email and password are required'); return; }
    setSaving(true);
    try {
      if (editing) {
        const res = await fetch(`${API}/admin/admins/${editing.id}`, { method:'PUT', headers:authHeaders(), body: JSON.stringify({ name, permissions: perms }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Error updating admin');
      } else {
        const res = await fetch(`${API}/admin/admins`, { method:'POST', headers:authHeaders(), body: JSON.stringify({ name, email, password, permissions: perms }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Error creating admin');
      }
      setShowForm(false);
      load();
    } catch(e){ setFormErr(e.message); }
    finally { setSaving(false); }
  };

  const toggleActive = async (a) => {
    try {
      await fetch(`${API}/admin/admins/${a.id}`, { method:'PUT', headers:authHeaders(), body: JSON.stringify({ is_active: !a.is_active }) });
      load();
    } catch(e){}
  };

  const remove = async (a) => {
    if (!window.confirm(`Remove admin "${a.name}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`${API}/admin/admins/${a.id}`, { method:'DELETE', headers:authHeaders() });
      if (!res.ok) { const data = await res.json(); throw new Error(data.message); }
      load();
    } catch(e){ alert(e.message); }
  };

  // Superadmin rows are never selectable - the backend rejects touching them
  // anyway, but hiding the checkbox for those rows keeps that limit visible
  // in the UI instead of surfacing as a silent no-op or partial-failure alert.
  const selectableAdmins = useMemo(()=>admins.filter(a=>a.role!=='superadmin'),[admins]);
  useEffect(()=>{ setSelected(new Set()); },[admins.length]);

  const toggleOne=(id)=>setSelected(prev=>{
    const next=new Set(prev);
    next.has(id)?next.delete(id):next.add(id);
    return next;
  });
  const allSelected = selectableAdmins.length>0 && selectableAdmins.every(a=>selected.has(a.id));
  const someSelected = selectableAdmins.some(a=>selected.has(a.id));
  const toggleAll=()=>setSelected(allSelected ? new Set() : new Set(selectableAdmins.map(a=>a.id)));

  const runBulkAction=async(action)=>{
    const ids=[...selected];
    if (!ids.length) return;
    if (action==='delete' && !window.confirm(`Permanently delete ${ids.length} admin account${ids.length!==1?'s':''}?\n\nThis cannot be undone - they will lose access immediately.`)) return;
    if (action==='disable' && !window.confirm(`Disable ${ids.length} admin account${ids.length!==1?'s':''}?\n\nThey will be signed out and unable to log back in until re-enabled.`)) return;
    setBulkBusy(action);
    try {
      const res = await fetch(`${API}/admin/admins/bulk-action`, { method:'PUT', headers:authHeaders(), body: JSON.stringify({ids,action}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message||'Bulk action failed');
      setSelected(new Set());
      load();
    } catch(e){ alert(e.message); }
    finally{ setBulkBusy(null); }
  };

  if (loading) return <Spinner t={t} />;
  if (error)   return <ErrorBox msg={error} t={t} onRetry={load} />;

  const inputStyle = { width:'100%', padding:'10px 14px', borderRadius:10, border:`1px solid ${t.border}`, background:t.bg, color:t.text, fontSize:14, outline:'none', fontFamily:'Inter,sans-serif', boxSizing:'border-box' };

  return (
    <div style={{ padding:28 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:20 }}>
        <SectionHeader title="Admins" sub="Create sub-admin accounts and grant them exactly the sections they need" t={t} />
        <button onClick={openCreate} style={{ padding:'10px 18px', borderRadius:10, border:'none', background:t.accent, color:'#fff', fontSize:14, fontWeight:700, cursor:'pointer' }}>+ Create Admin</button>
      </div>

      <BulkActionBar
        t={t}
        count={selected.size}
        busy={bulkBusy}
        onClear={()=>setSelected(new Set())}
        actions={[
          { key:'activate', icon:'✅', label:'Activate', busyLabel:'Activating…', onClick:()=>runBulkAction('activate') },
          { key:'disable',  icon:'🚫', label:'Disable',  busyLabel:'Disabling…',  onClick:()=>runBulkAction('disable'), tone:'ghost' },
          { key:'delete',   icon:'🗑', label:'Delete',   busyLabel:'Deleting…',   onClick:()=>runBulkAction('delete'), tone:'danger' },
        ]}
      />

      <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table style={{ width:'100%', borderCollapse:'collapse' }}>
            <thead>
              <tr style={{ borderBottom:`1px solid ${t.border}` }}>
                <th style={{ padding:'12px 16px', width:1 }}>
                  <PremiumCheckbox t={t} checked={allSelected} indeterminate={someSelected} onChange={toggleAll} />
                </th>
                {['Name','Email','Role','Sections Granted','Status','Actions'].map(h=>(
                  <th key={h} style={{ textAlign:'left', padding:'12px 16px', fontSize:12, fontWeight:700, color:t.textMuted, textTransform:'uppercase' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {admins.map(a=>(
                <tr key={a.id} onClick={()=>a.role!=='superadmin' && toggleOne(a.id)} style={{ borderBottom:`1px solid ${t.border}`, background:selected.has(a.id)?t.accentBg:'transparent', cursor:a.role!=='superadmin'?'pointer':'default' }}>
                  <td style={{ padding:'12px 16px' }} onClick={e=>e.stopPropagation()}>
                    {a.role!=='superadmin' && <PremiumCheckbox t={t} checked={selected.has(a.id)} onChange={()=>toggleOne(a.id)} />}
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:14, color:t.text, fontWeight:600 }}>{a.name}</td>
                  <td style={{ padding:'12px 16px', fontSize:13, color:t.textMuted }}>{a.email}</td>
                  <td style={{ padding:'12px 16px', fontSize:12 }}>
                    <span style={{ padding:'3px 10px', borderRadius:8, background:a.role==='superadmin'?t.gold+'22':t.accentBg, color:a.role==='superadmin'?t.gold:t.accent, fontWeight:700 }}>
                      {a.role==='superadmin'?'Super Admin':'Admin'}
                    </span>
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:12, color:t.textMuted, maxWidth:260 }}>
                    {a.role==='superadmin' ? 'All sections' : ((a.permissions||[]).length ? (a.permissions||[]).map(p=>NAV_ITEMS.find(n=>n.id===p)?.label||p).join(', ') : 'None granted')}
                  </td>
                  <td style={{ padding:'12px 16px', fontSize:12 }}>
                    <span style={{ padding:'3px 10px', borderRadius:8, background:a.is_active?'#16a34a22':'#dc262622', color:a.is_active?'#16a34a':'#dc2626', fontWeight:700 }}>
                      {a.is_active?'Active':'Disabled'}
                    </span>
                  </td>
                  <td style={{ padding:'12px 16px', display:'flex', gap:8 }} onClick={e=>e.stopPropagation()}>
                    {a.role!=='superadmin' && <>
                      <button onClick={()=>openEdit(a)} style={{ padding:'6px 12px', borderRadius:8, border:`1px solid ${t.border}`, background:'none', color:t.text, fontSize:12, cursor:'pointer' }}>Edit</button>
                      <button onClick={()=>toggleActive(a)} style={{ padding:'6px 12px', borderRadius:8, border:`1px solid ${t.border}`, background:'none', color:t.text, fontSize:12, cursor:'pointer' }}>{a.is_active?'Disable':'Enable'}</button>
                      <button onClick={()=>remove(a)} style={{ padding:'6px 12px', borderRadius:8, border:'1px solid #dc2626', background:'none', color:'#dc2626', fontSize:12, cursor:'pointer' }}>Delete</button>
                    </>}
                  </td>
                </tr>
              ))}
              {admins.length===0 && (
                <tr><td colSpan={7} style={{ padding:24, textAlign:'center', color:t.textMuted, fontSize:14 }}>No admins yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && (
        <ModalWrap onClose={()=>setShowForm(false)} t={t} maxWidth={520}>
          <div style={{ boxSizing:'border-box', maxWidth:'100%' }}>
            <h3 style={{ margin:'0 0 18px', fontSize:18, fontWeight:800, color:t.text }}>{editing?'Edit Admin':'Create Admin'}</h3>
            {formErr && <div style={{ padding:'10px 14px', borderRadius:10, background:'#dc262622', color:'#dc2626', fontSize:13, marginBottom:14 }}>{formErr}</div>}

            <label style={{ fontSize:12, fontWeight:700, color:t.textMuted, marginBottom:6, display:'block' }}>Name</label>
            <input value={name} onChange={e=>setName(e.target.value)} style={{...inputStyle, marginBottom:14}} placeholder="Full name" />

            {!editing && <>
              <label style={{ fontSize:12, fontWeight:700, color:t.textMuted, marginBottom:6, display:'block' }}>Email</label>
              <input value={email} onChange={e=>setEmail(e.target.value)} type="email" style={{...inputStyle, marginBottom:14}} placeholder="admin@example.com" />

              <label style={{ fontSize:12, fontWeight:700, color:t.textMuted, marginBottom:6, display:'block' }}>Password</label>
              <input value={password} onChange={e=>setPassword(e.target.value)} type="password" style={{...inputStyle, marginBottom:14}} placeholder="Minimum 8 characters" />
            </>}

            <label style={{ fontSize:12, fontWeight:700, color:t.textMuted, marginBottom:8, display:'block' }}>Sections this admin can access</label>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(140px, 1fr))', gap:8, marginBottom:20 }}>
              {NAV_ITEMS.map(item=>(
                <label key={item.id} style={{ display:'flex', alignItems:'center', gap:8, fontSize:13, color:t.text, cursor:'pointer', padding:'6px 8px', borderRadius:8, background:perms.includes(item.id)?t.accentBg:'transparent', minWidth:0 }}>
                  <input type="checkbox" checked={perms.includes(item.id)} onChange={()=>togglePerm(item.id)} style={{ flexShrink:0 }} />
                  <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{item.icon} {item.label}</span>
                </label>
              ))}
            </div>

            <div style={{ display:'flex', gap:10, justifyContent:'flex-end', flexWrap:'wrap' }}>
              <button onClick={()=>setShowForm(false)} style={{ padding:'10px 18px', borderRadius:10, border:`1px solid ${t.border}`, background:'none', color:t.text, fontSize:14, cursor:'pointer' }}>Cancel</button>
              <button onClick={save} disabled={saving} style={{ padding:'10px 18px', borderRadius:10, border:'none', background:t.accent, color:'#fff', fontSize:14, fontWeight:700, cursor:saving?'default':'pointer', opacity:saving?0.7:1 }}>{saving?'Saving...':(editing?'Save Changes':'Create Admin')}</button>
            </div>
          </div>
        </ModalWrap>
      )}
    </div>
  );
};

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
export default function AdminDashboard() {
  const navigate   = useNavigate();
  const isSuperAdmin = localStorage.getItem('vr-admin-role')==='superadmin';
  const permissions = useMemo(()=>{
    try { return JSON.parse(localStorage.getItem('vr-admin-permissions')||'[]'); } catch(e){ return []; }
  },[]);

  const { resolved: themeMode, setMode } = useTheme();
  const t = themes[themeMode]||themes['dark'];
  // URL-backed nav state - refresh/back/forward all reflect the open tab.
  const { section: urlSection } = useParams();
  const section    = urlSection || 'overview';
  const setSection = (id) => navigate(id === 'overview' ? '/admin/dashboard' : `/admin/dashboard/${id}`);
  const [collapsed,setCollapsed]= useState(false);
  const [badges,   setBadges]   = useState({});
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  // Retries twice on failure - a single dropped request on a flaky mobile
  // connection used to leave the fallback text logo showing for a
  // first-time visitor's whole session, since there was no cached copy
  // yet to fall back on and no second attempt.
  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      for(let attempt=0;attempt<3;attempt++){
        if(cancelled)return;
        try{
          const res=await fetch(`${API}/settings`);
          if(!res.ok)throw new Error('Settings fetch failed');
          const data=await res.json();
          const s=data.settings||data;
          if(!cancelled){setSiteSettings(s);setCachedSettings(s);}
          return;
        }catch(e){
          if(attempt<2)await new Promise(r=>setTimeout(r,800*(attempt+1)));
        }
      }
    })();
    return ()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(localStorage.getItem('vr-admin-auth')!=='true'){navigate('/admin/login');return;}
    const loadBadges=async()=>{
      try {
        // All three are independent - run together instead of one after
        // another, this fires every 45s for as long as the dashboard is
        // open so the 3x latency was paid on every single refresh.
        const [statsRes, draftRes, tRes, leadsRes] = await Promise.allSettled([
          fetch(`${API}/admin/stats`,{headers:authHeaders()}),
          fetch(`${API}/admin/batch-import/queue`,{headers:authHeaders()}),
          fetch(`${API}/admin/testimonial-submissions`,{headers:authHeaders()}),
          fetch(`${API}/admin/job-leads/count`,{headers:authHeaders()}),
        ]);

        if (statsRes.status!=='fulfilled' || !statsRes.value.ok) return;
        const data=await statsRes.value.json(); const s=data.stats||data;

        if (draftRes.status==='fulfilled' && draftRes.value.ok) {
          const draftData=await draftRes.value.json(); s.draft_jobs=draftData.total||0;
        }
        let pendingTestimonials=0;
        if (tRes.status==='fulfilled' && tRes.value.ok) {
          const tData=await tRes.value.json(); pendingTestimonials=(tData.submissions||[]).length;
        }
        let pendingLeads=0;
        if (leadsRes.status==='fulfilled' && leadsRes.value.ok) {
          const leadsData=await leadsRes.value.json(); pendingLeads=leadsData.total||0;
        }
        setBadges({
          applications:Number(s.pending_applications||s.pendingApplications||0),
          withdrawals:Number(s.pending_withdrawals||s.pendingWithdrawals||0),
          jobs:Number(s.draft_jobs||0),
          'batch-import':Number(s.draft_jobs||0),
          'job-leads':pendingLeads,
          settings:pendingTestimonials,
        });
      } catch(e){}
    };
    loadBadges();
    const id=setInterval(loadBadges,45000);
    // Sections that resolve a pending item (e.g. approving/rejecting an
    // influencer application) dispatch this instead of waiting up to 45s
    // for the next poll to reflect the new count.
    window.addEventListener('vr-admin-refresh-badges', loadBadges);
    return ()=>{ clearInterval(id); window.removeEventListener('vr-admin-refresh-badges', loadBadges); };
  },[navigate]);

  const handleLogout=()=>performLogout({ scope: 'admin', redirectTo: '/admin/login' });

  const handleSetTheme=(updater)=>{
    const next=typeof updater==='function'?updater(themeMode):updater;
    setMode(next);
  };

  const renderSection=()=>{
    switch(section){
      case 'overview':      return <OverviewSection      t={t} onNavigate={setSection}/>;
      case 'traffic':       return <TrafficAnalyticsSection t={t}/>;
      case 'users':         return <UsersSection         t={t}/>;
      case 'influencers':   return <InfluencersSection   t={t}/>;
      case 'applications':  return <ApplicationsSection  t={t}/>;
      case 'withdrawals':   return <WithdrawalsSection   t={t}/>;
      case 'jobs':          return <JobsSection          t={t}/>;
      case 'scam-reports':  return <ScamReportsSection   t={t}/>;
      case 'knowledge-base':return <KnowledgeBaseSection t={t}/>;
      case 'blog':          return <BlogSection t={t}/>;
      case 'batch-import':  return <BatchJobImporter />;
      case 'manual-jobs':   return <ManualJobsSection    t={t}/>;
      case 'job-leads':     return <JobLeadsSection t={t}/>;
      case 'subscriptions': return <SubscriptionsSection t={t}/>;
      case 'messaging':     return <MessagingSection     t={t}/>;
      case 'marketing-content': return <MarketingContentSection t={t}/>;
      case 'settings':      return <SettingsSection      t={t} isSuperAdmin={isSuperAdmin} initialTab={badges.settings>0?'content':undefined}/>;
      case 'admins':        return isSuperAdmin ? <AdminsSection t={t}/> : <OverviewSection t={t}/>;
      default:              return <OverviewSection      t={t}/>;
    }
  };

  return (
    <div style={{display:'flex',minHeight:'100vh',background:t.bg,fontFamily:"'Inter',sans-serif"}}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet"/>
      <Sidebar active={section} setActive={setSection} collapsed={collapsed} setCollapsed={setCollapsed} t={t} isSuperAdmin={isSuperAdmin} permissions={permissions} badges={badges} siteSettings={siteSettings} themeMode={themeMode}/>
      <div style={{flex:1,display:'flex',flexDirection:'column',minWidth:0,overflow:'auto'}}>
        <Topbar section={section} themeMode={themeMode} setThemeMode={handleSetTheme} onLogout={handleLogout} t={t}/>
        <div style={{flex:1}}>{renderSection()}</div>
      </div>
    </div>
  );
}