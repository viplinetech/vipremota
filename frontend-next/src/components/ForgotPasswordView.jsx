'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import BrandLogo from './BrandLogo';
import AuthBackdrop from './AuthBackdrop';
import CompanyCopyright from './CompanyCopyright';
import { useTheme } from '@/context/ThemeContext';
import { API_URL } from '@/lib/api';

const API = API_URL + '/api';

const themes = {
  dark: {
    bg:'#050B18',bgCard:'#0D1526',border:'#1A2940',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5270',
    accent:'#3B82F6',accentHover:'#2563EB',
    navBg:'rgba(5,11,24,0.92)',inputBg:'#080F1F',
    success:'#22C55E',error:'#EF4444',
  },
  light: {
    bg:'#FAFBFF',bgCard:'#FFFFFF',border:'#E2E8F0',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',
    navBg:'rgba(250,251,255,0.92)',inputBg:'#F8FAFF',
    success:'#16A34A',error:'#DC2626',
  },
};

export default function ForgotPasswordView({ initialSettings }) {
  const { resolved, toggle } = useTheme();

  const [email, setEmail]       = useState('');
  const [stage, setStage]       = useState('form');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [siteSettings, setSiteSettings] = useState(initialSettings || null);

  const t = themes[resolved];

  useEffect(() => {
    fetch(API_URL + '/api/settings').then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) setSiteSettings(data.settings);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer(r => r - 1), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const handleSubmit = async () => {
    if (!email.trim()) return setError('Please enter your email address.');
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) return setError('Please enter a valid email address.');
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(()=>({}));
        throw new Error(data.message || 'Something went wrong. Please try again.');
      }
      setStage('sent');
      setResendTimer(60);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResendTimer(60);
    try {
      await fetch(`${API}/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch (e) {}
  };

  const inputStyle = {
    width:'100%', padding:'13px 16px', fontSize:'15px',
    background:t.inputBg, border:`1px solid ${t.border}`,
    borderRadius:'10px', color:t.text, outline:'none',
    transition:'border-color 0.2s', boxSizing:'border-box',
    fontFamily:'inherit',
  };

  return (
    <div style={{
      minHeight:'100vh', background:t.bg, position:'relative',
      fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif",
      color:t.text, display:'flex', flexDirection:'column',
      transition:'background 0.3s,color 0.3s',
    }}>
      <AuthBackdrop resolved={resolved} accent={t.accent} gold={t.gold}/>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        @keyframes spin{to{transform:rotate(360deg);}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(10px);}to{opacity:1;transform:translateY(0);}}
        .fp-fade{animation:fadeIn 0.4s ease;}
        @keyframes successPop{0%{transform:scale(0.8);opacity:0;}60%{transform:scale(1.1);}100%{transform:scale(1);opacity:1;}}
        .fp-success{animation:successPop 0.5s ease forwards;}
        .auth-wrap{width:100%;max-width:420px;}
        .auth-card{box-shadow:0 1px 2px rgba(0,0,0,0.04);}
        @media (min-width:640px){
          .auth-wrap{max-width:480px;}
          .auth-card{padding:52px 48px !important;box-shadow:0 24px 64px -12px rgba(15,23,42,0.18),0 1px 2px rgba(0,0,0,0.04) !important;}
        }
        @media (max-width:479px){
          .auth-card{padding:32px 22px !important;}
        }
      `}</style>

      <nav style={{
        position:'sticky',top:0,zIndex:50,
        background:t.navBg,backdropFilter:'blur(16px)',
        borderBottom:`1px solid ${t.border}`,
        padding:'0 24px',height:'64px',
        display:'flex',alignItems:'center',justifyContent:'space-between',gap:'12px',
      }}>
        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} />

        <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
          <Link href="/login" style={{
            fontSize:'14px',fontWeight:600,color:t.accent,
            textDecoration:'none',padding:'11px 16px',minHeight:'40px',boxSizing:'border-box',
            display:'inline-flex',alignItems:'center',
            border:`1px solid ${t.accent}`,borderRadius:'8px',
          }}>Sign In</Link>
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
        <div className="auth-wrap">

          {stage === 'form' && (
            <div className="fp-fade">
              <div style={{textAlign:'center',marginBottom:'32px'}}>
                <div style={{fontSize:'40px',marginBottom:'12px'}}>🔐</div>
                <h1 style={{fontSize:'24px',fontWeight:800,color:t.text,margin:'0 0 8px'}}>
                  Forgot your password?
                </h1>
                <p style={{color:t.textMuted,fontSize:'14px',lineHeight:1.7,maxWidth:'320px',margin:'0 auto'}}>
                  No worries. Enter your registered email address and we will send you a reset link instantly.
                </p>
              </div>

              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'36px 32px',
              }}>
                {error && (
                  <div style={{
                    background:`${t.error}12`,border:`1px solid ${t.error}30`,
                    borderRadius:'10px',padding:'12px 14px',marginBottom:'20px',
                    fontSize:'13px',color:t.error,fontWeight:600,
                  }}>⚠️ {error}</div>
                )}

                <div style={{marginBottom:'24px'}}>
                  <label style={{
                    fontSize:'13px',fontWeight:600,color:t.textMuted,
                    marginBottom:'7px',display:'block',
                  }}>Email Address</label>
                  <input
                    style={inputStyle}
                    type="email"
                    placeholder="you@email.com"
                    value={email}
                    onChange={e=>setEmail(e.target.value)}
                    onKeyDown={e=>e.key==='Enter'&&handleSubmit()}
                    onFocus={e=>e.target.style.borderColor=t.accent}
                    onBlur={e=>e.target.style.borderColor=t.border}
                  />
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={loading}
                  style={{
                    width:'100%',padding:'14px',background:t.accent,
                    color:'#fff',border:'none',borderRadius:'10px',
                    fontSize:'15px',fontWeight:700,
                    cursor:loading?'not-allowed':'pointer',
                    fontFamily:'inherit',marginBottom:'16px',
                    display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',
                    opacity:loading?0.85:1,transition:'all 0.2s',
                  }}>
                  {loading?(
                    <>
                      <div style={{
                        width:'16px',height:'16px',
                        border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Sending reset link...
                    </>
                  ):'Send Reset Link →'}
                </button>

                <div style={{textAlign:'center'}}>
                  <Link href="/login" style={{
                    fontSize:'14px',color:t.textMuted,
                    textDecoration:'none',fontWeight:500,
                  }}>
                    ← Back to Login
                  </Link>
                </div>
              </div>
            </div>
          )}

          {stage === 'sent' && (
            <div className="fp-fade">
              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'48px 32px',
                textAlign:'center',
              }}>
                <div className="fp-success" style={{
                  width:'80px',height:'80px',borderRadius:'50%',
                  background:`${t.success}20`,border:`3px solid ${t.success}`,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  fontSize:'36px',margin:'0 auto 20px',
                }}>📧</div>

                <h2 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                  Check your email!
                </h2>
                <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,marginBottom:'8px'}}>
                  We sent a password reset link to
                </p>
                <p style={{
                  fontSize:'15px',fontWeight:700,color:t.text,
                  marginBottom:'24px',
                }}>{email}</p>

                <div style={{
                  background:resolved==='dark'?'rgba(59,130,246,0.08)':'rgba(37,99,235,0.05)',
                  border:`1px solid ${t.accent}25`,
                  borderRadius:'12px',padding:'16px',marginBottom:'28px',
                  textAlign:'left',
                }}>
                  {[
                    '📩 Open your email inbox',
                    '🔗 Click the reset link in the email',
                    '🔒 Create your new password',
                    '⏱️ Link expires in 1 hour',
                  ].map((item,i,arr)=>(
                    <p key={i} style={{
                      fontSize:'13px',color:t.textMuted,
                      padding:'6px 0',
                      borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none',
                    }}>{item}</p>
                  ))}
                </div>

                <p style={{fontSize:'13px',color:t.textFaint,marginBottom:'20px'}}>
                  Didn&apos;t receive it? Check your spam folder or resend below.
                </p>

                <button
                  onClick={handleResend}
                  disabled={resendTimer>0}
                  style={{
                    width:'100%',padding:'13px',marginBottom:'12px',
                    background:'none',
                    border:`1px solid ${resendTimer>0?t.border:t.accent}`,
                    borderRadius:'10px',fontSize:'14px',fontWeight:600,
                    cursor:resendTimer>0?'not-allowed':'pointer',
                    color:resendTimer>0?t.textFaint:t.accent,
                    fontFamily:'inherit',transition:'all 0.2s',
                  }}>
                  {resendTimer>0?`Resend in ${resendTimer}s`:'Resend Reset Link'}
                </button>

                <Link href="/login" style={{
                  display:'block',padding:'13px',
                  background:t.accent,color:'#fff',
                  borderRadius:'10px',fontSize:'14px',fontWeight:700,
                  textDecoration:'none',textAlign:'center',
                }}>
                  ← Back to Login
                </Link>
              </div>
            </div>
          )}

        </div>
      </div>

      <footer style={{borderTop:`1px solid ${t.border}`,padding:'24px',textAlign:'center',position:'relative',zIndex:1,background:t.bg}}>
        <p style={{fontSize:'13px',color:t.textFaint,margin:0}}>
          <CompanyCopyright
            text={siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited'))}
            companyName={siteSettings?.company_name || 'Vipline Technologies Limited'}
          /> &nbsp;·&nbsp;
          <Link href="/privacy" style={{color:t.textFaint,textDecoration:'none'}}>Privacy</Link> &nbsp;·&nbsp;
          <Link href="/terms" style={{color:t.textFaint,textDecoration:'none'}}>Terms</Link> &nbsp;·&nbsp;
          <Link href="/faq" style={{color:t.textFaint,textDecoration:'none'}}>Contact</Link>
        </p>
      </footer>
    </div>
  );
}
