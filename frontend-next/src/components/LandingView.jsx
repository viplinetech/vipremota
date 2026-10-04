'use client';

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import BrandLogo from './BrandLogo';
import AdBanner from './AdBanner';
import CompanyCopyright from './CompanyCopyright';
import { useTheme } from '@/context/ThemeContext';
import { API_URL } from '@/lib/api';
import { goCra, craLinkProps } from '@/lib/dashboardHandoff';
import { performLogout } from '@/lib/logout';
import { consumeLogoutHandoff } from '@/lib/logoutHandoff';

const THEMES = {
  dark: {
    bg:'#06091A', bgSecondary:'#080D20', bgCard:'#0D1530', bgCardHover:'#111C38',
    border:'#1B2845', borderHover:'#2A4A8F', text:'#EEF2FF', textMuted:'#7B8FAD',
    textFaint:'#3A4F70', accent:'#3B82F6', accentHover:'#2563EB', gold:'#F59E0B',
    navBg:'rgba(6,9,26,0.95)', success:'#22C55E', danger:'#EF4444',
    gradText:'linear-gradient(130deg,#60A5FA 0%,#818CF8 50%,#34D399 100%)',
    glow:'rgba(59,130,246,0.15)', cardShadow:'0 0 0 1px rgba(255,255,255,0.04) inset',
    tableBg:'#0A1020', tableRow:'#0D1530', tableRowAlt:'#0F182E',
  },
  light: {
    bg:'#F8FAFF', bgSecondary:'#EEF2FF', bgCard:'#FFFFFF', bgCardHover:'#F5F8FF',
    border:'#E1E8F5', borderHover:'#93C5FD', text:'#0A1628', textMuted:'#4A5568',
    textFaint:'#94A3B8', accent:'#2563EB', accentHover:'#1D4ED8', gold:'#D97706',
    navBg:'rgba(248,250,255,0.96)', success:'#16A34A', danger:'#DC2626',
    gradText:'linear-gradient(130deg,#2563EB 0%,#6366F1 50%,#0EA5E9 100%)',
    glow:'rgba(37,99,235,0.08)', cardShadow:'0 1px 4px rgba(0,0,0,0.06)',
    tableBg:'#F8FAFF', tableRow:'#FFFFFF', tableRowAlt:'#F5F8FF',
  },
};

// Icon/color lookup for every category currently on the platform, plus a
// generic fallback for any future category an admin adds - the actual list
// of WHICH categories to show comes from live admin settings
// (site_settings.job_categories_json) at render time, not from this array;
// this only supplies the visual styling. Keeping icon/color as a lookup
// (rather than hardcoding the whole category list) means a newly-added
// admin category shows up here automatically, just with a generic icon
// until this map is updated - never silently missing entirely.
const CATEGORY_STYLE = {
  'Tech & Development':            {icon:'💻', color:'#6366F1'},
  'Design & Creative':             {icon:'🎨', color:'#EC4899'},
  'Marketing & Growth':            {icon:'📈', color:'#F59E0B'},
  'Writing & Content':             {icon:'✍️', color:'#14B8A6'},
  'Customer Support':              {icon:'🎧', color:'#22C55E'},
  'Sales & Business Dev':          {icon:'💼', color:'#EF4444'},
  'Business & Operations':         {icon:'⚙️', color:'#64748B'},
  'Virtual & Executive Assistant': {icon:'🗂️', color:'#0EA5E9'},
  'Project & Program Management':  {icon:'📋', color:'#7C3AED'},
  'Product':                       {icon:'📦', color:'#0EA5E9'},
  'Data & Analytics':              {icon:'📊', color:'#8B5CF6'},
  'Finance & Accounting':          {icon:'💰', color:'#F97316'},
  'HR & Recruiting':               {icon:'👥', color:'#06B6D4'},
  'Education & Training':          {icon:'📚', color:'#A855F7'},
};
const DEFAULT_CATEGORY_NAMES = Object.keys(CATEGORY_STYLE);

const FEATURES = [
  {icon:'🔍',tag:'Automated',  title:'Daily Job Discovery',      desc:'600+ global job boards scanned nightly. Fresh, verified matches waiting in your dashboard every morning.'},
  {icon:'🛡️',tag:'Protected', title:'Scam Detection AI',        desc:'Every listing is screened by our fraud detection engine before it reaches you. No fake companies, no upfront fees.'},
  {icon:'📄',tag:'Instant',    title:'AI CV Builder',            desc:'An ATS-optimized CV tailored to any job description in under 60 seconds, with no templates to wrestle with.'},
  {icon:'✉️',tag:'Personal',   title:'Cover Letter Writer',      desc:'A dedicated cover letter for every application, written for that exact company and role, every time.'},
  {icon:'📧',tag:'Real-time',  title:'Email Job Alerts',         desc:'The moment a matching role appears, it lands in your inbox. No app to install, no dashboard to babysit.'},
  {icon:'🌍',tag:'Verified',   title:'Worldwide Remote Only',    desc:'Every listing is filtered for roles Nigerians can genuinely apply to and get hired for, with no visa traps.'},
  {icon:'📢',tag:'Daily',      title:'LinkedIn Content Engine',  desc:'A unique, niche-tailored LinkedIn post crafted for you every day of the month, so you stay consistently visible to the recruiters searching for someone like you.'},
  {icon:'💼',tag:'Optimized',  title:'Profile Optimization Suite', desc:'A professional-grade optimization system for your LinkedIn and Upwork profiles, tuned to rank higher and convert views into interviews.'},
  {icon:'🎥',tag:'Practice',   title:'AI Interview Studio',      desc:'Realistic voice, audio, and video mock interviews with AI feedback, backed by face-detection proctoring that keeps every session honest.'},
];

const STEPS = [
  {n:'01',title:'Build your profile once',          desc:'Skills, experience, career history: stored permanently so you never repeat yourself.'},
  {n:'02',title:'Receive verified daily matches',   desc:'Jobs matched to your profile arrive every morning, pre-checked for scams and eligibility.'},
  {n:'03',title:'Generate your application in 60 seconds', desc:'Select a job. Get a tailored CV and cover letter, ATS-optimized and ready to send.'},
  {n:'04',title:'Apply directly to the company',   desc:"Submit through the company's own process with an application built to actually get seen."},
];

const PLANS = [
  {id:'basic',name:'Basic',price:2000,popular:false,gold:false,desc:'For job seekers just getting started.',
   features:['10 job matches per week','2 CVs + Cover Letters/month','Email job alerts','Referral wallet'],
   missing:['Priority matching','LinkedIn review','Monthly Zoom coaching']},
  {id:'pro',name:'Pro',price:5000,popular:true,gold:false,desc:'For serious job seekers ready to land fast.',
   features:['Unlimited job matches daily','Unlimited CVs + Cover Letters','Priority Email Job Alerts','Referral wallet','Priority matching'],
   missing:['LinkedIn profile review','Monthly Zoom coaching']},
  {id:'elite',name:'Elite',price:10000,popular:false,gold:true,desc:'Every advantage for ambitious professionals.',
   features:['Unlimited job matches daily','Unlimited CVs + Cover Letters','Priority Email Job Alerts','Referral wallet','Priority matching','LinkedIn profile review','Monthly group Zoom coaching'],
   missing:[]},
];

const FAQS = [
  {q:'Is VipRemota really free to start?',a:'Yes, 7-day full access, no credit card required.'},
  {q:'Can Nigerians actually get these remote jobs?',a:"Absolutely. Every listing is filtered to remove US/UK/EU-only roles. If it's in your dashboard, you can apply."},
  {q:'How does scam detection work?',a:'Every job is scanned for suspicious phrases, fake companies, Gmail-only contacts, upfront fees and unrealistic salaries before you ever see it.'},
  {q:'How is this different from LinkedIn or Indeed?',a:"LinkedIn and Indeed show every job globally with no filtering for your situation. VipRemota searches 600+ platforms, removes scams, checks Nigerian eligibility, and builds your CV for each job. It's a career agent, not a job board."},
  {q:'How does the AI CV builder work?',a:'Our AI reads the full job description, extracts ATS keywords, and rebuilds your CV around them in under 60 seconds.'},
  {q:'How often are jobs updated?',a:'Every night. Fresh verified matches arrive in your dashboard every morning.'},
  {q:'What payment methods do you accept?',a:'Bank transfer, secured via Flutterwave. You get a dedicated account number to pay into and your plan activates as soon as the transfer clears.'},
  {q:'Can I cancel anytime?',a:'Yes. No contracts, no penalties. Cancel from your dashboard and access continues until the end of your billing period.'},
];

const BADGES = [
  {icon:'🔒',label:'SSL Encrypted'},
  {icon:'💳',label:'Secured by Flutterwave'},
  {icon:'🛡️',label:'Scam-Free Guarantee'},
  {icon:'🔐',label:'Data Privacy'},
  {icon:'✅',label:'Verified Remote Only'},
  {icon:'🌍',label:'African Applicant Verified'},
  {icon:'↩️',label:'Cancel Anytime'},
  {icon:'📞',label:'WhatsApp Support'},
];

function FloatingCard({job, style, delay=0}) {
  const catColors = {'Tech & Development':'#6366F1','Design & Creative':'#EC4899','Marketing & Growth':'#F59E0B','Customer Support':'#22C55E','Sales & Business Dev':'#EF4444','Data & Analytics':'#8B5CF6','Finance & Accounting':'#F97316','Writing & Content':'#14B8A6','Business & Operations':'#64748B','HR & Recruiting':'#06B6D4','Education & Training':'#A855F7'};
  const color = catColors[job?.category] || '#3B82F6';
  const initials = (job?.company||'Co').substring(0,2).toUpperCase();
  return (
    <div style={{
      position:'absolute', ...style,
      background:'#FFFFFF', borderRadius:14, padding:'12px 16px', width:230,
      boxShadow:'0 12px 40px rgba(0,0,0,0.14),0 2px 8px rgba(0,0,0,0.06)',
      animation:'float-card 5s ease-in-out infinite', animationDelay:`${delay}s`,
      border:'1px solid rgba(0,0,0,0.07)', zIndex:10, backdropFilter:'blur(4px)',
    }}>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}>
        <div style={{width:36,height:36,borderRadius:10,background:`${color}15`,border:`2px solid ${color}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:800,color,flexShrink:0}}>
          {job?.company_logo
            /* eslint-disable-next-line @next/next/no-img-element -- job company logo, external/dynamic URL */
            ? <img src={job.company_logo} alt="" style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:8}}/>
            : initials}
        </div>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:12,fontWeight:700,color:'#0A1628',lineHeight:1.3,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{job?.title||'Senior Engineer'}</div>
          <div style={{fontSize:11,color:'#64748B',marginTop:1}}>{job?.company||'Global Company'}</div>
        </div>
        <span style={{background:'#DCFCE7',color:'#16A34A',fontSize:11,fontWeight:800,padding:'2px 7px',borderRadius:100,flexShrink:0,letterSpacing:'0.3px'}}>NEW</span>
      </div>
      <div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
        <span style={{background:'#F0FDF4',color:'#16A34A',fontSize:11,fontWeight:700,padding:'3px 9px',borderRadius:100,border:'1px solid #BBF7D0'}}>🌍 Worldwide</span>
        <span style={{background:`${color}10`,color,fontSize:11,fontWeight:700,padding:'3px 9px',borderRadius:100,border:`1px solid ${color}25`}}>{(job?.category||'Remote').split(' & ')[0]}</span>
      </div>
    </div>
  );
}

export default function LandingView({ initialSettings }) {
  const { resolved, toggle } = useTheme();
  const router = useRouter();
  const [scrolled,setScrolled]     = useState(false);
  const [menuOpen,setMenuOpen]     = useState(false);
  const [openFaq,setOpenFaq]       = useState(null);
  const [jobCount,setJobCount]     = useState(0);
  const [liveJobs,setLiveJobs]     = useState([]);
  const [heroJobs,setHeroJobs]     = useState([null,null,null]);
  const [jobsLoading,setJobsLoading] = useState(false);
  const [activeCategory,setActiveCategory] = useState('All');
  const [searchInput,setSearchInput]       = useState('');
  const [searchQuery,setSearchQuery]       = useState('');
  const [billing,setBilling]       = useState('monthly');
  const [announcement,setAnnouncement] = useState(null);
  const [adBannerConfig,setAdBannerConfig] = useState(null);
  const announcementRef = useRef(null);
  const [announcementHeight,setAnnouncementHeight] = useState(0);
  useLayoutEffect(() => {
    if (!announcement) { setAnnouncementHeight(0); return; }
    const measure = () => setAnnouncementHeight(announcementRef.current?.offsetHeight || 0);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [announcement]);
  const [trialDays,setTrialDays]   = useState('7');
  const [trialFeatures,setTrialFeatures] = useState(['Unlimited job matches','Unlimited CVs','Email job alerts','Priority matching']);
  const [dynamicPlans,setDynamicPlans] = useState(PLANS);
  const [dynamicFaqs,setDynamicFaqs]   = useState(FAQS);
  const [testimonials,setTestimonials] = useState([]);
  const [contactInfo,setContactInfo]   = useState({whatsapp:'',email:''});
  const [perPage,setPerPage]           = useState(10);
  const [showCount,setShowCount]       = useState(10);
  const [isLoggedIn,setIsLoggedIn]     = useState(false);
  const [totalJobCount,setTotalJobCount] = useState(0);
  const [localSearch,setLocalSearch]   = useState('');
  const [alertModal,setAlertModal]     = useState(false);
  const [alertCategory,setAlertCategory] = useState('All');
  const [loginToast,setLoginToast]     = useState(null);
  const [siteSettings,setSiteSettings] = useState(initialSettings || null);
  const [planLimits,setPlanLimits] = useState(null);

  // Live category list, admin-configured (site_settings.job_categories_json) -
  // falls back to the platform default only until settings load, so this
  // never silently drifts out of sync with what's actually in the database.
  const categories = useMemo(() => {
    const adminCats = Array.isArray(siteSettings?.job_categories_json)
      ? siteSettings.job_categories_json.filter(c => c.active !== false).map(c => c.name).filter(Boolean)
      : [];
    const names = adminCats.length ? adminCats : DEFAULT_CATEGORY_NAMES;
    return [
      { id: 'All', icon: '🌍', color: '#3B82F6' },
      ...names.map(name => ({ id: name, ...(CATEGORY_STYLE[name] || { icon: '🏢', color: '#64748B' }) })),
    ];
  }, [siteSettings]);

  // Resolves the same {trialDays}/{basicCv}/{proCl}/etc. placeholders admins
  // can type into pricing-page copy, so a manually-written FAQ answer can
  // reference real live limits instead of a number that drifts out of sync.
  const fillFaqTemplate = (str) => {
    if (typeof str !== 'string') return str;
    return str
      .replace(/\{trialDays\}/g, trialDays)
      .replace(/\{basicCv\}/g, planLimits?.basic?.cv ?? 'N/A')
      .replace(/\{basicCl\}/g, planLimits?.basic?.coverletter ?? 'N/A')
      .replace(/\{proCv\}/g, planLimits?.pro?.cv ?? 'N/A')
      .replace(/\{proCl\}/g, planLimits?.pro?.coverletter ?? 'N/A')
      .replace(/\{eliteCv\}/g, planLimits?.elite?.cv ?? 'N/A')
      .replace(/\{eliteCl\}/g, planLimits?.elite?.coverletter ?? 'N/A');
  };
  const t = THEMES[resolved];

  const handleGetAlerts = useCallback((category = 'All') => {
    const token    = localStorage.getItem('vr-token');
    if (!token) {
      const cat = category !== 'All' ? `&category=${encodeURIComponent(category)}` : '';
      router.push(`/register?source=alert${cat}`);
    } else {
      setAlertCategory(category);
      setAlertModal(true);
    }
  }, [router]);

  const filteredJobs = React.useMemo(() => {
    if (!localSearch.trim()) return liveJobs;
    const q = localSearch.toLowerCase().trim();
    return liveJobs.filter(job =>
      (job.title    || '').toLowerCase().includes(q) ||
      (job.company  || '').toLowerCase().includes(q) ||
      (job.category || '').toLowerCase().includes(q)
    );
  }, [liveJobs, localSearch]);

  const visibleFilteredJobs = filteredJobs.slice(0, showCount);

  useEffect(()=>{ consumeLogoutHandoff(); setIsLoggedIn(!!localStorage.getItem('vr-token')); },[]);

  useEffect(()=>{
    const fn=()=>setScrolled(window.scrollY>12);
    window.addEventListener('scroll',fn);
    return()=>window.removeEventListener('scroll',fn);
  },[]);

  useEffect(()=>{
    (async()=>{
      try{
        const res=await fetch(`${API_URL}/api/jobs?status=active&limit=1`);
        if(!res.ok)return;
        const d=await res.json();
        const count=d.total||d.count||d.jobs?.length||0;
        if(count>0){ setJobCount(count); setTotalJobCount(count); }
      }catch(e){}
    })();
  },[]);

  const applySettings=(s)=>{
    setSiteSettings(s);
    if(s.trial_days)setTrialDays(String(s.trial_days));
    if(s.announcement_active==='true'&&s.announcement_text)setAnnouncement({text:s.announcement_text,type:s.announcement_type||'info'});
    if(s.support_whatsapp||s.support_email)setContactInfo({whatsapp:s.support_whatsapp||'',email:s.support_email||''});
    if(s.faqs_json)try{const f=(Array.isArray(s.faqs_json)?s.faqs_json:JSON.parse(s.faqs_json)).filter(x=>x.active!==false);setDynamicFaqs(f);}catch(e){}
    if(s.testimonials_json)try{const tm=(Array.isArray(s.testimonials_json)?s.testimonials_json:JSON.parse(s.testimonials_json)).filter(x=>x.active!==false);setTestimonials(tm);}catch(e){}
    if(s.plans_json)try{
      const parsedPlans=typeof s.plans_json==='string'?JSON.parse(s.plans_json):s.plans_json;
      // 'trial' isn't a paid tier - it drives the Free Trial banner below,
      // not a card in the Basic/Pro/Elite grid.
      const p=Object.entries(parsedPlans).filter(([id])=>id!=='trial').map(([id,v])=>({id,name:v.name,price:Number(v.price||0),popular:id==='pro',gold:id==='elite',desc:v.desc||'',features:v.features||[],missing:[]}));
      if(p.length)setDynamicPlans(p);
      if(Array.isArray(parsedPlans.trial?.features)&&parsedPlans.trial.features.length)setTrialFeatures(parsedPlans.trial.features);
    }catch(e){}
    if(s.ad_banners_json)try{const parsedAds=typeof s.ad_banners_json==='string'?JSON.parse(s.ad_banners_json):s.ad_banners_json;setAdBannerConfig(parsedAds.landing||null);}catch(e){}
  };

  useEffect(()=>{
    if(initialSettings) applySettings(initialSettings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);

  useEffect(()=>{
    (async()=>{
      try{
        const res=await fetch(`${API_URL}/api/settings`);if(!res.ok)return;
        const{settings:s}=await res.json();
        applySettings(s);
      }catch(e){}
    })();
    (async()=>{
      try{
        const res=await fetch(`${API_URL}/api/cv/plan-limits`);
        if(res.ok){const data=await res.json();setPlanLimits(data.limits||null);}
      }catch(e){}
    })();
  },[]);

  useEffect(()=>{
    (async()=>{
      setJobsLoading(true);
      try{
        const p=new URLSearchParams({status:'active',limit:100});
        if(activeCategory!=='All') p.set('category',activeCategory);
        if(searchQuery) p.set('search',searchQuery);
        const res=await fetch(`${API_URL}/api/jobs?${p}`);
        if(!res.ok)return;
        const d=await res.json();
        const jobs=d.jobs||d||[];
        setLiveJobs(jobs);
        if(d.total&&!searchQuery&&activeCategory==='All') setTotalJobCount(d.total);
        if(jobs.length>0&&!searchQuery&&activeCategory==='All') setJobCount(d.total||jobs.length);
        if(jobs.length>=3){
          const shuffled=[...jobs].sort(()=>Math.random()-0.5);
          setHeroJobs(shuffled.slice(0,3));
        } else if(jobs.length>0){
          setHeroJobs(jobs.slice(0,3));
        }
      }catch(e){setLiveJobs([]);}
      finally{setJobsLoading(false);}
    })();
  },[activeCategory,searchQuery]);

  const handleApply = useCallback((job, e) => {
    e.preventDefault(); e.stopPropagation();
    const token = localStorage.getItem('vr-token');
    const pending = {
      id: job.id||'', title: job.title||'', company: job.company||'',
      apply_link: job.apply_link||job.apply_url||job.source_url||'',
      source_url: job.source_url||'', source_name: job.source_name||'',
      category: job.category||'', description: job.description||'',
      redirect: '/dashboard?applyJob='+(job.id||''),
    };
    sessionStorage.setItem('vr-pending-job', JSON.stringify(pending));

    if(token){
      goCra('/dashboard?applyJob='+(job.id||''));
    } else {
      setLoginToast({ title: job.title, company: job.company, jobId: job.id||'' });
      setTimeout(() => setLoginToast(null), 8000);
    }
  },[router]);

  const computePrice=(price)=>{
    if(billing==='quarterly')return{per:Math.round(price*0.83),save:17};
    if(billing==='annual')return{per:Math.round(price*0.75),save:25};
    return{per:price,save:0};
  };

  const highlight = (text = '', query = '') => {
    if (!query.trim() || !text) return text;
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.substring(0, idx)}
        <mark style={{background:`${t.accent}25`,color:t.accent,borderRadius:3,padding:'0 2px',fontWeight:700}}>{text.substring(idx, idx + query.length)}</mark>
        {text.substring(idx + query.length)}
      </>
    );
  };

  const catColor=(cat)=>{const m={'Tech & Development':'#6366F1','Design & Creative':'#EC4899','Marketing & Growth':'#F59E0B','Writing & Content':'#14B8A6','Customer Support':'#22C55E','Sales & Business Dev':'#EF4444','Data & Analytics':'#8B5CF6','Finance & Accounting':'#F97316','HR & Recruiting':'#06B6D4','Business & Operations':'#64748B','Education & Training':'#A855F7'};return m[cat]||t.accent;};

  const fmtDate=(d)=>{
    if(!d)return'Recently';
    const diff=Math.floor((Date.now()-new Date(d))/86400000);
    if(diff===0)return'Today';if(diff===1)return'Yesterday';
    if(diff<7)return diff+'d ago';if(diff<30)return Math.floor(diff/7)+'w ago';
    return Math.floor(diff/30)+'mo ago';
  };

  return (
    <div style={{minHeight:'100vh',background:`radial-gradient(ellipse 1000px 620px at 12% -6%, ${t.accent}${resolved==='dark'?'2b':'16'}, transparent 62%), radial-gradient(ellipse 800px 560px at 94% 2%, ${t.gold}${resolved==='dark'?'22':'12'}, transparent 56%), ${t.bg}`,color:t.text,fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif",overflowX:'hidden'}}>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
        html{scroll-behavior:smooth}
        ::-webkit-scrollbar{width:4px}
        ::-webkit-scrollbar-track{background:${t.bg}}
        ::-webkit-scrollbar-thumb{background:${t.border};border-radius:4px}

        @keyframes float-card{0%,100%{transform:translateY(0)}50%{transform:translateY(-10px)}}
        @keyframes pulse-dot{0%,100%{box-shadow:0 0 0 0 rgba(34,197,94,0.5)}50%{box-shadow:0 0 0 8px rgba(34,197,94,0)}}
        @keyframes shimmer{0%{background-position:-200% center}100%{background-position:200% center}}
        @keyframes vr-badge-glow{0%,100%{box-shadow:0 3px 10px rgba(0,0,0,0.25),0 0 0 0 rgba(245,158,11,0.5)}50%{box-shadow:0 3px 10px rgba(0,0,0,0.25),0 0 0 5px rgba(245,158,11,0)}}
        @keyframes vr-badge-star{0%,100%{transform:rotate(0deg) scale(1)}50%{transform:rotate(-8deg) scale(1.12)}}
        .vr-popular-badge{animation:vr-badge-glow 2.6s ease-in-out infinite}
        .vr-popular-badge svg{animation:vr-badge-star 1.8s ease-in-out infinite;transform-origin:center}
        @keyframes fade-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}

        .vr-grad{background:${t.gradText};background-size:200% auto;-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;animation:shimmer 5s linear infinite}
        .vr-btn{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;border:none;cursor:pointer;font-family:inherit;font-weight:700;border-radius:12px;transition:all 0.22s;white-space:nowrap}
        .vr-btn-primary{background:${t.accent};color:#fff;padding:12px 24px;font-size:14px;box-shadow:0 4px 16px ${t.accent}44}
        .vr-btn-primary:hover{background:${t.accentHover};transform:translateY(-2px);box-shadow:0 8px 24px ${t.accent}55}
        .vr-btn-ghost{background:transparent;color:${t.textMuted};padding:12px 22px;font-size:14px;border:1.5px solid ${t.border}}
        .vr-btn-ghost:hover{border-color:${t.accent};color:${t.accent}}
        .vr-nav-link{color:${t.textMuted};text-decoration:none;font-size:14px;font-weight:500;transition:color 0.2s}
        .vr-nav-link:hover{color:${t.text}}
        .vr-card{background:${t.bgCard};border:1px solid ${t.border};border-radius:16px;transition:all 0.25s;box-shadow:${t.cardShadow}}
        .vr-card:hover{border-color:${t.borderHover};transform:translateY(-3px);box-shadow:0 12px 32px ${t.glow}}
        .vr-faq-btn{width:100%;background:transparent;border:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;padding:20px 24px;text-align:left;gap:16px;color:${t.text};font-family:inherit}
        .vr-search-box:focus-within{border-color:${t.accent}!important;box-shadow:0 0 0 3px ${t.accent}15!important}

        .vr-job-row{display:grid;grid-template-columns:2.6fr 1.4fr 0.85fr 0.85fr 110px;align-items:center;gap:12px;padding:14px 20px;border-bottom:1px solid ${t.border};transition:background 0.15s;cursor:pointer}
        .vr-job-row:hover{background:${t.bgCardHover}}
        .vr-job-row:last-child{border-bottom:none}

        .vr-cat-pill{display:inline-flex;align-items:center;gap:5px;padding:6px 14px;border-radius:100px;border:1.5px solid ${t.border};background:${t.bgCard};color:${t.textMuted};cursor:pointer;font-size:12px;font-weight:600;font-family:inherit;transition:all 0.18s;white-space:nowrap}
        .vr-cat-pill:hover{border-color:${t.borderHover};color:${t.text}}
        .vr-cat-pill.active{border-width:2px}

        .vr-input{background:transparent;border:none;outline:none;font-family:inherit;font-size:14px;color:${t.text};width:100%}
        .vr-input::placeholder{color:${t.textFaint}}

        @media(max-width:900px){
          .vr-hero-grid{grid-template-columns:1fr!important}
          .vr-hero-cards{display:none!important}
          .vr-job-table-header{display:none!important}
          .vr-job-row{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:10px!important}
          .vr-job-row .hide-mobile{display:none!important}
          .vr-job-row .vr-job-action{justify-content:stretch!important}
          .vr-job-row .vr-job-action button{width:100%!important;padding:11px 16px!important;font-size:13px!important}
          .vr-feat-grid{grid-template-columns:1fr 1fr!important}
          .vr-pricing-grid{grid-template-columns:1fr!important}
          .vr-stats-grid{grid-template-columns:repeat(2,1fr)!important}
          .vr-trust-grid{grid-template-columns:repeat(2,1fr)!important}
          .vr-desktop-only{display:none!important}
          .vr-hero-h1{font-size:38px!important;letter-spacing:-1.5px!important}
          .vr-section{padding:56px 16px!important}
        }
        @media(min-width:901px){.vr-mobile-only{display:none!important}}
        /* Fixed 32px side padding + no gap floor on the nav meant the logo
           and the theme-toggle/CTA cluster could shrink to zero space
           between them on narrow Android phones (~360px and below) and
           visibly touch. gap gives a hard floor space-between can't
           collapse past; the tighter padding reclaims width for both
           items to actually fit with breathing room. */
        @media(max-width:400px){
          .vr-header-nav{padding:0 14px!important;gap:10px!important;}
        }
        @media(min-width:401px) and (max-width:640px){
          .vr-header-nav{padding:0 20px!important;gap:10px!important;}
        }
      `}</style>

      <div style={{position:'absolute',width:1,height:1,overflow:'hidden',opacity:0,pointerEvents:'none'}} aria-hidden="true">
        <h1>VipRemota: Remote Jobs for Nigerians That Pay in Dollars</h1>
        <p>Find verified remote jobs Nigeria. Work from home jobs. Online jobs pay USD. Legit remote work Africans.</p>
      </div>

      {announcement&&(
        <div ref={announcementRef} style={{position:'fixed',top:0,left:0,right:0,zIndex:300,padding:'10px 24px',textAlign:'center',fontSize:13,fontWeight:600,background:announcement.type==='danger'?'#EF4444':announcement.type==='success'?'#22C55E':'#3B82F6',color:'#fff'}}>
          {announcement.text}
          <button onClick={()=>setAnnouncement(null)} style={{marginLeft:16,background:'none',border:'none',color:'#fff',cursor:'pointer',fontSize:16}}>✕</button>
        </div>
      )}

      {announcement&&<div style={{height:announcementHeight}} />}

      <nav className="vr-header-nav" style={{position:'fixed',top:announcementHeight,left:0,right:0,zIndex:200,height:64,display:'flex',alignItems:'center',padding:'0 32px',justifyContent:'space-between',background:scrolled?t.navBg:'transparent',backdropFilter:scrolled?'blur(20px)':'none',borderBottom:`1px solid ${scrolled?t.border:'transparent'}`,transition:'all 0.3s'}}>
        <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} />

        <div className="vr-desktop-only" style={{display:'flex',gap:28,alignItems:'center'}}>
          {['Features','How It Works','Pricing','FAQs'].map(l=>(
            <a key={l} href={`#${l.toLowerCase().replace(/ /g,'-')}`} className="vr-nav-link">{l}</a>
          ))}
          <Link href="/blog" className="vr-nav-link" style={{textDecoration:'none'}}>Blog</Link>
          <Link href="/jobs" style={{color:t.accent,fontSize:13,fontWeight:600,textDecoration:'none',border:`1.5px solid ${t.accent}33`,padding:'6px 14px',borderRadius:20,background:`${t.accent}08`}}>Browse Jobs</Link>
        </div>

        <div className="vr-desktop-only" style={{display:'flex',alignItems:'center',gap:10}}>
          <button onClick={toggle} style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
          {isLoggedIn
            ? <>
                <button onClick={()=>performLogout()} className="vr-nav-link" style={{background:'none',border:'none',cursor:'pointer',fontFamily:'inherit',fontSize:13,padding:'0 8px'}}>Sign Out</button>
                <Link {...craLinkProps('/dashboard')} className="vr-btn vr-btn-primary" style={{fontSize:13,padding:'9px 18px'}}>Dashboard →</Link>
              </>
            : <>
                <Link href="/login" className="vr-nav-link" style={{padding:'0 8px'}}>Login</Link>
                <Link href="/register" className="vr-btn vr-btn-primary" style={{fontSize:13,padding:'9px 18px'}}>Get Started Free →</Link>
              </>
          }
        </div>

        <div className="vr-mobile-only" style={{display:'flex',alignItems:'center',gap:8}}>
          <button onClick={toggle} style={{minWidth:'40px',minHeight:'40px',display:'flex',alignItems:'center',justifyContent:'center',borderRadius:9,border:`1px solid ${t.border}`,background:'none',color:t.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
          {isLoggedIn
            ? <Link {...craLinkProps('/dashboard')} className="vr-btn vr-btn-primary" style={{fontSize:12,padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',display:'inline-flex',alignItems:'center',whiteSpace:'nowrap'}}>Dashboard →</Link>
            : <Link href="/register" className="vr-btn vr-btn-primary" style={{fontSize:12,padding:'11px 14px',minHeight:'40px',boxSizing:'border-box',display:'inline-flex',alignItems:'center',whiteSpace:'nowrap'}}>Get Started</Link>
          }
          <button onClick={()=>setMenuOpen(o=>!o)} style={{background:'transparent',border:`1.5px solid ${t.border}`,cursor:'pointer',width:38,height:38,borderRadius:9,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:5,flexShrink:0}}>
            {[0,1,2].map(i=><div key={i} style={{width:16,height:1.5,background:t.textMuted,borderRadius:2}}/>)}
          </button>
        </div>
      </nav>

      {menuOpen&&(
        <div onClick={()=>setMenuOpen(false)} style={{position:'fixed',top:64+announcementHeight,left:0,right:0,zIndex:199,background:t.bgCard,borderBottom:`1px solid ${t.border}`,padding:'16px 24px',display:'flex',flexDirection:'column',boxShadow:'0 8px 32px rgba(0,0,0,0.2)'}}>
          {['Features','How It Works','Pricing','FAQs'].map(l=>(
            <a key={l} href={`#${l.toLowerCase().replace(/ /g,'-')}`} style={{textDecoration:'none',color:t.textMuted,fontSize:15,fontWeight:500,padding:'12px 0',borderBottom:`1px solid ${t.border}`}}>{l}</a>
          ))}
          <Link href="/blog" style={{textDecoration:'none',color:t.textMuted,fontSize:15,fontWeight:500,padding:'12px 0',borderBottom:`1px solid ${t.border}`}}>Blog</Link>
          <Link href="/jobs" style={{color:t.accent,fontSize:15,fontWeight:600,padding:'12px 0',textDecoration:'none'}}>Browse Jobs →</Link>
          {isLoggedIn ? (
            <button onClick={()=>performLogout()} style={{background:'none',border:'none',textAlign:'left',color:t.textMuted,fontSize:15,fontWeight:500,padding:'12px 0',cursor:'pointer',fontFamily:'inherit'}}>Sign Out</button>
          ) : (
            <Link href="/login" style={{color:t.textMuted,fontSize:15,fontWeight:500,padding:'12px 0',textDecoration:'none'}}>Login</Link>
          )}
        </div>
      )}

      <section style={{padding:'100px 48px 60px',minHeight:'92vh',display:'flex',alignItems:'center'}}>
        <div style={{maxWidth:1200,margin:'0 auto',width:'100%'}}>
          <div className="vr-hero-grid" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:60,alignItems:'center'}}>

            <div style={{animation:'fade-up 0.6s ease forwards'}}>
              <div style={{display:'inline-flex',alignItems:'center',gap:8,background:resolved==='dark'?'rgba(59,130,246,0.1)':'rgba(37,99,235,0.06)',border:`1px solid ${t.accent}30`,color:t.accent,fontSize:12,fontWeight:700,padding:'7px 16px',borderRadius:100,marginBottom:28,letterSpacing:'0.3px'}}>
                <span style={{width:7,height:7,borderRadius:'50%',background:'#22C55E',animation:'pulse-dot 2s infinite'}}/>
                {jobCount.toLocaleString()} remote jobs verified this week
              </div>

              <h1 className="vr-hero-h1" style={{fontSize:58,fontWeight:900,lineHeight:1.06,letterSpacing:'-2.5px',color:t.text,marginBottom:20}}>
               Dollar-paying <span className="vr-grad">Remote </span> Jobs for <br/>
                <span className="vr-grad"> Nigerians</span><br/>
              </h1>

              <p style={{fontSize:17,color:t.textMuted,lineHeight:1.8,maxWidth:480,marginBottom:36}}>
               We remove location-restricted jobs, so you only see remote opportunities open to Nigerians.
              </p>

              <div className="vr-search-box" style={{display:'flex',alignItems:'center',gap:10,background:t.bgCard,border:`1.5px solid ${t.border}`,borderRadius:14,padding:'10px 10px 10px 20px',marginBottom:20,transition:'all 0.2s',boxShadow:t.cardShadow}}>
                <span style={{fontSize:16,color:t.textFaint,flexShrink:0}}>🔍</span>
                <input className="vr-input" value={searchInput} onChange={e=>setSearchInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){setSearchQuery(searchInput);document.getElementById('jobs-table')?.scrollIntoView({behavior:'smooth'})}}} placeholder="Search job, company, or skill..."/>
                <button onClick={()=>{setSearchQuery(searchInput);document.getElementById('jobs-table')?.scrollIntoView({behavior:'smooth'});}} className="vr-btn vr-btn-primary" style={{flexShrink:0,padding:'10px 20px',borderRadius:10}}>Search Jobs</button>
              </div>

              <div style={{display:'flex',flexWrap:'wrap',gap:16}}>
                {['No scams','100% remote','Nigeria eligible','Free 3-day trial'].map(s=>(
                  <span key={s} style={{display:'flex',alignItems:'center',gap:6,color:t.textFaint,fontSize:13}}>
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="7" fill="#22C55E" fillOpacity="0.15"/><path d="M4 7l2 2 4-4" stroke="#22C55E" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    {s}
                  </span>
                ))}
              </div>

              <div className="vr-stats-grid" style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:0,marginTop:40,paddingTop:32,borderTop:`1px solid ${t.border}`}}>
                {[
                  {num:'500+',label:'Verified Sources'},
                  {num:'40+',label:'Countries Hiring'},
                  {num:'Daily',label:'New Job Added'},
                  {num:'100%',label:'Human Reviewed'},
                ].map((s,i)=>(
                  <div key={i} style={{padding:'0 16px',borderRight:i<3?`1px solid ${t.border}`:'none'}}>
                    <div style={{fontSize:24,fontWeight:900,color:t.text,letterSpacing:'-1px',lineHeight:1}}>{s.num}</div>
                    <div style={{color:t.textFaint,fontSize:12,marginTop:4,fontWeight:500}}>{s.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="vr-hero-cards" style={{position:'relative',height:520,minHeight:480}}>
              <div style={{position:'absolute',top:'50%',left:'50%',transform:'translate(-50%,-50%)',width:380,height:380,borderRadius:'50%',background:resolved==='dark'?'radial-gradient(circle,rgba(59,130,246,0.12),transparent 65%)':'radial-gradient(circle,rgba(37,99,235,0.07),transparent 65%)',pointerEvents:'none',zIndex:0}}/>
              <div style={{position:'absolute',inset:0,backgroundImage:`radial-gradient(circle, ${t.border} 1px, transparent 1px)`,backgroundSize:'28px 28px',opacity:0.5,zIndex:0,borderRadius:24}}/>

              <FloatingCard
                job={heroJobs[0]||{title:'Staff Frontend Engineer',company:'Automattic',category:'Tech & Development'}}
                style={{top:'2%',right:'4%'}}
                delay={0}
              />
              <FloatingCard
                job={heroJobs[1]||{title:'Product Designer',company:'Figma',category:'Design & Creative'}}
                style={{top:'15%',left:'0%'}}
                delay={1.8}
              />
              <FloatingCard
                job={heroJobs[2]||{title:'Developer Advocate',company:'Canonical',category:'Tech & Development'}}
                style={{bottom:'12%',right:'8%'}}
                delay={1.0}
              />

              <div style={{
                position:'absolute',top:'50%',left:'50%',
                transform:'translate(-50%,-50%)', background:t.bgCard,
                border:`2px solid ${t.accent}35`, borderRadius:18,padding:'16px 22px',
                textAlign:'center', boxShadow:`0 8px 28px ${t.glow},0 2px 8px rgba(0,0,0,0.06)`,
                zIndex:5, minWidth:160,
              }}>
                <div style={{fontSize:30,fontWeight:900,color:t.accent,letterSpacing:'-1.5px',lineHeight:1}}>
                  {jobCount>0?jobCount.toLocaleString():'...'}
                </div>
                <div style={{fontSize:11,color:t.textMuted,marginTop:4,fontWeight:600}}>Jobs Available</div>
                <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:5,marginTop:6}}>
                  <span style={{width:6,height:6,borderRadius:'50%',background:'#22C55E',animation:'pulse-dot 2s infinite'}}/>
                  <span style={{fontSize:11,color:t.success,fontWeight:700}}>Updated daily</span>
                </div>
              </div>
            </div>
          </div>

          <div style={{ marginTop: 48, paddingTop: 32, borderTop: `1px solid ${t.border}`, display: 'flex', justifyContent: 'center', alignItems: 'center', textAlign: 'center', paddingInline: 16 }}>
            <p style={{ margin: 0, maxWidth: 800, fontSize: 14, lineHeight: 1.7, color: t.textFaint, fontWeight: 500 }}>
              We monitor <strong>500+ verified global job sources</strong> to find remote opportunities that Nigerians can apply for.
            </p>
          </div>
        </div>
      </section>

      <section id="jobs-table" style={{padding:'0 0 80px'}}>
        <div style={{maxWidth:1200,margin:'0 auto',padding:'0 48px'}}>

          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:24,flexWrap:'wrap',gap:12}}>
            <div>
              <div style={{display:'inline-flex',alignItems:'center',gap:7,background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2px',textTransform:'uppercase',padding:'5px 14px',borderRadius:100,marginBottom:10}}>
                <span style={{width:5,height:5,borderRadius:'50%',background:t.accent,animation:'pulse-dot 2s infinite'}}/>
                Remote-anywhere jobs
              </div>
              <h2 style={{fontSize:28,fontWeight:800,letterSpacing:'-1px',color:t.text}}>
                The right next move, <span className="vr-grad">globally</span>
              </h2>
            </div>
            <div style={{display:'flex',gap:8,alignItems:'center'}}>
              <span style={{fontSize:13,color:t.textMuted}}>
                {localSearch
                  ? <>{filteredJobs.length} <span style={{color:t.textFaint}}>of {liveJobs.length}</span> jobs matched</>
                  : <>{liveJobs.length>0?liveJobs.length:totalJobCount>0?totalJobCount:''} {liveJobs.length>0?'jobs found':'jobs available'}</>
                }
              </span>
              <button onClick={()=>handleGetAlerts(activeCategory)} className="vr-btn vr-btn-primary" style={{fontSize:13,padding:'9px 18px',fontFamily:'inherit'}}>🔔 Get Job Alerts</button>
            </div>
          </div>

          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:20}}>
            {categories.map(cat=>(
              <button key={cat.id} onClick={()=>setActiveCategory(cat.id)}
                className={`vr-cat-pill${activeCategory===cat.id?' active':''}`}
                style={activeCategory===cat.id?{borderColor:cat.color,background:resolved==='dark'?`${cat.color}18`:`${cat.color}10`,color:cat.color}:{}}>
                {cat.icon} {cat.id}
              </button>
            ))}
          </div>

          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:16,gap:12,flexWrap:'wrap'}}>
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <span style={{fontSize:13,color:t.textMuted}}>Show</span>
              <select value={perPage} onChange={e=>{setPerPage(Number(e.target.value));setShowCount(Number(e.target.value));}} style={{padding:'6px 10px',borderRadius:8,border:`1px solid ${t.border}`,background:t.bgCard,color:t.text,fontSize:13,outline:'none',fontFamily:'inherit',cursor:'pointer'}}>
                {[10,25,50].map(n=><option key={n} value={n}>{n}</option>)}
              </select>
              <span style={{fontSize:13,color:t.textMuted}}>per page</span>
            </div>
            <div style={{display:'flex',alignItems:'center',gap:8,background:t.bgCard,border:`1.5px solid ${localSearch?t.accent:t.border}`,borderRadius:10,padding:'7px 12px',minWidth:320,transition:'all 0.2s'}}>
              <span style={{fontSize:14,color:localSearch?t.accent:t.textFaint,transition:'color 0.2s',flexShrink:0}}>🔍</span>
              <input
                className="vr-input"
                style={{fontSize:13}}
                value={localSearch}
                onChange={e=>{setLocalSearch(e.target.value);setShowCount(perPage);}}
                placeholder="Search title, company, category..."
                autoComplete="off"
              />
              {localSearch&&(
                <button onClick={()=>{setLocalSearch('');setShowCount(perPage);}} style={{background:'none',border:'none',cursor:'pointer',color:t.textFaint,fontSize:18,lineHeight:1,padding:'0 2px',flexShrink:0}}>×</button>
              )}
            </div>
          </div>

          <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:16,overflow:'hidden',boxShadow:t.cardShadow}}>
            <div className="vr-job-table-header" style={{display:'grid',gridTemplateColumns:'2.6fr 1.4fr 0.85fr 0.85fr 110px',gap:12,padding:'12px 20px',background:t.bgSecondary,borderBottom:`1px solid ${t.border}`}}>
              {[
                {h:'ROLE & COMPANY', mobile:false},
                {h:'JOB CATEGORY',   mobile:false},
                {h:'POSTED',         mobile:true},
                {h:'LOCATION',       mobile:true},
                {h:'ACTION',         mobile:false},
              ].map(({h,mobile},i)=>(
                <div key={h} className={mobile?'hide-mobile':''} style={{fontSize:11,fontWeight:700,color:t.textFaint,letterSpacing:'1px',textTransform:'uppercase',textAlign:i===4?'right':'left'}}>{h}</div>
              ))}
            </div>

            {jobsLoading?(
              <div style={{padding:'60px 20px',textAlign:'center',color:t.textMuted}}>
                <div style={{fontSize:32,marginBottom:12,animation:'float-card 1.5s ease-in-out infinite'}}>⏳</div>
                Loading verified jobs...
              </div>
            ):liveJobs.length===0?(
              <div style={{padding:'60px 20px',textAlign:'center'}}>
                <div style={{fontSize:48,marginBottom:12}}>🌍</div>
                <p style={{fontWeight:700,color:t.text,marginBottom:8}}>No jobs found</p>
                <p style={{fontSize:14,color:t.textMuted}}>Try a different category or search term</p>
              </div>
            ):(
              visibleFilteredJobs.map((job,i)=>{
                const cc=catColor(job.category);
                const initials=(job.company||'Co').substring(0,2).toUpperCase();
                return(
                  <div key={job.id||i} className="vr-job-row" style={{background:i%2===0?t.tableRow:t.tableRowAlt}}>

                    <div style={{display:'flex',alignItems:'center',gap:11,minWidth:0}}>
                      <div style={{width:42,height:42,borderRadius:11,background:`${cc}15`,border:`1.5px solid ${cc}22`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:13,fontWeight:800,color:cc,flexShrink:0,overflow:'hidden'}}>
                        {/* eslint-disable-next-line @next/next/no-img-element -- job company logo, external/dynamic URL */}
                        {job.company_logo?<img src={job.company_logo} alt="" style={{width:'100%',height:'100%',objectFit:'cover',borderRadius:10}}/>:initials}
                      </div>
                      <div style={{minWidth:0}}>
                        <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:4}}>
                          <span style={{fontSize:14,fontWeight:700,color:t.text,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{highlight(job.title,localSearch)}</span>
                          {i<3&&<span style={{background:'#DCFCE7',color:'#16A34A',fontSize:11,fontWeight:800,padding:'2px 7px',borderRadius:100,flexShrink:0,letterSpacing:'0.3px'}}>NEW</span>}
                        </div>
                        <div style={{display:'flex',alignItems:'center',gap:5,fontSize:12}}>
                          <span style={{color:'#16A34A',fontWeight:600}}>Remote</span>
                          <span style={{color:t.textFaint,fontSize:10}}>·</span>
                          <span style={{color:t.textMuted,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{highlight(job.company,localSearch)}</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      {job.category&&(
                        <span style={{display:'inline-flex',alignItems:'center',gap:5,background:`${cc}12`,color:cc,fontSize:11,fontWeight:700,padding:'4px 10px',borderRadius:100,border:`1px solid ${cc}20`,maxWidth:'100%',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          {(CATEGORY_STYLE[job.category]?.icon)||'💼'} {job.category}
                        </span>
                      )}
                    </div>

                    <div className="hide-mobile" style={{fontSize:12,color:t.textMuted}}>{fmtDate(job.posted_date||job.created_at)}</div>

                    <div className="hide-mobile">
                      <span style={{display:'inline-flex',alignItems:'center',gap:4,background:resolved==='dark'?'rgba(34,197,94,0.1)':'#F0FDF4',color:'#16A34A',fontSize:11,fontWeight:700,padding:'4px 10px',borderRadius:100,border:'1px solid rgba(34,197,94,0.25)'}}>
                        🌍 Worldwide
                      </span>
                    </div>

                    <div className="vr-job-action" style={{display:'flex',alignItems:'center',justifyContent:'flex-end'}}>
                      <button onClick={e=>handleApply(job,e)}
                        style={{fontSize:12,fontWeight:700,color:'#fff',background:t.accent,border:'none',borderRadius:8,padding:'8px 16px',cursor:'pointer',transition:'all 0.18s',whiteSpace:'nowrap',boxShadow:`0 2px 8px ${t.accent}35`}}
                        onMouseEnter={e=>{e.currentTarget.style.background=t.accentHover;e.currentTarget.style.transform='translateY(-1px)';e.currentTarget.style.boxShadow=`0 4px 14px ${t.accent}50`;}}
                        onMouseLeave={e=>{e.currentTarget.style.background=t.accent;e.currentTarget.style.transform='none';e.currentTarget.style.boxShadow=`0 2px 8px ${t.accent}35`;}}>
                        Apply →
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {filteredJobs.length>showCount&&(
            <div style={{textAlign:'center',marginTop:24}}>
              <button onClick={()=>setShowCount(p=>p+perPage)} className="vr-btn vr-btn-ghost" style={{fontSize:14,padding:'12px 32px',borderRadius:12}}>
                Load {Math.min(perPage,filteredJobs.length-showCount)} more jobs ({filteredJobs.length-showCount} remaining)
              </button>
            </div>
          )}
          {filteredJobs.length===0&&localSearch&&(
            <div style={{textAlign:'center',padding:'40px 20px',color:t.textMuted}}>
              <div style={{fontSize:36,marginBottom:12}}>🔍</div>
              <p style={{fontWeight:700,color:t.text,marginBottom:6}}>No results for &quot;{localSearch}&quot;</p>
              <p style={{fontSize:14}}>Try a different job title, company, or category</p>
              <button onClick={()=>setLocalSearch('')} style={{marginTop:16,background:t.accent,color:'#fff',border:'none',borderRadius:8,padding:'8px 20px',cursor:'pointer',fontWeight:600,fontFamily:'inherit',fontSize:13}}>
                Clear search
              </button>
            </div>
          )}
          {filteredJobs.length>0&&showCount>=filteredJobs.length&&!localSearch&&(
            <div style={{textAlign:'center',marginTop:24,display:'flex',gap:12,justifyContent:'center',flexWrap:'wrap'}}>
              <Link href="/jobs" className="vr-btn vr-btn-ghost" style={{fontSize:14,padding:'12px 28px',borderRadius:12}}>Browse All Jobs →</Link>
              <button onClick={()=>handleGetAlerts(activeCategory)} style={{fontSize:14,fontWeight:700,padding:'12px 28px',borderRadius:12,background:t.accent,color:'#fff',border:'none',cursor:'pointer',fontFamily:'inherit',boxShadow:`0 4px 14px ${t.accent}40`}}>
                🔔 Alert me when new jobs drop
              </button>
            </div>
          )}
        </div>
      </section>

      <div style={{maxWidth:1200,margin:'0 auto',padding:'0 48px'}}>
        <AdBanner config={adBannerConfig} />
      </div>

      <section id="features" className="vr-section" style={{padding:'80px 48px',background:t.bgSecondary,borderTop:`1px solid ${t.border}`,borderBottom:`1px solid ${t.border}`}}>
        <div style={{maxWidth:1200,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:52}}>
            <div style={{display:'inline-block',background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2.5px',textTransform:'uppercase',padding:'6px 16px',borderRadius:100,marginBottom:14}}>Built For You</div>
            <h2 style={{fontSize:38,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:12}}>Everything in one place</h2>
            <p style={{color:t.textMuted,fontSize:15,maxWidth:440,margin:'0 auto',lineHeight:1.75}}>Stop juggling 10+ job boards and endless browser tabs. VipRemota searches, verifies, and prepares your applications around the clock, even while you sleep.</p>
          </div>
          <div className="vr-feat-grid" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:14}}>
            {FEATURES.map((f,i)=>(
              <div key={i} className="vr-card" style={{padding:26}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
                  <span style={{fontSize:26}}>{f.icon}</span>
                  <span style={{background:`${t.accent}15`,color:t.accent,fontSize:11,fontWeight:700,padding:'3px 10px',borderRadius:100,letterSpacing:'0.5px',textTransform:'uppercase'}}>{f.tag}</span>
                </div>
                <h3 style={{fontWeight:700,fontSize:15,color:t.text,marginBottom:8}}>{f.title}</h3>
                <p style={{color:t.textMuted,fontSize:13,lineHeight:1.75}}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="vr-section" style={{padding:'80px 48px'}}>
        <div style={{maxWidth:680,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:52}}>
            <div style={{display:'inline-block',background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2.5px',textTransform:'uppercase',padding:'6px 16px',borderRadius:100,marginBottom:14}}>Simple Process</div>
            <h2 style={{fontSize:38,fontWeight:900,letterSpacing:'-1.5px',color:t.text}}>From signup to hired</h2>
          </div>
          <div style={{position:'relative'}}>
            <div style={{position:'absolute',left:22,top:24,bottom:24,width:2,background:`linear-gradient(to bottom,${t.accent},${t.accent}10)`,borderRadius:2}}/>
            {STEPS.map((s,i)=>(
              <div key={i} style={{display:'flex',gap:24,marginBottom:i<STEPS.length-1?36:0,position:'relative'}}>
                <div style={{width:46,height:46,borderRadius:'50%',background:`linear-gradient(135deg,${t.accent},#1E40AF)`,flexShrink:0,zIndex:1,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:900,fontSize:13,color:'#fff',boxShadow:`0 0 0 4px ${t.bg},0 0 0 6px ${t.accent}30`}}>{s.n}</div>
                <div style={{paddingTop:8}}>
                  <h3 style={{fontWeight:700,fontSize:17,color:t.text,marginBottom:7,letterSpacing:'-0.3px'}}>{s.title}</h3>
                  <p style={{color:t.textMuted,fontSize:14,lineHeight:1.8}}>{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {testimonials.length > 0
        && siteSettings?.testimonials_enabled !== 'false'
        && (!siteSettings?.testimonials_launch_date || new Date(siteSettings.testimonials_launch_date) <= new Date())
        && (
        <section id="testimonials" className="vr-section" style={{padding:'80px 48px',background:t.bgSecondary,borderTop:`1px solid ${t.border}`,borderBottom:`1px solid ${t.border}`}}>
          <div style={{maxWidth:1100,margin:'0 auto'}}>
            <div style={{textAlign:'center',marginBottom:48}}>
              <div style={{display:'inline-block',background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2.5px',textTransform:'uppercase',padding:'6px 16px',borderRadius:100,marginBottom:14}}>Real Results</div>
              <h2 style={{fontSize:38,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:10}}>Nigerians already winning remote roles</h2>
              <p style={{color:t.textMuted,fontSize:15,maxWidth:460,margin:'0 auto',lineHeight:1.7}}>Real members, real outcomes, not stock photos.</p>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:24}}>
              {testimonials.slice(0,6).map((tm,i)=>(
                <div key={tm.id||i} style={{
                  background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:18,padding:'26px 24px',
                  display:'flex',flexDirection:'column',gap:16,position:'relative',
                }}>
                  <div style={{color:t.gold,fontSize:14,letterSpacing:2}}>
                    {'★'.repeat(Math.max(1,Math.min(5,Number(tm.stars)||5)))}{'☆'.repeat(5-Math.max(1,Math.min(5,Number(tm.stars)||5)))}
                  </div>
                  <p style={{color:t.text,fontSize:15,lineHeight:1.75,fontWeight:500}}>&ldquo;{tm.quote}&rdquo;</p>
                  <div style={{display:'flex',alignItems:'center',gap:12,marginTop:'auto',paddingTop:8}}>
                    <div style={{width:40,height:40,borderRadius:'50%',background:`linear-gradient(135deg,${t.accent},#1E40AF)`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:800,fontSize:15,color:'#fff',flexShrink:0}}>
                      {(tm.name||'?')[0]}
                    </div>
                    <div>
                      <p style={{fontSize:14,fontWeight:700,color:t.text}}>{tm.name}</p>
                      {tm.role && <p style={{fontSize:12,color:t.textMuted}}>{tm.role}</p>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section id="pricing" className="vr-section" style={{padding:'80px 48px',background:t.bgSecondary,borderTop:`1px solid ${t.border}`,borderBottom:`1px solid ${t.border}`}}>
        <div style={{maxWidth:1100,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:48}}>
            <div style={{display:'inline-block',background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2.5px',textTransform:'uppercase',padding:'6px 16px',borderRadius:100,marginBottom:14}}>Pricing</div>
            <h2 style={{fontSize:38,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:10}}>Invest in your remote career</h2>
            <p style={{color:t.textMuted,fontSize:15,maxWidth:460,margin:'0 auto',lineHeight:1.7}}>Start free for {trialDays} days, no card needed. Prices in Naira.</p>
          </div>

          <div style={{background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.1),rgba(99,102,241,0.05))':'linear-gradient(135deg,rgba(37,99,235,0.06),rgba(99,102,241,0.03))',border:`1.5px solid ${t.accent}25`,borderRadius:20,padding:'36px 44px',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:24,marginBottom:32,position:'relative',overflow:'hidden'}}>
            <div style={{position:'absolute',top:-20,right:'8%',width:160,height:160,pointerEvents:'none',background:`radial-gradient(circle,${t.accent}18,transparent 70%)`}}/>
            <div style={{flex:1,minWidth:240}}>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
                <span style={{fontSize:20}}>🎁</span>
                <span style={{fontSize:11,fontWeight:700,letterSpacing:'2px',textTransform:'uppercase',color:t.accent}}>{trialDays}-Day Free Trial</span>
              </div>
              <h3 style={{fontSize:24,fontWeight:900,color:t.text,margin:'0 0 8px',letterSpacing:'-0.8px'}}>Try everything. Pay nothing.</h3>
              <p style={{fontSize:14,color:t.textMuted,margin:'0 0 18px',lineHeight:1.7}}>Full access to every feature, no credit card, no commitment.</p>
              <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
                {trialFeatures.map(f=>(
                  <span key={f} style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:12,fontWeight:600,color:t.textMuted}}>
                    <span style={{width:16,height:16,borderRadius:'50%',background:`${t.success}15`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:11,color:t.success}}>✓</span>{f}
                  </span>
                ))}
              </div>
            </div>
            <div style={{textAlign:'center',flexShrink:0}}>
              <div style={{fontSize:12,color:t.textMuted,marginBottom:4}}>Start today for</div>
              <div style={{fontSize:56,fontWeight:900,color:t.accent,lineHeight:1,letterSpacing:'-3px'}}>₦0</div>
              <div style={{fontSize:12,color:t.textFaint,marginBottom:18}}>for {trialDays} days</div>
              <Link href="/register" className="vr-btn vr-btn-primary" style={{fontSize:14,padding:'12px 28px'}}>Start Free Trial →</Link>
              <div style={{fontSize:11,color:t.textFaint,marginTop:8}}>Email verification · No card</div>
            </div>
          </div>

          <div style={{display:'flex',justifyContent:'center',marginBottom:28}}>
            <div style={{display:'flex',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:13,padding:4,gap:2}}>
              {[{id:'monthly',label:'Monthly'},{id:'quarterly',label:'Quarterly',sub:'Save 17%'},{id:'annual',label:'Annual',sub:'Save 25%'}].map(o=>(
                <button key={o.id} onClick={()=>setBilling(o.id)} style={{padding:'9px 20px',borderRadius:10,border:'none',cursor:'pointer',fontSize:13,fontWeight:billing===o.id?700:500,fontFamily:'inherit',background:billing===o.id?t.accent:'none',color:billing===o.id?'#fff':t.textMuted,transition:'all 0.2s'}}>
                  {o.label}
                  {o.sub&&<span style={{display:'block',fontSize:11,fontWeight:700,color:billing===o.id?'rgba(255,255,255,0.8)':t.success,marginTop:1}}>{o.sub}</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="vr-pricing-grid" style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:18}}>
            {dynamicPlans.map(plan=>{
              const isPro=plan.id==='pro'||plan.popular;
              const isElite=plan.id==='elite'||plan.gold;
              const price=computePrice(plan.price||0);
              return(
                <div key={plan.id} style={{borderRadius:20,padding:'28px 24px',display:'flex',flexDirection:'column',position:'relative',overflow:'hidden',transition:'transform 0.3s',background:isPro?`linear-gradient(145deg,${t.accent},#1E40AF)`:t.bgCard,border:isPro?'1px solid transparent':`1px solid ${t.border}`,boxShadow:isPro?`0 20px 56px ${t.accent}38`:t.cardShadow}}
                  onMouseEnter={e=>e.currentTarget.style.transform='translateY(-6px)'}
                  onMouseLeave={e=>e.currentTarget.style.transform='translateY(0)'}>
                  {isPro&&<div style={{position:'absolute',inset:0,pointerEvents:'none',background:'linear-gradient(135deg,rgba(255,255,255,0.06),transparent 60%)'}}/>}
                  {isElite&&!isPro&&<div style={{position:'absolute',top:0,left:0,right:0,height:3,background:`linear-gradient(90deg,${t.gold},#FBBF24,${t.gold})`}}/>}
                  {plan.popular&&(
                    <div className="vr-popular-badge" style={{position:'absolute',top:14,left:'50%',transform:'translateX(-50%)',background:'#FFFFFF',color:'#1E3A8A',fontSize:12,fontWeight:800,borderRadius:20,padding:'6px 16px 6px 12px',whiteSpace:'nowrap',letterSpacing:'0.03em',display:'flex',alignItems:'center',gap:5,border:'2px solid #F59E0B',boxShadow:'0 3px 10px rgba(0,0,0,0.25)',zIndex:2}}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="#F59E0B"><path d="M12 2l2.9 6.6L22 9.3l-5 4.9 1.2 7.1L12 17.8 5.8 21.3 7 14.2l-5-4.9 7.1-.7z"/></svg>
                      Most Popular
                    </div>
                  )}
                  <div style={{marginBottom:20,paddingTop:isPro?22:(isElite?6:0)}}>
                    <span style={{fontSize:11,fontWeight:700,letterSpacing:'2px',textTransform:'uppercase',color:isPro?'rgba(255,255,255,0.6)':isElite?t.gold:t.textMuted}}>{isElite&&!isPro?'👑 ':''}{plan.name}</span>
                    <div style={{margin:'10px 0 6px',display:'flex',alignItems:'flex-end',gap:6}}>
                      <span style={{fontSize:38,fontWeight:900,lineHeight:1,letterSpacing:'-2px',color:isPro?'#fff':t.text}}>₦{price.per.toLocaleString()}</span>
                      <span style={{fontSize:13,marginBottom:4,color:isPro?'rgba(255,255,255,0.5)':t.textFaint}}>/mo</span>
                    </div>
                    {billing!=='monthly'&&price.save>0&&<div style={{fontSize:11,fontWeight:700,color:isPro?'rgba(255,255,255,0.7)':t.success,marginBottom:8}}>Save {price.save}% vs monthly</div>}
                    <p style={{fontSize:13,lineHeight:1.6,color:isPro?'rgba(255,255,255,0.7)':t.textMuted}}>{plan.desc}</p>
                  </div>
                  <div style={{flex:1,marginBottom:20}}>
                    {(plan.features||[]).map((f,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:9,padding:'7px 0',borderBottom:`1px solid ${isPro?'rgba(255,255,255,0.1)':t.border}`}}>
                        <span style={{color:isPro?'#fff':isElite?t.gold:t.success,flexShrink:0,fontSize:12}}>✓</span>
                        <span style={{fontSize:13,color:isPro?'#fff':t.text}}>{typeof f==='string'?f:f.text}</span>
                      </div>
                    ))}
                    {(plan.missing||[]).map((f,i)=>(
                      <div key={i} style={{display:'flex',alignItems:'center',gap:9,padding:'7px 0',borderBottom:`1px solid ${isPro?'rgba(255,255,255,0.1)':t.border}`}}>
                        <span style={{color:isPro?'rgba(255,255,255,0.3)':t.textFaint,flexShrink:0,fontSize:12}}>✕</span>
                        <span style={{fontSize:13,color:isPro?'rgba(255,255,255,0.3)':t.textFaint}}>{f}</span>
                      </div>
                    ))}
                  </div>
                  {(()=>{
                    // Same target shape as PricingView.jsx: logged in goes
                    // straight to the Subscription tab with that plan's checkout
                    // modal open (UserDashboard.js reads ?subscribe=); logged out
                    // goes to Login carrying the intent via ?redirect= so signing
                    // in (or signing up from there) lands back on the checkout.
                    const dashboardTarget = `/dashboard?subscribe=${plan.id}&billing=${billing}`;
                    const href = isLoggedIn ? dashboardTarget : `/login?redirect=${encodeURIComponent(dashboardTarget)}`;
                    const label = isElite?'Get Elite 👑':isPro?'Get Pro (Most Popular)':'Get Basic';
                    return isLoggedIn ? (
                      <button onClick={()=>goCra(href)} style={{fontSize:13,padding:'12px 0',borderRadius:11,background:isPro?'rgba(255,255,255,0.18)':isElite?`linear-gradient(135deg,${t.gold},#FBBF24)`:t.bgSecondary,color:isPro?'#fff':isElite?'#fff':t.text,border:isPro?'1px solid rgba(255,255,255,0.28)':isElite?'none':`1px solid ${t.border}`,width:'100%',cursor:'pointer',fontFamily:'inherit',fontWeight:700}}>
                        {label}
                      </button>
                    ) : (
                      <Link href={href} style={{fontSize:13,padding:'12px 0',borderRadius:11,background:isPro?'rgba(255,255,255,0.18)':isElite?`linear-gradient(135deg,${t.gold},#FBBF24)`:t.bgSecondary,color:isPro?'#fff':isElite?'#fff':t.text,border:isPro?'1px solid rgba(255,255,255,0.28)':isElite?'none':`1px solid ${t.border}`,width:'100%',display:'block',textAlign:'center',textDecoration:'none',fontWeight:700}}>
                        {label}
                      </Link>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section style={{padding:'48px 48px',background:t.bg,borderBottom:`1px solid ${t.border}`}}>
        <div style={{maxWidth:1100,margin:'0 auto'}}>
          <div className="vr-trust-grid" style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:10}}>
            {BADGES.map((b,i)=>(
              <div key={i} style={{display:'flex',alignItems:'center',gap:10,background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:12,padding:'12px 16px',boxShadow:t.cardShadow,transition:'all 0.2s'}}
                onMouseEnter={e=>{e.currentTarget.style.borderColor=t.borderHover;e.currentTarget.style.transform='translateY(-2px)';}}
                onMouseLeave={e=>{e.currentTarget.style.borderColor=t.border;e.currentTarget.style.transform='translateY(0)';}}>
                <span style={{fontSize:20,flexShrink:0}}>{b.icon}</span>
                <span style={{fontSize:12,fontWeight:600,color:t.text}}>{b.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="faqs" className="vr-section" style={{padding:'80px 48px',background:t.bgSecondary,borderTop:`1px solid ${t.border}`}}>
        <div style={{maxWidth:1100,margin:'0 auto'}}>
          <div style={{textAlign:'center',marginBottom:52}}>
            <div style={{display:'inline-block',background:`${t.accent}12`,color:t.accent,fontSize:11,fontWeight:700,letterSpacing:'2.5px',textTransform:'uppercase',padding:'6px 16px',borderRadius:100,marginBottom:14}}>FAQ</div>
            <h2 style={{fontSize:38,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:10}}>Questions we get asked</h2>
            <p style={{color:t.textMuted,fontSize:15,lineHeight:1.7}}>Honest answers to what people ask before signing up.</p>
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {dynamicFaqs.map((f,i)=>(
              <div key={i} style={{background:t.bgCard,border:`1px solid ${openFaq===i?t.accent+'55':t.border}`,borderRadius:14,overflow:'hidden',transition:'border-color 0.2s'}}>
                <button className="vr-faq-btn" onClick={()=>setOpenFaq(openFaq===i?null:i)}>
                  <span style={{fontWeight:600,fontSize:15,color:t.text,lineHeight:1.5}}>{f.q}</span>
                  <span style={{fontSize:18,color:t.textMuted,flexShrink:0,transition:'transform 0.2s',transform:openFaq===i?'rotate(45deg)':'none'}}>{openFaq===i?'✕':'+'}</span>
                </button>
                {openFaq===i&&<div style={{padding:'0 24px 20px',fontSize:14,color:t.textMuted,lineHeight:1.8}}>{fillFaqTemplate(f.a)}</div>}
              </div>
            ))}
          </div>
          <div style={{textAlign:'center',marginTop:28}}>
            <Link href="/faq" style={{fontSize:14,fontWeight:700,color:t.accent,textDecoration:'none'}}>Have more questions? View Full FAQ & Ask AI →</Link>
          </div>
        </div>
      </section>

      <section style={{padding:'72px 48px',background:t.bg}}>
        <div style={{maxWidth:1100,margin:'0 auto',textAlign:'center',padding:'56px 44px',background:resolved==='dark'?'linear-gradient(135deg,rgba(59,130,246,0.1),rgba(99,102,241,0.05))':'linear-gradient(135deg,rgba(37,99,235,0.06),rgba(99,102,241,0.02))',border:`1.5px solid ${t.accent}25`,borderRadius:24,position:'relative',overflow:'hidden'}}>
          <div style={{position:'absolute',top:-30,left:'50%',transform:'translateX(-50%)',width:360,height:180,pointerEvents:'none',background:`radial-gradient(circle,${t.accent}18,transparent 70%)`}}/>
          <div style={{fontSize:36,marginBottom:14}}>🚀</div>
          {isLoggedIn ? (
            <>
              <h2 style={{fontSize:36,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:12}}>Your next opportunity is waiting</h2>
              <p style={{fontSize:15,color:t.textMuted,maxWidth:440,margin:'0 auto 28px',lineHeight:1.75}}>New verified remote roles are added daily. Head back to your dashboard to keep applying.</p>
              <Link {...craLinkProps('/dashboard')} className="vr-btn vr-btn-primary" style={{fontSize:16,padding:'15px 40px',borderRadius:13,textDecoration:'none'}}>Go to Dashboard →</Link>
            </>
          ) : (
            <>
              <h2 style={{fontSize:36,fontWeight:900,letterSpacing:'-1.5px',color:t.text,marginBottom:12}}>Your remote career starts today</h2>
              <p style={{fontSize:15,color:t.textMuted,maxWidth:440,margin:'0 auto 28px',lineHeight:1.75}}>Join thousands of African professionals finding verified remote jobs that pay in dollars, without leaving home.</p>
              <Link href="/register" className="vr-btn vr-btn-primary" style={{fontSize:16,padding:'15px 40px',borderRadius:13}}>Create Your Account →</Link>
              <div style={{fontSize:12,color:t.textFaint,marginTop:14}}>Free {trialDays}-day trial · No credit card needed</div>
            </>
          )}
        </div>
      </section>

      {loginToast && (
        <div style={{
          position:'fixed',bottom:24,left:'50%',transform:'translateX(-50%)',
          zIndex:600,width:'100%',maxWidth:480,padding:'0 16px',
        }}>
          <div style={{
            background:t.bgCard,border:`1.5px solid ${t.accent}`,
            borderRadius:16,padding:'20px 24px',
            boxShadow:'0 16px 48px rgba(0,0,0,0.25)',
            display:'flex',gap:16,alignItems:'flex-start',
            animation:'fade-up 0.3s ease forwards',
          }}>
            <div style={{fontSize:28,flexShrink:0}}>🔒</div>
            <div style={{flex:1,minWidth:0}}>
              <p style={{fontWeight:700,color:t.text,fontSize:15,marginBottom:4}}>Login to view full job details</p>
              <p style={{fontSize:13,color:t.textMuted,lineHeight:1.6,marginBottom:14}}>
                <strong style={{color:t.text}}>{loginToast.title}</strong> at <strong style={{color:t.text}}>{loginToast.company}</strong>: read the full description and apply from your dashboard.
              </p>
              <div style={{display:'flex',gap:8}}>
                <button
                  onClick={()=>{
                    setLoginToast(null);
                    router.push('/login?redirect='+encodeURIComponent('/dashboard?applyJob='+loginToast.jobId));
                  }}
                  style={{flex:1,padding:'10px',background:t.accent,color:'#fff',border:'none',borderRadius:10,fontSize:13,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Login Now →
                </button>
                <button
                  onClick={()=>{
                    setLoginToast(null);
                    router.push('/register?source=apply&redirect='+encodeURIComponent('/dashboard?applyJob='+loginToast.jobId));
                  }}
                  style={{flex:1,padding:'10px',background:'transparent',color:t.accent,border:`1.5px solid ${t.accent}`,borderRadius:10,fontSize:13,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                  Register Free
                </button>
                <button
                  onClick={()=>setLoginToast(null)}
                  style={{padding:'10px 12px',background:'transparent',color:t.textFaint,border:`1px solid ${t.border}`,borderRadius:10,fontSize:13,cursor:'pointer',fontFamily:'inherit'}}>
                  ✕
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {alertModal && (
        <div onClick={()=>setAlertModal(false)} style={{position:'fixed',inset:0,zIndex:500,background:'rgba(0,0,0,0.6)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,borderRadius:24,padding:36,maxWidth:420,width:'100%',border:`1px solid ${t.border}`,boxShadow:'0 24px 64px rgba(0,0,0,0.3)',position:'relative'}}>
            <button onClick={()=>setAlertModal(false)} style={{position:'absolute',top:16,right:16,background:'none',border:'none',cursor:'pointer',color:t.textFaint,fontSize:22,lineHeight:1}}>×</button>

            {(()=>{
              const plan   = localStorage.getItem('vr-subscription-plan');
              const isPaid = plan === 'pro' || plan === 'elite' || plan === 'basic';
              return isPaid ? (
                <div style={{textAlign:'center'}}>
                  <div style={{fontSize:48,marginBottom:16}}>✅</div>
                  <h3 style={{fontSize:22,fontWeight:800,color:t.text,marginBottom:10,letterSpacing:'-0.5px'}}>Your alerts are running!</h3>
                  <p style={{fontSize:14,color:t.textMuted,lineHeight:1.7,marginBottom:8}}>
                    You&apos;re on the <strong style={{color:t.accent}}>{plan?.charAt(0).toUpperCase()+plan?.slice(1)} plan</strong>.
                  </p>
                  <p style={{fontSize:14,color:t.textMuted,lineHeight:1.7,marginBottom:24}}>
                    New {alertCategory!=='All'?<><strong>{alertCategory}</strong> </>:''}remote jobs are being sent to your email every morning automatically.
                  </p>
                  <div style={{background:`${t.success}10`,border:`1px solid ${t.success}25`,borderRadius:12,padding:'12px 16px',marginBottom:24,textAlign:'left'}}>
                    {['🔔 Daily job alerts: active','📧 Email notifications: active','🌍 Worldwide jobs only: filtered'].map((item,i)=>(
                      <p key={i} style={{fontSize:13,color:t.textMuted,padding:'4px 0',borderBottom:i<2?`1px solid ${t.success}15`:'none'}}>{item}</p>
                    ))}
                  </div>
                  <button onClick={()=>{setAlertModal(false);goCra('/dashboard');}} style={{width:'100%',padding:'13px',background:t.accent,color:'#fff',border:'none',borderRadius:12,fontSize:15,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                    View My Jobs →
                  </button>
                </div>
              ) : (
                <div style={{textAlign:'center'}}>
                  <div style={{fontSize:48,marginBottom:16}}>🔔</div>
                  <h3 style={{fontSize:22,fontWeight:800,color:t.text,marginBottom:10,letterSpacing:'-0.5px'}}>You&apos;re registered!</h3>
                  <p style={{fontSize:14,color:t.textMuted,lineHeight:1.7,marginBottom:20}}>
                    You&apos;re already on VipRemota. Email alerts are active on your current plan.
                    {alertCategory!=='All'&&<> Your <strong>{alertCategory}</strong> category is being tracked.</>}
                  </p>
                  <div style={{background:`${t.accent}08`,border:`1px solid ${t.accent}20`,borderRadius:12,padding:'14px 16px',marginBottom:20,textAlign:'left'}}>
                    <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:8}}>Upgrade to Pro to unlock:</p>
                    {['📧 Priority email alerts, sent first','⚡ Get jobs before everyone else','🎯 Priority job matching'].map((item,i)=>(
                      <p key={i} style={{fontSize:13,color:t.textMuted,padding:'3px 0'}}>{item}</p>
                    ))}
                  </div>
                  <div style={{display:'flex',gap:10}}>
                    <button onClick={()=>{setAlertModal(false);goCra('/dashboard');}} style={{flex:1,padding:'12px',background:t.bgSecondary,color:t.text,border:`1px solid ${t.border}`,borderRadius:11,fontSize:14,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
                      Go to Dashboard
                    </button>
                    <button onClick={()=>{setAlertModal(false);goCra('/dashboard/subscription');}} style={{flex:1,padding:'12px',background:t.accent,color:'#fff',border:'none',borderRadius:11,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>
                      Upgrade to Pro →
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      <footer style={{background:t.bgSecondary,borderTop:`1px solid ${t.border}`,padding:'44px 48px 28px'}}>
        <div style={{maxWidth:1100,margin:'0 auto'}}>
          <div className="vr-footer-grid" style={{display:'grid',gridTemplateColumns:'2fr 1fr 1fr 1fr',gap:36,marginBottom:36}}>
            <div>
              <div style={{marginBottom:14}}>
                <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={t.accent} height={28} />
              </div>
              <p style={{fontSize:13,color:t.textMuted,lineHeight:1.75,maxWidth:240}}>{siteSettings?.footer_description || "Africa's verified remote job platform. Helping Nigerians find legitimate remote work that pays in foreign currency."}</p>
            </div>
            {[{title:'Platform',links:[{l:'Features',h:'#features'},{l:'How It Works',h:'#how-it-works'},{l:'Pricing',h:'#pricing'},{l:'Browse Jobs',h:'/jobs'},{l:'Become a Partner',h:'/partners'},{l:'Blog',h:'/blog'}]},
              {title:'Legal',links:[{l:'Terms of Service',h:'/terms'},{l:'Privacy Policy',h:'/privacy'},{l:'Refund Policy',h:'/refund'}]},
              {title:'Support',links:[
                {l:'WhatsApp Support',h:contactInfo.whatsapp?`https://wa.me/${contactInfo.whatsapp.replace(/[^0-9]/g,'')}`:'/jobs',external:!!contactInfo.whatsapp},
                {l:'Contact Us',h:contactInfo.email?`mailto:${contactInfo.email}`:'/jobs',external:!!contactInfo.email},
              ]},
            ].map(col=>(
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
          <div className="vr-footer-bottom" style={{borderTop:`1px solid ${t.border}`,paddingTop:20,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:10}}>
            <CompanyCopyright
              text={siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited') + '. All rights reserved.')}
              style={{fontSize:12,color:t.textFaint}}
            />
            <span style={{fontSize:12,color:t.textFaint}}>Africa&apos;s Verified Remote Job Platform</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
