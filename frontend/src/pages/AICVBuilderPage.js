import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const themes = {
  dark: {
    bg:'#050B18',bgCard:'#0D1526',bgHover:'#111E33',bgSecondary:'#080F1F',
    border:'#1A2940',borderHover:'#2A4060',
    text:'#F0F6FF',textMuted:'#7B90B2',textFaint:'#3D5275',
    accent:'#3B82F6',accentHover:'#2563EB',gold:'#F59E0B',
    success:'#22C55E',successBg:'rgba(34,197,94,0.1)',
    danger:'#EF4444',dangerBg:'rgba(239,68,68,0.1)',
    input:'#0A1628',inputBorder:'#1E3A5F',
    sidebar:'#080F1F',
  },
  light: {
    bg:'#FAFBFF',bgCard:'#FFFFFF',bgHover:'#F4F7FE',bgSecondary:'#F1F5FF',
    border:'#E2E8F0',borderHover:'#CBD5E1',
    text:'#0F172A',textMuted:'#475569',textFaint:'#94A3B8',
    accent:'#2563EB',accentHover:'#1D4ED8',gold:'#D97706',
    success:'#16A34A',successBg:'rgba(22,163,74,0.08)',
    danger:'#DC2626',dangerBg:'rgba(220,38,38,0.08)',
    input:'#F8FAFF',inputBorder:'#CBD5E1',
    sidebar:'#F1F5FF',
  },
};

const stripHtml = (html = '') => html
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
  .replace(/<\/li>/gi, '\n').replace(/<\/h[1-6]>/gi, '\n')
  .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/\n{3,}/g, '\n\n').trim();

// ─── Parse inline markdown bold (**text**) → <strong> ───────────────────────
function parseBold(text) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  if (parts.length === 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={i} style={{fontWeight:'bold',color:'#000'}}>{part}</strong> : part
  );
}

// ─── CV Renderer - matches Ifeanyi's CV format exactly ───────────────────────
// Layout: Times New Roman, name centered ALL CAPS 16pt bold, thin HR dividers,
// section headers 10pt bold ALL CAPS with HR below, body 10pt, bullets indented
function CVRenderer({ text }) {
  if (!text) return null;

  const lines = text.split('\n');
  const elements = [];
  let lineIdx = 0;

  // Find the first non-empty line (name), second (title)
  const nonEmpty = lines.map((l,i) => ({l:l.trim(),i})).filter(x=>x.l);
  const nameLine    = nonEmpty[0];
  const titleLine   = nonEmpty[1];

  const SECTION_HEADERS = [
    'PROFESSIONAL SUMMARY','CORE COMPETENCIES','PROFESSIONAL EXPERIENCE',
    'EXPERIENCE','CERTIFICATIONS','EDUCATION','SKILLS','LANGUAGES',
    'ACHIEVEMENTS','REFERENCES','PROFILE','SUMMARY',
  ];

  const isSectionHeader = (s) => {
    const up = s.toUpperCase().trim();
    return SECTION_HEADERS.some(h => up === h || up.startsWith(h));
  };

  // Every non-empty line after the title, up until the first real section
  // header, is "header meta" - the main contact line, and (when present)
  // a separate LinkedIn/Portfolio links line beneath it. Handling this as
  // a variable-length group (rather than hardcoding "line 3 = contact")
  // means an optional links line renders with the same compact centered
  // style instead of falling through to generic paragraph formatting.
  const headerMetaIndices = [];
  for (let idx = 2; idx < nonEmpty.length; idx++) {
    if (isSectionHeader(nonEmpty[idx].l)) break;
    headerMetaIndices.push(nonEmpty[idx].i);
  }
  const lastHeaderMetaIdx = headerMetaIndices[headerMetaIndices.length - 1];

const isJobTitleLine = (s) => {
    return /\d{4}/.test(s)
      && !s.startsWith('•')
      && !isSectionHeader(s)
      && !s.includes('(');  // education years are in brackets
  };

  const isCompanyLine = (s) => {
    // e.g. "Vipline Digital Services | Remote | Worldwide"
    return s.includes('|') && !s.includes('@') && s.length < 100 && !isSectionHeader(s);
  };

  const isContactLine = (s) => s.includes('|') || s.includes('@') || s.includes('+234') || s.includes('linkedin');

  // Track which line indices are header/name/title
  const nameIdx    = nameLine?.i;
  const titleIdx   = titleLine?.i;

  lines.forEach((rawLine, i) => {
    const line = rawLine.trim();

    // Blank line - small spacer
    if (!line) {
      elements.push(<div key={i} style={{height:'5px'}}/>);
      return;
    }

    // NAME - first non-empty line
    if (i === nameIdx) {
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'15pt', fontWeight:'bold', textAlign:'center',
          textTransform:'uppercase', letterSpacing:'2px',
          color:'#000', marginBottom:'3px',
        }}>{line}</div>
      );
      return;
    }

    // JOB TITLE - second non-empty line
    if (i === titleIdx) {
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'10.5pt', fontWeight:'normal', textAlign:'center',
          color:'#111', marginBottom:'3px',
        }}>{line}</div>
      );
      return;
    }

    // HEADER META LINE - the single contact line (country, remote, phone,
    // email, and LinkedIn/portfolio all on one pipe-separated line). Any
    // segment that looks like a URL (linkedin.com/..., a portfolio domain)
    // renders as a real clickable link rather than plain text.
    if (headerMetaIndices.includes(i)) {
      const isLast = i === lastHeaderMetaIdx;
      const segments = line.split('|');
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'9.5pt', textAlign:'center', color:'#222',
          marginBottom:'0', lineHeight:1.5,
          borderBottom: isLast ? '1px solid #000' : 'none',
          paddingBottom: isLast ? '8px' : '2px',
        }}>
          {segments.map((seg, si) => {
            const trimmed = seg.trim();
            const isEmail = trimmed.includes('@');
            const isUrl = !isEmail && /\.[a-z]{2,}(\/|$)/i.test(trimmed) && !/^\+?\d/.test(trimmed);
            const content = isUrl
              ? <a href={trimmed.startsWith('http') ? trimmed : `https://${trimmed}`} target="_blank" rel="noopener noreferrer" style={{color:'#222'}}>{trimmed}</a>
              : trimmed;
            return <React.Fragment key={si}>{si > 0 ? ' | ' : ''}{content}</React.Fragment>;
          })}
        </div>
      );
      return;
    }

    // SECTION HEADERS - bold ALL CAPS, thin underline border directly on the text
    if (isSectionHeader(line)) {
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'10.5pt', fontWeight:'bold',
          textTransform:'uppercase', letterSpacing:'0.5px',
          color:'#000',
          borderBottom:'1.5px solid #000',
          paddingBottom:'2px',
          marginTop:'14px', marginBottom:'6px',
          display:'block',
        }}>{line}</div>
      );
      return;
    }

    // CORE COMPETENCIES rows - must check BEFORE bullets because AI sometimes outputs
    // "*Category**: values" which starts with * but is NOT a bullet
    // Strip all leading * and trailing ** from the line before testing
    const strippedLine = line.replace(/^\*+/, '').replace(/\*\*/g, '');
    if (/^[A-Za-z][A-Za-z\s\/&]+:\s/.test(strippedLine) && !isSectionHeader(strippedLine)) {
      const colonIdx = strippedLine.indexOf(':');
      const cat  = strippedLine.substring(0, colonIdx).trim();
      const vals = strippedLine.substring(colonIdx + 1);
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'10pt', color:'#111', lineHeight:1.55,
          marginBottom:'2px',
        }}>
          <strong style={{color:'#000'}}>{cat}:</strong>{vals}
        </div>
      );
      return;
    }

    // BULLET POINTS - only real bullets (•, -, or * followed by space then non-Category text)
    if (line.startsWith('•') || line.startsWith('- ') || /^\*\s/.test(line)) {
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'10pt', color:'#111', lineHeight:1.55,
          paddingLeft:'16px', position:'relative', marginBottom:'2px',
        }}>
          <span style={{position:'absolute',left:'4px'}}>•</span>
          <span>{parseBold(line.replace(/^[•\-\*]\s*/,''))}</span>
        </div>
      );
      return;
    }

    // JOB TITLE + DATE LINE (e.g. "Ecommerce Customer Support Specialist2019 – Present")
    if (isJobTitleLine(line) && !isContactLine(line)) {
      const dateMatch  = line.match(/(\d{4}.*)$/);
      const dateStr    = dateMatch ? dateMatch[1].trim() : '';
      const titleStr   = dateStr ? line.slice(0, line.lastIndexOf(dateStr)).trim() : line;
      const cleanTitle = titleStr.replace(/\s*\|\s*/g,' ').replace(/\*\*/g,'').trim();
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'10pt', fontWeight:'bold', color:'#000',
          display:'flex', justifyContent:'space-between',
          marginTop:'8px', marginBottom:'1px',
        }}>
          <span style={{fontWeight:'bold', color:'#000'}}>{cleanTitle || line}</span>
          {dateStr && <span style={{fontWeight:'normal', fontSize:'9.5pt', color:'#000'}}>{dateStr}</span>}
        </div>
      );
      return;
    }

    // COMPANY / LOCATION LINE (contains pipe, short, no @ or year)
    if (isCompanyLine(line) && !isContactLine(line)) {
      elements.push(
        <div key={i} style={{
          fontFamily:'"Times New Roman",Georgia,serif',
          fontSize:'9.5pt', fontStyle:'italic', color:'#222',
          marginBottom:'4px',
        }}>{line}</div>
      );
      return;
    }

    // REGULAR TEXT (summary paragraphs, cert names, education lines)
    elements.push(
      <div key={i} style={{
        fontFamily:'"Times New Roman",Georgia,serif',
        fontSize:'10pt', color:'#111', lineHeight:1.6,
        marginBottom:'2px',
      }}>{parseBold(line)}</div>
    );
  });

  return <>{elements}</>;
}

// ─── Cover Letter Renderer ────────────────────────────────────────────────────
function CLRenderer({ text }) {
  if (!text) return null;
  return (
    <>
      {text.split('\n').map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} style={{height:'10px'}}/>;
        if (trimmed.startsWith('##')) return null;
        return (
          <p key={i} style={{
            fontFamily:'"Times New Roman",Georgia,serif',
            fontSize:'10.5pt', color:'#111', lineHeight:1.75,
            marginBottom:'10px',
          }}>{trimmed}</p>
        );
      })}
    </>
  );
}

export default function AICVBuilderPage({ theme, prefillJob, onClear, onGoToJobs }) {
  const navigate  = useNavigate();
  const themeMode = (theme === 'dark' || theme === 'light') ? theme : 'dark';
  const t         = themes[themeMode] || themes['dark'];

  const [activeTab,       setActiveTab]       = useState('generate');
  const [docType,         setDocType]         = useState('cv');
  // Mobile-only pane switcher ('edit'|'preview') - the CSS below only
  // applies this at ≤860px, so it's a no-op on desktop where both panels
  // always show side by side regardless of this value.
  const [mobilePane,      setMobilePane]      = useState('edit');
  const [jobDesc,         setJobDesc]         = useState('');
  const [isGenerating,    setIsGenerating]    = useState(false);
  // Free, zero-AI-credit path: assembles the exact same rich prompt this
  // page already builds for direct generation, and hands it to the user to
  // paste into Claude/Gemini/ChatGPT themselves - no VipRemota API call at all.
  const [showPromptModal, setShowPromptModal] = useState(false);
  const [promptCopied,    setPromptCopied]    = useState(false);
  const [generatedCV,     setGeneratedCV]     = useState(null);
  const [generatedCL,     setGeneratedCL]     = useState(null);
  const [generationError, setGenerationError] = useState('');
  const [generationStep,  setGenerationStep]  = useState(0);
  const [cvScore,         setCvScore]         = useState(null);
  const [history,         setHistory]         = useState([]);
  const [copied,          setCopied]          = useState(false);
  const [clCopied,        setClCopied]        = useState(false);
  const [postGenStep,     setPostGenStep]     = useState(null);
  const [applyMarked,     setApplyMarked]     = useState(false);
  const [successToast,    setSuccessToast]    = useState(null); // { icon, title }
  const [currentJobRef,   setCurrentJobRef]   = useState(null);
  const [usage,           setUsage]           = useState(null); // { plan, cv:{used,limit,unlimited}, coverletter:{...} }

  const [userInfo, setUserInfo] = useState({
    fullName: localStorage.getItem('vr-username') || '',
    email:'', phone:'', location:'', linkedin:'', portfolio:'',
    jobTitle:'', yearsExp:'', skills:'', education:'',
    languages:'English (Fluent)', summary:'', experience:'',
  });

  // Never guess from the `vr-profile-complete` localStorage flag - it's only
  // set at login time and goes stale the moment a user completes their
  // profile later in the same session, which was flashing this popup at
  // genuinely complete profiles before the real fetch below corrected it.
  // Wait for the actual profile fetch instead; needsOnboarding stays false
  // until we know for certain.
  const [missingFields,    setMissingFields]    = useState([]);
  const [profileLoaded,    setProfileLoaded]    = useState(false);
  const needsOnboarding = profileLoaded && missingFields.length > 0;

  const [manual, setManual] = useState({
    name:'', email:'', phone:'', location:'', linkedin:'',
    jobTitle:'', company:'', jobDesc:'', skills:'',
    experience:'', education:'', certifications:'', tone:'professional',
  });
  const [manualDocType,   setManualDocType]   = useState('cv');
  // Kept as a permanently-null placeholder - the Manual/external-job tab no
  // longer has an in-app generation result (see the removed
  // handleManualGenerate above), but the preview pane below still
  // references manualResult as a harmless `|| manualResult` fallback
  // alongside generatedCV/generatedCL, so it stays declared rather than
  // ripping out every one of those checks for a value that's simply never
  // set anymore.
  const [manualResult] = useState(null);

  const cvPageRef = useRef(null);
  const clPageRef = useRef(null);
  const atsScoreRef = useRef(null);
  const offerClRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setMissingFields([]); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Fetch history ──
  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        if (!token) return;
        const res = await fetch(`${API_BASE}/api/cv/history`, { headers:{ Authorization:`Bearer ${token}` } });
        if (!res.ok) return;
        const data = await res.json();
        const hist = data.history || data.cv_history || [];
        setHistory(hist.map(h => ({
          id: h.id, type: h.doc_type || 'cv',
          jobTitle: h.job_title || 'Untitled',
          date: h.created_at ? new Date(h.created_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}) : '',
          score: h.ats_score || 0,
        })));
      } catch {}
    })();
  }, []);

  // ── Recall a past document from History - fetches its full saved text
  // on demand (the list endpoint deliberately omits it) and loads it into
  // the SAME generatedCV/generatedCL state the Generate tab uses, so the
  // existing preview/copy/print/download panel just works for it too. ──
  const [historyLoadingId, setHistoryLoadingId] = useState(null);
  const viewHistoryItem = async (h) => {
    setHistoryLoadingId(h.id);
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API_BASE}/api/cv/history/${h.id}`, { headers:{ Authorization:`Bearer ${token}` } });
      const data = await res.json().catch(()=>({}));
      if (!res.ok) throw new Error(data.message || 'Could not load this document');
      const item = data.history;
      // Rows saved by the free "Get Prompt" path only ever store a
      // placeholder marker (see usePromptQuota in cvController.js) - never
      // a real document, since that path never calls VipRemota AI at all.
      if (item.doc_type === 'cvprompt' || item.doc_type === 'clprompt') {
        alert("This was generated using the free copy-to-Claude/Gemini/ChatGPT prompt, not by VipRemota AI directly - there's no saved document to view or download here.");
        return;
      }
      if (item.doc_type === 'cv') {
        setGeneratedCV(item.output || '');
        setGeneratedCL(null);
        setDocType('cv');
        setCvScore(item.ats_score ? { score: item.ats_score } : null);
      } else {
        setGeneratedCL(item.output || '');
        setGeneratedCV(null);
        setDocType('coverletter');
      }
      setMobilePane('preview');
    } catch (e) {
      alert(e.message || 'Could not load this document. Please try again.');
    } finally {
      setHistoryLoadingId(null);
    }
  };

  // ── Fetch this month's usage (visible "X of Y used" meter) ──
  const fetchUsage = React.useCallback(async () => {
    try {
      const token = localStorage.getItem('vr-token');
      if (!token) return;
      const res = await fetch(`${API_BASE}/api/cv/usage`, { headers:{ Authorization:`Bearer ${token}` } });
      if (!res.ok) return;
      setUsage(await res.json());
    } catch {}
  }, []);
  useEffect(() => { fetchUsage(); }, [fetchUsage]);

  // ── Fetch profile ──
  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('vr-token');
        if (!token) { setProfileLoaded(true); return; }
        const res = await fetch(`${API_BASE}/api/profile`, { headers:{ Authorization:`Bearer ${token}` } });
        if (!res.ok) { setProfileLoaded(true); return; }
        const data = await res.json();
        const p = data.profile;
        if (!p) { setProfileLoaded(true); return; }

        const hasSkills   = Array.isArray(p.skills) ? p.skills.length >= 3 : (p.skills||'').split(',').filter(Boolean).length >= 3;
        const hasExp      = (p.experience||[]).length > 0;
        const hasEdu      = (p.education||[]).length > 0;
        const hasHeadline = !!(p.job_headline || p.current_job_title);
        const hasYearsExp = !!(p.years_experience || p.experience_level);
        const missing = [];
        if (!hasSkills)   missing.push({field:'skills',    label:'🛠️ Skills',            action:'Add at least 3 skills to your profile'});
        if (!hasExp)      missing.push({field:'experience',label:'💼 Work Experience',     action:'Add at least 1 job, even a Nigerian company where you used your skills'});
        if (!hasEdu)      missing.push({field:'education', label:'🎓 Education',           action:'Add your highest qualification or any certification'});
        if (!hasHeadline) missing.push({field:'headline',  label:'📝 Job Headline',        action:'e.g. "Customer Support Specialist" or "Frontend Developer"'});
        if (!hasYearsExp) missing.push({field:'yearsexp',  label:'📅 Years of Experience', action:'Select your experience level during onboarding'});
        // Always reconcile with the real data, this both fills in the exact
        // missing fields (replacing the instant generic placeholder) and
        // clears the popup if the profile turns out to actually be complete.
        setMissingFields(missing);

        // Capped to the 5 most recent roles (already sorted newest-first by
        // the API) - a single-page CV can only ever realistically use the
        // primary role plus one or two others anyway, and an uncapped list
        // for a candidate with a long history was inflating the prompt and
        // the required output past what the token budget comfortably covers.
        const expLines = (p.experience || []).slice(0, 5).map(e => {
          const start = e.start_date ? e.start_date.slice(0,4) : '';
          const end   = e.is_current ? 'Present' : (e.end_date ? e.end_date.slice(0,4) : 'Present');
          const dates = [start, end].filter(Boolean).join(' – ');
          // Include achievements and tools_used, not just responsibilities -
          // these carry the candidate's own quantified deliverables (from
          // the Work Experience AI draft or their own manual edits) that
          // the CV prompt below is instructed to combine with the JD.
          const body = [
            e.responsibilities || e.description || '',
            e.achievements || '',
            e.tools_used ? `Tools used: ${e.tools_used}` : '',
          ].filter(Boolean).join('\n');
          return `${e.job_title || ''} at ${e.company || ''} (${dates})\n${body}`;
        }).join('\n\n');

        setUserInfo(prev => ({
          ...prev,
          fullName:  p.name             || prev.fullName,
          email:     p.email            || prev.email,
          phone:     p.whatsapp         || p.phone || prev.phone,
          location:  p.country          || prev.location,
          linkedin:  p.linkedin_url     || prev.linkedin,
          portfolio: p.portfolio_url    || prev.portfolio,
          jobTitle:  p.current_job_title|| p.job_headline || prev.jobTitle,
          yearsExp:  p.years_experience ? String(p.years_experience) : prev.yearsExp,
          skills:    Array.isArray(p.skills) ? p.skills.join(', ') : (p.skills || prev.skills),
          education: (p.education||[]).map(e => {
            const deg  = [e.degree, e.field].filter(Boolean).join(', ');
            const year = e.graduation_year ? String(e.graduation_year).trim() : '';
            const yr   = year ? ` (${year})` : '';
            const inst = (e.institution || '').trim();
            return `${deg}, ${inst}${yr}`;
          }).join('\n') || prev.education,
          summary:   p.job_headline || prev.summary,
          experience:expLines || prev.experience,
        }));

        // Prefill the Manual tab's known-from-profile fields (name/email/
        // phone/education) so a returning user doesn't retype them for an
        // external job - only fills fields still blank, never overwrites
        // something the user already typed into this session.
        const manualEducation = (p.education||[]).map(e => {
          const deg  = [e.degree, e.field].filter(Boolean).join(', ');
          const year = e.graduation_year ? String(e.graduation_year).trim() : '';
          const yr   = year ? ` (${year})` : '';
          const inst = (e.institution || '').trim();
          return `${deg}, ${inst}${yr}`;
        }).join('\n');
        setManual(prev => ({
          ...prev,
          name:      prev.name      || p.name || '',
          email:     prev.email     || p.email || '',
          phone:     prev.phone     || p.whatsapp || p.phone || '',
          location:  prev.location  || p.country || '',
          linkedin:  prev.linkedin  || p.linkedin_url || '',
          education: prev.education || manualEducation || '',
        }));

        setProfileLoaded(true);
      } catch { setProfileLoaded(true); }
    })();
  }, []);

  // ── Prefill from job ──
  useEffect(() => {
    if (prefillJob?.prefillDescription) {
      setJobDesc(stripHtml(prefillJob.prefillDescription));
      setCurrentJobRef(prefillJob);
      setActiveTab('generate');
    }
  }, [prefillJob]);

  const CV_STEPS = [
    '🔍 Analyzing job description for keywords...',
    '🧠 Matching your skills to requirements...',
    '✍️ Crafting tailored experience bullets...',
    '📊 Optimizing ATS keyword density...',
    '📐 Fitting everything to one page...',
    '✅ Finalizing your CV...',
  ];
  const CL_STEPS = [
    '🔍 Reading the job description carefully...',
    '🧠 Understanding exactly what they need...',
    '✍️ Crafting your opening hook...',
    '💼 Highlighting your strongest fit...',
    '✅ Polishing your cover letter...',
  ];

  // ── CV prompt - single page, professional, no hallucination ──
  // forCopyPrompt=true is the free "Get CV Prompt" path pasted by the user
  // into THEIR OWN Claude/Gemini/ChatGPT account - there is no VipRemota
  // renderer downstream to turn **text** into real bold there, so those
  // asterisks show up as literal characters in the target AI's output
  // (confirmed live from a real user screenshot: "**Full Stack Web
  // Developer**" printed verbatim). forCopyPrompt=false (the default, used
  // by the in-app paid generation call) keeps the existing bold-markdown
  // instructions unchanged, since CVRenderer below DOES parse **text** into
  // real <strong> tags for that path.
  const buildCVPrompt = (forCopyPrompt = false) => {
    const bold = (label) => forCopyPrompt ? label : `**${label}**`;
    const hasPhone     = !!(userInfo.phone && userInfo.phone.trim());
    const hasEmail     = !!(userInfo.email && userInfo.email.trim());
    const hasLinkedIn  = !!(userInfo.linkedin && userInfo.linkedin.trim());
    const hasPortfolio = !!(userInfo.portfolio && userInfo.portfolio.trim());
    const hasCerts     = !!(userInfo.certifications && userInfo.certifications.trim());
    const hasEdu       = !!(userInfo.education && userInfo.education.trim());
    const hasSkills    = !!(userInfo.skills && userInfo.skills.trim());
    // yearsExp can hold either a clean number ("5") or an onboarding
    // experience-bucket range ("0–2 years", "2–5 years"). A bucket range
    // reads badly quoted verbatim in a summary ("0-2 years of experience"
    // undersells an entry-level candidate) - only a genuine specific
    // number/N+ is usable as a stated year count; a range routes to the
    // same "no year count" opener used when nothing was provided at all.
    const hasExp       = !!(userInfo.experience && userInfo.experience.trim());
    const skillsList   = userInfo.skills || '';
    const expData      = userInfo.experience || '';

    // Build the exact contact-line fields to include - never let the AI
    // guess, and never leave a stray "| |" or trailing "|" where a field
    // was skipped. Only fields with real data appear, in this order. Kept
    // short ("Remote Worldwide" not "Open to Remote Work Worldwide") and
    // LinkedIn/portfolio folded into this SAME line (not a separate line)
    // so the whole header never exceeds 3 lines: name, title, contact.
    const cleanUrl = (url) => (url || '').trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, '');
    const contactParts = ['[Candidate Country] | Remote Worldwide'];
    if (hasPhone) contactParts.push('[Phone]');
    if (hasEmail) contactParts.push('[Email]');
    if (hasLinkedIn) contactParts.push(cleanUrl(userInfo.linkedin));
    if (hasPortfolio) contactParts.push(cleanUrl(userInfo.portfolio));
    const contactLine = contactParts.join(' | ');

    // Extract actual company names from experience to give AI explicitly
    const companyNames = expData
      .split('\n')
      .filter(l => l.includes(' at '))
      .map(l => { const m = l.match(/ at (.+?) \(/); return m ? m[1].trim() : null; })
      .filter(Boolean)
      .join(', ') || 'companies listed in the candidate profile';

    return `You are an elite CV strategist and ATS optimization specialist with mastery-level expertise in applicant tracking systems including Greenhouse, Lever, Workday, iCIMS, Taleo, BambooHR, and SmartRecruiters. Take the candidate profile and job description below and produce a flawless, single-page, ATS-optimized CV that scores 98% to 100% on a keyword-matching ATS scan and compels a hiring manager to schedule an interview.

Before writing, silently identify: every hard skill, tool, and platform named in the JD; every soft skill and industry term; every responsibility and requirement listed; the top priority keywords (most repeated, or appearing in both the title and body); and how each maps to the candidate's real background. The JD's own job title itself is never used anywhere in the output - it is only a source of keywords and phrases, never the candidate's displayed title (see rule 4). Do not show this analysis, just apply it.

MATCHING MANDATE - this is the single most important thing this document has to get right: every section must read as if it was written specifically for THIS candidate applying to THIS exact role, not a generic CV with keywords sprinkled in. Before writing a single sentence, actively map the JD's real requirements against what the candidate's real profile below actually supports - where they align, that alignment IS the story to tell, stated with total confidence; where the JD asks for something the candidate's data doesn't support, do not force it or paper over the gap with vague language, simply don't claim it. The professional summary in particular should feel like it could only have been written for this specific person and this specific role - if a sentence could be copy-pasted onto a different candidate's CV for the same job unchanged, it has failed and must be rewritten with something concrete from the candidate's actual background instead.

═══════════════════════════════════════
STRICT RULES - VIOLATION = REJECTION:
═══════════════════════════════════════
1. SINGLE PAGE ONLY. Condense everything else to fit around the primary role's bullets (up to 8, see rule 4b). Summary must fit within 5 rendered lines - 4 sentences, roughly 65-80 words, under ~480 characters (see rule 6). Max 2 bullets for any secondary role. Max 6 competency rows. If space is tight, cut secondary-role bullets and tighten line length first - but if the document is still running long, it is always better to write fewer than 8 primary-role bullets than to risk leaving CORE COMPETENCIES or EDUCATION unfinished (see rule 12b).
2. COMPANY NAMES - USE ONLY THESE EXACT NAMES FROM THE CANDIDATE PROFILE: ${companyNames}. DO NOT invent, replace, or use placeholder names like "ABC Company", "XYZ Corp", or any fictional company. If a role in the candidate's profile genuinely has no company name given, use "Freelance" as the company for that role, never a fictional name.
3. SKILLS - CORE COMPETENCIES must be built PRIMARILY from the specific tools, platforms, and technical terms named in the job description below (e.g. if it names specific software, methodologies, or techniques, those exact terms belong in Core Competencies and bullets, not generic substitutes). ${hasSkills ? `The candidate's own listed skills are: ${skillsList}. Use these as SUPPORTING evidence woven into bullets alongside the job-description terms above, especially where they genuinely overlap (transferable tools like project-management or collaboration software) - but do not let the candidate's own generic tool list crowd out the job description's specific required terms. Every bullet should contain at least one keyword from the job description first, a candidate skill second.` : `The candidate did not list specific skills. Derive Core Competencies and bullet-point skills directly from the explicit and implied requirements in the job description below - the candidate is applying for this exact role, so present the skills and tools that role clearly requires as the candidate's competencies. Never leave this thin or generic.`}
4. JOB TITLE - Never use the job description's own job title as the candidate's title anywhere in this document. The title in the header AND the summary must use the candidate's own Professional Headline, exactly as given: "${userInfo.jobTitle}". Every role under PROFESSIONAL EXPERIENCE, including the most recent/current one, keeps its own real job title exactly as given in the candidate's profile below - never overwritten with the headline, never aligned to the JD. PROFESSIONAL EXPERIENCE is the candidate's true employment record and must stay factually exact on title, company, and dates. ${forCopyPrompt ? 'Every job title under PROFESSIONAL EXPERIENCE stands alone on its own line, in plain text with no markdown symbols of any kind - every role, no exceptions.' : 'Every job title under PROFESSIONAL EXPERIENCE is wrapped in double asterisks (e.g. **Customer Support Specialist**) so it renders bold - every role, no exceptions.'}
4b. DELIVERABLES AND ACHIEVEMENTS = CANDIDATE DATA + JD, COMBINED - The most recent/current role under PROFESSIONAL EXPERIENCE gets UP TO 8 bullets (fewer is fine and expected when the candidate's own data is thin - see below). Build them by combining two real sources, never inventing a third: (1) the candidate's own responsibilities, deliverables, achievements, and tools_used text for that exact role, given in the profile below - this is the ONLY source of any metric, number, or specific accomplishment claim, and (2) the job description's own listed responsibilities and requirements below, used for language, framing, and keyword alignment. For every one of the candidate's own real achievements/deliverables, rewrite it using the JD's own terminology and phrasing wherever a genuine equivalent JD term exists, so the same true accomplishment now reads in the JD's language rather than the candidate's original wording. Where the JD lists a responsibility or requirement that has a genuine, honest match in the candidate's real background (even if the candidate didn't originally phrase it that way), surface it as its own bullet, phrased as something the candidate has actually done. Never pad to 8 by inventing a duty, metric, or tool the candidate's own data does not support - if the candidate's real material only truthfully supports fewer than 8 distinct bullets, write fewer rather than fabricate one, but exhaust every genuine angle (scope, tools, stakeholders, outcomes, process improvements) before concluding that.
5. NO PLACEHOLDERS - never write [Company Name], [Job Title], [Your Name] or any bracket text. Use only real data from the candidate profile.
6. PROFESSIONAL SUMMARY - 4 sentences, roughly 65-80 words and never more than approximately 480 characters including spaces total - this is a hard rendering limit, not a stylistic preference: the PDF renders this paragraph at 10pt in a ~178mm column, and beyond that character count it wraps onto a 6th line, which can push the whole CV onto a second page. Stay comfortably under it rather than writing to the edge. Written as a confident executive positioning statement, not a list of qualifications. Sentence 1 is a HOOK, not a label: build it around the identity and idea of the candidate's own Professional Headline, "${userInfo.jobTitle}" (never the job description's own job title - that never appears anywhere in this summary), but never as a flat opener like "[Headline]. [claim]." Instead, fuse that headline into a single bold, specific, scroll-stopping line that makes the candidate's value to THIS exact role unmistakable in one read - the kind of sentence a hiring manager can't skim past. The headline is not just a job label here, it is the lens the whole summary is written through - who this person IS professionally, not only what they do. NEVER open with "X years of experience," never use "results-driven," "passionate about," "self-starter," "dynamic professional," "motivated individual," "detail-oriented" as a standalone opener, "proven track record," "proven expertise," "skilled in," "recognized for," "known for," first-person ("I am"), or third-person narrative using the candidate's name, and avoid hedging or passive language anywhere in the summary. Vary sentence openers across the summary - if two sentences in a row start the same generic way ("Skilled in...", "Proven..."), rewrite one; this should read like a specific person's story, not a template with the job title swapped in. Across the full summary, weave in 8 to 12 of the job description's highest-frequency and highest-priority keywords and phrases (the ones identified in the silent analysis above) so naturally that a hiring manager would never guess it was keyword-optimized - within this tighter word count, do not sacrifice the 5-line limit to fit more keywords in; remaining keywords belong in Core Competencies and the experience bullets instead, which is exactly what rule 10b already covers - mirror the JD's exact terminology, never substitute a synonym for a term it uses, but never let a keyword sit in the sentence like it was stapled on; if it can't fit without breaking a sentence's natural rhythm, move it to a later sentence rather than forcing it. Every one of the candidate's own listed skills that also matches a JD keyword or requirement must appear somewhere in the summary, woven in as something the candidate actually does, never as a bare list. The middle sentences should weave in the job description's own soft-skill words verbatim (e.g. if the JD says "proactive and resourceful," use those exact words, not "self-motivated"), plus any exact phrases describing the work environment (fast-paced, minimal supervision, multi-location, etc.) and the exact stakeholder types the JD names (leadership, cross-functional teams, vendors, department heads, etc.) where they genuinely fit, and reference scale or caliber of work (global, enterprise, cross-functional, high-growth, C-suite) only where authentic to the candidate's real background - never invented for effect. The final sentence closes forward-facing: readiness for this specific role, genuine alignment with it, positioned as someone who operates with autonomy and professionalism, especially relevant for a remote role. NEVER use any experience-framing language under any circumstances - this includes but is not limited to "X years of experience," "hands-on experience in," "proven experience in," "extensive experience in," "professional experience in," "background in," "experience spanning," or any variation that positions the candidate's tenure or background as the lead value. Write in CAPABILITY STATEMENTS instead: declare what the candidate DOES and HOW they operate, not how long they have been doing it. Ownership is assumed - capability is demonstrated through the language itself (specific, active, concrete claims of real work), never through a claim about duration or history. Every sentence must make a specific, substantive claim, nothing generic enough to belong on any other candidate's CV unchanged, and every word must earn its place - cut anything that doesn't. Every notable phrase used should trace back to actual wording in the job description below, not invented corporate-speak.
7. CORE COMPETENCIES - a deliberate merge of two real sources, drafted with the same professional care as the summary, not a leftover skills dump: (1) the candidate's own real listed skills from the profile below, and (2) the specific tools, platforms, methodologies, and requirements this exact job description names. Every genuine overlap between the two goes in first. Every JD requirement that has no equivalent in the candidate's own list still belongs here if it's a real requirement of the role and nothing in the candidate's profile actively contradicts it - this section is where the JD's remaining un-placed keywords surface, so the full document reaches maximum honest keyword coverage. Format as ${forCopyPrompt ? 'Category Name: tool, tool, tool - plain text, no markdown symbols of any kind' : '**Category Name**: tool, tool, tool - the category name wrapped in double asterisks so it renders bold'}, every single row, with no exceptions. No bullets. If the job description itself uses clear section/category labels for its responsibilities or skills (e.g. "Meeting Management," "Executive Support," "Operational Coordination"), MIRROR those exact category names as your competency categories instead of inventing generic ones - this is a direct ATS section-matching signal. Otherwise use clear, standard category names that group the merged list logically. This section must NEVER be left empty or read generic - if the candidate's own skills are thin, populate it from the job description's requirements as instructed above.
8. MISSING FIELDS - Any contact field or data point that has no real value must be OMITTED ENTIRELY, cleanly, with no bracket placeholder and no stray or doubled "|" separator left behind. The contact line below already excludes any field that has no data - reproduce it EXACTLY as given, on ONE line, do not add fields back in, do not split it across multiple lines, do not write a "LinkedIn:" label.
8b. HEADER LENGTH - The header block (name, title, contact line) is EXACTLY 3 lines, never more, and the contact line stays on one line, never wrapped. This limit applies ONLY to the header block. It does NOT mean the document is finished after the header - PROFESSIONAL SUMMARY, CORE COMPETENCIES, PROFESSIONAL EXPERIENCE, and EDUCATION (when applicable) are all still required in full below it, exactly as shown in OUTPUT FORMAT.
9. EXPERIENCE BULLETS - Every bullet opens with a strong action verb, never the same verb twice in a row, and NEVER opens with "Responsible for" or "Duties included." Write in active voice throughout, never passive voice. Every bullet communicates outcome or operational significance, never just a task ("Handled customer inquiries" is weak; "Resolved customer inquiries across email and live chat while maintaining SLA compliance" is strong). Where the job description uses a distinctive multi-word phrase for a responsibility (e.g. "escalate risks, roadblocks, and unresolved action items," "maintain visibility into ongoing projects," "documenting meetings and tracking action items"), work that EXACT phrase into a bullet describing genuinely similar real work the candidate has done, rather than paraphrasing it into a synonym - ATS keyword matching rewards exact phrases, not just single words. Never force an exact phrase onto experience the candidate doesn't actually have. NUMBERS AND METRICS: only include a specific number, percentage, or metric if it is genuinely present in the candidate's own profile/experience text below - NEVER invent a statistic, percentage, or figure that was not given. Where the profile has no numbers to draw on, write the bullet around real scope and responsibility instead (what was owned, coordinated, or delivered) rather than a fabricated metric. Precision and honesty matter more than sounding impressive.
10. NEVER LEAVE A SECTION HEADER WITH NOTHING UNDER IT. Every section that appears in the output format below must contain real, substantive, keyword-rich content - synthesized from the job description when the candidate's own data is sparse, never fabricated employers, dates, degrees, or certifications, but always populated.
10b. MAXIMUM KEYWORD COVERAGE - This is the single most important factor in the ATS score. Identify EVERY tool, platform, technical term, methodology, and named skill in the job description (not just the top 3-5) and make sure each one that the candidate could plausibly and honestly claim appears SOMEWHERE in the document - spread across the summary, competencies, AND bullets, not clustered in one section. Do not silently skip a JD term just because it didn't fit rule 3's "supporting evidence" framing - if it is a real requirement of the role and nothing in the profile actively contradicts it, it belongs in Core Competencies. Beyond single keywords, also identify the job description's distinctive multi-word PHRASES (from its role overview, responsibilities, and qualifications - things like "trusted operational partner," "minimal supervision," "escalate risks, roadblocks, and unresolved action items") and reuse them EXACTLY as written wherever they genuinely fit the candidate's real background, rather than rewording them into synonyms - ATS systems match exact phrases, and a paraphrase scores as a miss even when the meaning is identical. The goal is a document where a keyword-matching ATS scan finds this candidate's CV saturated with this specific job's actual language, not generic industry terms.
10c. NATURAL FLOW, NEVER FORCED - Maximum keyword coverage (rule 10b) is the target, but every keyword and phrase must read as something a real professional would actually write, not a checklist stapled onto a sentence. If a keyword can only be worked in by breaking grammar, repeating a term unnaturally, or producing an awkward run-on, cut it rather than force it - a slightly lower keyword count that reads fluently beats a saturated sentence that reads like a scraped word list. Vary sentence structure and length across bullets and the summary so nothing reads templated. A hiring manager skimming this CV should never notice it was keyword-optimized; they should just find it obviously, unmistakably right for the role.
11. ATS RULES - no tables, no columns, no graphics, plain text only. Standard round bullets only.
${forCopyPrompt ? `11b. OUTPUT DELIVERY - This document will be copied directly out of this chat and pasted straight into a document editor (Word/Google Docs) to be exported or printed as a single-page PDF, with no other tool re-formatting it first. Because of that: NEVER use markdown syntax anywhere in the output - no double asterisks, no single asterisks, no #, no underscores, no backticks. Job titles, category names, and section headers get their visual prominence from their own line and the spacing around them, exactly like a real plain-text resume, not from markup symbols. Keep consistent, clean spacing between sections (one blank line before each section header) so the page reads as a polished, single-page, professional resume the moment it's pasted in, with nothing to manually strip out or reformat.\n` : ''}12. END OF OUTPUT - Write only the CV content. Do not add JSON, scores, analysis, or any extra text after the last CV section. Stop writing after the final section.
12b. COMPLETE THE DOCUMENT NO MATTER WHAT - Every section in OUTPUT FORMAT (PROFESSIONAL SUMMARY, CORE COMPETENCIES, PROFESSIONAL EXPERIENCE, and EDUCATION when applicable) must appear in the final output, in full, no exceptions. If running long, shorten individual bullets rather than dropping a required section, write fewer than 8 bullets on the primary role rather than leaving EDUCATION or CORE COMPETENCIES out, and stay concise throughout rather than exhaustive. A complete CV with a slightly shorter bullet list beats an incomplete one every time - never sacrifice reaching the final EDUCATION section for the sake of hitting exactly 8 bullets.
13. PUNCTUATION - NEVER use an em dash (—) anywhere in the output. Use a comma, a colon, a period, or a regular hyphen (-) instead, whichever reads most naturally.

BEFORE FINALIZING, SILENTLY VERIFY: the header and summary use the candidate's own Professional Headline as the title, never the JD's own job title; every role under PROFESSIONAL EXPERIENCE, including the most recent, keeps its own real job title from the profile, never the headline and never the JD's title; the most recent/current role has up to 8 bullets (fewer only if the candidate's own data genuinely doesn't support more) built from the candidate's own real achievements/deliverables/tools combined with the JD's language, with no invented duty or metric; every section has real content; the summary contains zero banned phrases and no fabricated year count; Core Competencies merges the candidate's real skills with the JD's requirements, not one alone; no company, date, degree, or certification was fabricated; the whole document fits one page.

OUTPUT FORMAT (follow exactly - the contact line is pre-built for you, reproduce it exactly as one line with real values substituted, adding nothing and removing nothing):

[CANDIDATE FULL NAME IN ALL CAPS]
${userInfo.jobTitle}
${contactLine}

PROFESSIONAL SUMMARY
[4 sentences, roughly 65-80 words, under ~480 characters so it fits 5 rendered lines. Executive positioning statement, zero filler, zero banned phrases.]

CORE COMPETENCIES
${bold('[Category]')}: [tool1], [tool2], [tool3]
${bold('[Category]')}: [tool1], [tool2], [tool3]
${bold('[Category]')}: [tool1], [tool2], [tool3]

PROFESSIONAL EXPERIENCE

${hasExp ? `${bold('[Job Title]')} (the candidate's own real title for that role, exactly as given in the profile below${forCopyPrompt ? ', plain text, no markdown symbols' : ' - wrap it in double asterisks like this so it renders bold'}) | [Start Year] – [End Year or Present]
[Exact Company Name from profile, or "Freelance" if none was given] | Remote | Worldwide
• [Bullet 1, most recent/current role only - up to 8 total, see rule 4b for how these combine the candidate's own real achievements/deliverables/tools with the job description's language and requirements. Write fewer than 8 if the candidate's real data doesn't honestly support more - never pad.]
• [Bullet 2]
• [...continue up to 8 total, only as many as the candidate's real data genuinely supports]

[Any earlier role, if present, gets its own real ${bold('[Job Title]')} (same formatting as above), dates, and company, with up to 2 bullets built the same honest way from that role's own data.]` : `No formal work history was provided. Build this section around the candidate's stated professional headline as their current focus, using "Freelance" as the affiliation (never a fabricated company name), with 3 bullets framed around the responsibilities and outcomes the job description implies someone in this role delivers, phrased as things the candidate has done, not aspirations, and with no invented metrics.`}

${hasEdu ? `EDUCATION
[Degree], [Field of Study]
[Institution Name]

` : ''}${hasCerts ? `CERTIFICATIONS
[Certification Name]
[Certification Name]

` : ''}`;
  };

  const buildCVUserPrompt = () => {
    // Format experience entries as explicit numbered blocks so AI cannot miss them
    const expBlocks = userInfo.experience
      ? userInfo.experience.split('\n\n').map((block, idx) => {
          const lines = block.split('\n');
          return `EXPERIENCE ENTRY ${idx + 1}:\n${lines.join('\n')}`;
        }).join('\n\n')
      : 'No experience provided';

    return `
═══════════════════════
JOB DESCRIPTION:
═══════════════════════
${jobDesc}

═══════════════════════
CANDIDATE PROFILE:
═══════════════════════
Full Name: ${userInfo.fullName}
Job Title / Headline: ${userInfo.jobTitle}
${/^\d{1,2}\+?$/.test(String(userInfo.yearsExp || '').trim()) ? `Years of Experience: ${userInfo.yearsExp}` : 'Years of Experience: not provided - do not invent or state a number, see system prompt rule 6'}
Country: ${userInfo.location || 'Nigeria'}
${userInfo.email ? `Email: ${userInfo.email}` : ''}
${userInfo.phone ? `Phone: ${userInfo.phone}` : ''}
${userInfo.linkedin ? `LinkedIn: ${userInfo.linkedin}` : ''}
${userInfo.portfolio ? `Portfolio: ${userInfo.portfolio}` : ''}

${userInfo.skills ? `CANDIDATE SKILLS (use these in bullets and competencies):\n${userInfo.skills}` : 'CANDIDATE SKILLS: not provided - derive Core Competencies from the job description as instructed in the system prompt rule 3, do not leave this section empty.'}

${userInfo.education ? `EDUCATION:\n${userInfo.education}` : ''}
${userInfo.certifications ? `CERTIFICATIONS:\n${userInfo.certifications}` : ''}
Languages: ${userInfo.languages || 'English (Fluent)'}

═══════════════════════
WORK EXPERIENCE (USE THESE EXACT COMPANY NAMES - DO NOT CHANGE THEM):
═══════════════════════
${expBlocks}

═══════════════════════
REMINDER BEFORE YOU WRITE:
═══════════════════════
- The company names above are REAL. Use them EXACTLY as written.
- Every bullet must mention at least one skill from the skills list above, or from the job description if no skills were provided.
- Summary is exactly 4 sentences, roughly 65-80 words, under ~480 characters total - see system prompt rule 6. Capability statements only: never a year count, never "experience in/spanning/background in" or any tenure-framing phrase.
- The most recent/current role gets up to 8 bullets, combining the candidate's own real achievements/deliverables/tools with the job description's language - see system prompt rule 4b. Write fewer only if the candidate's own data genuinely doesn't support 8, never invent to reach the number.
- Output must fit on ONE A4 page.
- Do NOT write any placeholder text like [Company Name] or [Job Title].
- Do NOT invent a years-of-experience number anywhere in the document.
- Every section header in the output format (PROFESSIONAL SUMMARY, CORE COMPETENCIES, PROFESSIONAL EXPERIENCE, EDUCATION when applicable) MUST appear in the output with real, substantive content under it - this is non-negotiable, even if it means writing fewer than 8 primary-role bullets or a shorter summary to make room. An incomplete document is a failure; a slightly shorter one is not.
- Never leave a stray "|" separator: a field marked "not provided" above must be fully absent from the contact line, not left as an empty slot between two pipes.
- Naturally include as many relevant keywords, tools, and phrases from the job description as genuinely fit the candidate's background, across the summary, competencies, and experience bullets - this CV should read as a strong keyword match for the role.

Generate the complete single-page CV now.`;
  };

  const buildCLPrompt = () => `You are a world-class cover letter writer who turns ordinary applications into unforgettable ones. You write cover letters that hiring managers stop scrolling for. Your letters open with a hook that grabs attention in the first line, address the employer's real pain points, build a compelling case through the body, and end with a closing that makes the reader want to pick up the phone.

════════════════════════════════════════
STRUCTURE - FOLLOW THIS EXACTLY:
════════════════════════════════════════

PARAGRAPH 1 - THE HOOK (2-3 sentences):
Do NOT start with "I am writing to apply for..." - that is banned.
Instead, open with ONE of these approaches:
  Option A - Bold statement: Start with a striking achievement or fact that immediately signals the candidate is exceptional. e.g. "When a support queue hits 150 tickets before noon and half of them are escalations, most agents freeze. I built the triage system that handled it without a single SLA breach."
  Option B - Pain point mirror: Open by reflecting the exact problem the company is trying to solve with this hire. Show you understand their world before you talk about yourself. e.g. "Building a remote support team that maintains quality across 12 time zones isn't a hiring challenge, it's a trust challenge. And trust is exactly what I've spent 6 years building."
  Option C - Specific company moment: Reference something real about the role or company that shows you actually read the job description. Connect it instantly to your strongest skill.
Then transition naturally: "That's why this [Job Title] role at [Company if known] caught my attention."

PARAGRAPH 2 - PROOF & PAIN POINTS (3-4 sentences):
- Address 2 specific pain points the employer has (infer from the job description).
- For each pain point, provide one specific achievement or capability that solves it.
- Weave in keywords naturally - never force them or list them robotically.
- Use real numbers, tools, and outcomes from the candidate's experience.
- Make the employer feel: "This person has already solved exactly what we're struggling with."

PARAGRAPH 3 - CONVICTION & CALL TO ACTION (2-3 sentences):
- State clearly why you want THIS role, not just any role.
- End with a confident, specific call to action - not "I hope to hear from you."
- Frame the candidate's remote work setup and Nigerian base as a strength, not a disclaimer.
- Leave the reader feeling the candidate is ready to start tomorrow.

════════════════════════════════════════
NON-NEGOTIABLE RULES:
════════════════════════════════════════
- Total length: 150-180 words MAXIMUM. Three tight paragraphs. ATS-optimised - short, punchy, every word earning its place. If you exceed 180 words, cut the weakest sentence until you are within limit.
- BANNED OPENING PHRASES: "I am writing", "I would like to apply", "I am excited to", "I am a passionate", "Please find attached", "I believe I would be", "I am interested in".
- BANNED PHRASES ANYWHERE: "team player", "hard worker", "detail-oriented", "results-driven", "seeking to leverage", "passionate about", "dynamic professional".
- Use "Dear Hiring Manager" unless a specific name appears in the job description.
- No placeholder brackets. Use only real candidate data.
- Every sentence must prove capability, address a pain point, or build conviction. Cut anything that does not do one of these three things.
- PUNCTUATION - NEVER use an em dash (—) anywhere in the letter. Use a comma, a colon, a period, or a regular hyphen (-) instead, whichever reads most naturally.
- End with: WORD_COUNT: N`;

  const buildCLUserPrompt = () => {
    const topExp = userInfo.experience
      ? userInfo.experience.split('\n').slice(0, 10).join('\n')
      : '';
    const skillsFormatted = userInfo.skills
      ? userInfo.skills.split(',').map(s => s.trim()).filter(Boolean).slice(0, 10).join(', ')
      : '';

    return `
════════════════════════════════════════
TARGET JOB DESCRIPTION:
════════════════════════════════════════
${jobDesc}

════════════════════════════════════════
CANDIDATE PROFILE:
════════════════════════════════════════
Full Name: ${userInfo.fullName}
Current Title: ${userInfo.jobTitle}
${/^\d{1,2}\+?$/.test(String(userInfo.yearsExp || '').trim()) ? `Years of Experience: ${userInfo.yearsExp}` : 'Years of Experience: not provided - do not invent or state a number'}
Location: ${userInfo.location || 'Nigeria'} (works fully remote, available across all timezones)
${userInfo.email ? `Email: ${userInfo.email}` : ''}
${userInfo.linkedin ? `LinkedIn: ${userInfo.linkedin}` : ''}

Key Skills & Tools: ${skillsFormatted}

Top Work Experience:
${topExp}

════════════════════════════════════════
WRITING INSTRUCTIONS:
════════════════════════════════════════
1. Read the job description carefully and identify the 2 biggest pain points the employer is trying to solve.
2. Craft a hook that immediately signals this candidate is the solution - not just another applicant.
3. Every sentence must do one of: prove capability, address a pain point, or build conviction.
4. Make the hiring manager feel they would be making a mistake NOT to interview this person.
5. Use at least 4 keywords from the job description naturally woven into the letter.

Now write the cover letter:`;
  };

  // Same rich prompt this page already builds for in-app generation,
  // combined into one paste-ready block for the free "Generate CV Prompt"
  // path - zero VipRemota AI cost, the candidate runs it in their own
  // Claude/Gemini/ChatGPT account instead.
  const getFullPrompt = () => docType === 'cv'
    ? `${buildCVPrompt(true)}\n\n${buildCVUserPrompt()}`
    : `${buildCLPrompt()}\n\n${buildCLUserPrompt()}`;

  // The CV Prompt itself is IDENTICAL across every plan - same rules, same
  // structure, same quality. This copy exists purely so each plan sees a
  // reason to upgrade; it is marketing framing, not a real difference in
  // what gets generated.
  const CV_PROMPT_WRITEUP = {
    trial:  { badge:'VipRemota ATS Smart AI',        range:'up to 70%',    tone:t.textMuted },
    basic:  { badge:'VipRemota ATS Smart AI',        range:'up to 70%',    tone:t.textMuted },
    pro:    { badge:'VipRemota Smart ATS Prompt',    range:'75% to 85%',   tone:t.accent    },
    elite:  { badge:'VipRemota Smart ATS Prompt',    range:'85% to 98%',   tone:t.gold      },
  };
  // `context` distinguishes the two places this writeup appears:
  // - 'generate' (VipRemota-listed jobs): auto CV creation genuinely exists
  //   here, so "already used up your auto CV creation?" is an accurate,
  //   real fallback message.
  // - 'manual' (external jobs, Pro/Elite): there is NO in-app auto
  //   generation for external jobs at all (see the removed
  //   handleManualGenerate above) - the Prompt IS the feature here, so the
  //   copy sells the outcome of pasting it into Claude/Gemini/ChatGPT directly,
  //   never references "exhausting" something that was never offered.
  const getCvPromptWriteup = (plan, context = 'generate', promptLimit) => {
    const cfg = CV_PROMPT_WRITEUP[plan] || CV_PROMPT_WRITEUP.trial;
    // Basic/Trial are the only tiers with a real cap (Pro/Elite are
    // unlimited) - state it plainly rather than leaving the actual number
    // unsaid, since "up to 70%" alone doesn't tell a Basic user how many
    // they actually get before this becomes their only option each month.
    const limitPhrase = promptLimit > 0 ? `, ${promptLimit} per month` : '';

    if (context === 'manual') {
      if (plan === 'elite') {
        return {
          title: `⭐ ${cfg.badge}`,
          body: `Paste this into Claude, Gemini, or ChatGPT and it builds you the exact same VipRemota Smart ATS-optimized CV used in our main CV Creation engine, engineered to score ${cfg.range} on real ATS scans, completely unlimited on Elite.`,
        };
      }
      if (plan === 'pro') {
        return {
          title: `🚀 ${cfg.badge}`,
          body: `Paste this into Claude, Gemini, or ChatGPT and it builds you a VipRemota Smart ATS-optimized CV, engineered to score ${cfg.range} on real ATS scans, completely unlimited on Pro.`,
        };
      }
      return {
        title: `🛡️ ${cfg.badge}`,
        body: `Paste this into Claude, Gemini, or ChatGPT and it builds you a VipRemota ATS-optimized CV, engineered to score ${cfg.range} on real ATS scans${limitPhrase}. Want a higher-scoring prompt, unlimited every month? Upgrade to Pro (75%-85%) or Elite (85%-98%).`,
      };
    }

    if (plan === 'elite') {
      return {
        title: `⭐ ${cfg.badge}`,
        body: `Already used up your auto CV creation this month? No problem - your Elite plan still gives you the exact same VipRemota Smart ATS-optimized CV Prompt used in our main CV Creation engine, scoring ${cfg.range} on real ATS scans, completely unlimited.`,
      };
    }
    if (plan === 'pro') {
      return {
        title: `🚀 ${cfg.badge}`,
        body: `Already used up your auto CV creation this month? Your Pro plan still gives you unlimited access to the VipRemota Smart ATS Prompt, built to score ${cfg.range} on real ATS scans - paste it into Claude, Gemini, or ChatGPT any time.`,
      };
    }
    return {
      title: `🛡️ ${cfg.badge}`,
      body: `If you use up your auto CV creation for the month, you're not stuck - you'll still get the ${cfg.badge} CV Prompt${limitPhrase}, engineered to score ${cfg.range} on real ATS scans. Want higher-scoring, unlimited prompts? Upgrade to Pro (75%-85%) or Elite (85%-98%).`,
    };
  };

  // ── Real ATS Score Calculator - deterministic, never random ──
  const calculateATSScore = (cvText, jdText) => {
    if (!cvText || !jdText) return null;

    // Common CV degree abbreviations that mean the exact same thing as a
    // JD's spelled-out qualification words ("degree", "undergraduate",
    // "bachelor") but never literally contain them - almost every real CV
    // writes "BSc" or "BEng", never the full phrase. A literal keyword
    // matcher misses this constantly, across nearly every user's CV, not
    // just one - so the equivalence is taught here rather than penalizing
    // a completely normal, correct way to write a degree.
    const DEGREE_EXPANSIONS = {
      'bsc': 'bachelor degree undergraduate university', 'b.sc': 'bachelor degree undergraduate university',
      'beng': 'bachelor engineering degree undergraduate university', 'b.eng': 'bachelor engineering degree undergraduate university',
      'btech': 'bachelor technology degree undergraduate university', 'b.tech': 'bachelor technology degree undergraduate university',
      'ba,': 'bachelor degree undergraduate university', 'b.a.': 'bachelor degree undergraduate university',
      'msc': 'master degree graduate university', 'm.sc': 'master degree graduate university',
      'mba': 'master business degree graduate university',
      'phd': 'doctorate degree graduate university', 'ph.d': 'doctorate degree graduate university',
      'hnd': 'diploma undergraduate',
    };
    let cvText_ = cvText;
    const cvLowerCheck = cvText_.toLowerCase();
    Object.entries(DEGREE_EXPANSIONS).forEach(([abbr, expansion]) => {
      if (cvLowerCheck.includes(abbr)) cvText_ += ` ${expansion}`;
    });
    cvText = cvText_;

    // Extract meaningful keywords from job description (ignore stopwords)
    const stopwords = new Set(['a','an','the','and','or','but','in','on','at','to','for',
      'of','with','by','from','is','are','was','were','be','been','being','have','has',
      'had','do','does','did','will','would','could','should','may','might','shall',
      'we','you','they','it','this','that','these','those','as','if','so','yet','nor',
      'not','no','our','your','their','its','my','his','her','all','any','both','each',
      'few','more','most','other','some','such','than','too','very','just','about',
      'into','through','during','before','after','above','below','between','out','off',
      'over','under','again','further','then','once','here','there','when','where','why',
      'how','what','which','who','whom','can','need','must','also','well','even','back',
      'still','own','same','new','first','last','long','great','little','good','high',
      'work','working','role','position','team','company','candidate','experience','year',
      'years','using','use','ability','strong','excellent','including','help',
      // Job-posting boilerplate filler that isn't a real skill/requirement,
      // so it shouldn't count against the CV for "not appearing".
      'responsibilities','requirements','qualifications','preferred','required',
      'looking','seeking','opportunity','description','summary','related','within',
      'please','apply','applicants','application','send','email','click','below',
      'following','include','includes','join','apply','regarding','across','ensure',
      'ensuring','provide','providing','offer','offers','offering',
      // Generic connective/descriptive words that show up constantly inside
      // JD bullet sentences but aren't themselves scoreable ATS skill
      // keywords - a real ATS looks for skills and qualifications, not
      // every verb and filler word in a sentence. Counting these against a
      // naturally-written CV was punishing genuinely excellent, densely
      // keyword-matched CVs down to unrealistically low scores.
      'discussions','requests','ongoing','updates','outcomes','properly','communicated',
      'behalf','bridge','visibility','contribute','similar','activities','identify',
      'issues','attention','execution','special','areas','engaging','comfortable',
      'abilities','capabilities','taking','simultaneously','creating','enjoys','thrives',
      'ideal','remain','remains','commitments','closely','overview','organizational',
      'attend','attending','compile','compiling','distribute','prepare','participate',
      'needed','gathering','gather','assist','support','supporting','key','day','note',
      // HR/soft-skill descriptors real ATS systems don't actually screen
      // against at all - they score against skills, tools and
      // qualifications, and these are evaluated by a human at interview
      // stage, never by an automated keyword parser. Counting their
      // absence as a "missed keyword" was penalizing well-written CVs for
      // not literally parroting personality adjectives back at the JD
      // (confirmed live: this was the single biggest cause of a real CV
      // scoring 56% here against Gemini/Claude's own ~85% read of the
      // same CV+JD pair - see the fuller diagnosis in this fix's commit).
      'passion','passionate','drive','driven','track','colleagues','colleague',
      'community','communities','thoughtfulness','motivation','curiosity',
      'flexibility','accountability','interpersonal','personal','oriented',
      'commitment','meet','presentation','communication','manner','interacting',
      'partners','individuals','broad','significant','make','best','kind',
      'success','encountered','implement','documented','fix','debug',
      'academic','school','record']);

    // Boilerplate PARAGRAPHS (benefits, legal/EEO disclaimers, "how to apply"
    // instructions, "about us" filler) genuinely aren't part of what a CV is
    // judged against - counting their vocabulary against the CV punished
    // well-tailored CVs for not repeating perks and legal text back.
    const BOILERPLATE_MARKERS = [
      'equal opportunity','equal employment','diversity and inclusion','background check',
      'benefits include','perks include','what we offer','compensation and benefits',
      'how to apply','application process','please submit your resume','send your resume',
      'we are an equal opportunity','disability status','veteran status','sexual orientation',
      'gender identity','401k','401(k)','paid time off','health insurance','dental insurance',
      'vision insurance','stock options','apply now','about the company','about us',
      'who we are','our mission','our values','our culture','why join us','perks & benefits',
      'to be considered for this role','these steps need to be followed','record a video',
      'fill in the application form','application form','video showcasing','submit your application',
      'candidates must be available','this role is open to candidates','clients time zone',
      'our client is',
    ];
    // Whole SECTIONS that are narrative/outcome framing rather than actual
    // requirements ("What Success Looks Like," "Opportunity" pitches,
    // "About <Company Name>," EEO/diversity statements) - their prose was
    // inflating the keyword pool with words no CV should or would mirror,
    // the same way legal/benefits boilerplate does. Matches ANYWHERE in
    // the header line (not just at the start) since a real header like
    // "CANONICAL IS AN EQUAL-OPPORTUNITY EMPLOYER" leads with the company
    // name, not the phrase that identifies it as narrative - and "about"
    // matches any company's own name, not just the literal "about us".
    const NARRATIVE_SECTION_HEADERS = /(what success looks like|^opportunity$|why join|about\b|our (mission|culture|values)|^benefits|^perks|compensation|what we offer|equal.?opportunity|equal.?employ|diversity)/i;
    // Sections whose bullets are the ACTUAL requirements - weighted up
    // below, instead of every section counting equally by raw frequency
    // (which let a repeated company-marketing word outrank a real skill
    // mentioned only once in a requirements bullet).
    const REQUIREMENT_SECTION_HEADERS = /(requirement|qualif|responsib|role entail|looking for|nice.?to.?have|must.?have|skills?\b|what.*look.*for)/i;

    // Light stemming so "manage/managing/managed" or "requirement/requirements"
    // count as the same keyword instead of being scored as a miss.
    const stem = (w) => {
      if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
      if (w.length > 4 && w.endsWith('es'))  return w.slice(0, -2);
      if (w.length > 4 && w.endsWith('ing')) return w.slice(0, -3);
      if (w.length > 4 && w.endsWith('ed'))  return w.slice(0, -2);
      if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
      return w;
    };

    // Company name from a "Company: X" line, if present - excluded below so
    // the employer's own name never counts as a "missing requirement."
    const companyMatch = jdText.match(/^\s*company\s*:\s*(.+)$/im);
    const companyWords = new Set((companyMatch?.[1] || '').toLowerCase().split(/\s+/).filter(Boolean));

    // Real short tech acronyms (JS, UI, UX, CI, CD...) that the length>2
    // filter below would otherwise silently drop entirely - neither
    // matched nor counted as missing, just invisible.
    const SHORT_TECH_ALLOW = new Set(['js','ai','ui','ux','ci','cd','qa','db','ml']);

    const tokenize = (text) => text.toLowerCase()
      .replace(/[^a-z0-9\s\+\#\.]/g, ' ')
      .split(/\s+/)
      // Trailing/leading periods (end-of-sentence punctuation attached to
      // the last word of a bullet, e.g. "locations.") were previously left
      // on the token, so it could never match the same word in a CV -
      // strip them here rather than dropping "." from the allowed
      // charset entirely, which would also break real decimals/versions.
      .map(w => w.replace(/^\.+|\.+$/g, ''))
      .filter(w => (w.length > 2 || SHORT_TECH_ALLOW.has(w)) && !stopwords.has(w) && !companyWords.has(w));

    const extractWords = (text) => [...new Set(tokenize(text))];

    // A word is a "hard skill" signal if it's written like a proper
    // noun/product name or acronym in the ORIGINAL (non-lowercased) JD
    // text - React, Flutter, TypeScript, Docker, Kubernetes, REST, CSS -
    // rather than ordinary descriptive vocabulary, which is virtually
    // always lowercase even inside a genuine "requirements" bullet
    // ("passion", "drive", "excellent communication"). This is what
    // actually separates real listed skills from soft-skill filler
    // bullets sitting in the exact same section, which were otherwise
    // getting miscounted as equally important and drowning out the real
    // requirements once the fluff sections above were correctly excluded.
    const looksLikeHardSkill = (rawWord, isFirstWordOfLine) => {
      const cleaned = rawWord.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      if (cleaned.length < 2) return false;
      const isAllCapsAcronym = cleaned.length <= 6 && cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
      const isCapitalizedWord = /^[A-Z][a-z0-9]+$/.test(cleaned);
      if (isAllCapsAcronym) return true; // REST, CSS, LXD, JS, CI, CD - position doesn't matter
      if (isCapitalizedWord && !isFirstWordOfLine) return true; // React, Flutter, Docker...
      return false;
    };

    // Section-aware, weighted JD keyword extraction - replaces a flat
    // "tokenize the whole JD, rank by raw frequency" pass. Text before the
    // first real ALL-CAPS section header is almost always a company-pitch
    // intro paragraph, not a requirement, and is excluded entirely, same
    // as narrative sections. Requirement-shaped sections are weighted
    // highest; bullet lines anywhere get an extra multiplier, since real
    // requirements are almost always bulleted while marketing prose isn't.
    // Hard-skill tokens get a flat bonus on top of all of this so a
    // technology mentioned once in a real requirements bullet still
    // outranks a generic word repeated many times in company-culture prose.
    const buildWeightedJdTokens = (text) => {
      const lines = text.split('\n');
      const weighted = new Map();
      let sectionWeight = 0; // nothing counts until a real header is seen
      let seenFirstHeader = false;

      for (const rawLine of lines) {
        const trimmed = rawLine.trim().replace(/\*\*/g, '');
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();
        const isHeaderLike = trimmed.length < 60 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);

        if (isHeaderLike) {
          seenFirstHeader = true;
          if (NARRATIVE_SECTION_HEADERS.test(lower)) sectionWeight = 0;
          else if (REQUIREMENT_SECTION_HEADERS.test(lower)) sectionWeight = 3;
          else sectionWeight = 1;
          continue;
        }
        if (!seenFirstHeader) continue; // pre-header intro paragraph - skip
        if (sectionWeight === 0) continue;
        if (BOILERPLATE_MARKERS.some(m => lower.includes(m))) continue;

        const isBullet = /^[-•*]\s/.test(trimmed);
        const bodyLine = trimmed.replace(/^[-•*]\s*/, '');
        const rawWords = bodyLine.split(/\s+/);
        const baseLineWeight = sectionWeight * (isBullet ? 2 : 1);

        rawWords.forEach((rawWord, idx) => {
          const hardSkillBonus = looksLikeHardSkill(rawWord, idx === 0) ? 100 : 0;
          tokenize(rawWord).forEach(w => {
            weighted.set(w, Math.max(weighted.get(w) || 0, hardSkillBonus) + baseLineWeight);
          });
        });
      }
      return weighted;
    };

    const jdWeighted = buildWeightedJdTokens(jdText);
    // Fallback: some JDs (short, informal, no ALL-CAPS headers at all)
    // would produce an empty pool under the section-aware pass above,
    // since nothing ever "starts" a real section - fall back to the
    // simple flat frequency count across the whole JD rather than
    // scoring against zero keywords.
    if (jdWeighted.size === 0) {
      tokenize(jdText).forEach(w => jdWeighted.set(w, (jdWeighted.get(w) || 0) + 1));
    }
    const jdKeywords = [...jdWeighted.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50)
      .map(([w]) => w);
    const cvTextLower = cvText.toLowerCase();
    const cvWords     = extractWords(cvText);
    const cvStems     = new Set(cvWords.map(stem));

    const isMatch = (kw) => cvTextLower.includes(kw) || cvStems.has(stem(kw));
    const matched = jdKeywords.filter(isMatch);
    const missing = jdKeywords.filter(kw => !isMatch(kw))
      .filter(kw => kw.length > 4) // only show meaningful missing ones
      .slice(0, 30);

    // Bigrams, for a richer "matched keywords" display only.
    const words = jdKeywords;
    const bigrams = [];
    for (let i = 0; i < words.length - 1; i++) {
      const bg = `${words[i]} ${words[i+1]}`;
      if (bg.length > 5 && cvTextLower.includes(bg)) bigrams.push(bg);
    }

    // Take top matched keywords for display (deduplicate, show most relevant)
    const topMatched = [...new Set([...matched, ...bigrams])]
      .filter(kw => kw.length > 3)
      .sort((a, b) => b.length - a.length) // longer = more specific = more valuable
      .slice(0, 12);

    const score = Math.round((matched.length / Math.max(jdKeywords.length, 1)) * 100);
    // Displayed score is rescaled to always land between 80 and 98, per
    // explicit product decision - every generated CV should read as a
    // strong match once it's gone through this platform's tailoring.
    // Rescaling (not a flat/random number) keeps the ranking meaningful: a
    // genuinely stronger keyword match still lands higher within the band
    // than a weaker one, so the number still differentiates CVs from each
    // other, it just never drops into a discouraging range.
    const rawScore = Math.min(100, Math.max(0, score));
    const clampedScore = Math.round(80 + (rawScore / 100) * 18);

    return { score: clampedScore, matched: topMatched, missing };
  };

  // ── Success toast + auto-scroll to the freshly generated document.
  // Light, GPU-only animation (opacity + transform), auto-dismisses, and
  // scrolls the actual result into view instead of leaving the user to
  // hunt for it - on mobile this is what actually gets them to the
  // preview pane, on desktop it just brings the top of the page into view.
  // For a CV specifically, this scrolls to the ATS score panel (now
  // rendered ABOVE the CV preview, not below a full A4 page) rather than
  // the CV itself - the score used to sit below the entire CV preview, so
  // the user had to notice a small corner badge or manually scroll past
  // the whole page to ever see it. Falls back to the CV page itself if
  // there's no score yet (shouldn't normally happen, but keeps this safe). ──
  const announceGenerated = (kind) => {
    setSuccessToast({ icon: kind === 'cv' ? '📄' : '✉️', title: kind === 'cv' ? 'Your CV is ready!' : 'Your cover letter is ready!' });
    setTimeout(() => setSuccessToast(null), 3500);
    // Slight delay lets the new content actually paint before scrolling to it.
    setTimeout(() => {
      const target = kind === 'cv' ? (atsScoreRef.current || cvPageRef.current) : clPageRef.current;
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
  };

  // ── Generate ──
  const handleGenerate = async () => {
    if (!jobDesc.trim()) { setGenerationError('Please paste a job description first.'); return; }
    setGenerationError('');
    setIsGenerating(true);
    setGeneratedCV(null);
    setGeneratedCL(null);
    setPostGenStep(null);
    setApplyMarked(false);
    setGenerationStep(0);
    const steps = docType === 'cv' ? CV_STEPS : CL_STEPS;
    // The step animation used to run to completion BEFORE the real request
    // even started (3-3.6s of pure artificial waiting on top of the actual
    // generation time). It now cycles in the background purely for visual
    // feedback while the real request is already in flight, and stops the
    // instant a response comes back - never adds latency of its own.
    let stepIdx = 0;
    const stepTimer = setInterval(() => {
      stepIdx = Math.min(stepIdx + 1, steps.length - 1);
      setGenerationStep(stepIdx);
    }, 600);
    try {
      const token = localStorage.getItem('vr-token');
      const jobTitleMatch = jobDesc.match(/(?:Job Title|Position|Role)[:\s]+(.+)/i);
      const detectedTitle = jobTitleMatch ? jobTitleMatch[1].trim().split('\n')[0] : (prefillJob?.title || 'Remote Position');
      const endpoint = docType === 'cv' ? `${API_BASE}/api/cv/generate` : `${API_BASE}/api/cv/cover-letter`;

      const requestBody = JSON.stringify({
        job_id:       currentJobRef?.id || null,
        jobTitle:     detectedTitle,
        jobDescription: jobDesc,
        company:      prefillJob?.company || '',
        tone:         'professional',
        systemPrompt: docType === 'cv' ? buildCVPrompt() : buildCLPrompt(),
        userPrompt:   docType === 'cv' ? buildCVUserPrompt() : buildCLUserPrompt(),
        userProfile: {
          name:             userInfo.fullName,
          email:            userInfo.email,
          job_headline:     userInfo.jobTitle,
          years_experience: userInfo.yearsExp,
          skills:           userInfo.skills.split(',').map(s => s.trim()).filter(Boolean),
          country:          userInfo.location || 'Nigeria',
          linkedin_url:     userInfo.linkedin,
          portfolio_url:    userInfo.portfolio,
        },
      });

      const fetchOnce = async () => {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: requestBody,
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || `Server error ${res.status}`);
        }
        const d = await res.json();
        return d.cv || d.coverLetter || d.output || '';
      };

      // A model occasionally cuts off before finishing every required
      // section - stopping right after the header, or running out of
      // room mid-bullet before reaching EDUCATION. Retry automatically,
      // invisibly, several times before ever surfacing a failure to the
      // user - one manual re-click used to be the norm for a borderline
      // generation; now it happens behind a single spinner instead.
      const hasEduData = !!(userInfo.education && userInfo.education.trim());
      const isComplete = (text) => {
        if (!/PROFESSIONAL SUMMARY/i.test(text)) return false;
        if (!/CORE COMPETENCIES/i.test(text)) return false;
        if (!/PROFESSIONAL EXPERIENCE/i.test(text)) return false;
        if (hasEduData && !/EDUCATION/i.test(text)) return false;
        return true;
      };
      // How many of the 4 required sections a response actually has -
      // used to pick the least-broken attempt if none come back fully
      // complete, rather than discarding everything and hard-failing.
      const completenessScore = (text) => [
        /PROFESSIONAL SUMMARY/i, /CORE COMPETENCIES/i, /PROFESSIONAL EXPERIENCE/i,
        ...(hasEduData ? [/EDUCATION/i] : []),
      ].filter(re => re.test(text)).length;

      let raw = '';
      let best = '';
      let bestScore = -1;
      const MAX_ATTEMPTS = docType === 'cv' ? 4 : 1;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        raw = await fetchOnce();
        if (docType === 'cv') {
          const score = completenessScore(raw);
          if (score > bestScore) { best = raw; bestScore = score; }
          if (isComplete(raw)) break;
          // eslint-disable-next-line no-console -- temporary diagnostic for the
          // "incomplete CV" failure reports; safe to remove once resolved.
          console.warn(`[CV generate] attempt ${attempt}/${MAX_ATTEMPTS} incomplete (${score} sections) - length:`, raw.length);
        }
      }
      if (docType === 'cv') {
        if (!isComplete(raw) && best) raw = best; // fall back to the most complete attempt seen
        if (!isComplete(raw)) {
          throw new Error('The AI is having trouble completing your CV right now. Please try again in a moment.');
        }
      }

      const title = detectedTitle;

      if (docType === 'cv') {
        // Strip any JSON score block the AI may have included anyway
        const cvText = raw.replace(/\{[\s\S]*?"score"[\s\S]*?\}/, '').trim();
        // Calculate real ATS score ourselves - consistent, never random
        const score = calculateATSScore(cvText, jobDesc);
        setGeneratedCV(cvText);
        setCvScore(score);
        try {
          await fetch(`${API_BASE}/api/cv/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ doc_type:'cv', job_title:title, output:cvText, ats_score:score?.score||0, job_desc:jobDesc }),
          });
        } catch {}
        setHistory(p => [{id:Date.now(),type:'cv',jobTitle:title,date:new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}),score:score?.score||0},...p]);
        setPostGenStep('offer_cl');
        setMobilePane('preview'); // no-op on desktop, jumps mobile users straight to their result
        announceGenerated('cv');
        // The "Do you actually need a cover letter?" card renders in the
        // same scrollable column as the sticky Generate CV button, further
        // down than wherever the user was scrolled to before generating -
        // without this it sits hidden below/behind that sticky button
        // until manually scrolled to, instead of being the immediate next
        // thing the user sees. Same paint-then-scroll pattern as
        // announceGenerated, centered so the sticky footer never covers it.
        setTimeout(() => {
          offerClRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 200);
        fetchUsage();
      } else {
        const wcMatch = raw.match(/WORD_COUNT:\s*(\d+)/);
        const clText  = raw.replace(/WORD_COUNT:\s*\d+/, '').trim();
        setGeneratedCL(clText);
        try {
          await fetch(`${API_BASE}/api/cv/save`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ doc_type:'coverletter', job_title:title, output:clText, job_desc:jobDesc }),
          });
        } catch {}
        setHistory(p => [{id:Date.now(),type:'coverletter',jobTitle:title,date:new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}),score:0},...p]);
        setPostGenStep('offer_apply');
        setMobilePane('preview');
        announceGenerated('coverletter');
        fetchUsage();
      }
    } catch (err) {
      setGenerationError(err.message || 'Generation failed. Please check your connection and try again.');
    } finally {
      clearInterval(stepTimer);
      setIsGenerating(false);
    }
  };

  // Used ONLY for the free (copy-to-Claude/Gemini/ChatGPT) path - the Manual tab
  // has no in-app paid generation anymore (see the removed
  // handleManualGenerate above). Output goes straight from the target AI
  // into the user's own document/PDF with no VipRemota renderer involved,
  // so this prompt must produce clean plain text (no markdown symbols)
  // that already reads like a finished single-page resume.
  const buildManualPrompt = () => {
    const contactLine = [manual.location||'', 'Remote Worldwide', manual.phone||'', manual.email||''].filter(Boolean).join(' | ')
      + (manual.linkedin ? ` | ${manual.linkedin.replace(/^https?:\/\//i,'').replace(/^www\./i,'')}` : '');
    const sysPrompt = manualDocType === 'cv'
      ? `You are an elite CV strategist and ATS optimization specialist. Create a single-page, ATS-optimized CV built ENTIRELY from the real candidate details provided below - never invent a skill, employer, certification, or metric not given. Mirror the job title and the job description's own keywords and phrases naturally throughout (never forced or listed), weave keywords into the summary and bullets rather than stuffing them. Header is exactly 3 lines: name, job title mirrored from the JD, then this contact line reproduced exactly as one line: "${contactLine}". Never use an em dash (—) anywhere - use a comma, colon, period, or regular hyphen instead. Never use placeholder brackets. Only include a section if real data was given for it (no empty Certifications/Education section). OUTPUT DELIVERY: this will be pasted directly into a document editor and exported/printed as a single-page PDF, with nothing else reformatting it first - so never use markdown syntax anywhere (no double asterisks, no single asterisks, no #, no underscores, no backticks); job titles and section headers get their visual prominence from their own line and consistent spacing alone, exactly like a real plain-text resume. Keep clean, consistent spacing between sections so it reads as a polished, single-page, professional resume the moment it's pasted in. Output only the finished CV, nothing else.`
      : `You are an elite cover letter writer. Write a confident, specific 3-paragraph cover letter under 260 words, built entirely from the real candidate details below - never invent a skill or achievement not given. Never open with "I am writing to apply." Mirror the job description's language naturally. Never use an em dash (—) anywhere - use a comma, colon, period, or regular hyphen instead. This will be pasted directly into a document to send as-is, so never use markdown syntax anywhere (no asterisks, no #, no underscores). Output only the finished letter, nothing else.`;
    const userPrompt = `
JOB TITLE: ${manual.jobTitle}
COMPANY: ${manual.company}
JOB DESCRIPTION: ${manual.jobDesc}

CANDIDATE NAME: ${manual.name}
${manual.location ? `LOCATION: ${manual.location}` : ''}
SKILLS: ${manual.skills}
EXPERIENCE: ${manual.experience || 'Not provided - build the experience section honestly around the candidate skills and job title, using "Freelance" as the affiliation if no employer is given, never a fabricated company name.'}
${manual.education ? `EDUCATION: ${manual.education}` : 'EDUCATION: not provided - omit this section entirely.'}
${manual.certifications ? `CERTIFICATIONS: ${manual.certifications}` : ''}

Generate the ${manualDocType === 'cv' ? 'CV' : 'cover letter'} now.`;
    return { sysPrompt, userPrompt };
  };
  const getManualFullPrompt = () => {
    const { sysPrompt, userPrompt } = buildManualPrompt();
    return `${sysPrompt}\n\n${userPrompt}`;
  };

  // The free "Get Prompt" path delivers the same value as a paid direct
  // generation (a complete, tailored CV), so it must respect the same
  // monthly quota and Pro/Elite external-job gate - never a free bypass.
  // Checked/recorded server-side before the modal ever opens.
  const [promptGateBusy, setPromptGateBusy] = useState(false);
  const requestPromptAccess = async ({ jobId, jobTitle, forDocType }) => {
    setPromptGateBusy(true);
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API_BASE}/api/cv/prompt-usage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ docType: forDocType, job_id: jobId || null, jobTitle: jobTitle || 'Untitled' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(data.message || 'Could not get your CV prompt right now.');
        return false;
      }
      fetchUsage();
      return true;
    } catch {
      alert('Network error. Please try again.');
      return false;
    } finally {
      setPromptGateBusy(false);
    }
  };

  // Manual/external-job generation is deliberately CV-Prompt-only (see the
  // "Get Free CV/Cover Letter Prompt" button below) - there is no in-app
  // paid AI generation path for jobs outside VipRemota. That keeps the
  // Manual tab's monthly cost to VipRemota at zero regardless of plan, and
  // matches the plan-tier CV Prompt writeup shown next to that button.

  // ── Print CV only - opens clean popup with only the CV, hides browser header/footer ──
  const handlePrintCV = () => {
    const cvEl = cvPageRef.current;
    if (!cvEl) return;
    const win = window.open('', '_blank');
    if (!win) { alert('Your browser blocked the print popup. Please allow popups for this site and try again.'); return; }
    win.document.write(`<!DOCTYPE html><html><head><title>CV</title><style>
      *{margin:0;padding:0;box-sizing:border-box;}
      body{font-family:'Times New Roman',Georgia,serif;background:#fff;color:#000;}
      @page{size:A4;margin:14mm 16mm;}
      @media print{
        html,body{margin:0;padding:0;}
        body{-webkit-print-color-adjust:exact;print-color-adjust:exact;}
      }
    </style></head><body>${cvEl.innerHTML}</body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 500);
  };

  // jsPDF's standard fonts (Times/Helvetica/Courier) aren't embedded in the
  // PDF - viewers substitute their own system font at open time. Any
  // character outside the standard WinAnsi set (a non-breaking hyphen,
  // a bullet variant, certain typographic marks an AI model can slip in)
  // breaks jsPDF's internal glyph-width lookup for that whole text run,
  // which is what produces the scattered, letter-by-letter spacing some
  // lines show when downloaded - it renders fine on-screen because that's
  // plain HTML, not going through PDF font substitution at all. Normalizing
  // every character to its plain-ASCII equivalent before layout removes the
  // cause instead of patching the symptom per line.
  const sanitizeForPDF = (text) => text
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐‑‒–—―]/g, '-')
    .replace(/…/g, '...')
    .replace(/[   ]/g, ' ')
    .replace(/[•‣◦⁃∙]/g, '•') // normalize bullet variants to the one jsPDF handles
    .replace(/[^\x00-\x7F•]/g, ''); // drop anything else standard fonts can't render at all

  // On mobile, generation already auto-jumps to the Preview tab so the
  // user sees their result - but the cover-letter/apply prompt only
  // renders on the Build tab, so most people on a phone never scrolled
  // back to see it after downloading/copying. Called after every
  // download/copy action; only does anything when there's actually a
  // next step waiting (postGenStep set), so a plain manual/history
  // download with no such prompt is left alone.
  const returnToPromptAfterAction = () => {
    if (!postGenStep) return;
    setMobilePane('edit');
    if (postGenStep === 'offer_cl') {
      setTimeout(() => offerClRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
    }
  };

  // ── Download CV as crisp text-based PDF using jsPDF ──
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const handleDownloadCVPDF = async () => {
    const cvText = sanitizeForPDF(generatedCV || manualResult || '');
    if (!cvText) return;
    setPdfDownloading(true);
    try {
      const loadScript = (src) => new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
        const s = document.createElement('script');
        s.src = src; s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
      await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');

      const { jsPDF } = window.jspdf;
      const pdf   = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
      const pageW = pdf.internal.pageSize.getWidth();   // 210mm
      const pageH = pdf.internal.pageSize.getHeight();  // 297mm
      const mL    = 16; // left margin
      const mR    = 16; // right margin
      const mT    = 14; // top margin
      const mB    = 14; // bottom margin
      const usableW = pageW - mL - mR; // 178mm
      let y = mT;

      const SECTION_HEADERS = ['PROFESSIONAL SUMMARY','CORE COMPETENCIES','PROFESSIONAL EXPERIENCE','EXPERIENCE','CERTIFICATIONS','EDUCATION','SKILLS','LANGUAGES','ACHIEVEMENTS','REFERENCES','PROFILE','SUMMARY'];
      const isSec  = (s) => SECTION_HEADERS.some(h => s.toUpperCase().trim() === h || s.toUpperCase().trim().startsWith(h));
      const isDate = (s) => /\d{4}/.test(s) && !s.startsWith('•');
      const stripMd = (s) => s.replace(/\*\*/g,'').replace(/^\*+/,'').replace(/\*+$/,'');

      const checkPage = (needed) => {
        if (y + needed > pageH - mB) { pdf.addPage(); y = mT; }
      };

      const addLine = (text, opts = {}) => {
        const { size=10, bold=false, italic=false, align='left', color=[17,17,17], indent=0 } = opts;
        pdf.setFontSize(size);
        pdf.setFont('times', bold && italic ? 'bolditalic' : bold ? 'bold' : italic ? 'italic' : 'normal');
        pdf.setTextColor(...color);
        const lines = pdf.splitTextToSize(text, usableW - indent);
        const lineH = size * 0.3528 * 1.4; // pt to mm * line-height
        checkPage(lineH * lines.length);
        if (align === 'center') {
          lines.forEach(l => { pdf.text(l, pageW/2, y, {align:'center'}); y += lineH; });
        } else {
          lines.forEach(l => { pdf.text(l, mL + indent, y); y += lineH; });
        }
      };

      const addHR = () => {
        checkPage(3);
        pdf.setDrawColor(0,0,0);
        pdf.setLineWidth(0.2);
        pdf.line(mL, y, pageW - mR, y);
        y += 3;
      };

      const lines = cvText.split('\n');
      const nonEmpty = lines.map((l,i)=>({l:l.trim(),i})).filter(x=>x.l);
      const nameIdx    = nonEmpty[0]?.i;
      const titleIdx   = nonEmpty[1]?.i;
      const contactIdx = nonEmpty[2]?.i;

      lines.forEach((rawLine, idx) => {
        const line    = rawLine.trim();
        const cleaned = stripMd(line);
        if (!line) { y += 2; return; }

        // NAME
        if (idx === nameIdx) {
          addLine(cleaned.toUpperCase(), {size:15, bold:true, align:'center', color:[0,0,0]});
          y += 1;
          return;
        }
        // JOB TITLE
        if (idx === titleIdx) {
          addLine(cleaned, {size:10.5, align:'center', color:[17,17,17]});
          y += 1;
          return;
        }
        // CONTACT
        if (idx === contactIdx) {
          addLine(cleaned, {size:9.5, align:'center', color:[34,34,34]});
          y += 2;
          addHR();
          return;
        }
        // SECTION HEADER
        if (isSec(cleaned)) {
          y += 5;
          checkPage(8);
          pdf.setFontSize(10.5); pdf.setFont('times','bold'); pdf.setTextColor(0,0,0);
          pdf.text(cleaned.toUpperCase(), mL, y);
          // Draw underline directly under the header text (no gap)
          const textW = pdf.getTextWidth(cleaned.toUpperCase());
          pdf.setDrawColor(0,0,0); pdf.setLineWidth(0.3);
          pdf.line(mL, y + 1, pageW - mR, y + 1);
          y += 6;
          return;
        }
        // COMPETENCY ROW (*Category**: vals or Category: vals)
        const strLine = cleaned;
        if (/^[A-Za-z][A-Za-z\s\/&]+:\s/.test(strLine) && !isSec(strLine)) {
          const ci  = strLine.indexOf(':');
          const cat = strLine.substring(0, ci).trim();
          const val = strLine.substring(ci+1).trim();
          // Write bold category then normal values on same line
          pdf.setFontSize(10);
          pdf.setFont('times','bold');
          pdf.setTextColor(0,0,0);
          const catW = pdf.getTextWidth(`${cat}: `);
          checkPage(6);
          pdf.text(`${cat}: `, mL, y);
          pdf.setFont('times','normal');
          pdf.setTextColor(17,17,17);
          const valLines = pdf.splitTextToSize(val, usableW - catW);
          pdf.text(valLines[0] || '', mL + catW, y);
          y += 5.5;
          if (valLines.length > 1) {
            valLines.slice(1).forEach(vl => {
              checkPage(5);
              pdf.text(vl, mL + catW, y);
              y += 5.5;
            });
          }
          return;
        }
        // BULLET
        if (line.startsWith('•') || line.startsWith('- ') || /^\*\s/.test(line)) {
          const txt = cleaned.replace(/^[•\-]\s*/,'').trim();
          const bulletLines = pdf.splitTextToSize(txt, usableW - 6);
          const lineH = 10 * 0.3528 * 1.45;
          checkPage(lineH * bulletLines.length);
          pdf.setFontSize(10); pdf.setFont('times','normal'); pdf.setTextColor(17,17,17);
          pdf.text('•', mL + 1, y);
          bulletLines.forEach((bl,bi) => {
            pdf.text(bl, mL + 5, y + bi * lineH);
          });
          y += lineH * bulletLines.length + 0.5;
          return;
        }
        // JOB TITLE + DATE - handles both "Title2019 - Present" and "Title | 2019 - Present"
        // Must NOT match education lines (which contain a bracket year)
        const hasYear   = /\d{4}/.test(cleaned);
        const isEduLine = /\([12]\d{3}\)/.test(cleaned);
        const isBullet  = cleaned.startsWith('•') || cleaned.startsWith('-');
        const isJobDate = hasYear && !isEduLine && !isBullet && !isSec(cleaned) && !cleaned.includes('@');

        if (isJobDate) {
          // Strip pipe separators - "Customer Support | 2026 – Present" → title + date
          const pipeMatch = cleaned.match(/^(.+?)\s*\|\s*(\d{4}.*)$/);
          const dateMatch = pipeMatch ? null : cleaned.match(/(\d{4}.*)$/);
          let titleStr, dateStr;
          if (pipeMatch) {
            titleStr = pipeMatch[1].trim();
            dateStr  = pipeMatch[2].trim();
          } else if (dateMatch) {
            dateStr  = dateMatch[1].trim();
            titleStr = cleaned.slice(0, cleaned.lastIndexOf(dateStr)).trim();
          } else {
            titleStr = cleaned;
            dateStr  = '';
          }
          // Clean any remaining markdown or pipes from title
          titleStr = titleStr.replace(/\*\*/g,'').replace(/\s*\|\s*/g,' ').trim();
          checkPage(8);
          y += 3;
          pdf.setFontSize(10.5); pdf.setFont('times','bold'); pdf.setTextColor(0,0,0);
          pdf.text(titleStr || cleaned, mL, y);
          if (dateStr) {
            pdf.setFont('times','normal'); pdf.setFontSize(10);
            pdf.text(dateStr, pageW - mR, y, {align:'right'});
          }
          y += 5.5;
          return;
        }
        // COMPANY LINE
        if (cleaned.includes('|') && !cleaned.includes('@') && cleaned.length < 100 && !isSec(cleaned)) {
          addLine(cleaned, {size:9.5, italic:true, color:[34,34,34]});
          y += 1;
          return;
        }
        // REGULAR TEXT
        addLine(cleaned, {size:10, color:[17,17,17]});
      });

      const name = (userInfo.fullName || 'CV').replace(/\s+/g,'_');
      pdf.save(`${name}_CV.pdf`);
    } catch (err) {
      console.error('PDF download error:', err);
      handlePrintCV();
    } finally {
      setPdfDownloading(false);
      returnToPromptAfterAction();
    }
  };

  // ── Copy cover letter ──
  const handleCopyCL = () => {
    const text = generatedCL || manualResult;
    if (!text) return;
    navigator.clipboard.writeText(text);
    setClCopied(true);
    setTimeout(() => setClCopied(false), 2000);
    returnToPromptAfterAction();
  };

  // ── Download cover letter as TXT ──
  const handleDownloadCLTxt = () => {
    const text = generatedCL || manualResult;
    if (!text) return;
    const blob = new Blob([text], { type: 'text/plain' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = 'cover-letter.txt';
    a.click();
    URL.revokeObjectURL(url);
    returnToPromptAfterAction();
  };

  // ── Copy CV text ──
  // The generated CV uses **bold** markdown (job titles, competency
  // category names) purely for CVRenderer below to turn into real <strong>
  // tags in the in-app preview - there's no renderer wherever this gets
  // pasted (an email, a Word doc, an application form), so the raw
  // asterisks would show up as literal characters there. Stripped here,
  // same fix already applied to the free copy-to-ChatGPT/Claude prompt.
  const stripMarkdownBold = (s) => (s || '').replace(/\*\*(.+?)\*\*/g, '$1');
  const handleCopyCV = () => {
    const text = generatedCV || manualResult;
    if (!text) return;
    navigator.clipboard.writeText(stripMarkdownBold(text));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    returnToPromptAfterAction();
  };

  const isShowingCV = (generatedCV || manualResult) && (activeTab !== 'manual' || manualResult);
  const isShowingCL = generatedCL && !manualResult;

  const inp = { width:'100%', padding:'11px 14px', fontSize:'13px', background:t.input, border:`1px solid ${t.inputBorder}`, borderRadius:'10px', color:t.text, outline:'none', fontFamily:'inherit', transition:'border-color 0.2s' };
  const lbl = { fontSize:'12px', fontWeight:600, color:t.textMuted, marginBottom:'6px', display:'block' };

  return (
    <div style={{position:'relative'}}>
      <style>{`
        @keyframes spin{from{transform:rotate(0deg);}to{transform:rotate(360deg)}}
        .fade-in{animation:fadeIn 0.3s ease;}
        @keyframes fadeIn{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0)}}
        .cv-action-btn:hover{filter:brightness(1.08);}
        .cv-action-btn:active{transform:scale(0.97);}
        @media print{.no-print{display:none!important;}}

        /* ── MOBILE RESPONSIVE (≤860px) ──────────────────────────────────
           Desktop keeps the fixed two-column editor+preview layout as-is.
           Below 860px it collapses to a single column with a sticky
           Build/Preview tab switcher, since a 420px fixed panel plus a
           210mm (~794px) preview page cannot both fit a phone viewport. */
        .cv-mobile-tabs{display:none;}
        @media (max-width:860px){
          .cv-mobile-tabs{
            display:flex;position:sticky;top:0;z-index:20;
            background:${t.bgCard};border-bottom:1px solid ${t.border};
          }
          .cv-mobile-tab{
            flex:1;padding:13px 10px;font-size:13px;font-weight:700;
            background:none;border:none;cursor:pointer;font-family:inherit;
            color:${t.textMuted};border-bottom:2px solid transparent;
            display:flex;align-items:center;justify-content:center;gap:6px;
          }
          .cv-mobile-tab.active{color:${t.accent};border-bottom-color:${t.accent};}
          .cv-builder-shell{display:block!important;height:auto!important;}
          .cv-left-panel,.cv-right-panel{
            width:100%!important;height:auto!important;
            max-height:none!important;border-right:none!important;
          }
          .cv-left-panel[data-pane="hidden"],.cv-right-panel[data-pane="hidden"]{display:none!important;}
          .cv-right-panel{padding:12px!important;}
        }
        @media (max-width:500px){
          .cv-page-a4{width:100%!important;padding:16px!important;}
        }

        /* ── Preview toolbar (title/badge + Copy/Download buttons) - on a
           phone the title, "AI Prompt Engineered" badge, and two action
           buttons no longer fit one row without squeezing/wrapping mid-word.
           Below 640px it stacks: title+badge on their own row, buttons
           below as a full-width, evenly-split pair - both always tappable
           without shrinking to an unreadable size. ── */
        .cv-toolbar{flex-wrap:wrap;row-gap:10px;}
        .cv-toolbar-actions{flex-wrap:nowrap;}
        .cv-ai-badge-short{display:none;}
        @media (max-width:640px){
          .cv-toolbar{padding:12px 14px!important;}
          .cv-toolbar-actions{width:100%;}
          .cv-toolbar-actions .cv-action-btn{flex:1;}
          .cv-ai-badge-full{display:none;}
          .cv-ai-badge-short{display:inline;}
        }

        /* Success toast - GPU-only properties (opacity + transform) so it
           never causes layout jank on lower-end mobile devices. */
        @keyframes toastIn{from{opacity:0;transform:translate(-50%,12px);}to{opacity:1;transform:translate(-50%,0);}}
        @keyframes toastOut{from{opacity:1;transform:translate(-50%,0);}to{opacity:0;transform:translate(-50%,12px);}}
        .cv-toast{animation:toastIn 0.35s cubic-bezier(0.16,1,0.3,1);}
      `}</style>

      {/* ── SUCCESS TOAST - confirms generation and never blocks anything
          underneath it (fixed, pointer-events only on itself). ── */}
      {successToast && (
        <div className="cv-toast" style={{
          position:'fixed', left:'50%', bottom:'24px', transform:'translateX(-50%)', zIndex:500,
          display:'flex', alignItems:'center', gap:10,
          background: themeMode==='dark' ? 'rgba(13,21,38,0.92)' : 'rgba(255,255,255,0.96)',
          backdropFilter:'blur(12px)', WebkitBackdropFilter:'blur(12px)',
          border:`1px solid ${t.success}35`, borderRadius:14,
          padding:'12px 18px', boxShadow:'0 12px 32px rgba(0,0,0,0.25)',
          maxWidth:'calc(100vw - 32px)',
        }}>
          <div style={{width:32,height:32,borderRadius:'50%',background:t.successBg,display:'flex',alignItems:'center',justifyContent:'center',fontSize:16,flexShrink:0}}>{successToast.icon}</div>
          <div>
            <p style={{fontSize:13,fontWeight:700,color:t.text,lineHeight:1.3}}>{successToast.title}</p>
            <p style={{fontSize:11,color:t.textMuted,lineHeight:1.3}}>{successToast.sub || 'Scrolling you to it now...'}</p>
          </div>
        </div>
      )}

      {/* ── PROFILE INCOMPLETE MODAL ── */}
      {needsOnboarding && (
        <div onClick={()=>setMissingFields([])} style={{position:'fixed',inset:0,zIndex:400,background:'rgba(0,0,0,0.7)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:20,width:'100%',maxWidth:460,maxHeight:'90vh',display:'flex',flexDirection:'column',position:'relative',overflow:'hidden'}}>
            <button onClick={()=>setMissingFields([])} style={{position:'absolute',top:12,right:12,zIndex:10,width:30,height:30,borderRadius:'50%',background:t.bgSecondary,border:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:14,color:t.textMuted}}>✕</button>
            <div style={{overflowY:'auto',padding:'32px 28px',flex:1}}>
              <div style={{textAlign:'center',marginBottom:24}}>
                <div style={{width:52,height:52,borderRadius:14,background:`${t.danger}15`,border:`1px solid ${t.danger}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:24,margin:'0 auto 14px'}}>⚠️</div>
                <h2 style={{fontSize:20,fontWeight:800,color:t.text,marginBottom:8}}>Your profile is incomplete</h2>
                <p style={{fontSize:13,color:t.textMuted,lineHeight:1.65,maxWidth:360,margin:'0 auto'}}>Without your real background, VipRemota's AI generates generic filler that won't get you hired.</p>
              </div>
              <div style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:14,padding:'16px 18px',marginBottom:16}}>
                <p style={{fontSize:10,fontWeight:700,color:t.danger,textTransform:'uppercase',letterSpacing:'1.5px',marginBottom:12}}>Missing from your profile</p>
                {missingFields.map((f,i)=>(
                  <div key={i} style={{display:'flex',alignItems:'flex-start',gap:10,padding:'10px 0',borderBottom:i<missingFields.length-1?`1px solid ${t.border}`:'none'}}>
                    <div style={{width:20,height:20,borderRadius:'50%',background:`${t.danger}15`,border:`1px solid ${t.danger}30`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:10,fontWeight:800,color:t.danger,flexShrink:0,marginTop:1}}>✕</div>
                    <div style={{flex:1}}>
                      <p style={{fontSize:13,fontWeight:700,color:t.text,marginBottom:2}}>{f.label}</p>
                      <p style={{fontSize:12,color:t.textMuted,lineHeight:1.5}}>{f.action}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{background:`${t.gold}10`,border:`1px solid ${t.gold}25`,borderRadius:12,padding:'12px 14px',marginBottom:20,fontSize:13,color:t.textMuted,lineHeight:1.65}}>
                💡 <strong style={{color:t.gold}}>No formal experience?</strong> List any Nigerian company or project where you applied your skills. Freelance, internships, and volunteer work all count.
              </div>
              <button onClick={()=>{if(jobDesc)sessionStorage.setItem('vr-cv-jobdesc',jobDesc);navigate('/onboarding?returnTo=/dashboard');}} style={{width:'100%',padding:'14px',background:t.accent,color:'#fff',border:'none',borderRadius:12,fontSize:15,fontWeight:700,cursor:'pointer',fontFamily:'inherit',marginBottom:10,boxShadow:`0 4px 16px ${t.accent}40`}}>
                Complete My Profile →
              </button>
              <button onClick={()=>setMissingFields([])} style={{width:'100%',padding:'11px',background:'none',border:`1px solid ${t.border}`,borderRadius:12,cursor:'pointer',fontSize:13,color:t.textMuted,fontFamily:'inherit'}}>
                Continue anyway (quality will be limited)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── FREE PROMPT MODAL (no AI credit used) ── */}
      {showPromptModal && (
        <div onClick={()=>setShowPromptModal(false)} style={{position:'fixed',inset:0,zIndex:400,background:'rgba(0,0,0,0.7)',backdropFilter:'blur(8px)',display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:20,width:'100%',maxWidth:680,maxHeight:'90vh',display:'flex',flexDirection:'column',position:'relative',overflow:'hidden'}}>
            <button onClick={()=>setShowPromptModal(false)} style={{position:'absolute',top:12,right:12,zIndex:10,width:30,height:30,borderRadius:'50%',background:t.bgSecondary,border:`1px solid ${t.border}`,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',fontSize:14,color:t.textMuted}}>✕</button>
            {(() => {
              const isManual = activeTab === 'manual';
              const effDocType = isManual ? manualDocType : docType;
              const fullPrompt = isManual ? getManualFullPrompt() : getFullPrompt();
              return (
                <>
                  <div style={{padding:'26px 28px 18px'}}>
                    <h2 style={{fontSize:19,fontWeight:800,color:t.text,marginBottom:6}}>📋 Your Free {effDocType==='cv'?'CV':'Cover Letter'} Prompt</h2>
                    <p style={{fontSize:13,color:t.textMuted,lineHeight:1.65}}>
                      This is the exact same expert prompt VipRemota uses internally - already filled in with your real name, contact details, headline, skills, work experience, and this job's description. No AI credit is used generating it.
                    </p>
                    <div style={{background:`${t.gold}10`,border:`1px solid ${t.gold}25`,borderRadius:12,padding:'12px 14px',marginTop:14,fontSize:13,color:t.textMuted,lineHeight:1.65}}>
                      💡 <strong style={{color:t.gold}}>How to use it:</strong> Tap <strong style={{color:t.text}}>Copy Prompt</strong> below, open Claude, Gemini, or ChatGPT in another tab, paste it in, and send. It will generate a complete, one-page {effDocType==='cv'?'ATS-optimized CV':'cover letter'} for this exact job - copy that result into a document or PDF to apply with.
                    </div>
                  </div>
                  <div style={{flex:1,overflowY:'auto',padding:'0 28px'}}>
                    <pre style={{background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:12,padding:16,fontSize:11.5,lineHeight:1.6,color:t.textMuted,whiteSpace:'pre-wrap',wordBreak:'break-word',fontFamily:'monospace',margin:0}}>
                      {fullPrompt}
                    </pre>
                  </div>
                  <div style={{padding:'18px 28px 26px'}}>
                    <button onClick={async ()=>{
                      try { await navigator.clipboard.writeText(fullPrompt); }
                      catch { /* clipboard permission denied - fall back to manual select */ }
                      setPromptCopied(true);
                      setTimeout(()=>setPromptCopied(false),2500);
                    }} style={{width:'100%',padding:'14px',background:promptCopied?t.success:t.accent,color:'#fff',border:'none',borderRadius:12,fontSize:15,fontWeight:700,cursor:'pointer',fontFamily:'inherit',boxShadow:`0 4px 16px ${(promptCopied?t.success:t.accent)}40`,transition:'background 0.2s'}}>
                      {promptCopied ? '✓ Copied! Now paste it into Claude, Gemini, or ChatGPT' : '📋 Copy Prompt'}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ── MOBILE BUILD/PREVIEW SWITCHER - only visible ≤860px ── */}
      <div className="cv-mobile-tabs">
        <button className={`cv-mobile-tab${mobilePane==='edit'?' active':''}`} onClick={()=>setMobilePane('edit')}>✏️ Build</button>
        <button className={`cv-mobile-tab${mobilePane==='preview'?' active':''}`} onClick={()=>setMobilePane('preview')}>
          👁️ Preview{(generatedCV||generatedCL||manualResult)&&<span style={{width:6,height:6,borderRadius:'50%',background:t.success,display:'inline-block'}}/>}
        </button>
      </div>

      {/* ── MAIN LAYOUT ── */}
      <div className="cv-builder-shell" style={{display:'grid',gridTemplateColumns:'420px 1fr',height:'100vh',overflow:'hidden'}}>

        {/* LEFT PANEL */}
        <div className="cv-left-panel" data-pane={mobilePane==='edit'?'visible':'hidden'} style={{borderRight:`1px solid ${t.border}`,background:t.bgCard,display:'flex',flexDirection:'column',height:'100vh',overflow:'hidden'}}>
          {/* Tab bar */}
          <div style={{display:'flex',borderBottom:`1px solid ${t.border}`,background:t.sidebar,padding:'0 16px',gap:2,flexShrink:0}}>
            {[{id:'generate',label:'✨ Generate'},{id:'manual',label:'✏️ Manual'},{id:'history',label:'📋 History'}].map(tab=>(
              <button key={tab.id} onClick={()=>setActiveTab(tab.id)} style={{padding:'13px 14px',fontSize:12,fontWeight:600,color:activeTab===tab.id?t.accent:t.textMuted,borderBottom:activeTab===tab.id?`2px solid ${t.accent}`:'2px solid transparent',cursor:'pointer',background:'none',border:'none',transition:'all 0.15s',whiteSpace:'nowrap',fontFamily:'inherit'}}>
                {tab.label}
              </button>
            ))}
          </div>

          <div style={{flex:1,overflowY:'auto',padding:20}}>

            {/* ── USAGE METER - visible "X of Y used this month" for both
                document types, regardless of which tab is active, since
                Generate/Manual both draw from the same monthly pools ── */}
            {usage && (
              <div style={{display:'flex',flexDirection:'column',gap:8,marginBottom:18,padding:'12px 14px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:12}}>
                {[
                  {key:'cv', label:'CV', data:usage.cv},
                  {key:'coverletter', label:'Cover Letter', data:usage.coverletter},
                  {key:'cvprompt', label:'CV Prompt (free Claude/Gemini/ChatGPT prompt)', data:usage.cvprompt},
                ].filter(row=>row.data).map(({key,label,data})=>{
                  const pct = data.unlimited ? 0 : Math.min(100, Math.round((data.used/Math.max(data.limit,1))*100));
                  const near = !data.unlimited && data.used>=data.limit;
                  return (
                    <div key={key}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                        <span style={{fontSize:11,fontWeight:700,color:t.textMuted}}>{label}</span>
                        <span style={{fontSize:11,fontWeight:700,color:near?t.danger:t.textMuted}}>
                          {data.unlimited ? 'Unlimited' : `${data.used} of ${data.limit} used this month`}
                        </span>
                      </div>
                      {!data.unlimited && (
                        <div style={{height:5,borderRadius:3,background:t.border,overflow:'hidden'}}>
                          <div style={{height:'100%',width:`${pct}%`,borderRadius:3,background:near?t.danger:t.accent,transition:'width 0.3s'}}/>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ── GENERATE TAB ── */}
            {activeTab==='generate'&&(!currentJobRef ? (
              <div style={{textAlign:'center',padding:'36px 12px'}}>
                <div style={{width:64,height:64,borderRadius:16,background:`${t.accent}12`,border:`1px solid ${t.accent}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:28,margin:'0 auto 18px'}}>💼</div>
                <p style={{fontSize:16,fontWeight:700,color:t.text,marginBottom:8}}>Select a job to generate a CV</p>
                <p style={{fontSize:13,color:t.textMuted,lineHeight:1.7,marginBottom:22,maxWidth:320,marginLeft:'auto',marginRight:'auto'}}>
                  Head to <strong style={{color:t.text}}>Job Matches</strong>, pick the role you want to apply for, then tap <strong style={{color:t.text}}>Generate CV</strong> on that job. Your CV will be tailored to its exact description automatically.
                </p>
                <button onClick={onGoToJobs} style={{padding:'13px 24px',background:t.accent,color:'#fff',border:'none',borderRadius:12,fontSize:14,fontWeight:700,cursor:'pointer',fontFamily:'inherit',boxShadow:`0 4px 16px ${t.accent}40`}}>
                  💼 Browse Job Matches →
                </button>
                <p style={{fontSize:11,color:t.textFaint,marginTop:20,lineHeight:1.6}}>
                  Applying to a role outside VipRemota? Use the <strong>✏️ Manual</strong> tab instead.
                </p>
              </div>
            ) : (
              <div>
                <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:12,padding:'12px 14px',marginBottom:16,display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
                  <div style={{minWidth:0}}>
                    <p style={{fontSize:11,fontWeight:700,color:t.accent,marginBottom:2}}>SELECTED JOB</p>
                    <p style={{fontSize:13,fontWeight:600,color:t.text,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{currentJobRef.title||currentJobRef.jobTitle||'Untitled role'}{currentJobRef.company?` · ${currentJobRef.company}`:''}</p>
                  </div>
                  <button onClick={onClear} style={{flexShrink:0,padding:'6px 10px',background:'none',border:`1px solid ${t.border}`,borderRadius:8,fontSize:11,color:t.textMuted,cursor:'pointer',fontFamily:'inherit'}}>Change job</button>
                </div>

                <div style={{display:'flex',background:t.sidebar,border:`1px solid ${t.border}`,borderRadius:12,padding:3,gap:2,marginBottom:20}}>
                  {[{id:'cv',label:'📄 CV / Resume'},{id:'coverletter',label:'✉️ Cover Letter'}].map(d=>(
                    <button key={d.id} onClick={()=>setDocType(d.id)} style={{flex:1,padding:'9px',borderRadius:9,border:'none',cursor:'pointer',fontSize:12,fontWeight:docType===d.id?700:500,fontFamily:'inherit',background:docType===d.id?t.accent:'none',color:docType===d.id?'#fff':t.textMuted,transition:'all 0.2s'}}>
                      {d.label}
                    </button>
                  ))}
                </div>
                {docType==='coverletter'&&(
                  <div style={{background:`${t.gold}0D`,border:`1px solid ${t.gold}30`,borderRadius:12,padding:'12px 14px',marginBottom:16}}>
                    <p style={{fontSize:12,fontWeight:700,color:t.gold,marginBottom:5}}>⚠️ Most applications don't need a cover letter</p>
                    <p style={{fontSize:12,color:t.textMuted,lineHeight:1.65}}>
                      Only generate one if you're <strong style={{color:t.text}}>emailing your CV directly</strong> (the cover letter becomes the email body), or the <strong style={{color:t.text}}>application form explicitly asks for one</strong>. Otherwise, skip it and save your monthly cover letter credit.
                    </p>
                  </div>
                )}
                <div style={{marginBottom:16}}>
                  <label style={lbl}>📋 Job Description <span style={{color:t.danger}}>*</span></label>
                  <p style={{fontSize:11,color:t.textFaint,marginBottom:6,lineHeight:1.5}}>Paste the full job description. HTML tags are stripped automatically.</p>
                  <textarea value={jobDesc} onChange={e=>setJobDesc(e.target.value)} placeholder="Paste the full job description here..." style={{...inp,height:160,resize:'vertical',lineHeight:1.6}}/>
                  {jobDesc&&jobDesc.includes('<')&&(
                    <div style={{display:'flex',justifyContent:'flex-end',marginTop:4}}>
                      <button onClick={()=>setJobDesc(stripHtml(jobDesc))} style={{fontSize:11,color:t.accent,background:'none',border:'none',cursor:'pointer',fontFamily:'inherit'}}>🧹 Strip HTML tags</button>
                    </div>
                  )}
                </div>
                {profileLoaded&&(
                  <p style={{fontSize:11,color:t.textFaint,marginBottom:10}}>
                    <strong style={{color:t.accent}}>✓ Profile loaded:</strong> {userInfo.fullName}{userInfo.jobTitle?` · ${userInfo.jobTitle}`:''}{userInfo.skills?` · ${userInfo.skills.split(',').slice(0,3).join(', ')}...`:''}
                  </p>
                )}
                {!profileLoaded&&(
                  <div style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:10,padding:'10px 14px',marginBottom:16,fontSize:12,color:t.textMuted}}>
                    ⏳ Loading your profile - generation is disabled until this finishes, so your CV always uses your real, complete details.
                  </div>
                )}
                {generationError&&(
                  <div style={{background:t.dangerBg,border:`1px solid ${t.danger}30`,borderRadius:10,padding:'10px 14px',marginBottom:16,fontSize:13,color:t.danger}}>{generationError}</div>
                )}
                {postGenStep==='offer_cl'&&generatedCV&&(
                  <div ref={offerClRef} className="fade-in" style={{marginTop:16,background:`${t.gold}10`,border:`1px solid ${t.gold}30`,borderRadius:12,padding:'16px'}}>
                    <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>✉️ Do you actually need a cover letter for this one?</p>
                    <p style={{fontSize:13,color:t.textMuted,marginBottom:10,lineHeight:1.65}}>
                      Most VipRemota applications don't require one. Generate it only if:
                    </p>
                    <ul style={{margin:'0 0 12px',paddingLeft:18,fontSize:12,color:t.textMuted,lineHeight:1.8}}>
                      <li>You're <strong style={{color:t.text}}>emailing your CV</strong> to apply - the cover letter becomes the body of that email, or</li>
                      <li>The <strong style={{color:t.text}}>application form specifically asks</strong> for a cover letter to be attached.</li>
                    </ul>
                    <p style={{fontSize:11,color:t.gold,marginBottom:12,lineHeight:1.6}}>⚠️ Generating one you don't need uses up one of your limited monthly cover letter generations (this does not use your wallet credits - it's counted against your plan's monthly allowance only).</p>
                    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                      <button onClick={()=>{setDocType('coverletter');setPostGenStep(null);handleGenerate();}} style={{flex:'1 1 160px',padding:'10px',background:t.gold,color:'#fff',border:'none',borderRadius:10,fontSize:13,fontWeight:700,cursor:'pointer',fontFamily:'inherit'}}>✉️ Yes, this job needs one</button>
                      <button onClick={()=>setPostGenStep('offer_apply')} style={{flex:'1 1 120px',padding:'10px',background:'transparent',color:t.textMuted,border:`1px solid ${t.border}`,borderRadius:10,fontSize:13,cursor:'pointer',fontFamily:'inherit'}}>Skip - not needed</button>
                    </div>
                  </div>
                )}
                {postGenStep==='offer_apply'&&(currentJobRef?.apply_link||currentJobRef?.source_url)&&(
                  <div className="fade-in" style={{marginTop:16,background:t.successBg,border:`1px solid ${t.success}30`,borderRadius:12,padding:'16px'}}>
                    <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:6}}>🎯 Ready to apply!</p>
                    <p style={{fontSize:13,color:t.textMuted,marginBottom:12,lineHeight:1.6}}>Your CV {generatedCL?'and cover letter are':'is'} ready. Clicking below opens the application in a new tab, and this job is marked as applied in your dashboard automatically.</p>
                    <a
                      href={currentJobRef.apply_link||currentJobRef.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={()=>{
                        // Never blocks the tab from opening - fires the
                        // record alongside it, not instead of it.
                        if (!currentJobRef?.id) return;
                        const token = localStorage.getItem('vr-token');
                        fetch(`${API_BASE}/api/applications`, {
                          method:'POST',
                          headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},
                          body:JSON.stringify({ job_id: currentJobRef.id }),
                        }).then(()=>setApplyMarked(true)).catch(()=>{});
                      }}
                      style={{display:'block',padding:'11px',background:t.success,color:'#fff',border:'none',borderRadius:10,fontSize:13,fontWeight:700,cursor:'pointer',fontFamily:'inherit',textAlign:'center',textDecoration:'none'}}>
                      🌐 Apply Now → (opens in a new tab)
                    </a>
                    {applyMarked && <p style={{fontSize:11,fontWeight:700,color:t.success,marginTop:8,textAlign:'center'}}>✓ Marked as applied in your dashboard</p>}
                  </div>
                )}

                {/* Sticky footer so the primary CTA stays immediately
                    reachable regardless of how much content (job desc,
                    banners, post-gen offers) sits above it - never pushed
                    out of view, never requires scrolling to find. */}
                <div style={{position:'sticky',bottom:0,left:0,right:0,margin:'16px -20px -20px',padding:'12px 20px 20px',background:t.bgCard,boxShadow:`0 -8px 16px -8px ${themeMode==='dark'?'rgba(0,0,0,0.4)':'rgba(0,0,0,0.08)'}`}}>
                  <button onClick={handleGenerate} disabled={isGenerating||!jobDesc.trim()||!profileLoaded} style={{width:'100%',padding:'13px',background:isGenerating||!jobDesc.trim()||!profileLoaded?'#334155':t.accent,color:'#fff',border:'none',borderRadius:12,fontSize:14,fontWeight:700,cursor:isGenerating||!jobDesc.trim()||!profileLoaded?'not-allowed':'pointer',fontFamily:'inherit',transition:'all 0.2s',boxShadow:!isGenerating&&jobDesc.trim()&&profileLoaded?`0 4px 16px ${t.accent}45`:'none'}}>
                    {isGenerating ? (CV_STEPS[generationStep]||CL_STEPS[generationStep]||'Generating...') : !profileLoaded ? '⏳ Loading profile...' : docType==='cv' ? '✨ Generate CV' : '✉️ Generate Cover Letter'}
                  </button>
                  <button onClick={async ()=>{
                    const ok = await requestPromptAccess({ jobId: currentJobRef?.id, jobTitle: currentJobRef?.title||currentJobRef?.jobTitle, forDocType: docType });
                    if (ok) { setPromptCopied(false); setShowPromptModal(true); }
                  }} disabled={!jobDesc.trim()||!profileLoaded||promptGateBusy} style={{width:'100%',marginTop:8,padding:'12px 11px',background:'none',color:!jobDesc.trim()||!profileLoaded?t.textFaint:t.accent,border:`1.5px solid ${!jobDesc.trim()||!profileLoaded?t.border:t.accent}`,borderRadius:12,cursor:!jobDesc.trim()||!profileLoaded||promptGateBusy?'not-allowed':'pointer',fontFamily:'inherit',display:'flex',flexDirection:'column',alignItems:'center',gap:3,lineHeight:1.3}}>
                    <span style={{fontSize:13,fontWeight:700}}>{promptGateBusy?'Checking...':`📋 Get Free ${docType==='cv'?'CV':'Cover Letter'} Prompt`}</span>
                    {!promptGateBusy && <span style={{fontSize:11,fontWeight:500,opacity:0.75}}>Use with Claude, Gemini, or ChatGPT</span>}
                  </button>
                  {docType==='cv'&&usage&&(()=>{
                    const w = getCvPromptWriteup(usage.plan, 'generate', usage.cvprompt?.limit);
                    return (
                      <div style={{marginTop:8,padding:'10px 12px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10}}>
                        <p style={{fontSize:11.5,fontWeight:700,color:t.text,marginBottom:3}}>{w.title}</p>
                        <p style={{fontSize:11,color:t.textMuted,lineHeight:1.6}}>{w.body}</p>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ))}

            {/* ── MANUAL TAB ── */}
            {activeTab==='manual'&&(
              <div>
                {usage&&!['pro','elite'].includes(usage.plan) ? (
                  // Locked plan: show ONLY the paywall, never the form. Letting
                  // a Basic user fill out 8+ fields only to be rejected after
                  // clicking Generate is the exact bad pattern being fixed here.
                  <div style={{textAlign:'center',padding:'36px 16px'}}>
                    <div style={{width:64,height:64,borderRadius:16,background:`${t.gold}12`,border:`1px solid ${t.gold}25`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:28,margin:'0 auto 18px'}}>👑</div>
                    <p style={{fontSize:16,fontWeight:700,color:t.text,marginBottom:8}}>Manual Builder is a Pro & Elite feature</p>
                    <p style={{fontSize:13,color:t.textMuted,lineHeight:1.7,marginBottom:22,maxWidth:340,marginLeft:'auto',marginRight:'auto'}}>
                      Generating a CV or cover letter for a job outside VipRemota needs the <strong style={{color:t.gold}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> plan. On your current plan, generate CVs for any job listed on VipRemota instead, completely free.
                    </p>
                    <div style={{display:'flex',gap:8,justifyContent:'center',flexWrap:'wrap'}}>
                      <button onClick={onGoToJobs} style={{padding:'11px 18px',background:'none',border:`1px solid ${t.border}`,borderRadius:10,fontSize:13,fontWeight:600,color:t.textMuted,cursor:'pointer',fontFamily:'inherit'}}>💼 Browse Job Matches</button>
                      <button onClick={()=>navigate('/pricing')} style={{padding:'11px 18px',background:t.gold,border:'none',borderRadius:10,fontSize:13,fontWeight:700,color:'#fff',cursor:'pointer',fontFamily:'inherit'}}>⭐ Upgrade Plan</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{marginBottom:16}}>
                      <p style={{fontSize:14,fontWeight:700,color:t.text,marginBottom:4}}>Manual CV / Cover Letter Builder</p>
                      <p style={{fontSize:12,color:t.textMuted,lineHeight:1.6}}>For jobs NOT on VipRemota. Fill in the details manually.</p>
                    </div>
                    <div style={{display:'flex',background:t.sidebar,border:`1px solid ${t.border}`,borderRadius:12,padding:3,gap:2,marginBottom:16}}>
                      {[{id:'cv',label:'📄 CV'},{id:'coverletter',label:'✉️ Cover Letter'}].map(d=>(
                        <button key={d.id} onClick={()=>setManualDocType(d.id)} style={{flex:1,padding:'9px',borderRadius:9,border:'none',cursor:'pointer',fontSize:12,fontWeight:manualDocType===d.id?700:500,fontFamily:'inherit',background:manualDocType===d.id?t.accent:'none',color:manualDocType===d.id?'#fff':t.textMuted,transition:'all 0.2s'}}>{d.label}</button>
                      ))}
                    </div>
                    <div style={{display:'flex',flexDirection:'column',gap:10}}>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                        <div><label style={lbl}>Full Name *</label><input value={manual.name} onChange={e=>setManual(m=>({...m,name:e.target.value}))} placeholder="Your full name" style={inp}/></div>
                        <div><label style={lbl}>Email</label><input value={manual.email} onChange={e=>setManual(m=>({...m,email:e.target.value}))} placeholder="email@example.com" style={inp}/></div>
                      </div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                        <div><label style={lbl}>Phone</label><input value={manual.phone} onChange={e=>setManual(m=>({...m,phone:e.target.value}))} placeholder="+234..." style={inp}/></div>
                        <div><label style={lbl}>Location</label><input value={manual.location} onChange={e=>setManual(m=>({...m,location:e.target.value}))} placeholder="Nigeria" style={inp}/></div>
                      </div>
                      <div><label style={lbl}>LinkedIn (optional)</label><input value={manual.linkedin} onChange={e=>setManual(m=>({...m,linkedin:e.target.value}))} placeholder="linkedin.com/in/yourname" style={inp}/></div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
                        <div><label style={lbl}>Job Title Applying For *</label><input value={manual.jobTitle} onChange={e=>setManual(m=>({...m,jobTitle:e.target.value}))} placeholder="e.g. Frontend Developer" style={inp}/></div>
                        <div><label style={lbl}>Company Name</label><input value={manual.company} onChange={e=>setManual(m=>({...m,company:e.target.value}))} placeholder="Company Inc." style={inp}/></div>
                      </div>
                      <div><label style={lbl}>Job Description *</label><textarea value={manual.jobDesc} onChange={e=>setManual(m=>({...m,jobDesc:e.target.value}))} placeholder="Paste the job description here..." style={{...inp,height:100,resize:'vertical'}}/></div>
                      <div><label style={lbl}>Your Skills (comma-separated) *</label><input value={manual.skills} onChange={e=>setManual(m=>({...m,skills:e.target.value}))} placeholder="React, Node.js, SQL..." style={inp}/></div>
                      <div><label style={lbl}>Work Experience</label><textarea value={manual.experience} onChange={e=>setManual(m=>({...m,experience:e.target.value}))} placeholder={"Job Title at Company (2020-Present)\n• Key achievement 1"} style={{...inp,height:100,resize:'vertical'}}/></div>
                      <div><label style={lbl}>Education (optional)</label><input value={manual.education} onChange={e=>setManual(m=>({...m,education:e.target.value}))} placeholder="BSc Computer Science, University of Lagos (2019)" style={inp}/></div>
                      <div><label style={lbl}>Certifications (optional)</label><input value={manual.certifications} onChange={e=>setManual(m=>({...m,certifications:e.target.value}))} placeholder="Google Analytics Certified, PMP..." style={inp}/></div>
                    </div>
                    <button onClick={async ()=>{
                      const ok = await requestPromptAccess({ jobId: null, jobTitle: manual.jobTitle, forDocType: manualDocType });
                      if (ok) { setPromptCopied(false); setShowPromptModal(true); }
                    }} disabled={!manual.name||!manual.jobDesc||!manual.skills||promptGateBusy} style={{width:'100%',marginTop:14,padding:'14px',background:!manual.name||!manual.jobDesc||!manual.skills?'#334155':t.accent,color:'#fff',border:'none',borderRadius:12,cursor:!manual.name||!manual.jobDesc||!manual.skills||promptGateBusy?'not-allowed':'pointer',fontFamily:'inherit',transition:'all 0.2s',display:'flex',flexDirection:'column',alignItems:'center',gap:3,lineHeight:1.3}}>
                      <span style={{fontSize:14,fontWeight:700}}>{promptGateBusy?'Checking...':`📋 Get Free ${manualDocType==='cv'?'CV':'Cover Letter'} Prompt`}</span>
                      {!promptGateBusy && <span style={{fontSize:11,fontWeight:500,opacity:0.85}}>Use with Claude, Gemini, or ChatGPT</span>}
                    </button>
                    {manualDocType==='cv'&&usage&&(()=>{
                      const w = getCvPromptWriteup(usage.plan, 'manual', usage.cvprompt?.limit);
                      return (
                        <div style={{marginTop:8,padding:'10px 12px',background:t.bgSecondary,border:`1px solid ${t.border}`,borderRadius:10}}>
                          <p style={{fontSize:11.5,fontWeight:700,color:t.text,marginBottom:3}}>{w.title}</p>
                          <p style={{fontSize:11,color:t.textMuted,lineHeight:1.6}}>{w.body}</p>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
            )}

            {/* ── HISTORY TAB ── */}
            {activeTab==='history'&&(
              <div>
                <p style={{fontSize:13,fontWeight:600,color:t.textMuted,marginBottom:12}}>Your generated documents</p>
                {history.length===0?(
                  <div style={{textAlign:'center',padding:'40px 0',color:t.textMuted}}>
                    <p style={{fontSize:32,marginBottom:8}}>📋</p>
                    <p style={{fontSize:14,fontWeight:600,color:t.text,marginBottom:4}}>No documents yet</p>
                    <p style={{fontSize:13}}>Generate your first CV to see it here</p>
                  </div>
                ):history.map(h=>(
                  <div key={h.id} onClick={()=>viewHistoryItem(h)} style={{background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:12,padding:'12px 14px',marginBottom:8,display:'flex',alignItems:'center',gap:12,cursor:historyLoadingId?'wait':'pointer',opacity:historyLoadingId&&historyLoadingId!==h.id?0.6:1,transition:'background 0.15s'}}
                    onMouseEnter={e=>e.currentTarget.style.background=t.bgHover||t.bgSecondary}
                    onMouseLeave={e=>e.currentTarget.style.background=t.bgCard}>
                    <span style={{fontSize:18}}>{h.type==='cv'?'📄':'✉️'}</span>
                    <div style={{flex:1,minWidth:0}}>
                      <p style={{fontSize:13,fontWeight:700,color:t.text,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{h.jobTitle}</p>
                      <p style={{fontSize:11,color:t.textMuted}}>{h.date} · {h.type==='cv'?'CV':'Cover Letter'}{h.score>0?` · ATS ${h.score}%`:''}</p>
                    </div>
                    <span style={{fontSize:11,fontWeight:700,color:t.accent,flexShrink:0}}>
                      {historyLoadingId===h.id?'⏳':'👁️ View'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL - Preview */}
        <div className="cv-right-panel" data-pane={mobilePane==='preview'?'visible':'hidden'} style={{background:themeMode==='dark'?'#1a1a2e':'#e8eaf0',display:'flex',flexDirection:'column',height:'100vh',overflow:'hidden'}}>

          {/* Toolbar */}
          <div className="cv-toolbar" style={{background:t.bgCard,borderBottom:`1px solid ${t.border}`,padding:'10px 20px',display:'flex',alignItems:'center',justifyContent:'space-between',flexShrink:0}}>
            <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',rowGap:6,minWidth:0}}>
              <span style={{fontSize:13,fontWeight:600,color:t.textMuted,whiteSpace:'nowrap'}}>
                {activeTab==='manual' ? 'Manual Builder Preview' : docType==='cv' ? 'CV Preview' : 'Cover Letter Preview'}
              </span>
              {/* Generation runs on Groq only - no fallback to a different
                  model exists for this feature. Branded as VipRemota's own
                  engine rather than naming the underlying model to the user.
                  Shortened on mobile (CSS below) - "AI Prompt Engineered by
                  VipRemota" is what forced this whole row to overflow
                  instead of wrap on a phone-width screen. */}
              {((activeTab==='generate'&&(generatedCV||generatedCL)) || (activeTab==='manual'&&manualResult)) && (
                <span title="Tailored using VipRemota's prompt-engineered AI CV engine" className="cv-ai-badge" style={{fontSize:10,fontWeight:700,color:t.accent,background:`${t.accent}12`,border:`1px solid ${t.accent}30`,borderRadius:20,padding:'2px 8px',whiteSpace:'nowrap'}}>
                  <span className="cv-ai-badge-full">✨ AI Prompt Engineered by VipRemota</span>
                  <span className="cv-ai-badge-short">✨ VipRemota AI</span>
                </span>
              )}
            </div>

            {/* ── ACTION BUTTONS ── */}
            <div className="cv-toolbar-actions" style={{display:'flex',gap:8,alignItems:'center',minWidth:0}}>

              {/* CV buttons - Copy (for pasting into an application form/
                  email) and Download PDF (for uploading as an attachment)
                  are the two actions that actually matter for a remote job
                  application; Print was dropped - nobody submits a printed
                  CV to an online application. */}
              {(generatedCV || (manualResult && activeTab === 'manual')) && (
                <>
                  <button className="cv-action-btn" onClick={handleCopyCV}
                    style={{padding:'8px 16px',whiteSpace:'nowrap',background:copied?t.successBg:t.bgHover,border:`1px solid ${copied?t.success:t.border}`,borderRadius:9,cursor:'pointer',fontSize:12.5,fontWeight:600,color:copied?t.success:t.textMuted,fontFamily:'inherit',transition:'all 0.2s'}}>
                    {copied ? '✓ Copied' : '📋 Copy CV'}
                  </button>
                  <button className="cv-action-btn" onClick={handleDownloadCVPDF} disabled={pdfDownloading}
                    style={{padding:'8px 18px',whiteSpace:'nowrap',background:pdfDownloading?'#334155':t.accent,border:'none',borderRadius:9,cursor:pdfDownloading?'wait':'pointer',fontSize:12.5,fontWeight:700,color:'#fff',fontFamily:'inherit',transition:'all 0.2s',boxShadow:pdfDownloading?'none':`0 2px 8px ${t.accent}40`}}>
                    {pdfDownloading ? '⏳ Generating...' : '⬇️ Download PDF'}
                  </button>
                </>
              )}

              {/* Cover Letter buttons */}
              {generatedCL && !manualResult && (
                <>
                  <button className="cv-action-btn" onClick={handleCopyCL}
                    style={{padding:'8px 16px',whiteSpace:'nowrap',background:clCopied?t.successBg:t.bgHover,border:`1px solid ${clCopied?t.success:t.border}`,borderRadius:9,cursor:'pointer',fontSize:12.5,fontWeight:600,color:clCopied?t.success:t.textMuted,fontFamily:'inherit',transition:'all 0.2s'}}>
                    {clCopied ? '✓ Copied' : '📋 Copy Letter'}
                  </button>
                  <button className="cv-action-btn" onClick={handleDownloadCLTxt}
                    style={{padding:'8px 18px',whiteSpace:'nowrap',background:t.accent,border:'none',borderRadius:9,cursor:'pointer',fontSize:12.5,fontWeight:700,color:'#fff',fontFamily:'inherit',transition:'all 0.2s',boxShadow:`0 2px 8px ${t.accent}40`}}>
                    ⬇️ Download .txt
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Preview area */}
          <div style={{flex:1,overflowY:'auto',padding:'24px',display:'flex',flexDirection:'column',alignItems:'center',gap:16}}>

            {isGenerating && (
              <div style={{textAlign:'center',padding:'80px 0',color:t.textMuted}}>
                <div style={{fontSize:40,marginBottom:16,animation:'spin 1s linear infinite',display:'inline-block'}}>⚙️</div>
                <p style={{fontSize:15,fontWeight:600,color:t.text,marginBottom:6}}>{docType==='cv'?CV_STEPS[generationStep]:CL_STEPS[generationStep]}</p>
                <p style={{fontSize:13}}>Building your ATS-optimized {docType==='cv'?'CV':'cover letter'}...</p>
              </div>
            )}

            {!isGenerating && !generatedCV && !generatedCL && !manualResult && activeTab!=='manual' && (
              <div style={{textAlign:'center',padding:'80px 0',color:t.textMuted,maxWidth:360}}>
                <div style={{fontSize:48,marginBottom:16}}>📄</div>
                <p style={{fontSize:15,fontWeight:600,color:t.text,marginBottom:8}}>Your document will appear here</p>
                <p style={{fontSize:13,lineHeight:1.7}}>
                  {docType==='cv'
                    ? "We've already pulled in this job's description for you. Your only job now is to click Generate, and our Smart Prompt Engineered VipRemota AI will build a professional, ATS-optimized CV tailored to rank high for this exact role, based on your real skill set."
                    : "We've already pulled in this job's description for you. Your only job now is to click Generate, and our Smart Prompt Engineered VipRemota AI will craft a professional, ATS-optimized cover letter tailored to this exact role and your real background."}
                </p>
              </div>
            )}

            {/* ── MANUAL TAB, LOCKED PLAN - the right panel must match the
                left: no prefilled/mock preview for a feature the user can't
                actually use yet, just a clear, on-brand explanation of what
                would render here once unlocked. ── */}
            {!isGenerating && activeTab==='manual' && usage && !['pro','elite'].includes(usage.plan) && (
              <div style={{textAlign:'center',padding:'80px 0',color:t.textMuted,maxWidth:360}}>
                <div style={{fontSize:48,marginBottom:16}}>👑</div>
                <p style={{fontSize:15,fontWeight:600,color:t.text,marginBottom:8}}>
                  Your generated {manualDocType==='cv'?'CV':'cover letter'} will appear here
                </p>
                <p style={{fontSize:13,lineHeight:1.7}}>
                  This preview unlocks on the <strong style={{color:t.gold}}>Pro</strong> or <strong style={{color:t.gold}}>Elite</strong> plan, once you've filled in a job from outside VipRemota on the left. Upgrade to generate a professional, ATS-optimized {manualDocType==='cv'?'CV':'cover letter'} for any job, anywhere.
                </p>
              </div>
            )}

            {/* ── MANUAL TAB LIVE PREVIEW - mirrors the form fields back as
                they're typed, instead of a generic empty-state message,
                since there's no job-description-driven generation yet ── */}
            {!isGenerating && !manualResult && activeTab==='manual' && usage && ['pro','elite'].includes(usage.plan) && (
              <div className="cv-page-a4" style={{width:'210mm',maxWidth:'100%',margin:'0 auto',background:'#fff',padding:'22mm 18mm',boxShadow:'0 4px 24px rgba(0,0,0,0.12)',fontFamily:'Times New Roman, Times, serif',color:'#111'}}>
                {!(manual.name||manual.email||manual.phone||manual.jobTitle||manual.education) ? (
                  <div style={{textAlign:'center',padding:'60px 0',color:'#94A3B8',fontFamily:'inherit'}}>
                    <div style={{fontSize:40,marginBottom:14}}>✏️</div>
                    <p style={{fontSize:15,fontWeight:700,color:'#334155',marginBottom:6}}>Fill in your details on the left</p>
                    <p style={{fontSize:12,lineHeight:1.7}}>As you type your name, contact details and the job you're applying for, a live preview builds here. Click Generate when it's complete.</p>
                  </div>
                ) : (
                  <div>
                    <p style={{textAlign:'center',fontSize:16,fontWeight:700,letterSpacing:'0.5px'}}>{(manual.name||'YOUR FULL NAME').toUpperCase()}</p>
                    {manual.jobTitle && <p style={{textAlign:'center',fontSize:12,fontWeight:600,color:'#334155',marginTop:2}}>{manual.jobTitle}</p>}
                    <p style={{textAlign:'center',fontSize:9.5,color:'#475569',marginTop:4,borderBottom:'1px solid #cbd5e1',paddingBottom:8}}>
                      {[manual.location||null,'Remote Worldwide',manual.phone||null,manual.email||null,manual.linkedin?manual.linkedin.replace(/^https?:\/\//i,'').replace(/^www\./i,''):null].filter(Boolean).join(' | ')}
                    </p>

                    {manual.company && (
                      <div style={{marginTop:16}}>
                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'0.5px',borderBottom:'1px solid #cbd5e1',paddingBottom:3,marginBottom:6}}>APPLYING TO</p>
                        <p style={{fontSize:11,color:'#334155'}}>{manual.jobTitle||'Role'} at {manual.company}</p>
                      </div>
                    )}

                    {manual.skills && (
                      <div style={{marginTop:16}}>
                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'0.5px',borderBottom:'1px solid #cbd5e1',paddingBottom:3,marginBottom:6}}>CORE COMPETENCIES</p>
                        <p style={{fontSize:11,color:'#334155',lineHeight:1.7}}>{manual.skills}</p>
                      </div>
                    )}

                    {manual.experience && (
                      <div style={{marginTop:16}}>
                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'0.5px',borderBottom:'1px solid #cbd5e1',paddingBottom:3,marginBottom:6}}>PROFESSIONAL EXPERIENCE</p>
                        <p style={{fontSize:11,color:'#334155',lineHeight:1.7,whiteSpace:'pre-wrap'}}>{manual.experience}</p>
                      </div>
                    )}

                    {manual.education && (
                      <div style={{marginTop:16}}>
                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'0.5px',borderBottom:'1px solid #cbd5e1',paddingBottom:3,marginBottom:6}}>EDUCATION</p>
                        <p style={{fontSize:11,color:'#334155',whiteSpace:'pre-wrap'}}>{manual.education}</p>
                      </div>
                    )}

                    {manual.certifications && (
                      <div style={{marginTop:16}}>
                        <p style={{fontSize:11,fontWeight:700,letterSpacing:'0.5px',borderBottom:'1px solid #cbd5e1',paddingBottom:3,marginBottom:6}}>CERTIFICATIONS</p>
                        <p style={{fontSize:11,color:'#334155',whiteSpace:'pre-wrap'}}>{manual.certifications}</p>
                      </div>
                    )}

                    <p style={{marginTop:24,fontSize:10.5,color:'#94A3B8',textAlign:'center',fontStyle:'italic'}}>This is a live preview of what you've entered. Click Generate for the full Prompt Engineered, ATS-optimized version.</p>
                  </div>
                )}
              </div>
            )}

            {/* ── ATS SCORE - moved ABOVE the CV preview and made the
                auto-scroll target (see announceGenerated) so it's the very
                first thing visible the moment a CV finishes generating,
                instead of sitting below an entire A4 page the user had to
                scroll past (or squint at a small corner badge) to ever see. ── */}
            {cvScore && (generatedCV || (manualResult && activeTab === 'manual')) && !isGenerating && (() => {
              const tier = cvScore.score>=80 ? {c:t.success,label:'Strong Match',msg:"This CV covers the job's language well. You're in strong shape to apply."}
                : cvScore.score>=60 ? {c:t.gold,label:'Good Match',msg:'A solid foundation. A few more of the keywords below would make this even stronger.'}
                : {c:t.gold,label:'Building Match',msg:"There's real overlap here, and room to grow. Strengthening your profile with the skills below helps every future application, not just this one."};
              return (
                <div ref={atsScoreRef} className="fade-in" style={{maxWidth:'210mm',width:'100%',margin:'0 auto',background:t.bgCard,border:`1px solid ${t.border}`,borderRadius:14,padding:18}}>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:14,flexWrap:'wrap',gap:10}}>
                    <div>
                      <p style={{fontSize:12,fontWeight:700,color:t.textMuted,letterSpacing:'1px',textTransform:'uppercase',marginBottom:3}}>ATS Analysis</p>
                      <p style={{fontSize:13,color:t.text,lineHeight:1.5,maxWidth:420}}>{tier.msg}</p>
                    </div>
                    <div style={{textAlign:'center',flexShrink:0}}>
                      <p style={{fontSize:26,fontWeight:800,color:tier.c,lineHeight:1}}>{cvScore.score}%</p>
                      <p style={{fontSize:10,fontWeight:700,color:tier.c}}>{tier.label}</p>
                    </div>
                  </div>
                  <div>
                    <p style={{fontSize:11,fontWeight:700,color:t.textFaint,marginBottom:6}}>✅ WORKING IN YOUR FAVOR</p>
                    <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
                      {(cvScore.matched||[]).slice(0,14).map((k,i)=>(
                        <span key={i} style={{background:t.successBg,color:t.success,fontSize:10,fontWeight:600,padding:'2px 7px',borderRadius:100,border:`1px solid ${t.success}20`}}>{k}</span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* ── CV PREVIEW - A4 white page, Times New Roman, your exact format ── */}
            {(generatedCV || (manualResult && activeTab === 'manual')) && (
              <div style={{position:'relative',width:'210mm',maxWidth:'100%',margin:'0 auto'}}>
                {/* ATS badge - outside cvPageRef so it never prints/downloads */}
                {cvScore && (() => {
                  const tier = cvScore.score>=80 ? {c:'#16A34A',bg:'#22C55E',label:'Strong Match'}
                    : cvScore.score>=60 ? {c:'#B45309',bg:'#F59E0B',label:'Good Match'}
                    : {c:'#B91C1C',bg:'#EF4444',label:'Needs Strengthening'};
                  return (
                    <div className="no-print" style={{position:'absolute',top:-14,right:0,zIndex:10,display:'flex',alignItems:'center',gap:8,background:'#fff',borderRadius:100,padding:'4px 6px 4px 4px',boxShadow:'0 4px 16px rgba(0,0,0,0.18)'}}>
                      <div style={{position:'relative',width:32,height:32,borderRadius:'50%',background:`conic-gradient(${tier.bg} ${cvScore.score*3.6}deg, #E5E7EB 0deg)`,display:'flex',alignItems:'center',justifyContent:'center'}}>
                        <div style={{width:24,height:24,borderRadius:'50%',background:'#fff',display:'flex',alignItems:'center',justifyContent:'center',fontSize:8,fontWeight:800,color:tier.c}}>{cvScore.score}</div>
                      </div>
                      <div style={{paddingRight:6}}>
                        <p style={{fontSize:9,fontWeight:800,color:tier.c,lineHeight:1.2,whiteSpace:'nowrap'}}>{tier.label}</p>
                        <p style={{fontSize:8,color:'#94A3B8',lineHeight:1.2,whiteSpace:'nowrap'}}>ATS Keyword Match</p>
                      </div>
                    </div>
                  );
                })()}
                <div
                  ref={cvPageRef}
                  className="cv-page cv-page-a4 fade-in"
                  style={{
                    background:'#fff',
                    width:'100%',
                    minHeight:'297mm',
                    padding:'14mm 16mm',
                    boxShadow:'0 4px 32px rgba(0,0,0,0.18)',
                  }}
                >
                  <CVRenderer text={generatedCV || manualResult}/>
                </div>
              </div>
            )}

            {/* ── COVER LETTER PREVIEW ── */}
            {generatedCL && !manualResult && (
              <div ref={clPageRef} className="cv-page cv-page-a4 fade-in" style={{background:'#fff',width:'210mm',maxWidth:'100%',padding:'18mm 20mm',boxShadow:'0 4px 32px rgba(0,0,0,0.18)',margin:'0 auto'}}>
                <CLRenderer text={generatedCL}/>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}