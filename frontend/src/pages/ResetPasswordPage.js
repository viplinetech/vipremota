import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import AuthBackdrop from '../components/AuthBackdrop';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = (process.env.REACT_APP_API_URL || 'http://localhost:5000') + '/api';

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

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { resolved, toggle } = useTheme();

  const [form, setForm]         = useState({newPass:'', confirmPass:''});
  const [showNew, setShowNew]   = useState(false);
  const [showConf, setShowConf] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [stage, setStage]       = useState(token ? 'form' : 'invalid'); // 'form' | 'success' | 'invalid'
  const [error, setError]       = useState('');
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  const t = themes[resolved];

  useEffect(() => {
    fetch(API.replace(/\/api$/, '') + '/api/settings').then(r => r.ok ? r.json() : null).then(data => {
      if (data?.settings) { setSiteSettings(data.settings); setCachedSettings(data.settings); }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    document.body.style.background = t.bg;
    return () => { document.body.style.background = ''; };
  }, [resolved]);

  const pwStrength = p => {
    if (!p) return 0;
    let s = 0;
    if (p.length >= 8) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/[0-9]/.test(p)) s++;
    if (/[^a-zA-Z0-9]/.test(p)) s++;
    return s;
  };

  const strength      = pwStrength(form.newPass);
  const pwColors      = ['#EF4444','#F97316','#EAB308','#22C55E'];
  const pwLabels      = ['Weak','Fair','Good','Strong'];
  const passwordMatch = form.confirmPass && form.newPass === form.confirmPass;
  const passwordMismatch = form.confirmPass && form.newPass !== form.confirmPass;

  const handleReset = async () => {
    if (!form.newPass) return setError('Please enter a new password.');
    if (strength < 2)  return setError('Password is too weak. Add uppercase letters, numbers or symbols.');
    if (!form.confirmPass) return setError('Please confirm your new password.');
    if (form.newPass !== form.confirmPass) return setError('Passwords do not match.');
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: form.newPass }),
      });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.message || 'This reset link is invalid or has expired.');
      setStage('success');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    width:'100%', padding:'13px 48px 13px 16px', fontSize:'15px',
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
        .rp-fade{animation:fadeIn 0.4s ease;}
        @keyframes successPop{0%{transform:scale(0.8);opacity:0;}60%{transform:scale(1.1);}100%{transform:scale(1);opacity:1;}}
        .rp-success{animation:successPop 0.5s ease forwards;}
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

      {/* ── NAV ── */}
      <nav style={{
        position:'sticky',top:0,zIndex:50,
        background:t.navBg,backdropFilter:'blur(16px)',
        borderBottom:`1px solid ${t.border}`,
        padding:'0 24px',height:'64px',
        display:'flex',alignItems:'center',justifyContent:'space-between',
      }}>
        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} />

        <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
          <Link to="/login" style={{
            fontSize:'14px',fontWeight:600,color:t.accent,
            textDecoration:'none',padding:'8px 16px',
            border:`1px solid ${t.accent}`,borderRadius:'8px',
          }}>Sign In</Link>
          <button onClick={toggle} style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
        </div>
      </nav>

      {/* ── MAIN ── */}
      <div style={{
        flex:1,display:'flex',alignItems:'center',
        justifyContent:'center',padding:'40px 16px',
        position:'relative',zIndex:1,
      }}>
        <div className="auth-wrap">

          {/* ── FORM STAGE ── */}
          {stage === 'form' && (
            <div className="rp-fade">
              <div style={{textAlign:'center',marginBottom:'32px'}}>
                <div style={{fontSize:'40px',marginBottom:'12px'}}>🔒</div>
                <h1 style={{fontSize:'24px',fontWeight:800,color:t.text,margin:'0 0 8px'}}>
                  Create new password
                </h1>
                <p style={{color:t.textMuted,fontSize:'14px',lineHeight:1.7,maxWidth:'320px',margin:'0 auto'}}>
                  Your new password must be different from your previous one.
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

                {/* New Password */}
                <div style={{marginBottom:'8px'}}>
                  <label style={{
                    fontSize:'13px',fontWeight:600,color:t.textMuted,
                    marginBottom:'7px',display:'block',
                  }}>New Password</label>
                  <div style={{position:'relative'}}>
                    <input
                      style={inputStyle}
                      type={showNew?'text':'password'}
                      placeholder="Min. 8 characters"
                      value={form.newPass}
                      onChange={e=>setForm(f=>({...f,newPass:e.target.value}))}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}
                    />
                    <button onClick={()=>setShowNew(s=>!s)} style={{
                      position:'absolute',right:'14px',top:'50%',
                      transform:'translateY(-50%)',background:'none',
                      border:'none',cursor:'pointer',color:t.textMuted,fontSize:'18px',
                    }}>{showNew?'🙈':'👁️'}</button>
                  </div>
                </div>

                {/* Password strength */}
                {form.newPass && (
                  <div style={{marginBottom:'20px'}}>
                    <div style={{display:'flex',gap:'4px',marginBottom:'5px'}}>
                      {[0,1,2,3].map(i=>(
                        <div key={i} style={{
                          flex:1,height:'4px',borderRadius:'4px',
                          background:i<strength?pwColors[strength-1]:t.border,
                          transition:'background 0.3s',
                        }}/>
                      ))}
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <span style={{fontSize:'12px',color:strength>0?pwColors[strength-1]:t.textFaint}}>
                        {strength>0?pwLabels[strength-1]:''} password
                      </span>
                      <span style={{fontSize:'11px',color:t.textFaint}}>
                        {strength<4?'Add uppercase, numbers & symbols':'Great password!'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Confirm Password */}
                <div style={{marginBottom:'24px'}}>
                  <label style={{
                    fontSize:'13px',fontWeight:600,color:t.textMuted,
                    marginBottom:'7px',display:'block',
                  }}>Confirm New Password</label>
                  <div style={{position:'relative'}}>
                    <input
                      style={{
                        ...inputStyle,
                        borderColor:passwordMismatch?t.error:passwordMatch?t.success:t.border,
                      }}
                      type={showConf?'text':'password'}
                      placeholder="Re-enter your new password"
                      value={form.confirmPass}
                      onChange={e=>setForm(f=>({...f,confirmPass:e.target.value}))}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=
                        passwordMismatch?t.error:passwordMatch?t.success:t.border}
                    />
                    <button onClick={()=>setShowConf(s=>!s)} style={{
                      position:'absolute',right:'14px',top:'50%',
                      transform:'translateY(-50%)',background:'none',
                      border:'none',cursor:'pointer',color:t.textMuted,fontSize:'18px',
                    }}>{showConf?'🙈':'👁️'}</button>
                  </div>
                  {passwordMismatch && (
                    <p style={{fontSize:'12px',color:t.error,marginTop:'5px',fontWeight:600}}>
                      ⚠️ Passwords do not match
                    </p>
                  )}
                  {passwordMatch && (
                    <p style={{fontSize:'12px',color:t.success,marginTop:'5px',fontWeight:600}}>
                      ✓ Passwords match
                    </p>
                  )}
                </div>

                {/* Password requirements */}
                <div style={{
                  background:t.inputBg,border:`1px solid ${t.border}`,
                  borderRadius:'10px',padding:'14px 16px',marginBottom:'24px',
                }}>
                  <p style={{fontSize:'12px',fontWeight:600,color:t.textMuted,marginBottom:'8px'}}>
                    Password must contain:
                  </p>
                  {[
                    {label:'At least 8 characters',  check:form.newPass.length>=8},
                    {label:'One uppercase letter',    check:/[A-Z]/.test(form.newPass)},
                    {label:'One number',              check:/[0-9]/.test(form.newPass)},
                    {label:'One special character',   check:/[^a-zA-Z0-9]/.test(form.newPass)},
                  ].map((req,i)=>(
                    <div key={i} style={{
                      display:'flex',alignItems:'center',gap:'8px',
                      padding:'3px 0',
                    }}>
                      <span style={{
                        fontSize:'12px',
                        color:req.check?t.success:t.textFaint,
                      }}>{req.check?'✓':'○'}</span>
                      <span style={{
                        fontSize:'12px',
                        color:req.check?t.success:t.textFaint,
                      }}>{req.label}</span>
                    </div>
                  ))}
                </div>

                <button
                  onClick={handleReset}
                  disabled={loading||!passwordMatch||strength<2}
                  style={{
                    width:'100%',padding:'14px',background:t.accent,
                    color:'#fff',border:'none',borderRadius:'10px',
                    fontSize:'15px',fontWeight:700,
                    cursor:loading||!passwordMatch||strength<2?'not-allowed':'pointer',
                    fontFamily:'inherit',
                    opacity:loading||!passwordMatch||strength<2?0.6:1,
                    display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',
                    transition:'all 0.2s',
                  }}>
                  {loading?(
                    <>
                      <div style={{
                        width:'16px',height:'16px',
                        border:'2px solid rgba(255,255,255,0.3)',
                        borderTopColor:'#fff',borderRadius:'50%',
                        animation:'spin 0.7s linear infinite',
                      }}/>
                      Resetting password...
                    </>
                  ):'Reset Password →'}
                </button>

                <div style={{textAlign:'center',marginTop:'16px'}}>
                  <Link to="/login" style={{
                    fontSize:'14px',color:t.textMuted,
                    textDecoration:'none',fontWeight:500,
                  }}>← Back to Login</Link>
                </div>
              </div>
            </div>
          )}

          {/* ── SUCCESS STAGE ── */}
          {stage === 'success' && (
            <div className="rp-fade">
              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'48px 32px',
                textAlign:'center',
              }}>
                <div className="rp-success" style={{
                  width:'80px',height:'80px',borderRadius:'50%',
                  background:`${t.success}20`,border:`3px solid ${t.success}`,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  fontSize:'36px',margin:'0 auto 20px',
                }}>✅</div>

                <h2 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                  Password Reset Successful!
                </h2>
                <p style={{
                  fontSize:'14px',color:t.textMuted,
                  lineHeight:1.7,marginBottom:'28px',
                  maxWidth:'300px',margin:'0 auto 28px',
                }}>
                  Your password has been updated successfully. You can now sign in with your new password.
                </p>

                <div style={{
                  background:resolved==='dark'?'rgba(34,197,94,0.08)':'rgba(22,163,74,0.05)',
                  border:`1px solid ${t.success}25`,
                  borderRadius:'12px',padding:'14px 16px',marginBottom:'28px',
                }}>
                  <p style={{fontSize:'13px',color:t.textMuted}}>
                    🔒 Your account is now secure with your new password
                  </p>
                </div>

                <Link
                  to="/login"
                  style={{
                    display:'block',padding:'15px',
                    background:t.accent,color:'#fff',
                    borderRadius:'10px',fontSize:'15px',fontWeight:700,
                    textDecoration:'none',marginBottom:'12px',
                    transition:'all 0.2s',
                  }}>
                  Sign In Now →
                </Link>

                <Link to="/" style={{
                  fontSize:'13px',color:t.textFaint,textDecoration:'none',
                }}>
                  Return to homepage
                </Link>
              </div>
            </div>
          )}

          {/* ── INVALID / MISSING TOKEN STAGE ── */}
          {stage === 'invalid' && (
            <div className="rp-fade">
              <div className="auth-card" style={{
                background:t.bgCard,border:`1px solid ${t.border}`,
                borderRadius:'16px',padding:'48px 32px',
                textAlign:'center',
              }}>
                <div style={{
                  width:'80px',height:'80px',borderRadius:'50%',
                  background:`${t.error}20`,border:`3px solid ${t.error}`,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  fontSize:'36px',margin:'0 auto 20px',
                }}>⚠️</div>

                <h2 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                  Invalid or Expired Link
                </h2>
                <p style={{
                  fontSize:'14px',color:t.textMuted,
                  lineHeight:1.7,marginBottom:'28px',
                  maxWidth:'300px',margin:'0 auto 28px',
                }}>
                  This password reset link is missing, invalid, or has already expired. Please request a new one.
                </p>

                <Link
                  to="/forgot-password"
                  style={{
                    display:'block',padding:'15px',
                    background:t.accent,color:'#fff',
                    borderRadius:'10px',fontSize:'15px',fontWeight:700,
                    textDecoration:'none',marginBottom:'12px',
                  }}>
                  Request New Link →
                </Link>

                <Link to="/login" style={{
                  fontSize:'13px',color:t.textFaint,textDecoration:'none',
                }}>
                  ← Back to Login
                </Link>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ── FOOTER ── */}
      <footer style={{borderTop:`1px solid ${t.border}`,padding:'24px',textAlign:'center',position:'relative',zIndex:1,background:t.bg}}>
        <p style={{fontSize:'13px',color:t.textFaint,margin:0}}>
          © 2026 Vipline Technologies Limited &nbsp;·&nbsp;
          <Link to="/privacy" style={{color:t.textFaint,textDecoration:'none'}}>Privacy</Link> &nbsp;·&nbsp;
          <Link to="/terms" style={{color:t.textFaint,textDecoration:'none'}}>Terms</Link> &nbsp;·&nbsp;
          <Link to="/faq" style={{color:t.textFaint,textDecoration:'none'}}>Contact</Link>
        </p>
      </footer>
    </div>
  );
}