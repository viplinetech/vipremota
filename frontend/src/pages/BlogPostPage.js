import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import BlogNav from '../components/BlogNav';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';
import { sanitizeHtml } from '../utils/sanitizeHtml';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const SITE_URL = 'https://www.vipremota.com';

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

// Sets (and cleans up) the document-level SEO tags this one post needs:
// title, meta description, canonical link, Open Graph, and an Article
// JSON-LD block, so it's actually discoverable and shareable like a real
// standalone page, not just a client-rendered fragment search engines
// give up on indexing properly.
const useSeoForPost = (post) => {
  useEffect(() => {
    if (!post) return;
    const prevTitle = document.title;
    document.title = `${post.title} · VipRemota Blog`;

    const metaDesc = document.querySelector('meta[name="description"]');
    const prevDesc = metaDesc?.getAttribute('content');
    if (metaDesc) metaDesc.setAttribute('content', post.excerpt || '');

    const canonicalUrl = `${SITE_URL}/blog/${post.slug}`;
    let canonical = document.querySelector('link[rel="canonical"]');
    const prevCanonical = canonical?.getAttribute('href');
    if (canonical) canonical.setAttribute('href', canonicalUrl);

    const coverUrl = `${API}/api/blog/${post.slug}/cover.png`;
    const ogTags = { 'og:title': post.title, 'og:description': post.excerpt || '', 'og:url': canonicalUrl, 'og:type': 'article', 'og:image': coverUrl };
    const twitterTags = { 'twitter:title': post.title, 'twitter:description': post.excerpt || '', 'twitter:image': coverUrl };
    const restoreOg = [];
    Object.entries(ogTags).forEach(([prop, value]) => {
      const el = document.querySelector(`meta[property="${prop}"]`);
      if (el) { restoreOg.push([el, el.getAttribute('content')]); el.setAttribute('content', value); }
    });
    Object.entries(twitterTags).forEach(([name, value]) => {
      const el = document.querySelector(`meta[name="${name}"]`);
      if (el) { restoreOg.push([el, el.getAttribute('content')]); el.setAttribute('content', value); }
    });

    const jsonLd = document.createElement('script');
    jsonLd.type = 'application/ld+json';
    jsonLd.id = 'blog-post-jsonld';
    jsonLd.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Article',
      headline: post.title, description: post.excerpt, image: coverUrl,
      datePublished: post.published_at, dateModified: post.updated_at || post.published_at,
      author: { '@type': 'Organization', name: 'VipRemota' },
      publisher: { '@type': 'Organization', name: 'VipRemota', logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo512.png` } },
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
    });
    document.head.appendChild(jsonLd);

    return () => {
      document.title = prevTitle;
      if (metaDesc && prevDesc !== undefined) metaDesc.setAttribute('content', prevDesc);
      if (canonical && prevCanonical) canonical.setAttribute('href', prevCanonical);
      restoreOg.forEach(([el, value]) => el.setAttribute('content', value || ''));
      document.getElementById('blog-post-jsonld')?.remove();
    };
  }, [post]);
};

// A clean, single-row share bar: WhatsApp, X, LinkedIn, Facebook, and a
// copy-link button with its own "Copied!" confirmation state. Each platform
// gets its own brand color on hover so they're instantly recognizable
// rather than looking like generic identical icon buttons.
const SHARE_PLATFORMS = [
  { key: 'whatsapp', label: 'WhatsApp', color: '#25D366', icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12.001 2C6.478 2 2 6.478 2 12c0 1.85.505 3.58 1.382 5.065L2 22l5.077-1.362A9.94 9.94 0 0012.001 22C17.523 22 22 17.523 22 12S17.523 2 12.001 2zm5.4 14.15c-.225.63-1.316 1.21-1.816 1.24-.5.03-.9.19-3.02-.63-2.55-1-4.16-3.6-4.29-3.77-.13-.17-1.02-1.36-1.02-2.6 0-1.24.65-1.85.88-2.1.23-.25.5-.31.66-.31.17 0 .33 0 .48.01.15.01.36-.06.56.43.2.5.68 1.72.74 1.85.06.13.1.28.02.45-.08.17-.12.28-.24.43-.12.15-.25.34-.36.46-.12.13-.24.26-.1.51.14.25.62 1.03 1.34 1.67.92.82 1.7 1.08 1.95 1.2.25.12.4.1.55-.06.15-.17.63-.73.8-.98.17-.25.34-.2.56-.12.23.08 1.44.68 1.69.8.25.13.41.19.47.3.06.11.06.63-.16 1.24z"/></svg>
  )},
  { key: 'twitter', label: 'X', color: '#000000', icon: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
  )},
  { key: 'linkedin', label: 'LinkedIn', color: '#0A66C2', icon: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.03-1.85-3.03-1.85 0-2.14 1.45-2.14 2.94v5.66H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.07 2.07 0 11.02-4.13 2.07 2.07 0 01-.02 4.13zM7.12 20.45H3.56V9h3.56z"/></svg>
  )},
  { key: 'facebook', label: 'Facebook', color: '#1877F2', icon: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.51 1.49-3.9 3.77-3.9 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.89h2.78l-.44 2.91h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94z"/></svg>
  )},
];

const fmtCount = (n = 0) => {
  if (n < 1000) return String(n);
  if (n < 1000000) return `${(n / 1000).toFixed(n % 1000 >= 100 ? 1 : 0)}k`;
  return `${(n / 1000000).toFixed(1)}M`;
};

// Views are display-only (server-tracked, incremented once per browser
// session - see the effect in BlogPostPage below). Likes are interactive:
// no account required, "have I liked this" is remembered per-browser via
// localStorage so the same reader can't inflate the count by re-clicking,
// but nothing here requires the reader to be logged in - most blog traffic
// on a content-marketing page like this is anonymous.
const LIKED_POSTS_KEY = 'vr-liked-posts';
const getLikedPosts = () => { try { return JSON.parse(localStorage.getItem(LIKED_POSTS_KEY) || '[]'); } catch { return []; } };
const setPostLiked = (slug, liked) => {
  const set = new Set(getLikedPosts());
  if (liked) set.add(slug); else set.delete(slug);
  localStorage.setItem(LIKED_POSTS_KEY, JSON.stringify([...set]));
};

const PostStats = ({ post, t, size = 'md' }) => {
  const [liked, setLiked] = useState(() => getLikedPosts().includes(post.slug));
  const [likeCount, setLikeCount] = useState(post.like_count || 0);
  const [busy, setBusy] = useState(false);

  const toggleLike = async (e) => {
    e.stopPropagation(); e.preventDefault();
    if (busy) return;
    setBusy(true);
    const nextLiked = !liked;
    setLiked(nextLiked);
    setLikeCount(c => Math.max(0, c + (nextLiked ? 1 : -1)));
    setPostLiked(post.slug, nextLiked);
    try {
      const res = await fetch(`${API}/api/blog/${post.slug}/like`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liked: nextLiked }),
      });
      if (res.ok) { const data = await res.json(); setLikeCount(data.like_count); }
    } catch (e2) { /* optimistic state already applied - fine either way */ }
    finally { setBusy(false); }
  };

  const big = size === 'lg';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: big ? 14 : 10 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: big ? 13 : 12, fontWeight: 600, color: t.textFaint }}>
        <svg width={big ? 16 : 14} height={big ? 16 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        {fmtCount(post.view_count || 0)}
      </span>
      <button onClick={toggleLike} disabled={busy} aria-label={liked ? 'Unlike this post' : 'Like this post'} style={{
        display: 'flex', alignItems: 'center', gap: 5, background: 'none', border: 'none', cursor: busy ? 'wait' : 'pointer',
        padding: 0, fontSize: big ? 13 : 12, fontWeight: 700, color: liked ? '#EF4444' : t.textFaint,
        transition: 'color 0.15s, transform 0.15s', transform: liked ? 'scale(1.03)' : 'scale(1)',
      }}>
        <svg width={big ? 17 : 14} height={big ? 17 : 14} viewBox="0 0 24 24" fill={liked ? '#EF4444' : 'none'} stroke="currentColor" strokeWidth="2" style={{ transition: 'fill 0.15s' }}>
          <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/>
        </svg>
        {fmtCount(likeCount)}
      </button>
    </div>
  );
};

const ShareBar = ({ url, title, t }) => {
  const [copied, setCopied] = useState(false);
  const shareLinks = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${title} - ${url}`)}`,
    twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  };
  const copyLink = () => {
    navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, marginRight: 2 }}>Share:</span>
      {SHARE_PLATFORMS.map(p => (
        <a key={p.key} href={shareLinks[p.key]} target="_blank" rel="noopener noreferrer" aria-label={`Share on ${p.label}`}
          style={{
            width: 38, height: 38, borderRadius: '50%', border: `1px solid ${t.border}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.textMuted,
            transition: 'all 0.18s', flexShrink: 0,
          }}
          onMouseEnter={e => { e.currentTarget.style.background = p.color; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = p.color; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = t.textMuted; e.currentTarget.style.borderColor = t.border; }}
        >{p.icon}</a>
      ))}
      <button onClick={copyLink} aria-label="Copy link" style={{
        width: 38, height: 38, borderRadius: '50%', border: `1px solid ${copied ? t.accent : t.border}`,
        background: copied ? t.accentBg : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: copied ? t.accent : t.textMuted, cursor: 'pointer', transition: 'all 0.18s', flexShrink: 0,
      }}>
        {copied ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
        ) : (
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg>
        )}
      </button>
    </div>
  );
};

export default function BlogPostPage() {
  const navigate = useNavigate();
  const { slug } = useParams();
  const { resolved: themeMode, toggle } = useTheme();
  const t = T[themeMode];
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const isLoggedIn = !!localStorage.getItem('vr-token');

  useSeoForPost(post);

  useEffect(() => {
    fetch(`${API}/api/settings`).then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) { setSiteSettings(data.settings); setCachedSettings(data.settings); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true); setNotFound(false); setPost(null);
    fetch(`${API}/api/blog/${slug}`).then(async r => {
      if (!r.ok) { setNotFound(true); return; }
      const data = await r.json();
      setPost(data.post);
    }).catch(() => setNotFound(true)).finally(() => setLoading(false));
  }, [slug]);

  // Records exactly one view per browser session per post - a page
  // refresh or React re-render doesn't inflate it, only a genuinely new
  // visit (new tab/session) does.
  useEffect(() => {
    if (!post?.slug) return;
    const key = `vr-viewed-${post.slug}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    fetch(`${API}/api/blog/${post.slug}/view`, { method: 'POST' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.view_count != null) setPost(p => p && ({ ...p, view_count: data.view_count })); })
      .catch(() => {});
  }, [post?.slug]);

  return (
    <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet" />
      <style>{`
        .vr-blog-body p { margin: 0 0 18px; font-size: 16px; line-height: 1.85; color: ${t.text}; }
        .vr-blog-body h2 { font-size: 22px; font-weight: 800; margin: 32px 0 14px; color: ${t.text}; }
        .vr-blog-body h3 { font-size: 18px; font-weight: 700; margin: 26px 0 12px; color: ${t.text}; }
        .vr-blog-body ul, .vr-blog-body ol { margin: 0 0 18px; padding-left: 22px; }
        .vr-blog-body li { font-size: 16px; line-height: 1.8; color: ${t.text}; margin-bottom: 6px; }
        .vr-blog-body strong { color: ${t.text}; }
        .vr-blog-body em { color: ${t.text}; }
        .vr-blog-body u { text-decoration-color: ${t.accent}; }
        .vr-blog-body a { color: ${t.accent}; text-decoration: underline; }
        .vr-blog-body blockquote { margin: 0 0 18px; padding: 4px 20px; border-left: 3px solid ${t.accent}; color: ${t.textMuted}; font-style: italic; }
        .vr-blog-body img { max-width: 100%; height: auto; border-radius: 12px; margin: 12px 0; display: block; }
        @media (max-width: 640px) {
          .vr-blog-post-wrap { padding: 16px 16px 56px !important; }
          .vr-blog-body p, .vr-blog-body li { font-size: 15px !important; }
          .vr-blog-body h2 { font-size: 19px !important; margin: 26px 0 12px !important; }
          .vr-blog-body h3 { font-size: 16.5px !important; }
        }
      `}</style>

      <BlogNav t={t} themeMode={themeMode} toggleTheme={toggle} siteSettings={siteSettings} />

      <div className="vr-blog-post-wrap" style={{ maxWidth: 760, margin: '0 auto', padding: '20px 24px 80px' }}>
        <button onClick={() => navigate('/blog')} style={{ background: 'none', border: `1px solid ${t.border}`, borderRadius: 10, padding: '8px 16px', color: t.textMuted, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', marginBottom: 20 }}>← All Posts</button>
        {loading ? (
          <p style={{ textAlign: 'center', color: t.textMuted, padding: '80px 0' }}>Loading…</p>
        ) : notFound ? (
          <div style={{ textAlign: 'center', padding: '80px 20px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
            <p style={{ fontSize: 16, fontWeight: 700, color: t.text, marginBottom: 6 }}>Post not found</p>
            <p style={{ fontSize: 13, color: t.textMuted, marginBottom: 20 }}>This post may have been moved or unpublished.</p>
            <button onClick={() => navigate('/blog')} style={{ padding: '10px 22px', borderRadius: 10, border: 'none', background: t.accent, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Back to Blog</button>
          </div>
        ) : post && (
          <>
            <span style={{ fontSize: 11, fontWeight: 800, color: t.gold, textTransform: 'uppercase', letterSpacing: 0.6 }}>{CATEGORY_LABELS[post.category] || post.category}</span>
            <h1 style={{ fontSize: 'clamp(26px,4.5vw,38px)', fontWeight: 900, letterSpacing: '-0.5px', lineHeight: 1.25, margin: '8px 0 16px' }}>{post.title}</h1>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14, marginBottom: 12 }}>
              <p style={{ fontSize: 13, color: t.textFaint, margin: 0 }}>
                {new Date(post.published_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })} · {post.reading_minutes} min read
              </p>
              <PostStats post={post} t={t} size="lg" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 24, paddingBottom: 20, borderBottom: `1px solid ${t.border}` }}>
              <ShareBar url={`${SITE_URL}/blog/${post.slug}`} title={post.title} t={t} />
            </div>

            <div className="vr-blog-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content_html) }} />
            {post.tags?.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 30, paddingTop: 24, borderTop: `1px solid ${t.border}` }}>
                {post.tags.map((tag, i) => (
                  <span key={i} style={{ fontSize: 12, fontWeight: 600, padding: '5px 12px', borderRadius: 100, background: t.accentBg, color: t.accent }}>#{tag}</span>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 30, paddingTop: 24, borderTop: `1px solid ${t.border}` }}>
              <ShareBar url={`${SITE_URL}/blog/${post.slug}`} title={post.title} t={t} />
            </div>

            {isLoggedIn ? (
              <div style={{ marginTop: 32, padding: '22px', borderRadius: 16, background: t.bgCard, border: `1px solid ${t.border}`, textAlign: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 10 }}>Your next match could be waiting right now.</p>
                <button onClick={() => navigate('/dashboard')} style={{ padding: '11px 26px', borderRadius: 10, border: 'none', background: t.accent, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Browse Today's Jobs →</button>
              </div>
            ) : (
              <div style={{ marginTop: 32, padding: '22px', borderRadius: 16, background: t.bgCard, border: `1px solid ${t.border}`, textAlign: 'center' }}>
                <p style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 10 }}>Ready to find a real remote job?</p>
                <button onClick={() => navigate('/register')} style={{ padding: '11px 26px', borderRadius: 10, border: 'none', background: t.accent, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Join VipRemota Free</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
