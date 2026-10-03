'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import BrandLogo from './BrandLogo';
import { useTheme } from '@/context/ThemeContext';
import { goCra } from '@/lib/dashboardHandoff';

const THEMES = {
  dark: {
    bg:'#06091A', bgSecondary:'#080D20', bgCard:'#0D1530', bgCardHover:'#111C38',
    border:'#1B2845', borderHover:'#2A4A8F', text:'#EEF2FF', textMuted:'#7B8FAD',
    textFaint:'#3A4F70', accent:'#3B82F6', accentHover:'#2563EB', gold:'#F59E0B',
    navBg:'rgba(6,9,26,0.95)', success:'#22C55E', danger:'#EF4444',
    accentBg:'rgba(59,130,246,0.14)', goldBg:'rgba(245,158,11,0.12)', successBg:'rgba(34,197,94,0.12)',
  },
  light: {
    bg:'#F8FAFF', bgSecondary:'#EEF2FF', bgCard:'#FFFFFF', bgCardHover:'#F5F8FF',
    border:'#E1E8F5', borderHover:'#93C5FD', text:'#0A1628', textMuted:'#4A5568',
    textFaint:'#94A3B8', accent:'#2563EB', accentHover:'#1D4ED8', gold:'#D97706',
    navBg:'rgba(248,250,255,0.96)', success:'#16A34A', danger:'#DC2626',
    accentBg:'#EAF1FF', goldBg:'#FDF3E2', successBg:'#E8F8EE',
  },
};

// Scroll-reveal: fades + lifts each registered section in once it enters the
// viewport. One shared observer rather than one per section, and bails out
// entirely under prefers-reduced-motion (sections just render visible).
function useReveal(count) {
  const refs = useRef([]);
  const [visible, setVisible] = useState(() => new Array(count).fill(false));

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) { setVisible(new Array(count).fill(true)); return; }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const idx = Number(entry.target.dataset.revealIdx);
          setVisible((prev) => { if (prev[idx]) return prev; const next = [...prev]; next[idx] = true; return next; });
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    refs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [count]);

  const setRef = useCallback((idx) => (el) => { refs.current[idx] = el; }, []);
  return { setRef, visible };
}

const PLAN_FALLBACK = {
  trial:  { name:'Free Trial', price:0, cv:2, cl:1, features:['Full platform access','Unlimited job matches','Unlimited job saves','Email job alerts','LinkedIn Optimizer','No card required'] },
  basic:  { name:'Basic', price:2000, cv:5, cl:3, features:['AI CVs & cover letters','Access to all job listings','Save unlimited jobs','Text interview practice','1 Content Calendar refresh/day','Email support'] },
  pro:    { name:'Pro', price:5000, cv:30, cl:15, features:['Everything in Basic','Text + voice interview practice','2 Content Calendar refreshes/day','Priority job alerts & matching','Priority support'], popular:true },
  elite:  { name:'Elite', price:10000, cv:60, cl:30, features:['Everything in Pro','Text + voice + video interview practice','4 Content Calendar refreshes/day','Monthly Zoom coaching session','Verified profile badge','1-on-1 career consultation','WhatsApp group access'] },
};

export default function PartnersView({ siteSettings }) {
  const router = useRouter();
  const { resolved: themeMode, toggle: toggleTheme } = useTheme();
  const t = THEMES[themeMode] || THEMES.dark;
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => { setIsLoggedIn(!!localStorage.getItem('vr-token')); }, []);

  const trialDays = siteSettings?.trial_days || 3;
  const discountPct = siteSettings?.coupon_discount_pct || 10;
  const commissionPct = siteSettings?.coupon_commission_pct || 20;

  let plans = PLAN_FALLBACK;
  if (siteSettings?.plans_json) {
    try {
      const parsed = typeof siteSettings.plans_json === 'string' ? JSON.parse(siteSettings.plans_json) : siteSettings.plans_json;
      plans = {
        trial: { ...PLAN_FALLBACK.trial, ...parsed.trial, cv: parsed.trial?.cv_per_month ?? PLAN_FALLBACK.trial.cv, cl: parsed.trial?.coverletter_per_month ?? PLAN_FALLBACK.trial.cl },
        basic: { ...PLAN_FALLBACK.basic, ...parsed.basic, cv: parsed.basic?.cv_per_month ?? PLAN_FALLBACK.basic.cv, cl: parsed.basic?.coverletter_per_month ?? PLAN_FALLBACK.basic.cl },
        pro:   { ...PLAN_FALLBACK.pro,   ...parsed.pro,   cv: parsed.pro?.cv_per_month   ?? PLAN_FALLBACK.pro.cv,   cl: parsed.pro?.coverletter_per_month   ?? PLAN_FALLBACK.pro.cl,   popular:true },
        elite: { ...PLAN_FALLBACK.elite, ...parsed.elite, cv: parsed.elite?.cv_per_month ?? PLAN_FALLBACK.elite.cv, cl: parsed.elite?.coverletter_per_month ?? PLAN_FALLBACK.elite.cl },
      };
    } catch (e) { /* keep fallback */ }
  }

  const SECTIONS = 5;
  const { setRef, visible } = useReveal(SECTIONS);
  const revealStyle = (idx) => ({
    opacity: visible[idx] ? 1 : 0,
    transform: visible[idx] ? 'translateY(0)' : 'translateY(28px)',
    transition: 'opacity 0.7s cubic-bezier(.2,.7,.3,1), transform 0.7s cubic-bezier(.2,.7,.3,1)',
  });

  const handleApply = () => {
    if (isLoggedIn) goCra('/dashboard');
    else router.push('/register');
  };

  return (
    <div style={{ background: t.bg, color: t.text, minHeight: '100vh', fontFamily: "'Inter',-apple-system,BlinkMacSystemFont,sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Lexend:wght@600;700;800;900&family=Inter:wght@400;500;600;700;800&display=swap');
        *,*::before,*::after{box-sizing:border-box;}
        @keyframes vrFloat { 0%,100%{ transform:translateY(0px); } 50%{ transform:translateY(-14px); } }
        @keyframes vrPulse { 0%,100%{ opacity:0.5; } 50%{ opacity:1; } }
        .vr-partner-plan{ transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease; }
        .vr-partner-plan:hover{ transform: translateY(-6px); border-color: ${t.accent} !important; box-shadow: 0 16px 40px ${themeMode==='dark'?'rgba(0,0,0,0.4)':'rgba(30,64,175,0.12)'}; }
        .vr-partner-term:hover{ transform: translateY(-4px); }
        .vr-partner-term{ transition: transform 0.25s ease; }
        .vr-blob{ animation: vrFloat 7s ease-in-out infinite; }
        .vr-dot{ animation: vrPulse 2s ease-in-out infinite; }
        @media(max-width:760px){ .vr-partner-plans{ grid-template-columns:1fr 1fr !important; } }
        @media(max-width:480px){ .vr-partner-plans{ grid-template-columns:1fr !important; } .vr-partner-nav-home{ display:none !important; } }
      `}</style>

      {/* NAV */}
      <nav style={{ position:'sticky', top:0, zIndex:50, display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 32px', height:72, background:t.navBg, backdropFilter:'blur(16px)', borderBottom:`1px solid ${t.border}` }}>
        <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={30} />
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <button className="vr-partner-nav-home" onClick={()=>router.push('/')} style={{ background:'none', border:'none', color:t.textMuted, fontSize:14, fontWeight:600, cursor:'pointer', fontFamily:'inherit', padding:'8px 12px' }}>Home</button>
          <button onClick={toggleTheme} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:10, width:38, height:38, cursor:'pointer', fontSize:15 }}>{themeMode==='dark'?'☀️':'🌙'}</button>
          <button onClick={handleApply} style={{ background:t.accent, color:'#fff', border:'none', borderRadius:10, padding:'10px 18px', fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:'inherit', whiteSpace:'nowrap' }}>Apply to Partner</button>
        </div>
      </nav>

      {/* HERO */}
      <div style={{ position:'relative', overflow:'hidden', padding:'72px 24px 56px', textAlign:'center' }}>
        <div className="vr-blob" style={{ position:'absolute', top:-140, left:'50%', transform:'translateX(-50%)', width:640, height:420, borderRadius:'50%', background:`radial-gradient(ellipse at center, ${t.accent}${themeMode==='dark'?'30':'18'}, transparent 70%)`, filter:'blur(8px)', pointerEvents:'none' }}/>
        <div style={{ position:'relative', zIndex:1, maxWidth:720, margin:'0 auto' }}>
          <span style={{ display:'inline-flex', alignItems:'center', gap:8, background:t.accentBg, color:t.accent, fontSize:12, fontWeight:700, letterSpacing:1, textTransform:'uppercase', padding:'7px 16px', borderRadius:20, marginBottom:22 }}>
            <span className="vr-dot" style={{ width:7, height:7, borderRadius:'50%', background:t.accent, display:'inline-block' }}/> Partner With VipRemota
          </span>
          <h1 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(30px,5.5vw,48px)', fontWeight:900, letterSpacing:-1, lineHeight:1.1, margin:'0 0 18px' }}>
            Help Your Audience Find Remote Work That&apos;s <span style={{ color:t.accent }}>Actually</span> Real
          </h1>
          <p style={{ fontSize:17, color:t.textMuted, lineHeight:1.7, maxWidth:560, margin:'0 auto 32px' }}>
            VipRemota scans 600+ real company career pages, verifies every listing accepts Nigerian applicants and pays in foreign currency, then gives job seekers the AI tools to actually win those roles. Here&apos;s what it is, and what partnering with us looks like.
          </p>
          <div style={{ display:'flex', gap:36, flexWrap:'wrap', justifyContent:'center' }}>
            {[['600+','career pages scanned'],['USD/GBP/EUR','verified foreign pay only'],[`${commissionPct}%`,'your commission rate']].map(([num,label])=>(
              <div key={label}>
                <div style={{ fontFamily:"'Lexend',sans-serif", fontSize:24, fontWeight:800, color:t.text }}>{num}</div>
                <div style={{ fontSize:12, color:t.textFaint, marginTop:2 }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* PROBLEM */}
      <section ref={setRef(0)} style={{ ...revealStyle(0), maxWidth:920, margin:'0 auto', padding:'48px 24px', borderTop:`1px solid ${t.border}` }}>
        <div style={{ fontSize:11.5, fontWeight:700, letterSpacing:1.5, textTransform:'uppercase', color:t.textFaint, marginBottom:10 }}>The Problem</div>
        <h2 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(22px,3.2vw,30px)', fontWeight:800, letterSpacing:-0.5, margin:'0 0 16px', maxWidth:'20ch' }}>Most &quot;Remote Jobs&quot; Aren&apos;t Actually Open to Nigerians</h2>
        <p style={{ fontSize:15, color:t.textMuted, lineHeight:1.7, maxWidth:'62ch', marginBottom:28 }}>Your audience has felt this: hours spent applying to listings that say &quot;remote,&quot; only to find out at the final stage that it&apos;s US-residents-only, or the whole thing was never a real job at all.</p>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))', gap:16 }}>
          {[
            ['Hidden restrictions','"Remote" that quietly means "remote, but only within the US or UK."'],
            ['Outright scams','Fake listings designed to collect registration fees or personal data.'],
            ['Naira-paying "remote" roles','Local gig work rebranded as remote, with none of the currency advantage.'],
            ['No real application strategy','A generic CV reused everywhere, with no idea why it isn’t working.'],
          ].map(([title,desc])=>(
            <div key={title} style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:22 }}>
              <div style={{ color:t.danger, fontSize:13, fontWeight:800, marginBottom:10 }}>✕ {title}</div>
              <p style={{ margin:0, fontSize:14, color:t.textMuted, lineHeight:1.6 }}>{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* WHY IT ISN'T FREE */}
      <section ref={setRef(1)} style={{ ...revealStyle(1), maxWidth:920, margin:'0 auto', padding:'48px 24px', borderTop:`1px solid ${t.border}` }}>
        <div style={{ fontSize:11.5, fontWeight:700, letterSpacing:1.5, textTransform:'uppercase', color:t.textFaint, marginBottom:10 }}>Why It Isn&apos;t Free</div>
        <h2 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(22px,3.2vw,30px)', fontWeight:800, letterSpacing:-0.5, margin:'0 0 16px', maxWidth:'22ch' }}>Real AI Infrastructure Runs Behind Every Part of VipRemota</h2>
        <p style={{ fontSize:15, color:t.textMuted, lineHeight:1.7, maxWidth:'62ch', marginBottom:28 }}>This is worth explaining clearly, because it&apos;s exactly what makes the subscription worth promoting: VipRemota isn&apos;t a static list someone updates by hand. It&apos;s a system that actively works for every subscriber, every single day.</p>
        <div style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:20, padding:32 }}>
          <div style={{ display:'flex', flexWrap:'wrap', gap:16, alignItems:'center', marginBottom:26 }}>
            {['600+ career pages','AI screening & verification','Matched to each user'].map((step,i,arr)=>(
              <React.Fragment key={step}>
                <div style={{ background:t.bgSecondary, border:`1px solid ${t.border}`, borderRadius:12, padding:'14px 18px', fontSize:13.5, fontWeight:700, flex:1, minWidth:150, textAlign:'center' }}>{step}</div>
                {i<arr.length-1 && <div style={{ color:t.textFaint, fontSize:18, flexShrink:0 }}>→</div>}
              </React.Fragment>
            ))}
          </div>
          <div style={{ display:'grid', gap:12 }}>
            {[
              ['Job discovery and verification','Smart AI credits are spent continuously scanning career pages across 600+ real companies, extracting genuine openings, and screening each one against scam and location-restriction signals before it’s ever shown to a user.'],
              ['Tailored CVs and cover letters','every single generation is a fresh AI run built around that user’s real experience and that specific job, not a template filled in with their name.'],
              ['LinkedIn content and optimization','AI writes genuinely original posts and profile improvements per user, analyzed against what actually gets recruiter attention.'],
              ['Interview practice with real feedback','every mock answer, text, voice, or video, is reviewed by AI and returned with specific, usable feedback, not a canned response.'],
            ].map(([title,desc])=>(
              <div key={title} style={{ display:'flex', gap:12, alignItems:'flex-start' }}>
                <span style={{ flexShrink:0, width:7, height:7, borderRadius:'50%', background:t.accent, marginTop:8 }}/>
                <p style={{ margin:0, fontSize:14.5, color:t.textMuted, lineHeight:1.6 }}><strong style={{ color:t.text }}>{title}:</strong> {desc}</p>
              </div>
            ))}
          </div>
        </div>
        <p style={{ fontSize:14, color:t.textMuted, lineHeight:1.7, marginTop:20 }}>All of this costs real compute, every day, for every active subscriber. That&apos;s the honest reason behind the price, and it&apos;s exactly why this is worth your audience&apos;s money instead of a free tool that can&apos;t do any of it.</p>
      </section>

      {/* PRICING */}
      <section ref={setRef(2)} style={{ ...revealStyle(2), maxWidth:980, margin:'0 auto', padding:'48px 24px', borderTop:`1px solid ${t.border}` }}>
        <div style={{ fontSize:11.5, fontWeight:700, letterSpacing:1.5, textTransform:'uppercase', color:t.textFaint, marginBottom:10 }}>Subscription Plans</div>
        <h2 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(22px,3.2vw,30px)', fontWeight:800, letterSpacing:-0.5, margin:'0 0 8px' }}>What Your Audience Actually Gets</h2>
        <p style={{ fontSize:15, color:t.textMuted, marginBottom:28 }}>Every new account starts with a free, no-card-required trial before any payment is ever asked for.</p>
        <div className="vr-partner-plans" style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14 }}>
          {[['trial',plans.trial,`${trialDays} days`],['basic',plans.basic,'per month'],['pro',plans.pro,'per month'],['elite',plans.elite,'per month']].map(([key,p,per])=>(
            <div key={key} className="vr-partner-plan" style={{ position:'relative', background:t.bgCard, border:`1px solid ${p.popular?t.accent:t.border}`, borderRadius:18, padding:'24px 20px', display:'flex', flexDirection:'column' }}>
              {p.popular && <div style={{ position:'absolute', top:-11, left:'50%', transform:'translateX(-50%)', background:t.accent, color:'#fff', fontSize:10.5, fontWeight:800, padding:'4px 12px', borderRadius:20, whiteSpace:'nowrap' }}>Most Popular</div>}
              <div style={{ fontSize:13, fontWeight:700, color:t.textFaint, textTransform:'uppercase', letterSpacing:0.8, marginBottom:10 }}>{p.name}</div>
              <div style={{ fontFamily:"'Lexend',sans-serif", fontSize:26, fontWeight:800, marginBottom:2 }}>{p.price>0?`₦${Number(p.price).toLocaleString()}`:'₦0'}</div>
              <div style={{ fontSize:12, color:t.textFaint, marginBottom:18 }}>{per}</div>
              <ul style={{ listStyle:'none', margin:0, padding:0, display:'grid', gap:9, flex:1 }}>
                {key!=='trial' && <li style={{ fontSize:12.5, color:t.textMuted, display:'flex', gap:7 }}><span style={{ color:t.success, fontWeight:800, flexShrink:0 }}>✓</span>{p.cv} AI CVs / month</li>}
                {key!=='trial' && <li style={{ fontSize:12.5, color:t.textMuted, display:'flex', gap:7 }}><span style={{ color:t.success, fontWeight:800, flexShrink:0 }}>✓</span>{p.cl} AI cover letters / month</li>}
                {(p.features||[]).map(f=>(
                  <li key={f} style={{ fontSize:12.5, color:t.textMuted, display:'flex', gap:7, alignItems:'flex-start' }}><span style={{ color:t.success, fontWeight:800, flexShrink:0 }}>✓</span>{f}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* PARTNER TERMS */}
      <section ref={setRef(3)} style={{ ...revealStyle(3), maxWidth:920, margin:'0 auto', padding:'48px 24px', borderTop:`1px solid ${t.border}` }}>
        <div style={{ fontSize:11.5, fontWeight:700, letterSpacing:1.5, textTransform:'uppercase', color:t.textFaint, marginBottom:10 }}>What&apos;s In It for You</div>
        <h2 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(22px,3.2vw,30px)', fontWeight:800, letterSpacing:-0.5, margin:'0 0 16px' }}>Transparent Terms, Nothing Hidden</h2>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))', gap:16 }}>
          {[
            [`${commissionPct}%`,'Commission, every payment',`Not just the first one, you earn ${commissionPct}% on every subscription payment your referral makes, for as long as they stay subscribed.`],
            [`${discountPct}%`,'Signup bonus for your audience',`Anyone who signs up with your code gets ${discountPct}% off their first payment automatically, applied at checkout, nothing they have to ask you for.`],
            ['₦-₦-₦','Full transparency','Your dashboard shows exactly what each referral paid, your rate, and your earning, for every subscriber, in real time.'],
          ].map(([big,title,desc])=>(
            <div key={title} className="vr-partner-term" style={{ background:t.bgCard, border:`1px solid ${t.border}`, borderRadius:16, padding:24 }}>
              <div style={{ fontFamily:"'Lexend',sans-serif", fontSize:34, fontWeight:900, color:t.gold, marginBottom:8, letterSpacing:-1 }}>{big}</div>
              <h4 style={{ fontSize:14.5, fontWeight:700, margin:'0 0 6px' }}>{title}</h4>
              <p style={{ margin:0, fontSize:13, color:t.textMuted, lineHeight:1.6 }}>{desc}</p>
            </div>
          ))}
        </div>
        <div style={{ background:t.successBg, border:`1px solid ${t.success}55`, borderRadius:16, padding:'22px 24px', marginTop:20 }}>
          <p style={{ margin:0, fontSize:14, color:t.text, lineHeight:1.6 }}>
            <strong style={{ color:t.success }}>How the signup bonus actually works:</strong> when someone uses your personal coupon code at checkout, VipRemota automatically deducts {discountPct}% from their first subscription payment before it&apos;s charged. It&apos;s not a promise you have to manually honor, it&apos;s built directly into the platform, so your audience sees the discount the moment they use your code.
          </p>
        </div>
      </section>

      {/* CLOSE */}
      <section ref={setRef(4)} style={{ ...revealStyle(4), padding:'64px 24px 80px', textAlign:'center', borderTop:`1px solid ${t.border}` }}>
        <h2 style={{ fontFamily:"'Lexend',sans-serif", fontSize:'clamp(24px,3.6vw,32px)', fontWeight:800, letterSpacing:-0.5, margin:'0 0 14px' }}>Ready to Partner?</h2>
        <p style={{ fontSize:15, color:t.textMuted, maxWidth:'52ch', margin:'0 auto 28px' }}>Get your own coupon code, free Elite access to use the platform yourself, and a live dashboard tracking every referral from day one.</p>
        <button onClick={handleApply} style={{ background:t.accent, color:'#fff', border:'none', borderRadius:14, padding:'16px 36px', fontSize:16, fontWeight:700, cursor:'pointer', fontFamily:'inherit', boxShadow:`0 10px 30px ${t.accent}45` }}>
          Apply to Partner →
        </button>
      </section>
    </div>
  );
}
