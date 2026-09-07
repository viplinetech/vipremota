'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { goCra } from '@/lib/dashboardHandoff';

export default function FreePlanNotice({ t, isLoggedIn }) {
  const router = useRouter();

  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12,
      background: `${t.gold}12`, border: `1px solid ${t.gold}35`, borderRadius: 14,
      padding: '14px 20px', marginBottom: 20,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ fontSize: 20 }}>🔓</span>
        <div>
          <p style={{ fontSize: 14, fontWeight: 700, color: t.text, margin: 0 }}>You&apos;re on the Free plan</p>
          <p style={{ fontSize: 12, color: t.textMuted, margin: 0 }}>Company names and direct apply links are reserved for subscribers.</p>
        </div>
      </div>
      <button
        onClick={() => isLoggedIn ? goCra('/dashboard/subscription') : router.push('/pricing')}
        style={{ background: t.gold, color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}
      >
        Subscribe →
      </button>
    </div>
  );
}
