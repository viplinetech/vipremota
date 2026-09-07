import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BlogNav from '../components/BlogNav';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const T = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', border: '#1A2940',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.12)', gold: '#F59E0B',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', border: '#E2E8F0',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)', gold: '#D97706',
  },
};

const CATEGORY_LABELS = {
  'job-search-strategy': 'Job Search Strategy', 'interview-prep': 'Interview Prep',
  'cv-and-cover-letters': 'CV & Cover Letters', 'remote-work-skills': 'Remote Work Skills',
  'scam-awareness': 'Scam Awareness', 'salary-and-negotiation': 'Salary & Negotiation',
  'freelancing': 'Freelancing', 'career-growth': 'Career Growth', 'platform-insights': 'Platform Insights',
};

const fmtCount = (n = 0) => {
  if (n < 1000) return String(n);
  if (n < 1000000) return `${(n / 1000).toFixed(n % 1000 >= 100 ? 1 : 0)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
};

// Display-only on the listing page - liking happens on the single-post
// page, where a reader has actually read something worth reacting to.
const MiniStats = ({ post, t }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 12, color: t.textFaint }}>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
      {fmtCount(post.view_count || 0)}
    </span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>
      {fmtCount(post.like_count || 0)}
    </span>
  </span>
);

export default function BlogPage() {
  const navigate = useNavigate();
  const { resolved: themeMode, toggle } = useTheme();
  const t = T[themeMode];
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState(null);

  useEffect(() => {
    document.title = 'Career Blog · VipRemota';
    let meta = document.querySelector('meta[name="description"]');
    const prevDescription = meta?.getAttribute('content');
    if (meta) meta.setAttribute('content', 'Practical, no-fluff career advice for Nigerian and African remote job seekers: interview prep, CV tips, scam awareness, and real hiring trends from VipRemota.');
    return () => { if (meta && prevDescription) meta.setAttribute('content', prevDescription); };
  }, []);

  useEffect(() => {
    fetch(`${API}/api/settings`).then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) { setSiteSettings(data.settings); setCachedSettings(data.settings); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: 30 });
    if (category) params.set('category', category);
    fetch(`${API}/api/blog?${params}`).then(r => r.ok ? r.json() : null).then(data => {
      setPosts(data?.posts || []);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [category]);

  const usedCategories = [...new Set(posts.map(p => p.category))];
  const [featured, ...rest] = posts;

  const coverUrl = (slug) => `${API}/api/blog/${slug}/cover.png`;
  const formatDate = (d) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet" />
      <style>{`
        .vr-blog-card { transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease; }
        .vr-blog-card:hover { transform: translateY(-4px); border-color: ${t.accent}55 !important; box-shadow: 0 16px 36px rgba(0,0,0,${themeMode === 'dark' ? '0.35' : '0.1'}); }
        .vr-blog-card img { transition: transform 0.4s ease; }
        .vr-blog-card:hover img { transform: scale(1.05); }
        .vr-blog-grid { display: grid; gap: 24px; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); }
        .vr-blog-featured { display: grid; grid-template-columns: minmax(0,1.15fr) minmax(0,1fr); }
        .vr-blog-featured-img { min-height: 220px; }
        .vr-blog-featured-body { padding: 32px 34px; gap: 12px; }
        .vr-blog-hero-wrap { padding: 40px 24px 8px; }
        .vr-blog-container { padding: 0 24px 70px; }
        @media (max-width: 640px) {
          .vr-blog-grid { grid-template-columns: 1fr; gap: 16px; }
          .vr-blog-featured { grid-template-columns: 1fr; }
          .vr-blog-featured-img { min-height: 0; aspect-ratio: 1200/630; }
          .vr-blog-featured-body { padding: 20px; gap: 10px; }
          .vr-blog-hero-wrap { padding: 28px 16px 4px; }
          .vr-blog-container { padding: 0 16px 48px; }
        }
      `}</style>

      <BlogNav t={t} themeMode={themeMode} toggleTheme={toggle} siteSettings={siteSettings} />

      <div className="vr-blog-hero-wrap" style={{ maxWidth: 720, margin: '0 auto', textAlign: 'center' }}>
        <h1 style={{ fontSize: 'clamp(26px,6vw,38px)', fontWeight: 900, letterSpacing: '-1px', marginBottom: 10 }}>VipRemota Career Blog</h1>
        <p style={{ fontSize: 15, color: t.textMuted, marginBottom: 24 }}>Practical advice for finding, landing, and keeping a real remote job. No fluff.</p>
      </div>

      {usedCategories.length > 1 && (
        <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 16px 32px', display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button onClick={() => setCategory(null)} style={{ padding: '8px 16px', borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1.5px solid ${!category ? t.accent : t.border}`, background: !category ? t.accentBg : 'none', color: !category ? t.accent : t.textMuted }}>All</button>
          {usedCategories.map(c => (
            <button key={c} onClick={() => setCategory(c)} style={{ padding: '8px 16px', borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', border: `1.5px solid ${category === c ? t.accent : t.border}`, background: category === c ? t.accentBg : 'none', color: category === c ? t.accent : t.textMuted }}>
              {CATEGORY_LABELS[c] || c}
            </button>
          ))}
        </div>
      )}

      <div className="vr-blog-container" style={{ maxWidth: 1100, margin: '0 auto' }}>
        {loading ? (
          <div className="vr-blog-grid">
            {[0,1,2].map(i => (
              <div key={i} style={{ borderRadius: 18, border: `1px solid ${t.border}`, overflow: 'hidden', background: t.bgCard }}>
                <div style={{ aspectRatio: '1200/630', background: t.border, opacity: 0.4 }} />
                <div style={{ padding: 20 }}>
                  <div style={{ height: 12, width: '40%', background: t.border, borderRadius: 6, marginBottom: 12 }} />
                  <div style={{ height: 16, width: '90%', background: t.border, borderRadius: 6, marginBottom: 8 }} />
                  <div style={{ height: 16, width: '60%', background: t.border, borderRadius: 6 }} />
                </div>
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>📝</div>
            <p style={{ fontSize: 15, fontWeight: 700, color: t.text, marginBottom: 6 }}>New posts are on the way</p>
            <p style={{ fontSize: 13, color: t.textMuted }}>Check back soon for career advice and remote work guides.</p>
          </div>
        ) : (
          <>
            {/* Featured post: the most recent one, given room to breathe */}
            {featured && (
              <button onClick={() => navigate(`/blog/${featured.slug}`)} className="vr-blog-card vr-blog-featured" style={{
                alignItems: 'stretch',
                textAlign: 'left', borderRadius: 20, border: `1px solid ${t.border}`, overflow: 'hidden',
                background: t.bgCard, cursor: 'pointer', fontFamily: 'inherit', padding: 0, marginBottom: 36, width: '100%',
              }}>
                <div className="vr-blog-featured-img" style={{ position: 'relative', overflow: 'hidden' }}>
                  <img src={coverUrl(featured.slug)} alt={featured.title} loading="eager"
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div className="vr-blog-featured-body" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: t.gold, textTransform: 'uppercase', letterSpacing: 0.6 }}>{CATEGORY_LABELS[featured.category] || featured.category} · Latest</span>
                  <h2 style={{ fontSize: 'clamp(19px,4vw,24px)', fontWeight: 800, color: t.text, lineHeight: 1.3, margin: 0 }}>{featured.title}</h2>
                  <p style={{ fontSize: 14, color: t.textMuted, lineHeight: 1.7, margin: 0 }}>{featured.excerpt}</p>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 }}>
                    <span style={{ fontSize: 12, color: t.textFaint }}>{featured.reading_minutes} min read · {formatDate(featured.published_at)}</span>
                    <MiniStats post={featured} t={t} />
                  </div>
                </div>
              </button>
            )}

            <div className="vr-blog-grid">
              {rest.map(p => (
                <button key={p.id} onClick={() => navigate(`/blog/${p.slug}`)} className="vr-blog-card" style={{
                  textAlign: 'left', borderRadius: 18, border: `1px solid ${t.border}`, overflow: 'hidden',
                  background: t.bgCard, cursor: 'pointer', fontFamily: 'inherit', padding: 0, display: 'flex', flexDirection: 'column',
                }}>
                  <div style={{ position: 'relative', aspectRatio: '1200/630', overflow: 'hidden' }}>
                    <img src={coverUrl(p.slug)} alt={p.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  </div>
                  <div style={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: t.gold, textTransform: 'uppercase', letterSpacing: 0.5 }}>{CATEGORY_LABELS[p.category] || p.category}</span>
                    <h2 style={{ fontSize: 17, fontWeight: 800, color: t.text, lineHeight: 1.4, margin: 0 }}>{p.title}</h2>
                    <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.6, margin: 0, flex: 1 }}>{p.excerpt}</p>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 }}>
                      <span style={{ fontSize: 12, color: t.textFaint }}>{p.reading_minutes} min read · {formatDate(p.published_at)}</span>
                      <MiniStats post={p} t={t} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
