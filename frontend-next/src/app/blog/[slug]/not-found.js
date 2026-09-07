'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import BlogNav from '@/components/BlogNav';
import { useTheme } from '@/context/ThemeContext';
import { BLOG_THEME as T } from '@/lib/blogConstants';

export default function BlogPostNotFound() {
  const { resolved: themeMode, toggle } = useTheme();
  const t = T[themeMode];
  const [siteSettings] = useState(null);

  return (
    <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" }}>
      <BlogNav t={t} themeMode={themeMode} toggleTheme={toggle} siteSettings={siteSettings} />
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '80px 24px', textAlign: 'center' }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
        <p style={{ fontSize: 16, fontWeight: 700, color: t.text, marginBottom: 6 }}>Post not found</p>
        <p style={{ fontSize: 13, color: t.textMuted, marginBottom: 20 }}>This post may have been moved or unpublished.</p>
        <Link href="/blog" style={{ display: 'inline-block', padding: '10px 22px', borderRadius: 10, background: t.accent, color: '#fff', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>Back to Blog</Link>
      </div>
    </div>
  );
}
