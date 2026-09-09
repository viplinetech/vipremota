'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import BrandLogo from './BrandLogo';
import AuthBackdrop from './AuthBackdrop';
import CompanyCopyright from './CompanyCopyright';
import { useTheme } from '@/context/ThemeContext';
import { API_URL } from '@/lib/api';

// Browser device fingerprint - combines canvas rendering output, WebGL
// GPU/renderer strings, screen geometry, timezone, and language into one
// hash. This is the SAME category of signal Upwork/LinkedIn use to catch
// someone opening a second account in a new browser profile on the same
// physical machine (confirmed against their own documented anti-fraud
// methods) - NOT a MAC address, which no browser can ever read; that's a
// hard OS/network-layer boundary no website can cross, by design. Two
// browser profiles on the same laptop produce the same canvas/WebGL output
// and the same screen/timezone, so they hash identically here too.
const getDeviceFingerprint = async () => {
  try {
    const parts = [];
    parts.push(navigator.userAgent || '');
    parts.push(navigator.language || '');
    parts.push(String(screen.width) + 'x' + String(screen.height) + 'x' + String(screen.colorDepth));
    parts.push(Intl.DateTimeFormat().resolvedOptions().timeZone || '');
    parts.push(String(navigator.hardwareConcurrency || ''));
    parts.push(String(navigator.deviceMemory || ''));

    // Canvas fingerprint - subtle anti-aliasing/font-rendering differences
    // between GPUs/drivers produce a distinct pixel output for the same drawing.
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.textBaseline = 'top';
      ctx.font = "14px 'Arial'";
      ctx.fillStyle = '#f60';
      ctx.fillRect(0, 0, 100, 20);
      ctx.fillStyle = '#069';
      ctx.fillText('VipRemota-fp', 2, 2);
      parts.push(canvas.toDataURL());
    } catch { /* canvas blocked - fall back to the other signals */ }

    // WebGL renderer/vendor - identifies the actual GPU + driver in use.
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const dbgInfo = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (gl && dbgInfo) {
        parts.push(gl.getParameter(dbgInfo.UNMASKED_VENDOR_WEBGL) || '');
        parts.push(gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch { /* WebGL blocked - fall back to the other signals */ }

    const raw = parts.join('|||');
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null; // never block registration just because fingerprinting failed
  }
};

const themes = {
  dark: {
    bg:'#050B18',bgCard:'#0D1526',border:'#1A2940',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5270',
    accent:'#3B82F6',accentHover:'#2563EB',gold:'#F59E0B',
    navBg:'rgba(5,11,24,0.92)',inputBg:'#080F1F',
    success:'#22C55E',error:'#EF4444',overlay:'rgba(0,0,0,0.7)',
  },
  light: {
    bg:'#FAFBFF',bgCard:'#FFFFFF',border:'#E2E8F0',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',gold:'#D97706',
    navBg:'rgba(250,251,255,0.92)',inputBg:'#F8FAFF',
    success:'#16A34A',error:'#DC2626',overlay:'rgba(0,0,0,0.5)',
  },
};

const COUNTRIES = [
  { code:'+234', flag:'🇳🇬', name:'Nigeria' },
  { code:'+233', flag:'🇬🇭', name:'Ghana' },
  { code:'+254', flag:'🇰🇪', name:'Kenya' },
  { code:'+27',  flag:'🇿🇦', name:'South Africa' },
  { code:'+251', flag:'🇪🇹', name:'Ethiopia' },
  { code:'+255', flag:'🇹🇿', name:'Tanzania' },
  { code:'+256', flag:'🇺🇬', name:'Uganda' },
  { code:'+260', flag:'🇿🇲', name:'Zambia' },
  { code:'+263', flag:'🇿🇼', name:'Zimbabwe' },
  { code:'+225', flag:'🇨🇮', name:"Côte d'Ivoire" },
  { code:'+237', flag:'🇨🇲', name:'Cameroon' },
  { code:'+221', flag:'🇸🇳', name:'Senegal' },
  { code:'+212', flag:'🇲🇦', name:'Morocco' },
  { code:'+20',  flag:'🇪🇬', name:'Egypt' },
];

const IP_TO_PHONE = {
  NG:'+234', GH:'+233', KE:'+254', ZA:'+27', ET:'+251',
  TZ:'+255', UG:'+256', ZM:'+260', ZW:'+263', CI:'+225',
  CM:'+237', SN:'+221', MA:'+212', EG:'+20',
};

export default function RegisterView({ initialSettings }) {
  const searchParams = useSearchParams();
  const dropRef = useRef(null);

  const urlReferralCode = searchParams.get('ref') || searchParams.get('referral') || searchParams.get('code') || '';
  const urlCouponCode = searchParams.get('coupon') || '';

  const { resolved, toggle } = useTheme();

  const [form, setForm] = useState({
    fullName:'', email:'', whatsapp:'', password:'', confirmPassword:'', referralCode: urlReferralCode.toUpperCase(),
  });
  const [countryCode, setCountryCode]       = useState('+234');
  const [selectedCountry, setSelectedCountry] = useState(COUNTRIES[0]);
  const [showDrop, setShowDrop]             = useState(false);
  const [dropSearch, setDropSearch]         = useState('');
  const [showPass, setShowPass]             = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);
  const [stage, setStage]                   = useState('form');
  const [otp, setOtp]                       = useState(['','','','','','']);
  const [otpError, setOtpError]             = useState('');
  const [otpLoading, setOtpLoading]         = useState(false);
  const [resendTimer, setResendTimer]       = useState(0);
  const [formError, setFormError]           = useState('');
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [formLoading, setFormLoading]       = useState(false);
  const [registeredUserId, setRegisteredUserId] = useState(null);
  const [detectingLocation, setDetectingLocation] = useState(true);
  const [siteSettings, setSiteSettings] = useState(initialSettings || null);

  const t = themes[resolved];

  useEffect(() => {
    fetch(API_URL + '/api/settings').then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) setSiteSettings(data.settings);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (urlReferralCode) return;
    const saved = localStorage.getItem('vr-referral');
    if (saved) setForm(f => ({ ...f, referralCode: saved.toUpperCase() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const detect = async () => {
      try {
        const res = await fetch('https://ipapi.co/json/');
        const data = await res.json();
        const phoneCode = IP_TO_PHONE[data.country_code];
        if (phoneCode) {
          const match = COUNTRIES.find(c => c.code === phoneCode && c.name.includes(data.country_name?.split(' ')[0]))
                     || COUNTRIES.find(c => c.code === phoneCode);
          if (match) { setCountryCode(match.code); setSelectedCountry(match); }
        }
      } catch {
        // Silently fail - default stays Nigeria
      } finally {
        setDetectingLocation(false);
      }
    };
    detect();
  }, []);

  useEffect(() => {
    const handler = e => {
      if (dropRef.current && !dropRef.current.contains(e.target)) {
        setShowDrop(false);
        setDropSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const id = setTimeout(() => setResendTimer(r => r - 1), 1000);
    return () => clearTimeout(id);
  }, [resendTimer]);

  const pwStrength = p => {
    if (!p) return 0;
    let s = 0;
    if (p.length >= 8) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/[0-9]/.test(p)) s++;
    if (/[^a-zA-Z0-9]/.test(p)) s++;
    return s;
  };
  const pw       = pwStrength(form.password);
  const pwColors = ['#EF4444','#F97316','#EAB308','#22C55E'];
  const pwLabels = ['Weak','Fair','Good','Strong'];

  const fullWhatsapp = countryCode + form.whatsapp.replace(/^0+/, '');

  const filteredCountries = COUNTRIES.filter(c =>
    c.name.toLowerCase().includes(dropSearch.toLowerCase()) ||
    c.code.includes(dropSearch)
  );

  const selectCountry = (c) => {
    setSelectedCountry(c);
    setCountryCode(c.code);
    setShowDrop(false);
    setDropSearch('');
  };

  const handleSubmit = async () => {
    if (!form.fullName.trim())                  return setFormError('Please enter your full name.');
    if (!form.email.trim())                     return setFormError('Please enter your email address.');
    if (!form.whatsapp.trim())                  return setFormError('Please enter your WhatsApp number.');
    if (form.password.length < 8)               return setFormError('Password must be at least 8 characters.');
    if (form.password !== form.confirmPassword) return setFormError('Passwords do not match.');
    setFormError('');
    setFormLoading(true);

    try {
      const device_fingerprint = await getDeviceFingerprint();
      const res = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name:     form.fullName.trim(),
          email:         form.email.trim().toLowerCase(),
          whatsapp:      fullWhatsapp,
          password:      form.password,
          referral_code: form.referralCode.trim() || null,
          coupon_code:   urlCouponCode.trim() || null,
          device_fingerprint,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        if (data.code === 'duplicate_account') {
          setShowDuplicateModal(true);
          setFormLoading(false);
          return;
        }
        setFormError(data.message || 'Registration failed. Please try again.');
        setFormLoading(false);
        return;
      }

      localStorage.setItem('vr-username', form.fullName.split(' ')[0]);
      localStorage.setItem('vr-fullname', form.fullName);
      localStorage.setItem('vr-whatsapp', fullWhatsapp);
      if (form.referralCode) localStorage.setItem('vr-referral', form.referralCode);

      setRegisteredUserId(data.user?.id || null);
      setStage('otp');
      setResendTimer(60);
    } catch (err) {
      setFormError('Network error. Please check your connection and try again.');
    } finally {
      setFormLoading(false);
    }
  };

  const handleOtpChange = (val, idx) => {
    if (!/^\d*$/.test(val)) return;
    const next = [...otp];
    next[idx] = val.slice(-1);
    setOtp(next);
    setOtpError('');
    if (val && idx < 5) document.getElementById(`otp-${idx + 1}`)?.focus();
    if (idx === 5 && val) {
      const fullCode = next.join('');
      if (fullCode.length === 6) setTimeout(() => submitOtp(fullCode), 300);
    }
  };

  const handleOtpKeyDown = (e, idx) => {
    if (e.key === 'Backspace' && !otp[idx] && idx > 0)
      document.getElementById(`otp-${idx - 1}`)?.focus();
  };

  const submitOtp = async (code) => {
    if (!code || code.length < 6) return setOtpError('Please enter the complete 6-digit code.');
    setOtpLoading(true);
    setOtpError('');
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.email.trim().toLowerCase(), code, user_id: registeredUserId }),
      });
      const data = await res.json();
      if (!res.ok) { setOtpError(data.message || 'Invalid code.'); return; }
      setStage('success');
    } catch { setOtpError('Network error. Please try again.'); }
    finally { setOtpLoading(false); }
  };

  const handleVerifyOtp = () => submitOtp(otp.join(''));

  const handleResend = async () => {
    setOtp(['','','','','','']);
    setOtpError('');
    setResendTimer(60);
    try {
      await fetch(`${API_URL}/api/auth/resend-otp`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ email: form.email.trim().toLowerCase() }),
      });
    } catch {}
  };

  const inputStyle = {
    width:'100%', padding:'13px 16px', fontSize:'15px',
    background:t.inputBg, border:`1px solid ${t.border}`,
    borderRadius:'10px', color:t.text, outline:'none',
    transition:'border-color 0.2s', boxSizing:'border-box', fontFamily:'inherit',
  };

  const labelStyle = { fontSize:'13px', fontWeight:600, color:t.textMuted, marginBottom:'6px', display:'block' };

  const pendingRedirectHref = () => {
    const pendingRaw = typeof window !== 'undefined' ? sessionStorage.getItem('vr-pending-job') : null;
    const pending    = pendingRaw ? JSON.parse(pendingRaw) : null;
    const redirectParam = searchParams.get('redirect') || (pending?.redirect ? pending.redirect : '');
    const loginHref  = redirectParam ? `/login?redirect=${encodeURIComponent(redirectParam)}` : '/login';
    const isAlert2 = searchParams.get('source') === 'alert';
    const btnLabel = pending ? 'Login & View Job →' : isAlert2 ? 'Login & View My Alerts →' : 'Proceed to Login →';
    return { loginHref, btnLabel };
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
        @keyframes fadeIn{from{opacity:0;transform:translateY(10px);}to{opacity:1;transform:translateY(0);}}
        .rg-fade{animation:fadeIn 0.4s ease;}
        @keyframes successPop{0%{transform:scale(0.8);opacity:0;}60%{transform:scale(1.1);}100%{transform:scale(1);opacity:1;}}
        .rg-success-icon{animation:successPop 0.5s ease forwards;}
        .country-drop-item:hover{background:${t.border}!important;}
        .rg-drop-scroll::-webkit-scrollbar{width:4px;}
        .rg-drop-scroll::-webkit-scrollbar-thumb{background:${t.border};border-radius:4px;}
        .auth-wrap{width:100%;max-width:440px;}
        .auth-card{box-shadow:0 1px 2px rgba(0,0,0,0.04);}
        @media (min-width:640px){
          .auth-wrap{max-width:480px;}
          .auth-card{padding:52px 48px !important;box-shadow:0 24px 64px -12px rgba(15,23,42,0.18),0 1px 2px rgba(0,0,0,0.04) !important;}
        }
        @media (max-width:479px){
          .auth-card{padding:32px 22px !important;}
        }
        /* 6 x 48px OTP boxes + 5 x 10px gaps = 338px, wider than the card's
           usable width below ~420px (16px page padding + 22px card padding
           each side leaves ~299px at 375px, ~244px at 320px) - the row
           overflowed the card on real phones. Shrink boxes and gap to fit. */
        @media (max-width:420px){
          .vr-otp-row{gap:5px !important;}
          .vr-otp-box{width:34px !important;height:46px !important;font-size:17px !important;}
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

      <div style={{flex:1,display:'flex',alignItems:'center',justifyContent:'center',padding:'40px 16px',position:'relative',zIndex:1}}>
        <div className="auth-wrap">

          {stage === 'form' && (
            <div className="rg-fade">
              <div style={{textAlign:'center',marginBottom:'28px'}}>
                <h1 style={{fontSize:'26px',fontWeight:800,color:t.text,margin:'0 0 8px'}}>
                  Start your remote career
                </h1>
                <p style={{color:t.textMuted,fontSize:'14px',margin:0}}>
                  Free to join. No credit card required.
                </p>
              </div>

              <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'16px',padding:'36px 32px'}}>
                {formError && (
                  <div style={{
                    background:`${t.error}12`,border:`1px solid ${t.error}30`,
                    borderRadius:'10px',padding:'12px 14px',marginBottom:'20px',
                    fontSize:'13px',color:t.error,fontWeight:600,
                  }}>⚠️ {formError}</div>
                )}

                <div style={{marginBottom:'18px'}}>
                  <label style={labelStyle}>Full Name</label>
                  <input style={inputStyle} placeholder="e.g. Chidi Okonkwo"
                    value={form.fullName}
                    onChange={e=>setForm(f=>({...f,fullName:e.target.value}))}
                    onFocus={e=>e.target.style.borderColor=t.accent}
                    onBlur={e=>e.target.style.borderColor=t.border}
                  />
                </div>

                <div style={{marginBottom:'18px'}}>
                  <label style={labelStyle}>Email Address</label>
                  <input style={inputStyle} type="email" placeholder="you@email.com"
                    value={form.email}
                    onChange={e=>setForm(f=>({...f,email:e.target.value}))}
                    onFocus={e=>e.target.style.borderColor=t.accent}
                    onBlur={e=>e.target.style.borderColor=t.border}
                  />
                </div>

                <div style={{marginBottom:'18px'}}>
                  <label style={labelStyle}>
                    WhatsApp Number
                    {detectingLocation && (
                      <span style={{color:t.textFaint,fontWeight:400,marginLeft:'8px',fontSize:'11px'}}>
                        📍 detecting location...
                      </span>
                    )}
                  </label>
                  <div style={{display:'flex',gap:'8px',position:'relative'}} ref={dropRef}>
                    <button
                      onClick={()=>setShowDrop(s=>!s)}
                      style={{
                        display:'flex',alignItems:'center',gap:'6px',
                        padding:'0 12px',height:'48px',
                        background:t.inputBg,border:`1px solid ${showDrop?t.accent:t.border}`,
                        borderRadius:'10px',cursor:'pointer',color:t.text,
                        fontFamily:'inherit',fontSize:'14px',fontWeight:600,
                        whiteSpace:'nowrap',transition:'border-color 0.2s',flexShrink:0,
                      }}
                    >
                      <span style={{fontSize:'18px'}}>{selectedCountry.flag}</span>
                      <span>{countryCode}</span>
                      <span style={{fontSize:'10px',color:t.textMuted}}>▼</span>
                    </button>

                    {showDrop && (
                      <div style={{
                        position:'absolute',top:'54px',left:0,zIndex:100,
                        background:t.bgCard,border:`1px solid ${t.border}`,
                        borderRadius:'12px',width:'260px',
                        boxShadow:'0 8px 32px rgba(0,0,0,0.24)',overflow:'hidden',
                      }}>
                        <div style={{padding:'10px'}}>
                          <input
                            autoFocus
                            placeholder="Search country..."
                            value={dropSearch}
                            onChange={e=>setDropSearch(e.target.value)}
                            style={{
                              width:'100%',padding:'8px 12px',fontSize:'13px',
                              background:t.inputBg,border:`1px solid ${t.border}`,
                              borderRadius:'8px',color:t.text,outline:'none',
                              fontFamily:'inherit',boxSizing:'border-box',
                            }}
                          />
                        </div>
                        <div className="rg-drop-scroll" style={{maxHeight:'200px',overflowY:'auto'}}>
                          {filteredCountries.map((c,i)=>(
                            <div
                              key={i}
                              className="country-drop-item"
                              onClick={()=>selectCountry(c)}
                              style={{
                                display:'flex',alignItems:'center',gap:'10px',
                                padding:'10px 14px',cursor:'pointer',
                                background: c.code===countryCode&&c.name===selectedCountry.name
                                  ? `${t.accent}18` : 'transparent',
                                transition:'background 0.15s',
                              }}
                            >
                              <span style={{fontSize:'18px'}}>{c.flag}</span>
                              <span style={{fontSize:'13px',color:t.text,flex:1}}>{c.name}</span>
                              <span style={{fontSize:'12px',color:t.textMuted,fontWeight:600}}>{c.code}</span>
                            </div>
                          ))}
                          {filteredCountries.length === 0 && (
                            <p style={{padding:'16px',textAlign:'center',color:t.textFaint,fontSize:'13px'}}>
                              No country found
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    <input
                      style={{...inputStyle,flex:1}}
                      type="tel"
                      placeholder="803 000 0000"
                      value={form.whatsapp}
                      onChange={e=>setForm(f=>({...f,whatsapp:e.target.value.replace(/[^0-9]/g,'').slice(0,10)}))}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}
                    />
                  </div>
                  <p style={{fontSize:'12px',color:t.textFaint,marginTop:'5px'}}>
                    {detectingLocation ? '📍 Auto-detecting your country...' : `Full number: ${fullWhatsapp || countryCode + 'XXXXXXXXXX'}`}
                  </p>
                </div>

                <div style={{marginBottom:'8px'}}>
                  <label style={labelStyle}>Password</label>
                  <div style={{position:'relative'}}>
                    <input style={{...inputStyle,paddingRight:'48px'}}
                      type={showPass?'text':'password'}
                      placeholder="Min. 8 characters"
                      value={form.password}
                      onChange={e=>setForm(f=>({...f,password:e.target.value}))}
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

                {form.password && (
                  <div style={{marginBottom:'18px'}}>
                    <div style={{display:'flex',gap:'4px',marginBottom:'4px'}}>
                      {[0,1,2,3].map(i=>(
                        <div key={i} style={{
                          flex:1,height:'4px',borderRadius:'4px',
                          background:i<pw?pwColors[pw-1]:t.border,
                          transition:'background 0.3s',
                        }}/>
                      ))}
                    </div>
                    <span style={{fontSize:'12px',color:pw>0?pwColors[pw-1]:t.textFaint}}>
                      {pw>0?pwLabels[pw-1]:''} password
                    </span>
                  </div>
                )}

                <div style={{marginBottom:'24px'}}>
                  <label style={labelStyle}>Confirm Password</label>
                  <div style={{position:'relative'}}>
                    <input style={{
                      ...inputStyle, paddingRight:'48px',
                      borderColor: form.confirmPassword
                        ? form.password===form.confirmPassword ? t.success : t.error
                        : t.border,
                    }}
                      type={showConfirmPass?'text':'password'}
                      placeholder="Re-enter your password"
                      value={form.confirmPassword}
                      onChange={e=>setForm(f=>({...f,confirmPassword:e.target.value}))}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>{
                        e.target.style.borderColor = form.confirmPassword
                          ? form.password===form.confirmPassword ? t.success : t.error
                          : t.border;
                      }}
                    />
                    <button onClick={()=>setShowConfirmPass(s=>!s)} style={{
                      position:'absolute',right:'4px',top:'50%',
                      transform:'translateY(-50%)',background:'none',
                      border:'none',cursor:'pointer',color:t.textMuted,fontSize:'18px',
                      width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',
                    }}>{showConfirmPass?'🙈':'👁️'}</button>
                  </div>
                  {form.confirmPassword && form.password !== form.confirmPassword && (
                    <p style={{fontSize:'12px',color:t.error,marginTop:'5px',fontWeight:600}}>⚠️ Passwords do not match</p>
                  )}
                  {form.confirmPassword && form.password === form.confirmPassword && (
                    <p style={{fontSize:'12px',color:t.success,marginTop:'5px',fontWeight:600}}>✅ Passwords match</p>
                  )}
                </div>

                <div style={{background:`${t.gold}0D`,border:`1px solid ${t.gold}35`,borderRadius:'12px',padding:'14px 16px',marginBottom:'20px'}}>
                  <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'6px'}}>
                    <span style={{fontSize:'15px'}}>🛡️</span>
                    <p style={{fontSize:'12px',fontWeight:800,color:t.gold,letterSpacing:'0.2px',margin:0}}>One Account Per Person</p>
                  </div>
                  <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.6,margin:0}}>
                    Creating more than one VipRemota account is strictly prohibited. Our VipRemota AI Account Detection System actively monitors for duplicate accounts, and any detected will be <strong style={{color:t.text}}>permanently banned</strong>. If you already have an account, please <Link href="/login" style={{color:t.gold,fontWeight:700,textDecoration:'underline'}}>sign in</Link> instead.
                  </p>
                </div>

                <button
                  onClick={handleSubmit}
                  disabled={formLoading}
                  style={{
                    width:'100%',padding:'15px',background:t.accent,
                    color:'#fff',border:'none',borderRadius:'10px',
                    fontSize:'16px',fontWeight:700,
                    cursor:formLoading?'not-allowed':'pointer',
                    marginBottom:'16px',fontFamily:'inherit',
                    transition:'all 0.2s',opacity:formLoading?0.8:1,
                    display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',
                  }}
                  onMouseEnter={e=>{ if(!formLoading) e.target.style.background=t.accentHover; }}
                  onMouseLeave={e=>{ if(!formLoading) e.target.style.background=t.accent; }}
                >
                  {formLoading ? (
                    <>
                      <div style={{
                        width:'16px',height:'16px',
                        border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Creating Account...
                    </>
                  ) : 'Create My Free Account →'}
                </button>

                <div style={{display:'flex',justifyContent:'center',gap:'16px',flexWrap:'wrap'}}>
                  {['🔒 SSL Secured','✅ Verified','🚫 No Spam'].map(b=>(
                    <span key={b} style={{fontSize:'12px',color:t.textFaint,fontWeight:600}}>{b}</span>
                  ))}
                </div>

                <p style={{textAlign:'center',marginTop:'20px',fontSize:'13px',color:t.textFaint}}>
                  By signing up, you agree to our{' '}
                  <Link href="/terms" style={{color:t.accent,fontWeight:600,textDecoration:'none'}}>Terms</Link>
                  {' '}&amp;{' '}
                  <Link href="/privacy" style={{color:t.accent,fontWeight:600,textDecoration:'none'}}>Privacy Policy</Link>.
                </p>
              </div>

              <p style={{textAlign:'center',marginTop:'20px',fontSize:'14px',color:t.textMuted}}>
                Already have an account?{' '}
                <Link href="/login" style={{color:t.accent,fontWeight:700,textDecoration:'none'}}>Sign in →</Link>
              </p>
            </div>
          )}

          {stage === 'otp' && (
            <div className="rg-fade">
              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'40px 32px',textAlign:'center',
              }}>
                <div style={{fontSize:'48px',marginBottom:'16px'}}>📧</div>
                <h2 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'8px'}}>
                  Verify Your Email
                </h2>
                <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,marginBottom:'8px'}}>
                  We sent a 6-digit verification code to
                </p>
                <p style={{fontSize:'15px',fontWeight:700,color:t.text,marginBottom:'28px'}}>
                  ✉️ {form.email}
                </p>

                <div className="vr-otp-row" style={{display:'flex',gap:'10px',justifyContent:'center',marginBottom:'8px'}}>
                  {otp.map((digit,idx)=>(
                    <input
                      key={idx} id={`otp-${idx}`} className="vr-otp-box"
                      type="text" inputMode="numeric" maxLength={1}
                      value={digit}
                      onChange={e=>handleOtpChange(e.target.value,idx)}
                      onKeyDown={e=>handleOtpKeyDown(e,idx)}
                      style={{
                        width:'48px',height:'56px',textAlign:'center',
                        fontSize:'22px',fontWeight:700,background:t.inputBg,
                        border:`2px solid ${digit?t.accent:otpError?t.error:t.border}`,
                        borderRadius:'12px',color:t.text,outline:'none',
                        fontFamily:'inherit',transition:'border-color 0.2s',
                      }}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=digit?t.accent:t.border}
                    />
                  ))}
                </div>

                {otpError && (
                  <p style={{fontSize:'13px',color:t.error,marginBottom:'16px',fontWeight:600}}>
                    ⚠️ {otpError}
                  </p>
                )}

                <p style={{fontSize:'12px',color:t.textFaint,marginBottom:'24px'}}>
                  Code expires in 10 minutes
                </p>

                <button onClick={handleVerifyOtp} disabled={otpLoading} style={{
                  width:'100%',padding:'14px',background:t.accent,
                  color:'#fff',border:'none',borderRadius:'10px',
                  fontSize:'15px',fontWeight:700,cursor:otpLoading?'not-allowed':'pointer',
                  marginBottom:'16px',fontFamily:'inherit',
                  opacity:otpLoading?0.8:1,display:'flex',
                  alignItems:'center',justifyContent:'center',gap:'8px',
                }}>
                  {otpLoading?(
                    <>
                      <div style={{
                        width:'16px',height:'16px',border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Verifying...
                    </>
                  ):'Verify & Continue →'}
                </button>

                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <button onClick={()=>setStage('form')} style={{
                    background:'none',border:'none',cursor:'pointer',
                    fontSize:'13px',color:t.textMuted,fontFamily:'inherit',
                    padding:'11px 4px',minHeight:'40px',boxSizing:'border-box',
                  }}>← Change email</button>
                  <button onClick={handleResend} disabled={resendTimer>0} style={{
                    background:'none',border:'none',
                    cursor:resendTimer>0?'not-allowed':'pointer',
                    fontSize:'13px',color:resendTimer>0?t.textFaint:t.accent,
                    fontWeight:600,fontFamily:'inherit',
                    padding:'11px 4px',minHeight:'40px',boxSizing:'border-box',
                  }}>
                    {resendTimer>0?`Resend in ${resendTimer}s`:'Resend Code'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {stage === 'success' && (
            <div className="rg-fade">
              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'48px 32px',textAlign:'center',
              }}>
                <div className="rg-success-icon" style={{
                  width:'80px',height:'80px',borderRadius:'50%',
                  background:`${t.success}20`,border:`3px solid ${t.success}`,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  fontSize:'36px',margin:'0 auto 20px',
                }}>✅</div>

                {(()=>{
                  const isAlert  = searchParams.get('source') === 'alert';
                  const alertCat = searchParams.get('category') || 'All';
                  const firstName = form.fullName.split(' ')[0];
                  return isAlert ? (
                    <>
                      <div className="rg-success-icon" style={{width:'80px',height:'80px',borderRadius:'50%',background:'rgba(59,130,246,0.15)',border:'3px solid #3B82F6',display:'flex',alignItems:'center',justifyContent:'center',fontSize:'36px',margin:'0 auto 20px'}}>🔔</div>
                      <h2 style={{fontSize:'24px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                        Your Alerts Are Set!
                      </h2>
                      <p style={{fontSize:'15px',color:t.textMuted,lineHeight:1.7,maxWidth:'320px',margin:'0 auto 8px'}}>
                        Welcome, <strong style={{color:t.text}}>{firstName}</strong>! 🎉
                      </p>
                      <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,maxWidth:'340px',margin:'0 auto 20px'}}>
                        {alertCat!=='All'
                          ? <>New <strong style={{color:t.text}}>{alertCat}</strong> worldwide remote jobs will be sent to your email every morning.</>
                          : <>New worldwide remote jobs will be sent to your email every morning, filtered for Nigerian applicants.</>
                        }
                      </p>
                      <div style={{background:'rgba(59,130,246,0.08)',border:'1px solid rgba(59,130,246,0.2)',borderRadius:'12px',padding:'16px',marginBottom:'20px',textAlign:'left'}}>
                        {[
                          '✅ Account created & verified',
                          '🔔 Job alerts activated, starting tomorrow morning',
                          '📧 Confirmation sent to your email',
                          '📧 Upgrade to Pro for priority email alerts',
                        ].map((item,i)=>(
                          <p key={i} style={{fontSize:'13px',color:t.textMuted,padding:'5px 0',borderBottom:i<3?'1px solid rgba(59,130,246,0.1)':'none'}}>{item}</p>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      <h2 style={{fontSize:'24px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                        Registration Successful!
                      </h2>
                      <p style={{fontSize:'15px',color:t.textMuted,lineHeight:1.7,maxWidth:'320px',margin:'0 auto 8px'}}>
                        Welcome to VipRemota,{' '}
                        <strong style={{color:t.text}}>{firstName}</strong>! 🎉
                      </p>
                      <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,maxWidth:'340px',margin:'0 auto 20px'}}>
                        Your account has been verified. Log in now to set up your profile and start finding remote jobs.
                      </p>
                      <div style={{background:resolved==='dark'?'rgba(34,197,94,0.08)':'rgba(22,163,74,0.06)',border:`1px solid ${t.success}25`,borderRadius:'12px',padding:'16px',marginBottom:'20px',textAlign:'left'}}>
                        {['✅ Account created & verified','📧 Check your email for confirmation','🔔 Job alerts will start after profile setup'].map((item,i)=>(
                          <p key={i} style={{fontSize:'13px',color:t.textMuted,padding:'5px 0',borderBottom:i<2?`1px solid ${t.success}15`:'none'}}>{item}</p>
                        ))}
                      </div>
                    </>
                  );
                })()}

                {(() => {
                  const { loginHref, btnLabel } = pendingRedirectHref();
                  return (
                    <Link href={loginHref} style={{
                      display:'block',padding:'15px',background:t.accent,color:'#fff',
                      borderRadius:'10px',fontSize:'16px',fontWeight:700,
                      textDecoration:'none',marginBottom:'12px',textAlign:'center',
                    }}>
                      {btnLabel}
                    </Link>
                  );
                })()}

                <p style={{fontSize:'13px',color:t.textFaint,textAlign:'center'}}>
                  You can also{' '}
                  <Link href="/" style={{color:t.accent,textDecoration:'none',fontWeight:600}}>return to homepage</Link>
                </p>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ── DUPLICATE ACCOUNT DETECTION MODAL ── */}
      {showDuplicateModal && (
        <div style={{
          position:'fixed',inset:0,background:t.overlay,zIndex:1000,
          display:'flex',alignItems:'center',justifyContent:'center',padding:'20px',
        }}>
          <div style={{
            background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'18px',
            padding:'36px 32px',maxWidth:'440px',width:'100%',textAlign:'center',
            boxShadow:'0 20px 60px rgba(0,0,0,0.35)',
          }}>
            <div style={{
              width:'56px',height:'56px',borderRadius:'50%',background:`${t.error}18`,
              display:'flex',alignItems:'center',justifyContent:'center',fontSize:'28px',
              margin:'0 auto 18px',
            }}>🛡️</div>
            <p style={{fontSize:'11px',fontWeight:800,letterSpacing:'1.2px',color:t.accent,textTransform:'uppercase',marginBottom:'8px'}}>
              VipRemota AI · Duplicate Account Detected
            </p>
            <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'14px',lineHeight:1.35}}>
              This WhatsApp number already has a VipRemota account
            </h2>
            <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,marginBottom:'26px'}}>
              Our automated verification found that this WhatsApp number is already linked to an existing VipRemota account. To keep the platform fair for every member, creating more than one account per person is not permitted.
              <br/><br/>
              If this is your number, please sign in to your existing account, or reset your password if you no longer remember it.
            </p>
            <div style={{display:'flex',flexDirection:'column',gap:'10px'}}>
              <Link href="/login" style={{
                display:'block',width:'100%',padding:'13px',background:t.accent,color:'#fff',
                border:'none',borderRadius:'10px',fontSize:'14px',fontWeight:700,textDecoration:'none',
                boxSizing:'border-box',
              }}>Log In to My Account</Link>
              <Link href="/forgot-password" style={{
                display:'block',width:'100%',padding:'13px',background:'none',color:t.text,
                border:`1px solid ${t.border}`,borderRadius:'10px',fontSize:'14px',fontWeight:600,textDecoration:'none',
                boxSizing:'border-box',
              }}>Forgot Password</Link>
              <button onClick={()=>setShowDuplicateModal(false)} style={{
                background:'none',border:'none',color:t.textFaint,fontSize:'13px',
                cursor:'pointer',fontFamily:'inherit',marginTop:'4px',padding:'6px',
              }}>Not you? Go back and check the number</button>
            </div>
          </div>
        </div>
      )}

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
