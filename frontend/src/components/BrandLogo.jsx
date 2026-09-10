import React, { useId } from 'react';

// Single shared brand mark used across every page's header/nav. Renders the
// admin-uploaded light or dark mode logo image (swapped automatically based
// on the page's current theme), and falls back to the original styled text
// wordmark if the admin hasn't uploaded a logo yet, so no page ever looks
// broken pre-configuration.
//
// height/mobileHeight control the rendered size; width is always "auto" so
// the uploaded rectangular logo (e.g. 995x236px) keeps its own aspect ratio
// rather than being stretched or cropped.
const BrandLogo = ({ siteSettings, mode, accentColor = '#3B82F6', height = 36, mobileHeight = 26, onClick, to = '/', style = {} }) => {
  const src = mode === 'dark' ? siteSettings?.logo_dark_url : siteSettings?.logo_light_url;
  // Scoped per instance - a page can mount more than one BrandLogo (nav +
  // footer) with different heights; a shared class name here would let
  // whichever instance's <style> renders last in the DOM win the cascade
  // for every instance on the page.
  const rawId = useId();
  const logoClass = `vr-brand-logo-img-${rawId.replace(/[^a-zA-Z0-9]/g, '')}`;

  // A real browser navigation, not React Router's navigate() - "home" (the
  // default `to`) always lives on the separate Next.js app, never a CRA
  // route, so a soft client-side route change here only ever unmounts the
  // whole page, matches CRA's catch-all "*" route, mounts a redirect
  // component, and THEN fires a real navigation from there - three extra
  // steps of indirection with nothing to show for it, and confirmed live
  // as a source of an intermittent white-screen hang, unlike logout.js's
  // direct window.location.href, which has been rock solid. Every caller
  // that does pass its own `to`/`onClick` (in-app links) is unaffected.
  const handleClick = onClick || (() => { window.location.href = to; });

  if (!src) {
    return (
      <span
        onClick={handleClick}
        style={{ cursor: 'pointer', fontWeight: 900, fontSize: `${Math.round(height * 0.55)}px`, letterSpacing: '-0.5px', ...style }}
      >
        Vip<span style={{ color: accentColor }}>Remota</span>
      </span>
    );
  }

  return (
    <>
      <style>{`
        .${logoClass} { height: ${height}px; width: auto; display: block; }
        @media (max-width: 640px) { .${logoClass} { height: ${mobileHeight}px !important; } }
      `}</style>
      <img
        className={logoClass}
        src={src}
        alt="VipRemota"
        onClick={handleClick}
        style={{ cursor: 'pointer', ...style }}
      />
    </>
  );
};

export default BrandLogo;
