'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { goCra } from '@/lib/dashboardHandoff';

const PRO_FEATURES = [
  'AI CV Builder (30/month)',
  'AI Cover Letter Builder (15/month)',
  'Priority Email Job Alerts 🔔',
  'LinkedIn Profile Optimizer 💼',
  'Priority job matching',
  'Priority support',
];

export default function UpgradeGateModal({ t, onClose, isLoggedIn }) {
  const router = useRouter();

  const handleUnlock = () => {
    onClose();
    if (!isLoggedIn) router.push('/register');
    else goCra('/dashboard/subscription');
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '20px' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: '20px', padding: '32px', maxWidth: '440px', width: '100%', maxHeight: '90vh', overflowY: 'auto', textAlign: 'center' }}>
        <div style={{ fontSize: 44, marginBottom: 12 }}>🔒</div>
        <h2 style={{ fontSize: 19, fontWeight: 800, color: t.text, marginBottom: 8 }}>This Opportunity Is Reserved for Subscribers</h2>
        <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.7, marginBottom: 20 }}>
          The company name and direct apply link for this role are visible only to subscribed members. Subscribe to unlock this job, and every other one.
        </p>

        <div style={{ background: t.bgSecondary || t.bg, border: `1px solid ${t.border}`, borderRadius: 14, padding: '18px 20px', marginBottom: 22, textAlign: 'left' }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 12 }}>What you unlock</p>
          {[...PRO_FEATURES, 'Full company names & direct apply links'].map((f, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: i < PRO_FEATURES.length ? 8 : 0 }}>
              <span style={{ color: t.success, fontSize: 13, flexShrink: 0 }}>✓</span>
              <span style={{ fontSize: 13, color: t.text }}>{f}</span>
            </div>
          ))}
        </div>

        <button onClick={handleUnlock} style={{ width: '100%', padding: '14px', fontSize: 15, fontWeight: 700, marginBottom: 10, background: t.accent, color: '#fff', border: 'none', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit' }}>
          Unlock Full Access →
        </button>
        <button onClick={onClose} style={{ background: 'none', border: 'none', color: t.textMuted, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>
          Maybe later
        </button>
      </div>
    </div>
  );
}
