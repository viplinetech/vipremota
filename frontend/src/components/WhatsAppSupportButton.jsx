import React, { useState } from 'react';

// Floating WhatsApp support bubble, shown on every public and logged-in page.
// Fully admin-controlled: number, pre-filled message, and on/off toggle all
// come from site_settings (support_whatsapp, whatsapp_widget_message,
// whatsapp_widget_enabled), edited in Admin > Settings > Site Settings.
export default function WhatsAppSupportButton({ siteSettings }) {
  const [hovered, setHovered] = useState(false);

  const enabled = siteSettings?.whatsapp_widget_enabled !== 'false';
  const rawNumber = siteSettings?.support_whatsapp || '';
  const digitsOnly = rawNumber.replace(/[^\d]/g, '');

  if (!enabled || !digitsOnly) return null;

  const message = siteSettings?.whatsapp_widget_message || "Hi VipRemota, I'd like some help.";
  const href = `https://wa.me/${digitsOnly}?text=${encodeURIComponent(message)}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      aria-label="Chat with us on WhatsApp"
      className="vr-whatsapp-btn"
      style={{
        position: 'fixed',
        bottom: 20,
        right: 20,
        zIndex: 9998,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        background: '#25D366',
        color: '#fff',
        borderRadius: 999,
        padding: hovered ? '12px 18px 12px 14px' : '14px',
        boxShadow: '0 6px 20px rgba(37,211,102,0.45)',
        textDecoration: 'none',
        transition: 'padding 0.2s ease',
        cursor: 'pointer',
      }}
    >
      <svg viewBox="0 0 32 32" width="26" height="26" fill="#fff" style={{ flexShrink: 0 }}>
        <path d="M16.001 3C9.373 3 4 8.373 4 15c0 2.386.702 4.607 1.912 6.47L4 29l7.72-1.87A11.94 11.94 0 0016 27c6.627 0 12-5.373 12-12S22.628 3 16.001 3zm0 21.8a9.77 9.77 0 01-4.98-1.36l-.357-.212-4.583 1.11 1.127-4.463-.233-.366A9.76 9.76 0 016.2 15c0-5.404 4.397-9.8 9.801-9.8 5.403 0 9.799 4.396 9.799 9.8 0 5.404-4.396 9.8-9.799 9.8zm5.36-7.34c-.293-.147-1.734-.856-2.003-.954-.269-.098-.464-.147-.66.147-.196.293-.757.954-.928 1.15-.171.196-.342.22-.635.073-.293-.147-1.236-.456-2.354-1.454-.87-.776-1.458-1.735-1.629-2.028-.171-.293-.018-.451.129-.598.132-.132.293-.342.44-.513.147-.171.196-.293.293-.489.098-.196.049-.367-.024-.514-.073-.147-.66-1.59-.904-2.178-.238-.572-.48-.494-.66-.503l-.562-.01c-.196 0-.514.073-.783.367-.269.293-1.026 1.003-1.026 2.445 0 1.442 1.05 2.836 1.197 3.032.147.196 2.067 3.156 5.008 4.428.7.302 1.246.483 1.672.618.702.223 1.341.192 1.847.117.563-.084 1.734-.709 1.978-1.393.245-.685.245-1.271.171-1.393-.073-.123-.269-.196-.562-.343z"/>
      </svg>
      {hovered && (
        <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>Chat with us</span>
      )}
    </a>
  );
}
