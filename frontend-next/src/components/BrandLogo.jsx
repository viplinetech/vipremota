'use client';

import React, { useId } from 'react';
import Link from 'next/link';

// Ported from the CRA app's BrandLogo.jsx. Renders the admin-uploaded
// light/dark logo (swapped by theme), falling back to the styled text
// wordmark if no logo has been uploaded yet.
const BrandLogo = ({ siteSettings, mode, accentColor = '#3B82F6', height = 36, mobileHeight = 26, to = '/', style = {} }) => {
  const src = mode === 'dark' ? siteSettings?.logo_dark_url : siteSettings?.logo_light_url;
  // Scoped per instance - see CRA BrandLogo.jsx for why a shared class name
  // here would let one instance's height win for every BrandLogo on the page.
  const rawId = useId();
  const logoClass = `vr-brand-logo-img-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;

  if (!src) {
    return (
      <Link
        href={to}
        style={{ cursor: 'pointer', fontWeight: 900, fontSize: `${Math.round(height * 0.55)}px`, letterSpacing: '-0.5px', textDecoration: 'none', color: 'inherit', ...style }}
      >
        Vip<span style={{ color: accentColor }}>Remota</span>
      </Link>
    );
  }

  return (
    <>
      <style>{`
        .${logoClass} { height: ${height}px; width: auto; display: block; }
        @media (max-width: 640px) { .${logoClass} { height: ${mobileHeight}px !important; } }
      `}</style>
      <Link href={to} style={{ display: 'inline-block', ...style }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- logo URL is admin-uploaded/external, not a local static asset */}
        <img className={logoClass} src={src} alt="VipRemota" style={{ cursor: 'pointer' }} />
      </Link>
    </>
  );
};

export default BrandLogo;
