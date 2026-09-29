'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import BrandLogo from './BrandLogo';
import AuthBackdrop from './AuthBackdrop';
import CompanyCopyright from './CompanyCopyright';
import { useTheme } from '@/context/ThemeContext';
import { API_URL } from '@/lib/api';
import { goToDashboard, isCraPath } from '@/lib/dashboardHandoff';
import { consumeLogoutHandoff } from '@/lib/logoutHandoff';

const themes = {
  dark: {
    bg:'#050B18',bgCard:'#0D1526',border:'#1A2940',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5270',
    accent:'#3B82F6',accentHover:'#2563EB',gold:'#F59E0B',
    navBg:'rgba(5,11,24,0.92)',inputBg:'#080F1F',
    success:'#22C55E',error:'#EF4444',
  },
  light: {
    bg:'#FAFBFF',bgCard:'#FFFFFF',border:'#E2E8F0',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',gold:'#D97706',
    navBg:'rgba(250,251,255,0.92)',inputBg:'#F8FAFF',
    success:'#16A34A',error:'#DC2626',
  },
};

export default function LoginView({ initialSettings }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Carry ?redirect=... (e.g. back to a pricing-page checkout) forward into
  // Register, so switching between Login/Register never drops the intent.
  const redirectQS   = searchParams.get('redirect');
  const registerHref = redirectQS ? `/register?redirect=${encodeURIComponent(redirectQS)}` : '/register';

  const { resolved, toggle } = useTheme();

  const [tab, setTab]               = useState('email');
  const [showPass, setShowPass]     = useState(false);
  const [form, setForm]             = useState({ email:'', password:'' });
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [loginSuccess, setLoginSuccess] = useState(false);

  const [magicEmail, setMagicEmail]     = useState('');
  const [magicStage, setMagicStage]     = useState('form');
  const [magicLoading, setMagicLoading] = useState(false);
  const [magicError, setMagicError]     = useState('');

  const t = themes[resolved];

  const [siteSettings, setSiteSettings] = useState(initialSettings || null);

  // Consume a ?vr_logout=1 marker from a CRA-side logout before anything
  // else on this page runs - see logoutHandoff.js for why this exists.
  useEffect(() => { consumeLogoutHandoff(); }, []);

  useEffect(() => {
    fetch(API_URL + '/api/settings').then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) setSiteSettings(data.settings);
    }).catch(() => {});
  }, []);

  const applySessionAndRedirect = (data) => {
    localStorage.setItem('vr-token',    data.token);
    localStorage.setItem('vr-username', data.user.name?.split(' ')[0] || '');
    localStorage.setItem('vr-fullname', data.user.name || '');
    localStorage.setItem('vr-user-type', data.user.user_type || 'jobseeker');
    localStorage.setItem('vr-subscription-plan', data.user.subscription_plan || 'trial');
    localStorage.setItem('vr-whatsapp', data.user.whatsapp || '');
    if (data.user.onboarding_complete) localStorage.setItem('vr-onboarding-complete', 'true');
    if (data.user.profile_complete) localStorage.setItem('vr-profile-complete', 'true');

    setLoginSuccess(true);

    setTimeout(() => {
      const onboarded = data.user.onboarding_complete;
      const userType  = data.user.user_type;

      const pendingJobRaw = sessionStorage.getItem('vr-pending-job');
      const pendingJob    = pendingJobRaw ? JSON.parse(pendingJobRaw) : null;

      const redirectParam = searchParams.get('redirect');

      const session = {
        token: data.token,
        username: data.user.name?.split(' ')[0] || '',
        fullname: data.user.name || '',
        userType: data.user.user_type || 'jobseeker',
        whatsapp: data.user.whatsapp || '',
        onboardingComplete: !!data.user.onboarding_complete,
        profileComplete: !!data.user.profile_complete,
      };

      const goTo = (path) => (isCraPath(path) ? goToDashboard(path, session) : router.push(path));

      if (!onboarded) {
        goTo('/onboarding');
      } else if (userType === 'influencer') {
        goTo('/influencer-dashboard');
      } else if (redirectParam) {
        goTo(redirectParam);
      } else if (pendingJob?.redirect) {
        goTo(pendingJob.redirect);
      } else {
        goTo('/dashboard');
      }
    }, 1200);
  };

  const handleLogin = async () => {
    if (!form.email.trim()) return setError('Please enter your email address.');
    if (!form.password)     return setError('Please enter your password.');
    setError('');
    setLoading(true);
    localStorage.removeItem('vr-admin-token');
    localStorage.removeItem('vr-admin-auth');
    localStorage.removeItem('vr-admin-role');

    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim().toLowerCase(), password: form.password, rememberMe }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.message || 'Login failed. Please try again.');
        setLoading(false);
        return;
      }

      setLoading(false);
      applySessionAndRedirect(data);
    } catch (err) {
      setError('Network error. Please check your connection and try again.');
      setLoading(false);
    }
  };

  const handleRequestMagicLink = async () => {
    if (!magicEmail.trim()) return setMagicError('Please enter your email address.');
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(magicEmail)) return setMagicError('Please enter a valid email address.');
    setMagicError('');
    setMagicLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/magic-link/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: magicEmail.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(()=>({}));
        throw new Error(data.message || 'Something went wrong. Please try again.');
      }
      setMagicStage('sent');
    } catch (e) {
      setMagicError(e.message);
    } finally {
      setMagicLoading(false);
    }
  };

  useEffect(() => {
    const magicToken = searchParams.get('magic_token');
    if (!magicToken) return;

    setTab('magic');
    setMagicStage('verifying');
    (async () => {
      try {
        const res = await fetch(`${API_URL}/api/auth/magic-link/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: magicToken }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMagicStage('invalid');
          setMagicError(data.message || 'This sign-in link is invalid or has expired.');
          return;
        }
        applySessionAndRedirect(data);
      } catch (e) {
        setMagicStage('invalid');
        setMagicError('Network error verifying your sign-in link. Please try again.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inputStyle = {
    width:'100%', padding:'13px 16px', fontSize:'15px',
    background:t.inputBg, border:`1px solid ${t.border}`,
    borderRadius:'10px', color:t.text, outline:'none',
    transition:'border-color 0.2s', boxSizing:'border-box',
    fontFamily:'inherit',
  };

  return (
    <div style={{
      minHeight:'100vh', position:'relative',
      background:t.bg,
      fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif",
      color:t.text, display:'flex', flexDirection:'column',
      transition:'background 0.3s,color 0.3s',
    }}>
      <AuthBackdrop resolved={resolved} accent={t.accent} gold={t.gold}/>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        @keyframes spin{to{transform:rotate(360deg);}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}
        .lg-fade{animation:fadeIn 0.35s ease;}
        @keyframes slideDown{from{opacity:0;transform:translateX(-50%) translateY(-10px);}to{opacity:1;transform:translateX(-50%) translateY(0);}}
        .lg-toast{animation:slideDown 0.3s ease forwards;}
        .lg-tab-full{display:inline;}
        .lg-tab-short{display:none;}
        @media (max-width:420px){
          .lg-tab-full{display:none;}
          .lg-tab-short{display:inline;}
        }
      `}</style>

      {loginSuccess && (
        <div className="lg-toast" style={{
          position:'fixed',top:'80px',left:'50%',
          transform:'translateX(-50%)',zIndex:999,
          background:t.bgCard,color:t.text,
          border:`1px solid ${t.border}`,
          padding:'10px 18px',borderRadius:'999px',
          fontSize:'13px',fontWeight:600,
          boxShadow:'0 10px 28px rgba(0,0,0,0.16)',
          display:'flex',alignItems:'center',gap:'9px',
          whiteSpace:'nowrap',
        }}>
          <span style={{
            width:'18px',height:'18px',borderRadius:'50%',
            background:t.success,flexShrink:0,
            display:'flex',alignItems:'center',justifyContent:'center',
          }}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 6L9 17l-5-5"/>
            </svg>
          </span>
          Signed in. Redirecting...
        </div>
      )}

      <nav style={{
        position:'sticky',top:0,zIndex:50,
        background:t.navBg,backdropFilter:'blur(16px)',
        borderBottom:`1px solid ${t.border}`,
        padding:'0 24px',height:'64px',
        display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px',
      }}>
        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} />

        <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
          <Link href={registerHref} style={{
            fontSize:'14px',fontWeight:700,color:'#fff',
            textDecoration:'none',padding:'11px 18px',minHeight:'40px',boxSizing:'border-box',
            display:'inline-flex',alignItems:'center',
            background:t.accent,borderRadius:'8px',
          }}>Get Started</Link>
          <button onClick={toggle} style={{minWidth:'40px',minHeight:'40px',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
        </div>
      </nav>

      <div style={{
        flex:1,display:'flex',alignItems:'center',
        justifyContent:'center',padding:'40px 16px',
        position:'relative',zIndex:1,
      }}>
        <div style={{width:'100%',maxWidth:'420px'}}>

          <div style={{textAlign:'center',marginBottom:'28px'}}>
            <h1 style={{fontSize:'26px',fontWeight:800,color:t.text,margin:'0 0 8px'}}>
              Welcome back
            </h1>
            <p style={{color:t.textMuted,fontSize:'14px',margin:0}}>
              Sign in to continue your remote job search
            </p>
          </div>

          <div style={{
            background:t.bgCard,border:`1px solid ${t.border}`,
            borderRadius:'16px',padding:'36px 32px',
          }}>
            <div style={{
              display:'flex',background:t.bg,
              borderRadius:'10px',padding:'4px',
              marginBottom:'24px',
            }}>
              {[['email','📧','Email & Password','Password'],['magic','✨','Magic Link','Magic Link']].map(([key,icon,full,short])=>(
                <button key={key} onClick={()=>{ setTab(key); setError(''); }} style={{
                  flex:1,padding:'9px 4px',border:'none',cursor:'pointer',
                  borderRadius:'8px',fontSize:'13px',fontWeight:600,
                  fontFamily:'inherit',whiteSpace:'nowrap',
                  background:tab===key?t.bgCard:'transparent',
                  color:tab===key?t.text:t.textMuted,
                  boxShadow:tab===key?'0 1px 4px rgba(0,0,0,0.15)':'none',
                  transition:'all 0.2s',
                }}>{icon} <span className="lg-tab-full">{full}</span><span className="lg-tab-short">{short}</span></button>
              ))}
            </div>

            {error && (
              <div style={{
                background:`${t.error}12`,border:`1px solid ${t.error}30`,
                borderRadius:'10px',padding:'12px 14px',marginBottom:'20px',
                fontSize:'13px',color:t.error,fontWeight:600,
              }}>⚠️ {error}</div>
            )}

            {tab === 'email' && (
              <div className="lg-fade">
                <div style={{marginBottom:'18px'}}>
                  <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,marginBottom:'6px',display:'block'}}>
                    Email Address
                  </label>
                  <div style={{position:'relative'}}>
                    <input style={{ ...inputStyle, paddingRight:'36px', borderColor: t.border }}
                      type="email" placeholder="you@email.com"
                      value={form.email}
                      onChange={e=>setForm(f=>({...f,email:e.target.value}))}
                      onKeyDown={e=>e.key==='Enter'&&handleLogin()}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}
                    />
                  </div>
                </div>

                <div style={{marginBottom:'16px'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'6px'}}>
                    <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted}}>Password</label>
                    <Link href="/forgot-password" style={{ fontSize:'13px',color:t.accent,fontWeight:600,textDecoration:'none' }}>Forgot password?</Link>
                  </div>
                  <div style={{position:'relative'}}>
                    <input style={{...inputStyle,paddingRight:'48px'}}
                      type={showPass?'text':'password'}
                      placeholder="Your password"
                      value={form.password}
                      onChange={e=>setForm(f=>({...f,password:e.target.value}))}
                      onKeyDown={e=>e.key==='Enter'&&handleLogin()}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}
                    />
                    <button onClick={()=>setShowPass(s=>!s)} style={{
                      position:'absolute',right:'4px',top:'50%',
                      transform:'translateY(-50%)',background:'none',
                      border:'none',cursor:'pointer',color:t.textMuted,fontSize:'18px',
                      width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',
                    }}>{showPass?'🙈':'👁️'}</button>
                  </div>
                </div>

                <div style={{display:'flex',alignItems:'center',gap:'8px',margin:'0 0 24px'}}>
                  <input type="checkbox" id="remember"
                    checked={rememberMe}
                    onChange={e=>setRememberMe(e.target.checked)}
                    style={{cursor:'pointer',accentColor:t.accent}}/>
                  <label htmlFor="remember" style={{fontSize:'14px',color:t.textMuted,cursor:'pointer'}}>
                    Keep me signed in
                  </label>
                </div>

                <button
                  onClick={handleLogin}
                  disabled={loading || loginSuccess}
                  style={{
                    width:'100%',padding:'14px',background:t.accent,
                    color:'#fff',border:'none',borderRadius:'10px',
                    fontSize:'15px',fontWeight:700,
                    cursor:(loading||loginSuccess)?'not-allowed':'pointer',
                    fontFamily:'inherit',opacity:(loading||loginSuccess)?0.85:1,
                    display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',
                    transition:'all 0.2s',
                  }}
                  onMouseEnter={e=>{ if(!loading&&!loginSuccess) e.target.style.background=t.accentHover; }}
                  onMouseLeave={e=>{ if(!loading&&!loginSuccess) e.target.style.background=t.accent; }}
                >
                  {loading?(
                    <>
                      <div style={{
                        width:'16px',height:'16px',
                        border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Signing in...
                    </>
                  ):'Sign In →'}
                </button>
              </div>
            )}

            {tab === 'magic' && magicStage === 'form' && (
              <div className="lg-fade">
                <p style={{fontSize:'13px',color:t.textMuted,margin:'0 0 18px',lineHeight:1.6}}>
                  No password needed. We&apos;ll email you a one-time link that signs you in instantly.
                </p>
                {magicError && (
                  <div style={{
                    background:`${t.error}12`,border:`1px solid ${t.error}30`,
                    borderRadius:'10px',padding:'12px 14px',marginBottom:'18px',
                    fontSize:'13px',color:t.error,fontWeight:600,
                  }}>⚠️ {magicError}</div>
                )}
                <div style={{marginBottom:'20px'}}>
                  <label style={{fontSize:'13px',fontWeight:600,color:t.textMuted,marginBottom:'6px',display:'block'}}>
                    Email Address
                  </label>
                  <input style={inputStyle}
                    type="email" placeholder="you@email.com"
                    value={magicEmail}
                    onChange={e=>setMagicEmail(e.target.value)}
                    onKeyDown={e=>e.key==='Enter'&&handleRequestMagicLink()}
                    onFocus={e=>e.target.style.borderColor=t.accent}
                    onBlur={e=>e.target.style.borderColor=t.border}
                  />
                </div>
                <button
                  onClick={handleRequestMagicLink}
                  disabled={magicLoading}
                  style={{
                    width:'100%',padding:'14px',background:t.accent,
                    color:'#fff',border:'none',borderRadius:'10px',
                    fontSize:'15px',fontWeight:700,
                    cursor:magicLoading?'not-allowed':'pointer',
                    fontFamily:'inherit',opacity:magicLoading?0.85:1,
                    display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',
                  }}>
                  {magicLoading?(
                    <>
                      <div style={{
                        width:'16px',height:'16px',
                        border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Sending link...
                    </>
                  ):'✨ Send Magic Link →'}
                </button>
              </div>
            )}

            {tab === 'magic' && magicStage === 'sent' && (
              <div className="lg-fade" style={{textAlign:'center'}}>
                <div style={{fontSize:'40px',marginBottom:'12px'}}>📧</div>
                <h3 style={{fontSize:'17px',fontWeight:800,color:t.text,marginBottom:'8px'}}>Check your email!</h3>
                <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.6,marginBottom:'20px'}}>
                  We sent a sign-in link to <strong style={{color:t.text}}>{magicEmail}</strong>. It expires in 15 minutes and works once.
                </p>
                <button onClick={()=>{setMagicStage('form');setMagicError('');}} style={{
                  width:'100%',padding:'13px',background:'none',
                  border:`1px solid ${t.border}`,borderRadius:'10px',
                  fontSize:'14px',fontWeight:600,cursor:'pointer',
                  color:t.textMuted,fontFamily:'inherit',
                }}>← Use a different email</button>
              </div>
            )}

            {tab === 'magic' && magicStage === 'verifying' && (
              <div className="lg-fade" style={{textAlign:'center',padding:'12px 0'}}>
                <div style={{
                  width:'32px',height:'32px',margin:'0 auto 16px',
                  border:`3px solid ${t.border}`,borderTopColor:t.accent,
                  borderRadius:'50%',animation:'spin 0.7s linear infinite',
                }}/>
                <p style={{fontSize:'14px',color:t.textMuted}}>Verifying your sign-in link...</p>
              </div>
            )}

            {tab === 'magic' && magicStage === 'invalid' && (
              <div className="lg-fade" style={{textAlign:'center'}}>
                <div style={{fontSize:'40px',marginBottom:'12px'}}>⚠️</div>
                <h3 style={{fontSize:'17px',fontWeight:800,color:t.text,marginBottom:'8px'}}>Link invalid or expired</h3>
                <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.6,marginBottom:'20px'}}>
                  {magicError || 'This sign-in link is invalid or has expired.'}
                </p>
                <button onClick={()=>{setMagicStage('form');setMagicError('');}} style={{
                  width:'100%',padding:'14px',background:t.accent,
                  color:'#fff',border:'none',borderRadius:'10px',
                  fontSize:'15px',fontWeight:700,cursor:'pointer',fontFamily:'inherit',
                }}>Request a New Link →</button>
              </div>
            )}

            <div style={{display:'flex',alignItems:'center',gap:'12px',marginTop:'20px'}}>
              <div style={{flex:1,height:'1px',background:t.border}}/>
              <span style={{fontSize:'11px',color:t.textFaint,whiteSpace:'nowrap'}}>
                🔒 SSL Secured &nbsp;·&nbsp; ✅ Verified &nbsp;·&nbsp; 🚫 No Spam
              </span>
              <div style={{flex:1,height:'1px',background:t.border}}/>
            </div>
          </div>

          <p style={{textAlign:'center',marginTop:'24px',fontSize:'14px',color:t.textMuted}}>
            Don&apos;t have an account?{' '}
            <Link href={registerHref} style={{color:t.accent,fontWeight:700,textDecoration:'none'}}>
              Create one free →
            </Link>
          </p>
        </div>
      </div>

      <footer style={{borderTop:`1px solid ${t.border}`,padding:'24px',textAlign:'center',position:'relative',zIndex:1,background:t.bg}}>
        <p style={{fontSize:'13px',color:t.textFaint,margin:0}}>
          <CompanyCopyright
            text={siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited') + '. All rights reserved.')}
            companyName={siteSettings?.company_name || 'Vipline Technologies Limited'}
          /> &nbsp;·&nbsp;
          <Link href="/privacy" style={{color:t.textFaint,textDecoration:'none'}}>Privacy</Link> &nbsp;·&nbsp;
          <Link href="/terms" style={{color:t.textFaint,textDecoration:'none'}}>Terms</Link> &nbsp;·&nbsp;
          <Link href="/refund" style={{color:t.textFaint,textDecoration:'none'}}>Refund Policy</Link>
        </p>
      </footer>
    </div>
  );
}
