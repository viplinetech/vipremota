'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import BlogNav from './BlogNav';
import SiteFooter from './SiteFooter';
import { useTheme } from '@/context/ThemeContext';
import { BLOG_THEME as T, CATEGORY_LABELS } from '@/lib/blogConstants';
import { coverImageUrl } from '@/lib/api';

const formatDate = (d) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });

const fmtCount = (n = 0) => {
  if (n < 1000) return String(n);
  if (n < 1000000) return `${(n / 1000).toFixed(n % 1000 >= 100 ? 1 : 0)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
};

// Display-only on the listing page - liking happens on the single-post page.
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

export default function BlogIndexView({ initialPosts, initialSettings }) {
  const router = useRouter();
  const { resolved: themeMode, toggle } = useTheme();
  const t = T[themeMode];
  const [siteSettings] = useState(initialSettings || null);
  const [category, setCategory] = useState(null);

  const posts = category ? initialPosts.filter(p => p.category === category) : initialPosts;
  const usedCategories = [...new Set(initialPosts.map(p => p.category))];
  const [featured, ...rest] = posts;

  return (
    <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" }}>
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
        {posts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>📝</div>
            <p style={{ fontSize: 15, fontWeight: 700, color: t.text, marginBottom: 6 }}>New posts are on the way</p>
            <p style={{ fontSize: 13, color: t.textMuted }}>Check back soon for career advice and remote work guides.</p>
          </div>
        ) : (
          <>
            {featured && (
              <button onClick={() => router.push(`/blog/${featured.slug}`)} className="vr-blog-card vr-blog-featured" style={{
                alignItems: 'stretch',
                textAlign: 'left', borderRadius: 20, border: `1px solid ${t.border}`, overflow: 'hidden',
                background: t.bgCard, cursor: 'pointer', fontFamily: 'inherit', padding: 0, marginBottom: 36, width: '100%',
              }}>
                <div className="vr-blog-featured-img" style={{ position: 'relative', overflow: 'hidden' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- served dynamically by the backend */}
                  <img src={coverImageUrl(featured.slug)} alt={featured.title}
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
                <button key={p.id} onClick={() => router.push(`/blog/${p.slug}`)} className="vr-blog-card" style={{
                  textAlign: 'left', borderRadius: 18, border: `1px solid ${t.border}`, overflow: 'hidden',
                  background: t.bgCard, cursor: 'pointer', fontFamily: 'inherit', padding: 0, display: 'flex', flexDirection: 'column',
                }}>
                  <div style={{ position: 'relative', aspectRatio: '1200/630', overflow: 'hidden' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- served dynamically by the backend */}
                    <img src={coverImageUrl(p.slug)} alt={p.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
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

      <SiteFooter
        siteSettings={siteSettings}
        t={t}
        resolved={themeMode}
        contactInfo={{ whatsapp: siteSettings?.support_whatsapp || '', email: siteSettings?.support_email || '' }}
      />
    </div>
  );
}
