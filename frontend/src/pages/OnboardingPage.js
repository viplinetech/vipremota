import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';
import BrandLogo from '../components/BrandLogo';

// ─── Step data ────────────────────────────────────────────────────────────────
const STEP_META = [
  { emoji:'🚀', insight:'Africa\'s verified remote job platform',
    points:['Jobs that actually accept Nigerians, no surprises','Get paid in USD, GBP or EUR','AI CVs tailored per job in seconds','Email alerts the moment jobs drop, straight to your inbox'],
    promise:'5 minutes of setup. A lifetime of matched opportunities.' },
  { emoji:'🌍', insight:'Location is never a barrier here',
    points:['Every job on VipRemota is open to Nigeria','Timezone-flexible roles that fit WAT','Companies paying in USD, GBP or EUR only','Your level determines your match quality'],
    promise:'Being in Nigeria is your starting point, not your limit.' },
  { emoji:'💼', insight:'Nigerians earn $50K–$120K in these roles',
    points:['We scan 500+ job boards daily for you','Only jobs in your category appear in your feed','The more specific you are, the better your matches','Your category also powers every CV you generate'],
    promise:'Your selection filters thousands of jobs down to just yours.' },
  { emoji:'🛠️', insight:'Skills beat location every time',
    points:['GitLab, Deel, Canonical hire globally by skill','Your skills auto-appear in every CV you generate','More skills = better AI match score per job','Custom skills are pulled from each job description'],
    promise:'Skills listed here work for you 24/7, even while you sleep.' },
  { emoji:'💼', insight:'One experience entry changes everything',
    points:['Any Nigerian company counts, freelance or volunteer','Our AI picks the most relevant experience per job','No experience? We generate bullets from your skills','The AI rewrites your bullets to match each job\'s keywords'],
    promise:'Your experience is the foundation of every ATS CV.' },
  { emoji:'🎓', insight:'Nigerian degrees are globally respected',
    points:['University of Lagos, OAU, UNILAG, all valid','Google, HubSpot, Coursera certs count equally','Even incomplete degrees show commitment','Education rounds out a professional, complete CV'],
    promise:'Add your qualifications and let your CV speak for itself.' },
  { emoji:'🔔', insight:'Speed wins remote roles',
    points:['Email alerts land the moment a matching job drops','Be the first to apply, before the crowd sees it','Choose how often you want new matches pushed to you','Turn alerts off anytime from your dashboard'],
    promise:'The right alert cadence means you never miss a match.' },
];

const COUNTRIES = ['Nigeria','Ghana','Kenya','South Africa','Ethiopia','Tanzania','Uganda','Rwanda','Cameroon','Senegal','Ivory Coast','Egypt','Morocco','United Kingdom','United States','Canada','Germany','Netherlands','Other'];
const EXP_LEVELS = [
  {label:'Entry Level',sub:'0–2 years',val:'entry',emoji:'🌱'},
  {label:'Mid Level',sub:'2–5 years',val:'mid',emoji:'🌿'},
  {label:'Senior Level',sub:'5–10 years',val:'senior',emoji:'🌳'},
  {label:'Expert / Lead',sub:'10+ years',val:'expert',emoji:'🏆'},
];
// Multi-select on purpose - a job seeker is realistically open to more than
// one of these at once (e.g. Full-time AND Contract), same reasoning as
// job_categories/skills already being arrays. Kept in sync with
// UserDashboard.js's SETTINGS_CONTRACT_TYPES/SETTINGS_REMOTE_SETUPS.
const JOB_TYPES = ['Full-time','Part-time','Contract','Freelance'];
const REMOTE_SETUPS = ['Fully Remote','Hybrid','Flexible'];
// Icon/color lookup for every category currently on the platform - the
// actual list of WHICH categories to offer comes from live admin settings
// (site_settings.job_categories_json), computed inside OnboardingPage()
// below as `JOB_CATEGORIES`, not from this static array. This is only the
// fallback used until settings load, or if none are configured.
const CATEGORY_STYLE = {
  'Tech & Development':            {id:'tech',        icon:'💻', color:'#6366F1'},
  'Design & Creative':             {id:'design',       icon:'🎨', color:'#EC4899'},
  'Marketing & Growth':            {id:'marketing',    icon:'📈', color:'#F59E0B'},
  'Writing & Content':             {id:'writing',      icon:'✍️', color:'#14B8A6'},
  'Customer Support':              {id:'support',      icon:'🎧', color:'#22C55E'},
  'Sales & Business Dev':          {id:'sales',        icon:'💼', color:'#EF4444'},
  'Business & Operations':         {id:'ops',          icon:'⚙️', color:'#64748B'},
  'Virtual & Executive Assistant': {id:'ea',           icon:'🗂️', color:'#0EA5E9'},
  'Project & Program Management':  {id:'projectmgmt',  icon:'📋', color:'#7C3AED'},
  'Product':                       {id:'product',      icon:'📦', color:'#0EA5E9'},
  'Data & Analytics':              {id:'data',         icon:'📊', color:'#8B5CF6'},
  'Finance & Accounting':          {id:'finance',      icon:'💰', color:'#F97316'},
  'HR & Recruiting':               {id:'hr',           icon:'👥', color:'#06B6D4'},
  'Education & Training':          {id:'education',    icon:'📚', color:'#A855F7'},
};
const DEFAULT_JOB_CATEGORIES = Object.entries(CATEGORY_STYLE).map(([label, s]) => ({ label, ...s }));
const SKILLS_BY_CAT = {
  tech:['JavaScript','React','Node.js','Python','TypeScript','AWS','Docker','SQL','REST APIs','Git','Next.js','PostgreSQL','MongoDB','GraphQL','CI/CD'],
  design:['Figma','Adobe XD','UI/UX Design','Sketch','Wireframing','Prototyping','Illustrator','Photoshop','Motion Design','Design Systems'],
  marketing:['SEO','Content Marketing','Google Analytics','Facebook Ads','Email Marketing','HubSpot','Copywriting','Social Media','PPC','Notion'],
  writing:['Blog Writing','Technical Writing','Copywriting','SEO Writing','Content Strategy','Editing','Ghostwriting','UX Writing','Research'],
  support:['Zendesk','Gorgias','Freshdesk','Intercom','HubSpot CRM','Live Chat','Email Support','Shopify','CSAT','SLA Management'],
  sales:['Salesforce','HubSpot','CRM','Cold Outreach','Lead Generation','B2B Sales','Demo Calls','LinkedIn Sales Navigator','Pipedrive'],
  data:['SQL','Python','Excel','Tableau','Power BI','Google Analytics','Data Visualization','R','ETL','BigQuery','dbt','Looker'],
  finance:['QuickBooks','Excel','Financial Modeling','Accounting','IFRS','Xero','SAP','Budgeting','Financial Reporting','Reconciliation'],
  hr:['Recruiting','ATS','LinkedIn Recruiter','Greenhouse','Lever','Talent Acquisition','HRIS','Onboarding','Compensation','BambooHR'],
  ops:['Process Improvement','Operations','Trello','ClickUp','Lean','Six Sigma','Airtable','Vendor Management','SOP Documentation'],
  ea:['Calendar Management','Inbox Management','Travel Booking','Notion','Google Workspace','Microsoft Office','Scheduling','Expense Reports','Slack'],
  projectmgmt:['Project Management','Asana','Jira','Scrum','Agile','Sprint Planning','Risk Management','Gantt Charts','Monday.com','PMP'],
  product:['Product Roadmapping','Jira','Figma','User Stories','Sprint Planning','Backlog Grooming','A/B Testing','OKRs','Product Analytics'],
  education:['Curriculum Design','LMS','Instructional Design','E-learning','Training','Coaching','Zoom','Facilitation','Course Creation'],
};
const ALERT_FREQUENCY = [
  {val:'daily',label:'Daily',sub:'Every morning at 8AM',emoji:'🌅'},
  {val:'instant',label:'Instant',sub:'As soon as jobs drop',emoji:'⚡'},
  {val:'weekly',label:'Weekly',sub:'Monday morning digest',emoji:'📋'},
];
// `description` is the one textarea onboarding actually shows (the
// achievements list) - `responsibilities`/`tools_used` are captured
// silently from the AI's response (see generateExpAchievements below) so
// they aren't lost when the user later opens Settings -> Career, which has
// dedicated fields for all three. Previously only `description` existed
// here and got saved as the record's `responsibilities` column, which is
// why Achievements and Tools Used showed up empty in Settings afterward.
const BLANK_EXP = {title:'',company:'',start_date:'',end_date:'',is_current:false,description:'',responsibilities:'',tools_used:''};
const BLANK_EDU = {degree:'',institution:'',field_of_study:'',year:'',is_ongoing:false};
const TOTAL_STEPS = 7;
const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

// ─── Helper: authenticated fetch with JSON ────────────────────────────────────
const authFetch = (url, token, options = {}) =>
  fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

// ─── Animated Insight Card - theme-aware ─────────────────────────────────────
function InsightCard({ meta, accent, textColor, mutedColor, cardBg }) {
  const [active, setActive]       = useState(0);
  const [animating, setAnimating] = useState(false);
  const [dir, setDir]             = useState(1);

  const goTo = useCallback((idx) => {
    if (animating || idx === active) return;
    setDir(idx > active ? 1 : -1);
    setAnimating(true);
    setTimeout(() => { setActive(idx); setAnimating(false); }, 300);
  }, [active, animating]);

  useEffect(() => {
    const t = setInterval(() => goTo((active + 1) % meta.points.length), 3400);
    return () => clearInterval(t);
  }, [active, goTo, meta.points.length]);

  useEffect(() => { setActive(0); setAnimating(false); }, [meta]);

  return (
    <div style={{
      background: cardBg,
      border: `1.5px solid ${accent}35`,
      borderRadius: 16,
      padding: '18px 20px',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{position:'absolute',top:0,left:0,right:0,height:3,background:`linear-gradient(90deg,${accent},${accent}50,transparent)`,borderRadius:'16px 16px 0 0'}}/>
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12}}>
        <div style={{width:34,height:34,borderRadius:10,background:`${accent}18`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:17,flexShrink:0,border:`1px solid ${accent}25`}}>
          {meta.emoji}
        </div>
        <div>
          <p style={{fontSize:10,fontWeight:700,color:accent,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:2}}>Why this matters</p>
          <p style={{fontSize:13,fontWeight:700,color:textColor,lineHeight:1.3}}>{meta.insight}</p>
        </div>
      </div>
      <div style={{minHeight:44,overflow:'hidden',marginBottom:12}}>
        <div style={{
          display:'flex',alignItems:'flex-start',gap:10,
          opacity: animating ? 0 : 1,
          transform: animating ? `translateX(${dir * 24}px)` : 'translateX(0)',
          transition: 'opacity 0.28s ease, transform 0.3s cubic-bezier(0.4,0,0.2,1)',
        }}>
          <span style={{color:accent,fontSize:16,flexShrink:0,marginTop:1}}>›</span>
          <p style={{fontSize:14,color:mutedColor,lineHeight:1.6,fontWeight:500}}>
            {meta.points[active]}
          </p>
        </div>
      </div>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12}}>
        <div style={{display:'flex',gap:5,flexShrink:0}}>
          {meta.points.map((_,i) => (
            <button key={i} onClick={()=>goTo(i)} style={{
              width: i===active ? 18 : 6, height: 6, borderRadius: 3,
              background: i===active ? accent : `${accent}35`,
              border:'none', cursor:'pointer', padding:0,
              transition:'width 0.3s ease, background 0.3s ease',
            }}/>
          ))}
        </div>
        <p style={{fontSize:11,color:accent,fontWeight:600,fontStyle:'italic',lineHeight:1.4,textAlign:'right',opacity:0.8}}>
          ✨ {meta.promise.length > 48 ? meta.promise.slice(0,48)+'…' : meta.promise}
        </p>
      </div>
    </div>
  );
}

// ─── Desktop Right Panel - static insight sidebar ────────────────────────────
function InsightSidebar({ meta, c }) {
  return (
    // justifyContent was 'center' - when this content is taller than the
    // sticky parent's calc(100vh - 64px) box (shorter laptop screens,
    // zoomed browser, a longer insight step), centering a flex column
    // overflows the box equally above AND below, but a scroll container can
    // never scroll to a negative offset - so the top portion was
    // permanently clipped behind the fixed navbar with no way to reach it
    // by scrolling. Top-aligned content instead simply scrolls into view
    // via the parent's overflowY:auto, in every case.
    <div style={{
      background: c.sidebarBg,
      borderLeft: `1px solid ${c.border}`,
      padding: '48px 40px',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      minHeight: '100%',
      boxSizing: 'border-box',
    }}>
      <div style={{fontSize:56,marginBottom:24,lineHeight:1}}>{meta.emoji}</div>
      <h3 style={{fontSize:24,fontWeight:800,color:c.text,marginBottom:8,letterSpacing:'-0.5px',lineHeight:1.2}}>
        {meta.insight}
      </h3>
      <p style={{fontSize:14,color:c.muted,marginBottom:28,lineHeight:1.6}}>Here's why this step matters:</p>
      <div style={{display:'flex',flexDirection:'column',gap:12,marginBottom:32}}>
        {meta.points.map((pt,i)=>(
          <div key={i} style={{
            display:'flex',alignItems:'flex-start',gap:12,
            background:c.card,border:`1px solid ${c.border}`,
            borderRadius:12,padding:'13px 16px',
          }}>
            <div style={{
              width:22,height:22,borderRadius:'50%',
              background:`${c.accent}18`,border:`1.5px solid ${c.accent}30`,
              display:'flex',alignItems:'center',justifyContent:'center',
              fontSize:11,fontWeight:800,color:c.accent,flexShrink:0,marginTop:1,
            }}>{i+1}</div>
            <p style={{fontSize:14,color:c.muted,lineHeight:1.6}}>{pt}</p>
          </div>
        ))}
      </div>
      <div style={{
        background:`${c.accent}10`,border:`1px solid ${c.accent}25`,
        borderRadius:12,padding:'14px 16px',marginBottom:32,
      }}>
        <p style={{fontSize:13,fontWeight:700,color:c.accent,lineHeight:1.6}}>✨ {meta.promise}</p>
      </div>
      <div style={{background:c.card,border:`1px solid ${c.border}`,borderRadius:14,padding:'16px 18px'}}>
        <p style={{fontSize:10,fontWeight:700,color:c.faint,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:12}}>🇳🇬 Real results</p>
        {[
          {name:'Chukwuemeka O.',role:'Frontend Dev',status:'Hired remotely'},
          {name:'Aisha M.',role:'Virtual Assistant',status:'Hired at Deel'},
          {name:'Tobi A.',role:'CS Specialist',status:'Hired remotely'},
        ].map((u,i)=>(
          <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 0',borderBottom:i<2?`1px solid ${c.border}`:'none'}}>
            <div>
              <span style={{fontSize:13,fontWeight:700,color:c.text}}>{u.name}</span>
              <span style={{fontSize:12,color:c.muted}}> · {u.role}</span>
            </div>
            <span style={{fontSize:13,fontWeight:700,color:c.success}}>✅ {u.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const params   = new URLSearchParams(location.search);
  const returnTo = params.get('returnTo') || '/dashboard';
  const userName = localStorage.getItem('vr-username') || 'there';
  const jumpStepParam = params.get('step');
  const jumpStep = jumpStepParam !== null && !isNaN(Number(jumpStepParam))
    ? Math.min(Math.max(Number(jumpStepParam), 0), TOTAL_STEPS - 1)
    : null;

  // ── Theme system (shared site-wide) ──
  const { resolved, toggle } = useTheme();

  const isDark = resolved === 'dark';

  const c = isDark ? {
    bg:'#050B18', bgSub:'#080F1F', card:'#0D1526', cardSub:'#0A1323',
    sidebarBg:'#080F1F', border:'#1A2940', borderHover:'#2A4A7F',
    text:'#F0F6FF', muted:'#7B90B2', faint:'#3D5270',
    accent:'#3B82F6', accentHover:'#2563EB', gold:'#F59E0B',
    success:'#22C55E', danger:'#EF4444',
    nav:'rgba(8,15,31,0.95)', card2:'#080F1F', inputBdr:'#1A2940',
  } : {
    bg:'#F4F7FF', bgSub:'#EEF2FF', card:'#FFFFFF', cardSub:'#F8FAFF',
    sidebarBg:'#FFFFFF', border:'#E2E8F0', borderHover:'#93C5FD',
    text:'#0F172A', muted:'#475569', faint:'#94A3B8',
    accent:'#2563EB', accentHover:'#1D4ED8', gold:'#D97706',
    success:'#16A34A', danger:'#DC2626',
    nav:'rgba(255,255,255,0.95)', card2:'#FFFFFF', inputBdr:'#E2E8F0',
  };

  const [step,      setStep]      = useState(jumpStep !== null ? jumpStep : 0);
  const [saving,    setSaving]    = useState(false);
  const [showSkipConfirm, setShowSkipConfirm] = useState(false);
  const [error,     setError]     = useState('');
  const [selCatIds, setSelCatIds] = useState([]);
  const [slideDir,  setSlideDir]  = useState(1);
  const [stepAnim,  setStepAnim]  = useState(false);
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());

  // Live category list, admin-configured (site_settings.job_categories_json) -
  // falls back to the platform default only until settings load. This is
  // the list a new user actually picks from during onboarding, so keeping
  // it in sync with the admin panel matters just as much as the job
  // listings filter - a user can't select "Virtual & Executive Assistant"
  // as a preference if this page never offers it as an option.
  const JOB_CATEGORIES = useMemo(() => {
    const adminCats = Array.isArray(siteSettings?.job_categories_json)
      ? siteSettings.job_categories_json.filter(c => c.active !== false)
      : [];
    if (!adminCats.length) return DEFAULT_JOB_CATEGORIES;
    return adminCats.map(c => ({
      id: c.id || CATEGORY_STYLE[c.name]?.id || c.name,
      label: c.name,
      ...(CATEGORY_STYLE[c.name] || { icon: c.icon || '🏢', color: '#64748B' }),
    }));
  }, [siteSettings]);

  // Retries twice on failure - a single dropped request on a flaky mobile
  // connection used to leave the fallback text logo showing for a
  // first-time visitor's whole onboarding session, since there was no
  // cached copy yet to fall back on and no second attempt.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cancelled) return;
        try {
          const res = await fetch(`${API}/api/settings`);
          if (!res.ok) throw new Error('Settings fetch failed');
          const { settings: s } = await res.json();
          if (!cancelled) { setSiteSettings(s); setCachedSettings(s); }
          return;
        } catch (e) {
          if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const [form, setForm] = useState({
    country:'', employmentStatus:'', yearsExp:'', experienceLevel:'',
    categories:[], skills:[], skillInput:'', jobTitle:'',
    // Multi-select - a job seeker can genuinely be open to more than one
    // contract type or work arrangement at once, unlike Employment Status/
    // Experience Level which describe a single current fact about them.
    contractTypes:[], remoteSetups:[],
    alertFrequency:'daily',
    alertEmail:true,
    whatsapp: localStorage.getItem('vr-whatsapp') || '',
    linkedin:'', portfolio:'',
  });
  const [experiences, setExperiences] = useState([{...BLANK_EXP}]);
  const [educations,  setEducations]  = useState([{...BLANK_EDU}]);

  // ── Influencer-only onboarding branch ──
  // New "What brings you to VipRemota?" step sits between Welcome (step 0)
  // and Background (step 1) without renumbering the existing 6-step wizard:
  // it's a separate full-page overlay controlled by showIntentStep/
  // showInfluencerForm rather than another value of `step`, so step===1..6
  // and everything keyed off them (canProceed, STEP_META, goStep) is
  // untouched. "Influencer" skips straight to the application form;
  // "Job Seeker"/"Both" continue into goStep(1) as before; "Both" also
  // revisits the form once more after handleComplete (see intentChoice
  // check there).
  const [showIntentStep, setShowIntentStep]   = useState(false);
  const [intentChoice,   setIntentChoice]     = useState(null); // 'job' | 'influencer' | 'both'
  const [showInfluencerForm, setShowInfluencerForm] = useState(false);
  const [inflForm, setInflForm] = useState({
    handle:'', platform:'', audience:'', niche:'', communityDesc:'',
    whatsapp: localStorage.getItem('vr-whatsapp') || '',
  });
  const [inflAgree,      setInflAgree]      = useState(false);
  const [inflSubmitting, setInflSubmitting] = useState(false);
  const [inflError,      setInflError]      = useState('');

  const handleIntentContinue = () => {
    if (!intentChoice) return;
    if (intentChoice === 'influencer') {
      setShowIntentStep(false);
      setShowInfluencerForm(true);
    } else {
      setShowIntentStep(false);
      goStep(1);
    }
  };

  const inflIsValid = !!(
    inflForm.handle.trim() && inflForm.platform && inflForm.audience &&
    inflForm.niche && inflForm.whatsapp.trim() && inflForm.communityDesc.length >= 50 && inflAgree
  );

  // Reuses the exact same POST /api/influencer/apply endpoint and payload
  // shape as the existing "Apply for Influencer" flow in UserDashboard.js
  // Settings -> Influencer tab, so the backend, admin review queue and
  // resulting inf_application_status/'pending' behavior are identical
  // regardless of which flow the application came from.
  const submitInfluencerApplication = async () => {
    if (!inflIsValid) return;
    setInflSubmitting(true);
    setInflError('');
    const token = localStorage.getItem('vr-token');
    try {
      const res = await authFetch(`${API}/api/influencer/apply`, token, {
        method: 'POST',
        body: JSON.stringify({
          handle:         inflForm.handle.trim(),
          platform:       inflForm.platform,
          audience_size:  inflForm.audience,
          niche:          inflForm.niche,
          community_desc: inflForm.communityDesc,
          whatsapp:       inflForm.whatsapp.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to submit application');

      // Influencer-only path never ran the job-seeker handleComplete (which
      // normally sets onboarding_complete), so do it here too; harmless
      // no-op to also send it again for the "Both" path.
      await authFetch(`${API}/api/profile`, token, {
        method: 'PUT',
        body: JSON.stringify({ onboarding_complete: true }),
      }).catch(() => {});

      localStorage.setItem('vr-onboarding-complete', 'true');
      navigate(returnTo);
    } catch (err) {
      console.error('[Onboarding] submitInfluencerApplication error:', err.message);
      setInflError(err.message || 'Could not submit application. Please check your connection and try again.');
    } finally {
      setInflSubmitting(false);
    }
  };

  // ── Load existing profile on mount ──
  useEffect(() => {
    const token = localStorage.getItem('vr-token');
    if (!token) { navigate('/login'); return; }
    (async () => {
      try {
        const res = await authFetch(`${API}/api/profile`, token);
        if (!res.ok) return;
        const data = await res.json();
        const p = data.profile || {};

        // Map categories labels → IDs for the UI toggle state
        const cats = Array.isArray(p.job_categories) ? p.job_categories : [];
        const ids  = cats.map(label => {
          const f = JOB_CATEGORIES.find(c => c.label === label);
          return f ? f.id : null;
        }).filter(Boolean);
        setSelCatIds(ids);

        setForm(prev => ({
          ...prev,
          country:         p.country            || prev.country,
          employmentStatus:p.employment_status  || prev.employmentStatus,
          yearsExp:        p.years_experience   ? String(p.years_experience) : prev.yearsExp,
          experienceLevel: p.experience_level   || prev.experienceLevel,
          categories:      cats.length > 0 ? cats : prev.categories,
          skills:          Array.isArray(p.skills)
                             ? p.skills
                             : (p.skills ? p.skills.split(',').map(s=>s.trim()) : prev.skills),
          jobTitle:        p.job_headline || p.current_job_title || prev.jobTitle,
          contractTypes:   Array.isArray(p.contract_types) && p.contract_types.length ? p.contract_types : prev.contractTypes,
          remoteSetups:    Array.isArray(p.remote_setups) && p.remote_setups.length ? p.remote_setups : prev.remoteSetups,
          alertFrequency:  p.alert_frequency   || prev.alertFrequency,
          whatsapp:        p.whatsapp          || prev.whatsapp,
          linkedin:        p.linkedin_url      || prev.linkedin,
          portfolio:       p.portfolio_url     || prev.portfolio,
        }));

        // Map experience: DB names (job_title, responsibilities) → form names (title, description)
        const expArr = p.experience || [];
        if (expArr.length > 0) {
          setExperiences(expArr.map(e => ({
            title:       e.job_title      || e.title       || '',
            company:     e.company        || '',
            start_date: e.start_date ? e.start_date.slice(0, 7) : '',
            end_date:   e.end_date   ? e.end_date.slice(0, 7)   : '',
            is_current:  e.is_current     || false,
            description: e.responsibilities || e.achievements || e.description || '',
          })));
        }

        // Map education: DB names (field, graduation_year) → form names (field_of_study, year)
        const eduArr = p.education || [];
        if (eduArr.length > 0) {
          setEducations(eduArr.map(e => ({
            degree:        e.degree        || '',
            institution:   e.institution   || '',
            field_of_study:e.field         || e.field_of_study || '',
            year:          e.graduation_year ? String(e.graduation_year) : (e.year ? String(e.year) : ''),
            is_ongoing:    e.is_ongoing    || false,
          })));
        }
      } catch (err) {
        console.error('[Onboarding] Failed to load profile:', err.message);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setF = (k, v) => setForm(f => ({...f, [k]: v}));
  // Toggles a value in/out of a multi-select array field - same
  // add-if-absent/remove-if-present pattern as the category picker.
  const toggleArr = (k, val) => setForm(f => ({...f, [k]: f[k].includes(val) ? f[k].filter(x => x !== val) : [...f[k], val]}));

  // ── Auto-save current step data before moving forward ──
  // All errors are logged but non-blocking so navigation still happens
  const saveCurrentStep = async () => {
    const token = localStorage.getItem('vr-token');
    if (!token) return;

    try {
      // Build profile payload from current form state
      const profilePayload = {};
      if (form.country)           profilePayload.country           = form.country;
      if (form.employmentStatus)  profilePayload.employment_status = form.employmentStatus;
      if (form.yearsExp)          profilePayload.years_experience  = form.yearsExp;
      if (form.experienceLevel)   profilePayload.experience_level  = form.experienceLevel;
      if (form.categories.length) profilePayload.job_categories    = form.categories;
      if (form.jobTitle)          profilePayload.job_headline      = form.jobTitle;
      if (form.contractTypes.length) profilePayload.contract_types = form.contractTypes;
      if (form.remoteSetups.length)  profilePayload.remote_setups  = form.remoteSetups;
      if (form.skills.length)     profilePayload.skills            = form.skills;
      if (form.alertFrequency)    profilePayload.alert_frequency   = form.alertFrequency;
      if (form.whatsapp)          profilePayload.whatsapp          = form.whatsapp;
      if (form.linkedin)          profilePayload.linkedin_url      = form.linkedin;
      if (form.portfolio)         profilePayload.portfolio_url     = form.portfolio;
                                  profilePayload.notif_email_alerts = form.alertEmail;

      if (Object.keys(profilePayload).length > 0) {
        const r = await authFetch(`${API}/api/profile`, token, {
          method: 'PUT',
          body: JSON.stringify(profilePayload),
        });
        const d = await r.json();
        if (!r.ok) console.error('[Onboarding] Profile save error:', d);
      }

      // Bulk-save work experience (only if at least one valid entry)
      const validExp = experiences.filter(e => e.title.trim() && e.company.trim());
      if (validExp.length > 0) {
        const r = await authFetch(`${API}/api/profile/experience`, token, {
          method: 'POST',
          body: JSON.stringify({
            entries: validExp.map(e => ({
              job_title:        e.title,
              company:          e.company,
              start_date:       e.start_date  || null,
              end_date:         e.is_current  ? null : (e.end_date || null),
              is_current:       e.is_current  || false,
              // `description` is the achievements list shown in onboarding's
              // one textarea - `responsibilities`/`tools_used` come from the
              // AI auto-fill response captured above, silently, so they're
              // not empty when the user later opens Settings -> Career.
              achievements:     e.description || null,
              responsibilities: e.responsibilities || null,
              tools_used:       e.tools_used || null,
            })),
          }),
        });
        const d = await r.json();
        if (!r.ok) console.error('[Onboarding] Experience save error:', d);
        else console.log('[Onboarding] Experience saved:', d.experience?.length, 'entries');
      }

      // Bulk-save education (only if at least one valid entry)
      const validEdu = educations.filter(e => e.degree.trim() && e.institution.trim());
      if (validEdu.length > 0) {
        const r = await authFetch(`${API}/api/profile/education`, token, {
          method: 'POST',
          body: JSON.stringify({
            entries: validEdu.map(e => ({
              degree:          e.degree,
              institution:     e.institution,
              field:           e.field_of_study || null,
              graduation_year: e.year ? Number(e.year) : null,
            })),
          }),
        });
        const d = await r.json();
        if (!r.ok) console.error('[Onboarding] Education save error:', d);
        else console.log('[Onboarding] Education saved:', d.education?.length, 'entries');
      }
    } catch (err) {
      console.error('[Onboarding] saveCurrentStep error:', err.message);
    }
  };

  const goStep = (next) => {
    saveCurrentStep(); // fire-and-forget (errors logged, not blocking)
    setSlideDir(next > step ? 1 : -1);
    setStepAnim(true);
    setTimeout(() => { setStep(next); setStepAnim(false); window.scrollTo(0, 0); }, 240);
  };

  const toggleCat = (id) => {
    const cat = JOB_CATEGORIES.find(c => c.id === id);
    if (!cat) return;
    const lbl = cat.label;
    setF('categories', form.categories.includes(lbl)
      ? form.categories.filter(c => c !== lbl)
      : [...form.categories, lbl]);
    setSelCatIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };
  const toggleSkill = (sk) =>
    setF('skills', form.skills.includes(sk)
      ? form.skills.filter(s => s !== sk)
      : [...form.skills, sk]);
  const addSkill = () => {
    const val = form.skillInput.trim();
    if (!val) return;
    const tags = val.split(',').map(s => s.trim()).filter(s => s && !form.skills.includes(s));
    setF('skills', [...form.skills, ...tags]);
    setF('skillInput', '');
  };
  const suggested = [...new Set(selCatIds.flatMap(id => SKILLS_BY_CAT[id] || []))].slice(0, 30);

  const updExp = (i, k, v) => setExperiences(p => p.map((e, x) => x === i ? {...e, [k]: v} : e));
  const addExp = () => setExperiences(p => [...p, {...BLANK_EXP}]);
  const delExp = (i) => setExperiences(p => p.filter((_, x) => x !== i));
  const [aiExpLoading, setAiExpLoading] = useState({}); // { [rowIndex]: boolean }

  // For users with no traditional employer: fills the given row with an
  // honest "Self-Directed / Independent" entry rather than a fabricated
  // company. Title is seeded from their chosen niche (Step 3) so it reads
  // like real, specific practice rather than a generic placeholder -
  // still fully editable, and the AI achievement-writer below works the
  // same way on it as any other entry.
  const fillIndependentExp = (i) => {
    const niche = form.categories[0] || 'Professional';
    setExperiences(p => p.map((e, x) => x === i ? {
      ...e,
      title: e.title.trim() || `Independent ${niche} Practice`,
      company: 'Self-Directed / Independent',
    } : e));
  };

  // Reaching the Work Experience step with no entries yet is a blank slate
  // that makes the user retype a title they already gave us earlier in this
  // same flow. Prefill it once, only into the single still-empty starter
  // row, so this never overwrites a real entry they've since edited.
  useEffect(() => {
    if (step !== 4) return;
    const title = (form.jobTitle || '').trim();
    if (!title) return;
    setExperiences(rows =>
      (rows.length === 1 && !rows[0].title.trim())
        ? [{ ...rows[0], title }]
        : rows
    );
  }, [step, form.jobTitle]);
  // Same AI draft used in Settings' Work Experience editor - see
  // backend/controllers/achievementsController.js.
  const generateExpAchievements = async (i) => {
    const exp = experiences[i];
    if (!exp.title.trim()) return;
    setAiExpLoading(prev => ({...prev, [i]: true}));
    try {
      const token = localStorage.getItem('vr-token');
      const careerContext = experiences
        .filter((e,idx)=>idx!==i && e.title.trim())
        .map(e=>({ job_title:e.title, company:e.company }));
      const res = await authFetch(`${API}/api/profile/experience/generate-achievements`, token, {
        method: 'POST',
        body: JSON.stringify({ job_title: exp.title, company: exp.company, career_context: careerContext, skills: form.skills || [] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to generate');
      setExperiences(p => p.map((e, x) => x === i ? {
        ...e,
        description: data.achievements_text,
        responsibilities: data.responsibilities || e.responsibilities,
        tools_used: data.tools_used || e.tools_used,
      } : e));
    } catch (e) { alert(e.message || 'Could not generate achievements right now.'); }
    finally { setAiExpLoading(prev => ({...prev, [i]: false})); }
  };
  const updEdu = (i, k, v) => setEducations(p => p.map((e, x) => x === i ? {...e, [k]: v} : e));
  const addEdu = () => setEducations(p => [...p, {...BLANK_EDU}]);
  const delEdu = (i) => setEducations(p => p.filter((_, x) => x !== i));

  const canProceed = () => {
    if (step === 0) return true;
    if (step === 1) return !!form.country && !!form.experienceLevel;
    if (step === 2) return form.categories.length > 0;
    if (step === 3) return form.skills.length >= 3;
    if (step === 4) return experiences.some(e => e.title.trim() && e.company.trim());
    if (step === 5) return educations.some(e => e.degree.trim() && e.institution.trim());
    return true;
  };

  // ── Final submit ──
  const handleComplete = async () => {
    setSaving(true);
    setError('');
    const token = localStorage.getItem('vr-token');
    if (!token) { setError('Session expired. Please log in again.'); setSaving(false); return; }

    try {
      // 1. Save full profile with onboarding_complete flag
      const profileRes = await authFetch(`${API}/api/profile`, token, {
        method: 'PUT',
        body: JSON.stringify({
          country:             form.country,
          employment_status:   form.employmentStatus,
          years_experience:    form.yearsExp,
          experience_level:    form.experienceLevel,
          job_categories:      form.categories,
          job_headline:        form.jobTitle || form.categories.join(', '),
          contract_types:      form.contractTypes,
          remote_setups:       form.remoteSetups,
          skills:              form.skills,
          alert_frequency:     form.alertFrequency,
          notif_email_alerts:  form.alertEmail,
          whatsapp:            form.whatsapp,
          linkedin_url:        form.linkedin,
          portfolio_url:       form.portfolio,
          onboarding_complete: true,
          profile_complete:    true,
        }),
      });
      if (!profileRes.ok) {
        const d = await profileRes.json();
        console.error('[Onboarding] Final profile save error:', d);
        throw new Error(d.message || 'Failed to save your profile');
      }

      // 2. Save all work experience (bulk - backend deletes old first)
      const validExp = experiences.filter(e => e.title.trim() && e.company.trim());
      if (validExp.length > 0) {
        const expRes = await authFetch(`${API}/api/profile/experience`, token, {
          method: 'POST',
          body: JSON.stringify({
            entries: validExp.map(e => ({
              job_title:        e.title,
              company:          e.company,
              start_date:       e.start_date  || null,
              end_date:         e.is_current  ? null : (e.end_date || null),
              is_current:       e.is_current  || false,
              // `description` is the achievements list shown in onboarding's
              // one textarea - `responsibilities`/`tools_used` come from the
              // AI auto-fill response captured above, silently, so they're
              // not empty when the user later opens Settings -> Career.
              achievements:     e.description || null,
              responsibilities: e.responsibilities || null,
              tools_used:       e.tools_used || null,
            })),
          }),
        });
        const expData = await expRes.json();
        if (!expRes.ok) {
          console.error('[Onboarding] Final experience save error:', expData);
          throw new Error(expData.message || 'Failed to save work experience');
        }
        console.log('[Onboarding] Final experience saved:', expData.experience?.length, 'entries');
      }

      // 3. Save all education (bulk - backend deletes old first)
      const validEdu = educations.filter(e => e.degree.trim() && e.institution.trim());
      if (validEdu.length > 0) {
        const eduRes = await authFetch(`${API}/api/profile/education`, token, {
          method: 'POST',
          body: JSON.stringify({
            entries: validEdu.map(e => ({
              degree:          e.degree,
              institution:     e.institution,
              field:           e.field_of_study || null,
              graduation_year: e.year ? Number(e.year) : null,
            })),
          }),
        });
        const eduData = await eduRes.json();
        if (!eduRes.ok) {
          console.error('[Onboarding] Final education save error:', eduData);
          throw new Error(eduData.message || 'Failed to save education');
        }
        console.log('[Onboarding] Final education saved:', eduData.education?.length, 'entries');
      }

      localStorage.setItem('vr-onboarding-complete', 'true');
      localStorage.setItem('vr-profile-complete', 'true');
      // "Both": job-seeker onboarding just finished - now show the same
      // Influencer Application form as one final step before leaving
      // onboarding, per the product decision for the combined flow.
      if (intentChoice === 'both') {
        setShowInfluencerForm(true);
      } else {
        navigate(returnTo);
      }
    } catch (err) {
      console.error('[Onboarding] handleComplete error:', err.message);
      setError('Could not save. Please check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    localStorage.setItem('vr-onboarding-complete', 'true');
    const token = localStorage.getItem('vr-token');
    try {
      await authFetch(`${API}/api/profile`, token, {
        method: 'PUT',
        body: JSON.stringify({ onboarding_complete: true }),
      });
    } catch {}
    navigate(returnTo);
  };

  const meta = STEP_META[step];
  const pct  = step === 0 ? 0 : Math.round((step / (TOTAL_STEPS - 1)) * 100);

  // Shared input/label styles
  const inp = {
    width:'100%', padding:'13px 15px', fontSize:'15px', background:c.card,
    border:`1.5px solid ${c.border}`, borderRadius:12, color:c.text,
    outline:'none', fontFamily:'inherit', transition:'border-color 0.2s',
  };
  const lbl = {fontSize:'13px', fontWeight:600, color:c.muted, display:'block', marginBottom:7};

  // ── Form content (computed as JSX variable, NOT a component, to prevent focus loss) ──
  const formContent = (
    <div className={`ob-step${stepAnim ? ' animating' : ''}`} style={{flex:1}}>

      {/* ══ STEP 0: WELCOME ══ */}
      {step === 0 && (
        <div>
          <div style={{textAlign:'center',marginBottom:36,paddingTop:8}}>
            <div style={{
              display:'inline-flex',alignItems:'center',gap:8,
              background:`${c.accent}12`,border:`1px solid ${c.accent}25`,
              borderRadius:100,padding:'6px 16px',marginBottom:20,
            }}>
              <span style={{width:7,height:7,borderRadius:'50%',background:c.accent,display:'inline-block',animation:'pulseGreen 2s infinite'}}/>
              <span style={{fontSize:12,fontWeight:700,color:c.accent,letterSpacing:'0.5px'}}>500+ verified remote jobs added weekly</span>
            </div>
            <h1 style={{fontSize:40,fontWeight:900,letterSpacing:'-1.5px',color:c.text,marginBottom:12,lineHeight:1.05}}>
              Welcome,<br/><span style={{color:c.accent}}>{userName}!</span>
            </h1>
            <p style={{fontSize:16,color:c.muted,lineHeight:1.75,maxWidth:500,margin:'0 auto 28px'}}>
              Africa's verified remote job platform. Get matched to jobs that <strong style={{color:c.text}}>actually accept Nigerians</strong> and pay in <strong style={{color:c.text}}>USD, GBP & EUR</strong>.
            </p>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginBottom:28}}>
            {[
              {num:'500+',label:'Job boards scanned daily'},
              {num:'100%',label:'Verified, real listings'},
              {num:'2 min',label:'Setup time required'},
            ].map((s,i)=>(
              <div key={i} className="ob-welcome-item" style={{background:c.card,border:`1px solid ${c.border}`,borderRadius:14,padding:'16px',textAlign:'center',animationDelay:`${i*0.06}s`}}>
                <div style={{fontSize:22,fontWeight:900,color:c.accent,marginBottom:4,letterSpacing:'-0.5px'}}>{s.num}</div>
                <div style={{fontSize:11,color:c.muted,lineHeight:1.4}}>{s.label}</div>
              </div>
            ))}
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:24}}>
            {[
              {icon:'🎯',title:'Matched Jobs Daily',desc:'Only worldwide-eligible jobs, no US-only surprises'},
              {icon:'📄',title:'ATS CV in 1 Click',desc:'AI builds a tailored CV for each job you apply to'},
              {icon:'📧',title:'Email Job Alerts',desc:'New matches sent straight to your inbox, every day'},
              {icon:'🌍',title:'Paid in Foreign Currency',desc:'USD, GBP or EUR, hedge against naira devaluation'},
            ].map((f,i)=>(
              <div key={i} className="ob-welcome-item" style={{
                background:c.card,border:`1px solid ${c.border}`,
                borderRadius:14,padding:'16px 14px',animationDelay:`${(i+3)*0.06}s`,
                display:'flex',gap:12,alignItems:'flex-start',
              }}>
                <div style={{fontSize:22,flexShrink:0,marginTop:2}}>{f.icon}</div>
                <div>
                  <div style={{fontSize:13,fontWeight:700,color:c.text,marginBottom:3}}>{f.title}</div>
                  <div style={{fontSize:12,color:c.muted,lineHeight:1.5}}>{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <div style={{background:c.card,border:`1px solid ${c.border}`,borderRadius:14,padding:'16px 18px',marginBottom:24}}>
            <p style={{fontSize:10,fontWeight:700,color:c.faint,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:14}}>🇳🇬 Real results from Nigerians</p>
            {[
              {name:'Chukwuemeka O.',role:'Frontend Developer',status:'Hired remotely'},
              {name:'Aisha M.',role:'Virtual Assistant at Deel',status:'Hired remotely'},
              {name:'Tobi A.',role:'Customer Support Specialist',status:'Hired remotely'},
            ].map((u,i)=>(
              <div key={i} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'10px 0',borderBottom:i<2?`1px solid ${c.border}`:'none',gap:12}}>
                <div style={{display:'flex',alignItems:'center',gap:10}}>
                  <div style={{width:32,height:32,borderRadius:'50%',background:`${c.accent}18`,display:'flex',alignItems:'center',justifyContent:'center',fontWeight:800,fontSize:13,color:c.accent,flexShrink:0}}>
                    {u.name[0]}
                  </div>
                  <div>
                    <span style={{fontSize:13,fontWeight:700,color:c.text,display:'block'}}>{u.name}</span>
                    <span style={{fontSize:11,color:c.muted}}>{u.role}</span>
                  </div>
                </div>
                <span style={{fontSize:14,fontWeight:800,color:c.success,whiteSpace:'nowrap'}}>✅ {u.status}</span>
              </div>
            ))}
          </div>
          <button onClick={()=>setShowIntentStep(true)} className="ob-btn" style={{width:'100%',padding:'16px',background:c.accent,color:'#fff',fontSize:16,fontWeight:800,boxShadow:`0 8px 28px ${c.accent}45`,letterSpacing:'0.2px'}}>
            Set Up My Profile →
          </button>
          <p style={{fontSize:12,color:c.faint,textAlign:'center',marginTop:10}}>Takes about 5 minutes · Free · Skip anytime</p>
        </div>
      )}

      {/* ══ STEP 1: BACKGROUND ══ */}
      {step === 1 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 1 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>Your Background</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>Helps us match you to jobs at the right level.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>📍 Country</label>
            <select value={form.country} onChange={e=>setF('country',e.target.value)} style={{...inp,cursor:'pointer'}}>
              <option value="">Select your country</option>
              {COUNTRIES.map(ct=><option key={ct} value={ct}>{ct}</option>)}
            </select>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>💼 Current Status</label>
            <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
              {['Currently Employed','Unemployed & Job Seeking','Freelancing','Student','Open to Opportunities'].map(s=>(
                <button key={s} onClick={()=>setF('employmentStatus',s)} style={{padding:'8px 14px',borderRadius:100,border:`1.5px solid ${form.employmentStatus===s?c.accent:c.border}`,background:form.employmentStatus===s?`${c.accent}15`:c.card,color:form.employmentStatus===s?c.accent:c.muted,fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',transition:'all 0.18s'}}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>🎯 Experience Level</label>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
              {EXP_LEVELS.map(l=>(
                <button key={l.val} onClick={()=>{setF('experienceLevel',l.val);setF('yearsExp',l.sub);}} style={{padding:'14px',borderRadius:14,border:`2px solid ${form.experienceLevel===l.val?c.accent:c.border}`,background:form.experienceLevel===l.val?`${c.accent}12`:c.card,cursor:'pointer',fontFamily:'inherit',textAlign:'left',transition:'all 0.18s'}}>
                  <div style={{fontSize:20,marginBottom:4}}>{l.emoji}</div>
                  <div style={{fontSize:13,fontWeight:700,color:form.experienceLevel===l.val?c.accent:c.text}}>{l.label}</div>
                  <div style={{fontSize:11,color:c.muted}}>{l.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>💼 Job Type <span style={{color:c.faint,fontWeight:400}}>(select all you're open to)</span></label>
            <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
              {JOB_TYPES.map(jt=>{
                const active = form.contractTypes.includes(jt);
                return (
                  <button key={jt} onClick={()=>toggleArr('contractTypes',jt)} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 14px',borderRadius:100,border:`1.5px solid ${active?c.accent:c.border}`,background:active?`${c.accent}15`:c.card,color:active?c.accent:c.muted,fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',transition:'all 0.18s'}}>
                    {active && <span style={{fontSize:11}}>✓</span>}
                    {jt}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>🏠 Remote Setup <span style={{color:c.faint,fontWeight:400}}>(select all you're open to)</span></label>
            <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
              {REMOTE_SETUPS.map(rs=>{
                const active = form.remoteSetups.includes(rs);
                return (
                  <button key={rs} onClick={()=>toggleArr('remoteSetups',rs)} style={{display:'flex',alignItems:'center',gap:6,padding:'8px 14px',borderRadius:100,border:`1.5px solid ${active?c.accent:c.border}`,background:active?`${c.accent}15`:c.card,color:active?c.accent:c.muted,fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit',transition:'all 0.18s'}}>
                    {active && <span style={{fontSize:11}}>✓</span>}
                    {rs}
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}} className="ob-grid-2">
            <div>
              <label style={lbl}>🔗 LinkedIn <span style={{color:c.faint,fontWeight:400}}>(optional)</span></label>
              <input value={form.linkedin} onChange={e=>setF('linkedin',e.target.value)} placeholder="linkedin.com/in/you" style={inp}/>
            </div>
            <div>
              <label style={lbl}>🌐 Portfolio <span style={{color:c.faint,fontWeight:400}}>(optional)</span></label>
              <input value={form.portfolio} onChange={e=>setF('portfolio',e.target.value)} placeholder="yoursite.com" style={inp}/>
            </div>
          </div>
        </div>
      )}

      {/* ══ STEP 2: CATEGORIES ══ */}
      {step === 2 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 2 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>What Kind of Work?</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>Select all that apply. Powers your job feed and every CV.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,marginBottom:16}} className="ob-cat-grid">
            {JOB_CATEGORIES.map(cat=>{
              const active = form.categories.includes(cat.label);
              return (
                <button key={cat.id} onClick={()=>toggleCat(cat.id)} className="ob-cat"
                  style={{border:`2px solid ${active?cat.color:c.border}`,background:active?`${cat.color}12`:c.card,position:'relative',transition:'all 0.2s'}}>
                  <span style={{fontSize:22}}>{cat.icon}</span>
                  <span style={{fontSize:10,fontWeight:700,color:active?cat.color:c.muted,textAlign:'center',lineHeight:1.3}}>{cat.label}</span>
                  {active&&<div style={{position:'absolute',top:6,right:6,width:16,height:16,borderRadius:'50%',background:cat.color,display:'flex',alignItems:'center',justifyContent:'center',fontSize:9,color:'#fff',fontWeight:800}}>✓</div>}
                </button>
              );
            })}
          </div>
          {form.categories.length > 0 && (
            <div>
              <label style={lbl}>✏️ Job Title / Headline <span style={{color:c.faint,fontWeight:400}}>(optional)</span></label>
              <input value={form.jobTitle} onChange={e=>setF('jobTitle',e.target.value)} placeholder="e.g. Customer Support Specialist" style={inp}/>
            </div>
          )}
        </div>
      )}

      {/* ══ STEP 3: SKILLS ══ */}
      {step === 3 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 3 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>Your Skills</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>Select at least 3. They auto-appear in every CV.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          {suggested.length > 0 && (
            <div style={{marginBottom:20}}>
              <p style={{fontSize:11,fontWeight:700,color:c.faint,marginBottom:10,letterSpacing:'1px',textTransform:'uppercase'}}>Suggested for your categories</p>
              <div style={{display:'flex',flexWrap:'wrap',gap:7}}>
                {suggested.map(sk=>{
                  const active = form.skills.includes(sk);
                  return (
                    <button key={sk} onClick={()=>toggleSkill(sk)} className="ob-pill"
                      style={{border:`1.5px solid ${active?c.accent:c.border}`,background:active?`${c.accent}15`:c.card,color:active?c.accent:c.muted}}>
                      {active && <span style={{fontSize:9,fontWeight:800}}>✓ </span>}{sk}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div style={{marginBottom:16}}>
            <label style={lbl}>➕ Add your own skills</label>
            <div style={{display:'flex',gap:8}}>
              <input value={form.skillInput} onChange={e=>setF('skillInput',e.target.value)} onKeyDown={e=>e.key==='Enter'&&addSkill()} placeholder="Type skills, separate with commas" style={{...inp,flex:1}}/>
              <button onClick={addSkill} style={{padding:'13px 18px',background:c.accent,color:'#fff',border:'none',borderRadius:12,cursor:'pointer',fontFamily:'inherit',fontWeight:700,fontSize:13,whiteSpace:'nowrap'}}>Add</button>
            </div>
          </div>
          {form.skills.length > 0 && (
            <div>
              <p style={{fontSize:11,fontWeight:700,color:c.success,marginBottom:8,letterSpacing:'1px',textTransform:'uppercase'}}>{form.skills.length} skill{form.skills.length!==1?'s':''} selected</p>
              <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                {form.skills.map(sk=>(
                  <span key={sk} style={{display:'inline-flex',alignItems:'center',gap:5,padding:'5px 12px',borderRadius:100,background:`${c.success}15`,color:c.success,fontSize:12,fontWeight:600,border:`1px solid ${c.success}30`}}>
                    {sk}<button onClick={()=>toggleSkill(sk)} style={{background:'none',border:'none',cursor:'pointer',color:c.success,fontSize:14,lineHeight:1,padding:0,marginLeft:2}}>×</button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ══ STEP 4: EXPERIENCE ══ */}
      {step === 4 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 4 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>Work Experience</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>AI picks the most relevant entry for each job you apply to.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          <div style={{background:`${c.gold}10`,border:`1px solid ${c.gold}25`,borderRadius:14,padding:'13px 16px',marginBottom:20,fontSize:13,color:c.muted,lineHeight:1.65}}>
            💡 <strong style={{color:c.gold}}>No formal employer?</strong> Freelance, volunteer, internship, and personal-project work all count as real experience, add it as its own entry. If you learned through structured self-training or hands-on practice rather than a job, use the "Self-Directed / Independent" button on your entry below to log that honestly, the duration should reflect the real time you actually spent practicing. Never invent a company you didn't work for, it can get flagged as fraud and end your application.
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:14}}>
            {experiences.map((exp,i)=>(
              <div key={i} style={{background:c.cardSub,border:`1.5px solid ${c.border}`,borderRadius:16,padding:'20px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
                  <p style={{fontSize:11,fontWeight:700,color:c.faint,textTransform:'uppercase',letterSpacing:'1px'}}>
                    {experiences.length>1?`Experience #${i+1}`:'Your Experience'}
                  </p>
                  {experiences.length>1&&<button onClick={()=>delExp(i)} style={{background:`${c.danger}12`,border:`1px solid ${c.danger}25`,borderRadius:8,padding:'4px 12px',cursor:'pointer',fontSize:11,fontWeight:700,color:c.danger,fontFamily:'inherit'}}>Remove</button>}
                </div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}} className="ob-grid-2">
                  <div>
                    <label style={lbl}>Job Title <span style={{color:c.danger}}>*</span></label>
                    <input value={exp.title} onChange={e=>updExp(i,'title',e.target.value)} placeholder="e.g. Support Agent" style={inp}/>
                  </div>
                  <div>
                    <label style={lbl}>Company <span style={{color:c.danger}}>*</span></label>
                    <input value={exp.company} onChange={e=>updExp(i,'company',e.target.value)} placeholder="e.g. Jumia, Flutterwave" style={inp}/>
                  </div>
                </div>
                <button onClick={()=>fillIndependentExp(i)} type="button"
                  style={{background:'none',border:'none',padding:0,marginBottom:12,cursor:'pointer',fontSize:11,fontWeight:700,color:c.accent,fontFamily:'inherit'}}>
                  No traditional employer? Use "Self-Directed / Independent" instead →
                </button>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:10}} className="ob-grid-2">
                  <div>
                    <label style={lbl}>Start Date</label>
                    <input type="month" value={exp.start_date} onChange={e=>updExp(i,'start_date',e.target.value)} style={inp}/>
                  </div>
                  <div>
                    <label style={lbl}>End Date {exp.is_current&&<span style={{color:c.success,fontSize:11,fontWeight:400}}>(Present)</span>}</label>
                    <input type="month" value={exp.end_date} onChange={e=>updExp(i,'end_date',e.target.value)} disabled={exp.is_current} style={{...inp,opacity:exp.is_current?0.4:1,cursor:exp.is_current?'not-allowed':'text'}}/>
                  </div>
                </div>
                <label style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,cursor:'pointer',fontSize:13,color:c.muted}}>
                  <input type="checkbox" checked={exp.is_current} onChange={e=>updExp(i,'is_current',e.target.checked)} style={{width:16,height:16,accentColor:c.accent,cursor:'pointer'}}/>
                  I currently work here
                </label>
                <div>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:6,flexWrap:'wrap'}}>
                    <label style={{...lbl,marginBottom:0}}>Key Achievements <span style={{color:c.faint,fontWeight:400}}>(recommended)</span></label>
                    <button onClick={()=>generateExpAchievements(i)} disabled={!exp.title.trim()||aiExpLoading[i]}
                      title={!exp.title.trim()?'Enter a job title first':'Craft achievements tailored to this exact job title and company'}
                      style={{
                        display:'flex',alignItems:'center',gap:6,padding:'6px 12px',borderRadius:8,border:'none',
                        background: !exp.title.trim()?c.border:`linear-gradient(135deg,${c.accent},#7C3AED)`,
                        color: !exp.title.trim()?c.muted:'#fff',
                        fontSize:11,fontWeight:700,cursor: !exp.title.trim()||aiExpLoading[i]?'not-allowed':'pointer',
                        fontFamily:'inherit',opacity:aiExpLoading[i]?0.7:1,
                      }}>
                      {aiExpLoading[i] ? '✨ Crafting…' : '✨ Auto-fill with VipRemota AI'}
                    </button>
                  </div>
                  <textarea value={exp.description} onChange={e=>updExp(i,'description',e.target.value)}
                    placeholder={'• Resolved 50+ tickets daily via Zendesk\n• Maintained 97% CSAT score\n• Reduced response time by 30%'}
                    rows={4} style={{...inp,resize:'vertical',lineHeight:1.65,fontSize:13}}/>
                  <p style={{fontSize:11,color:c.faint,marginTop:5}}>💡 VipRemota AI writes achievements specific to this job title and company, informed by your other roles, not a generic template. Review it and add your own real numbers before saving.</p>
                </div>
              </div>
            ))}
          </div>
          <button onClick={addExp} className="ob-dashed-btn" style={{width:'100%',marginTop:12,padding:'13px',background:'none',border:`2px dashed ${c.border}`,borderRadius:14,cursor:'pointer',fontSize:13,fontWeight:600,color:c.muted,fontFamily:'inherit',transition:'all 0.2s'}}>
            + Add Another Experience
          </button>
        </div>
      )}

      {/* ══ STEP 5: EDUCATION ══ */}
      {step === 5 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 5 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>Education</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>Add qualifications. Certifications count equally.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          <div style={{background:`${c.accent}08`,border:`1px solid ${c.accent}20`,borderRadius:14,padding:'13px 16px',marginBottom:20,fontSize:13,color:c.muted,lineHeight:1.65}}>
            🎓 <strong style={{color:c.accent}}>Nigerian degrees are respected globally.</strong> Google, HubSpot, Coursera certifications are equally valid, add them as a second entry.
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:14}}>
            {educations.map((edu,i)=>(
              <div key={i} style={{background:c.cardSub,border:`1.5px solid ${c.border}`,borderRadius:16,padding:'20px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
                  <p style={{fontSize:11,fontWeight:700,color:c.faint,textTransform:'uppercase',letterSpacing:'1px'}}>
                    {educations.length>1?`Qualification #${i+1}`:'Your Qualification'}
                  </p>
                  {educations.length>1&&<button onClick={()=>delEdu(i)} style={{background:`${c.danger}12`,border:`1px solid ${c.danger}25`,borderRadius:8,padding:'4px 12px',cursor:'pointer',fontSize:11,fontWeight:700,color:c.danger,fontFamily:'inherit'}}>Remove</button>}
                </div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:12}} className="ob-grid-2">
                  <div>
                    <label style={lbl}>Degree / Certification <span style={{color:c.danger}}>*</span></label>
                    <input value={edu.degree} onChange={e=>updEdu(i,'degree',e.target.value)} placeholder="B.Sc, HND, Google Cert" style={inp}/>
                  </div>
                  <div>
                    <label style={lbl}>Field of Study</label>
                    <input value={edu.field_of_study} onChange={e=>updEdu(i,'field_of_study',e.target.value)} placeholder="Computer Science" style={inp}/>
                  </div>
                </div>
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:10}} className="ob-grid-2">
                  <div>
                    <label style={lbl}>Institution <span style={{color:c.danger}}>*</span></label>
                    <input value={edu.institution} onChange={e=>updEdu(i,'institution',e.target.value)} placeholder="University of Lagos" style={inp}/>
                  </div>
                  <div>
                    <label style={lbl}>Year {edu.is_ongoing&&<span style={{color:c.success,fontSize:11,fontWeight:400}}>(In Progress)</span>}</label>
                    <input type="number" value={edu.year} onChange={e=>updEdu(i,'year',e.target.value)} placeholder="2022" disabled={edu.is_ongoing} style={{...inp,opacity:edu.is_ongoing?0.4:1,cursor:edu.is_ongoing?'not-allowed':'text'}}/>
                  </div>
                </div>
                <label style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',fontSize:13,color:c.muted}}>
                  <input type="checkbox" checked={edu.is_ongoing} onChange={e=>updEdu(i,'is_ongoing',e.target.checked)} style={{width:16,height:16,accentColor:c.accent,cursor:'pointer'}}/>
                  Still in progress / ongoing
                </label>
              </div>
            ))}
          </div>
          <button onClick={addEdu} className="ob-dashed-btn" style={{width:'100%',marginTop:12,padding:'13px',background:'none',border:`2px dashed ${c.border}`,borderRadius:14,cursor:'pointer',fontSize:13,fontWeight:600,color:c.muted,fontFamily:'inherit',transition:'all 0.2s'}}>
            + Add Another Qualification
          </button>
        </div>
      )}

      {/* ══ STEP 6: ALERTS ══ */}
      {step === 6 && (
        <div>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>Step 6 of 6</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>Alerts</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:20}}>Almost done! Set your notification preferences.</p>
          <div className="ob-insight-mobile">
            <InsightCard meta={meta} accent={c.accent} textColor={c.text} mutedColor={c.muted} cardBg={c.cardSub}/>
          </div>
          <div style={{marginBottom:20}}>
            <label style={lbl}>🔔 Alert Frequency</label>
            <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:10}}>
              {ALERT_FREQUENCY.map(f=>(
                <button key={f.val} onClick={()=>setF('alertFrequency',f.val)} style={{padding:'14px 10px',borderRadius:14,border:`2px solid ${form.alertFrequency===f.val?c.accent:c.border}`,background:form.alertFrequency===f.val?`${c.accent}12`:c.card,cursor:'pointer',fontFamily:'inherit',textAlign:'center',transition:'all 0.18s'}}>
                  <div style={{fontSize:20,marginBottom:4}}>{f.emoji}</div>
                  <div style={{fontSize:13,fontWeight:700,color:form.alertFrequency===f.val?c.accent:c.text}}>{f.label}</div>
                  <div style={{fontSize:11,color:c.muted,lineHeight:1.4}}>{f.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <div style={{background:`${c.success}08`,border:`1px solid ${c.success}25`,borderRadius:16,padding:'16px 18px',marginBottom:20}}>
            <div style={{display:'flex',alignItems:'center',gap:12}}>
              <span style={{fontSize:24}}>📧</span>
              <div style={{flex:1}}>
                <p style={{fontSize:14,fontWeight:700,color:c.text,marginBottom:2}}>Email Job Alerts</p>
                <p style={{fontSize:12,color:c.muted}}>New matches sent straight to your inbox, on every plan</p>
              </div>
              <div onClick={()=>setF('alertEmail',!form.alertEmail)} style={{width:46,height:26,borderRadius:13,background:form.alertEmail?c.success:c.border,transition:'background 0.2s',position:'relative',cursor:'pointer',flexShrink:0}}>
                <div style={{width:22,height:22,borderRadius:'50%',background:'#fff',position:'absolute',top:2,left:form.alertEmail?22:2,transition:'left 0.2s',boxShadow:'0 1px 4px rgba(0,0,0,0.2)'}}/>
              </div>
            </div>
          </div>
          {error && (
            <p style={{fontSize:13,color:c.danger,marginBottom:12,background:`${c.danger}10`,border:`1px solid ${c.danger}25`,borderRadius:10,padding:'10px 14px'}}>
              {error}
            </p>
          )}
        </div>
      )}

      {/* Navigation buttons */}
      {step > 0 && (
        <div style={{display:'flex',gap:10,marginTop:28}}>
          <button onClick={()=>goStep(step-1)} className="ob-btn" style={{flex:1,padding:'14px',background:c.card,color:c.muted,border:`1.5px solid ${c.border}`,fontSize:15}}>
            ← Back
          </button>
          {step < 6
            ? <button
                onClick={()=>{ if(canProceed()) goStep(step+1); }}
                className="ob-btn"
                style={{flex:2,padding:'14px',background:canProceed()?c.accent:'#2A3A55',color:canProceed()?'#fff':'#4A5A75',fontSize:15,boxShadow:canProceed()?`0 6px 22px ${c.accent}45`:'none',cursor:canProceed()?'pointer':'not-allowed'}}>
                Continue →
              </button>
            : <button
                onClick={handleComplete}
                disabled={saving}
                className="ob-btn"
                style={{flex:2,padding:'14px',background:c.accent,color:'#fff',fontSize:15,boxShadow:`0 6px 22px ${c.accent}45`,cursor:saving?'wait':'pointer',opacity:saving?0.7:1}}>
                {saving ? 'Saving…' : '🎉 Complete Setup →'}
              </button>
          }
        </div>
      )}
      <div style={{height:32}}/>
    </div>
  );

  // ══ INTENT STEP: "What brings you to VipRemota?" ══
  // Shown right after Welcome, before Background - its own full-page
  // overlay (not part of the numeric `step` wizard) so the existing 6-step
  // flow below is completely untouched.
  if (showIntentStep) {
    const intentOptions = [
      { id:'job',        emoji:'💼', title:'Job Seeker', desc:'Find remote jobs that actually accept Nigerians and pay in USD, GBP or EUR.' },
      { id:'influencer', emoji:'👑', title:'Influencer', desc:'Partner with VipRemota and earn real cash commissions promoting the platform.' },
      { id:'both',       emoji:'🚀', title:'Both',       desc:'Set up a job seeker profile, then apply as an influencer too.' },
    ];
    return (
      <div style={{minHeight:'100vh',background:c.bg,color:c.text,fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif"}}>
        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
          *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
          .ob-intent-opt:hover{transform:translateY(-1px);}
          .ob-intent-opt:active{transform:scale(0.99);}
        `}</style>
        <header style={{position:'fixed',top:0,left:0,right:0,zIndex:300,height:'64px',background:c.nav,backdropFilter:'blur(16px)',WebkitBackdropFilter:'blur(16px)',borderBottom:`1px solid ${c.border}`,display:'flex',alignItems:'center',padding:'0 24px',gap:'16px'}}>
          <div style={{display:'flex',alignItems:'center',gap:'8px',flexShrink:0}}>
            <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={c.accent} height={28} mobileHeight={22} />
          </div>
          <div style={{flex:1}}/>
          <button onClick={toggle} style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${c.border}`,background:'none',color:c.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
        </header>
        <div style={{maxWidth:640,margin:'0 auto',padding:'104px 16px 56px'}}>
          <p style={{fontSize:11,fontWeight:700,color:c.accent,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6,textAlign:'center'}}>Getting Started</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4,textAlign:'center'}}>What brings you to VipRemota?</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:28,textAlign:'center'}}>Pick whatever fits, we'll tailor your setup to match.</p>
          <div style={{display:'flex',flexDirection:'column',gap:12,marginBottom:28}}>
            {intentOptions.map(o=>(
              <button key={o.id} onClick={()=>setIntentChoice(o.id)} className="ob-intent-opt" style={{display:'flex',alignItems:'center',gap:16,padding:'18px 20px',borderRadius:16,border:`2px solid ${intentChoice===o.id?c.accent:c.border}`,background:intentChoice===o.id?`${c.accent}12`:c.card,cursor:'pointer',fontFamily:'inherit',textAlign:'left',transition:'all 0.18s'}}>
                <span style={{fontSize:28,flexShrink:0}}>{o.emoji}</span>
                <div style={{flex:1}}>
                  <div style={{fontSize:16,fontWeight:800,color:intentChoice===o.id?c.accent:c.text,marginBottom:3}}>{o.title}</div>
                  <div style={{fontSize:13,color:c.muted,lineHeight:1.5}}>{o.desc}</div>
                </div>
                {intentChoice===o.id && <span style={{fontSize:18,color:c.accent,flexShrink:0}}>✓</span>}
              </button>
            ))}
          </div>
          <button onClick={handleIntentContinue} disabled={!intentChoice} className="ob-btn" style={{width:'100%',padding:'16px',borderRadius:14,border:'none',background:intentChoice?c.accent:'#2A3A55',color:intentChoice?'#fff':'#4A5A75',fontSize:16,fontWeight:800,cursor:intentChoice?'pointer':'not-allowed',fontFamily:'inherit',boxShadow:intentChoice?`0 8px 28px ${c.accent}45`:'none'}}>
            Continue →
          </button>
        </div>
      </div>
    );
  }

  // ══ INFLUENCER APPLICATION (onboarding branch) ══
  // Same field set and endpoint as the existing "Apply for Influencer" form
  // in UserDashboard.js Settings -> Influencer tab. Reached either directly
  // (intentChoice === 'influencer', skipping the whole job-seeker wizard)
  // or as an extra final step after the normal 6-step wizard completes
  // (intentChoice === 'both', triggered from handleComplete above).
  if (showInfluencerForm) {
    return (
      <div style={{minHeight:'100vh',background:c.bg,color:c.text,fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif"}}>
        <style>{`
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
          *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
          @media(max-width:600px){ .ob-grid-2{grid-template-columns:1fr!important;} }
        `}</style>
        <header style={{position:'fixed',top:0,left:0,right:0,zIndex:300,height:'64px',background:c.nav,backdropFilter:'blur(16px)',WebkitBackdropFilter:'blur(16px)',borderBottom:`1px solid ${c.border}`,display:'flex',alignItems:'center',padding:'0 24px',gap:'16px'}}>
          <div style={{display:'flex',alignItems:'center',gap:'8px',flexShrink:0}}>
            <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={c.accent} height={28} mobileHeight={22} />
          </div>
          <div style={{flex:1}}/>
          <button onClick={toggle} style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${c.border}`,background:'none',color:c.text,cursor:'pointer',fontSize:16}}>
            {resolved==='dark'?'☀️':'🌙'}
          </button>
        </header>
        <div style={{maxWidth:640,margin:'0 auto',padding:'104px 16px 56px'}}>
          <p style={{fontSize:11,fontWeight:700,color:c.gold,textTransform:'uppercase',letterSpacing:'2px',marginBottom:6}}>{intentChoice==='both' ? 'Final Step' : 'Influencer Application'}</p>
          <h2 style={{fontSize:28,fontWeight:900,letterSpacing:'-0.8px',color:c.text,marginBottom:4}}>👑 Become a VipRemota Influencer</h2>
          <p style={{fontSize:14,color:c.muted,lineHeight:1.6,marginBottom:24}}>Partner with VipRemota and earn real cash commissions for every active subscriber you refer.</p>

          <div style={{marginBottom:18}}>
            <label style={lbl}>Social Media Handle or URL <span style={{color:c.danger}}>*</span></label>
            <input value={inflForm.handle} onChange={e=>setInflForm(p=>({...p,handle:e.target.value}))} placeholder="e.g. @YourHandle or channel/page URL" style={inp}/>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:18}} className="ob-grid-2">
            <div>
              <label style={lbl}>Platform <span style={{color:c.danger}}>*</span></label>
              <select value={inflForm.platform} onChange={e=>setInflForm(p=>({...p,platform:e.target.value}))} style={{...inp,cursor:'pointer'}}>
                <option value="">Select...</option>
                {['Instagram','TikTok','YouTube','Twitter / X','Facebook','LinkedIn','Telegram','WhatsApp Community','Blog / Website','Podcast','Other'].map(p=><option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Audience Size <span style={{color:c.danger}}>*</span></label>
              <select value={inflForm.audience} onChange={e=>setInflForm(p=>({...p,audience:e.target.value}))} style={{...inp,cursor:'pointer'}}>
                <option value="">Select...</option>
                {['Under 1,000','1,000 – 5,000','5,000 – 10,000','10,000 – 50,000','50,000 – 100,000','100,000+'].map(a=><option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginBottom:18}} className="ob-grid-2">
            <div>
              <label style={lbl}>Your Niche <span style={{color:c.danger}}>*</span></label>
              <select value={inflForm.niche} onChange={e=>setInflForm(p=>({...p,niche:e.target.value}))} style={{...inp,cursor:'pointer'}}>
                <option value="">Select...</option>
                {['Career & Jobs','Tech & Coding','Finance & Money','Business & Entrepreneurship','Students & Graduates','Remote Work','General Lifestyle','Other'].map(n=><option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>WhatsApp (for contact) <span style={{color:c.danger}}>*</span></label>
              <input type="tel" value={inflForm.whatsapp} onChange={e=>setInflForm(p=>({...p,whatsapp:e.target.value}))} placeholder="+234 800 000 0000" style={inp}/>
            </div>
          </div>
          <div style={{marginBottom:18}}>
            <label style={lbl}>About your community <span style={{color:c.danger}}>*</span></label>
            <textarea value={inflForm.communityDesc} onChange={e=>setInflForm(p=>({...p,communityDesc:e.target.value}))} rows={4} placeholder="Describe your audience: who they are, what you create, why they'd benefit from VipRemota..." style={{...inp,resize:'vertical',lineHeight:1.6}}/>
            <p style={{fontSize:12,color:inflForm.communityDesc.length>0&&inflForm.communityDesc.length<50?c.danger:c.faint,marginTop:5}}>{inflForm.communityDesc.length} characters {inflForm.communityDesc.length<50?'(minimum 50 required)':''}</p>
          </div>
          <div onClick={()=>setInflAgree(p=>!p)} style={{display:'flex',gap:12,alignItems:'flex-start',background:inflAgree?`${c.gold}10`:c.card,border:`1px solid ${inflAgree?c.gold:c.border}`,borderRadius:12,padding:'14px 16px',marginBottom:20,cursor:'pointer'}}>
            <div style={{width:20,height:20,borderRadius:5,flexShrink:0,marginTop:1,background:inflAgree?c.gold:c.cardSub,border:`2px solid ${inflAgree?c.gold:c.border}`,display:'flex',alignItems:'center',justifyContent:'center'}}>
              {inflAgree && <span style={{fontSize:12,color:'#fff',fontWeight:700}}>✓</span>}
            </div>
            <p style={{fontSize:13,color:c.muted,lineHeight:1.6}}>I confirm the information is accurate and agree to the <a href="/terms" target="_blank" rel="noopener noreferrer" onClick={e=>e.stopPropagation()} style={{color:c.gold,fontWeight:600,textDecoration:'underline'}}>Partner Terms & Conditions</a>.</p>
          </div>

          {inflError && (
            <p style={{fontSize:13,color:c.danger,marginBottom:16,background:`${c.danger}10`,border:`1px solid ${c.danger}25`,borderRadius:10,padding:'10px 14px'}}>{inflError}</p>
          )}

          <button onClick={submitInfluencerApplication} disabled={!inflIsValid || inflSubmitting} className="ob-btn" style={{width:'100%',padding:'16px',borderRadius:14,border:'none',background:inflIsValid?`linear-gradient(135deg,${c.gold},#FBBF24)`:'#2A3A55',color:inflIsValid?'#fff':'#4A5A75',fontSize:16,fontWeight:800,cursor:inflIsValid&&!inflSubmitting?'pointer':'not-allowed',fontFamily:'inherit',opacity:inflSubmitting?0.8:1}}>
            {inflSubmitting ? 'Submitting…' : 'Submit Application 👑'}
          </button>
          <p style={{fontSize:12,color:c.faint,textAlign:'center',marginTop:12,lineHeight:1.6}}>⏱ Review takes 2–5 business days · 📲 We'll reach out via WhatsApp · ✅ Approval not guaranteed</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{minHeight:'100vh',background:c.bg,color:c.text,fontFamily:"'Inter',-apple-system,BlinkMacSystemFont,sans-serif"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
        *,*::before,*::after{box-sizing:border-box;margin:0;padding:0;}
        html{-webkit-text-size-adjust:100%;}
        ::-webkit-scrollbar{width:3px;}
        ::-webkit-scrollbar-thumb{background:${c.border};border-radius:3px;}
        input:focus,select:focus,textarea:focus{border-color:${c.accent}!important;outline:none;}
        .ob-step{transition:opacity 0.24s ease, transform 0.24s cubic-bezier(0.4,0,0.2,1);}
        .ob-step.animating{opacity:0;transform:translateX(${slideDir*28}px);}
        .ob-cat{border-radius:14px;cursor:pointer;transition:all 0.2s;font-family:inherit;display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 8px;}
        .ob-cat:hover{transform:translateY(-2px);}
        .ob-cat:active{transform:scale(0.97);}
        .ob-pill{display:inline-flex;align-items:center;gap:5px;padding:7px 13px;border-radius:100px;font-size:12px;font-weight:600;cursor:pointer;transition:all 0.18s;font-family:inherit;}
        .ob-pill:active{transform:scale(0.96);}
        .ob-btn{display:flex;align-items:center;justify-content:center;gap:8px;border:none;font-family:inherit;font-weight:700;cursor:pointer;transition:all 0.18s;border-radius:14px;}
        .ob-btn:hover{filter:brightness(1.06);}
        .ob-btn:active{transform:scale(0.98);}
        .ob-dashed-btn:hover{border-color:${c.accent}!important;color:${c.accent}!important;}
        @keyframes fadeSlideUp{from{opacity:0;transform:translateY(12px);}to{opacity:1;transform:translateY(0);}}
        @keyframes pulseGreen{0%,100%{opacity:1;}50%{opacity:0.4;}}
        .ob-welcome-item{animation:fadeSlideUp 0.4s ease both;}
        @media(min-width:900px){
          .ob-insight-mobile{display:none;}
          .ob-layout{display:grid!important;grid-template-columns:1fr 420px!important;min-height:100vh;}
          .ob-layout-welcome .ob-form-col{max-width:680px!important;margin:0 auto!important;padding:88px 56px 56px!important;}
          .ob-sidebar{display:flex!important;}
          .ob-form-col{padding:88px 56px 56px!important;max-width:none!important;margin:0!important;}
        }
        @media(max-width:899px){
          .ob-insight-mobile{display:block;margin-bottom:22px;}
          .ob-sidebar{display:none!important;}
          .ob-form-col{padding:72px 16px 40px!important;}
        }
        @media(max-width:600px){
          .ob-cat-grid{grid-template-columns:repeat(2,1fr)!important;}
          .ob-grid-2{grid-template-columns:1fr!important;}
        }
      `}</style>

      {/* ── HEADER ── */}
      <header style={{
        position:'fixed',top:0,left:0,right:0,zIndex:300,height:'64px',
        background:c.nav,backdropFilter:'blur(16px)',WebkitBackdropFilter:'blur(16px)',
        borderBottom:`1px solid ${c.border}`,
        display:'flex',alignItems:'center',padding:'0 24px',gap:'16px',
      }}>
        <div style={{display:'flex',alignItems:'center',gap:'8px',flexShrink:0}}>
          <BrandLogo siteSettings={siteSettings} mode={resolved} accentColor={c.accent} height={28} mobileHeight={22} />
        </div>

        {/* Progress bar */}
        <div style={{position:'absolute',bottom:0,left:0,right:0,height:2,background:c.border}}>
          <div style={{
            position:'absolute',top:0,left:0,height:'100%',width:`${pct}%`,
            background:`linear-gradient(90deg,${c.accent},#818CF8)`,
            transition:'width 0.5s cubic-bezier(0.4,0,0.2,1)',
            borderRadius:'0 2px 2px 0',
          }}/>
        </div>

        <div style={{flex:1}}/>

        {/* Theme switcher */}
        <button onClick={toggle} style={{padding:'8px 14px',borderRadius:10,border:`1px solid ${c.border}`,background:'none',color:c.text,cursor:'pointer',fontSize:16}}>
          {resolved==='dark'?'☀️':'🌙'}
        </button>

        <button onClick={()=>setShowSkipConfirm(true)} style={{
          background:'none',border:`1px solid ${c.border}`,cursor:'pointer',
          fontSize:'13px',color:c.muted,fontFamily:'inherit',
          padding:'7px 14px',borderRadius:'8px',fontWeight:600,transition:'all 0.2s',
        }}
          onMouseEnter={e=>{e.currentTarget.style.borderColor=c.accent;e.currentTarget.style.color=c.accent;}}
          onMouseLeave={e=>{e.currentTarget.style.borderColor=c.border;e.currentTarget.style.color=c.muted;}}>
          Skip
        </button>
      </header>

      {/* ── SKIP CONFIRMATION ── */}
      {showSkipConfirm && (
        <div onClick={()=>setShowSkipConfirm(false)} style={{position:'fixed',inset:0,zIndex:400,background:'rgba(0,0,0,0.6)',backdropFilter:'blur(4px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:c.card,border:`1px solid ${c.border}`,borderRadius:20,padding:'32px 28px',width:'100%',maxWidth:440,boxShadow:'0 24px 64px rgba(0,0,0,0.3)'}}>
            <div style={{fontSize:38,marginBottom:14,textAlign:'center'}}>🎯</div>
            <h3 style={{fontSize:20,fontWeight:900,color:c.text,textAlign:'center',marginBottom:10,letterSpacing:'-0.4px'}}>Before you skip</h3>
            <p style={{fontSize:14,color:c.muted,lineHeight:1.7,textAlign:'center',marginBottom:24}}>
              The details you share here are what let VipRemota match you with roles suited to your skills, experience level, and career goals, and they power every AI generated CV, cover letter, and job alert built specifically for you. Skipping now means you will see general listings instead of matches picked for you, and every recommendation will stay generic until your profile is complete. You can always finish it later from Settings, but completing it now gives you the full, personalized VipRemota experience right from the start.
            </p>
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              <button onClick={()=>setShowSkipConfirm(false)} className="ob-btn" style={{padding:'13px',borderRadius:12,border:'none',background:`linear-gradient(135deg,${c.accent},#1D4ED8)`,color:'#fff',fontWeight:700,fontSize:14,cursor:'pointer',fontFamily:'inherit'}}>
                Continue Setup
              </button>
              <button onClick={handleSkip} style={{padding:'13px',borderRadius:12,border:`1px solid ${c.border}`,background:'none',color:c.muted,fontWeight:600,fontSize:13,cursor:'pointer',fontFamily:'inherit'}}>
                Skip for now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── LAYOUT ── */}
      <div className={step === 0 ? 'ob-layout-welcome' : 'ob-layout'} style={{display:'block',minHeight:'100vh'}}>
        <div className="ob-form-col" style={{padding:'80px 16px 40px',display:'flex',flexDirection:'column'}}>
          {step > 0 && (
            <div style={{display:'flex',gap:5,marginBottom:24}}>
              {Array.from({length:TOTAL_STEPS-1}).map((_,i)=>(
                <div key={i} style={{height:4,borderRadius:2,flex:i===step-1?3:1,background:i<step?c.accent:i===step-1?c.accent:c.border,opacity:i<step?1:i===step-1?1:0.3,transition:'all 0.4s ease'}}/>
              ))}
            </div>
          )}
          {formContent}
        </div>

        {step > 0 && (
          <div className="ob-sidebar" style={{display:'none',position:'sticky',top:64,height:'calc(100vh - 64px)',overflowY:'auto'}}>
            <InsightSidebar meta={meta} c={c}/>
          </div>
        )}
      </div>
    </div>
  );
}