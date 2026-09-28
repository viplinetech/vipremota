'use client';

import React from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import CompanyCopyright from './CompanyCopyright';

// Shared full footer, ported from LandingView.jsx's inline footer so every
// page (landing, blog, and anywhere else that wants the full version
// instead of Jobs' minimal one-liner) renders the exact same markup and
// links instead of a second, driftable copy. Pricing points at the
// standalone /pricing page rather than the landing page's "#pricing"
// in-page anchor, since that anchor only resolves when you're already on
// the landing page.
const SiteFooter = ({ siteSettings, t, resolved, contactInfo = { whatsapp: '', email: '' } }) => {
  const columns = [
    { title: 'Platform', links: [
      { l: 'Features', h: '/#features' },
      { l: 'How It Works', h: '/#how-it-works' },
      { l: 'Pricing', h: '/pricing' },
      { l: 'Browse Jobs', h: '/jobs' },
      { l: 'Blog', h: '/blog' },
    ]},
    { title: 'Legal', links: [
      { l: 'Terms of Service', h: '/terms' },
      { l: 'Privacy Policy', h: '/privacy' },
      { l: 'Refund Policy', h: '/refund' },
    ]},
    { title: 'Support', links: [
      { l: 'WhatsApp Support', h: contactInfo.whatsapp ? `https://wa.me/${contactInfo.whatsapp.replace(/[^0-9]/g,'')}` : '/jobs', external: !!contactInfo.whatsapp },
      { l: 'Contact Us', h: contactInfo.email ? `mailto:${contactInfo.email}` : '/jobs', external: !!contactInfo.email },
    ]},
  ];

  return (
    <footer style={{background:t.bgSecondary||t.bgCard,borderTop:`1px solid ${t.border}`,padding:'44px 48px 28px'}}>
      <div style={{maxWidth:1100,margin:'0 auto'}}>
        <div style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr 1fr',gap:36,marginBottom:36}} className="vr-footer-grid">
          <div>
            <div style={{marginBottom:14}}>
              <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} height={28} to="https://viplinetech.com" />
            </div>
            <p style={{fontSize:13,color:t.textMuted,lineHeight:1.75,maxWidth:240,marginBottom:8}}>{siteSettings?.footer_description || "Africa's verified remote job platform. Helping Nigerians find legitimate remote work that pays in foreign currency."}</p>
            <p style={{fontSize:12,color:t.textFaint,lineHeight:1.6,maxWidth:240}}>
              VipRemota is a product of{' '}
              <a href="https://viplinetech.com" target="_blank" rel="noopener noreferrer" style={{color:'inherit',textDecoration:'none'}}
                onMouseEnter={e=>e.target.style.textDecoration='underline'}
                onMouseLeave={e=>e.target.style.textDecoration='none'}>
                Vipline Technologies Limited
              </a>.
            </p>
          </div>
          {columns.map(col=>(
            <div key={col.title}>
              <h4 style={{fontSize:11,fontWeight:700,color:t.textFaint,letterSpacing:'1.5px',textTransform:'uppercase',marginBottom:14}}>{col.title}</h4>
              {col.links.map(l=>(
                <div key={l.l} style={{marginBottom:9}}>
                  {l.external?(
                    <a href={l.h} target="_blank" rel="noreferrer" style={{fontSize:13,color:t.textMuted,textDecoration:'none',transition:'color 0.2s'}}
                      onMouseEnter={e=>e.target.style.color=t.text}
                      onMouseLeave={e=>e.target.style.color=t.textMuted}>{l.l}</a>
                  ):(
                    <Link href={l.h} style={{fontSize:13,color:t.textMuted,textDecoration:'none',transition:'color 0.2s'}}
                      onMouseEnter={e=>e.target.style.color=t.text}
                      onMouseLeave={e=>e.target.style.color=t.textMuted}>{l.l}</Link>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{borderTop:`1px solid ${t.border}`,paddingTop:20,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
          <CompanyCopyright
            text={siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited') + '. All rights reserved.')}
            companyName={siteSettings?.company_name || 'Vipline Technologies Limited'}
            style={{fontSize:12,color:t.textFaint}}
          />
          <span style={{fontSize:12,color:t.textFaint}}>Africa&apos;s Verified Remote Job Platform</span>
        </div>
      </div>
    </footer>
  );
};

export default SiteFooter;
