'use client';

import React from 'react';

const ICON_PATHS = {
  briefcase: <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/></>,
  globe:     <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></>,
  verified:  <><path d="M12 2l2.4 1.4 2.8-.3 1.1 2.6 2.6 1.1-.3 2.8L22 12l-1.4 2.4.3 2.8-2.6 1.1-1.1 2.6-2.8-.3L12 22l-2.4-1.4-2.8.3-1.1-2.6-2.6-1.1.3-2.8L2 12l1.4-2.4-.3-2.8 2.6-1.1 1.1-2.6 2.8.3z"/><path d="M9 12l2 2 4-4"/></>,
  document:  <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/></>,
  search:    <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></>,
  growth:    <><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></>,
};

const CHIPS = [
  { top: '10%',  left: '6%',  size: 76, delay: '0s',   icon: 'briefcase' },
  { top: '18%',  left: '88%', size: 66, delay: '0.6s', icon: 'globe' },
  { top: '40%',  left: '3%',  size: 58, delay: '1.2s', icon: 'verified' },
  { top: '64%',  left: '92%', size: 72, delay: '0.3s', icon: 'document' },
  { top: '80%',  left: '8%',  size: 62, delay: '0.9s', icon: 'search' },
  { top: '86%',  left: '86%', size: 56, delay: '1.5s', icon: 'growth' },
];

const AuthBackdrop = ({ resolved = 'dark', accent = '#3B82F6', gold = '#F59E0B' }) => {
  const dark = resolved === 'dark';
  const dotColor = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)';
  const chipBg = dark ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.65)';
  const chipBorder = dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.07)';
  const iconColor = dark ? 'rgba(226,232,255,0.55)' : 'rgba(30,41,59,0.38)';

  return (
    <div aria-hidden="true" style={{ position:'fixed', inset:0, overflow:'hidden', pointerEvents:'none', zIndex:0 }}>
      <style>{`
        @keyframes authFloat { 0%,100%{ transform:translateY(0px); } 50%{ transform:translateY(-12px); } }
        .auth-bg-chip { animation: authFloat 7s ease-in-out infinite; }
        /* Below 820px (phones and most tablets): drop the floating icon
           chips, the dotted grid, and the busy multi-blob gradient entirely,
           replacing it with one plain, subtle glossy gradient instead - the
           full animated version is a desktop-only flourish; on a small
           screen it read as cluttered rather than premium. */
        @media (max-width:820px){
          .auth-bg-chip { display:none !important; }
          .auth-bg-dots { display:none; }
          .auth-bg-blobs { background:${`linear-gradient(160deg, ${accent}${dark?'1c':'0f'} 0%, transparent 45%, ${gold}${dark?'14':'0a'} 100%)`} !important; }
        }
      `}</style>

      <div className="auth-bg-blobs" style={{
        position:'absolute', inset:0,
        background:`radial-gradient(ellipse 900px 600px at 12% -6%, ${accent}${dark?'26':'14'}, transparent 60%),
                    radial-gradient(ellipse 760px 560px at 94% 6%, ${gold}${dark?'20':'10'}, transparent 55%),
                    radial-gradient(ellipse 700px 500px at 50% 108%, ${accent}${dark?'18':'0c'}, transparent 60%)`,
      }}/>

      <div className="auth-bg-dots" style={{
        position:'absolute', inset:0,
        backgroundImage:`radial-gradient(${dotColor} 1.4px, transparent 1.4px)`,
        backgroundSize:'26px 26px',
        maskImage:'radial-gradient(ellipse 80% 70% at 50% 40%, black 0%, transparent 75%)',
        WebkitMaskImage:'radial-gradient(ellipse 80% 70% at 50% 40%, black 0%, transparent 75%)',
      }}/>

      {CHIPS.map((c, i) => (
        <div key={i} className="auth-bg-chip" style={{
          position:'absolute', top:c.top, left:c.left,
          width:c.size, height:c.size, borderRadius:20,
          background:chipBg, border:`1px solid ${chipBorder}`,
          display:'flex', alignItems:'center', justifyContent:'center',
          backdropFilter:'blur(6px)', WebkitBackdropFilter:'blur(6px)',
          boxShadow: dark ? '0 8px 24px rgba(0,0,0,0.28)' : '0 8px 24px rgba(15,23,42,0.06)',
          animationDelay:c.delay,
        }}>
          <svg width={c.size*0.44} height={c.size*0.44} viewBox="0 0 24 24" fill="none" stroke={iconColor} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {ICON_PATHS[c.icon]}
          </svg>
        </div>
      ))}
    </div>
  );
};

export default AuthBackdrop;
