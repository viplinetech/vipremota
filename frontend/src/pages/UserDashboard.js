import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import { Link, useNavigate, useLocation, useParams } from 'react-router-dom';
import AdBanner from '../components/AdBanner';
import FreePlanNotice from '../components/FreePlanNotice';
import BrandLogo from '../components/BrandLogo';
import { sanitizeWhatsapp } from '../utils/phone';
import NotificationCenter from '../components/NotificationCenter';
import UpgradeGateModal from '../components/UpgradeGateModal';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';
import { getLostFeatures } from '../data/planComparison';
import { getEffectivePlan } from '../utils/planStatus';
import { performLogout } from '../utils/logout';
import { sanitizeHtml } from '../utils/sanitizeHtml';
import { useTheme } from '../context/ThemeContext';
import { isPushSupported, getPushPermission, enablePushNotifications, disablePushNotifications } from '../utils/pushNotifications';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
  LineChart, Line, CartesianGrid,
} from 'recharts';

// Lazy-loaded: each of these tools (and the libraries they pull in) only
// needs to download when the user actually clicks that nav item, instead of
// blocking the initial dashboard render for every visitor who never opens
// them. Cuts the JS the browser must parse before "Overview" is interactive.
const AICVBuilderPage = lazy(() => import('./AICVBuilderPage'));
const LinkedInOptimizer = lazy(() => import('../components/LinkedInOptimizer'));
const UpworkOptimizer = lazy(() => import('../components/UpworkOptimizer'));
const ContentCalendar = lazy(() => import('../components/ContentCalendar'));
const InterviewPrep = lazy(() => import('../components/InterviewPrep'));

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// Shown for the brief moment a lazy-loaded tool's own code is downloading,
// on the first visit to that nav item only - instant on every visit after
// (the browser caches the chunk).
const LazyToolFallback = ({ t }) => (
  <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:'80px 20px',gap:'14px'}}>
    <div style={{width:'30px',height:'30px',border:`3px solid ${t.border}`,borderTopColor:t.accent,borderRadius:'50%',animation:'spin 0.7s linear infinite'}}/>
    <span style={{fontSize:'13px',color:t.textMuted,fontWeight:600}}>Loading...</span>
  </div>
);

const themes = {
  dark: {
    bg:'#050B18',bgSecondary:'#080F1F',bgCard:'#0D1526',bgCardHover:'#111D30',
    sidebar:'#080F1F',border:'#1A2940',borderHover:'#2A4A7F',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5270',
    accent:'#3B82F6',accentHover:'#2563EB',gold:'#F59E0B',
    success:'#22C55E',danger:'#EF4444',navBg:'rgba(8,15,31,0.95)',
    cardShadow:'0 1px 0 rgba(255,255,255,0.04) inset',chartGrid:'#1A2940',
  },
  light: {
    bg:'#F4F7FF',bgSecondary:'#EEF2FF',bgCard:'#FFFFFF',bgCardHover:'#F8FAFF',
    sidebar:'#FFFFFF',border:'#E2E8F0',borderHover:'#93C5FD',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',gold:'#D97706',
    success:'#16A34A',danger:'#DC2626',navBg:'rgba(255,255,255,0.95)',
    cardShadow:'0 1px 3px rgba(0,0,0,0.08)',chartGrid:'#E2E8F0',
  },
};

const PIE_COLORS = ['#3B82F6','#22C55E','#F59E0B','#8B5CF6','#EF4444'];

// Jobs loaded from API - no mock data

// Notifications loaded from API - no mock data

const NAV_ITEMS = [
  {id:'dashboard',icon:'🏠',label:'Dashboard'},
  {id:'jobs',icon:'💼',label:'Job Matches'},
  {id:'saved',icon:'🔖',label:'Saved Jobs'},
  {id:'applications',icon:'📨',label:'My Applications'},
  {id:'alerts',icon:'🔔',label:'Job Alerts'},
  {id:'cv',icon:'📄',label:'CV Builder'},
  {id:'linkedin',icon:'🔗',label:'LinkedIn Optimizer'},
  {id:'interviewPrep',icon:'🎤',label:'Interview Prep'},
  {id:'contentCalendar',icon:'📅',label:'Post Calendar'},
  {id:'upwork',icon:'🟢',label:'Upwork Optimizer'},
  {id:'referral',icon:'👥',label:'Referral & Wallet'},
  {id:'activity',icon:'📋',label:'Notifications'},
  {id:'subscription',icon:'👑',label:'Subscription'},
  {id:'settings',icon:'⚙️',label:'Settings'},
];

// ─── Settings > Career tab option lists (mirrors OnboardingPage.js so Settings offers identical choices) ─
const SETTINGS_EXP_LEVELS = [
  {label:'Entry Level',sub:'0–2 years',val:'entry'},
  {label:'Mid Level',sub:'2–5 years',val:'mid'},
  {label:'Senior Level',sub:'5–10 years',val:'senior'},
  {label:'Expert / Lead',sub:'10+ years',val:'expert'},
];
const SETTINGS_CONTRACT_TYPES = ['Full-time','Part-time','Contract','Freelance'];
// Job rows carry `employment_type`, not always in a clean canonical form -
// some sources/fetchers write abbreviations ('ft','fr') or squashed variants
// ('FullTime'). This maps any of those onto the four tabs the Job Matches
// filter offers, so filtering/counts work regardless of source quirks.
const normalizeEmploymentType = (raw) => {
  const v = (raw || '').toLowerCase().trim();
  if (v.includes('part') || v === 'pt') return 'Part-time';
  if (v.includes('contract')) return 'Contract';
  if (v.includes('freelance') || v === 'fr') return 'Freelance';
  return 'Full-time';
};
const SETTINGS_REMOTE_SETUPS = ['Fully Remote','Hybrid','Flexible'];
// Fallback only - used until siteSettings.job_categories_json loads, or if
// it's ever empty. The live admin-configured list is what actually renders
// (see jobCategoryOptions below, computed from siteSettings where it's used).
const DEFAULT_SETTINGS_JOB_CATEGORIES = [
  {id:'tech',label:'Tech & Development'},
  {id:'design',label:'Design & Creative'},
  {id:'marketing',label:'Marketing & Growth'},
  {id:'writing',label:'Writing & Content'},
  {id:'support',label:'Customer Support'},
  {id:'sales',label:'Sales & Business Dev'},
  {id:'business',label:'Business & Operations'},
  {id:'ea',label:'Virtual & Executive Assistant'},
  {id:'projectmgmt',label:'Project & Program Management'},
  {id:'product',label:'Product'},
  {id:'data',label:'Data & Analytics'},
  {id:'finance',label:'Finance & Accounting'},
  {id:'hr',label:'HR & Recruiting'},
  {id:'education',label:'Education & Training'},
];

// ─── ROTATING TESTIMONIAL (dashboard) - smooth crossfade/slide, mobile-safe ──
const RotatingTestimonial = ({ testimonials, t, card, resolved }) => {
  const [active, setActive]       = useState(0);
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    if (testimonials.length < 2) return;
    const id = setInterval(() => {
      setAnimating(true);
      setTimeout(() => {
        setActive(a => (a + 1) % testimonials.length);
        setAnimating(false);
      }, 350);
    }, 8000);
    return () => clearInterval(id);
  }, [testimonials.length]);

  const tm = testimonials[active];
  const stars = Math.max(1, Math.min(5, Number(tm.stars) || 5));

  return (
    <div style={{...card,padding:'16px 20px',marginBottom:'20px',border:`1px solid ${t.gold}30`,background:resolved==='dark'?'rgba(245,158,11,0.05)':'rgba(217,119,6,0.03)',overflow:'hidden'}}>
      <div className="dash-testimonial-row" style={{
        display:'flex',alignItems:'center',gap:'16px',
        opacity:animating?0:1,
        transform:animating?'translateX(-14px)':'translateX(0)',
        transition:'opacity 0.35s ease, transform 0.35s cubic-bezier(0.4,0,0.2,1)',
      }}>
        <div className="dash-testimonial-avatar" style={{width:44,height:44,borderRadius:'50%',background:`linear-gradient(135deg,${t.accent},#1E40AF)`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:800,fontSize:16,color:'#fff',flexShrink:0}}>
          {(tm.name||'?')[0]}
        </div>
        <div style={{flex:1,minWidth:0}}>
          <p style={{fontSize:'13px',color:t.text,lineHeight:1.6,marginBottom:'4px'}}>&ldquo;{tm.quote}&rdquo;</p>
          <p style={{fontSize:'12px',color:t.textMuted}}>
            <strong style={{color:t.text}}>{tm.name}</strong>{tm.role?` · ${tm.role}`:''} · <span style={{color:t.gold}}>{'★'.repeat(stars)}</span>
          </p>
        </div>
      </div>
      {testimonials.length>1&&(
        <div style={{display:'flex',gap:'5px',marginTop:'12px'}}>
          {testimonials.map((_,i)=>(
            <span key={i} style={{
              width:i===active?'16px':'6px',height:'6px',borderRadius:'3px',
              background:i===active?t.gold:`${t.gold}35`,
              transition:'width 0.3s ease, background 0.3s ease',
            }}/>
          ))}
        </div>
      )}
    </div>
  );
};

// ─── ACTIVITY & NOTIFICATIONS SECTION (must be outside main component for hooks) ─
const ActivitySection = ({ notifications, unreadCount, t, resolved, card, markAllRead, markOneRead, fetchNotifications, setActiveNav, getNotifConfig, groupNotifsByTime }) => {
  const [filterTab,    setFilterTab]    = useState('all');
  const [selected,     setSelected]     = useState(new Set());
  const [deleting,     setDeleting]     = useState(new Set());
  const [localNotifs,  setLocalNotifs]  = useState(notifications);

  // Sync local copy when parent notifications change
  React.useEffect(() => { setLocalNotifs(notifications); }, [notifications]);

  const notifList = filterTab==='all'      ? localNotifs
    : filterTab==='unread'   ? localNotifs.filter(n=>n.unread)
    : filterTab==='bonus'    ? localNotifs.filter(n=>n.type==='bonus')
    : filterTab==='messages' ? localNotifs.filter(n=>['admin_message','admin_broadcast'].includes(n.type))
    : filterTab==='plan'     ? localNotifs.filter(n=>n.type==='plan_change')
    : filterTab==='referral' ? localNotifs.filter(n=>n.type?.startsWith('referral'))
    : localNotifs;

  const groups = groupNotifsByTime(notifList);

  const ACTION_BUTTONS = {
    trial_ending:        { label:'⬆️ Upgrade Now',    action:()=>setActiveNav('subscription') },
    trial_expired:       { label:'⬆️ Subscribe Now',  action:()=>setActiveNav('subscription') },
    plan_change:         { label:'Explore Features →', action:()=>setActiveNav('dashboard') },
    referral:            { label:'👥 View Referrals',  action:()=>setActiveNav('referral') },
    referral_converted:  { label:'👥 View Referrals',  action:()=>setActiveNav('referral') },
    subscription_expired:{ label:'⬆️ Renew Now',      action:()=>setActiveNav('subscription') },
  };

  const FILTER_TABS = [
    {id:'all',      label:'All',          count:localNotifs.length},
    {id:'unread',   label:'Unread',       count:localNotifs.filter(n=>n.unread).length},
    {id:'messages', label:'Messages',     count:localNotifs.filter(n=>['admin_message','admin_broadcast'].includes(n.type)).length},
    {id:'bonus',    label:'Bonuses',      count:localNotifs.filter(n=>n.type==='bonus').length},
    {id:'plan',     label:'Plan Changes', count:localNotifs.filter(n=>n.type==='plan_change').length},
    {id:'referral', label:'Referrals',    count:localNotifs.filter(n=>n.type?.startsWith('referral')).length},
  ];

  const toggleSelect = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleSelectAll = () => {
    if (selected.size === notifList.length) setSelected(new Set());
    else setSelected(new Set(notifList.map(n=>n.id)));
  };

  // Delete notifications (local optimistic + backend)
  const deleteNotifs = async (ids) => {
    const idSet = new Set(ids);
    setDeleting(idSet);
    setLocalNotifs(prev => prev.filter(n=>!idSet.has(n.id)));
    setSelected(new Set());
    const token = localStorage.getItem('vr-token');
    await Promise.all([...ids].map(id =>
      fetch(`${window.API_BASE||process.env.REACT_APP_API_URL||'http://localhost:5000'}/api/notifications/${id}`, {
        method:'DELETE', headers:{Authorization:`Bearer ${token}`}
      }).catch(()=>{})
    ));
    setDeleting(new Set());
  };

  // Mark selected as read
  const markSelectedRead = async () => {
    const ids = [...selected].filter(id => localNotifs.find(n=>n.id===id&&n.unread));
    setLocalNotifs(prev => prev.map(n => selected.has(n.id) ? {...n,unread:false} : n));
    setSelected(new Set());
    const token = localStorage.getItem('vr-token');
    const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';
    await Promise.all(ids.map(id =>
      fetch(`${API}/api/notifications/${id}/read`, {method:'PUT',headers:{Authorization:`Bearer ${token}`}}).catch(()=>{})
    ));
  };

  // Mark single as read
  const markSingleRead = (id) => {
    setLocalNotifs(prev => prev.map(n => n.id===id ? {...n,unread:false} : n));
    markOneRead(id);
  };

  const anySelected     = selected.size > 0;
  const selectedUnread  = [...selected].some(id => localNotifs.find(n=>n.id===id&&n.unread));
  const localUnreadCount = localNotifs.filter(n=>n.unread).length;

  return (
    <div>
      {/* Header */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:12,marginBottom:20}}>
        <div>
          <h1 style={{fontSize:22,fontWeight:800,color:t.text,marginBottom:4}}>Activity & Notifications</h1>
          <p style={{color:t.textMuted,fontSize:14}}>{localUnreadCount} unread · {localNotifs.length} total</p>
        </div>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <button onClick={fetchNotifications} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:9,padding:'8px 14px',cursor:'pointer',fontSize:12,color:t.textMuted,fontFamily:'inherit',fontWeight:600}}>🔄 Refresh</button>
          {localUnreadCount>0&&<button onClick={()=>{setLocalNotifs(prev=>prev.map(n=>({...n,unread:false})));markAllRead();}} style={{background:t.accent,border:'none',borderRadius:9,padding:'8px 14px',cursor:'pointer',fontSize:12,color:'#fff',fontFamily:'inherit',fontWeight:600}}>✓ Mark all read</button>}
          {localNotifs.length>0&&<button onClick={()=>deleteNotifs(localNotifs.map(n=>n.id))} style={{background:`${t.danger}12`,border:`1px solid ${t.danger}30`,borderRadius:9,padding:'8px 14px',cursor:'pointer',fontSize:12,color:t.danger,fontFamily:'inherit',fontWeight:600}}>🗑 Clear all</button>}
        </div>
      </div>

      {/* Filter tabs */}
      <div style={{display:'flex',gap:6,marginBottom:16,flexWrap:'wrap'}}>
        {FILTER_TABS.map(tab=>(
          <button key={tab.id} onClick={()=>{setFilterTab(tab.id);setSelected(new Set());}}
            style={{
              padding:'6px 13px',borderRadius:20,cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit',
              border:`1px solid ${filterTab===tab.id?t.accent:t.border}`,
              background:filterTab===tab.id?t.accent:'none',
              color:filterTab===tab.id?'#fff':t.textMuted,
              transition:'all 0.15s',display:'flex',alignItems:'center',gap:5,
            }}>
            {tab.label}
            {tab.count>0&&<span style={{
              background:filterTab===tab.id?'rgba(255,255,255,0.25)':`${t.accent}20`,
              color:filterTab===tab.id?'#fff':t.accent,
              fontSize:11,fontWeight:700,padding:'1px 6px',borderRadius:10,
            }}>{tab.count}</span>}
          </button>
        ))}
      </div>

      {/* Bulk action toolbar - shows when items selected */}
      {anySelected&&(
        <div style={{
          background:`${t.accent}10`,border:`1px solid ${t.accent}30`,
          borderRadius:12,padding:'10px 16px',marginBottom:16,
          display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',
        }}>
          <span style={{fontSize:13,fontWeight:600,color:t.accent}}>{selected.size} selected</span>
          <div style={{display:'flex',gap:8}}>
            {selectedUnread&&(
              <button onClick={markSelectedRead} style={{background:t.accent,border:'none',borderRadius:8,padding:'7px 14px',cursor:'pointer',fontSize:12,fontWeight:700,color:'#fff',fontFamily:'inherit'}}>
                ✓ Mark read
              </button>
            )}
            <button onClick={()=>deleteNotifs([...selected])} style={{background:`${t.danger}15`,border:`1px solid ${t.danger}30`,borderRadius:8,padding:'7px 14px',cursor:'pointer',fontSize:12,fontWeight:700,color:t.danger,fontFamily:'inherit'}}>
              🗑 Delete selected
            </button>
            <button onClick={()=>setSelected(new Set())} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:8,padding:'7px 14px',cursor:'pointer',fontSize:12,color:t.textMuted,fontFamily:'inherit'}}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Select all row */}
      {notifList.length>0&&(
        <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12,padding:'0 4px'}}>
          <label style={{padding:'12.5px',display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}>
            <input type="checkbox"
              checked={selected.size===notifList.length&&notifList.length>0}
              onChange={toggleSelectAll}
              style={{width:15,height:15,accentColor:t.accent,cursor:'pointer'}}
            />
          </label>
          <span style={{fontSize:12,color:t.textFaint,fontWeight:600}}>
            {selected.size===notifList.length&&notifList.length>0 ? 'Deselect all' : 'Select all'}
          </span>
        </div>
      )}

      {/* Notification groups */}
      {groups.length===0?(
        <div style={{...card,textAlign:'center',padding:'48px 32px'}}>
          <div style={{fontSize:44,marginBottom:12}}>🎉</div>
          <h2 style={{fontSize:17,fontWeight:800,color:t.text,marginBottom:6}}>You're all caught up!</h2>
          <p style={{fontSize:13,color:t.textMuted}}>No notifications in this category.</p>
        </div>
      ):(
        <div style={{display:'flex',flexDirection:'column',gap:20}}>
          {groups.map(group=>(
            <div key={group.label}>
              <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}>
                <span style={{fontSize:11,fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:1.5}}>{group.label}</span>
                <div style={{flex:1,height:1,background:t.border}}/>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:6}}>
                {group.items.map(n=>{
                  const cfg       = getNotifConfig(n.type);
                  const actionBtn = ACTION_BUTTONS[n.type];
                  const isSelected = selected.has(n.id);
                  const isDeleting = deleting.has(n.id);

                  return (
                    <div key={n.id} style={{
                      background:isSelected?`${t.accent}08`:n.unread?(resolved==='dark'?`${cfg.color}07`:`${cfg.color}04`):t.bgCard,
                      border:`1px solid ${isSelected?t.accent:n.unread?`${cfg.color}30`:t.border}`,
                      borderRadius:12,padding:'12px 14px',
                      display:'flex',gap:12,alignItems:'flex-start',
                      transition:'all 0.15s',position:'relative',overflow:'hidden',
                      opacity:isDeleting?0.4:1,
                    }}>
                      {/* Unread indicator */}
                      {n.unread&&<div style={{position:'absolute',left:0,top:0,bottom:0,width:3,background:cfg.color,borderRadius:'12px 0 0 12px'}}/>}

                      {/* Checkbox */}
                      <label style={{paddingLeft:n.unread?12:8,paddingRight:8,paddingTop:8,paddingBottom:8,flexShrink:0,display:'flex',alignItems:'center',cursor:'pointer'}}>
                        <input type="checkbox" checked={isSelected} onChange={()=>toggleSelect(n.id)}
                          style={{width:15,height:15,accentColor:t.accent,cursor:'pointer'}}
                          onClick={e=>e.stopPropagation()}
                        />
                      </label>

                      {/* Icon */}
                      <div style={{width:38,height:38,borderRadius:10,flexShrink:0,background:`${cfg.color}15`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:17,border:`1px solid ${cfg.color}20`}}>
                        {cfg.icon}
                      </div>

                      {/* Content */}
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,marginBottom:2}}>
                          <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                            <span style={{fontSize:11,fontWeight:700,color:cfg.color,textTransform:'uppercase',letterSpacing:0.8}}>{cfg.label}</span>
                            {n.unread&&<span style={{fontSize:11,fontWeight:700,background:cfg.color,color:'#fff',padding:'1px 6px',borderRadius:8,textTransform:'uppercase'}}>New</span>}
                          </div>
                          <span style={{fontSize:11,color:t.textFaint,whiteSpace:'nowrap',flexShrink:0}}>{n.time}</span>
                        </div>
                        <p style={{fontSize:13,fontWeight:n.unread?700:600,color:t.text,marginBottom:3,lineHeight:1.4}}>{n.title||cfg.label}</p>
                        <p style={{fontSize:12,color:t.textMuted,lineHeight:1.6,marginBottom:actionBtn?8:0,whiteSpace:'pre-wrap'}}>{n.text}</p>
                        {actionBtn&&(
                          <button onClick={e=>{e.stopPropagation();if(n.unread)markSingleRead(n.id);actionBtn.action();}}
                            style={{background:`${cfg.color}12`,border:`1px solid ${cfg.color}35`,color:cfg.color,borderRadius:7,padding:'5px 12px',fontSize:11,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                            {actionBtn.label}
                          </button>
                        )}
                      </div>

                      {/* Per-item actions */}
                      <div style={{display:'flex',flexDirection:'column',gap:4,flexShrink:0}}>
                        {n.unread&&(
                          <button onClick={e=>{e.stopPropagation();markSingleRead(n.id);}}
                            title="Mark as read"
                            style={{background:'none',border:`1px solid ${t.border}`,borderRadius:7,padding:'4px 8px',cursor:'pointer',fontSize:11,color:t.textMuted,fontFamily:'inherit',whiteSpace:'nowrap',transition:'all 0.15s'}}
                            onMouseEnter={e=>{e.currentTarget.style.borderColor=t.accent;e.currentTarget.style.color=t.accent;}}
                            onMouseLeave={e=>{e.currentTarget.style.borderColor=t.border;e.currentTarget.style.color=t.textMuted;}}>
                            ✓ Read
                          </button>
                        )}
                        <button onClick={e=>{e.stopPropagation();deleteNotifs([n.id]);}}
                          title="Delete"
                          style={{background:'none',border:`1px solid ${t.border}`,borderRadius:7,padding:'4px 8px',cursor:'pointer',fontSize:11,color:t.textMuted,fontFamily:'inherit',transition:'all 0.15s'}}
                          onMouseEnter={e=>{e.currentTarget.style.borderColor=t.danger;e.currentTarget.style.color=t.danger;}}
                          onMouseLeave={e=>{e.currentTarget.style.borderColor=t.border;e.currentTarget.style.color=t.textMuted;}}>
                          🗑
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};


export default function UserDashboard() {
  const navigate     = useNavigate();
  const location     = useLocation();
  // isDualRole computed from real profile data after API load (not localStorage)
  const [isDualRole, setIsDualRole] = useState(false);
  const [isInfluencer, setIsInfluencer] = useState(false);

  // Auth guard
  useEffect(() => {
    const token = localStorage.getItem('vr-token');
    if (!token) { navigate('/login'); return; }
  }, []);

  const [profile, setProfile]       = useState(null);
  const [jobs, setJobs]             = useState([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);

  // Fetch real profile on load
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const res = await fetch(`${API}/api/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (data.profile) {
          setProfile(data.profile);
          // Update localStorage with fresh data
          localStorage.setItem('vr-username', data.profile.name?.split(' ')[0] || '');
          localStorage.setItem('vr-fullname', data.profile.name || '');
          localStorage.setItem('vr-user-type', data.profile.user_type || 'jobseeker');
          // Cached so the Work Experience prefill below can render instantly
          // on next load instead of visibly popping in once this fetch
          // finishes - see the workExperienceDraft initial state.
          localStorage.setItem('vr-headline', data.profile.headline || data.profile.job_headline || data.profile.current_job_title || '');
          // Only show influencer switch if admin has approved them
          const utype = data.profile.user_type || 'jobseeker';
          setIsDualRole(utype === 'both');
          setIsInfluencer(utype === 'influencer' || utype === 'both');

          // An influencer coupon attached at registration (via their short
          // link) auto-applies itself, locked, on this user's first purchase
          // only - never re-prompted, never editable, never shown again
          // once they've already subscribed once.
          if (data.profile.applied_coupon_code && !data.profile.has_purchased) {
            try {
              const cRes = await fetch(`${API}/api/payment/validate-coupon`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ coupon_code: data.profile.applied_coupon_code }),
              });
              const cData = await cRes.json();
              if (cRes.ok) {
                setCouponCode(data.profile.applied_coupon_code);
                setCouponApplied({ code: data.profile.applied_coupon_code, discount: cData.discount, label: cData.label });
                setCouponLocked(true);
              }
            } catch (e) {}
          }
        }
      } catch (err) {
        console.error('Profile fetch error:', err.message);
      } finally {
        setProfileLoading(false);
      }
    };
    fetchProfile();
  }, []);

  // Warm each heavy tool's data cache (and its lazy-loaded JS chunk) quietly
  // in the background shortly after the dashboard settles, well before the
  // user clicks into any of them. Dynamic imports here (not static ones) so
  // this doesn't undo the code-splitting done on these components - the
  // chunk still only downloads once, it just starts a beat early instead of
  // waiting for the click, so by the time the user navigates there both the
  // code and the data are already sitting in cache and the tab opens instantly.
  useEffect(() => {
    const token = localStorage.getItem('vr-token');
    if (!token) return;
    const id = setTimeout(() => {
      import('../components/LinkedInOptimizer').then(m => m.prefetchLinkedInProfiles(API, token)).catch(()=>{});
      import('../components/UpworkOptimizer').then(m => m.prefetchUpworkProfiles(API, token)).catch(()=>{});
      import('../components/ContentCalendar').then(m => m.prefetchContentCalendar(API, token)).catch(()=>{});
      import('../components/InterviewPrep').then(m => m.prefetchInterviewApplications(API, token)).catch(()=>{});
      if (localStorage.getItem('vr-user-type') === 'both') {
        import('./InfluencerDashboard').then(m => m.prefetchInfluencerDashboard(token)).catch(()=>{});
      }
    }, 1200);
    return () => clearTimeout(id);
  }, []);

  // Fired on hover/tap of any "Switch to Influencer Mode" control, on top of
  // the background prefetch above, so even a user who clicks the instant
  // the dashboard loads (before that timer fires) still gets a warm cache - 
  // the click itself takes a beat longer than the hover that preceded it.
  const prefetchInfluencerMode = useCallback(() => {
    const t = localStorage.getItem('vr-token');
    if (t) import('./InfluencerDashboard').then(m => m.prefetchInfluencerDashboard(t)).catch(()=>{});
  }, []);

  // ── NOTIFICATION HELPERS ──────────────────────────────────────────────────
  const NOTIF_CONFIG = {
    admin_message:    { icon:'📣', color:'#3B82F6', label:'Message from VipRemota' },
    admin_broadcast:  { icon:'📢', color:'#3B82F6', label:'VipRemota Update' },
    bonus:            { icon:'🎁', color:'#F59E0B', label:'Bonus Credit' },
    plan_change:      { icon:'🎉', color:'#22C55E', label:'Plan Updated' },
    referral:         { icon:'👥', color:'#A855F7', label:'New Referral' },
    referral_converted:{ icon:'💰', color:'#F59E0B', label:'Referral Converted' },
    trial_ending:     { icon:'⏰', color:'#F97316', label:'Trial Ending Soon' },
    trial_expired:    { icon:'🔔', color:'#EF4444', label:'Trial Ended' },
    subscription_renewed:{ icon:'✅', color:'#22C55E', label:'Subscription Renewed' },
    subscription_expired:{ icon:'⚠️', color:'#EF4444', label:'Subscription Expired' },
    cv_generated:     { icon:'📄', color:'#3B82F6', label:'CV Generated' },
    job_saved:        { icon:'🔖', color:'#14B8A6', label:'Job Saved' },
    scam_reported:    { icon:'🚨', color:'#EF4444', label:'Report Submitted' },
    account:          { icon:'🔒', color:'#94A3B8', label:'Account Update' },
    coupon:           { icon:'🏷️', color:'#3B82F6', label:'Coupon Code' },
    payout:           { icon:'💸', color:'#F59E0B', label:'Payout Processed' },
    job_alert:        { icon:'💼', color:'#3B82F6', label:'New Job Alert' },
  };

  const getNotifConfig = (type) => NOTIF_CONFIG[type] || { icon:'🔔', color:'#3B82F6', label:'Notification' };

  const fmtRelTime = (dateStr) => {
    if (!dateStr) return '';
    const now = new Date();
    const d   = new Date(dateStr);
    const diff = Math.floor((now - d) / 1000);
    if (diff < 60)   return 'just now';
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    if (diff < 86400)return `${Math.floor(diff/3600)}h ago`;
    if (diff < 172800) return 'Yesterday';
    if (diff < 604800) return `${Math.floor(diff/86400)}d ago`;
    return d.toLocaleDateString('en-NG',{day:'numeric',month:'short'});
  };

  const groupNotifsByTime = (notifs) => {
    const today   = [];
    const yesterday = [];
    const thisWeek = [];
    const earlier  = [];
    const now = new Date();
    notifs.forEach(n => {
      const d    = new Date(n.created_at || n.time || Date.now());
      const diff = Math.floor((now - d) / 1000);
      if (diff < 86400)   today.push(n);
      else if (diff < 172800) yesterday.push(n);
      else if (diff < 604800) thisWeek.push(n);
      else earlier.push(n);
    });
    const groups = [];
    if (today.length)     groups.push({ label:'Today',      items: today });
    if (yesterday.length) groups.push({ label:'Yesterday',  items: yesterday });
    if (thisWeek.length)  groups.push({ label:'This Week',  items: thisWeek });
    if (earlier.length)   groups.push({ label:'Earlier',    items: earlier });
    return groups;
  };

  // Fetch real notifications
  const fetchNotifications = useCallback(async () => {
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.notifications) {
        // Merge, don't overwrite: this runs on a 45s background poll, and if
        // a mark-as-read PUT hasn't finished propagating yet when a poll
        // lands, blindly trusting the server's is_read here would flip an
        // already-read item back to unread right in front of the user. Once
        // marked read locally, it stays read locally regardless of poll timing.
        setNotifications(prev => {
          const prevMap = new Map(prev.map(n => [n.id, n]));
          return data.notifications.map(n => {
            const existing = prevMap.get(n.id);
            return {
              id:         n.id,
              type:       n.type || 'job_alert',
              title:      n.title || n.message?.substring(0,60) || 'Notification',
              text:       n.message,
              created_at: n.created_at,
              time:       fmtRelTime(n.created_at),
              unread:     existing && existing.unread === false ? false : !n.is_read,
            };
          });
        });
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchNotifications();
    const id = setInterval(fetchNotifications, 45000);
    return () => clearInterval(id);
  }, [fetchNotifications]);

  // Handle payment return - uses opaque signed token (pt), not readable params
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const pt     = params.get('pt');
    const pf     = params.get('pf');

    if (pt && pt !== 'ok') {
      // Redeem the signed token - backend validates, marks used, returns plan.
      // Deliberately NOT forcing the Subscription tab open here - the
      // confirmation now renders as a floating toast (see paymentStatus
      // banner near the top of the component) that shows over whatever tab
      // the user lands on, so they land on their actual home/Overview screen
      // instead of being parked on a settings page right after paying.
      const token = localStorage.getItem('vr-token');
      (async () => {
        try {
          const res  = await fetch(`${API}/api/payment/redeem-token`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body:    JSON.stringify({ pt }),
          });
          const data = await res.json();
          if (res.ok && data.valid) {
            // Token valid - plan is confirmed in DB, now show banner + refresh profile
            setPaidPlanName(data.plan);
            setPaymentStatus('success');
            const profRes = await fetch(`${API}/api/profile`, { headers: { Authorization: `Bearer ${token}` } });
            const profData = await profRes.json();
            if (profData.profile) setProfile(profData.profile);
          }
          // If invalid/expired/used - show nothing (no banner, no plan name)
        } catch (e) {
          console.error('[redeem-token] error:', e.message);
        }
      })();
      setTimeout(() => setPaymentStatus(null), 10000);
    } else if (pt === 'ok') {
      // No signed token was issued (or it wasn't available to the caller) -
      // this previously refreshed the profile silently with no confirmation
      // at all, so anyone landing here (e.g. via the checkout modal's own
      // "Go to Dashboard" button) never saw the toast. The checkout flow
      // usually already knows which plan was just bought, so it's carried
      // along as a ?plan= param (see showPaymentSuccess) - use it right away
      // so the toast shows the real plan name from the very first frame,
      // no generic-message-then-update flash. Only falls back to generic
      // if that param is genuinely missing, until the profile fetch resolves.
      const knownPlan = params.get('plan');
      if (knownPlan) setPaidPlanName(knownPlan);
      setPaymentStatus('success');
      setTimeout(() => setPaymentStatus(null), 10000);
      const token = localStorage.getItem('vr-token');
      if (token) fetch(`${API}/api/profile`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => r.json()).then(d => {
          if (d.profile) {
            setProfile(d.profile);
            setPaidPlanName(d.profile.subscription_plan || null);
          }
        }).catch(() => {});
    } else if (pf === '1') {
      setPaymentStatus('failed');
      setTimeout(() => setPaymentStatus(null), 6000);
    }
  }, [location.search]); // eslint-disable-line

  // Fetch site settings (plans, prices, features, uploaded logo) from
  // admin-controlled config. Retries twice on failure - a single dropped
  // request on a flaky mobile connection used to leave the fallback text
  // logo showing for a first-time visitor's whole session, since there was
  // no cached copy yet to fall back on and no second attempt.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cancelled) return;
        try {
          const res  = await fetch(`${API}/api/settings`);
          if (!res.ok) throw new Error('Settings fetch failed');
          const data = await res.json();
          const s    = data.settings || data;
          if (s.plans_json && typeof s.plans_json === 'string') {
            try { s.plans_json = JSON.parse(s.plans_json); } catch {}
          }
          if (!cancelled) { setSiteSettings(s); setCachedSettings(s); }
          return;
        } catch (e) {
          console.error('[siteSettings]', e.message);
          if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const res = await fetch(`${API}/api/referrals`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) { setReferralLoading(false); return; }
        const data = await res.json();

        // Flatten all possible response shapes from the referrals route
        const refs    = data.referrals || data.referred_users || data.data || [];
        const credits = data.total_credits ?? data.wallet?.balance ?? data.credits ?? 0;
        const code    = data.referral_code || data.my_referral_code || localStorage.getItem('vr-referral-code') || '';
        const stats   = data.stats || {};

        setReferrals(refs);
        setReferralStats({
          total:   stats.total   ?? refs.length,
          active:  stats.active  ?? refs.filter(r => ['active','basic','pro','elite'].includes((r.status||r.subscription_plan||'').toLowerCase())).length,
          credits: stats.credits ?? credits,
          code,
        });

        // Build referral chart from real data
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const counts = Array(12).fill(0);
        refs.forEach(r => {
          if (r.created_at) counts[new Date(r.created_at).getMonth()]++;
        });
        const currentMonth = new Date().getMonth();
        const chartData = months.slice(0, currentMonth + 1).map((m, i) => ({ month: m, referrals: counts[i] }));
        if (chartData.length > 0) setReferralChartData(chartData);

      } catch(e) { console.error('Referrals fetch:', e.message); }
      finally { setReferralLoading(false); }
    })();
  }, []); // No dependency on profile - runs once on mount

  // Fetch job matches from API
  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const res = await fetch(`${API}/api/jobs/matches`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          const jobList = data.jobs || data.matches || data || [];
          setJobs(jobList);
          // Build real category chart data
          const catCounts = {};
          jobList.forEach(j => {
            const cat = j.category || j.job_category || 'Other';
            catCounts[cat] = (catCounts[cat] || 0) + 1;
          });
          const catData = Object.entries(catCounts)
            .map(([name, value]) => ({ name, value }))
            .sort((a,b) => b.value - a.value)
            .slice(0, 5);
          if (catData.length) setJobCategoryChartData(catData);

          // Build weekly job match chart
          const weeks = ['Wk 1','Wk 2','Wk 3','Wk 4','Wk 5','Wk 6'];
          const perWeek = Math.max(1, Math.floor(jobList.length / 6));
          setJobMatchChartData(weeks.map((week,i) => ({
            week,
            jobs: Math.min(jobList.length, perWeek * (i+1)),
          })));
          setDashStats(prev => ({ ...prev, jobsToday: jobList.length }));
        }
      } catch(e) { console.error('Jobs fetch:', e.message); }
    })();
  }, []);

  // Fetch saved jobs count + CV count for dashboard stats
  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const [savedRes, cvRes] = await Promise.all([
          fetch(`${API}/api/jobs/saved`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API}/api/cv/history`, { headers: { Authorization: `Bearer ${token}` } }),
        ]);
        const savedData = savedRes.ok ? await savedRes.json() : {};
        const cvData    = cvRes.ok    ? await cvRes.json()    : {};
        const savedList = savedData.jobs || savedData.saved_jobs || [];
        const cvList    = cvData.history  || cvData.cv_history   || [];
        const cleanSaved = savedList.filter(j => j && (j.id || j.job_id));
        setSavedJobsData(cleanSaved);
        setSavedJobs(cleanSaved.map(j => String(j.id || j.job_id)).filter(Boolean));
        setDashStats(prev => ({
          ...prev,
          savedCount:    savedList.length,
          cvsGenerated:  cvList.length,
        }));
      } catch(e) { console.error('Stats fetch:', e.message); }
    })();
  }, []);

  // Update dashStats + referral code + notif toggles from profile once loaded
  useEffect(() => {
    if (profile) {
      setDashStats(prev => ({ ...prev, credits: profile.credits || 0 }));
      // Always prefer profile's referral code - it's the most reliable source
      const code = profile.my_referral_code || profile.referral_code || '';
      if (code) {
        setReferralStats(prev => ({
          ...prev,
          code,
          credits: prev.credits || profile.credits || 0,
        }));
        localStorage.setItem('vr-referral-code', code);
      }
      // Sync editable profile fields
      setEditProfile({
        name:             profile.name || '',
        whatsapp:         profile.whatsapp || '',
        country:          profile.country || '',
        linkedin_url:     profile.linkedin_url || '',
        portfolio_url:    profile.portfolio_url || '',
        job_headline:     profile.job_headline || '',
        headline:         profile.headline || '',
        experience_level: profile.experience_level || '',
        // Fall back to the old single-value fields for a user whose
        // profile predates the multi-select migration, so their existing
        // choice still shows as selected instead of appearing blank.
        contract_types:   Array.isArray(profile.contract_types) && profile.contract_types.length
                             ? profile.contract_types
                             : (profile.contract_type ? [profile.contract_type] : []),
        remote_setups:    Array.isArray(profile.remote_setups) && profile.remote_setups.length
                             ? profile.remote_setups
                             : (profile.remote_setup ? [profile.remote_setup] : []),
        timezone:         profile.timezone || '',
        job_categories:   profile.job_categories || [],
        skills:           profile.skills || [],
      });
      setWorkExperienceDraft(
        profile.experience?.length
          ? profile.experience.map(e => ({
              job_title: e.job_title || '', company: e.company || '',
              start_date: e.start_date ? e.start_date.slice(0,7) : '',
              end_date: e.end_date ? e.end_date.slice(0,7) : '',
              is_current: !!e.is_current, is_remote: !!e.is_remote,
              responsibilities: e.responsibilities || '', achievements: e.achievements || '', tools_used: e.tools_used || '',
            }))
          : [{ job_title:(profile.headline||profile.job_headline||profile.current_job_title||'').trim(), company:'', start_date:'', end_date:'', is_current:false, is_remote:false, responsibilities:'', achievements:'', tools_used:'' }]
      );
      setEducationDraft(
        profile.education?.length
          ? profile.education.map(e => ({
              degree: e.degree || '', field: e.field || '',
              institution: e.institution || '', graduation_year: e.graduation_year || '',
            }))
          : [{ degree:'', field:'', institution:'', graduation_year:'' }]
      );
      // Sync notification toggles from DB (fall back to true if column not yet present)
      setNotifToggles(prev => ({
        jobAlert:       profile.notif_job_alerts       !== null && profile.notif_job_alerts       !== undefined ? Boolean(profile.notif_job_alerts)       : prev.jobAlert,
        emailAlerts:    profile.notif_email_alerts      !== null && profile.notif_email_alerts      !== undefined ? Boolean(profile.notif_email_alerts)      : prev.emailAlerts,
        weeklyDigest:   profile.notif_weekly_digest     !== null && profile.notif_weekly_digest     !== undefined ? Boolean(profile.notif_weekly_digest)     : prev.weeklyDigest,
        referralAlerts: profile.notif_referral_alerts   !== null && profile.notif_referral_alerts   !== undefined ? Boolean(profile.notif_referral_alerts)   : prev.referralAlerts,
      }));
      // Sync alert frequency
      // 'instant' is a retired option (see the Alert Frequency picker below)
      // that alertCron.js has only ever treated identically to 'daily' -
      // normalized here so a user who picked it before it was removed still
      // sees the accurate, actually-matching option highlighted.
      setAlertFreq(profile.alert_frequency === 'instant' ? 'daily' : (profile.alert_frequency || 'daily'));
    }
  }, [profile]);

  const [referralChartData,    setReferralChartData]    = useState([]);
  const [jobMatchChartData,    setJobMatchChartData]    = useState([]);
  const [jobCategoryChartData, setJobCategoryChartData] = useState([]);

  const markOneRead = async (id) => {
    setNotifications(prev => prev.map(n => n.id===id ? {...n,unread:false} : n));
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      // A real failure (not just a slow network) should revert the
      // optimistic update rather than silently leave the UI lying about
      // what's actually saved server-side.
      if (!res.ok) setNotifications(prev => prev.map(n => n.id===id ? {...n,unread:true} : n));
    } catch {
      setNotifications(prev => prev.map(n => n.id===id ? {...n,unread:true} : n));
    }
  };

  const [showVerifyModal,setShowVerifyModal] = useState(false);
  const [verifyStage,setVerifyStage]       = useState('send'); // 'send' | 'code' | 'success'
  const [verifyCode,setVerifyCode]         = useState('');
  const [verifySending,setVerifySending]   = useState(false);
  const [verifyError,setVerifyError]       = useState('');
  const [verifyResendIn,setVerifyResendIn] = useState(0);
  const [showDeleteModal,setShowDeleteModal] = useState(false);
  const [deletePassword,setDeletePassword] = useState('');
  const [deleteConfirmText,setDeleteConfirmText] = useState('');
  const [deleteSaving,setDeleteSaving]     = useState(false);
  const [deleteError,setDeleteError]       = useState('');

  const sendVerifyCode = async () => {
    if (!profile?.email) { setVerifyError('No email on file. Add one in your Profile tab first.'); return; }
    setVerifySending(true); setVerifyError('');
    try {
      const res = await fetch(`${API}/api/auth/resend-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: profile.email }),
      });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.message || 'Could not send verification code');
      setVerifyStage('code');
      setVerifyResendIn(60);
    } catch (e) {
      setVerifyError(e.message || 'Could not send verification code. Please try again.');
    } finally {
      setVerifySending(false);
    }
  };

  useEffect(() => {
    if (verifyResendIn <= 0) return;
    const id = setTimeout(() => setVerifyResendIn(r => r - 1), 1000);
    return () => clearTimeout(id);
  }, [verifyResendIn]);

  const submitVerifyCode = async () => {
    if (!verifyCode.trim()) return;
    setVerifySending(true); setVerifyError('');
    try {
      const res = await fetch(`${API}/api/auth/verify-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: profile.email, code: verifyCode.trim(), user_id: profile?.id }),
      });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.message || 'Invalid or expired code');
      setVerifyStage('success');
      setProfile(p => p ? { ...p, is_verified: true } : p);
    } catch (e) {
      setVerifyError(e.message || 'Invalid or expired code. Please try again.');
    } finally {
      setVerifySending(false);
    }
  };

  const closeVerifyModal = () => {
    setShowVerifyModal(false);
    setVerifyStage('send'); setVerifyCode(''); setVerifyError(''); setVerifyResendIn(0);
  };

  const submitDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') { setDeleteError('Type DELETE to confirm.'); return; }
    if (!deletePassword) { setDeleteError('Enter your password to confirm.'); return; }
    setDeleteSaving(true); setDeleteError('');
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/auth/account`, {
        method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.message || 'Failed to delete account');
      localStorage.clear();
      navigate('/');
    } catch (e) {
      setDeleteError(e.message || 'Failed to delete account. Please try again.');
    } finally {
      setDeleteSaving(false);
    }
  };

  const { resolved, toggle } = useTheme();
  // URL-backed nav state - refresh/back/forward all reflect the open tab.
  // Every existing setActiveNav('id') call site keeps working unchanged.
  const { section: urlSection } = useParams();
  const activeNav    = urlSection || 'dashboard';
  const setActiveNav = (id) => navigate(id === 'dashboard' ? '/dashboard' : `/dashboard/${id}`);
  const [sidebarOpen,setSidebarOpen]       = useState(false);
  // Mobile "More" sheet - replaces the old hamburger-triggered full-screen
  // sidebar with a proper bottom nav bar (4 primary destinations + More),
  // the native-app pattern this was explicitly asked for instead of a
  // desktop-style sidebar squeezed onto a phone.
  const [moreOpen,setMoreOpen]             = useState(false);
  // Bottom nav shows 4 primary tabs + More on a normal phone, but only 3 +
  // More on a genuinely narrow one (small older phones, or a split-screen
  // view) so nothing gets cramped - re-checked on resize/orientation change.
  const [bottomNavSlots,setBottomNavSlots] = useState(() => (typeof window!=='undefined' && window.innerWidth<=360) ? 3 : 4);
  useEffect(() => {
    const onResize = () => setBottomNavSlots(window.innerWidth<=360 ? 3 : 4);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [savedJobs,setSavedJobs]           = useState([]);
  const [appliedJobIds,setAppliedJobIds]   = useState([]);
  const [applications,setApplications]     = useState([]);
  const [applicationsLoading,setApplicationsLoading] = useState(true);
  const [applicationStatusSaving,setApplicationStatusSaving] = useState(null);
  const [jobFilter,setJobFilter]           = useState('All');
  const [savingId,setSavingId]             = useState(null);
  const [jobsPage,   setJobsPage]          = useState(20);
  const [savedPage,  setSavedPage]         = useState(20);
  const [showUpgrade,setShowUpgrade]       = useState(false);
  const [upgradeTarget,setUpgradeTarget]   = useState(null);
  const [upgradeStep,setUpgradeStep]       = useState(1);
  const [bankTransferDetails,setBankTransferDetails] = useState(null);
  const [bankTransferError,setBankTransferError]     = useState('');
  const [accountCopied,setAccountCopied]             = useState(false);
  const [transferCountdown,setTransferCountdown]     = useState('');
  const [paymentSuccessInfo,setPaymentSuccessInfo]   = useState(null);
  const [upgradeBillingPeriod,setUpgradeBillingPeriod] = useState('monthly');
  const bankTransferPollRef = useRef(null);
  const successRedirectRef  = useRef(null);
  const [upgradeSuccess,setUpgradeSuccess] = useState(false);
  const [notifications,setNotifications]   = useState([]);
  const [referrals,    setReferrals]       = useState([]);
  const [referralStats,setReferralStats]   = useState({total:0,active:0,credits:0,code:''});
  const [dashStats,    setDashStats]       = useState({jobsToday:0,savedCount:0,cvsGenerated:0,credits:0});
  const [savedJobsData,setSavedJobsData]   = useState([]);
  const [referralLoading,setReferralLoading] = useState(true);
  const [referralCopied, setReferralCopied]  = useState(false);
  const [broadcastCopied, setBroadcastCopied] = useState(false);
  const [siteSettings,   setSiteSettings]    = useState(() => getCachedSettings());

  // Land straight on the Subscription tab with the checkout modal open when
  // arriving via a pricing-page "Get Pro"/"Get Elite" click
  // (?subscribe=<plan>&billing=<period>&coupon=<code>). Waits on siteSettings
  // since the plan's price/features come from admin config, not the URL.
  useEffect(() => {
    const params    = new URLSearchParams(location.search);
    const subscribe = params.get('subscribe');
    if (!subscribe) return;
    setActiveNav('subscription');
    const plansJson = siteSettings?.plans_json;
    if (!plansJson) return; // wait for the settings fetch to land
    const planData = plansJson[subscribe];
    if (!planData?.price) return;
    handleUpgrade({
      key:      subscribe,
      name:     planData.name || subscribe.charAt(0).toUpperCase() + subscribe.slice(1),
      price:    Number(planData.price),
      amount:   Number(planData.price),
      features: Array.isArray(planData.features) ? planData.features : [],
    });
    setUpgradeBillingPeriod(params.get('billing') || 'monthly');
    const coupon = params.get('coupon');
    if (coupon) setCouponCode(coupon);
    navigate('/dashboard', { replace: true }); // strip params so a refresh doesn't reopen it
  }, [location.search, siteSettings]); // eslint-disable-line
  const [testimonialModalOpen, setTestimonialModalOpen] = useState(false);
  const [testimonialForm, setTestimonialForm] = useState({ role:'', quote:'', stars:5 });
  const [testimonialSaving, setTestimonialSaving] = useState(false);
  const [testimonialStatus, setTestimonialStatus] = useState(null); // null | 'pending' | 'approved'
  const [testimonialError, setTestimonialError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('vr-token');
    if (!token) return;
    fetch(`${API}/api/testimonials/mine`, { headers:{ Authorization:`Bearer ${token}` } })
      .then(r => r.ok ? r.json() : null)
      .then(data => { const latest = data?.submissions?.[0]; if (latest) setTestimonialStatus(latest.status); })
      .catch(()=>{});
  }, []);

  const submitTestimonial = async () => {
    if (!testimonialForm.quote.trim()) return;
    setTestimonialSaving(true);
    setTestimonialError('');
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/testimonials/submit`, {
        method:'POST',
        headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${token}` },
        body: JSON.stringify(testimonialForm),
      });
      const data = await res.json().catch(()=>({}));
      if (res.ok) {
        setTestimonialStatus('pending');
        setTestimonialModalOpen(false);
      } else {
        setTestimonialError(data.message || `Could not submit (status ${res.status}). Please try again.`);
      }
    } catch(e) {
      setTestimonialError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setTestimonialSaving(false);
    }
  };
  const [couponCode,     setCouponCode]       = useState('');
  const [couponApplied,  setCouponApplied]    = useState(null);  // {code, discount, label}
  const [couponApplying, setCouponApplying]   = useState(false);
  const [couponError,    setCouponError]      = useState('');
  // True when this coupon came from the influencer link attached at
  // registration (profile.applied_coupon_code) - locked read-only, the
  // whole point is the user never has to type or think about it.
  const [couponLocked,   setCouponLocked]     = useState(false);
  const [paymentStatus,  setPaymentStatus]    = useState(null);
  const [paidPlanName,   setPaidPlanName]     = useState('');

  // Dynamic referral URL - works on localhost AND production
  const REFERRAL_BASE = process.env.REACT_APP_FRONTEND_URL || window.location.origin;
  const [selectedJob,  setSelectedJob]     = useState(null); // job pre-selected for CV/cover letter
  const [jobModal,     setJobModal]         = useState(null);
  const [showUpgradeGate, setShowUpgradeGate] = useState(false);
  const [cvChoice,     setCvChoice]         = useState(null);
  // ── INFLUENCER APPLICATION STATE ──
  const [inflFormData,setInflFormData]     = useState({handle:'',platform:'',audience:'',communityDesc:'',whatsapp:'',niche:''});
  const [inflSubmitStep,setInflSubmitStep] = useState('idle'); // idle | submitting | success
  const [inflAgree,setInflAgree]           = useState(false);
  const [inflError,setInflError]           = useState('');
  const [inflWhatsappTouched,setInflWhatsappTouched] = useState(false);
  useEffect(() => {
    if (!inflWhatsappTouched && profile?.whatsapp && !inflFormData.whatsapp) {
      setInflFormData(p => ({...p, whatsapp: profile.whatsapp}));
    }
  }, [profile, inflWhatsappTouched, inflFormData.whatsapp]);
  const [showPwModal,setShowPwModal]       = useState(false);
  const [settingsTab,setSettingsTab]       = useState('profile');
  useEffect(() => { if (settingsTab === 'influencer' && isInfluencer) setSettingsTab('profile'); }, [settingsTab, isInfluencer]);
  // Keeps the active settings tab scrolled into view - on a narrow screen
  // the tab bar scrolls horizontally rather than wrapping/hiding, but the
  // active tab (e.g. jumped to via the profile-completion checklist links)
  // needs to actually be visible, not just technically in the scroll range.
  const settingsTabBarRef = useRef(null);
  useEffect(() => {
    const bar = settingsTabBarRef.current;
    if (!bar) return;
    const activeBtn = bar.querySelector(`[data-tab="${settingsTab}"]`);
    if (activeBtn) activeBtn.scrollIntoView({ behavior:'smooth', inline:'center', block:'nearest' });
  }, [settingsTab]);
  const [profileChecklistCollapsed,setProfileChecklistCollapsed] = useState(false);
  const [pwForm,setPwForm]                 = useState({current:'',newPw:'',confirm:''});
  const [pwShowCurrent,setPwShowCurrent]   = useState(false);
  const [pwShowNew,setPwShowNew]           = useState(false);
  const [pwShowConfirm,setPwShowConfirm]   = useState(false);
  const [pwSaving,setPwSaving]             = useState(false);
  const [pwError,setPwError]               = useState('');
  const [pwSuccess,setPwSuccess]           = useState(false);
  const [profileSaving,setProfileSaving]   = useState(false);
  const [profileSaved,setProfileSaved]     = useState(false);
  const [profileSaveError,setProfileSaveError] = useState('');
  const [editProfile,setEditProfile]       = useState({name:'',whatsapp:'',country:'',linkedin_url:'',portfolio_url:'',job_headline:'',headline:'',experience_level:'',contract_types:[],remote_setups:[],timezone:'',job_categories:[],skills:[]});
  const [skillInput,setSkillInput]         = useState('');
  // Seeded from the cached headline (set on a prior profile load) so the
  // Work Experience job title shows up immediately on this render instead
  // of waiting for the profile fetch to resolve - the fetch effect below
  // still confirms/refreshes it once real data arrives.
  const [workExperienceDraft,setWorkExperienceDraft] = useState([{ job_title:(localStorage.getItem('vr-headline')||'').trim(), company:'', start_date:'', end_date:'', is_current:false, is_remote:false, responsibilities:'', achievements:'', tools_used:'' }]);
  const [aiExpLoading,setAiExpLoading] = useState({}); // { [rowIndex]: boolean } - AI achievements draft in flight per row
  const [educationDraft,setEducationDraft] = useState([{ degree:'', field:'', institution:'', graduation_year:'' }]);
  const [savingExperience,setSavingExperience] = useState(false);
  const [savingEducation,setSavingEducation]   = useState(false);
  // Dedicated save feedback per section - the shared `profileSaved` state
  // only ever changed the Profile tab's OWN button label, so saving
  // Experience/Education showed no success or error message anywhere near
  // their own buttons at all (Education's handler also swallowed real
  // errors silently and claimed success regardless of what happened).
  const [experienceSaved,setExperienceSaved] = useState(false);
  const [experienceError,setExperienceError] = useState('');
  const [educationSaved,setEducationSaved]   = useState(false);
  const [educationError,setEducationError]   = useState('');

  // ESC key closes any open modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setShowUpgrade(false);
      setShowPwModal(false);
      setJobModal(null);
      setCvChoice(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [notifToggles,setNotifToggles]     = useState({emailAlerts:true,weeklyDigest:true,jobAlert:true,referralAlerts:true});
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy,       setPushBusy]       = useState(false);
  const [pushError,      setPushError]      = useState('');

  useEffect(() => {
    if (!isPushSupported()) return;
    navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => setPushSubscribed(!!sub))
      .catch(() => {});
  }, []);

  const togglePush = async () => {
    setPushError('');
    // Once the browser itself has blocked notifications, requestPermission()
    // won't show a prompt again - it just silently resolves to 'denied',
    // which read as a confusing generic error. Catch it here instead and
    // point the user at the fix (their browser's own site settings) rather
    // than attempting a request that can only fail.
    if (!pushSubscribed && getPushPermission()==='denied') {
      setPushError('Notifications are blocked for this site in your browser settings. Enable them there, then try again.');
      return;
    }
    setPushBusy(true);
    const token = localStorage.getItem('vr-token');
    try {
      if (pushSubscribed) {
        await disablePushNotifications(token);
        setPushSubscribed(false);
      } else {
        await enablePushNotifications(token);
        setPushSubscribed(true);
      }
    } catch (e) {
      setPushError(e.message || 'Could not update push notification settings');
    } finally {
      setPushBusy(false);
    }
  };
  const [alertFreq,    setAlertFreq]       = useState('daily');
  const [alertSaving,  setAlertSaving]     = useState(false);
  const [alertSaved,   setAlertSaved]      = useState(false);
  const [alertError,   setAlertError]      = useState('');
  const [profileDropdown,setProfileDropdown] = useState(false);


  const t = themes[resolved];
  const unreadCount = notifications.filter(n => n.unread).length;

  // Handle ?applyJob= URL param - opens job detail modal when redirected from landing page
  useEffect(() => {
    const params  = new URLSearchParams(location.search);
    const applyId = params.get('applyJob');
    if (!applyId) return;

    // Try to find in already-loaded jobs
    const found = jobs.find(j => String(j.id) === String(applyId));
    if (found) {
      setJobModal(found);
      setCvChoice(null);
      setActiveNav('jobs');
      return;
    }

    // sessionStorage pending job (came from the public teaser/share page) is
    // deliberately stripped - title/category/description only, no company or
    // apply_link (the teaser must never show those before signup). Use it only
    // as an instant preview while the real record loads from the API below -
    // never as the modal's final data, or Apply/company end up permanently
    // blank for anyone who arrives via that flow.
    const raw = sessionStorage.getItem('vr-pending-job');
    if (raw) {
      try {
        const pending = JSON.parse(raw);
        if (String(pending.id) === String(applyId)) {
          setJobModal(pending);
          setCvChoice(null);
          setActiveNav('jobs');
        }
      } catch(e) {}
    }

    // Fetch from API as fallback
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const res   = await fetch(`${API}/api/jobs/${applyId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const d = await res.json();
          const job = d.job || d;
          setJobModal(job);
          setCvChoice(null);
          setActiveNav('jobs');
        }
      } catch(e) {}
    })();
  }, [location.search, jobs]);

  const markAllRead = async () => {
    const previous = notifications;
    setNotifications(prev => prev.map(n => ({...n,unread:false})));
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/notifications/read-all`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) setNotifications(previous);
    } catch {
      setNotifications(previous);
    }
  };
  // Refresh saved jobs from API - called after save/unsave
  const refreshSavedJobs = async () => {
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/jobs/saved`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      let savedList = (data.jobs || []).filter(j => j && (j.id || j.job_id));

      // If join returned empty but we have job_ids, the Supabase FK join may not be configured.
      // Fall back: use job_ids from saved_jobs and cross-reference with loaded jobs array.
      if (savedList.length === 0 && (data.job_ids || data.saved || data.total > 0)) {
        const ids = (data.job_ids || []).map(String);
        savedList = jobs.filter(j => ids.includes(String(j.id || j.job_id)));
      }

      setSavedJobsData(savedList);
      setSavedJobs(savedList.map(j => String(j.id || j.job_id)).filter(Boolean));
      setDashStats(prev => ({ ...prev, savedCount: savedList.length }));
    } catch(e) { console.error('refreshSavedJobs:', e.message); }
  };

  // Real save/unsave wired to backend
  const toggleSave = async (id) => {
    if (savingId === id) return; // prevent double-click
    const alreadySaved = savedJobs.includes(String(id));
    // Optimistic update
    setSavedJobs(prev => alreadySaved ? prev.filter(x=>x!==String(id)) : [...prev, String(id)]);
    setSavingId(id);
    try {
      const token = localStorage.getItem('vr-token');
      await fetch(`${API}/api/jobs/save/${id}`, {
        method: alreadySaved ? 'DELETE' : 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      // Always re-fetch from API after save/unsave so state matches DB exactly
      await refreshSavedJobs();
    } catch(e) {
      // Revert optimistic update on failure
      setSavedJobs(prev => alreadySaved ? [...prev, String(id)] : prev.filter(x=>x!==String(id)));
      console.error('toggleSave error:', e.message);
    } finally {
      setSavingId(null);
    }
  };

  // Fetch user's submitted applications - powers the "Applied" badge on job
  // cards and the full My Applications list/status tracker.
  const fetchApplications = useCallback(async () => {
    setApplicationsLoading(true);
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/api/applications`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const apps = data.applications || data || [];
        setApplications(apps);
        setAppliedJobIds(apps.map(a => a.job_id || a.jobId || a.id).filter(Boolean));
      }
    } catch(e) { console.error('Applications fetch:', e.message); }
    finally { setApplicationsLoading(false); }
  }, []);

  useEffect(() => { fetchApplications(); }, [fetchApplications]);

  const handleUpgrade = plan => {
    setUpgradeTarget(plan);
    setUpgradeStep(1);
    setShowUpgrade(true);
    setUpgradeSuccess(false);
    setCouponCode('');
    setCouponApplied(null);
    setCouponError('');
    setUpgradeBillingPeriod('monthly');
  };

  const applyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponApplying(true);
    setCouponError('');
    setCouponApplied(null);
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/validate-coupon`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ coupon_code: couponCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Invalid coupon code');
      setCouponApplied({ code: couponCode.trim(), discount: data.discount, label: data.label });
    } catch (err) {
      setCouponError(err.message || 'Coupon not found or expired');
    } finally {
      setCouponApplying(false);
    }
  };

  const removeCoupon = () => {
    setCouponApplied(null);
    setCouponCode('');
    setCouponError('');
  };

  // Downgrades never charge - they just record intent. The current
  // already-paid plan and its expiry are left completely untouched.
  const scheduleDowngrade = async () => {
    if (!upgradeTarget) return;
    setUpgradeStep(2);
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/schedule-downgrade`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({ plan: upgradeTarget.key || upgradeTarget.name?.toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not schedule downgrade');
      setProfile(p => p ? { ...p, pending_plan: upgradeTarget.key || upgradeTarget.name?.toLowerCase() } : p);
      setUpgradeSuccess(true);
      setUpgradeStep(3);
    } catch (err) {
      console.error('[scheduleDowngrade]', err.message);
      setUpgradeStep(1);
      alert(err.message || 'Could not schedule downgrade. Please try again.');
    }
  };

  const cancelScheduledDowngrade = async () => {
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/cancel-scheduled-downgrade`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not cancel scheduled downgrade');
      setProfile(p => p ? { ...p, pending_plan: null } : p);
    } catch (err) {
      alert(err.message || 'Could not cancel scheduled downgrade');
    }
  };

  const payWithWallet = async () => {
    if (!upgradeTarget) return;
    setUpgradeStep(2);
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/wallet-subscribe`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body:    JSON.stringify({
          plan:           upgradeTarget.key || upgradeTarget.name?.toLowerCase(),
          billing_period: upgradeBillingPeriod,
          coupon_code:    couponApplied?.code || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Wallet payment failed');
      // data.pt is a signed token same as verifyInline
      window.location.href = `/dashboard?pt=${data.pt}`;
    } catch (err) {
      console.error('[payWithWallet]', err.message);
      setUpgradeStep(1);
      alert(err.message || 'Could not process wallet payment. Please try again.');
    }
  };

  // Polls our own backend (which verifies with Flutterwave) until the bank
  // transfer clears, then redirects, same completion path as before, just
  // without ever handing off to Flutterwave's own checkout UI.
  const pollBankTransferStatus = (txRef) => {
    if (bankTransferPollRef.current) clearInterval(bankTransferPollRef.current);
    bankTransferPollRef.current = setInterval(async () => {
      try {
        const token = localStorage.getItem('vr-token');
        const res = await fetch(`${API}/api/payment/bank-transfer/status?tx_ref=${encodeURIComponent(txRef)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (data.status === 'successful') {
          clearInterval(bankTransferPollRef.current);
          showPaymentSuccess({
            plan: data.plan || upgradeTarget?.name || upgradeTarget?.key,
            amount: bankTransferDetails?.transfer_amount || bankTransferDetails?.amount,
            expires: data.expires,
          });
        } else if (data.status === 'failed') {
          clearInterval(bankTransferPollRef.current);
          setBankTransferError('This transfer failed or expired. Please try again.');
        }
      } catch (e) { /* keep polling, a transient network error shouldn't stop it */ }
    }, 4000);
  };

  // Shows a brief "Payment Received" confirmation instead of silently
  // dropping the user on the dashboard, standard practice after any real
  // payment, then moves on to the dashboard once they're ready (or after
  // a short auto-advance as a fallback).
  const showPaymentSuccess = (info) => {
    setPaymentSuccessInfo(info);
    setShowUpgrade(true);
    setUpgradeStep(5);
    if (successRedirectRef.current) clearTimeout(successRedirectRef.current);
    // Carrying the plan we already know here (the one just purchased) lets
    // the dashboard's post-redirect toast show it immediately instead of
    // waiting on a fresh profile fetch first - avoids a visible
    // generic-message-then-update flash on every single payment.
    const dest = `/dashboard?pt=${info?.pt || 'ok'}${info?.plan ? `&plan=${encodeURIComponent(info.plan)}` : ''}`;
    successRedirectRef.current = setTimeout(() => { window.location.href = dest; }, 6000);
  };

  useEffect(() => () => {
    if (bankTransferPollRef.current) clearInterval(bankTransferPollRef.current);
    if (successRedirectRef.current) clearTimeout(successRedirectRef.current);
  }, []);

  const copyAccountNumber = () => {
    const num = bankTransferDetails?.account_number;
    if (!num) return;
    const done = () => { setAccountCopied(true); setTimeout(() => setAccountCopied(false), 2000); };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(num).then(done).catch(() => fallbackCopy(num, done));
    } else {
      fallbackCopy(num, done);
    }
  };
  const fallbackCopy = (text, done) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) { /* clipboard unavailable, nothing more we can do */ }
  };

  // Ticks the "expires in mm:ss" countdown while the account details are on screen
  useEffect(() => {
    if (upgradeStep !== 4 || !bankTransferDetails?.expires_at) { setTransferCountdown(''); return; }
    const expiresAt = new Date(bankTransferDetails.expires_at.replace(' ', 'T')).getTime();
    const tick = () => {
      const diff = expiresAt - Date.now();
      if (diff <= 0) { setTransferCountdown('expired'); return; }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setTransferCountdown(`${mins}:${String(secs).padStart(2,'0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [upgradeStep, bankTransferDetails]);

  useEffect(() => {
    if (transferCountdown === 'expired' && upgradeStep === 4 && !bankTransferError) {
      if (bankTransferPollRef.current) clearInterval(bankTransferPollRef.current);
      setBankTransferError('This account has expired. Please try again.');
    }
  }, [transferCountdown, upgradeStep, bankTransferError]);

  const confirmUpgrade = async () => {
    if (!upgradeTarget) return;
    setUpgradeStep(2);
    setBankTransferError('');
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/bank-transfer/initialize`, {
        method:  'POST',
        headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}` },
        body:    JSON.stringify({
          plan:           upgradeTarget.key || upgradeTarget.name?.toLowerCase(),
          billing_period: upgradeBillingPeriod,
          coupon_code:    couponApplied?.code || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not generate a bank transfer account');

      setBankTransferDetails(data);
      setUpgradeStep(4);
      pollBankTransferStatus(data.txRef);
    } catch (err) {
      console.error('[confirmUpgrade] Error, falling back to Flutterwave hosted checkout:', err.message);
      fallbackToHostedCheckout();
    }
  };

  // Falls back to Flutterwave's own hosted checkout (the inline widget, same
  // one used before this custom flow existed) if the direct bank-transfer
  // charge API is unavailable for any reason, so a Flutterwave-side outage
  // never fully blocks checkout.
  const fallbackToHostedCheckout = async () => {
    if (!upgradeTarget) return;
    try {
      const token = localStorage.getItem('vr-token');
      const res   = await fetch(`${API}/api/payment/initialize`, {
        method:  'POST',
        headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}` },
        body:    JSON.stringify({
          plan:           upgradeTarget.key || upgradeTarget.name?.toLowerCase(),
          billing_period: upgradeBillingPeriod,
          coupon_code:    couponApplied?.code || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Payment initialization failed');

      if (window.FlutterwaveCheckout) {
        setShowUpgrade(false);
        window.FlutterwaveCheckout({
          public_key:      process.env.REACT_APP_FLW_PUBLIC_KEY,
          tx_ref:          data.txRef,
          amount:          data.amount,
          currency:        'NGN',
          payment_options: 'banktransfer',
          customer: {
            email: profile?.email || '',
            name:  localStorage.getItem('vr-fullname') || profile?.name || '',
          },
          customizations: {
            title:       'VipRemota',
            description: `${upgradeTarget.name} Plan Subscription, Powered by Vipline Technologies Limited`,
            logo:        'https://omdbbgdpysaqqkipgomb.supabase.co/storage/v1/object/public/brand-assets/vipline_tech_icon.png',
          },
          callback: async (response) => {
            if (response.status === 'successful' || response.status === 'completed') {
              try {
                const token2 = localStorage.getItem('vr-token');
                const vRes   = await fetch(`${API}/api/payment/verify-inline`, {
                  method:  'POST',
                  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token2}` },
                  body:    JSON.stringify({ transaction_id: response.transaction_id, tx_ref: data.txRef }),
                });
                const vData = await vRes.json();
                showPaymentSuccess({ plan: vData.plan || upgradeTarget?.name, amount: data.amount, expires: vData.expires, pt: vData.pt });
              } catch (e) {
                console.error('[fallback payment callback] verify error:', e.message);
                showPaymentSuccess({ plan: upgradeTarget?.name, amount: data.amount });
              }
            } else {
              window.location.href = `/dashboard?pf=1`;
            }
          },
          onclose: () => {
            setUpgradeStep(1);
            setShowUpgrade(true);
          },
        });
      } else {
        window.location.href = data.paymentLink;
      }
    } catch (err) {
      console.error('[fallbackToHostedCheckout] Error:', err.message);
      setUpgradeStep(1);
      alert(`Payment error: ${err.message}`);
    }
  };

  const card = {
    background:t.bgCard, border:`1px solid ${t.border}`,
    borderRadius:'16px', padding:'24px', boxShadow:t.cardShadow,
  };
  const sectionLabel = {
    fontSize:'11px',fontWeight:700,letterSpacing:'2px',
    textTransform:'uppercase',color:t.textFaint,
    marginBottom:'16px',display:'block',
  };

  const today = new Date().toLocaleDateString('en-NG',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const nextBillingDate = new Date();
  nextBillingDate.setMonth(nextBillingDate.getMonth()+1);
  const nextBillingStr = nextBillingDate.toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'});

  const JobCard = ({job}) => {
    const jobId     = job.id || job.job_id;
    const company   = job.company || job.company_name || '?';
    const jobType   = normalizeEmploymentType(job.employment_type);
    const postedRaw = job.posted_date || job.date_posted;
    const posted    = job.posted || (postedRaw ? new Date(postedRaw).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : '');
    const tags      = job.tags || job.skills || (job.job_required_skills ? job.job_required_skills.slice(0,3) : []);
    const matchPct  = job.match || job.match_score || null;
    const isSaved   = savedJobs.includes(String(jobId));
    const isApplied = appliedJobIds.includes(jobId);
    const isSaving  = savingId === jobId;

    const buildJobDesc = () => {
      const parts = [];
      parts.push('Position: ' + job.title);
      parts.push('Company: ' + company);
      if (jobType) parts.push('Type: ' + jobType);
      if (tags.length) parts.push('Required Skills: ' + tags.join(', '));
      if (job.description || job.job_description) parts.push('\nJob Description:\n' + (job.description || job.job_description));
      if (job.responsibilities) parts.push('\nResponsibilities:\n' + job.responsibilities);
      if (job.qualifications || job.job_required_experience) parts.push('\nQualifications:\n' + (job.qualifications || job.job_required_experience));
      return parts.join('\n');
    };

    const handleGenerateCV = () => {
      setSelectedJob({ ...job, prefillDescription: buildJobDesc() });
      setActiveNav('cv');
    };

    return (
      <div className="dash-job-card" style={{position:'relative'}}>
        {/* Applied ribbon */}
        {isApplied && (
          <div style={{
            position:'absolute',top:0,right:0,
            background:`linear-gradient(135deg,${t.success},#16A34A)`,
            color:'#fff',fontSize:'11px',fontWeight:800,
            padding:'4px 12px',borderRadius:'0 14px 0 10px',
            letterSpacing:'0.5px',textTransform:'uppercase',
          }}>✓ Applied</div>
        )}

        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'12px'}}>
          <div style={{
            width:'42px',height:'42px',borderRadius:'10px',
            background:`${t.accent}20`,display:'flex',alignItems:'center',
            justifyContent:'center',fontWeight:800,fontSize:'16px',color:t.accent,
          }}>{company[0].toUpperCase()}</div>
          <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
            {matchPct && (
              <span title="Based on your listed skills vs. this job's tags - your CV Builder shows a deeper, more precise ATS match once you generate for a specific job." style={{
                background:`${t.success}15`,color:t.success,
                fontSize:'11px',fontWeight:700,padding:'3px 8px',borderRadius:'20px',
              }}>{matchPct}% skill match</span>
            )}
            {/* Save / Bookmark button */}
            <button
              onClick={()=>toggleSave(jobId)}
              disabled={isSaving}
              title={isSaved ? 'Remove from saved' : 'Save job'}
              style={{
                background: isSaved ? `${t.gold}20` : t.bgSecondary,
                border: `1px solid ${isSaved ? t.gold : t.border}`,
                borderRadius:'8px',
                cursor: isSaving ? 'wait' : 'pointer',
                fontSize:'15px',
                padding:'11px 12px',minHeight:'40px',boxSizing:'border-box',
                color: isSaved ? t.gold : t.textMuted,
                transition:'all 0.2s',
                opacity: isSaving ? 0.5 : 1,
                display:'flex',alignItems:'center',gap:4,
              }}>
              {isSaving ? (
                <span style={{fontSize:13}}>⏳</span>
              ) : isSaved ? (
                <>🔖 <span style={{fontSize:11,fontWeight:700,color:t.gold}}>Saved</span></>
              ) : (
                <>🔖 <span style={{fontSize:11,fontWeight:600,color:t.textMuted}}>Save</span></>
              )}
            </button>
          </div>
        </div>

        <h3 style={{fontSize:'15px',fontWeight:700,color:t.text,marginBottom:'4px',paddingRight:isApplied?'60px':0}}>{job.title}</h3>
        <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'8px',display:'flex',alignItems:'center',gap:5}}>
          {job.is_gated ? (<><span>🔒</span><span style={{filter:'blur(4px)',userSelect:'none'}}>Confidential Employer</span></>) : company} · {jobType}{posted ? ` · ${posted}` : ''}
        </p>
        {tags.length > 0 && (
          <div style={{display:'flex',flexWrap:'wrap',gap:'6px',marginBottom:'16px'}}>
            {tags.slice(0,4).map((tag,i)=>(
              <span key={i} style={{
                background:`${t.accent}15`,color:t.accent,
                fontSize:'11px',fontWeight:600,padding:'4px 10px',borderRadius:'20px',
              }}>{tag}</span>
            ))}
          </div>
        )}

        <div style={{display:'flex',gap:'8px'}}>
          {isApplied ? (
            <button
              disabled
              style={{
                flex:1,fontSize:'13px',padding:'9px 12px',
                background:`${t.success}15`,color:t.success,
                border:`1px solid ${t.success}40`,borderRadius:'10px',
                fontWeight:700,cursor:'default',fontFamily:'inherit',
              }}>
              ✓ Applied
            </button>
          ) : (
            <button
              onClick={()=>{ setJobModal(job); setCvChoice(null); }}
              className="dash-btn-primary"
              style={{flex:1,fontSize:'13px',padding:'9px 12px'}}>
              📋 View & Apply
            </button>
          )}
          <button onClick={job.is_gated ? ()=>setShowUpgradeGate(true) : handleGenerateCV} className="dash-btn-outline" style={{fontSize:'13px',padding:'9px 12px'}}>
            {job.is_gated ? '🔒 CV' : '📄 CV'}
          </button>
        </div>
      </div>
    );
  };

  const pwStrength = (()=>{
    const pw = pwForm.newPw;
    if (!pw) return {label:'',color:'transparent',width:'0%',tip:'Enter a new password'};
    let s=0;
    if(pw.length>=8)  s++;
    if(pw.length>=12) s++;
    if(/[A-Z]/.test(pw)) s++;
    if(/[0-9]/.test(pw)) s++;
    if(/[^A-Za-z0-9]/.test(pw)) s++;
    if(s<=1) return {label:'Weak',        color:'#EF4444',width:'20%', tip:'Too short or too simple'};
    if(s<=2) return {label:'Fair',        color:'#F97316',width:'40%', tip:'Add uppercase letters or numbers'};
    if(s<=3) return {label:'Good',        color:'#F59E0B',width:'65%', tip:'Add a symbol to make it stronger'};
    if(s<=4) return {label:'Strong',      color:'#22C55E',width:'85%', tip:'Almost perfect!'};
    return           {label:'Very Strong',color:'#16A34A',width:'100%',tip:'Excellent password!'};
  })();

  return (
    <div style={{
      minHeight:'100vh',background:t.bg,color:t.text,
      fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif",
      transition:'background 0.3s,color 0.3s',display:'flex',flexDirection:'column',
    }}>
      {/* Payment status toast - floats above whatever tab the user lands on
          after paying, instead of forcing them onto the Subscription tab
          just to see a confirmation. Auto-dismisses (see the useEffect that
          sets paymentStatus), and the user is free to keep using the app
          immediately rather than being parked on a settings screen. */}
      {paymentStatus && (
        <div style={{
          position:'fixed', top:20, right:20, zIndex:9999, maxWidth:380,
          background: paymentStatus==='success' ? t.bgCard : t.bgCard,
          border:`1px solid ${paymentStatus==='success' ? t.success : t.danger}40`,
          borderRadius:14, padding:'16px 18px', boxShadow:'0 12px 32px rgba(0,0,0,0.25)',
          display:'flex', alignItems:'flex-start', gap:12,
          animation:'dash-toast-in 0.3s ease-out',
        }}>
          <span style={{fontSize:22}}>{paymentStatus==='success' ? '🎉' : '❌'}</span>
          <div style={{flex:1}}>
            <p style={{fontSize:14,fontWeight:700,color:paymentStatus==='success'?t.success:t.danger,marginBottom:3}}>
              {paymentStatus==='success' ? 'Payment Successful!' : 'Payment Failed'}
            </p>
            <p style={{fontSize:13,color:t.textMuted,lineHeight:1.4}}>
              {paymentStatus==='success'
                ? `Your ${paidPlanName ? (siteSettings?.plans_json?.[paidPlanName]?.name || paidPlanName.charAt(0).toUpperCase()+paidPlanName.slice(1)) : 'new'} plan is now active. Welcome aboard!`
                : 'Your payment could not be processed. Please try again or contact support.'}
            </p>
            {paymentStatus==='success' && (
              <button onClick={()=>{setActiveNav('subscription');setPaymentStatus(null);}} style={{
                marginTop:8, background:'none', border:'none', padding:0, cursor:'pointer',
                fontSize:12, fontWeight:600, color:t.accent, fontFamily:'inherit',
              }}>View Subscription →</button>
            )}
          </div>
          <button onClick={()=>setPaymentStatus(null)} style={{
            background:'none', border:'none', cursor:'pointer', color:t.textFaint,
            fontSize:16, lineHeight:1, padding:0,
          }}>✕</button>
        </div>
      )}
      <style>{`
        @keyframes dash-toast-in{from{opacity:0;transform:translateY(-8px);}to{opacity:1;transform:translateY(0);}}
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        .dash-sidebar-link{
          display:flex;align-items:center;gap:12px;padding:11px 16px;
          border-radius:10px;cursor:pointer;transition:all 0.2s;
          border:none;background:none;width:100%;text-align:left;
          font-family:inherit;font-size:14px;font-weight:500;color:${t.textMuted};
          text-decoration:none;
        }
        .dash-sidebar-link:hover{background:${t.bgCardHover};color:${t.text};}
        .dash-sidebar-link.active{background:${t.accent}18;color:${t.accent};font-weight:600;}
        .dash-stat-card{
          background:${t.bgCard};border:1px solid ${t.border};
          border-radius:14px;padding:20px;transition:all 0.2s;box-shadow:${t.cardShadow};
        }
        .dash-stat-card:hover{border-color:${t.borderHover};transform:translateY(-2px);}
        .dash-stat-card:focus-visible{outline:2px solid ${t.accent};outline-offset:2px;}
        .dash-stat-arrow{opacity:0;transition:opacity 0.15s;}
        .dash-stat-card:hover .dash-stat-arrow,.dash-stat-card:focus-visible .dash-stat-arrow{opacity:1;}
        @media (hover:none){.dash-stat-arrow{opacity:0.5;}}
        .dash-job-card{
          background:${t.bgCard};border:1px solid ${t.border};
          border-radius:14px;padding:20px;transition:all 0.2s;box-shadow:${t.cardShadow};
        }
        .dash-job-card:hover{border-color:${t.borderHover};transform:translateY(-2px);}
        .dash-btn-primary{
          background:${t.accent};color:#fff;border:none;border-radius:10px;
          padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer;
          transition:all 0.2s;font-family:inherit;
        }
        .dash-btn-primary:hover{background:${t.accentHover};transform:translateY(-1px);}
        .dash-btn-outline{
          background:transparent;color:${t.textMuted};border:1px solid ${t.border};
          border-radius:10px;padding:10px 20px;font-size:14px;font-weight:600;
          cursor:pointer;transition:all 0.2s;font-family:inherit;
        }
        .dash-btn-outline:hover{border-color:${t.accent};color:${t.accent};}
        /* Settings sub-tab bar - scrolls horizontally rather than wrapping
           or clipping, with a fade on each edge so a mobile screen doesn't
           read as "the tabs just stop here" when there are more off-screen. */
        .dash-settings-tabbar-wrap{position:relative;margin-bottom:24px;}
        .dash-settings-tabbar{
          display:flex;gap:6px;overflow-x:auto;scroll-behavior:smooth;
          scrollbar-width:none;-ms-overflow-style:none;-webkit-overflow-scrolling:touch;
          padding:2px 2px 6px;
        }
        .dash-settings-tabbar::-webkit-scrollbar{display:none;}
        .dash-settings-tabbar-wrap::before,.dash-settings-tabbar-wrap::after{
          content:'';position:absolute;top:0;bottom:6px;width:28px;pointer-events:none;
          z-index:1;transition:opacity 0.2s;
        }
        .dash-settings-tabbar-wrap::before{left:0;background:linear-gradient(90deg,${t.bg},transparent);}
        .dash-settings-tabbar-wrap::after{right:0;background:linear-gradient(270deg,${t.bg},transparent);}
        .dash-settings-tab{
          display:flex;align-items:center;gap:7px;padding:9px 18px;
          border-radius:24px;cursor:pointer;font-family:inherit;
          font-size:13px;font-weight:600;white-space:nowrap;flex-shrink:0;
          transition:all 0.15s;scroll-snap-align:start;
        }
        ::-webkit-scrollbar{width:4px;}
        .vr-job-desc{font-size:14px;color:${t.textMuted};line-height:1.85;}
        .vr-job-desc h1,.vr-job-desc h2,.vr-job-desc h3,.vr-job-desc h4{color:${t.text};font-weight:700;margin:20px 0 8px;font-size:15px;}
        .vr-job-desc p{margin-bottom:12px;color:${t.textMuted};}
        .vr-job-desc ul,.vr-job-desc ol{padding-left:20px;margin-bottom:12px;}
        .vr-job-desc li{margin-bottom:6px;color:${t.textMuted};}
        .vr-job-desc strong,.vr-job-desc b{color:${t.text};font-weight:700;}
        .vr-job-desc a{color:${t.accent};text-decoration:none;}
        .vr-job-desc br{display:block;margin:4px 0;}
        .vr-job-desc div{margin-bottom:8px;}
        @keyframes pulse{0%,100%{opacity:1;}50%{opacity:0.4;}}
        @keyframes spin{to{transform:rotate(360deg);}}
        .notif-unread-dot{animation:pulse 2s infinite;}
        ::-webkit-scrollbar-track{background:${t.bg};}
        ::-webkit-scrollbar-thumb{background:${t.border};border-radius:4px;}
        @media(max-width:768px){
          .dash-sidebar{display:none!important;}
          .dash-bottom-nav{display:flex!important;}
          .dash-main-content{padding-bottom:78px!important;}
          /* The global WhatsApp bubble (App.js) is fixed bottom:20/right:20
             sitewide - directly under the new bottom nav's "More" button on
             these dashboards specifically, so it's lifted clear of the bar
             only while one of these pages is mounted. */
          .vr-whatsapp-btn{bottom:88px!important;}
          .dash-charts-grid{grid-template-columns:1fr!important;}
          .dash-piecard-row{flex-direction:column!important;align-items:stretch!important;}
          .dash-piecard-row>div:first-child{margin:0 auto;}
          .dash-stats-grid{grid-template-columns:repeat(2,1fr)!important;}
          .dash-jobs-grid{grid-template-columns:1fr!important;}
          .dash-two-col{grid-template-columns:1fr!important;}
          .dash-three-col{grid-template-columns:1fr!important;}
          .dash-upgrade-card{padding:32px 18px!important;}
          .dash-cal-preview{padding:10px!important;}
          .dash-cal-preview .dash-cal-day-num{font-size:9px!important;}
          .dash-testimonial-avatar{width:36px!important;height:36px!important;font-size:14px!important;}
          .dash-profile-name{display:none!important;}
          .dash-profile-dropdown{right:-8px!important;width:calc(100vw - 32px)!important;max-width:260px!important;}
          /* On a dual-role account, the header packs in the mobile menu
             button, logo, "Switch to Influencer" button, theme toggle,
             notification bell and profile avatar all at once - at the
             desktop padding/gap values that's too many controls for a
             narrow phone's width, pushing the bell/profile off past the
             right edge. Tightening the header's own side padding and the
             gap between its controls (not any individual control's own
             size) buys back exactly the room needed without cramming
             anything together. */
          .dash-header{padding:0 12px!important;gap:8px!important;}
          .dash-header-right{gap:6px!important;}
          .dash-theme-toggle{padding:8px 10px!important;}
          .dash-settings-tab{padding:8px 14px!important;font-size:12.5px!important;}
        }
        @media(max-width:400px){
          .dash-header{padding:0 8px!important;gap:6px!important;}
          .dash-header-right{gap:4px!important;}
          .dash-theme-toggle{padding:7px 9px!important;}
          .dash-settings-tab{padding:7px 12px!important;font-size:12px!important;gap:5px!important;}
          .dash-settings-tab span{font-size:13px!important;}
          .dash-bnav-btn{padding-left:0!important;padding-right:0!important;}
          .dash-bnav-icon{font-size:16px!important;width:30px!important;height:24px!important;}
          .dash-bnav-label{font-size:9.5px!important;}
        }
      `}</style>

      {/* ── TOP NAVBAR ── */}
      <header className="dash-header" style={{
        position:'fixed',top:0,left:0,right:0,zIndex:100,height:'64px',
        background:t.navBg,backdropFilter:'blur(16px)',
        borderBottom:`1px solid ${t.border}`,
        display:'flex',alignItems:'center',padding:'0 24px',gap:'16px',
      }}>
        <div style={{flexShrink:0}}>
          <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} height={28} mobileHeight={22} />
        </div>

        {isDualRole && (
          <button onClick={()=>navigate('/influencer-dashboard')} title="Switch to Influencer Mode"
            style={{display:'flex',alignItems:'center',justifyContent:'center',width:'36px',height:'36px',background:'rgba(245,158,11,0.08)',border:'1px solid rgba(245,158,11,0.3)',borderRadius:'8px',cursor:'pointer',fontSize:'18px',flexShrink:0,transition:'all 0.2s'}}
            onMouseEnter={e=>{e.currentTarget.style.background='rgba(245,158,11,0.18)';e.currentTarget.style.borderColor='rgba(245,158,11,0.6)';prefetchInfluencerMode();}}
            onMouseLeave={e=>{e.currentTarget.style.background='rgba(245,158,11,0.08)';e.currentTarget.style.borderColor='rgba(245,158,11,0.3)';}}>
            📣
          </button>
        )}

        

        <div className="dash-header-right" style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:'12px'}}>
          <button onClick={toggle} className="dash-theme-toggle" style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>

          <NotificationCenter
            notifications={notifications}
            unreadCount={unreadCount}
            token={localStorage.getItem('vr-token')}
            notificationsBase={`${API}/api/notifications`}
            t={t}
            accentColor={t.accent}
            onNotificationsChange={setNotifications}
          />

          {/* ── PROFILE DROPDOWN ── */}
          <div style={{position:'relative'}}>
            <button
              onClick={()=>{ setProfileDropdown(o=>!o); }}
              style={{
                display:'flex',alignItems:'center',gap:'10px',cursor:'pointer',
                background:'none',border:'none',fontFamily:'inherit',padding:'4px 8px 4px 4px',
                borderRadius:'12px',transition:'background 0.2s',
              }}
              onMouseEnter={e=>e.currentTarget.style.background=t.bgCardHover}
              onMouseLeave={e=>e.currentTarget.style.background='none'}
            >
              <div style={{
                width:'36px',height:'36px',borderRadius:'50%',
                background:`linear-gradient(135deg,${t.accent},#7C3AED)`,
                display:'flex',alignItems:'center',justifyContent:'center',
                fontWeight:700,fontSize:'14px',color:'#fff',flexShrink:0,
              }}>{(localStorage.getItem('vr-fullname')||'U')[0].toUpperCase()}</div>
              <div className="dash-profile-name" style={{display:'flex',flexDirection:'column',textAlign:'left'}}>
                <span style={{fontSize:'13px',fontWeight:700,color:t.text,lineHeight:1}}>
                  {localStorage.getItem('vr-fullname')||profile?.name||'User'}
                </span>
                <span style={{
                  fontSize:'11px',fontWeight:700,marginTop:'2px',
                  padding:'2px 8px',borderRadius:'20px',display:'inline-block',
                  ...(()=>{
                    const p = getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires);
                    if(p==='elite') return {color:'#92400E',background:'#FEF3C7',border:'1px solid #F59E0B'};
                    if(p==='pro')   return {color:'#1D4ED8',background:'#DBEAFE',border:'1px solid #3B82F6'};
                    if(p==='basic') return {color:'#065F46',background:'#D1FAE5',border:'1px solid #10B981'};
                    if(p==='free')  return {color:t.textMuted,background:t.bgSecondary,border:`1px solid ${t.border}`};
                    return {color:t.accent,background:`${t.accent}18`,border:`1px solid ${t.accent}30`};
                  })(),
                }}>{profileLoading ? '···' : getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires).toUpperCase()}</span>
              </div>
              {/* Chevron */}
              <span style={{
                fontSize:'11px',color:t.textFaint,marginLeft:'2px',
                transform:profileDropdown?'rotate(180deg)':'rotate(0deg)',
                transition:'transform 0.2s',display:'inline-block',
              }}>▼</span>
            </button>

            {/* Dropdown Menu */}
            {profileDropdown&&(
              <>
                {/* Backdrop to close on outside click */}
                <div
                  onClick={()=>setProfileDropdown(false)}
                  style={{position:'fixed',inset:0,zIndex:198}}
                />
                <div className="dash-profile-dropdown" style={{
                  position:'absolute',top:'calc(100% + 8px)',right:0,
                  width:'220px',
                  background:t.bgCard,border:`1px solid ${t.border}`,
                  borderRadius:'16px',boxShadow:'0 16px 48px rgba(0,0,0,0.2)',
                  zIndex:199,overflow:'hidden',
                  animation:'fadeInDown 0.15s ease',
                }}>
                  <style>{`
                    @keyframes fadeInDown{
                      from{opacity:0;transform:translateY(-6px);}
                      to{opacity:1;transform:translateY(0);}
                    }
                  `}</style>

                  {/* User info header */}
                  <div style={{
                    padding:'16px',
                    borderBottom:`1px solid ${t.border}`,
                    background:t.bgSecondary,
                  }}>
                    <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                      <div style={{
                        width:'40px',height:'40px',borderRadius:'50%',flexShrink:0,
                        background:`linear-gradient(135deg,${t.accent},#7C3AED)`,
                        display:'flex',alignItems:'center',justifyContent:'center',
                        fontWeight:700,fontSize:'16px',color:'#fff',
                      }}>{(localStorage.getItem('vr-fullname')||'U')[0].toUpperCase()}</div>
                      <div>
                        <p style={{fontSize:'13px',fontWeight:700,color:t.text,marginBottom:'2px'}}>
                          {localStorage.getItem('vr-fullname')||'User'}
                        </p>
                        <span style={{
                          fontSize:'11px',fontWeight:700,
                          padding:'2px 8px',borderRadius:'20px',
                          ...(()=>{
                            const p = getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires);
                            if(p==='elite') return {color:'#92400E',background:'#FEF3C7'};
                            if(p==='pro')   return {color:'#1D4ED8',background:'#DBEAFE'};
                            if(p==='basic') return {color:'#065F46',background:'#D1FAE5'};
                            if(p==='free')  return {color:t.textMuted,background:t.bgSecondary};
                            return {color:t.accent,background:`${t.accent}18`};
                          })(),
                        }}>{profileLoading ? '···' : getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires).toUpperCase()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Menu items */}
                  <div style={{padding:'8px'}}>
                    {[
                      {icon:'👤', label:'My Profile',    action:()=>{ setSettingsTab('profile'); setActiveNav('settings'); setProfileDropdown(false); }},
                      {icon:'⚙️', label:'Settings',      action:()=>{ setActiveNav('settings');  setProfileDropdown(false); }},
                      {icon:'👑', label:'Subscription',  action:()=>{ setActiveNav('subscription'); setProfileDropdown(false); }},
                      {icon:'👥', label:'Referral & Wallet', action:()=>{ setActiveNav('referral'); setProfileDropdown(false); }},
                    ].map((item,i)=>(
                      <button key={i} onClick={item.action} style={{
                        width:'100%',display:'flex',alignItems:'center',gap:'10px',
                        padding:'10px 12px',borderRadius:'10px',cursor:'pointer',
                        background:'none',border:'none',fontFamily:'inherit',
                        fontSize:'13px',fontWeight:500,color:t.textMuted,
                        transition:'all 0.15s',textAlign:'left',
                      }}
                        onMouseEnter={e=>{e.currentTarget.style.background=t.bgCardHover;e.currentTarget.style.color=t.text;}}
                        onMouseLeave={e=>{e.currentTarget.style.background='none';e.currentTarget.style.color=t.textMuted;}}
                      >
                        <span style={{fontSize:'15px'}}>{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    ))}

                    {isDualRole&&(
                      <button onClick={()=>{navigate('/influencer-dashboard');setProfileDropdown(false);}} style={{
                        width:'100%',display:'flex',alignItems:'center',gap:'10px',
                        padding:'10px 12px',borderRadius:'10px',cursor:'pointer',
                        background:'none',border:'none',fontFamily:'inherit',
                        fontSize:'13px',fontWeight:500,color:t.gold,
                        transition:'all 0.15s',textAlign:'left',
                      }}
                        onMouseEnter={e=>{e.currentTarget.style.background=`${t.gold}12`;prefetchInfluencerMode();}}
                        onMouseLeave={e=>e.currentTarget.style.background='none'}
                      >
                        <span style={{fontSize:'15px'}}>📣</span>
                        <span>Influencer Mode</span>
                      </button>
                    )}

                    {/* Divider */}
                    <div style={{height:'1px',background:t.border,margin:'6px 0'}}/>

                    {/* Logout */}
                    <button
                      onClick={()=>performLogout()}
                      style={{
                        width:'100%',display:'flex',alignItems:'center',gap:'10px',
                        padding:'10px 12px',borderRadius:'10px',cursor:'pointer',
                        background:'none',border:'none',fontFamily:'inherit',
                        fontSize:'13px',fontWeight:600,color:t.danger,
                        transition:'all 0.15s',textAlign:'left',
                      }}
                      onMouseEnter={e=>e.currentTarget.style.background=`${t.danger}12`}
                      onMouseLeave={e=>e.currentTarget.style.background='none'}
                    >
                      <span style={{fontSize:'15px'}}>🚪</span>
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* ── MOBILE BOTTOM NAV ── replaces the old hamburger-triggered
          full-screen sidebar with a native-app-style bar: the 4 most-used
          destinations always visible, everything else one tap away behind
          "More". Desktop keeps the existing left sidebar untouched. */}
      {(() => {
        // Dashboard -> Job Matches -> CV Builder -> Subscription: the core
        // job-seeking loop plus upgrading kept one tap away at all times,
        // which matters since most traffic is mobile. "My Applications" is
        // check-back-later behavior, not a constant-tap action, so it lives
        // in More instead (full name there; this bar only ever needed the
        // shorter form and no longer even needs one, but the mechanism
        // stays available - see how each item.label is used below).
        const BOTTOM_NAV_PRIMARY = ['dashboard','jobs','cv','subscription'];
        // Full, correct short labels for the bottom nav - naively taking
        // the first word of the full label ("Job Matches" -> "Job", "My
        // Applications" -> "My", "CV Builder" -> "CV") read as broken/
        // truncated rather than intentional.
        // Priority-ordered - on a genuinely narrow screen (bottomNavSlots===3)
        // only the first 3 stay in the bar, the 4th falls back into More
        // rather than everything getting cramped.
        const visiblePrimaryIds = BOTTOM_NAV_PRIMARY.slice(0, bottomNavSlots);
        const primaryItems = visiblePrimaryIds.map(id=>NAV_ITEMS.find(n=>n.id===id)).filter(Boolean);
        const moreItems    = NAV_ITEMS.filter(n=>!visiblePrimaryIds.includes(n.id));
        const moreHasBadge = moreItems.some(n=> (n.id==='activity'?unreadCount:n.badge) > 0);

        return (
          <>
            <nav className="dash-bottom-nav" style={{
              display:'none', position:'fixed', left:0, right:0, bottom:0, zIndex:170,
              background:t.navBg, backdropFilter:'blur(16px)', borderTop:`1px solid ${t.border}`,
              paddingBottom:'env(safe-area-inset-bottom)',
            }}>
              {primaryItems.map(item=>{
                const dynamicBadge = item.id==='activity'?unreadCount:item.badge;
                const active = activeNav===item.id;
                return (
                  <button key={item.id} onClick={()=>{ setActiveNav(item.id); setMoreOpen(false); }}
                    className="dash-bnav-btn"
                    style={{
                      flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:'3px',
                      padding:'7px 2px 6px', background:'none', border:'none', cursor:'pointer',
                      fontFamily:'inherit', color:active?t.accent:t.textMuted, position:'relative', minWidth:0,
                    }}>
                    <span className="dash-bnav-icon" style={{
                      fontSize:'18px', lineHeight:1, width:'34px', height:'26px',
                      display:'flex', alignItems:'center', justifyContent:'center', borderRadius:'12px',
                      background:active?`${t.accent}18`:'transparent', transition:'background 0.2s',
                    }}>{item.icon}</span>
                    <span className="dash-bnav-label" style={{fontSize:'10.5px',fontWeight:active?700:500,lineHeight:1.2,textAlign:'center'}}>{item.label}</span>
                    {dynamicBadge>0&&(
                      <span style={{position:'absolute',top:1,right:'18%',background:t.danger,color:'#fff',fontSize:'9px',fontWeight:700,padding:'1px 5px',borderRadius:20,minWidth:'15px',textAlign:'center'}}>{dynamicBadge}</span>
                    )}
                  </button>
                );
              })}
              <button onClick={()=>setMoreOpen(true)} className="dash-bnav-btn" style={{
                flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:'3px',
                padding:'7px 2px 6px', background:'none', border:'none', cursor:'pointer',
                fontFamily:'inherit', color:moreOpen?t.accent:t.textMuted, position:'relative', minWidth:0,
              }}>
                <span className="dash-bnav-icon" style={{
                  fontSize:'18px', lineHeight:1, width:'34px', height:'26px',
                  display:'flex', alignItems:'center', justifyContent:'center', borderRadius:'12px',
                  background:moreOpen?`${t.accent}18`:'transparent', transition:'background 0.2s',
                }}>☰</span>
                <span className="dash-bnav-label" style={{fontSize:'10.5px',fontWeight:moreOpen?700:500,lineHeight:1.2,whiteSpace:'nowrap'}}>More</span>
                {moreHasBadge&&(
                  <span style={{position:'absolute',top:1,right:'18%',width:8,height:8,borderRadius:'50%',background:t.danger}}/>
                )}
              </button>
            </nav>

            {/* ── MORE SHEET ── */}
            {moreOpen&&(
              <div onClick={()=>setMoreOpen(false)} style={{
                position:'fixed',inset:0,zIndex:180,background:'rgba(0,0,0,0.5)',backdropFilter:'blur(4px)',
                display:'flex',alignItems:'flex-end',
              }}>
                <div onClick={e=>e.stopPropagation()} style={{
                  width:'100%', maxHeight:'75vh', overflowY:'auto', background:t.sidebar,
                  borderTopLeftRadius:'20px', borderTopRightRadius:'20px', padding:'10px 12px 20px',
                  paddingBottom:'calc(20px + env(safe-area-inset-bottom))',
                }}>
                  <div style={{width:'36px',height:'4px',borderRadius:'3px',background:t.border,margin:'4px auto 14px'}}/>
                  <span style={{...sectionLabel,paddingLeft:'8px'}}>MORE</span>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'10px',marginTop:'12px',marginBottom:'8px'}}>
                    {moreItems.map(item=>{
                      const dynamicBadge = item.id==='activity'?unreadCount:item.badge;
                      const active = activeNav===item.id;
                      return (
                        <button key={item.id} onClick={()=>{ setActiveNav(item.id); setMoreOpen(false); }}
                          style={{
                            display:'flex', flexDirection:'column', alignItems:'center', gap:'8px',
                            padding:'14px 6px', borderRadius:'14px', cursor:'pointer', fontFamily:'inherit',
                            border:`1px solid ${active?t.accent:t.border}`, background:active?`${t.accent}12`:t.bgCard,
                            position:'relative',
                          }}>
                          <span style={{fontSize:'22px',lineHeight:1}}>{item.icon}</span>
                          <span style={{fontSize:'11px',fontWeight:active?700:600,color:active?t.accent:t.text,textAlign:'center',lineHeight:1.3}}>{item.label}</span>
                          {dynamicBadge>0&&(
                            <span style={{position:'absolute',top:6,right:6,background:t.danger,color:'#fff',fontSize:'10px',fontWeight:700,padding:'1px 6px',borderRadius:'20px',minWidth:'17px',textAlign:'center'}}>{dynamicBadge}</span>
                          )}
                        </button>
                      );
                    })}
                    {isDualRole && (
                      <button onClick={()=>{ setMoreOpen(false); navigate('/influencer-dashboard'); }}
                        style={{
                          display:'flex', flexDirection:'column', alignItems:'center', gap:'8px',
                          padding:'14px 6px', borderRadius:'14px', cursor:'pointer', fontFamily:'inherit',
                          border:'1px solid rgba(245,158,11,0.35)', background:'rgba(245,158,11,0.08)',
                        }}>
                        <span style={{fontSize:'22px',lineHeight:1}}>📣</span>
                        <span style={{fontSize:'11px',fontWeight:700,color:t.gold,textAlign:'center',lineHeight:1.3}}>Influencer Mode</span>
                      </button>
                    )}
                    <button onClick={()=>performLogout()}
                      style={{
                        display:'flex', flexDirection:'column', alignItems:'center', gap:'8px',
                        padding:'14px 6px', borderRadius:'14px', cursor:'pointer', fontFamily:'inherit',
                        border:`1px solid ${t.danger}30`, background:`${t.danger}0D`,
                      }}>
                      <span style={{fontSize:'22px',lineHeight:1}}>🚪</span>
                      <span style={{fontSize:'11px',fontWeight:700,color:t.danger,textAlign:'center',lineHeight:1.3}}>Logout</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      <div style={{display:'flex',paddingTop:'64px',minHeight:'100vh'}}>

        {sidebarOpen&&(
          <div onClick={()=>setSidebarOpen(false)} style={{
            position:'fixed',inset:0,zIndex:150,
            background:'rgba(0,0,0,0.5)',backdropFilter:'blur(4px)',
          }}/>
        )}

        {/* ── SIDEBAR ── */}
        <aside className={`dash-sidebar${sidebarOpen?' open':''}`} style={{
          width:'240px',flexShrink:0,background:t.sidebar,
          borderRight:`1px solid ${t.border}`,display:'flex',flexDirection:'column',
          padding:'20px 12px',position:'sticky',top:'64px',
          height:'calc(100vh - 64px)',overflowY:'auto',zIndex:160,
        }}>
          <span style={{...sectionLabel,paddingLeft:'8px'}}>MAIN MENU</span>
          <nav style={{display:'flex',flexDirection:'column',gap:'2px',flex:1}}>
            {NAV_ITEMS.map(item=>{
              const dynamicBadge = item.id==='activity'?unreadCount:item.badge;
              return (
                <button key={item.id} onClick={()=>{ if(item.id==='switch'){navigate('/influencer-dashboard');}else{setActiveNav(item.id);setSidebarOpen(false);}}}
                  onMouseEnter={item.id==='switch'?prefetchInfluencerMode:undefined}
                  className={`dash-sidebar-link${activeNav===item.id?' active':''}`}>
                  <span style={{fontSize:'16px',flexShrink:0}}>{item.icon}</span>
                  <span style={{flex:1}}>{item.label}</span>
                  {dynamicBadge>0&&(
                    <span style={{
                      background:activeNav===item.id?t.accent:t.danger,
                      color:'#fff',fontSize:'11px',fontWeight:700,
                      padding:'2px 7px',borderRadius:'20px',minWidth:'20px',textAlign:'center',
                    }}>{dynamicBadge}</span>
                  )}
                </button>
              );
            })}
            {/* Switch to Influencer - ONLY shown after admin approval */}
            {isDualRole && (
              <button onClick={()=>navigate('/influencer-dashboard')}
                onMouseEnter={prefetchInfluencerMode}
                className="dash-sidebar-link"
                style={{marginTop:'8px',borderTop:`1px solid ${t.border}`,paddingTop:'12px'}}>
                <span style={{fontSize:'16px',flexShrink:0}}>📣</span>
                <span style={{flex:1}}>Influencer Mode</span>
                <span style={{fontSize:11,background:'linear-gradient(135deg,#F59E0B,#EF4444)',color:'#fff',padding:'2px 7px',borderRadius:20,fontWeight:700}}>LIVE</span>
              </button>
            )}
          </nav>

          <button className="dash-sidebar-link" style={{color:t.danger,marginTop:'4px'}}
            onClick={()=>performLogout()}>
            <span style={{fontSize:'16px'}}>🚪</span>
            <span>Logout</span>
          </button>
        </aside>

        {/* ── MAIN CONTENT ── */}
        <main className="dash-main-content" style={{flex:1,padding:'32px 28px',overflowX:'hidden',minWidth:0}}>
          {!profileLoading && getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires)==='free' && (
            <FreePlanNotice t={t} isLoggedIn={true} />
          )}

          <AdBanner config={siteSettings?.ad_banners_json?.dashboard} />

          {/* ── DASHBOARD HOME ── */}
          {activeNav==='dashboard'&&(
            <div>
              <div style={{marginBottom:'28px',display:'flex',alignItems:'center',gap:'12px'}}>
                <div style={{width:'42px',height:'42px',borderRadius:'12px',background:`${t.accent}15`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={t.accent} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                    <path d="M16 17l5-5-5-5"/>
                    <path d="M21 12H9"/>
                  </svg>
                </div>
                <div>
                  <h1 style={{fontSize:'24px',fontWeight:800,color:t.text,marginBottom:'4px'}}>Welcome, {localStorage.getItem('vr-username') || 'there'}</h1>
                  <p style={{color:t.textMuted,fontSize:'14px'}}>{today}</p>
                </div>
              </div>

              {(()=>{
                if (profileLoading) return null;
                // Someone who clicked "Skip" on onboarding's Welcome screen
                // before ever picking Job Seeker/Influencer/Both lands here
                // with an essentially empty profile and no influencer
                // application on file - nudge them to choose now instead of
                // showing the job-seeker-specific "Complete your profile"
                // checklist below, which presumes a path they never picked.
                const hasChosenAPath = !!(
                  profile?.job_categories?.length || profile?.skills?.length ||
                  profile?.experience?.length || profile?.country ||
                  profile?.inf_application_status || profile?.user_type==='influencer'
                );
                if (!hasChosenAPath) return (
                  <div style={{...card,padding:'16px 18px',marginBottom:'20px',border:`1px solid ${t.accent}40`,background:resolved==='dark'?'rgba(59,130,246,0.06)':'rgba(37,99,235,0.04)'}}>
                    <p style={{fontSize:'14px',fontWeight:800,color:t.text,marginBottom:'3px'}}>👋 Finish setting up your account</p>
                    <p style={{fontSize:'12px',color:t.textMuted,marginBottom:'12px',lineHeight:1.5}}>You skipped this during signup. Choose how you'd like to use VipRemota, it only takes a minute.</p>
                    <div style={{display:'flex',flexWrap:'wrap',gap:'8px'}}>
                      <button onClick={()=>navigate('/onboarding?intent=job&returnTo=/dashboard')} style={{fontSize:'12px',fontWeight:700,color:'#fff',background:t.accent,border:'none',borderRadius:'20px',padding:'8px 16px',cursor:'pointer',fontFamily:'inherit'}}>💼 Job Seeker</button>
                      <button onClick={()=>navigate('/onboarding?intent=influencer&returnTo=/dashboard')} style={{fontSize:'12px',fontWeight:700,color:t.accent,background:`${t.accent}12`,border:`1px solid ${t.accent}30`,borderRadius:'20px',padding:'8px 16px',cursor:'pointer',fontFamily:'inherit'}}>👑 Influencer</button>
                      <button onClick={()=>navigate('/onboarding?intent=both&returnTo=/dashboard')} style={{fontSize:'12px',fontWeight:700,color:t.accent,background:`${t.accent}12`,border:`1px solid ${t.accent}30`,borderRadius:'20px',padding:'8px 16px',cursor:'pointer',fontFamily:'inherit'}}>🚀 Both</button>
                    </div>
                  </div>
                );
                const checklist = [
                  {label:'Full name',           done:!!profile?.name,                                  tab:'profile', step:null},
                  {label:'Email address',       done:!!profile?.email,                                 tab:'profile', step:null},
                  {label:'Country',              done:!!profile?.country,                               tab:'profile', step:1},
                  {label:'Experience level',     done:!!profile?.experience_level,                      tab:'career',  step:1},
                  {label:'LinkedIn URL',         done:!!profile?.linkedin_url,                          tab:'profile', step:1},
                  {label:'Job categories',       done:!!profile?.job_categories?.length,                tab:'career',  step:2},
                  {label:'Professional headline',done:!!(profile?.headline||profile?.job_headline),     tab:'career',  step:2},
                  {label:'Skills',               done:!!profile?.skills?.length,                        tab:'career',  step:3},
                  {label:'Work experience',      done:!!profile?.experience?.length,                    tab:'career',  step:4},
                  {label:'Education',            done:!!profile?.education?.length,                     tab:'career',  step:5},
                  {label:'WhatsApp number',      done:!!profile?.whatsapp,                              tab:'profile', step:6},
                ];
                const missing = checklist.filter(c=>!c.done);
                const pct = Math.round(((checklist.length-missing.length)/checklist.length)*100);
                const goToField = (m) => {
                  if (m.step===null) { setSettingsTab(m.tab); setActiveNav('settings'); }
                  else navigate(`/onboarding?step=${m.step}&returnTo=/dashboard`);
                };
                if (missing.length===0) return (
                  <div style={{...card,padding:'10px 16px',marginBottom:'20px',display:'flex',alignItems:'center',justifyContent:'space-between',border:`1px solid ${t.success}40`}}>
                    <span style={{fontSize:'13px',color:t.textMuted}}>✅ Profile 100% complete</span>
                    <span style={{fontSize:'12px',color:t.success,fontWeight:700}}>All set</span>
                  </div>
                );
                if (profileChecklistCollapsed) return (
                  <div onClick={()=>setProfileChecklistCollapsed(false)} style={{...card,padding:'10px 16px',marginBottom:'20px',cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'space-between',border:`1px solid ${t.gold}40`}}>
                    <span style={{fontSize:'13px',color:t.textMuted}}>👤 Profile {pct}% complete, {missing.length} field{missing.length!==1?'s':''} left</span>
                    <span style={{fontSize:'12px',color:t.gold,fontWeight:700}}>Show ▾</span>
                  </div>
                );
                return (
                  <div style={{...card,padding:'18px 20px',marginBottom:'20px',border:`1px solid ${t.gold}40`,background:resolved==='dark'?'rgba(245,158,11,0.06)':'rgba(217,119,6,0.04)'}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px'}}>
                      <div>
                        <p style={{fontSize:'14px',fontWeight:800,color:t.text}}>👤 Complete your profile ({pct}%)</p>
                        <p style={{fontSize:'12px',color:t.textMuted,marginTop:'2px'}}>Every field you complete trains our AI to match you with sharper precision, and to write resumes and cover letters that sound like you, not a template. This is what separates a job seeker from a candidate employers actually shortlist.</p>
                      </div>
                      <button onClick={()=>setProfileChecklistCollapsed(true)} style={{background:'none',border:'none',color:t.textFaint,cursor:'pointer',fontSize:'13px',flexShrink:0}}>Hide ▴</button>
                    </div>
                    <div style={{height:'6px',background:t.border,borderRadius:'3px',overflow:'hidden',marginBottom:'12px'}}>
                      <div style={{width:`${pct}%`,height:'100%',background:t.gold,borderRadius:'3px',transition:'width 0.5s ease'}}/>
                    </div>
                    <div style={{display:'flex',flexWrap:'wrap',gap:'8px',alignItems:'center'}}>
                      <button onClick={()=>goToField(missing[0])} style={{
                        fontSize:'12px',fontWeight:700,color:'#fff',background:t.gold,border:'none',
                        borderRadius:'20px',padding:'7px 16px',cursor:'pointer',fontFamily:'inherit',
                      }}>Complete Profile →</button>
                      {missing.map(m=>(
                        <button key={m.label} onClick={()=>goToField(m)} style={{
                          fontSize:'12px',fontWeight:600,color:t.gold,background:`${t.gold}12`,border:`1px solid ${t.gold}30`,
                          borderRadius:'20px',padding:'6px 12px',cursor:'pointer',fontFamily:'inherit',
                        }}>+ {m.label}</button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {Array.isArray(siteSettings?.testimonials_json) && siteSettings.testimonials_json.filter(x=>x.active!==false).length>0 && (
                <RotatingTestimonial testimonials={siteSettings.testimonials_json.filter(x=>x.active!==false)} t={t} card={card} resolved={resolved}/>
              )}

              {!testimonialStatus && (
                <div style={{...card,padding:'14px 20px',marginBottom:'20px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',flexWrap:'wrap'}}>
                  <p style={{fontSize:'13px',color:t.textMuted}}>💬 Landed a job or had a great experience with VipRemota? Share your story: it could be featured to inspire other job seekers.</p>
                  <button onClick={()=>setTestimonialModalOpen(true)} style={{padding:'8px 16px',borderRadius:'20px',border:`1px solid ${t.accent}40`,background:`${t.accent}12`,color:t.accent,cursor:'pointer',fontSize:'12px',fontWeight:700,fontFamily:'inherit',whiteSpace:'nowrap'}}>
                    ✍️ Share My Story
                  </button>
                </div>
              )}
              {testimonialStatus==='pending' && (
                <div style={{...card,padding:'12px 20px',marginBottom:'20px',border:`1px solid ${t.gold}30`}}>
                  <p style={{fontSize:'13px',color:t.textMuted}}>🕓 Your testimonial is pending review. Thank you for sharing your story!</p>
                </div>
              )}

              {testimonialModalOpen && (
                <div onClick={()=>setTestimonialModalOpen(false)} style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:300,display:'flex',alignItems:'center',justifyContent:'center',padding:'20px'}}>
                  <div onClick={e=>e.stopPropagation()} style={{...card,maxWidth:'440px',width:'100%',padding:'24px'}}>
                    <h3 style={{fontSize:'16px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Share Your Story</h3>
                    <p style={{fontSize:'12px',color:t.textMuted,marginBottom:'16px'}}>A few honest words about your experience with VipRemota. We'll review it before it goes live.</p>
                    <input value={testimonialForm.role} onChange={e=>setTestimonialForm(f=>({...f,role:e.target.value}))} placeholder="Your role, e.g. Customer Support Specialist"
                      style={{width:'100%',padding:'10px 13px',borderRadius:'9px',border:`1px solid ${t.border}`,background:t.bgSecondary,color:t.text,fontSize:'13px',boxSizing:'border-box',outline:'none',fontFamily:'inherit',marginBottom:'10px'}}/>
                    <textarea value={testimonialForm.quote} onChange={e=>setTestimonialForm(f=>({...f,quote:e.target.value}))} rows={4} placeholder="What has VipRemota done for you?"
                      style={{width:'100%',padding:'10px 13px',borderRadius:'9px',border:`1px solid ${t.border}`,background:t.bgSecondary,color:t.text,fontSize:'13px',lineHeight:1.6,boxSizing:'border-box',outline:'none',fontFamily:'inherit',resize:'vertical',marginBottom:'10px'}}/>
                    <div style={{display:'flex',gap:'4px',marginBottom:'18px'}}>
                      {[1,2,3,4,5].map(s=>(
                        <span key={s} onClick={()=>setTestimonialForm(f=>({...f,stars:s}))} style={{fontSize:'22px',cursor:'pointer',color:s<=testimonialForm.stars?t.gold:t.border}}>★</span>
                      ))}
                    </div>
                    {testimonialError && <p style={{fontSize:'12px',color:t.danger,marginBottom:'12px'}}>⚠️ {testimonialError}</p>}
                    <div style={{display:'flex',gap:'10px'}}>
                      <button onClick={()=>setTestimonialModalOpen(false)} style={{flex:1,padding:'11px',borderRadius:'10px',border:`1px solid ${t.border}`,background:'none',color:t.textMuted,cursor:'pointer',fontSize:'13px',fontFamily:'inherit'}}>Cancel</button>
                      <button onClick={submitTestimonial} disabled={testimonialSaving||!testimonialForm.quote.trim()} className="dash-btn-primary" style={{flex:1,padding:'11px',fontSize:'13px',fontWeight:700}}>
                        {testimonialSaving?'Submitting…':'Submit'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="dash-stats-grid" style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'16px',marginBottom:'28px'}}>
                {[
                  {label:'Jobs Matched Today',value:jobs.length||0,icon:'💼',color:t.accent,nav:'jobs'},
                  {label:'Saved Jobs',value:dashStats.savedCount,icon:'🔖',color:'#8B5CF6',nav:'saved'},
                  {label:'CVs Generated',value:dashStats.cvsGenerated,icon:'📄',color:t.success,nav:'cv'},
                  {label:'Wallet Credits',value:`₦${Number(dashStats.credits||0).toLocaleString('en-NG')}`,icon:'💰',color:t.gold,nav:'referral'},
                  // Each card jumps to the exact tab that has more detail on
                  // it - a stat with nowhere to go is a dead end, not a
                  // shortcut, so every one of these needs a real destination.
                ].map((stat,i)=>(
                  <div key={i} className="dash-stat-card" role="button" tabIndex={0}
                    onClick={()=>setActiveNav(stat.nav)}
                    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setActiveNav(stat.nav);}}}
                    style={{cursor:'pointer'}}
                  >
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:'12px'}}>
                      <span style={{fontSize:'22px'}}>{stat.icon}</span>
                      <span style={{fontSize:'11px',fontWeight:700,letterSpacing:'1px',textTransform:'uppercase',color:stat.color,background:`${stat.color}15`,padding:'3px 8px',borderRadius:'20px'}}>Live</span>
                    </div>
                    <p style={{fontSize:'28px',fontWeight:900,color:stat.color,lineHeight:1,marginBottom:'4px'}}>{stat.value}</p>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                      <p style={{fontSize:'13px',color:t.textMuted}}>{stat.label}</p>
                      <span className="dash-stat-arrow" style={{fontSize:'13px',color:t.textFaint,flexShrink:0}}>→</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="dash-charts-grid" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'20px',marginBottom:'28px'}}>
                <div style={{...card}}>
                  <span style={sectionLabel}>Job Matches: Last 6 Weeks</span>
                  {jobMatchChartData.length===0?(
                    <div style={{height:200,display:'flex',alignItems:'center',justifyContent:'center',color:t.textFaint,fontSize:13}}>Loading chart data…</div>
                  ):(
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={jobMatchChartData} barSize={28}>
                        <XAxis dataKey="week" tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <YAxis tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                        <Tooltip contentStyle={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text}} cursor={{fill:`${t.accent}10`}}/>
                        <Bar dataKey="jobs" fill={t.accent} radius={[6,6,0,0]} name="Jobs Matched"/>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>

                <div style={{...card}}>
                  <span style={sectionLabel}>Job Category Breakdown</span>
                  {jobCategoryChartData.length===0?(
                    <div style={{height:200,display:'flex',alignItems:'center',justifyContent:'center',color:t.textFaint,fontSize:13}}>Loading chart data…</div>
                  ):(
                    // Custom side-by-side layout instead of recharts' built-in
                    // <Legend> - that one shares the same fixed-height box as
                    // the pie itself, so with no niche selected (every
                    // category shows up, longer names and all) the legend
                    // text wraps and crowds straight into the chart. This
                    // gives the write-up its own column that can wrap/scroll
                    // freely without ever touching the pie, however many
                    // categories there are.
                    <div className="dash-piecard-row" style={{display:'flex',alignItems:'center',gap:20}}>
                      <div style={{width:150,height:150,flexShrink:0}}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={jobCategoryChartData} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                              {jobCategoryChartData.map((_,i)=><Cell key={i} fill={PIE_COLORS[i%PIE_COLORS.length]}/>)}
                            </Pie>
                            <Tooltip contentStyle={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text}} formatter={(v,name,props)=>[props.payload.name,'Category']}/>
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div style={{flex:1,minWidth:0,display:'flex',flexDirection:'column',gap:10,maxHeight:200,overflowY:'auto'}}>
                        {jobCategoryChartData.map((d,i)=>(
                          <div key={d.name} style={{display:'flex',alignItems:'center',gap:8,fontSize:12.5}}>
                            <span style={{width:9,height:9,borderRadius:'50%',background:PIE_COLORS[i%PIE_COLORS.length],flexShrink:0}}/>
                            <span style={{color:t.text,fontWeight:600,flex:1,minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{d.name}</span>
                            <span style={{color:t.textMuted,flexShrink:0}}>{d.value}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div style={{...card,gridColumn:'1 / -1'}}>
                  <span style={sectionLabel}>Referral Growth: This Year</span>
                  <ResponsiveContainer width="100%" height={180}>
                    <LineChart data={referralChartData.length ? referralChartData : [{month:'No data',referrals:0}]}>
                      <CartesianGrid stroke={t.chartGrid} strokeDasharray="3 3" vertical={false}/>
                      <XAxis dataKey="month" tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false}/>
                      <YAxis tick={{fill:t.textMuted,fontSize:12}} axisLine={false} tickLine={false} allowDecimals={false}/>
                      <Tooltip contentStyle={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text}}/>
                      <Line type="monotone" dataKey="referrals" stroke={t.success} strokeWidth={2.5} dot={{fill:t.success,r:4}} activeDot={{r:6}} name="Referrals"/>
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div style={{marginBottom:'28px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'16px'}}>
                  <span style={sectionLabel}>Latest Job Matches</span>
                  <button onClick={()=>setActiveNav('jobs')} style={{background:'none',border:'none',cursor:'pointer',fontSize:'13px',color:t.accent,fontWeight:600,fontFamily:'inherit'}}>View all →</button>
                </div>
                <div className="dash-jobs-grid" style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:'16px'}}>
                  {jobs.length===0?(<div style={{color:t.textMuted,fontSize:13,padding:'16px 0',textAlign:'center'}}>Loading matched jobs...</div>):jobs.slice(0,4).map(job=><JobCard key={job.id} job={job}/>)}
                </div>
              </div>

              <div style={{
                ...card,
                background:resolved==='dark'?'linear-gradient(135deg,rgba(34,197,94,0.08),rgba(59,130,246,0.06))':'linear-gradient(135deg,rgba(22,163,74,0.05),rgba(37,99,235,0.04))',
                border:`1px solid ${t.success}25`,
              }}>
                <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:'20px',alignItems:'center'}}>
                  <div>
                    <span style={{...sectionLabel,color:t.success}}>👥 Your Referral Summary</span>
                    <div style={{display:'flex',gap:'32px',flexWrap:'wrap'}}>
                      {[
                        {label:'Total Referred',    value:referralStats.total},
                        {label:'Active Subscribers',value:referralStats.active},
                        {label:'Credits Earned',    value:`₦${Number(referralStats.credits||0).toLocaleString('en-NG')}`},
                      ].map((s,i)=>(
                        <div key={i}>
                          <p style={{fontSize:'22px',fontWeight:800,color:t.success}}>{s.value}</p>
                          <p style={{fontSize:'12px',color:t.textMuted}}>{s.label}</p>
                        </div>
                      ))}
                    </div>
                    <p style={{fontSize:'13px',color:t.textMuted,marginTop:'10px',maxWidth:'480px',lineHeight:1.6}}>
                      💡 Credits can only be used to pay or extend your subscription. Refer more friends to keep your subscription free.
                    </p>
                  </div>
                  <div style={{textAlign:'center'}}>
                    <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'12px',padding:'12px 16px',marginBottom:'10px',fontSize:'13px',color:t.textMuted,fontFamily:'monospace',wordBreak:'break-all'}}>
                      {referralStats.code ? `${REFERRAL_BASE}/register?ref=${referralStats.code}` : 'Loading...'}
                    </div>
                    <button className="dash-btn-primary" style={{width:'100%',background:referralCopied?t.success:t.accent,transition:'background 0.2s'}} onClick={()=>{
                      if(referralStats.code){
                        navigator.clipboard.writeText(`${REFERRAL_BASE}/register?ref=${referralStats.code}`);
                        setReferralCopied(true);
                        setTimeout(()=>setReferralCopied(false), 2500);
                      }
                    }}>{referralCopied ? '✓ Copied!' : '📋 Copy Referral Link'}</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── JOB MATCHES ── */}
          {activeNav==='jobs'&&(
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:12,marginBottom:6}}>
                <div>
                  <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'4px'}}>Job Matches</h1>
                  <p style={{color:t.textMuted,fontSize:'14px'}}>
                    {jobs.length>0
                      ? `${jobs.length} verified remote jobs matched your profile`
                      : 'Loading your matched jobs...'}
                  </p>
                </div>
                <div style={{display:'flex',alignItems:'center',gap:8}}>
                  <span style={{fontSize:12,color:t.textFaint}}>
                    {appliedJobIds.length > 0 ? `${appliedJobIds.length} applied` : ''}
                  </span>
                </div>
              </div>

              {/* Filter tabs */}
              <div style={{display:'flex',gap:'8px',flexWrap:'wrap',marginBottom:'24px',marginTop:'16px'}}>
                {['All','Full-time','Part-time','Contract','Freelance'].map(f => {
                  const count = f==='All' ? jobs.length
                    : jobs.filter(j=>normalizeEmploymentType(j.employment_type)===f).length;
                  const isActive = jobFilter===f;
                  return (
                    <button key={f} onClick={()=>{setJobFilter(f);setJobsPage(20);}} style={{
                      padding:'8px 16px',borderRadius:'20px',cursor:'pointer',fontSize:'13px',fontWeight:600,fontFamily:'inherit',
                      background:isActive?t.accent:t.bgCard,color:isActive?'#fff':t.textMuted,
                      border:`1px solid ${isActive?t.accent:t.border}`,transition:'all 0.2s',
                      display:'flex',alignItems:'center',gap:6,
                    }}>
                      {f}
                      {count>0&&<span style={{
                        background:isActive?'rgba(255,255,255,0.25)':`${t.accent}18`,
                        color:isActive?'#fff':t.accent,
                        fontSize:11,fontWeight:700,padding:'1px 6px',borderRadius:10,
                      }}>{count}</span>}
                    </button>
                  );
                })}
              </div>

              {/* Job grid */}
              {jobs.length===0 ? (
                <div style={{...card,textAlign:'center',padding:'60px 32px'}}>
                  <div style={{fontSize:48,marginBottom:16}}>💼</div>
                  <p style={{fontSize:16,fontWeight:700,color:t.text,marginBottom:8}}>Loading your matched jobs...</p>
                  <p style={{fontSize:13,color:t.textMuted}}>We're finding the best remote jobs for your profile</p>
                </div>
              ) : (() => {
                const filtered = jobFilter==='All' ? jobs
                  : jobs.filter(j=>normalizeEmploymentType(j.employment_type)===jobFilter);
                return filtered.length===0 ? (
                  <div style={{...card,textAlign:'center',padding:'48px 32px'}}>
                    <p style={{fontSize:32,marginBottom:12}}>🔍</p>
                    <p style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:8}}>No {jobFilter} jobs found</p>
                    <p style={{fontSize:13,color:t.textMuted,marginBottom:16}}>Try a different filter or check back later</p>
                    <button onClick={()=>setJobFilter('All')} className="dash-btn-outline" style={{fontSize:13}}>Show All Jobs</button>
                  </div>
                ) : (
                  <>
                    <div className="dash-jobs-grid" style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:'16px'}}>
                      {filtered.slice(0, jobsPage).map(job=><JobCard key={job.id||job.job_id} job={job}/>)}
                    </div>
                    {filtered.length > jobsPage && (
                      <div style={{textAlign:'center',marginTop:24}}>
                        <p style={{fontSize:13,color:t.textMuted,marginBottom:12}}>
                          Showing {jobsPage} of {filtered.length} jobs
                        </p>
                        <button onClick={()=>setJobsPage(p=>p+20)} style={{
                          padding:'11px 32px',background:t.accent,color:'#fff',border:'none',
                          borderRadius:12,cursor:'pointer',fontSize:14,fontWeight:700,
                          fontFamily:'inherit',boxShadow:`0 4px 16px ${t.accent}35`,transition:'all 0.2s',
                        }}
                        onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.1)'}
                        onMouseLeave={e=>e.currentTarget.style.filter='none'}>
                          Load More Jobs ({filtered.length - jobsPage} remaining)
                        </button>
                      </div>
                    )}
                    {filtered.length <= jobsPage && filtered.length > 20 && (
                      <p style={{textAlign:'center',fontSize:13,color:t.textFaint,marginTop:20}}>
                        ✓ All {filtered.length} jobs loaded
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* ── SAVED JOBS ── */}
          {activeNav==='saved'&&(
            <div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:6}}>
                <div>
                  <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'4px'}}>Saved Jobs</h1>
                  <p style={{color:t.textMuted,fontSize:'14px',marginBottom:'24px'}}>
                    {savedJobsData.length>0
                      ? `${savedJobsData.length} bookmarked job${savedJobsData.length!==1?'s':''}`
                      : 'Your bookmarked jobs'}
                  </p>
                </div>
              </div>

              {/* Build the list from API savedJobsData - always use API data after fetch */}
              {(() => {
                // Merge: savedJobsData has full job objects from API
                // Also include any jobs saved this session (optimistic) not yet in savedJobsData
                const savedJobsDataIds = new Set(savedJobsData.map(j => String(j.id || j.job_id)));
                const sessionSaved = jobs.filter(j =>
                  savedJobs.includes(String(j.id || j.job_id)) &&
                  !savedJobsDataIds.has(String(j.id || j.job_id))
                );
                const displayList = [...savedJobsData, ...sessionSaved];
                return displayList.length===0 ? (
                  <div style={{...card,textAlign:'center',padding:'60px'}}>
                    <p style={{fontSize:'32px',marginBottom:'12px'}}>🔖</p>
                    <p style={{fontSize:'16px',fontWeight:600,color:t.text,marginBottom:'8px'}}>No saved jobs yet</p>
                    <p style={{fontSize:'14px',color:t.textMuted,marginBottom:20}}>Save jobs from your matches to review them later</p>
                    <button onClick={()=>setActiveNav('jobs')} className="dash-btn-primary" style={{fontSize:13}}>Browse Job Matches →</button>
                  </div>
                ) : (
                  <>
                    <div className="dash-jobs-grid" style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:'16px'}}>
                      {displayList.slice(0, savedPage).map(job=><JobCard key={job.id||job.job_id} job={job}/>)}
                    </div>
                    {displayList.length > savedPage && (
                      <div style={{textAlign:'center',marginTop:24}}>
                        <p style={{fontSize:13,color:t.textMuted,marginBottom:12}}>
                          Showing {savedPage} of {displayList.length} saved jobs
                        </p>
                        <button onClick={()=>setSavedPage(p=>p+20)} style={{
                          padding:'11px 32px',background:t.accent,color:'#fff',border:'none',
                          borderRadius:12,cursor:'pointer',fontSize:14,fontWeight:700,
                          fontFamily:'inherit',boxShadow:`0 4px 16px ${t.accent}35`,transition:'all 0.2s',
                        }}
                        onMouseEnter={e=>e.currentTarget.style.filter='brightness(1.1)'}
                        onMouseLeave={e=>e.currentTarget.style.filter='none'}>
                          Load More ({displayList.length - savedPage} remaining)
                        </button>
                      </div>
                    )}
                    {displayList.length <= savedPage && displayList.length > 20 && (
                      <p style={{textAlign:'center',fontSize:13,color:t.textFaint,marginTop:20}}>
                        ✓ All {displayList.length} saved jobs loaded
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* ── MY APPLICATIONS ── */}
          {activeNav==='applications'&&(()=>{
            const STATUS_META = {
              applied:      { label:'Applied',               color:t.accent  },
              // Set automatically the moment the user starts a real
              // Interview Prep session for this application (see
              // interviewPrepController.js) - kept distinct from
              // 'interviewing' since starting prep doesn't confirm an
              // employer has actually scheduled a real interview yet.
              preparing:    { label:'Preparing for Interview', color:'#8B5CF6' },
              interviewing: { label:'Interviewing',            color:t.gold    },
              offered:      { label:'Offered',                 color:t.success },
              rejected:     { label:'Rejected',                color:t.danger  },
              withdrawn:    { label:'Withdrawn',                color:t.textFaint },
            };

            const updateStatus = async (id, status) => {
              setApplicationStatusSaving(id);
              setApplications(prev => prev.map(a => a.id===id ? {...a, status} : a)); // optimistic
              try {
                const token = localStorage.getItem('vr-token');
                await fetch(`${API}/api/applications/${id}`, {
                  method: 'PUT',
                  headers: { 'Content-Type':'application/json', Authorization:`Bearer ${token}` },
                  body: JSON.stringify({ status }),
                });
              } catch(e) { /* keep optimistic value even if it fails */ }
              finally { setApplicationStatusSaving(null); }
            };

            const removeApplication = async (id) => {
              const prevApps = applications;
              setApplications(prev => prev.filter(a => a.id !== id)); // optimistic
              try {
                const token = localStorage.getItem('vr-token');
                const res = await fetch(`${API}/api/applications/${id}`, {
                  method: 'DELETE',
                  headers: { Authorization:`Bearer ${token}` },
                });
                if (res.ok) fetchApplications(); // resync appliedJobIds too
              } catch(e) { setApplications(prevApps); }
            };

            return (
              <div>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:6}}>
                  <div>
                    <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'4px'}}>My Applications</h1>
                    <p style={{color:t.textMuted,fontSize:'14px',marginBottom:'24px'}}>
                      {applications.length>0
                        ? `${applications.length} job${applications.length!==1?'s':''} applied to`
                        : 'Every job you apply to, tracked in one place'}
                    </p>
                  </div>
                </div>

                {applicationsLoading ? (
                  <div style={{...card,textAlign:'center',padding:'60px'}}>
                    <p style={{fontSize:14,color:t.textMuted}}>Loading your applications…</p>
                  </div>
                ) : applications.length===0 ? (
                  <div style={{...card,textAlign:'center',padding:'60px'}}>
                    <p style={{fontSize:'32px',marginBottom:'12px'}}>📨</p>
                    <p style={{fontSize:'16px',fontWeight:600,color:t.text,marginBottom:'8px'}}>No applications yet</p>
                    <p style={{fontSize:'14px',color:t.textMuted,marginBottom:20}}>When you apply to a job from VipRemota, it'll show up here so you can track its status</p>
                    <button onClick={()=>setActiveNav('jobs')} className="dash-btn-primary" style={{fontSize:13}}>Browse Job Matches →</button>
                  </div>
                ) : (
                  <div style={{display:'flex',flexDirection:'column',gap:12}}>
                    {applications.map(app=>{
                      const job    = app.jobs || {};
                      const title  = app.job_title || job.title || 'Untitled role';
                      const company= app.company || job.company || '';
                      const meta   = STATUS_META[app.status] || STATUS_META.applied;
                      const link   = app.apply_url || job.apply_link;
                      const appliedDate = app.applied_at ? new Date(app.applied_at).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}) : '';
                      return (
                        <div key={app.id} style={{...card,padding:'16px 20px',display:'flex',alignItems:'center',gap:16,flexWrap:'wrap'}}>
                          <div style={{width:44,height:44,borderRadius:11,background:`${t.accent}15`,border:`1.5px solid ${t.accent}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:16,fontWeight:800,color:t.accent,flexShrink:0}}>
                            {(company||title||'?')[0].toUpperCase()}
                          </div>
                          <div style={{flex:1,minWidth:180}}>
                            <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:2}}>{title}</p>
                            <p style={{fontSize:12,color:t.textMuted}}>{company}{appliedDate?` · Applied ${appliedDate}`:''}</p>
                          </div>
                          <span style={{fontSize:11,fontWeight:700,padding:'4px 10px',borderRadius:20,color:meta.color,background:`${meta.color}15`,border:`1px solid ${meta.color}30`,whiteSpace:'nowrap'}}>
                            {meta.label}
                          </span>
                          <select
                            value={app.status||'applied'}
                            disabled={applicationStatusSaving===app.id}
                            onChange={e=>updateStatus(app.id, e.target.value)}
                            style={{padding:'7px 10px',borderRadius:8,border:`1px solid ${t.border}`,background:t.bg,color:t.text,fontSize:12,fontFamily:'inherit',cursor:'pointer'}}>
                            {Object.entries(STATUS_META).map(([val,m])=>(
                              <option key={val} value={val}>{m.label}</option>
                            ))}
                          </select>
                          {link && (
                            <a href={link} target="_blank" rel="noreferrer" style={{fontSize:12,fontWeight:700,color:t.accent,textDecoration:'none',whiteSpace:'nowrap'}}>
                              View Job ↗
                            </a>
                          )}
                          <button onClick={()=>{
                            if (window.confirm(`Remove "${title}"${company?` at ${company}`:''} from My Applications? This can't be undone.`)) removeApplication(app.id);
                          }} title="Remove from list" aria-label="Remove from list" style={{background:'none',border:`1px solid ${t.border}`,borderRadius:8,padding:'6px 9px',minWidth:36,minHeight:36,color:t.textFaint,cursor:'pointer',fontSize:12}}>
                            ✕
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── CV BUILDER ── */}
          {activeNav === 'cv' && (
            <Suspense fallback={<LazyToolFallback t={t}/>}>
              <AICVBuilderPage key={resolved} theme={resolved} prefillJob={selectedJob} onClear={()=>setSelectedJob(null)} onGoToJobs={()=>setActiveNav('jobs')} />
            </Suspense>
          )}

          {/* ── JOB ALERTS ── */}
          {activeNav==='alerts'&&(()=>{
            const jobAlerts = notifications.filter(n=>
              ['job_alert','admin_broadcast','admin_message'].includes(n.type) || !n.type
            );
            const jobAlertUnread = jobAlerts.filter(n=>n.unread).length;

            const saveAlertPrefs = async (extra = {}) => {
              setAlertSaving(true); setAlertError('');
              try {
                const token = localStorage.getItem('vr-token');
                const res = await fetch(`${API}/api/profile`, {
                  method:'PUT',
                  headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                  body:JSON.stringify({
                    alert_frequency:    alertFreq,
                    notif_job_alerts:   notifToggles.jobAlert,
                    notif_email_alerts: notifToggles.emailAlerts,
                    notif_weekly_digest:   notifToggles.weeklyDigest,
                    notif_referral_alerts: notifToggles.referralAlerts,
                    ...extra,
                  }),
                });
                if (!res.ok) throw new Error('Save failed');
                setAlertSaved(true);
                setTimeout(() => setAlertSaved(false), 2500);
              } catch { setAlertError('Could not save your preferences. Please try again.'); }
              finally { setAlertSaving(false); }
            };

            return (
            <div>
              {/* Header */}
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:12,marginBottom:24}}>
                <div>
                  <h1 style={{fontSize:22,fontWeight:800,color:t.text,marginBottom:4}}>Job Alerts</h1>
                  <p style={{color:t.textMuted,fontSize:14}}>
                    {jobAlertUnread>0?`${jobAlertUnread} new alerts · `:''}{jobAlerts.length} total ·{' '}
                    <button onClick={()=>setActiveNav('activity')} style={{background:'none',border:'none',cursor:'pointer',color:t.accent,fontWeight:600,fontSize:14,fontFamily:'inherit',padding:0}}>View full activity →</button>
                  </p>
                </div>
                {jobAlertUnread>0&&(
                  <button onClick={markAllRead} style={{background:t.accent,border:'none',borderRadius:10,padding:'8px 16px',cursor:'pointer',fontSize:13,color:'#fff',fontFamily:'inherit',fontWeight:600}}>
                    ✓ Mark all read
                  </button>
                )}
              </div>

              {/* ── Alert Preferences card ── */}
              <div style={{...card,marginBottom:20}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                  <span style={sectionLabel}>🔔 Alert Preferences</span>
                  {alertSaved && <span style={{fontSize:12,fontWeight:600,color:t.success}}>✓ Saved</span>}
                </div>
                <p style={{fontSize:13,color:t.textMuted,marginBottom:16,lineHeight:1.6}}>
                  Control how and when you get notified about new matching jobs. Your profile skills and categories power the matching.
                </p>

                {/* Notification toggles */}
                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:10,marginBottom:20}}>
                  {[
                    {key:'jobAlert',       label:'🔔 In-app Alerts',   desc:'Notify inside the dashboard'},
                    {key:'emailAlerts',    label:'📧 Email Alerts',     desc:'Send matching jobs to your email'},
                    {key:'weeklyDigest',   label:'📋 Weekly Digest',    desc:'Monday morning summary email'},
                    {key:'referralAlerts', label:'👥 Referral Alerts',  desc:'Notify when referrals convert'},
                  ].map(pref=>(
                    <div key={pref.key} onClick={async ()=>{
                      const newVal = !notifToggles[pref.key];
                      setNotifToggles(p=>({...p,[pref.key]:newVal}));
                      const fieldMap = {
                        jobAlert:       'notif_job_alerts',
                        emailAlerts:    'notif_email_alerts',
                        weeklyDigest:   'notif_weekly_digest',
                        referralAlerts: 'notif_referral_alerts',
                      };
                      const dbField = fieldMap[pref.key];
                      // Update profile state immediately - prevents navigation re-sync from reverting
                      setProfile(p => p ? {...p, [dbField]: newVal} : p);
                      // Persist to backend
                      try {
                        const token = localStorage.getItem('vr-token');
                        await fetch(`${API}/api/profile`, {
                          method:'PUT',
                          headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                          body:JSON.stringify({[dbField]:newVal}),
                        });
                      } catch {}
                    }} style={{
                      display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,
                      padding:'12px 14px',borderRadius:12,cursor:'pointer',transition:'all 0.15s',
                      background:notifToggles[pref.key]?`${t.accent}08`:t.bgSecondary,
                      border:`1px solid ${notifToggles[pref.key]?t.accent:t.border}`,
                    }}>
                      <div>
                        <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:2}}>{pref.label}</p>
                        <p style={{fontSize:11,color:t.textMuted}}>{pref.desc}</p>
                      </div>
                      <div style={{width:40,height:22,borderRadius:11,flexShrink:0,background:notifToggles[pref.key]?t.accent:t.border,position:'relative',transition:'background 0.2s'}}>
                        <div style={{position:'absolute',top:2,left:notifToggles[pref.key]?'calc(100% - 20px)':2,width:18,height:18,borderRadius:'50%',background:'#fff',boxShadow:'0 1px 4px rgba(0,0,0,0.2)',transition:'left 0.2s'}}/>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Push notifications (installed app / browser) */}
                {isPushSupported() && (
                  <div style={{borderTop:`1px solid ${t.border}`,paddingTop:16,marginBottom:16}}>
                    <div onClick={pushBusy?undefined:togglePush} style={{
                      display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,
                      padding:'12px 14px',borderRadius:12,cursor:pushBusy?'wait':(!pushSubscribed&&getPushPermission()==='denied'?'not-allowed':'pointer'),transition:'all 0.15s',
                      background:pushSubscribed?`${t.accent}08`:t.bgSecondary,
                      border:`1px solid ${pushSubscribed?t.accent:t.border}`,
                      opacity:pushBusy?0.6:1,
                    }}>
                      <div>
                        <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:2}}>🔔 Push Notifications</p>
                        <p style={{fontSize:11,color:t.textMuted}}>
                          {pushBusy
                            ? (pushSubscribed ? 'Disabling…' : 'Enabling, check for a browser permission popup…')
                            : getPushPermission()==='denied'
                              ? 'Blocked in your browser settings, enable it there first'
                              : 'Get instant alerts on this device, even when VipRemota is closed'}
                        </p>
                      </div>
                      {pushBusy ? (
                        <div style={{width:18,height:18,flexShrink:0,border:`2px solid ${t.border}`,borderTopColor:t.accent,borderRadius:'50%',animation:'spin 0.7s linear infinite'}}/>
                      ) : (
                        <div style={{width:40,height:22,borderRadius:11,flexShrink:0,background:pushSubscribed?t.accent:t.border,position:'relative',transition:'background 0.2s'}}>
                          <div style={{position:'absolute',top:2,left:pushSubscribed?'calc(100% - 20px)':2,width:18,height:18,borderRadius:'50%',background:'#fff',boxShadow:'0 1px 4px rgba(0,0,0,0.2)',transition:'left 0.2s'}}/>
                        </div>
                      )}
                    </div>
                    {pushError && <p style={{fontSize:11,color:t.danger,marginTop:8}}>⚠️ {pushError}</p>}
                  </div>
                )}

                {/* Alert frequency */}
                <div style={{borderTop:`1px solid ${t.border}`,paddingTop:16,marginBottom:16}}>
                  <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:10}}>📅 Alert Frequency</p>
                  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
                    {/* 'Instant' was removed - alertCron.js batches it into
                        the exact same once-daily 6AM UTC run as 'daily'
                        with no actual difference in delivery timing, so
                        presenting it as a distinct real-time option here
                        was a false promise (same root issue as the removed
                        WhatsApp alerts). Only offer choices that behave
                        differently from each other. */}
                    {[
                      {val:'daily',  label:'🌅 Daily',   desc:'Every morning at 8AM'},
                      {val:'weekly', label:'📋 Weekly',  desc:'Monday morning digest'},
                    ].map(f=>(
                      <div key={f.val} onClick={()=>setAlertFreq(f.val)} style={{
                        padding:'10px 16px',borderRadius:12,cursor:'pointer',transition:'all 0.15s',flex:1,minWidth:120,textAlign:'center',
                        background:alertFreq===f.val?`${t.accent}12`:t.bgSecondary,
                        border:`2px solid ${alertFreq===f.val?t.accent:t.border}`,
                      }}>
                        <p style={{fontSize:13,fontWeight:700,color:alertFreq===f.val?t.accent:t.text,marginBottom:2}}>{f.label}</p>
                        <p style={{fontSize:11,color:t.textMuted}}>{f.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Save button */}
                <button onClick={()=>saveAlertPrefs()} disabled={alertSaving} style={{
                  width:'100%',padding:'12px',background:alertSaved?t.success:t.accent,color:'#fff',
                  border:'none',borderRadius:12,cursor:alertSaving?'wait':'pointer',
                  fontSize:14,fontWeight:700,fontFamily:'inherit',transition:'all 0.2s',
                  opacity:alertSaving?0.7:1,
                }}>
                  {alertSaving?'Saving…':alertSaved?'✓ Preferences Saved':'Save Alert Preferences'}
                </button>
                {alertError&&<p style={{fontSize:13,color:t.danger,fontWeight:600,marginTop:8}}>⚠️ {alertError}</p>}
              </div>

              {/* ── Latest job alert notifications feed ── */}
              <div style={{...card,marginBottom:20}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
                  <span style={sectionLabel}>Latest Job Alerts</span>
                  <button onClick={()=>fetchNotifications()} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:8,padding:'5px 12px',cursor:'pointer',fontSize:12,color:t.textMuted,fontFamily:'inherit',fontWeight:600}}>🔄 Refresh</button>
                </div>
                {jobAlerts.length===0?(
                  <div style={{textAlign:'center',padding:'40px 32px'}}>
                    <div style={{fontSize:44,marginBottom:12}}>🔔</div>
                    <p style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:8}}>No job alerts yet</p>
                    <p style={{fontSize:13,color:t.textMuted,marginBottom:20,lineHeight:1.7,maxWidth:360,margin:'0 auto 20px'}}>
                      Job alerts appear here when new remote jobs matching your profile are published. Make sure your profile skills and categories are set.
                    </p>
                    <button onClick={()=>setActiveNav('jobs')} className="dash-btn-primary" style={{fontSize:13}}>Browse Job Matches →</button>
                  </div>
                ):(
                  <div style={{display:'flex',flexDirection:'column',gap:8}}>
                    {jobAlerts.map(n=>{
                      const cfg = getNotifConfig(n.type);
                      return (
                        <div key={n.id} onClick={()=>n.unread&&markOneRead(n.id)} style={{
                          padding:'14px 16px',borderRadius:12,display:'flex',gap:12,alignItems:'flex-start',
                          background:n.unread?(resolved==='dark'?`${cfg.color}08`:`${cfg.color}04`):t.bgSecondary,
                          border:`1px solid ${n.unread?`${cfg.color}30`:t.border}`,
                          cursor:n.unread?'pointer':'default',transition:'all 0.15s',position:'relative',
                        }}>
                          {n.unread&&<div style={{position:'absolute',left:0,top:0,bottom:0,width:3,background:cfg.color,borderRadius:'12px 0 0 12px'}}/>}
                          <div style={{width:38,height:38,borderRadius:10,background:`${cfg.color}18`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:16,flexShrink:0,marginLeft:n.unread?4:0}}>{cfg.icon}</div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,marginBottom:3}}>
                              <p style={{fontSize:14,fontWeight:n.unread?700:600,color:t.text,lineHeight:1.4}}>{n.title||cfg.label}</p>
                              <span style={{fontSize:11,color:t.textFaint,whiteSpace:'nowrap',flexShrink:0}}>{n.time}</span>
                            </div>
                            <p style={{fontSize:12,color:t.textMuted,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{n.text}</p>
                          </div>
                          {n.unread&&<span style={{fontSize:11,fontWeight:700,background:cfg.color,color:'#fff',padding:'2px 7px',borderRadius:8,flexShrink:0,alignSelf:'flex-start',marginTop:2,textTransform:'uppercase',letterSpacing:0.5}}>New</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quick link to job matches */}
              <div style={{...card,background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.07),rgba(30,64,175,0.04))':'linear-gradient(135deg,rgba(37,99,235,0.05),rgba(30,64,175,0.03))',border:`1px solid ${t.accent}25`}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}>
                  <div>
                    <p style={{fontSize:15,fontWeight:700,color:t.text,marginBottom:4}}>💼 {jobs.length} jobs matched your profile</p>
                    <p style={{fontSize:13,color:t.textMuted}}>New jobs are added twice daily. Check your matches for the latest listings.</p>
                  </div>
                  <button onClick={()=>setActiveNav('jobs')} className="dash-btn-primary" style={{fontSize:13,flexShrink:0}}>View Job Matches →</button>
                </div>
              </div>
            </div>
          );
          })()}

          {/* ── REFERRAL & WALLET ── */}
          {activeNav==='referral'&&(
            <div>
              <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Referral & Wallet</h1>
              <p style={{color:t.textMuted,fontSize:'14px',marginBottom:'24px'}}>Refer friends and earn credits towards your subscription</p>

              <div style={{
                ...card,marginBottom:'20px',
                background:resolved==='dark'?'linear-gradient(135deg,rgba(34,197,94,0.10),rgba(59,130,246,0.06))':'linear-gradient(135deg,rgba(22,163,74,0.06),rgba(37,99,235,0.04))',
                border:`1px solid ${t.success}30`,
              }}>
                <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:'20px'}}>
                  <div>
                    <span style={{...sectionLabel,color:t.success}}>💰 Wallet Balance</span>
                    <p style={{fontSize:'48px',fontWeight:900,color:t.success,lineHeight:1}}>₦{Number(referralStats.credits||dashStats.credits||0).toLocaleString('en-NG')}</p>
                    <p style={{fontSize:'14px',color:t.textMuted,marginTop:'8px'}}>Credits apply automatically at next billing</p>
                    <div style={{marginTop:'12px',padding:'10px 14px',background:`${t.success}10`,border:`1px solid ${t.success}25`,borderRadius:'10px',fontSize:'13px',color:t.textMuted,lineHeight:1.6}}>
                      ⚠️ <strong style={{color:t.text}}>Credits are non-withdrawable.</strong> They can only be used to pay or extend your VipRemota subscription.
                    </div>
                  </div>
                  <div style={{textAlign:'center',minWidth:'200px'}}>
                    <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'8px'}}>Your referral link</p>
                    <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',padding:'12px 16px',fontSize:'12px',color:t.text,fontFamily:'monospace',marginBottom:'10px',wordBreak:'break-all',lineHeight:1.5}}>
                      {referralStats.code ? `${REFERRAL_BASE}/register?ref=${referralStats.code}` : 'Loading...'}
                    </div>
                    <button className="dash-btn-primary" style={{width:'100%',marginBottom:'8px',background:referralCopied?t.success:t.accent,transition:'background 0.2s'}} onClick={()=>{
                      if(referralStats.code){
                        navigator.clipboard.writeText(`${REFERRAL_BASE}/register?ref=${referralStats.code}`);
                        setReferralCopied(true);
                        setTimeout(()=>setReferralCopied(false), 2500);
                      }
                    }}>
                      {referralCopied ? '✓ Copied!' : '📋 Copy Link'}
                    </button>
                    <button className="dash-btn-outline" style={{width:'100%'}} onClick={()=>{
                      if(referralStats.code){
                        const refUrl = `${REFERRAL_BASE}/register?ref=${referralStats.code}`;
                        const waMsg  = `Join me on VipRemota: Africa's verified remote job platform. Find legitimate remote jobs that pay in USD. Sign up free: ${refUrl}`;
                        window.open('https://wa.me/?text=' + encodeURIComponent(waMsg), '_blank');
                      }
                    }}>📲 Share on WhatsApp</button>
                  </div>
                </div>
              </div>

              <div className="dash-three-col" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'16px',marginBottom:'20px'}}>
                {[
                  {label:'Total Referred',       value:referralStats.total,  color:t.accent},
                  {label:'Active Subscribers',   value:referralStats.active, color:t.success},
                  {label:'Total Credits Earned', value:`₦${Number(referralStats.credits||0).toLocaleString('en-NG')}`, color:t.gold},
                ].map((s,i)=>(
                  <div key={i} className="dash-stat-card" style={{textAlign:'center'}}>
                    <p style={{fontSize:'32px',fontWeight:900,color:s.color}}>{s.value}</p>
                    <p style={{fontSize:'13px',color:t.textMuted,marginTop:'4px'}}>{s.label}</p>
                  </div>
                ))}
              </div>

              <div style={card}>
                <span style={sectionLabel}>People You Referred</span>
                {referralLoading ? (
                  <p style={{color:t.textMuted,fontSize:13,padding:'16px 0'}}>Loading referrals...</p>
                ) : referrals.length===0 ? (
                  <div style={{textAlign:'center',padding:'32px 0'}}>
                    <p style={{fontSize:32,marginBottom:8}}>👥</p>
                    <p style={{fontSize:14,fontWeight:600,color:t.text,marginBottom:4}}>No referrals yet</p>
                    <p style={{fontSize:13,color:t.textMuted}}>Share your referral link to start earning credits</p>
                  </div>
                ) : (
                  <>
                    {/* Broadcast tools - show when there are inactive referrals */}
                    {referrals.some(r=>r.status!=='Active')&&(()=>{
                      const inactive = referrals.filter(r=>r.status!=='Active');
                      const broadcastMsg = `Hey! 👋 I use VipRemota to find remote jobs that pay in dollars 💰\n\nYou signed up through my referral link but haven't subscribed yet.\n\nUpgrade now and start getting daily verified remote job alerts straight to your email! 🚀\n\n👉 ${REFERRAL_BASE}/register?ref=${referralStats.code}`;
                      return (
                        <div style={{background:`${t.gold}10`,border:`1px solid ${t.gold}25`,borderRadius:12,padding:'14px 16px',marginBottom:16,display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12}}>
                          <div>
                            <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:2}}>
                              📢 {inactive.length} referral{inactive.length!==1?'s':''} yet to subscribe
                            </p>
                            <p style={{fontSize:12,color:t.textMuted}}>Send them a reminder to earn your credits</p>
                          </div>
                          <button onClick={()=>{
                            navigator.clipboard.writeText(broadcastMsg);
                            setBroadcastCopied(true);
                            setTimeout(()=>setBroadcastCopied(false), 2500);
                          }} style={{
                            padding:'8px 16px',background:broadcastCopied?t.success:t.gold,color:'#fff',border:'none',
                            borderRadius:9,cursor:'pointer',fontSize:12,fontWeight:700,fontFamily:'inherit',transition:'background 0.2s',
                          }}>{broadcastCopied?'✓ Copied!':'📋 Copy Broadcast Message'}</button>
                        </div>
                      );
                    })()}

                    {/* Referral list */}
                    {referrals.map((r,i,arr)=>{
                      const name    = r.referred_name || r.name || 'User';
                      const plan    = r.subscription_plan || r.plan || 'trial';
                      const status  = r.status || (['basic','pro','elite'].includes(plan)?'Active':'Trial');
                      const date    = r.created_at ? new Date(r.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'short'}) : '';
                      const credit  = status==='Active' ? `₦${Number(r.credit_earned||200).toLocaleString('en-NG')}` : '₦0';
                      const isInactive = status !== 'Active';
                      const waNumber   = r.whatsapp ? r.whatsapp.replace(/\D/g,'').replace(/^0/,'234') : null;
                      const waMsg      = `Hey ${name}! 👋 Just checking in: you signed up on VipRemota through my referral link but haven't subscribed yet.\n\nWe have verified remote jobs that pay in USD posted daily. Upgrade now and get job alerts straight to your email! 🚀\n\n👉 ${REFERRAL_BASE}/register?ref=${referralStats.code}`;
                      return (
                        <div key={r.id||i} style={{
                          display:'flex',alignItems:'center',gap:'12px',flexWrap:'wrap',
                          padding:'13px 0',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none',
                        }}>
                          <div style={{
                            width:'36px',height:'36px',borderRadius:'50%',background:`${t.accent}20`,
                            flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',
                            fontWeight:700,fontSize:'14px',color:t.accent,
                          }}>{name[0].toUpperCase()}</div>
                          <div style={{flex:1,minWidth:0}}>
                            <p style={{fontSize:'14px',fontWeight:600,color:t.text}}>{name}</p>
                            <p style={{fontSize:'12px',color:t.textFaint}}>{date?`Joined ${date} · `:''}{plan.charAt(0).toUpperCase()+plan.slice(1)}</p>
                          </div>
                          <span style={{
                            fontSize:'11px',fontWeight:700,padding:'3px 10px',borderRadius:'20px',
                            background:status==='Active'?`${t.success}15`:status==='Trial'?`${t.accent}15`:`${t.textFaint}15`,
                            color:status==='Active'?t.success:status==='Trial'?t.accent:t.textFaint,
                          }}>{status}</span>
                          <p style={{fontSize:'14px',fontWeight:700,color:t.success,minWidth:'48px',textAlign:'right'}}>{credit}</p>
                          {/* Remind button - only for inactive referrals with whatsapp */}
                          {isInactive&&waNumber&&(
                            <a href={`https://wa.me/${waNumber}?text=${encodeURIComponent(waMsg)}`}
                              target="_blank" rel="noopener noreferrer"
                              style={{
                                padding:'6px 12px',background:'#25D366',color:'#fff',
                                borderRadius:8,fontSize:11,fontWeight:700,textDecoration:'none',
                                display:'flex',alignItems:'center',gap:4,flexShrink:0,whiteSpace:'nowrap',
                              }}>
                              📲 Remind
                            </a>
                          )}
                          {isInactive&&!waNumber&&(
                            <span style={{fontSize:11,color:t.textFaint,flexShrink:0}}>No WhatsApp</span>
                          )}
                        </div>
                      );
                    })}
                  </>
                )
              }
              </div>
            </div>
          )}

          {/* ── SUBSCRIPTION ── */}
          {activeNav==='subscription'&&(()=>{
            const currentPlan   = (profile?.subscription_plan || 'trial').toLowerCase();
            const isPaidPlan    = ['basic','pro','elite'].includes(currentPlan);
            const expiresAt     = profile?.subscription_expires ? new Date(profile.subscription_expires) : null;
            const isExpired     = isPaidPlan && expiresAt && expiresAt < new Date();
            const isTrial       = currentPlan === 'trial';
            const walletCredits = Number(profile?.credits || dashStats.credits || 0);

            // Status: Trial (only for trial plan), Active (paid + not expired), Expired (paid + past expiry)
            const planStatus  = isTrial ? 'Trial' : isExpired ? 'Expired' : 'Active';
            const statusColor = planStatus==='Active' ? t.success
                              : planStatus==='Expired' ? t.danger
                              : t.accent; // Trial = accent blue

            const nextBillingDisplay = expiresAt
              ? expiresAt.toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})
              : null;

            // Plans from admin site_settings - canonical order enforced
            const plansJson       = siteSettings?.plans_json || {};
            const CANONICAL_ORDER = ['basic','pro','elite']; // fixed hierarchy regardless of price
            const allPlans        = CANONICAL_ORDER
              .filter(key => plansJson[key]?.price)
              .map(key => ({
                key,
                name:     plansJson[key]?.name     || key.charAt(0).toUpperCase()+key.slice(1),
                price:    Number(plansJson[key]?.price),
                features: Array.isArray(plansJson[key]?.features) ? plansJson[key].features : [],
                tagline:  plansJson[key]?.tagline  || '',
                popular:  plansJson[key]?.popular  || false,
              }));

            const currentPlanData = allPlans.find(p=>p.key===currentPlan) || null;
            const currentPrice    = currentPlanData?.price || 0;
            const creditApplied   = Math.min(walletCredits, currentPrice);
            const amountCharged   = Math.max(0, currentPrice - creditApplied);

            const planOrder       = ['trial','basic','pro','elite']; // always fixed
            const currentIdx      = planOrder.indexOf(currentPlan);
            const upgradablePlans = allPlans.filter(p=>planOrder.indexOf(p.key)>currentIdx);
            const downgradePlans  = allPlans.filter(p=>planOrder.indexOf(p.key)<currentIdx);

            // Days remaining for trial or paid plan
            const daysRemaining = expiresAt && !isExpired
              ? Math.ceil((expiresAt - new Date()) / (1000*60*60*24))
              : null;

            return (
            <div>
              <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Subscription</h1>
              <p style={{color:t.textMuted,fontSize:'14px',marginBottom:'16px'}}>Manage your plan and billing</p>

              <div style={{display:'flex',gap:12,alignItems:'flex-start',padding:'14px 16px',background:`${t.danger}18`,border:`1.5px solid ${t.danger}`,borderRadius:12,marginBottom:'24px'}}>
                <span style={{fontSize:20,flexShrink:0,lineHeight:1}}>🏦</span>
                <p style={{fontSize:'13px',color:t.text,lineHeight:1.6,margin:0}}>
                  <strong style={{color:t.danger}}>Note for UBA customers:</strong> United Bank for Africa is currently unable to complete transfers to our payment processor. If you bank with UBA, please use a different bank to complete this payment.
                </p>
              </div>

              {/* Payment status (success + failed) now renders as a floating
                  toast near the top of this component, regardless of which
                  tab the user is on - see below, right after the JSX return. */}

              {/* Current Plan Card */}
              <div style={{
                ...card, marginBottom:24,
                background: planStatus==='Active'
                  ? (resolved==='dark'?'linear-gradient(135deg,rgba(34,197,94,0.08),rgba(16,185,129,0.04))':'linear-gradient(135deg,rgba(22,163,74,0.06),rgba(16,185,129,0.03))')
                  : planStatus==='Expired'
                  ? (resolved==='dark'?'linear-gradient(135deg,rgba(239,68,68,0.08),rgba(220,38,38,0.04))':'linear-gradient(135deg,rgba(220,38,38,0.05),rgba(239,68,68,0.02))')
                  : (resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.10),rgba(30,64,175,0.06))':'linear-gradient(135deg,rgba(37,99,235,0.06),rgba(30,64,175,0.03))'),
                border:`1px solid ${statusColor}30`,
              }}>
                <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:16,alignItems:'flex-start'}}>
                  <div style={{flex:1}}>
                    <span style={{...sectionLabel,color:statusColor}}>Current Plan</span>
                    <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:10,flexWrap:'wrap'}}>
                      <h2 style={{fontSize:28,fontWeight:900,color:t.text}}>
                        {isTrial ? 'Free Trial' : (currentPlanData?.name || currentPlan.charAt(0).toUpperCase()+currentPlan.slice(1))}
                      </h2>
                      <span style={{
                        background:`${statusColor}18`,color:statusColor,
                        fontSize:12,fontWeight:700,padding:'4px 14px',borderRadius:20,
                        border:`1px solid ${statusColor}30`,
                      }}>
                        {planStatus==='Active'?'✓ Active':planStatus==='Expired'?'⚠️ Expired':'⏳ Trial'}
                      </span>
                    </div>

                    {/* Paid plan price */}
                    {isPaidPlan&&(
                      <p style={{fontSize:24,fontWeight:900,color:statusColor,marginBottom:12}}>
                        ₦{Number(currentPrice).toLocaleString('en-NG')}
                        <span style={{fontSize:14,color:t.textMuted,fontWeight:400}}>/month</span>
                      </p>
                    )}

                    <div style={{display:'flex',flexDirection:'column',gap:7}}>
                      {/* Expiry / Next billing */}
                      {nextBillingDisplay&&(
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <span style={{fontSize:13,color:t.textMuted}}>
                            {isExpired?'⚠️ Expired on:':isTrial?'⏳ Trial ends:':'📅 Next billing:'}
                          </span>
                          <span style={{fontSize:13,fontWeight:600,color:isExpired?t.danger:t.text}}>
                            {nextBillingDisplay}
                            {daysRemaining!==null&&!isExpired&&(
                              <span style={{fontSize:11,color:t.textMuted,fontWeight:400,marginLeft:6}}>
                                ({daysRemaining} day{daysRemaining!==1?'s':''} remaining)
                              </span>
                            )}
                          </span>
                        </div>
                      )}

                      {/* Billing breakdown for paid plans */}
                      {isPaidPlan&&!isExpired&&(<>
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <span style={{fontSize:13,color:t.textMuted}}>💳 Plan amount:</span>
                          <span style={{fontSize:13,fontWeight:600,color:t.text}}>₦{Number(currentPrice).toLocaleString('en-NG')}</span>
                        </div>
                        {walletCredits>0&&creditApplied>0&&(
                          <div style={{display:'flex',alignItems:'center',gap:8}}>
                            <span style={{fontSize:13,color:t.textMuted}}>💰 Wallet credit:</span>
                            <span style={{fontSize:13,fontWeight:600,color:t.success}}>- ₦{Number(creditApplied).toLocaleString('en-NG')}</span>
                          </div>
                        )}
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <span style={{fontSize:13,color:t.textMuted}}>💵 Next charge:</span>
                          <span style={{fontSize:14,fontWeight:700,color:t.accent}}>₦{Number(amountCharged).toLocaleString('en-NG')}</span>
                        </div>
                      </>)}

                      {/* Wallet balance notice */}
                      {walletCredits>0&&(
                        <div style={{marginTop:4,padding:'8px 12px',background:`${t.success}10`,border:`1px solid ${t.success}20`,borderRadius:8,fontSize:12,color:t.success,fontWeight:600}}>
                          💰 Wallet balance: ₦{Number(walletCredits).toLocaleString('en-NG')}, applied automatically at next billing
                        </div>
                      )}

                      {/* Trial ending warning */}
                      {isTrial&&nextBillingDisplay&&!isExpired&&daysRemaining!==null&&daysRemaining<=3&&(
                        <div style={{marginTop:4,padding:'10px 12px',background:`${t.danger}10`,border:`1px solid ${t.danger}25`,borderRadius:8,fontSize:12,color:t.danger,fontWeight:700}}>
                          🚨 Trial ends in {daysRemaining} day{daysRemaining!==1?'s':''}! Upgrade now to keep access.
                        </div>
                      )}
                      {isTrial&&nextBillingDisplay&&!isExpired&&daysRemaining!==null&&daysRemaining>3&&(
                        <div style={{marginTop:4,padding:'8px 12px',background:`${t.gold}10`,border:`1px solid ${t.gold}20`,borderRadius:8,fontSize:12,color:t.gold,fontWeight:600}}>
                          ⚡ Trial ends {nextBillingDisplay}, choose a plan below to keep access
                        </div>
                      )}

                      {/* Expired warning */}
                      {isExpired&&(
                        <div style={{marginTop:4,padding:'10px 12px',background:`${t.danger}10`,border:`1px solid ${t.danger}25`,borderRadius:8,fontSize:12,color:t.danger,fontWeight:700}}>
                          ⚠️ Your {currentPlanData?.name||currentPlan} plan expired on {nextBillingDisplay}. Renew below to restore access.
                        </div>
                      )}
                    </div>

                    {/* Current plan features */}
                    {currentPlanData?.features?.length>0&&(
                      <div style={{marginTop:14,display:'flex',flexWrap:'wrap',gap:6}}>
                        {currentPlanData.features.map((f,i)=>(
                          <span key={i} style={{fontSize:11,fontWeight:600,padding:'3px 10px',borderRadius:20,background:`${statusColor}10`,color:statusColor,border:`1px solid ${statusColor}20`}}>✓ {f}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Cancellation is a support-handled action, not an in-app one - labeled
                      and behaves that way honestly rather than looking like a live toggle. */}
                  {isPaidPlan&&!isExpired&&(
                    <button onClick={()=>{
                      alert(`To cancel your ${currentPlanData?.name||currentPlan} plan, email support@vipremota.com. You'll retain access until ${nextBillingDisplay||'the end of your billing period'}, and we'll process it within 24 hours.`);
                    }} style={{
                      padding:'9px 18px',background:'none',border:`1.5px solid ${t.danger}`,
                      borderRadius:10,cursor:'pointer',fontSize:13,fontWeight:600,
                      color:t.danger,fontFamily:'inherit',flexShrink:0,transition:'all 0.2s',
                    }}
                    onMouseEnter={e=>e.currentTarget.style.background=`${t.danger}10`}
                    onMouseLeave={e=>e.currentTarget.style.background='none'}>
                      Contact Support to Cancel
                    </button>
                  )}
                </div>
              </div>

              {/* Upgrade Plans - plans above current */}
              {upgradablePlans.length>0&&(<>
                <span style={sectionLabel}>
                  {isTrial||isExpired ? '🚀 Choose Your Plan' : '⬆️ Upgrade Your Plan'}
                </span>
                <div className="dash-two-col" style={{display:'grid',gridTemplateColumns:`repeat(${Math.min(upgradablePlans.length,2)},1fr)`,gap:20,marginBottom:24}}>
                  {upgradablePlans.map(plan=>{
                    const isPro   = plan.key==='pro';
                    const isElite = plan.key==='elite';
                    return (
                      <div key={plan.key} style={{
                        ...card,position:'relative',overflow:'hidden',
                        background:isPro?`linear-gradient(145deg,${t.accent},#1E40AF)`:t.bgCard,
                        border:isPro?'1px solid transparent':isElite?`1px solid ${t.gold}40`:`1px solid ${t.border}`,
                        boxShadow:isPro?`0 16px 48px ${t.accent}35`:isElite?`0 8px 24px ${t.gold}20`:'none',
                      }}>
                        {isElite&&<div style={{position:'absolute',top:0,left:0,right:0,height:'3px',background:`linear-gradient(90deg,${t.gold},#FBBF24,${t.gold})`}}/>}
                        {isPro&&<div style={{position:'absolute',inset:0,pointerEvents:'none',background:'linear-gradient(135deg,rgba(255,255,255,0.07),transparent 60%)'}}/>}
                        {plan.popular&&<div style={{position:'absolute',top:12,right:12,background:t.gold,color:'#fff',fontSize:11,fontWeight:800,padding:'3px 8px',borderRadius:20,textTransform:'uppercase',letterSpacing:'0.5px'}}>Most Popular</div>}

                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'2px',textTransform:'uppercase',color:isPro?'rgba(255,255,255,0.6)':isElite?t.gold:t.textMuted,marginBottom:8,paddingTop:isElite?6:0}}>
                          {isElite?'👑 ':''}{plan.name}
                        </p>
                        <p style={{fontSize:32,fontWeight:900,marginBottom:4,color:isPro?'#fff':t.text}}>
                          ₦{Number(plan.price).toLocaleString('en-NG')}
                          <span style={{fontSize:14,fontWeight:400,color:isPro?'rgba(255,255,255,0.6)':t.textFaint}}> /mo</span>
                        </p>
                        {plan.tagline&&<p style={{fontSize:13,color:isPro?'rgba(255,255,255,0.75)':t.textMuted,marginBottom:16,lineHeight:1.5}}>{plan.tagline}</p>}
                        <div style={{marginBottom:20}}>
                          {plan.features.map((f,fi)=>(
                            <div key={fi} style={{display:'flex',gap:8,alignItems:'center',marginBottom:8}}>
                              <span style={{color:isPro?'#fff':isElite?t.gold:t.success,fontSize:12,flexShrink:0}}>✓</span>
                              <span style={{fontSize:13,color:isPro?'rgba(255,255,255,0.85)':t.text}}>{f}</span>
                            </div>
                          ))}
                        </div>
                        <button onClick={()=>handleUpgrade({key:plan.key,name:plan.name,price:plan.price,amount:plan.price,features:plan.features})} style={{
                          width:'100%',padding:13,fontSize:15,fontWeight:700,cursor:'pointer',
                          fontFamily:'inherit',borderRadius:10,border:'none',
                          background:isPro?'#fff':isElite?`linear-gradient(135deg,${t.gold},#FBBF24)`:t.accent,
                          color:isPro?t.accent:'#fff',
                          boxShadow:isElite?`0 4px 16px ${t.gold}40`:isPro?'none':`0 4px 16px ${t.accent}40`,
                        }}>
                          {isExpired?`Renew with ${plan.name} →`:`Upgrade to ${plan.name} →`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>)}

              {/* Downgrade Options */}
              {downgradePlans.length>0&&!isExpired&&(
                <div style={{...card,marginBottom:24,background:t.bgSecondary}}>
                  <p style={{fontSize:11,fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:12}}>⬇️ Downgrade Options</p>
                  <div style={{display:'flex',flexDirection:'column',gap:10}}>
                    {downgradePlans.map(plan=>(
                      <div key={plan.key} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'12px 16px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:12,flexWrap:'wrap'}}>
                        <div>
                          <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:2}}>{plan.name}</p>
                          <p style={{fontSize:13,color:t.textMuted}}>₦{Number(plan.price).toLocaleString('en-NG')}/month · Takes effect at end of billing period</p>
                        </div>
                        <button onClick={()=>handleUpgrade({key:plan.key,name:plan.name,price:plan.price,amount:plan.price,features:plan.features})}
                          style={{padding:'9px 18px',background:'none',border:`1.5px solid ${t.border}`,borderRadius:10,cursor:'pointer',fontSize:13,fontWeight:600,color:t.textMuted,fontFamily:'inherit',transition:'all 0.2s'}}
                          onMouseEnter={e=>{e.currentTarget.style.borderColor=t.accent;e.currentTarget.style.color=t.accent;}}
                          onMouseLeave={e=>{e.currentTarget.style.borderColor=t.border;e.currentTarget.style.color=t.textMuted;}}>
                          Downgrade to {plan.name}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Billing Notice */}
              <div style={{...card,background:t.bgSecondary}}>
                <p style={{fontSize:11,fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:12}}>📋 Billing Information</p>
                {[
                  'Payments are processed securely via Flutterwave.',
                  'Wallet credits (earned from referrals) are applied automatically at next billing.',
                  'Credits are non-withdrawable - they only offset your subscription cost.',
                  'Upgrading takes effect immediately after successful payment.',
                  'Downgrading takes effect at the end of your current billing period.',
                  'To cancel, click the Cancel Plan button above or email support@vipremota.com.',
                ].map((line,i)=>(
                  <p key={i} style={{fontSize:13,color:t.textMuted,lineHeight:1.7}}>• {line}</p>
                ))}
              </div>
            </div>
            );
          })()}

          {/* ── SETTINGS ── */}
          {activeNav==='settings'&&profileLoading&&(
            <div style={{...card,textAlign:'center',padding:'48px'}}><p style={{color:t.textMuted}}>Loading…</p></div>
          )}
          {activeNav==='settings'&&!profileLoading&&(()=>{
            const checklist = [
              {label:'Full name',            done:!!profile?.name,                              tab:'profile'},
              {label:'Email address',        done:!!profile?.email,                             tab:'profile'},
              {label:'WhatsApp number',       done:!!profile?.whatsapp,                          tab:'profile'},
              {label:'Country',               done:!!profile?.country,                           tab:'profile'},
              {label:'LinkedIn URL',          done:!!profile?.linkedin_url,                      tab:'profile'},
              {label:'Professional headline', done:!!(profile?.headline||profile?.job_headline), tab:'career'},
              {label:'Job categories',        done:!!profile?.job_categories?.length,            tab:'career'},
              {label:'Skills',                done:!!profile?.skills?.length,                    tab:'career'},
              {label:'Experience level',      done:!!profile?.experience_level,                  tab:'career'},
              {label:'Work experience',       done:!!profile?.experience?.length,                tab:'experience'},
              {label:'Education',             done:!!profile?.education?.length,                 tab:'education'},
            ];
            const checks   = checklist.map(c=>c.done);
            const missing  = checklist.filter(c=>!c.done);
            const doneCt   = checklist.length-missing.length;
            const pct      = Math.round((doneCt/checklist.length)*100);
            const pctColor = pct>=80?t.success:pct>=50?t.accent:t.gold;

            const calcStrength = (pw) => {
              if (!pw) return {score:0,label:'',color:'transparent',width:'0%'};
              let s = 0;
              if (pw.length >= 8)  s++;
              if (pw.length >= 12) s++;
              if (/[A-Z]/.test(pw)) s++;
              if (/[0-9]/.test(pw)) s++;
              if (/[^A-Za-z0-9]/.test(pw)) s++;
              if (s<=1) return {score:s,label:'Weak',        color:'#EF4444',width:'20%'};
              if (s<=2) return {score:s,label:'Fair',        color:'#F97316',width:'40%'};
              if (s<=3) return {score:s,label:'Good',        color:'#F59E0B',width:'65%'};
              if (s<=4) return {score:s,label:'Strong',      color:'#22C55E',width:'85%'};
              return             {score:s,label:'Very Strong',color:'#16A34A',width:'100%'};
            };
            const strength = calcStrength(pwForm.newPw);

            const SETTING_TABS = [
              {id:'profile',       icon:'👤', label:'Profile'},
              {id:'career',        icon:'💼', label:'Career'},
              {id:'experience',    icon:'🧳', label:'Experience'},
              {id:'education',     icon:'🎓', label:'Education'},
              {id:'notifications', icon:'🔔', label:'Alerts'},
              {id:'security',      icon:'🔐', label:'Security'},
              // Hidden once already an approved influencer, nothing left to apply for.
              ...(isInfluencer ? [] : [{id:'influencer', icon:'👑', label:'Influencer'}]),
            ];

            const inputStyle = {
              width:'100%',padding:'11px 14px',background:t.bgSecondary,
              border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,
              fontSize:'14px',outline:'none',fontFamily:'inherit',boxSizing:'border-box',
            };
            const labelStyle = {fontSize:'13px',fontWeight:600,color:t.textMuted,display:'block',marginBottom:'6px'};
            const fieldWrap  = {marginBottom:'16px'};

            const handleSaveProfile = async () => {
              setProfileSaving(true); setProfileSaved(false); setProfileSaveError('');
              try {
                const token = localStorage.getItem('vr-token');
                const res = await fetch(`${API}/api/profile`,{
                  method:'PUT',
                  headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                  body: JSON.stringify(editProfile),
                });
                if (!res.ok) throw new Error('Save failed');
                // Reflect the saved fields immediately so the profile completion
                // percentage and checklist update right away, without waiting
                // for a full page reload or navigation-triggered refetch.
                setProfile(p=>({...p, ...editProfile}));
                if (editProfile.headline || editProfile.job_headline) {
                  localStorage.setItem('vr-headline', editProfile.headline || editProfile.job_headline || '');
                }
                setProfileSaved(true);
                setTimeout(()=>setProfileSaved(false),3000);
              } catch(e){ setProfileSaveError('Could not save your profile. Please try again.'); }
              setProfileSaving(false);
            };

            const addSkill = () => {
              const val = skillInput.trim();
              if (!val) return;
              const tags = val.split(',').map(s=>s.trim()).filter(s=>s && !editProfile.skills.includes(s));
              if (tags.length) setEditProfile(p=>({...p, skills:[...(p.skills||[]), ...tags]}));
              setSkillInput('');
            };
            const removeSkill = (sk) => setEditProfile(p=>({...p, skills:(p.skills||[]).filter(s=>s!==sk)}));
            const toggleJobCategory = (label) => {
              setEditProfile(p=>{
                const current = p.job_categories||[];
                return { ...p, job_categories: current.includes(label) ? current.filter(c=>c!==label) : [...current, label] };
              });
            };
            // Generic version of the toggle above, reused for Job Type and
            // Remote Setup - both multi-select for the same reason
            // job_categories is: a job seeker can genuinely be open to more
            // than one at once.
            const toggleArrField = (field, val) => {
              setEditProfile(p=>{
                const current = p[field]||[];
                return { ...p, [field]: current.includes(val) ? current.filter(c=>c!==val) : [...current, val] };
              });
            };

            const updateWorkExpRow = (i,key,val) => setWorkExperienceDraft(rows=>rows.map((r,idx)=>idx===i?{...r,[key]:val}:r));
            const addWorkExpRow = () => setWorkExperienceDraft(rows=>[...rows,{ job_title:'', company:'', start_date:'', end_date:'', is_current:false, is_remote:false, responsibilities:'', achievements:'', tools_used:'' }]);
            const removeWorkExpRow = (i) => setWorkExperienceDraft(rows=>rows.filter((_,idx)=>idx!==i));
            // For users with no traditional employer: fills the row with an
            // honest "Self-Directed / Independent" entry instead of a
            // fabricated company - same pattern as onboarding. Title is
            // seeded from their chosen niche so it reads as real, specific
            // practice, not a placeholder.
            const fillIndependentWorkExp = (i) => {
              const niche = editProfile.job_categories?.[0] || 'Professional';
              setWorkExperienceDraft(rows=>rows.map((r,idx)=>idx===i?{
                ...r,
                job_title: r.job_title.trim() || `Independent ${niche} Practice`,
                company: 'Self-Directed / Independent',
              }:r));
            };
            // AI draft for a single row - see achievementsController.js.
            // Keyed per-row so generating for one entry doesn't disable the
            // button on every other entry.
            const generateAchievementsForRow = async (i) => {
              const row = workExperienceDraft[i];
              if (!row.job_title.trim()) return;
              setAiExpLoading(prev=>({...prev,[i]:true}));
              try {
                const token = localStorage.getItem('vr-token');
                const careerContext = workExperienceDraft
                  .filter((r,idx)=>idx!==i && r.job_title.trim())
                  .map(r=>({ job_title:r.job_title, company:r.company }));
                const res = await fetch(`${API}/api/profile/experience/generate-achievements`,{
                  method:'POST', headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                  body: JSON.stringify({
                    job_title: row.job_title, company: row.company,
                    career_context: careerContext,
                    skills: profile?.skills || [],
                    existing_tools: row.tools_used,
                  }),
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.message||'Failed to generate');
                setWorkExperienceDraft(rows=>rows.map((r,idx)=>idx===i?{
                  ...r,
                  responsibilities: r.responsibilities || data.responsibilities,
                  achievements: data.achievements_text,
                  tools_used: r.tools_used || data.tools_used,
                }:r));
              } catch(e){ alert(e.message||'Could not generate achievements right now.'); }
              finally{ setAiExpLoading(prev=>({...prev,[i]:false})); }
            };
            const handleSaveExperience = async () => {
              setSavingExperience(true);
              setExperienceError('');
              try {
                const token = localStorage.getItem('vr-token');
                const entries = workExperienceDraft.filter(r=>r.job_title.trim()&&r.company.trim());
                const res = await fetch(`${API}/api/profile/experience`,{
                  method:'POST',
                  headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                  body: JSON.stringify({ entries }),
                });
                const data = await res.json().catch(()=>({}));
                if (!res.ok) throw new Error(data.message || 'Could not save your work experience. Please try again.');
                setProfile(p=>({...p, experience: data.experience || entries}));
                setExperienceSaved(true);
                setTimeout(()=>setExperienceSaved(false),3000);
              } catch(e){
                setExperienceError(e.message || 'Could not save your work experience. Please try again.');
              }
              setSavingExperience(false);
            };

            const updateEducationRow = (i,key,val) => setEducationDraft(rows=>rows.map((r,idx)=>idx===i?{...r,[key]:val}:r));
            const addEducationRow = () => setEducationDraft(rows=>[...rows,{ degree:'', field:'', institution:'', graduation_year:'' }]);
            const removeEducationRow = (i) => setEducationDraft(rows=>rows.filter((_,idx)=>idx!==i));
            const handleSaveEducation = async () => {
              setSavingEducation(true);
              setEducationError('');
              try {
                const token = localStorage.getItem('vr-token');
                const entries = educationDraft.filter(r=>r.degree.trim()&&r.institution.trim());
                const res = await fetch(`${API}/api/profile/education`,{
                  method:'POST',
                  headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                  body: JSON.stringify({ entries }),
                });
                const data = await res.json().catch(()=>({}));
                if (!res.ok) throw new Error(data.message || 'Could not save your education. Please try again.');
                setProfile(p=>({...p, education: data.education || entries}));
                setEducationSaved(true);
                setTimeout(()=>setEducationSaved(false),3000);
              } catch(e){
                setEducationError(e.message || 'Could not save your education. Please try again.');
              }
              setSavingEducation(false);
            };

            return (
            <div>
              <div style={{marginBottom:24}}>
                <h1 style={{fontSize:22,fontWeight:800,color:t.text,marginBottom:4}}>Settings</h1>
                <p style={{color:t.textMuted,fontSize:14}}>Manage your profile, preferences and account security</p>
              </div>

              {/* Profile completion banner - same missing-field pills as the Dashboard, but jump straight to the right Settings tab since we're already here */}
              {pct<100?(
                <div style={{
                  background:resolved==='dark'?`${pctColor}10`:`${pctColor}08`,
                  border:`1px solid ${pctColor}30`,borderRadius:14,
                  padding:'16px 18px',marginBottom:20,
                }}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10,gap:12,flexWrap:'wrap'}}>
                    <div style={{flex:1,minWidth:200}}>
                      <span style={{fontSize:14,fontWeight:800,color:t.text}}>👤 Complete your profile ({pct}%)</span>
                      <p style={{fontSize:12,color:t.textMuted,marginTop:2}}>Every field you complete trains our AI to match you with sharper precision, and to write resumes and cover letters that sound like you, not a template.</p>
                    </div>
                    <span style={{fontSize:12,fontWeight:700,color:pctColor,flexShrink:0}}>{missing.length} field{missing.length!==1?'s':''} left</span>
                  </div>
                  <div style={{height:6,background:t.border,borderRadius:3,overflow:'hidden',marginBottom:12}}>
                    <div style={{width:`${pct}%`,height:'100%',background:`linear-gradient(90deg,${pctColor},${pct>=80?'#16A34A':pct>=50?'#7C3AED':'#F97316'})`,borderRadius:3,transition:'width 0.5s'}}/>
                  </div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
                    {missing.map(m=>(
                      <button key={m.label} onClick={()=>setSettingsTab(m.tab)} style={{
                        fontSize:12,fontWeight:600,color:pctColor,background:`${pctColor}12`,border:`1px solid ${pctColor}30`,
                        borderRadius:20,padding:'6px 12px',cursor:'pointer',fontFamily:'inherit',
                      }}>+ {m.label}</button>
                    ))}
                  </div>
                </div>
              ):(
                <div style={{background:`${t.success}08`,border:`1px solid ${t.success}30`,borderRadius:14,padding:'12px 18px',marginBottom:20,display:'flex',alignItems:'center',gap:10}}>
                  <span style={{fontSize:16}}>✅</span>
                  <span style={{fontSize:13,fontWeight:700,color:t.text}}>Profile 100% complete</span>
                  <span style={{fontSize:12,color:t.textMuted}}>All fields are filled. Review or update anything below anytime.</span>
                </div>
              )}

              {/* Tab bar - horizontally scrollable on narrow screens, with a
                  fade on each edge as a visible hint that there's more to
                  scroll to (a plain overflow:auto with no cue reads as "the
                  list just ends here" on mobile). */}
              <div className="dash-settings-tabbar-wrap">
                <div ref={settingsTabBarRef} className="dash-settings-tabbar">
                  {SETTING_TABS.map(tab=>(
                    <button key={tab.id} data-tab={tab.id} onClick={()=>setSettingsTab(tab.id)} className="dash-settings-tab" style={{
                      border:`1.5px solid ${settingsTab===tab.id?t.accent:t.border}`,
                      background:settingsTab===tab.id?t.accent:'none',
                      color:settingsTab===tab.id?'#fff':t.textMuted,
                    }}>
                      <span style={{fontSize:15}}>{tab.icon}</span>{tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── TAB: PROFILE ── */}
              {settingsTab==='profile'&&(
                <div style={{display:'flex',flexDirection:'column',gap:20}}>
                  <div style={card}>
                    <div style={{display:'flex',alignItems:'center',gap:16,marginBottom:24,paddingBottom:20,borderBottom:`1px solid ${t.border}`}}>
                      <div style={{width:72,height:72,borderRadius:'50%',flexShrink:0,
                        background:`linear-gradient(135deg,${t.accent},#7C3AED)`,
                        display:'flex',alignItems:'center',justifyContent:'center',
                        fontWeight:800,fontSize:28,color:'#fff',
                      }}>{(editProfile.name||profile?.name||'U')[0].toUpperCase()}</div>
                      <div>
                        <p style={{fontSize:16,fontWeight:800,color:t.text,marginBottom:3}}>{editProfile.name||profile?.name||'User'}</p>
                        <p style={{fontSize:12,color:t.textMuted,marginBottom:8}}>{profile?.email||''}</p>
                        <span style={{fontSize:11,fontWeight:700,color:t.accent,background:`${t.accent}18`,padding:'3px 10px',borderRadius:20}}>
                          {(profile?.subscription_plan||'Trial').toUpperCase()} PLAN
                        </span>
                      </div>
                    </div>

                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:'0 20px'}}>
                      {[
                        {key:'name',          label:'Full Name',         placeholder:'Your full name',                   required:true},
                        {key:'whatsapp',      label:'WhatsApp Number',   placeholder:'+234 800 000 0000',                required:true},
                        {key:'country',       label:'Country',           placeholder:'e.g. Nigeria',                     required:true},
                        {key:'linkedin_url',  label:'LinkedIn URL',      placeholder:'https://linkedin.com/in/yourname', required:true},
                        {key:'portfolio_url', label:'Portfolio / Website',placeholder:'https://yourportfolio.com',       required:false},
                      ].map(f=>{
                        // Locked from the moment an influencer application is
                        // submitted (pending or approved) - the bank-payout
                        // identity check compares a verified account name
                        // against this exact field, so letting it change
                        // afterward would let someone route around that
                        // fraud check. Enforced server-side too (see
                        // profileController.js updateProfile), this is just
                        // making the lock visible instead of a silent no-op.
                        const nameLocked = f.key==='name' && ['pending','approved'].includes(profile?.inf_application_status);
                        return (
                        <div key={f.key} style={fieldWrap}>
                          <label style={labelStyle}>{f.label} {f.required&&!editProfile[f.key]&&<span style={{color:t.danger}}>*</span>}</label>
                          <div style={{display:'flex',alignItems:'center',gap:8}}>
                            <input
                              value={editProfile[f.key]||''}
                              onChange={e=>setEditProfile(p=>({...p,[f.key]:f.key==='whatsapp'?sanitizeWhatsapp(e.target.value):e.target.value}))}
                              placeholder={f.placeholder}
                              readOnly={f.key==='email'||nameLocked}
                              style={{...inputStyle,flex:1,...(nameLocked?{opacity:0.65,cursor:'not-allowed',background:t.bgSecondary}:{})}}
                              onFocus={e=>e.target.style.borderColor=t.accent}
                              onBlur={e=>e.target.style.borderColor=t.border}
                            />
                            {nameLocked ? <span title="Locked by your influencer application" style={{fontSize:15,flexShrink:0}}>🔒</span> : editProfile[f.key]&&<span style={{color:t.success,fontSize:16,flexShrink:0}}>✓</span>}
                          </div>
                          {nameLocked && <p style={{fontSize:11,color:t.textFaint,marginTop:4,lineHeight:1.5}}>🔒 Locked because you have an influencer application on file - this protects your payout account verification from being bypassed.</p>}
                        </div>
                        );
                      })}

                      {/* Email - read only */}
                      <div style={fieldWrap}>
                        <label style={labelStyle}>Email Address</label>
                        <input value={profile?.email||''} readOnly style={{...inputStyle,color:t.textMuted,cursor:'not-allowed',background:t.bgCard}}/>
                        <p style={{fontSize:11,color:t.textFaint,marginTop:5}}>Email cannot be changed. Contact support if needed.</p>
                      </div>
                    </div>

                    <div style={{display:'flex',alignItems:'center',gap:12,marginTop:4,flexWrap:'wrap'}}>
                      <button onClick={handleSaveProfile} disabled={profileSaving} className="dash-btn-primary" style={{minWidth:140,opacity:profileSaving?0.7:1}}>
                        {profileSaving?'⏳ Saving...':profileSaved?'✅ Saved!':'Save Profile'}
                      </button>
                      <button onClick={()=>setShowPwModal(true)} className="dash-btn-outline">🔐 Change Password</button>
                      {profileSaveError&&<p style={{width:'100%',fontSize:13,color:t.danger,fontWeight:600,marginTop:4}}>⚠️ {profileSaveError}</p>}
                      {profileSaved&&<span style={{fontSize:13,color:t.success,fontWeight:600}}>Changes saved successfully.</span>}
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB: CAREER ── */}
              {settingsTab==='career'&&(
                <div style={{display:'flex',flexDirection:'column',gap:20}}>
                  <div style={card}>
                    <span style={sectionLabel}>Career & Job Preferences</span>
                    <p style={{fontSize:12,color:t.textMuted,marginBottom:16,marginTop:-8}}>What kind of role you want, how you work, and what you're skilled at all power your job matching and every AI-generated document.</p>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(240px,1fr))',gap:'0 20px'}}>

                      <div style={{...fieldWrap,gridColumn:'1/-1'}}>
                        <label style={labelStyle}>Professional Headline {!(editProfile.headline||editProfile.job_headline)&&<span style={{color:t.danger}}>*</span>}</label>
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <input
                            value={editProfile.headline||editProfile.job_headline||''}
                            onChange={e=>setEditProfile(p=>({...p,headline:e.target.value,job_headline:e.target.value}))}
                            placeholder="e.g. Senior React Developer | Remote-first"
                            style={{...inputStyle,flex:1}}
                            onFocus={e=>e.target.style.borderColor=t.accent}
                            onBlur={e=>e.target.style.borderColor=t.border}
                          />
                          {(editProfile.headline||editProfile.job_headline)&&<span style={{color:t.success,fontSize:16,flexShrink:0}}>✓</span>}
                        </div>
                      </div>

                      {/* Experience Level */}
                      <div style={{...fieldWrap,gridColumn:'1/-1'}}>
                        <label style={labelStyle}>Experience Level {!editProfile.experience_level&&<span style={{color:t.danger}}>*</span>}</label>
                        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:8}}>
                          {SETTINGS_EXP_LEVELS.map(lvl=>(
                            <button key={lvl.val} onClick={()=>setEditProfile(p=>({...p,experience_level:lvl.val,years_experience:lvl.sub}))} style={{
                              padding:'10px 12px',borderRadius:10,cursor:'pointer',fontFamily:'inherit',textAlign:'left',
                              border:`1.5px solid ${editProfile.experience_level===lvl.val?t.accent:t.border}`,
                              background:editProfile.experience_level===lvl.val?`${t.accent}12`:t.bgSecondary,
                            }}>
                              <div style={{fontSize:13,fontWeight:700,color:editProfile.experience_level===lvl.val?t.accent:t.text}}>{lvl.label}</div>
                              <div style={{fontSize:11,color:t.textMuted}}>{lvl.sub}</div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Job Type - multi-select: a job seeker can genuinely
                          be open to more than one at once */}
                      <div style={fieldWrap}>
                        <label style={labelStyle}>Job Type <span style={{color:t.textFaint,fontWeight:400}}>(select all you're open to)</span></label>
                        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                          {SETTINGS_CONTRACT_TYPES.map(ct=>{
                            const active = (editProfile.contract_types||[]).includes(ct);
                            return (
                              <button key={ct} onClick={()=>toggleArrField('contract_types',ct)} style={{
                                display:'flex',alignItems:'center',gap:5,
                                padding:'8px 12px',borderRadius:20,fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                                border:`1.5px solid ${active?t.accent:t.border}`,
                                background:active?`${t.accent}12`:t.bgSecondary,
                                color:active?t.accent:t.textMuted,
                              }}>{active&&<span style={{fontSize:11}}>✓</span>}{ct}</button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Remote Setup - multi-select, same reasoning */}
                      <div style={fieldWrap}>
                        <label style={labelStyle}>Remote Setup <span style={{color:t.textFaint,fontWeight:400}}>(select all you're open to)</span></label>
                        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                          {SETTINGS_REMOTE_SETUPS.map(rs=>{
                            const active = (editProfile.remote_setups||[]).includes(rs);
                            return (
                              <button key={rs} onClick={()=>toggleArrField('remote_setups',rs)} style={{
                                display:'flex',alignItems:'center',gap:5,
                                padding:'8px 12px',borderRadius:20,fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                                border:`1.5px solid ${active?t.accent:t.border}`,
                                background:active?`${t.accent}12`:t.bgSecondary,
                                color:active?t.accent:t.textMuted,
                              }}>{active&&<span style={{fontSize:11}}>✓</span>}{rs}</button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Timezone */}
                      <div style={fieldWrap}>
                        <label style={labelStyle}>Timezone</label>
                        <input
                          value={editProfile.timezone||''}
                          onChange={e=>setEditProfile(p=>({...p,timezone:e.target.value}))}
                          placeholder="e.g. WAT, GMT, EAT"
                          style={inputStyle}
                          onFocus={e=>e.target.style.borderColor=t.accent}
                          onBlur={e=>e.target.style.borderColor=t.border}
                        />
                      </div>

                      {/* Job categories */}
                      <div style={{...fieldWrap,gridColumn:'1/-1'}}>
                        <label style={labelStyle}>Job Categories {!editProfile.job_categories?.length&&<span style={{color:t.danger}}>*</span>}</label>
                        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                          {(Array.isArray(siteSettings?.job_categories_json) && siteSettings.job_categories_json.length
                            ? siteSettings.job_categories_json.filter(c=>c.active!==false).map(c=>({id:c.id||c.name,label:c.name}))
                            : DEFAULT_SETTINGS_JOB_CATEGORIES
                          ).map(cat=>{
                            const active = (editProfile.job_categories||[]).includes(cat.label);
                            return (
                              <button key={cat.id} onClick={()=>toggleJobCategory(cat.label)} style={{
                                padding:'7px 13px',borderRadius:20,fontSize:12,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
                                border:`1.5px solid ${active?t.accent:t.border}`,
                                background:active?`${t.accent}15`:t.bgSecondary,
                                color:active?t.accent:t.textMuted,
                              }}>{cat.label}{active?' ✓':''}</button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Skills */}
                      <div style={{...fieldWrap,gridColumn:'1/-1'}}>
                        <label style={labelStyle}>Skills {!editProfile.skills?.length&&<span style={{color:t.danger}}>*</span>}</label>
                        <div style={{display:'flex',gap:8,marginBottom:8}}>
                          <input
                            value={skillInput}
                            onChange={e=>setSkillInput(e.target.value)}
                            onKeyDown={e=>e.key==='Enter'&&(e.preventDefault(),addSkill())}
                            placeholder="e.g. React, Node.js (Enter or comma to add)"
                            style={{...inputStyle,flex:1}}
                          />
                          <button onClick={addSkill} className="dash-btn-outline" style={{padding:'0 16px'}}>Add</button>
                        </div>
                        {editProfile.skills?.length>0&&(
                          <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                            {editProfile.skills.map((s,i)=>(
                              <span key={i} style={{background:`${t.success}12`,color:t.success,fontSize:12,fontWeight:600,padding:'5px 12px',borderRadius:20,display:'flex',alignItems:'center',gap:6}}>
                                {s}<button type="button" onClick={()=>removeSkill(s)} aria-label={`Remove ${s}`} style={{background:'none',border:'none',color:'inherit',cursor:'pointer',fontSize:14,padding:'2px 4px',lineHeight:1,fontFamily:'inherit'}}>×</button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{marginTop:8}}>
                      <button onClick={handleSaveProfile} disabled={profileSaving} className="dash-btn-primary" style={{minWidth:140,opacity:profileSaving?0.7:1}}>
                        {profileSaving?'⏳ Saving...':profileSaved?'✅ Saved!':'Save Changes'}
                      </button>
                      {profileSaved&&<span style={{fontSize:13,color:t.success,fontWeight:600,marginLeft:12}}>Saved!</span>}
                      {profileSaveError&&<p style={{fontSize:13,color:t.danger,fontWeight:600,marginTop:8}}>⚠️ {profileSaveError}</p>}
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB: EXPERIENCE ── */}
              {settingsTab==='experience'&&(
                <div style={{display:'flex',flexDirection:'column',gap:20}}>
                  <div style={card}>
                    <span style={sectionLabel}>Work Experience</span>
                    <p style={{fontSize:12,color:t.textMuted,marginBottom:16,marginTop:-8}}>Any real role counts, freelance, volunteer or full-time. Our AI picks the most relevant entry for each job you apply to. Never invent a company you didn't actually work for: it can get flagged as fraud and end your application.</p>
                    <div style={{display:'flex',flexDirection:'column',gap:10}}>
                      {workExperienceDraft.map((row,i)=>(
                        <div key={i} style={{padding:'14px 16px',borderRadius:10,border:`1px solid ${t.border}`,background:t.bgSecondary}}>
                          <div className="dash-two-col" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
                            <input value={row.job_title} onChange={e=>updateWorkExpRow(i,'job_title',e.target.value)} placeholder="Job title" style={inputStyle}/>
                            <input value={row.company} onChange={e=>updateWorkExpRow(i,'company',e.target.value)} placeholder="Company" style={inputStyle}/>
                          </div>
                          <button onClick={()=>fillIndependentWorkExp(i)} type="button"
                            style={{background:'none',border:'none',padding:0,marginBottom:8,cursor:'pointer',fontSize:11,fontWeight:700,color:t.accent,fontFamily:'inherit'}}>
                            No traditional employer? Use "Self-Directed / Independent" instead →
                          </button>
                          <div className="dash-two-col" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
                            <input type="month" value={row.start_date} onChange={e=>updateWorkExpRow(i,'start_date',e.target.value)} style={inputStyle}/>
                            <input type="month" value={row.end_date} disabled={row.is_current} onChange={e=>updateWorkExpRow(i,'end_date',e.target.value)} style={{...inputStyle,opacity:row.is_current?0.5:1}}/>
                          </div>
                          <div style={{display:'flex',gap:16,flexWrap:'wrap',alignItems:'center'}}>
                            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:t.textMuted,cursor:'pointer'}}>
                              <input type="checkbox" checked={row.is_current} onChange={e=>updateWorkExpRow(i,'is_current',e.target.checked)}/> Currently working here
                            </label>
                            <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:t.textMuted,cursor:'pointer'}}>
                              <input type="checkbox" checked={row.is_remote} onChange={e=>updateWorkExpRow(i,'is_remote',e.target.checked)}/> Remote role
                            </label>
                            {workExperienceDraft.length>1&&(
                              <button onClick={()=>removeWorkExpRow(i)} style={{marginLeft:'auto',background:'none',border:'none',color:t.danger,cursor:'pointer',fontSize:12}}>Remove</button>
                            )}
                          </div>

                          <div style={{marginTop:12,paddingTop:12,borderTop:`1px solid ${t.border}`}}>
                            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:8,flexWrap:'wrap'}}>
                              <span style={{fontSize:12,fontWeight:700,color:t.text}}>Deliverables & Achievements</span>
                              <button onClick={()=>generateAchievementsForRow(i)} disabled={!row.job_title.trim()||aiExpLoading[i]}
                                title={!row.job_title.trim()?'Enter a job title first':'Craft achievements tailored to this exact job title and company'}
                                style={{
                                  display:'flex',alignItems:'center',gap:6,padding:'6px 12px',borderRadius:8,border:'none',
                                  background: !row.job_title.trim()?t.border:`linear-gradient(135deg,${t.accent},#7C3AED)`,
                                  color: !row.job_title.trim()?t.textMuted:'#fff',
                                  fontSize:11,fontWeight:700,cursor: !row.job_title.trim()||aiExpLoading[i]?'not-allowed':'pointer',
                                  fontFamily:'inherit',opacity:aiExpLoading[i]?0.7:1,
                                }}>
                                {aiExpLoading[i] ? '✨ Crafting…' : '✨ Auto-fill with VipRemota AI'}
                              </button>
                            </div>
                            <textarea value={row.achievements} onChange={e=>updateWorkExpRow(i,'achievements',e.target.value)}
                              placeholder={'• Reduced average response time by 40% across a 12-person support team\n• Processed $500K in monthly transactions with 99.9% accuracy\n• Built a knowledge base that cut repeat tickets by 25%'}
                              rows={6} style={{...inputStyle,resize:'vertical',lineHeight:1.65,marginBottom:8}}/>
                            <input value={row.tools_used} onChange={e=>updateWorkExpRow(i,'tools_used',e.target.value)} placeholder="Tools used, e.g. Zendesk, Excel, Salesforce" style={inputStyle}/>
                            <p style={{fontSize:11,color:t.textFaint,marginTop:5}}>💡 VipRemota AI writes achievements specific to this job title and company, informed by your other roles, not a generic template. Review it and add your own real numbers before saving.</p>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div style={{display:'flex',gap:10,marginTop:14,alignItems:'center',flexWrap:'wrap'}}>
                      <button onClick={addWorkExpRow} className="dash-btn-outline" style={{padding:'8px 16px',fontSize:12}}>+ Add another role</button>
                      <button onClick={handleSaveExperience} disabled={savingExperience} className="dash-btn-primary" style={{padding:'8px 16px',fontSize:12,opacity:savingExperience?0.7:1}}>
                        {savingExperience?'⏳ Saving...':experienceSaved?'✅ Saved!':'Save Work Experience'}
                      </button>
                      {experienceSaved&&<span style={{fontSize:13,color:t.success,fontWeight:600}}>Work experience saved successfully.</span>}
                    </div>
                    {experienceError&&<p style={{fontSize:13,color:t.danger,fontWeight:600,marginTop:8}}>⚠️ {experienceError}</p>}
                  </div>
                </div>
              )}

              {/* ── TAB: EDUCATION ── */}
              {settingsTab==='education'&&(
                <div style={{display:'flex',flexDirection:'column',gap:20}}>
                  <div style={card}>
                    <span style={sectionLabel}>Education</span>
                    <p style={{fontSize:12,color:t.textMuted,marginBottom:16,marginTop:-8}}>Degrees, certifications, and courses: add anything that rounds out a complete, professional CV.</p>
                    <div style={{display:'flex',flexDirection:'column',gap:10}}>
                      {educationDraft.map((row,i)=>(
                        <div key={i} style={{padding:'14px 16px',borderRadius:10,border:`1px solid ${t.border}`,background:t.bgSecondary}}>
                          <div className="dash-two-col" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
                            <input value={row.degree} onChange={e=>updateEducationRow(i,'degree',e.target.value)} placeholder="Degree (e.g. BSc Computer Science)" style={inputStyle}/>
                            <input value={row.field} onChange={e=>updateEducationRow(i,'field',e.target.value)} placeholder="Field of study" style={inputStyle}/>
                          </div>
                          <div className="dash-two-col" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
                            <input value={row.institution} onChange={e=>updateEducationRow(i,'institution',e.target.value)} placeholder="Institution" style={inputStyle}/>
                            <input value={row.graduation_year} onChange={e=>updateEducationRow(i,'graduation_year',e.target.value)} placeholder="Graduation year" style={inputStyle}/>
                          </div>
                          {educationDraft.length>1&&(
                            <button onClick={()=>removeEducationRow(i)} style={{background:'none',border:'none',color:t.danger,cursor:'pointer',fontSize:12}}>Remove</button>
                          )}
                        </div>
                      ))}
                    </div>
                    <div style={{display:'flex',gap:10,marginTop:14,alignItems:'center',flexWrap:'wrap'}}>
                      <button onClick={addEducationRow} className="dash-btn-outline" style={{padding:'8px 16px',fontSize:12}}>+ Add another entry</button>
                      <button onClick={handleSaveEducation} disabled={savingEducation} className="dash-btn-primary" style={{padding:'8px 16px',fontSize:12,opacity:savingEducation?0.7:1}}>
                        {savingEducation?'⏳ Saving...':educationSaved?'✅ Saved!':'Save Education'}
                      </button>
                      {educationSaved&&<span style={{fontSize:13,color:t.success,fontWeight:600}}>Education saved successfully.</span>}
                    </div>
                    {educationError&&<p style={{fontSize:13,color:t.danger,fontWeight:600,marginTop:8}}>⚠️ {educationError}</p>}
                  </div>
                </div>
              )}

              {/* ── TAB: NOTIFICATIONS ── */}
              {settingsTab==='notifications'&&(
                <div style={card}>
                  <span style={sectionLabel}>Notification Preferences</span>
                  <p style={{fontSize:13,color:t.textMuted,marginBottom:20,lineHeight:1.6}}>Control how and when VipRemota contacts you. Changes save instantly.</p>
                  {[
                    {key:'jobAlert',       label:'In-app Job Alerts',     desc:'Notify inside the dashboard when new matches are found', icon:'🔔'},
                    {key:'emailAlerts',    label:'Email Job Alerts',       desc:'Receive matching job digests to your email address',     icon:'📧'},
                    {key:'weeklyDigest',   label:'Weekly Digest',          desc:'One curated summary email every Monday morning',        icon:'📋'},
                    {key:'referralAlerts', label:'Referral Notifications', desc:'Notify when someone signs up with your referral link',  icon:'👥'},
                  ].map((n,i,arr)=>(
                    <div key={n.key} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:16,padding:'16px 0',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none'}}>
                      <div style={{display:'flex',gap:12,alignItems:'flex-start'}}>
                        <span style={{fontSize:20,marginTop:1,flexShrink:0}}>{n.icon}</span>
                        <div>
                          <p style={{fontSize:14,fontWeight:600,color:t.text,marginBottom:3}}>{n.label}</p>
                          <p style={{fontSize:12,color:t.textMuted,lineHeight:1.5}}>{n.desc}</p>
                        </div>
                      </div>
                      <button onClick={async()=>{
                        const newVal=!notifToggles[n.key];
                        setNotifToggles(p=>({...p,[n.key]:newVal}));
                        try{
                          const token=localStorage.getItem('vr-token');
                          const fm={jobAlert:'notif_job_alerts',emailAlerts:'notif_email_alerts',weeklyDigest:'notif_weekly_digest',referralAlerts:'notif_referral_alerts'};
                          await fetch(`${API}/api/profile`,{method:'PUT',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({[fm[n.key]]:newVal})});
                        }catch{}
                      }} style={{width:48,height:26,borderRadius:13,border:'none',cursor:'pointer',flexShrink:0,background:notifToggles[n.key]?t.accent:t.border,transition:'background 0.2s',position:'relative'}}>
                        <div style={{position:'absolute',top:3,left:notifToggles[n.key]?'calc(100% - 22px)':3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left 0.2s',boxShadow:'0 1px 4px rgba(0,0,0,0.25)'}}/>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* ── TAB: SECURITY ── */}
              {settingsTab==='security'&&(
                <div style={{display:'flex',flexDirection:'column',gap:20}}>
                  <div style={card}>
                    <span style={sectionLabel}>Account Security</span>
                    {[
                      {icon:'🔐',label:'Password',                desc:'Protect your account with a strong password',          action:'Change Password', onClick:()=>setShowPwModal(true), color:t.accent},
                      {icon:'📧',label:'Email Verification',      desc:profile?.is_verified?'Verified ✅':'Not yet verified',  action:profile?.is_verified?null:'Verify Now', onClick:()=>setShowVerifyModal(true), color:profile?.is_verified?t.success:t.gold},
                      {icon:'📧',label:'Email Address',           desc:profile?.email||'Not set',                              action:null,                                                color:t.textMuted},
                    ].map((item,i,arr)=>(
                      <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'18px 0',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none',flexWrap:'wrap',gap:12}}>
                        <div style={{display:'flex',gap:14,alignItems:'flex-start'}}>
                          <div style={{width:42,height:42,borderRadius:11,background:`${item.color}15`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:19,flexShrink:0}}>{item.icon}</div>
                          <div>
                            <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:3}}>{item.label}</p>
                            <p style={{fontSize:12,color:t.textMuted}}>{item.desc}</p>
                          </div>
                        </div>
                        {item.action&&(
                          <button onClick={item.onClick||undefined} style={{background:'none',border:`1px solid ${item.color}`,color:item.color,borderRadius:10,padding:'8px 20px',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>
                            {item.action}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div style={{...card,border:`1px solid ${t.danger}30`}}>
                    <span style={{...sectionLabel,color:t.danger}}>Danger Zone</span>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}>
                      <div>
                        <p style={{fontSize:14,fontWeight:600,color:t.text,marginBottom:4}}>Delete Account</p>
                        <p style={{fontSize:13,color:t.textMuted}}>Permanently delete your account and all data. This cannot be undone.</p>
                      </div>
                      <button onClick={()=>setShowDeleteModal(true)} style={{background:'none',border:`1px solid ${t.danger}`,color:t.danger,borderRadius:10,padding:'10px 20px',fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>Delete Account</button>
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB: INFLUENCER ── */}
              {settingsTab==='influencer'&&!isInfluencer&&(
                <div style={{...card,background:resolved==='dark'?'linear-gradient(145deg,rgba(245,158,11,0.06),rgba(251,191,36,0.03))':'linear-gradient(145deg,rgba(245,158,11,0.05),rgba(251,191,36,0.02))',border:`1px solid ${t.gold}35`,position:'relative',overflow:'hidden'}}>
                  <div style={{position:'absolute',top:0,left:0,right:0,height:'3px',background:`linear-gradient(90deg,${t.gold},#FBBF24,${t.gold})`}}/>
                  {(inflSubmitStep==='success'||profile?.inf_application_status==='pending')?(
                    <div style={{textAlign:'center',padding:'24px 0'}}>
                      <div style={{fontSize:'56px',marginBottom:'16px'}}>{inflSubmitStep==='success'?'🎉':'⏳'}</div>
                      <h3 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'8px'}}>
                        {inflSubmitStep==='success'?'Application Submitted!':'Application Pending Review'}
                      </h3>
                      <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,maxWidth:'440px',margin:'0 auto 20px'}}>
                        {inflSubmitStep==='success'
                          ? <>Our team will review within <strong style={{color:t.text}}>2–5 business days</strong> and reach out via WhatsApp.</>
                          : <>Your influencer application is still being reviewed by our team. We'll reach out via WhatsApp once a decision is made.</>}
                      </p>
                    </div>
                  ):profile?.inf_application_status==='rejected'?(
                    <div style={{textAlign:'center',padding:'24px 0'}}>
                      <div style={{fontSize:'56px',marginBottom:'16px'}}>📋</div>
                      <h3 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'8px'}}>Application Not Approved</h3>
                      <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,maxWidth:'440px',margin:'0 auto 20px'}}>Your previous application wasn't approved this time. You're welcome to reach out to support if you'd like to reapply.</p>
                    </div>
                  ):(
                    <>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',flexWrap:'wrap',gap:'12px',marginBottom:'20px',paddingTop:'6px'}}>
                        <div>
                          <span style={{...sectionLabel,color:t.gold}}>👑 Become a Job Community Influencer</span>
                          <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7,maxWidth:'560px'}}>Partner with VipRemota and earn <strong style={{color:t.gold}}>real cash commissions</strong> for every active subscriber you refer.</p>
                        </div>
                        <div style={{background:`${t.gold}15`,border:`1px solid ${t.gold}30`,borderRadius:'12px',padding:'12px 16px',textAlign:'center',flexShrink:0}}>
                          <p style={{fontSize:'22px',fontWeight:900,color:t.gold}}>💰</p>
                          <p style={{fontSize:'11px',fontWeight:700,color:t.gold,letterSpacing:'1px'}}>EARN CASH</p>
                        </div>
                      </div>
                      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:'10px',marginBottom:'24px'}}>
                        {[{icon:'💵',title:'Real Cash',desc:'% of every subscription'},{icon:'📅',title:'Monthly Payouts',desc:'Paid to your bank on 1st'},{icon:'📊',title:'Dashboard',desc:'Track referrals & earnings'},{icon:'🔗',title:'Referral Link',desc:'Custom code, share anywhere'}].map((b,i)=>(
                          <div key={i} style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px',padding:'14px'}}>
                            <p style={{fontSize:'20px',marginBottom:'6px'}}>{b.icon}</p>
                            <p style={{fontSize:'13px',fontWeight:700,color:t.text,marginBottom:'4px'}}>{b.title}</p>
                            <p style={{fontSize:'12px',color:t.textMuted,lineHeight:1.5}}>{b.desc}</p>
                          </div>
                        ))}
                      </div>
                      <div style={{background:`${t.gold}0D`,border:`1px solid ${t.gold}35`,borderRadius:'14px',padding:'16px 18px',marginBottom:'20px'}}>
                        <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
                          <span style={{fontSize:'16px'}}>🛡️</span>
                          <p style={{fontSize:'12.5px',fontWeight:800,color:t.gold,letterSpacing:'0.2px'}}>Important: Name Matching for Payouts</p>
                        </div>
                        <p style={{fontSize:'12.5px',color:t.textMuted,lineHeight:1.7,marginBottom:'8px'}}>
                          VipRemota AI's Verification System will require your bank account name to match the name on your profile before you can add it for payouts. This protects every influencer's earnings from fraud and account takeovers. Please make sure the <strong style={{color:t.text}}>full name on your VipRemota profile</strong> matches the <strong style={{color:t.text}}>full name on your bank account</strong> now, before you submit this request. You can update your name in <strong style={{color:t.text}}>Settings → Profile</strong> if it needs correcting.
                        </p>
                        <p style={{fontSize:'12.5px',color:t.danger,fontWeight:700,lineHeight:1.7}}>
                          ⚠️ Once you submit this application, your name is permanently locked and can never be edited again on VipRemota, whether your application is pending review or already approved. Please double-check it's correct before proceeding.
                        </p>
                      </div>
                      <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'14px',padding:'20px',marginBottom:'16px'}}>
                        <p style={{fontSize:'13px',fontWeight:700,color:t.textMuted,textTransform:'uppercase',letterSpacing:'1px',marginBottom:'16px'}}>Your Application</p>
                        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:'14px',marginBottom:'14px'}}>
                          <div>
                            <label style={labelStyle}>Social Media Handle or URL <span style={{color:t.danger}}>*</span></label>
                            <input type="text" value={inflFormData.handle} onChange={e=>setInflFormData(p=>({...p,handle:e.target.value}))} placeholder="e.g. @YourHandle or channel/page URL" style={{width:'100%',padding:'11px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,fontSize:'14px',outline:'none',fontFamily:'inherit'}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}/>
                          </div>
                          <div>
                            <label style={labelStyle}>Platform <span style={{color:t.danger}}>*</span></label>
                            <select value={inflFormData.platform} onChange={e=>setInflFormData(p=>({...p,platform:e.target.value}))} style={{width:'100%',padding:'11px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:inflFormData.platform?t.text:t.textMuted,fontSize:'14px',outline:'none',fontFamily:'inherit',cursor:'pointer'}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}>
                              <option value="" disabled>Select...</option>
                              {['Instagram','TikTok','YouTube','Twitter / X','Facebook','LinkedIn','Telegram','WhatsApp Community','Blog / Website','Podcast','Other'].map(p=><option key={p} value={p}>{p}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={labelStyle}>Audience Size <span style={{color:t.danger}}>*</span></label>
                            <select value={inflFormData.audience} onChange={e=>setInflFormData(p=>({...p,audience:e.target.value}))} style={{width:'100%',padding:'11px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:inflFormData.audience?t.text:t.textMuted,fontSize:'14px',outline:'none',fontFamily:'inherit',cursor:'pointer'}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}>
                              <option value="" disabled>Select...</option>
                              {['Under 1,000','1,000 – 5,000','5,000 – 10,000','10,000 – 50,000','50,000 – 100,000','100,000+'].map(a=><option key={a} value={a}>{a}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={labelStyle}>Your Niche <span style={{color:t.danger}}>*</span></label>
                            <select value={inflFormData.niche} onChange={e=>setInflFormData(p=>({...p,niche:e.target.value}))} style={{width:'100%',padding:'11px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:inflFormData.niche?t.text:t.textMuted,fontSize:'14px',outline:'none',fontFamily:'inherit',cursor:'pointer'}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}>
                              <option value="" disabled>Select...</option>
                              {['Career & Jobs','Tech & Coding','Finance & Money','Business & Entrepreneurship','Students & Graduates','Remote Work','General Lifestyle','Other'].map(n=><option key={n} value={n}>{n}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={labelStyle}>WhatsApp (for contact) <span style={{color:t.danger}}>*</span></label>
                            <input type="tel" value={inflFormData.whatsapp} onChange={e=>{setInflWhatsappTouched(true);setInflFormData(p=>({...p,whatsapp:sanitizeWhatsapp(e.target.value)}));}} placeholder="+234 800 000 0000" style={{width:'100%',padding:'11px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,fontSize:'14px',outline:'none',fontFamily:'inherit'}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}/>
                            <p style={{fontSize:'11px',color:t.textFaint,marginTop:'4px'}}>Pre-filled from your registration number. Edit if you'd rather be contacted elsewhere.</p>
                          </div>
                        </div>
                        <div style={{marginBottom:'14px'}}>
                          <label style={labelStyle}>About your community <span style={{color:t.danger}}>*</span></label>
                          <textarea value={inflFormData.communityDesc} onChange={e=>setInflFormData(p=>({...p,communityDesc:e.target.value}))} rows={4} placeholder="Describe your audience: who they are, what you create, why they'd benefit from VipRemota..." style={{width:'100%',padding:'12px 14px',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:'10px',color:t.text,fontSize:'14px',outline:'none',fontFamily:'inherit',resize:'vertical',lineHeight:1.6}} onFocus={e=>e.target.style.borderColor=t.gold} onBlur={e=>e.target.style.borderColor=t.border}/>
                          <p style={{fontSize:'12px',color:inflFormData.communityDesc.length>0&&inflFormData.communityDesc.length<50?t.danger:t.textFaint,marginTop:'5px'}}>{inflFormData.communityDesc.length} characters {inflFormData.communityDesc.length<50?'(minimum 50 required)':''}</p>
                        </div>
                        <div onClick={()=>setInflAgree(p=>!p)} style={{display:'flex',gap:'12px',alignItems:'flex-start',background:inflAgree?`${t.gold}10`:t.bgCard,border:`1px solid ${inflAgree?t.gold:t.border}`,borderRadius:'10px',padding:'14px 16px',cursor:'pointer',transition:'all 0.2s'}}>
                          <div style={{width:'20px',height:'20px',borderRadius:'5px',flexShrink:0,marginTop:'1px',background:inflAgree?t.gold:t.bgSecondary,border:`2px solid ${inflAgree?t.gold:t.border}`,display:'flex',alignItems:'center',justifyContent:'center',transition:'all 0.2s'}}>
                            {inflAgree&&<span style={{fontSize:'12px',color:'#fff',fontWeight:700}}>✓</span>}
                          </div>
                          <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.6}}>I confirm the information is accurate and agree to the <a href="/terms" target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} style={{color:t.gold,fontWeight:600,textDecoration:'underline'}}>Partner Terms & Conditions</a>.</p>
                        </div>
                      </div>
                      {(()=>{
                        const isValid=inflFormData.handle.trim()&&inflFormData.platform&&inflFormData.audience&&inflFormData.niche&&inflFormData.whatsapp.trim()&&inflFormData.communityDesc.length>=50&&inflAgree;
                        const submitApplication=async()=>{
                          if(!isValid)return;
                          setInflSubmitStep('submitting');
                          setInflError('');
                          try{
                            const token=localStorage.getItem('vr-token');
                            const res=await fetch(`${API}/api/influencer/apply`,{
                              method:'POST',
                              headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                              body:JSON.stringify({
                                handle:inflFormData.handle.trim(),
                                platform:inflFormData.platform,
                                audience_size:inflFormData.audience,
                                niche:inflFormData.niche,
                                community_desc:inflFormData.communityDesc,
                                whatsapp:inflFormData.whatsapp.trim(),
                              }),
                            });
                            const data=await res.json().catch(()=>({}));
                            if(!res.ok) throw new Error(data.message||'Failed to submit application');
                            setInflSubmitStep('success');
                            // Locks the Full Name field immediately (see the
                            // nameLocked check in the Profile tab above) -
                            // without this, profile.inf_application_status
                            // stays stale at its pre-application value until
                            // a full page reload re-fetches it, leaving the
                            // name editable in the UI even though the
                            // backend already rejects the change server-side.
                            setProfile(p => p ? { ...p, inf_application_status: 'pending' } : p);
                          }catch(e){
                            setInflError(e.message);
                            setInflSubmitStep('idle');
                          }
                        };
                        return <button disabled={!isValid||inflSubmitStep==='submitting'} onClick={submitApplication} style={{width:'100%',padding:'14px',fontSize:'15px',fontWeight:700,fontFamily:'inherit',border:'none',borderRadius:'12px',cursor:isValid?'pointer':'not-allowed',background:isValid?`linear-gradient(135deg,${t.gold},#FBBF24)`:t.border,color:isValid?'#fff':t.textFaint,transition:'all 0.3s',boxShadow:isValid?`0 4px 20px ${t.gold}40`:'none',opacity:inflSubmitStep==='submitting'?0.8:1}}>{inflSubmitStep==='submitting'?'⏳ Submitting...':'Submit Application 👑'}</button>;
                      })()}
                      {inflError&&<p style={{fontSize:'13px',color:t.danger,marginTop:'10px',textAlign:'center'}}>{inflError}</p>}
                      <p style={{fontSize:'12px',color:t.textFaint,marginTop:'10px',textAlign:'center',lineHeight:1.6}}>⏱ Review takes 2–5 business days · 📲 We'll reach out via WhatsApp · ✅ Approval not guaranteed</p>
                    </>
                  )}
                </div>
              )}

            </div>
          );
          })()}



          {/* ── POST CALENDAR (CONTENT CALENDAR) ── */}
          {activeNav==='contentCalendar'&&(
            <div>
              <div style={{marginBottom:'28px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Post Calendar</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>Never Run Out of Things to Post: your month, planned. A fresh idea and a ready-to-publish post for every single day.</p>
              </div>

              {profileLoading?(
                <div style={{...card,textAlign:'center',padding:'48px'}}><p style={{color:t.textMuted}}>Loading…</p></div>
              ):!['basic','pro','elite'].includes(getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires))?(()=>{
                const paidTiers = ['basic','pro','elite'];
                const hadSubscription = paidTiers.includes(profile?.subscription_plan) && !!profile?.subscription_expires && new Date(profile.subscription_expires) < new Date();
                const now = new Date();
                const previewYear = now.getFullYear();
                const previewMonthIdx = now.getMonth();
                const previewMonthName = now.toLocaleString('default',{month:'long'});
                const previewDaysInMonth = new Date(previewYear, previewMonthIdx + 1, 0).getDate();
                const previewFirstDay = new Date(previewYear, previewMonthIdx, 1).getDay();
                const previewCells = [
                  ...Array.from({length:previewFirstDay},()=>null),
                  ...Array.from({length:previewDaysInMonth},(_,i)=>i+1),
                ];
                return (
                <div className="dash-upgrade-card" style={{
                  ...card,
                  background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.08),rgba(124,58,237,0.06))':'linear-gradient(135deg,rgba(37,99,235,0.05),rgba(109,40,217,0.04))',
                  border:`1px solid ${t.accent}30`,textAlign:'center',padding:'48px 32px',
                }}>
                  <div style={{fontSize:'56px',marginBottom:'16px'}}>📅</div>
                  <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                    {hadSubscription ? 'Your Subscription Has Ended' : 'Stay Visible on LinkedIn, Every Single Day'}
                  </h2>
                  <p style={{fontSize:'15px',color:t.textMuted,marginBottom:'28px',maxWidth:'780px',width:'100%',boxSizing:'border-box',margin:'0 auto 28px',lineHeight:1.7}}>
                    {hadSubscription
                      ? <>Your plan has expired, so Post Calendar is no longer active on your account. Renew your <strong style={{color:t.accent}}>Basic</strong>, <strong style={{color:t.accent}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> plan to pick up right where you left off.</>
                      : <>Recruiters don't find candidates who go quiet. Post Calendar hands you a fresh, professionally written post idea for every day of the month, tailored to your niche, so your profile stays active and keeps showing up in front of the recruiters searching for exactly what you do. Consistent, high-quality posting is one of the strongest signals LinkedIn's algorithm rewards, and one of the fastest ways recruiters discover you before you even apply. Subscribe to <strong style={{color:t.accent}}>Basic</strong>, <strong style={{color:t.accent}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> to unlock it.</>
                    }
                  </p>
                  <div style={{display:'flex',gap:'12px',justifyContent:'center',flexWrap:'wrap'}}>
                    <button onClick={()=>setActiveNav('subscription')} className="dash-btn-primary" style={{padding:'13px 32px',fontSize:'15px',fontWeight:700}}>
                      {hadSubscription ? '🔄 Renew My Plan' : '⬆️ Subscribe Now'}
                    </button>
                    <button onClick={()=>setActiveNav('subscription')} className="dash-btn-outline" style={{padding:'13px 32px',fontSize:'15px'}}>
                      👑 See All Plans
                    </button>
                  </div>
                  <div style={{display:'flex',gap:'24px',justifyContent:'center',marginTop:'32px',flexWrap:'wrap'}}>
                    {['Full Month Auto-Generated','Unique Daily Hooks','One-Click Full Posts','Niche-Tailored Content','100% Human Sounding'].map((f,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:'8px'}}>
                        <span style={{color:t.accent,fontSize:'14px'}}>✓</span>
                        <span style={{fontSize:'13px',color:t.textMuted}}>{f}</span>
                      </div>
                    ))}
                  </div>

                  {/* ── Locked live preview: real current month/year, correct day count & weekday alignment ── */}
                  <div style={{marginTop:'36px',maxWidth:'780px',width:'100%',boxSizing:'border-box',margin:'36px auto 0',position:'relative'}}>
                    <p style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:'14px'}}>
                      Preview: {previewMonthName} {previewYear} · {previewDaysInMonth} days
                    </p>
                    <div style={{position:'relative',borderRadius:'16px',overflow:'hidden',border:`1px solid ${t.border}`}}>
                      <div className="dash-cal-preview" style={{filter:'blur(3px)',opacity:0.55,pointerEvents:'none',padding:'16px',background:t.bgCard}}>
                        <div style={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:'4px',marginBottom:'8px'}}>
                          {['S','M','T','W','T','F','S'].map((d,i)=>(
                            <div key={i} style={{fontSize:'11px',fontWeight:700,color:t.textFaint,textAlign:'center',padding:'4px 0'}}>{d}</div>
                          ))}
                        </div>
                        <div style={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:'4px'}}>
                          {previewCells.map((day,i)=>(
                            <div key={i} style={{
                              aspectRatio:'1',borderRadius:'8px',
                              background:day?t.bgSecondary:'transparent',
                              border:day?`1px solid ${t.border}`:'none',
                              display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'2px',
                            }}>
                              {day && <>
                                <span className="dash-cal-day-num" style={{fontSize:'11px',fontWeight:700,color:t.text}}>{day}</span>
                                <span style={{width:'14px',height:'3px',borderRadius:'2px',background:t.accent+'50'}}/>
                              </>}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div style={{position:'absolute',inset:0,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:'8px',background:resolved==='dark'?'rgba(5,11,24,0.35)':'rgba(255,255,255,0.35)'}}>
                        <span style={{fontSize:'28px'}}>🔒</span>
                        <p style={{fontSize:'14px',fontWeight:700,color:t.text,textAlign:'center',maxWidth:'560px',width:'100%',boxSizing:'border-box',padding:'0 24px',lineHeight:1.55}}>
                          This is what your {previewMonthName} looks like: {previewDaysInMonth} days of unique, ready-to-post ideas. Subscribe to reveal every title, hook and full, prompt-engineered AI-generated post, ready to publish with one click.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
                );
              })():(
                <Suspense fallback={<LazyToolFallback t={t}/>}>
                  <ContentCalendar t={t} card={card} API={API} token={localStorage.getItem('vr-token')} profile={profile} setActiveNav={setActiveNav} />
                </Suspense>
              )}
            </div>
          )}

          {/* ── INTERVIEW PREP ── */}
          {activeNav==='interviewPrep'&&(
            <div>
              <div style={{marginBottom:'28px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Interview Prep</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>Mock interview practice tailored to the exact jobs you have applied to. Not for all matched jobs, only the ones you are actually pursuing.</p>
              </div>

              {profileLoading?(
                <div style={{...card,textAlign:'center',padding:'48px'}}><p style={{color:t.textMuted}}>Loading…</p></div>
              ):(()=>{
                const ipPlan = getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires);
                const paidTiers = ['basic','pro','elite'];
                const hadSub = paidTiers.includes(profile?.subscription_plan) && !!profile?.subscription_expires && new Date(profile.subscription_expires) < new Date();
                if (!paidTiers.includes(ipPlan)) return (
                  <div className="dash-upgrade-card" style={{
                    ...card,
                    background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.08),rgba(124,58,237,0.06))':'linear-gradient(135deg,rgba(37,99,235,0.05),rgba(109,40,217,0.04))',
                    border:`1px solid ${t.accent}30`,textAlign:'center',padding:'48px 32px',
                  }}>
                    <div style={{fontSize:'56px',marginBottom:'16px'}}>🎤</div>
                    <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                      {hadSub ? 'Your Subscription Has Ended' : 'Walk Into Every Interview Already Prepared'}
                    </h2>
                    <p style={{fontSize:'15px',color:t.textMuted,marginBottom:'28px',maxWidth:'780px',width:'100%',boxSizing:'border-box',margin:'0 auto 28px',lineHeight:1.7}}>
                      {hadSub
                        ? <>Your plan has expired, so Interview Prep is no longer active on your account. Renew your <strong style={{color:t.accent}}>Basic</strong>, <strong style={{color:t.accent}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> plan to keep practicing for every job you apply to.</>
                        : <>Most candidates lose the job before the interview even starts, not from lack of skill, but from lack of rehearsal. Interview Prep builds a mock interview from the exact job you applied to, asks you the questions that role will actually ask, and gives you AI feedback on every answer so you walk in confident instead of guessing. Subscribe to <strong style={{color:t.accent}}>Basic</strong> for text practice, <strong style={{color:t.accent}}>Pro</strong> to add voice, or <strong style={{color:t.gold}}>Elite</strong> for full text, voice and video rehearsal.</>
                      }
                    </p>
                    <div style={{display:'flex',gap:'12px',justifyContent:'center',flexWrap:'wrap'}}>
                      <button onClick={()=>setActiveNav('subscription')} className="dash-btn-primary" style={{padding:'13px 32px',fontSize:'15px',fontWeight:700}}>
                        {hadSub ? '🔄 Renew My Plan' : '⬆️ Subscribe Now'}
                      </button>
                      <button onClick={()=>setActiveNav('subscription')} className="dash-btn-outline" style={{padding:'13px 32px',fontSize:'15px'}}>
                        👑 See All Plans
                      </button>
                    </div>
                    <div style={{display:'flex',gap:'24px',justifyContent:'center',marginTop:'32px',flexWrap:'wrap'}}>
                      {['Tailored to Applied Jobs','Text (Basic+)','Voice (Pro+)','Video (Elite)','AI Feedback Per Answer'].map((f,i)=>(
                        <div key={i} style={{display:'flex',alignItems:'center',gap:'8px'}}>
                          <span style={{color:t.accent,fontSize:'14px'}}>✓</span>
                          <span style={{fontSize:'13px',color:t.textMuted}}>{f}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
                return (
                  <>
                    <div style={{
                      ...card,padding:'16px 20px',marginBottom:'20px',
                      border:`1px solid ${ipPlan==='elite'?t.gold:t.accent}35`,
                      background:ipPlan==='elite'?(resolved==='dark'?'rgba(245,158,11,0.06)':'rgba(217,119,6,0.04)'):(resolved==='dark'?'rgba(59,130,246,0.06)':'rgba(37,99,235,0.04)'),
                    }}>
                      {ipPlan==='basic' && (
                        <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>
                          📝 You are on <strong style={{color:t.text}}>text-based practice</strong>, unlimited written mock interviews with AI feedback on every answer. Ready to hear yourself answer under real pressure? <strong style={{color:t.accent,cursor:'pointer'}} onClick={()=>setActiveNav('subscription')}>Upgrade to Pro</strong> to unlock voice-based mock interviews.
                        </p>
                      )}
                      {ipPlan==='pro' && (
                        <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>
                          🎙️ You have <strong style={{color:t.text}}>text and voice</strong> practice unlocked, so you can rehearse exactly how you'll sound in a real call. Want the full experience, including how you look and present on camera? <strong style={{color:t.gold,cursor:'pointer'}} onClick={()=>setActiveNav('subscription')}>Upgrade to Elite</strong> to unlock video mock interviews.
                        </p>
                      )}
                      {ipPlan==='elite' && (
                        <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7}}>
                          👑 You have the full <strong style={{color:t.text}}>text, voice and video</strong> mock interview suite unlocked, the most complete interview rehearsal available on VipRemota. Practice exactly how you'll show up: written, spoken and on camera.
                        </p>
                      )}
                    </div>
                    <Suspense fallback={<LazyToolFallback t={t}/>}>
                      <InterviewPrep t={t} card={card} API={API} token={localStorage.getItem('vr-token')} plan={ipPlan} />
                    </Suspense>
                  </>
                );
              })()}
            </div>
          )}

          {/* ── LINKEDIN OPTIMIZER ── */}
          {activeNav==='linkedin'&&(
            <div>
              <div style={{marginBottom:'28px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>LinkedIn Profile Optimizer</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>Get prompt-engineered AI-generated suggestions to make your LinkedIn profile stand out to recruiters</p>
              </div>

              {/* Plan gate - Pro/Elite only, expiry-aware */}
              {!['pro','elite'].includes(getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires))?(()=>{
                const hadSub = ['basic','pro','elite'].includes(profile?.subscription_plan) && !!profile?.subscription_expires && new Date(profile.subscription_expires) < new Date();
                return (
                <div style={{
                  ...card,
                  background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.08),rgba(124,58,237,0.06))':'linear-gradient(135deg,rgba(37,99,235,0.05),rgba(109,40,217,0.04))',
                  border:`1px solid ${t.accent}30`,textAlign:'center',padding:'48px 32px',
                }} className="dash-upgrade-card">
                  <div style={{fontSize:'56px',marginBottom:'16px'}}>💼</div>
                  <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                    {hadSub ? 'Your Subscription Has Ended' : 'Become the Person Recruiters Search For'}
                  </h2>
                  <p style={{fontSize:'15px',color:t.textMuted,marginBottom:'22px',maxWidth:'780px',width:'100%',boxSizing:'border-box',margin:'0 auto 22px',lineHeight:1.7}}>
                    {hadSub
                      ? <>Your plan has expired, so LinkedIn Optimizer is no longer active on your account. Renew your <strong style={{color:t.accent}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> plan to keep your profile optimized and visible to recruiters.</>
                      : <>Most profiles are invisible, not because the person isn't qualified, but because their headline, summary and keywords were never built to be found. LinkedIn Optimizer uses prompt-engineered AI to rewrite your headline, summary and skills around the exact terms recruiters search for in your niche, so you stop hoping to be noticed and start showing up first. Done well, this doesn't just get you found on LinkedIn, it builds a profile strong enough to rank when someone searches your name on Google, turning you into a recognized authority in your field rather than just another applicant. Subscribe to <strong style={{color:t.accent}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> to unlock it.</>
                    }
                  </p>
                  {!hadSub && (
                    <div style={{
                      maxWidth:'780px',margin:'0 auto 26px',padding:'16px 22px',borderRadius:'12px',textAlign:'left',
                      background:resolved==='dark'?'rgba(34,197,94,0.06)':'rgba(22,163,74,0.05)',border:`1px solid ${t.success}30`,
                    }}>
                      <p style={{fontSize:'14px',color:t.textMuted,lineHeight:1.7}}>
                        💰 <strong style={{color:t.success}}>There's also money in it.</strong> Once you know how to use this tool on your own profile, nothing stops you from offering LinkedIn optimization as a paid service to other job seekers in your network, friends, colleagues, even people outside VipRemota. You already have the AI doing the heavy lifting; you're simply the person who knows how to use it.
                      </p>
                    </div>
                  )}
                  <div style={{display:'flex',gap:'12px',justifyContent:'center',flexWrap:'wrap'}}>
                    <button onClick={()=>setActiveNav('subscription')} className="dash-btn-primary" style={{padding:'13px 32px',fontSize:'15px',fontWeight:700}}>
                      {hadSub ? '🔄 Renew My Plan' : `⬆️ Upgrade to Pro${siteSettings?.plans_json?.pro?.price?` (₦${Number(siteSettings.plans_json.pro.price).toLocaleString('en-NG')}/mo)`:''}`}
                    </button>
                    <button onClick={()=>setActiveNav('subscription')} className="dash-btn-outline" style={{padding:'13px 32px',fontSize:'15px'}}>
                      👑 See All Plans
                    </button>
                  </div>
                  <div style={{display:'flex',gap:'24px',justifyContent:'center',marginTop:'32px',flexWrap:'wrap'}}>
                    {['AI Headline Rewriter','Summary Generator','Skills Gap Analysis','Keyword Optimization','Recruiter Visibility Score'].map((f,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:'8px'}}>
                        <span style={{color:t.accent,fontSize:'14px'}}>✓</span>
                        <span style={{fontSize:'13px',color:t.textMuted}}>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
                );
              })():(
                <Suspense fallback={<LazyToolFallback t={t}/>}>
                  <LinkedInOptimizer t={t} card={card} profile={profile} API={API} token={localStorage.getItem('vr-token')} />
                </Suspense>
              )}
            </div>
          )}

          {/* ── ACTIVITY & NOTIFICATIONS ── */}
          {activeNav==='activity'&&(
            <ActivitySection
              notifications={notifications}
              unreadCount={unreadCount}
              t={t}
              resolved={resolved}
              card={card}
              markAllRead={markAllRead}
              markOneRead={markOneRead}
              fetchNotifications={fetchNotifications}
              setActiveNav={setActiveNav}
              getNotifConfig={getNotifConfig}
              groupNotifsByTime={groupNotifsByTime}
            />
          )}

          {/* ── UPWORK OPTIMIZER ── */}
          {activeNav==='upwork'&&(
            <div>
              <div style={{marginBottom:'28px'}}>
                <h1 style={{fontSize:'22px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Upwork Profile Optimizer</h1>
                <p style={{color:t.textMuted,fontSize:'14px'}}>AI-powered tools to maximize your Upwork profile visibility and win more contracts</p>
              </div>

              {/* Plan gate - only Elite, expiry-aware. Waits for the real profile
                  before deciding, otherwise an Elite member briefly sees the
                  upgrade paywall (profile still null → getEffectivePlan defaults
                  to 'free') before it swaps to the real tool a moment later. */}
              {profileLoading?(
                <div style={{...card,textAlign:'center',padding:'48px'}}><p style={{color:t.textMuted}}>Loading…</p></div>
              ):getEffectivePlan(profile?.subscription_plan, profile?.subscription_expires)!=='elite'?(
                <div style={{
                  ...card,
                  background:resolved==='dark'?'linear-gradient(135deg,rgba(245,158,11,0.08),rgba(234,88,12,0.06))':'linear-gradient(135deg,rgba(217,119,6,0.05),rgba(194,65,12,0.04))',
                  border:`1px solid ${t.gold}30`,textAlign:'center',padding:'48px 32px',
                }} className="dash-upgrade-card">
                  <div style={{fontSize:'56px',marginBottom:'16px'}}>🟢</div>
                  <h2 style={{fontSize:'20px',fontWeight:800,color:t.text,marginBottom:'10px'}}>Get Discovered on Upwork, Before the Bidding War</h2>
                  <p style={{fontSize:'15px',color:t.textMuted,marginBottom:'22px',maxWidth:'700px',width:'100%',boxSizing:'border-box',margin:'0 auto 22px',lineHeight:1.7}}>
                    Most Upwork profiles lose before a proposal is ever sent: wrong niche, a forgettable headline, an overview nobody reads past the first line. VipRemota's Upwork Optimizer runs a real market scan on your skills to find the niche where you'll actually win, then writes a scroll-stopping headline and a keyword-seeded overview built specifically for it. Subscribe to <strong style={{color:t.gold}}>Elite</strong> to unlock it.
                  </p>
                  <button onClick={()=>setActiveNav('subscription')} style={{
                    background:`linear-gradient(135deg,${t.gold},#F97316)`,color:'#fff',
                    border:'none',borderRadius:'12px',padding:'14px 36px',
                    fontSize:'15px',fontWeight:700,cursor:'pointer',fontFamily:'inherit',
                    boxShadow:`0 4px 20px ${t.gold}40`,
                  }}>
                    👑 Upgrade to Elite{siteSettings?.plans_json?.elite?.price?` (₦${Number(siteSettings.plans_json.elite.price).toLocaleString('en-NG')}/mo)`:''}
                  </button>
                  <div style={{display:'flex',gap:'24px',justifyContent:'center',marginTop:'32px',flexWrap:'wrap'}}>
                    {['Niche Market Scan','Headline Generator','Keyword-Seeded Overview','Multi-Profile Support','100% Human Sounding'].map((f,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:'8px'}}>
                        <span style={{color:t.gold,fontSize:'14px'}}>✓</span>
                        <span style={{fontSize:'13px',color:t.textMuted}}>{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ):(
                <Suspense fallback={<LazyToolFallback t={t}/>}>
                  <UpworkOptimizer t={t} card={card} API={API} token={localStorage.getItem('vr-token')}/>
                </Suspense>
              )}
            </div>
          )}

        </main>
      </div>

      {/* ── UPGRADE MODAL ── */}
      {showUpgrade&&upgradeTarget&&(()=>{
        const modalCurrentPlan = profile?.subscription_plan || 'trial';
        const isDowngradeTarget = ['trial','basic','pro','elite'].indexOf(upgradeTarget.key||upgradeTarget.name?.toLowerCase()) < ['trial','basic','pro','elite'].indexOf(modalCurrentPlan);
        return (
        <div
          onClick={()=>{ if(upgradeStep!==2) setShowUpgrade(false); }}
          style={{
            position:'fixed',inset:0,zIndex:300,
            background:'rgba(0,0,0,0.6)',backdropFilter:'blur(8px)',
            display:'flex',alignItems:'center',justifyContent:'center',padding:'16px',
          }}>
          <div onClick={e=>e.stopPropagation()} style={{
            background:t.bgCard,border:`1px solid ${t.border}`,
            borderRadius:'16px',padding:'0',
            width:'100%',maxWidth:'420px',position:'relative',
            maxHeight:'90vh',display:'flex',flexDirection:'column',overflow:'hidden',
          }}>
            {upgradeStep!==2&&(
              <button onClick={()=>setShowUpgrade(false)} style={{
                position:'absolute',top:'8px',right:'8px',zIndex:10,
                width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',
                background:'none',border:'none',cursor:'pointer',fontSize:'18px',color:t.textFaint,
              }}>✕</button>
            )}

            {upgradeStep===1&&(()=>{
              const currentPlan   = profile?.subscription_plan || 'trial';
              const currentLabel  = currentPlan==='trial'?'Free Trial':currentPlan.charAt(0).toUpperCase()+currentPlan.slice(1);
              const monthlyPrice    = Number(upgradeTarget.price||upgradeTarget.amount||0);
              const planLabel       = upgradeTarget.name||upgradeTarget.key||'';
              const walletBalance   = Number(profile?.credits||0);
              const quarterlyDisc   = Number(siteSettings?.quarterly_discount_pct||0);
              const annualDisc      = Number(siteSettings?.annual_discount_pct||0);
              const PERIOD_MONTHS   = {monthly:1,quarterly:3,annual:12};
              const periodMonths    = PERIOD_MONTHS[upgradeBillingPeriod];
              const periodDiscPct   = upgradeBillingPeriod==='quarterly'?quarterlyDisc:upgradeBillingPeriod==='annual'?annualDisc:0;
              const fullPrice       = monthlyPrice * periodMonths;
              const planPrice       = Math.round(fullPrice * (1 - periodDiscPct/100));
              const periodSaving    = fullPrice - planPrice;
              const couponSaving    = couponApplied ? Math.round(planPrice * couponApplied.discount / 100) : 0;
              const priceAfterCoupon= Math.max(0, planPrice - couponSaving);
              const creditApplied   = Math.min(walletBalance, priceAfterCoupon);
              const charged         = Math.max(0, priceAfterCoupon - creditApplied);
              const nextBill      = new Date();
              nextBill.setMonth(nextBill.getMonth()+periodMonths);
              const nextBillStr   = nextBill.toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'});
              const planOrder     = ['trial','basic','pro','elite'];
              const isDowngrade   = planOrder.indexOf(upgradeTarget.key||upgradeTarget.name?.toLowerCase()) < planOrder.indexOf(currentPlan);

              return (
              <>
                {/* Fixed header */}
                <div style={{padding:'20px 24px 12px',borderBottom:`1px solid ${t.border}`,flexShrink:0}}>
                  <div style={{display:'flex',alignItems:'center',gap:10}}>
                    <span style={{fontSize:22}}>{isDowngrade?'⬇️':'⬆️'}</span>
                    <div>
                      <h2 style={{fontSize:16,fontWeight:800,color:t.text,marginBottom:1}}>
                        {isDowngrade?'Downgrade':'Upgrade'} to {planLabel}
                      </h2>
                      <p style={{fontSize:12,color:t.textMuted}}>Review your order</p>
                    </div>
                  </div>
                </div>

                {/* Scrollable body */}
                <div style={{overflowY:'auto',padding:'16px 24px',flex:1}}>
                  {isDowngrade ? (() => {
                    const fromKey = currentPlan === 'trial' ? 'free' : currentPlan;
                    const toKey   = upgradeTarget.key || upgradeTarget.name?.toLowerCase();
                    const lost    = getLostFeatures(fromKey, toKey);
                    const modalExpiresAt = profile?.subscription_expires ? new Date(profile.subscription_expires) : null;
                    const expiresStr = modalExpiresAt
                      ? modalExpiresAt.toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})
                      : 'the end of your current billing period';
                    return (
                      <>
                        <div style={{padding:'10px 12px',background:`${t.success}10`,border:`1px solid ${t.success}30`,borderRadius:8,marginBottom:14}}>
                          <p style={{fontSize:12,color:t.success,lineHeight:1.6}}>
                            💰 <strong>No charge today.</strong> Your {currentLabel} plan stays fully active until <strong style={{color:t.text}}>{expiresStr}</strong>, you'll move to {planLabel} after that.
                          </p>
                        </div>
                        {lost.length>0&&(
                          <div style={{marginBottom:14}}>
                            <p style={{fontSize:11,fontWeight:700,color:t.danger,textTransform:'uppercase',letterSpacing:'0.5px',marginBottom:8}}>⚠️ You'll lose access to</p>
                            <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,overflow:'hidden'}}>
                              {lost.map((f,i)=>(
                                <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'9px 14px',borderBottom:i<lost.length-1?`1px solid ${t.border}`:'none'}}>
                                  <span style={{fontSize:13,color:t.text}}>{f.feature}</span>
                                  <span style={{fontSize:12,color:t.danger}}>{f.from} → {f.to}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    );
                  })() : (
                  <>
                  <div style={{display:'flex',gap:4,marginBottom:10,background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:9,padding:3}}>
                    {[
                      {id:'monthly',  label:'Monthly'},
                      {id:'quarterly',label:'Quarterly',sub:quarterlyDisc>0?`Save ${quarterlyDisc}%`:null},
                      {id:'annual',   label:'Annual',   sub:annualDisc>0?`Save ${annualDisc}%`:null},
                    ].map(opt=>(
                      <button key={opt.id} onClick={()=>setUpgradeBillingPeriod(opt.id)} style={{
                        flex:1,padding:'5px 4px',borderRadius:7,border:'none',cursor:'pointer',fontFamily:'inherit',textAlign:'center',
                        background:upgradeBillingPeriod===opt.id?t.accent:'none',
                        color:upgradeBillingPeriod===opt.id?'#fff':t.textMuted,
                      }}>
                        <div style={{fontSize:11,fontWeight:upgradeBillingPeriod===opt.id?700:500}}>{opt.label}</div>
                        {opt.sub && <div style={{fontSize:11,fontWeight:700,color:upgradeBillingPeriod===opt.id?'rgba(255,255,255,0.85)':t.success,marginTop:1}}>{opt.sub}</div>}
                      </button>
                    ))}
                  </div>
                  <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,overflow:'hidden',marginBottom:10}}>
                    {[
                      {label:'From',            value:currentLabel},
                      {label:'To',              value:`${planLabel} Plan`},
                      {label:'Price',           value:`₦${Number(fullPrice).toLocaleString('en-NG')}${periodMonths>1?` / ${periodMonths}mo`:'/mo'}`, strike:!!couponApplied||periodSaving>0},
                      ...(periodSaving>0?[{label:`${upgradeBillingPeriod==='annual'?'Annual':'Quarterly'} discount`, value:`- ₦${Number(periodSaving).toLocaleString('en-NG')} (${periodDiscPct}% off)`, green:true}]:[]),
                      ...(couponApplied?[{label:'Coupon discount', value:`- ₦${Number(couponSaving).toLocaleString('en-NG')} (${couponApplied.discount}% off)`, green:true}]:[]),
                      ...(walletBalance>0?[{label:'Wallet credit',  value:`- ₦${Number(creditApplied).toLocaleString('en-NG')}`}]:[]),
                      {label:'Charged today',   value:`₦${Number(charged).toLocaleString('en-NG')}`, highlight:true},
                      {label:'Next billing',    value:nextBillStr},
                    ].map((row,i,arr)=>(
                      <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 12px',borderBottom:i<arr.length-1?`1px solid ${t.border}`:'none',background:row.highlight?`${t.accent}06`:row.green?`${t.success}06`:'transparent'}}>
                        <span style={{fontSize:12,color:row.green?t.success:t.textMuted}}>{row.label}</span>
                        <span style={{fontSize:12,fontWeight:row.highlight?700:600,color:row.highlight?t.accent:row.green?t.success:t.text,textDecoration:row.strike?'line-through':'none',opacity:row.strike?0.5:1}}>{row.value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Coupon only ever exists for a first purchase - once profile.has_purchased
                      is true, this whole block disappears, no field, nothing to type. */}
                  {!profile?.has_purchased && (
                    !couponApplied ? (
                      <div style={{marginBottom:10}}>
                        <label style={{fontSize:11,fontWeight:700,color:t.textMuted,textTransform:'uppercase',letterSpacing:'0.5px',display:'block',marginBottom:4}}>
                          🎟️ Have a coupon code?
                        </label>
                        <div style={{display:'flex',gap:8}}>
                          <input
                            value={couponCode}
                            onChange={e=>{ setCouponCode(e.target.value.toUpperCase()); setCouponError(''); }}
                            onKeyDown={e=>e.key==='Enter'&&applyCoupon()}
                            placeholder="Enter influencer coupon"
                            disabled={couponApplying}
                            style={{flex:1,padding:'7px 12px',borderRadius:8,border:`1px solid ${couponError?t.danger:t.border}`,background:t.bgSecondary,color:t.text,fontSize:12,fontFamily:'inherit',outline:'none'}}
                            onFocus={e=>e.target.style.borderColor=t.accent}
                            onBlur={e=>e.target.style.borderColor=couponError?t.danger:t.border}
                          />
                          <button
                            onClick={applyCoupon}
                            disabled={!couponCode.trim()||couponApplying}
                            style={{padding:'7px 16px',borderRadius:8,border:`1px solid ${t.accent}`,background:couponCode.trim()&&!couponApplying?t.accent:'transparent',color:couponCode.trim()&&!couponApplying?'#fff':t.textMuted,fontSize:12,fontWeight:700,fontFamily:'inherit',cursor:couponCode.trim()&&!couponApplying?'pointer':'not-allowed',transition:'all 0.2s',whiteSpace:'nowrap',flexShrink:0}}
                          >
                            {couponApplying?'⏳ Checking…':'Apply'}
                          </button>
                        </div>
                        {couponError&&(
                          <p style={{fontSize:11,color:t.danger,marginTop:5,display:'flex',alignItems:'center',gap:4}}>
                            ❌ {couponError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div style={{marginBottom:10,padding:'8px 12px',background:`${t.success}10`,border:`1px solid ${t.success}30`,borderRadius:10,display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <span style={{fontSize:16}}>✅</span>
                          <div>
                            <p style={{fontSize:12,fontWeight:700,color:t.success,marginBottom:1}}>{couponLocked?'Coupon applied automatically':'Coupon applied!'}</p>
                            <p style={{fontSize:11,color:t.textMuted}}>{couponApplied.label}</p>
                          </div>
                        </div>
                        {!couponLocked && (
                          <button onClick={removeCoupon} style={{background:'none',border:`1px solid ${t.border}`,borderRadius:6,padding:'4px 10px',fontSize:11,fontWeight:600,color:t.textMuted,cursor:'pointer',fontFamily:'inherit',flexShrink:0}}>
                            Remove
                          </button>
                        )}
                      </div>
                    )
                  )}

                  {charged === 0 ? (
                    <div style={{padding:'8px 12px',background:`${t.success}10`,border:`1px solid ${t.success}30`,borderRadius:8,marginBottom:4,display:'flex',alignItems:'center',gap:8}}>
                      <span style={{fontSize:15}}>💰</span>
                      <p style={{fontSize:11,color:t.success,lineHeight:1.4}}>
                        <strong>Your wallet credit covers the full amount.</strong> No payment needed. Your plan activates instantly.
                      </p>
                    </div>
                  ) : (
                    <>
                    <p style={{fontSize:11,color:t.textMuted,lineHeight:1.6,padding:'10px 12px',background:`${t.gold}10`,border:`1px solid ${t.gold}25`,borderRadius:8,marginBottom:4}}>
                      ⚠️ You'll get a <strong style={{color:t.text}}>bank transfer account</strong> to pay into, secured via Flutterwave. Plan activates immediately after payment.
                      {creditApplied > 0 && (
                        <span style={{display:'block',marginTop:4,color:t.success}}>
                          ✓ ₦{Number(creditApplied).toLocaleString('en-NG')} wallet credit will be deducted: you only pay ₦{Number(charged).toLocaleString('en-NG')}.
                        </span>
                      )}
                    </p>
                    <div style={{display:'flex',gap:10,alignItems:'flex-start',padding:'11px 13px',background:`${t.danger}18`,border:`1.5px solid ${t.danger}`,borderRadius:10,marginBottom:4}}>
                      <span style={{fontSize:16,flexShrink:0,lineHeight:1.3}}>🏦</span>
                      <p style={{fontSize:11.5,color:t.text,lineHeight:1.6,margin:0}}>
                        <strong style={{color:t.danger}}>Note for UBA customers:</strong> United Bank for Africa is currently unable to complete transfers to our payment processor. If you bank with UBA, please use a different bank to complete this payment.
                      </p>
                    </div>
                    </>
                  )}
                  </>
                  )}
                </div>

                {/* Fixed footer */}
                <div style={{padding:'12px 24px',borderTop:`1px solid ${t.border}`,display:'flex',gap:10,flexShrink:0}}>
                  <button onClick={()=>setShowUpgrade(false)} className="dash-btn-outline" style={{flex:1,padding:'10px'}}>Cancel</button>
                  {isDowngrade ? (
                    <button onClick={scheduleDowngrade} disabled={upgradeStep===2} className="dash-btn-primary" style={{flex:2,padding:'10px',fontSize:14,opacity:upgradeStep===2?0.6:1,cursor:upgradeStep===2?'not-allowed':'pointer'}}>
                      {upgradeStep===2 ? '⏳ Scheduling...' : `Confirm Downgrade to ${planLabel} →`}
                    </button>
                  ) : charged === 0 ? (
                    <button onClick={payWithWallet} disabled={upgradeStep===2} className="dash-btn-primary" style={{flex:2,padding:'10px',fontSize:14,background:t.success,borderColor:t.success,opacity:upgradeStep===2?0.6:1,cursor:upgradeStep===2?'not-allowed':'pointer'}}>
                      {upgradeStep===2 ? '⏳ Processing...' : `💰 Pay with Wallet →`}
                    </button>
                  ) : (
                    <button onClick={confirmUpgrade} disabled={upgradeStep===2} className="dash-btn-primary" style={{flex:2,padding:'10px',fontSize:14,opacity:upgradeStep===2?0.6:1,cursor:upgradeStep===2?'not-allowed':'pointer'}}>
                      {upgradeStep===2 ? '⏳ Generating account...' : `Proceed to Payment →`}
                    </button>
                  )}
                </div>
              </>
              );
            })()}

            {upgradeStep===2&&(
              <div style={{textAlign:'center',padding:'32px 24px'}}>
                <div style={{fontSize:'44px',marginBottom:'16px',display:'inline-block'}}>⏳</div>
                <h2 style={{fontSize:'17px',fontWeight:800,color:t.text,marginBottom:'10px'}}>
                  {isDowngradeTarget ? 'Scheduling Downgrade...' : 'Generating Your Bank Transfer Account...'}
                </h2>
                <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7,marginBottom:'20px'}}>
                  {isDowngradeTarget ? (
                    <>No payment needed, just a moment.</>
                  ) : (
                    <>Please wait a moment.</>
                  )}
                </p>
                <div style={{height:'4px',background:t.border,borderRadius:'4px',overflow:'hidden'}}>
                  <div style={{height:'100%',width:'80%',background:t.accent,borderRadius:'4px',transition:'width 2s ease'}}/>
                </div>
              </div>
            )}

            {upgradeStep===3&&(
              <div style={{textAlign:'center',padding:'32px 24px'}}>
                <div style={{fontSize:'44px',marginBottom:'16px'}}>✅</div>
                <h2 style={{fontSize:'17px',fontWeight:800,color:t.text,marginBottom:'10px'}}>Downgrade Scheduled</h2>
                <p style={{fontSize:'13px',color:t.textMuted,lineHeight:1.7,marginBottom:'20px'}}>
                  No charge today. Your current plan stays fully active until it expires, then you'll move to {upgradeTarget?.name||upgradeTarget?.key}.
                </p>
                <button onClick={()=>setShowUpgrade(false)} className="dash-btn-primary" style={{padding:'10px 28px'}}>Done</button>
              </div>
            )}

            {upgradeStep===4 && bankTransferDetails && (
              <div style={{padding:'20px 24px',overflowY:'auto',flex:1,minHeight:0}}>
                {bankTransferError ? (
                  <div style={{textAlign:'center',padding:'8px 0'}}>
                    <div style={{fontSize:'40px',marginBottom:'12px'}}>⚠️</div>
                    <h2 style={{fontSize:'16px',fontWeight:800,color:t.text,marginBottom:'8px'}}>Transfer Failed or Expired</h2>
                    <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'20px'}}>{bankTransferError}</p>
                    <button onClick={()=>{setUpgradeStep(1);setBankTransferError('');}} className="dash-btn-primary" style={{padding:'10px 28px'}}>Try Again</button>
                  </div>
                ) : (
                  <>
                    <div style={{textAlign:'center',marginBottom:'12px'}}>
                      <div style={{marginBottom:'6px',display:'flex',justifyContent:'center'}}>
                        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} height={20}/>
                      </div>
                      <h2 style={{fontSize:'14px',fontWeight:800,color:t.text}}>Transfer to Complete Payment</h2>
                    </div>
                    <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px',padding:'14px',marginBottom:'10px'}}>
                      {bankTransferDetails.account_name && (
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px',paddingBottom:'8px',borderBottom:`1px solid ${t.border}`}}>
                          <span style={{fontSize:'11px',color:t.textMuted}}>Account Name</span>
                          <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{bankTransferDetails.account_name}</span>
                        </div>
                      )}
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px',paddingBottom:'8px',borderBottom:`1px solid ${t.border}`}}>
                        <span style={{fontSize:'11px',color:t.textMuted}}>Bank</span>
                        <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{bankTransferDetails.bank_name}</span>
                      </div>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'8px',paddingBottom:'8px',borderBottom:`1px solid ${t.border}`}}>
                        <span style={{fontSize:'11px',color:t.textMuted}}>Account Number</span>
                        <div style={{display:'flex',alignItems:'center',gap:'8px'}}>
                          <span style={{fontSize:'15px',fontWeight:800,color:t.accent,fontFamily:'monospace',letterSpacing:'1px'}}>{bankTransferDetails.account_number}</span>
                          <button onClick={copyAccountNumber} style={{background:accountCopied?`${t.success}18`:'none',border:`1px solid ${accountCopied?t.success:t.border}`,borderRadius:'6px',padding:'3px 8px',fontSize:'11px',color:accountCopied?t.success:t.textMuted,cursor:'pointer',fontFamily:'inherit',whiteSpace:'nowrap'}}>
                            {accountCopied?'✅ Copied':'📋 Copy'}
                          </button>
                        </div>
                      </div>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:transferCountdown?'8px':0,paddingBottom:transferCountdown?'8px':0,borderBottom:transferCountdown?`1px solid ${t.border}`:'none'}}>
                        <span style={{fontSize:'11px',color:t.textMuted}}>Amount</span>
                        <span style={{fontSize:'15px',fontWeight:800,color:t.text}}>₦{Number(bankTransferDetails.transfer_amount||bankTransferDetails.amount).toLocaleString('en-NG')}</span>
                      </div>
                      {transferCountdown && (
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                          <span style={{fontSize:'11px',color:t.textMuted}}>Expires In</span>
                          <span style={{fontSize:'13px',fontWeight:800,color:transferCountdown==='expired'?t.danger:t.gold,fontFamily:'monospace'}}>
                            {transferCountdown==='expired'?'Expired':transferCountdown}
                          </span>
                        </div>
                      )}
                    </div>
                    <p style={{fontSize:'11px',color:t.textFaint,marginBottom:'10px',lineHeight:1.5}}>
                      ⚠️ Your bank app may show a slightly different beneficiary name: trust the <strong style={{color:t.textMuted}}>account number and bank</strong> above.
                    </p>
                    <div style={{display:'flex',gap:8,alignItems:'flex-start',marginBottom:'10px',padding:'9px 11px',background:`${t.danger}18`,border:`1.5px solid ${t.danger}`,borderRadius:'8px'}}>
                      <span style={{fontSize:14,flexShrink:0,lineHeight:1.3}}>🏦</span>
                      <p style={{fontSize:'11px',color:t.text,lineHeight:1.5,margin:0}}>
                        <strong style={{color:t.danger}}>UBA users:</strong> United Bank for Africa is currently unable to complete transfers to our payment processor. Please use a different bank to complete this payment.
                      </p>
                    </div>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:'8px',padding:'10px',background:`${t.accent}0c`,border:`1px solid ${t.accent}30`,borderRadius:'10px',marginBottom:'10px'}}>
                      <div style={{width:'14px',height:'14px',border:`2px solid ${t.accent}40`,borderTopColor:t.accent,borderRadius:'50%',animation:'spin 0.8s linear infinite',flexShrink:0}}/>
                      <span style={{fontSize:'11px',color:t.accent,fontWeight:600}}>Waiting for your transfer…</span>
                    </div>
                    <button onClick={()=>{if(bankTransferPollRef.current)clearInterval(bankTransferPollRef.current);setShowUpgrade(false);setUpgradeStep(1);}} className="dash-btn-outline" style={{width:'100%',padding:'9px',marginBottom:'10px'}}>Cancel</button>
                    <div style={{textAlign:'center',fontSize:'11px',color:t.textFaint,lineHeight:1.5}}>
                      Powered by Vipline Technologies Limited<br/>🔒 Secured via Flutterwave
                    </div>
                  </>
                )}
              </div>
            )}

            {upgradeStep===5 && paymentSuccessInfo && (
              <div style={{padding:'28px 24px',textAlign:'center'}}>
                <div style={{width:'56px',height:'56px',borderRadius:'50%',background:`${t.success}18`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:'28px',margin:'0 auto 16px'}}>✅</div>
                <h2 style={{fontSize:'17px',fontWeight:800,color:t.text,marginBottom:'6px'}}>Payment Received</h2>
                <p style={{fontSize:'13px',color:t.textMuted,marginBottom:'20px'}}>Your subscription is now active.</p>
                <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:'12px',padding:'16px',marginBottom:'16px',textAlign:'left'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px',paddingBottom:'10px',borderBottom:`1px solid ${t.border}`}}>
                    <span style={{fontSize:'12px',color:t.textMuted}}>Plan</span>
                    <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>
                      {(() => {
                        const raw = paymentSuccessInfo.plan || '';
                        // paymentSuccessInfo.plan can arrive as the raw lowercase
                        // DB key ('elite') rather than the admin's display name
                        // ('Elite') depending on which checkout path set it -
                        // always fall back to Sentence case so it never shows
                        // lowercase regardless of source.
                        return siteSettings?.plans_json?.[raw.toLowerCase()]?.name
                          || (raw ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase() : '');
                      })()}
                    </span>
                  </div>
                  {paymentSuccessInfo.amount && (
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px',paddingBottom:'10px',borderBottom:`1px solid ${t.border}`}}>
                      <span style={{fontSize:'12px',color:t.textMuted}}>Amount Paid</span>
                      <span style={{fontSize:'13px',fontWeight:700,color:t.success}}>₦{Number(paymentSuccessInfo.amount).toLocaleString('en-NG')}</span>
                    </div>
                  )}
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'10px',paddingBottom:'10px',borderBottom:`1px solid ${t.border}`}}>
                    <span style={{fontSize:'12px',color:t.textMuted}}>Date</span>
                    <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{new Date().toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})}</span>
                  </div>
                  {paymentSuccessInfo.expires && (
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                      <span style={{fontSize:'12px',color:t.textMuted}}>Next Billing</span>
                      <span style={{fontSize:'13px',fontWeight:700,color:t.text}}>{new Date(paymentSuccessInfo.expires).toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})}</span>
                    </div>
                  )}
                </div>
                <p style={{fontSize:'11px',color:t.textFaint,marginBottom:'20px'}}>🔒 Payment processed securely via Flutterwave</p>
                <button onClick={()=>{if(successRedirectRef.current)clearTimeout(successRedirectRef.current);window.location.href=`/dashboard?pt=${paymentSuccessInfo.pt||'ok'}${paymentSuccessInfo.plan?`&plan=${encodeURIComponent(paymentSuccessInfo.plan)}`:''}`;}} className="dash-btn-primary" style={{width:'100%',padding:'12px',fontSize:'14px',fontWeight:700}}>
                  Go to Dashboard →
                </button>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* ── CHANGE PASSWORD MODAL ── */}
    {showPwModal&&(
        <div onClick={()=>setShowPwModal(false)} style={{position:'fixed',inset:0,zIndex:300,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:20,padding:32,width:'100%',maxWidth:420,position:'relative',boxShadow:'0 24px 64px rgba(0,0,0,0.35)'}}>

            <button onClick={()=>setShowPwModal(false)} style={{position:'absolute',top:8,right:8,width:40,height:40,borderRadius:'50%',background:t.bgSecondary,border:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:14,color:t.textMuted}}
              onMouseEnter={e=>{e.currentTarget.style.background=t.danger+'18';e.currentTarget.style.color=t.danger;e.currentTarget.style.borderColor=t.danger+'40';}}
              onMouseLeave={e=>{e.currentTarget.style.background=t.bgSecondary;e.currentTarget.style.color=t.textMuted;e.currentTarget.style.borderColor=t.border;}}>✕</button>

            {pwSuccess?(
              <div style={{textAlign:'center',padding:'16px 0 24px'}}>
                <div style={{fontSize:52,marginBottom:12}}>✅</div>
                <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:6}}>Password Updated!</h2>
                <p style={{fontSize:13,color:t.textMuted}}>Your password has been changed successfully.</p>
              </div>
            ):(
              <>
                <div style={{textAlign:'center',marginBottom:24}}>
                  <div style={{fontSize:36,marginBottom:10}}>🔐</div>
                  <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:4}}>Change Password</h2>
                  <p style={{fontSize:13,color:t.textMuted}}>Enter your current password then choose a new one</p>
                </div>

                {/* Current Password */}
                <div style={{marginBottom:16}}>
                  <label style={{fontSize:13,fontWeight:600,color:t.textMuted,display:'block',marginBottom:6}}>Current Password</label>
                  <div style={{position:'relative'}}>
                    <input type={pwShowCurrent?'text':'password'} value={pwForm.current}
                      onChange={e=>setPwForm(p=>({...p,current:e.target.value}))}
                      placeholder="Your current password"
                      style={{width:'100%',padding:'11px 44px 11px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,color:t.text,fontSize:14,outline:'none',fontFamily:'inherit',boxSizing:'border-box'}}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}/>
                    <button onClick={()=>setPwShowCurrent(s=>!s)} aria-label={pwShowCurrent?'Hide password':'Show password'} style={{position:'absolute',right:4,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',fontSize:15,color:t.textMuted,width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center'}}>{pwShowCurrent?'🙈':'👁️'}</button>
                  </div>
                </div>

                {/* New Password */}
                <div style={{marginBottom:8}}>
                  <label style={{fontSize:13,fontWeight:600,color:t.textMuted,display:'block',marginBottom:6}}>New Password</label>
                  <div style={{position:'relative'}}>
                    <input type={pwShowNew?'text':'password'} value={pwForm.newPw}
                      onChange={e=>setPwForm(p=>({...p,newPw:e.target.value}))}
                      placeholder="Min. 8 characters"
                      style={{width:'100%',padding:'11px 44px 11px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,color:t.text,fontSize:14,outline:'none',fontFamily:'inherit',boxSizing:'border-box'}}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=t.border}/>
                    <button onClick={()=>setPwShowNew(s=>!s)} aria-label={pwShowNew?'Hide password':'Show password'} style={{position:'absolute',right:4,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',fontSize:15,color:t.textMuted,width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center'}}>{pwShowNew?'🙈':'👁️'}</button>
                  </div>
                </div>

                {/* Strength meter */}
                {pwForm.newPw&&(
                  <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,padding:'12px 14px',marginBottom:14}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:7}}>
                      <span style={{fontSize:12,fontWeight:600,color:t.textMuted}}>Password strength</span>
                      <span style={{fontSize:12,fontWeight:700,color:pwStrength.color}}>{pwStrength.label}</span>
                    </div>
                    <div style={{height:5,background:t.border,borderRadius:4,overflow:'hidden',marginBottom:6}}>
                      <div style={{width:pwStrength.width,height:'100%',background:pwStrength.color,borderRadius:4,transition:'width 0.3s,background 0.3s'}}/>
                    </div>
                    <p style={{fontSize:11,color:t.textFaint}}>{pwStrength.tip}</p>
                  </div>
                )}

                {/* Confirm Password */}
                <div style={{marginBottom:8}}>
                  <label style={{fontSize:13,fontWeight:600,color:t.textMuted,display:'block',marginBottom:6}}>Confirm New Password</label>
                  <div style={{position:'relative'}}>
                    <input type={pwShowConfirm?'text':'password'} value={pwForm.confirm}
                      onChange={e=>setPwForm(p=>({...p,confirm:e.target.value}))}
                      placeholder="Repeat new password"
                      style={{width:'100%',padding:'11px 44px 11px 14px',background:t.bgSecondary,border:`1px solid ${pwForm.confirm&&pwForm.newPw!==pwForm.confirm?t.danger:t.border}`,borderRadius:10,color:t.text,fontSize:14,outline:'none',fontFamily:'inherit',boxSizing:'border-box'}}
                      onFocus={e=>e.target.style.borderColor=t.accent}
                      onBlur={e=>e.target.style.borderColor=pwForm.confirm&&pwForm.newPw!==pwForm.confirm?t.danger:t.border}/>
                    <button onClick={()=>setPwShowConfirm(s=>!s)} aria-label={pwShowConfirm?'Hide password':'Show password'} style={{position:'absolute',right:4,top:'50%',transform:'translateY(-50%)',background:'none',border:'none',cursor:'pointer',fontSize:15,color:t.textMuted,width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center'}}>{pwShowConfirm?'🙈':'👁️'}</button>
                  </div>
                </div>
                {pwForm.confirm&&pwForm.newPw!==pwForm.confirm&&<p style={{fontSize:12,color:t.danger,marginBottom:14}}>⚠️ Passwords do not match</p>}

                {pwError&&(
                  <div style={{background:`${t.danger}12`,border:`1px solid ${t.danger}30`,borderRadius:10,padding:'10px 14px',marginBottom:14,fontSize:13,color:t.danger}}>
                    ⚠️ {pwError}
                  </div>
                )}

                <div style={{display:'flex',gap:10,marginTop:4}}>
                  <button onClick={()=>setShowPwModal(false)} className="dash-btn-outline" style={{flex:1}}>Cancel</button>
                  <button onClick={async()=>{
                    const canSubmit = pwForm.current && pwForm.newPw.length>=8 && pwForm.newPw===pwForm.confirm;
                    if(!canSubmit||pwSaving) return;
                    setPwSaving(true); setPwError(''); setPwSuccess(false);
                    try {
                      const token = localStorage.getItem('vr-token');
                      const res = await fetch(`${API}/api/auth/change-password`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({currentPassword:pwForm.current,newPassword:pwForm.newPw})});
                      const data = await res.json();
                      if(!res.ok){ setPwError(data.message||'Failed to update password'); }
                      else { setPwSuccess(true); setPwForm({current:'',newPw:'',confirm:''}); setTimeout(()=>{ setPwSuccess(false); setShowPwModal(false); },2000); }
                    } catch(e){ setPwError('Network error. Please try again.'); }
                    setPwSaving(false);
                  }}
                  disabled={!(pwForm.current&&pwForm.newPw.length>=8&&pwForm.newPw===pwForm.confirm)||pwSaving}
                  className="dash-btn-primary" style={{flex:2,opacity:!(pwForm.current&&pwForm.newPw.length>=8&&pwForm.newPw===pwForm.confirm)||pwSaving?0.5:1,cursor:!(pwForm.current&&pwForm.newPw.length>=8&&pwForm.newPw===pwForm.confirm)||pwSaving?'not-allowed':'pointer'}}>
                    {pwSaving?'⏳ Updating...':'Update Password'}
                  </button>
                </div>
                <p style={{fontSize:11,color:t.textFaint,marginTop:12,textAlign:'center',lineHeight:1.6}}>Use 8+ characters · Mix uppercase, numbers & symbols</p>
              </>
            )}
          </div>
        </div>
      )}

      {/* ══════ EMAIL VERIFICATION MODAL ══════ */}
      {showVerifyModal&&(
        <div onClick={closeVerifyModal} style={{position:'fixed',inset:0,zIndex:300,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:20,padding:32,width:'100%',maxWidth:420,position:'relative',boxShadow:'0 24px 64px rgba(0,0,0,0.35)'}}>
            <button onClick={closeVerifyModal} style={{position:'absolute',top:8,right:8,width:40,height:40,borderRadius:'50%',background:t.bgSecondary,border:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:14,color:t.textMuted}}>✕</button>

            {verifyStage==='success'?(
              <div style={{textAlign:'center',padding:'16px 0 24px'}}>
                <div style={{fontSize:52,marginBottom:12}}>✅</div>
                <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:6}}>Email Verified!</h2>
                <p style={{fontSize:13,color:t.textMuted,marginBottom:20}}>Your email address is now confirmed.</p>
                <button onClick={closeVerifyModal} className="dash-btn-primary" style={{width:'100%'}}>Done</button>
              </div>
            ):verifyStage==='code'?(
              <>
                <div style={{textAlign:'center',marginBottom:24}}>
                  <div style={{fontSize:36,marginBottom:10}}>📧</div>
                  <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:4}}>Enter Verification Code</h2>
                  <p style={{fontSize:13,color:t.textMuted}}>We sent a 6-digit code to {profile?.email}</p>
                </div>
                <input value={verifyCode} onChange={e=>setVerifyCode(e.target.value.replace(/\D/g,'').slice(0,6))}
                  placeholder="6-digit code" inputMode="numeric" maxLength={6}
                  style={{width:'100%',padding:'13px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,color:t.text,fontSize:18,letterSpacing:6,textAlign:'center',outline:'none',fontFamily:'inherit',boxSizing:'border-box',marginBottom:14}}/>
                {verifyError&&<div style={{background:`${t.danger}12`,border:`1px solid ${t.danger}30`,borderRadius:10,padding:'10px 14px',marginBottom:14,fontSize:13,color:t.danger}}>⚠️ {verifyError}</div>}
                <button onClick={submitVerifyCode} disabled={verifyCode.length!==6||verifySending} className="dash-btn-primary" style={{width:'100%',opacity:verifyCode.length!==6||verifySending?0.5:1,marginBottom:10}}>
                  {verifySending?'⏳ Verifying...':'Verify'}
                </button>
                <button onClick={sendVerifyCode} disabled={verifyResendIn>0||verifySending} style={{width:'100%',background:'none',border:'none',color:verifyResendIn>0?t.textFaint:t.accent,fontSize:13,fontWeight:600,cursor:verifyResendIn>0?'not-allowed':'pointer',fontFamily:'inherit',padding:8}}>
                  {verifyResendIn>0?`Resend code in ${verifyResendIn}s`:'Resend code'}
                </button>
              </>
            ):(
              <>
                <div style={{textAlign:'center',marginBottom:24}}>
                  <div style={{fontSize:36,marginBottom:10}}>📧</div>
                  <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:4}}>Verify Your Email</h2>
                  <p style={{fontSize:13,color:t.textMuted}}>We'll send a 6-digit code to {profile?.email||'your email address'}</p>
                </div>
                {verifyError&&<div style={{background:`${t.danger}12`,border:`1px solid ${t.danger}30`,borderRadius:10,padding:'10px 14px',marginBottom:14,fontSize:13,color:t.danger}}>⚠️ {verifyError}</div>}
                <button onClick={sendVerifyCode} disabled={verifySending} className="dash-btn-primary" style={{width:'100%',opacity:verifySending?0.7:1}}>
                  {verifySending?'⏳ Sending...':'Send Verification Code'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ══════ DELETE ACCOUNT MODAL ══════ */}
      {showDeleteModal&&(
        <div onClick={()=>{setShowDeleteModal(false);setDeletePassword('');setDeleteConfirmText('');setDeleteError('');}} style={{position:'fixed',inset:0,zIndex:300,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.danger}40`,borderRadius:20,padding:32,width:'100%',maxWidth:440,position:'relative',boxShadow:'0 24px 64px rgba(0,0,0,0.35)'}}>
            <button onClick={()=>{setShowDeleteModal(false);setDeletePassword('');setDeleteConfirmText('');setDeleteError('');}} style={{position:'absolute',top:8,right:8,width:40,height:40,borderRadius:'50%',background:t.bgSecondary,border:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:14,color:t.textMuted}}>✕</button>

            <div style={{textAlign:'center',marginBottom:22}}>
              <div style={{fontSize:36,marginBottom:10}}>⚠️</div>
              <h2 style={{fontSize:18,fontWeight:800,color:t.danger,marginBottom:4}}>Delete Your Account</h2>
              <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6}}>This permanently deactivates your account. Your subscription, referral, and job application history stay on record for billing and compliance, but you will never be able to sign in again.</p>
            </div>

            <div style={{marginBottom:14}}>
              <label style={{fontSize:13,fontWeight:600,color:t.textMuted,display:'block',marginBottom:6}}>Confirm your password</label>
              <input type="password" value={deletePassword} onChange={e=>setDeletePassword(e.target.value)} placeholder="Your current password"
                style={{width:'100%',padding:'11px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,color:t.text,fontSize:14,outline:'none',fontFamily:'inherit',boxSizing:'border-box'}}/>
            </div>
            <div style={{marginBottom:18}}>
              <label style={{fontSize:13,fontWeight:600,color:t.textMuted,display:'block',marginBottom:6}}>Type <strong style={{color:t.danger}}>DELETE</strong> to confirm</label>
              <input value={deleteConfirmText} onChange={e=>setDeleteConfirmText(e.target.value)} placeholder="DELETE"
                style={{width:'100%',padding:'11px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10,color:t.text,fontSize:14,outline:'none',fontFamily:'inherit',boxSizing:'border-box'}}/>
            </div>

            {deleteError&&<div style={{background:`${t.danger}12`,border:`1px solid ${t.danger}30`,borderRadius:10,padding:'10px 14px',marginBottom:14,fontSize:13,color:t.danger}}>⚠️ {deleteError}</div>}

            <div style={{display:'flex',gap:10}}>
              <button onClick={()=>{setShowDeleteModal(false);setDeletePassword('');setDeleteConfirmText('');setDeleteError('');}} className="dash-btn-outline" style={{flex:1}}>Cancel</button>
              <button onClick={submitDeleteAccount} disabled={deleteSaving||deleteConfirmText.trim().toUpperCase()!=='DELETE'||!deletePassword}
                style={{flex:2,background:t.danger,color:'#fff',border:'none',borderRadius:10,padding:'11px 16px',fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit',opacity:deleteSaving||deleteConfirmText.trim().toUpperCase()!=='DELETE'||!deletePassword?0.5:1}}>
                {deleteSaving?'⏳ Deleting...':'Permanently Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}

            {/* ══════ JOB DETAIL MODAL (single instance) ══════ */}
      {jobModal && (() => {
        const modalJobId   = jobModal.id || jobModal.job_id;
        const isModalApplied = appliedJobIds.includes(modalJobId);
        const applyLink    = jobModal.apply_link || jobModal.apply_url || jobModal.source_url;

        // When user clicks Apply Directly → record the application in DB + local state
        const handleDirectApply = async () => {
          sessionStorage.removeItem('vr-pending-job');
          if (!isModalApplied && modalJobId) {
            // Optimistic update
            setAppliedJobIds(prev => [...prev, modalJobId]);
            try {
              const token = localStorage.getItem('vr-token');
              await fetch(`${API}/api/applications`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  job_id:     modalJobId,
                  job_title:  jobModal.title,
                  company:    jobModal.company || jobModal.company_name,
                  apply_url:  applyLink,
                  status:     'applied',
                }),
              });
              fetchApplications();
            } catch(e) { /* keep optimistic update even if API call fails */ }
          }
        };

        return (
          <div onClick={()=>{ setJobModal(null); setCvChoice(null); }} style={{position:'fixed',inset:0,zIndex:500,background:'rgba(0,0,0,0.65)',backdropFilter:'blur(6px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
            <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:20,width:'100%',maxWidth:680,maxHeight:'90vh',display:'flex',flexDirection:'column',boxShadow:'0 24px 64px rgba(0,0,0,0.4)',overflow:'hidden'}}>

              {/* Header */}
              <div style={{padding:'20px 24px',borderBottom:`1px solid ${t.border}`,display:'flex',alignItems:'flex-start',gap:14,flexShrink:0}}>
                <div style={{width:48,height:48,borderRadius:12,background:`${t.accent}15`,border:`1.5px solid ${t.accent}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,fontWeight:800,color:t.accent,flexShrink:0}}>
                  {(jobModal.company||'J')[0].toUpperCase()}
                </div>
                <div style={{flex:1,minWidth:0}}>
                  <h2 style={{fontSize:18,fontWeight:800,color:t.text,marginBottom:4,letterSpacing:'-0.3px'}}>{jobModal.title}</h2>
                  <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                    {jobModal.is_gated ? (
                      <span style={{fontSize:13,color:t.textMuted,display:'flex',alignItems:'center',gap:5}}>
                        <span>🔒</span><span style={{filter:'blur(4px)',userSelect:'none'}}>Confidential Employer</span>
                      </span>
                    ) : (
                      <span style={{fontSize:13,color:t.textMuted}}>{jobModal.company}</span>
                    )}
                    <span style={{background:`${t.success}18`,color:t.success,fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:100}}>🌍 Worldwide</span>
                    {jobModal.category&&<span style={{background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,padding:'2px 8px',borderRadius:100}}>{jobModal.category}</span>}
                    {isModalApplied&&<span style={{background:`${t.success}15`,color:t.success,fontSize:11,fontWeight:800,padding:'2px 10px',borderRadius:100,border:`1px solid ${t.success}30`}}>✓ Applied</span>}
                  </div>
                </div>
                <button onClick={()=>{ setJobModal(null); setCvChoice(null); }} style={{background:'none',border:'none',cursor:'pointer',color:t.textFaint,fontSize:24,lineHeight:1,flexShrink:0,width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center'}}>×</button>
              </div>

              {/* Description - scrollable */}
              <div style={{flex:1,overflowY:'auto',padding:'20px 24px'}}>
                {jobModal.description ? (
                  <div
                    className="vr-job-desc"
                    dangerouslySetInnerHTML={{__html: sanitizeHtml((()=>{
                      const html = jobModal.description||'';
                      const isHtml = html.includes('<p>')||html.includes('<ul>')||html.includes('<div>')||html.includes('<br');
                      if(isHtml) return html;
                      return html.replace(/[*][*]([^*]+)[*][*]/g,'<strong>$1</strong>').replace(/\n/g,'<br/>');
                    })())}}
                  />
                ) : (
                  <div style={{textAlign:'center',padding:'40px 0',color:t.textMuted}}>
                    <p style={{fontSize:14}}>No description available.</p>
                    <a href={applyLink||'#'} target="_blank" rel="noopener noreferrer" style={{color:t.accent,fontSize:13,fontWeight:600}}>View on source →</a>
                  </div>
                )}
              </div>

              {/* Action panel */}
              <div style={{borderTop:`1px solid ${t.border}`,padding:'20px 24px',flexShrink:0,background:resolved==='dark'?'rgba(13,21,48,0.95)':t.bgSecondary}}>

                {/* Gated - Free plan, show upgrade prompt instead of apply flow */}
                {jobModal.is_gated ? (
                  <div style={{textAlign:'center',padding:'8px 0'}}>
                    <div style={{fontSize:36,marginBottom:8}}>🔒</div>
                    <p style={{fontSize:15,fontWeight:800,color:t.text,marginBottom:4}}>This company is reserved for subscribers</p>
                    <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,marginBottom:16}}>Subscribe to see the employer's name and apply directly.</p>
                    <button onClick={()=>{ setJobModal(null); setShowUpgradeGate(true); }}
                      style={{padding:'12px 28px',background:t.accent,color:'#fff',border:'none',borderRadius:11,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                      🔒 Unlock to Apply →
                    </button>
                  </div>
                ) : isModalApplied ? (
                  <div style={{textAlign:'center',padding:'8px 0'}}>
                    <div style={{fontSize:36,marginBottom:8}}>✅</div>
                    <p style={{fontSize:15,fontWeight:800,color:t.success,marginBottom:4}}>You've already applied to this job!</p>
                    <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,marginBottom:16}}>Track your application status in the Activity section. Good luck! 🤞</p>
                    <button onClick={()=>{ setJobModal(null); setCvChoice(null); setActiveNav('activity'); }}
                      style={{padding:'11px 28px',background:`${t.success}15`,color:t.success,border:`1px solid ${t.success}40`,borderRadius:11,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                      View Activity →
                    </button>
                  </div>
                ) : (
                  <>
                    {cvChoice===null&&(
                      <>
                        <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6,textAlign:'center'}}>Want a CV tailored specifically for this job?</p>
                        <p style={{fontSize:13,color:t.textMuted,textAlign:'center',marginBottom:16,lineHeight:1.6}}>Our AI reads the full description and builds an ATS-optimized CV that passes any resume scanner.</p>
                        <div style={{display:'flex',gap:10}}>
                          <button onClick={()=>setCvChoice('yes')} style={{flex:1,padding:'12px',background:t.accent,color:'#fff',border:'none',borderRadius:11,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit',boxShadow:`0 4px 14px ${t.accent}40`}}>
                            ✨ Yes, build my ATS CV
                          </button>
                          <button onClick={()=>setCvChoice('no')} style={{flex:1,padding:'12px',background:'transparent',color:t.textMuted,border:`1.5px solid ${t.border}`,borderRadius:11,fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                            No, I'll apply directly
                          </button>
                        </div>
                      </>
                    )}

                    {cvChoice==='yes'&&(
                      <div style={{textAlign:'center'}}>
                        <div style={{fontSize:32,marginBottom:10}}>📄</div>
                        <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>Read the full description carefully above</p>
                        <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,marginBottom:16}}>When ready, click below to generate your tailored ATS CV.</p>
                        <div style={{display:'flex',gap:10}}>
                          <button
                            onClick={()=>{
                              setSelectedJob({...jobModal, prefillDescription:`Position: ${jobModal.title}\nCompany: ${jobModal.company}\n${jobModal.description||''}`});
                              setActiveNav('cv');
                              setJobModal(null);
                              setCvChoice(null);
                            }}
                            style={{flex:1,padding:'12px',background:t.accent,color:'#fff',border:'none',borderRadius:11,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                            Generate My ATS CV →
                          </button>
                          <button onClick={()=>setCvChoice(null)} style={{padding:'12px 16px',background:'transparent',color:t.textFaint,border:`1px solid ${t.border}`,borderRadius:11,fontSize:13,cursor:'pointer',fontFamily:'inherit'}}>Back</button>
                        </div>
                      </div>
                    )}

                    {cvChoice==='no'&&(
                      <div style={{textAlign:'center'}}>
                        <div style={{fontSize:32,marginBottom:10}}>🌐</div>
                        <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>Read the description carefully before applying</p>
                        <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,marginBottom:16}}>Make sure you meet the requirements and tailor your message to the company's needs.</p>
                        <div style={{display:'flex',gap:10}}>
                          {applyLink ? (
                            <a
                              href={applyLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={handleDirectApply}
                              style={{flex:1,padding:'12px',background:t.accent,color:'#fff',borderRadius:11,fontSize:14,fontWeight:700,textDecoration:'none',textAlign:'center'}}>
                              Apply Directly →
                            </a>
                          ) : (
                            <button disabled style={{flex:1,padding:'12px',background:t.bgSecondary,color:t.textFaint,border:`1px solid ${t.border}`,borderRadius:11,fontSize:14,cursor:'not-allowed',fontFamily:'inherit'}}>No apply link</button>
                          )}
                          <button onClick={()=>setCvChoice(null)} style={{padding:'12px 16px',background:'transparent',color:t.textFaint,border:`1px solid ${t.border}`,borderRadius:11,fontSize:13,cursor:'pointer',fontFamily:'inherit'}}>Back</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {showUpgradeGate && (
        <UpgradeGateModal t={t} isLoggedIn={true} onClose={()=>setShowUpgradeGate(false)} />
      )}

    </div>
  );
}