import React, { useState } from 'react';

// Admin-managed advertisement banner - image or text, shown on the landing
// page, job listings page, and user dashboard. Renders nothing if inactive.
// Always shows a small "Advertisement" label (transparency for users) and a
// session-only dismiss button. Height is capped via clamp() so it scales
// down cleanly on mobile without ever dominating the viewport.
export default function AdBanner({ config }) {
  const [dismissed, setDismissed] = useState(false);

  if (!config?.active || dismissed) return null;

  const isImage = config.type === 'image' && config.image_url;
  const wrapperStyle = {
    position: 'relative',
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    margin: '20px 0',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    position: 'absolute',
    top: 8,
    left: 10,
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.85)',
    background: 'rgba(0,0,0,0.35)',
    padding: '2px 8px',
    borderRadius: 6,
    zIndex: 2,
  };

  const dismissStyle = {
    position: 'absolute',
    top: 6,
    right: 8,
    zIndex: 2,
    background: 'rgba(0,0,0,0.35)',
    border: 'none',
    color: '#fff',
    width: 32,
    height: 32,
    borderRadius: '50%',
    cursor: 'pointer',
    fontSize: 13,
    lineHeight: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const content = isImage ? (
    <img
      src={config.image_url}
      alt={config.headline || 'Advertisement'}
      style={{
        width: '100%',
        height: 'clamp(80px, 12vw, 160px)',
        objectFit: 'cover',
        display: 'block',
      }}
    />
  ) : (
    <div style={{
      width: '100%',
      minHeight: 'clamp(80px, 12vw, 160px)',
      background: config.bg_color || '#1E293B',
      color: config.text_color || '#FFFFFF',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'flex-start',
      gap: 6,
      padding: '18px 24px',
      boxSizing: 'border-box',
    }}>
      {config.headline && <div style={{ fontSize: 16, fontWeight: 800 }}>{config.headline}</div>}
      {config.subtext && <div style={{ fontSize: 13, opacity: 0.9 }}>{config.subtext}</div>}
      {config.cta_text && (
        <span style={{
          marginTop: 4, fontSize: 12, fontWeight: 700, padding: '6px 14px',
          borderRadius: 20, background: 'rgba(255,255,255,0.18)',
        }}>
          {config.cta_text} →
        </span>
      )}
    </div>
  );

  return (
    <div style={wrapperStyle}>
      <span style={labelStyle}>Ad</span>
      <button onClick={() => setDismissed(true)} style={dismissStyle} aria-label="Dismiss advertisement">✕</button>
      {config.link_url ? (
        <a href={config.link_url} target="_blank" rel="noopener noreferrer sponsored" style={{ display: 'block', textDecoration: 'none' }}>
          {content}
        </a>
      ) : content}
    </div>
  );
}
