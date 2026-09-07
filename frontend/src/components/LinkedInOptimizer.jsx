import React, { useState, useEffect, useCallback } from 'react';

// Module-level cache - persists across component unmount/remount (e.g.
// switching dashboard tabs away and back) for the lifetime of the page, so
// revisiting the tab shows the profile list instantly instead of blocking
// on a fresh network round-trip every single time.
let profilesCache = null;

// Called by the dashboard shell right after login/profile load, well before
// the user ever clicks into this tab, so the module cache above is already
// warm by the time they do, and the tab opens instantly with zero spinner.
export const prefetchLinkedInProfiles = async (API, token) => {
  if (profilesCache !== null || !token) return;
  try {
    const res = await fetch(`${API}/api/linkedin/profiles`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) profilesCache = (await res.json()).profiles || [];
  } catch (e) {}
};

// ─── Step definitions ──────────────────────────────────────────────────────────
// `ai` steps get a fully-written content block from the batch generation call.
// Guide-only steps keep their static checklist and get one personalized tip.
const STEPS = [
  {
    key: 'photo', icon: '📸', label: 'Profile Photo', ai: false,
    why: 'Profiles with a photo get up to 40% more views than those without one.',
    guide: [
      'Face takes up 60% of the frame, shoulders visible, centered',
      'Plain, uncluttered background (solid color or softly blurred)',
      'Even, natural lighting: avoid harsh shadows or backlighting',
      'Genuine smile, direct eye contact with the camera',
      'Professional (but not overly stiff) attire matching your industry',
      'High resolution: no blurry, pixelated, or heavily filtered shots',
    ],
    avoid: [
      'Group photos, selfies, or photos with sunglasses/hats',
      'Busy or distracting backgrounds (parties, cars, messy rooms)',
      'Photos more than a few years old (should look like you do now)',
    ],
  },
  {
    key: 'banner', icon: '🖼️', label: 'Banner / Background Image', ai: false,
    why: 'Prime, often-ignored real estate: a chance to reinforce your brand or niche the moment someone lands on your profile.',
    guide: [
      'Use a simple graphic with your value proposition, niche, or industry visual',
      'Keep text large and readable, most people view on mobile',
      'Match your brand colors if you have them',
      'Recommended size: 1584 × 396px',
      'Free tools like Canva have ready-made LinkedIn banner templates',
    ],
  },
  {
    key: 'headline', icon: '🏷️', label: 'Headline', ai: true,
    why: 'The single highest-leverage field on your profile, shown in every search result, comment, and connection request, not just your profile page. You\'ll get 4 options: 3 short, punchy angles (Direct, Pain-focused, Differentiator) for scroll-stopping impact, plus a longer keyword-stacked option optimized for search discoverability. Pick whichever fits your goal.',
  },
  {
    key: 'summary', icon: '📝', label: 'About / Summary', ai: true,
    why: 'Only the first 2-3 lines show before "see more", so they need to hook the reader immediately. Written in short, hard-broken lines for mobile: Hook → Struggle → Method → Authority → Call to action.',
  },
  {
    key: 'featured', icon: '⭐', label: 'Featured Section', ai: false,
    why: 'Visual proof of your work, pinned above your experience: often skipped, which means it stands out when done well.',
    guide: [
      'Maximum 2 items, both external links, no "DM me" items, no internal LinkedIn posts',
      'Item 1: your primary conversion goal (booking page, application form, portfolio)',
      'Item 2: a secondary trust-builder (newsletter signup, free resource, case study)',
      'Titles must be benefit-focused and concise (3-5 words), no subtitles needed',
    ],
  },
  {
    key: 'portfolio_projects', icon: '🗂️', label: 'Portfolio Projects', special: true,
    why: 'Real, demonstrable projects are the strongest proof of skill. Here are 5 tailored to your niche, each with a ready-to-use AI prompt to help you build one and capture the right screenshots.',
  },
  {
    key: 'experience', icon: '💼', label: 'Experience Story', ai: true,
    why: 'A story beats a duty list: your top 2 roles rewritten as Context → Challenge → Action → Result, in short mobile-friendly lines. Reads like a LinkedIn post, not a resume.',
  },
  {
    key: 'education', icon: '🎓', label: 'Education', ai: false,
    why: 'Rounds out a complete, credible profile, especially early in your career.',
    guide: [
      'List institution, degree, and field of study',
      'Add relevant coursework, honors, or activities if early-career',
      'Include incomplete degrees: they still show commitment',
    ],
  },
  {
    key: 'certifications', icon: '📜', label: 'Licenses & Certifications', ai: false,
    why: 'Platform-verifiable certifications (Google, Coursera, AWS, HubSpot) are searchable and add instant credibility.',
    guide: [
      'Add every relevant certification, even free ones',
      'Include the issuing organization and date',
      'Link the credential ID/URL if the platform provides one',
    ],
  },
  {
    key: 'skills', icon: '🧩', label: 'Skills + Endorsement Request', ai: true,
    why: 'Your top 3 pinned skills matter most for LinkedIn\'s search ranking, but they need real endorsements, not just self-added tags.',
    guide: [
      'Pin your 3 most important, most searched-for skills',
      'Remove outdated or irrelevant skills cluttering the list',
    ],
  },
  {
    key: 'recommendations', icon: '💬', label: 'Recommendations', ai: true,
    why: '2-3 strong, specific recommendations outweigh many generic ones: they\'re the strongest social proof on your profile.',
    guide: [
      'Ask people who worked closely with you, not just senior titles',
      'Write recommendations for others first: reciprocity works',
    ],
  },
  {
    key: 'custom_url', icon: '🔗', label: 'Custom URL', ai: false,
    why: 'A clean URL (linkedin.com/in/yourname) is a small but professional signal.',
    guide: [
      'Go to "Edit public profile & URL" from your profile page',
      'Set it to your name, or name + niche if your name is taken',
      'Add it to your CV, email signature, and portfolio',
    ],
  },
  {
    key: 'contact_info', icon: '📇', label: 'Contact Info', ai: false,
    why: 'Missing contact info is a silent conversion killer.',
    guide: [
      'Add a professional email you actually check',
      'Link your portfolio, GitHub, or personal site if relevant',
    ],
  },
  {
    key: 'open_to_work', icon: '🟢', label: 'Open To Work Settings', ai: false,
    why: 'Controls whether recruiters actively searching can find you.',
    guide: [
      'Turn on "Open to Work" (choose recruiter-only if you\'re employed and want discretion)',
      'Set your target job titles and locations (include "Remote")',
    ],
  },
  {
    key: 'industry_location', icon: '🌍', label: 'Industry & Location', ai: false,
    why: 'Affects which searches you surface in.',
    guide: [
      'Set your industry to match your target roles, not just your current one',
      'Set location to where you\'re searching (or "Remote"/broad region)',
    ],
  },
  {
    key: 'posting', icon: '📣', label: 'Posting & Activity Strategy', ai: false,
    why: 'LinkedIn\'s algorithm rewards consistent activity: an active profile surfaces more often than a static one.',
    guide: [
      'Comment thoughtfully on posts in your niche (cheaper than posting, still builds visibility)',
      'Post 1-2x/week: lessons learned, projects shipped, opinions on your field',
    ],
  },
];

const EXP_LEVELS = [
  { label: 'Entry Level', sub: '0–2 years' },
  { label: 'Mid Level', sub: '2–5 years' },
  { label: 'Senior Level', sub: '5–10 years' },
  { label: 'Expert / Lead', sub: '10+ years' },
];
const TARGET_AUDIENCES = ['Recruiters (full-time remote roles)', 'Freelance / consulting clients', 'Both'];
const GOALS = ['Job opportunities', 'Inbound leads', 'Booked calls', 'Newsletter subscribers', 'Partnerships'];

const emptyIntake = () => ({
  // 1. Professional Identity
  fullName: '', currentRole: '', niche: '', yearsExperience: '', locationPreference: '',
  experienceLevel: '',
  // 2. Core Experience & Metrics
  skills: [], skillInput: '', workHistory: [{ title: '', company: '', notes: '' }],
  resumeRawText: '', achievements: '', education: '',
  // 3. Brand & Positioning
  tone: '', uvp: '', companyCulture: '', externalLinks: '',
  dislikes: '', targetAudience: '', goal: '', currentHeadline: '',
});

const TONE_OPTIONS = ['Professional & Authoritative', 'Casual & Innovative', 'Warm & Approachable', 'Bold & Direct'];
const COMPANY_CULTURE_OPTIONS = ['Early-stage startup', 'Scale-up', 'Fortune 500 / Enterprise', 'Agency', 'Non-profit / Mission-driven'];

export default function LinkedInOptimizer({ t, card, API, token }) {
  const [view, setView] = useState('list'); // list | intake | wizard
  const [profiles, setProfiles] = useState(profilesCache || []);
  const [loadingList, setLoadingList] = useState(profilesCache === null);
  const [activeProfile, setActiveProfile] = useState(null);
  const [intake, setIntake] = useState(emptyIntake());
  const [label, setLabel] = useState('');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [activeStepKey, setActiveStepKey] = useState(STEPS[0].key);
  const [draftText, setDraftText] = useState('');
  const [copied, setCopied] = useState(false);
  const [openProjectIdx, setOpenProjectIdx] = useState(null);
  const [promptCopied, setPromptCopied] = useState(false);
  const [usage, setUsage] = useState(null); // { plan, linkedin:{used,limit,unlimited} }

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  const loadProfiles = useCallback(async () => {
    // Only show the blocking spinner on a true first load (no cache yet).
    // If we already have cached profiles, refresh silently in the background.
    if (profilesCache === null) setLoadingList(true);
    try {
      const res = await fetch(`${API}/api/linkedin/profiles`, { headers });
      if (res.ok) {
        const data = await res.json();
        const list = data.profiles || [];
        profilesCache = list;
        setProfiles(list);
      }
    } catch (e) {} finally { setLoadingList(false); }
  }, [API, token]);

  useEffect(() => { loadProfiles(); }, [loadProfiles]);

  const loadUsage = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/linkedin/usage`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setUsage(await res.json());
    } catch (e) {}
  }, [API, token]);
  useEffect(() => { loadUsage(); }, [loadUsage]);

  const openNewProfile = () => {
    setIntake(emptyIntake());
    setLabel('');
    setActiveProfile(null);
    setError('');
    setView('intake');
  };

  const openProfile = async (id) => {
    setError('');
    try {
      const res = await fetch(`${API}/api/linkedin/profiles/${id}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to load profile');
      setActiveProfile(data.profile);
      if (data.profile.generated?.steps && Object.keys(data.profile.generated.steps).length) {
        setActiveStepKey(STEPS[0].key);
        setView('wizard');
      } else {
        setIntake({ ...emptyIntake(), ...data.profile.intake });
        setLabel(data.profile.label);
        setView('intake');
      }
    } catch (e) {
      setError(e.message);
    }
  };

  const editAnswers = () => {
    setIntake({ ...emptyIntake(), ...activeProfile.intake });
    setLabel(activeProfile.label);
    setView('intake');
  };

  const deleteProfile = async (id, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this profile? This cannot be undone.')) return;
    try {
      await fetch(`${API}/api/linkedin/profiles/${id}`, { method: 'DELETE', headers });
      setProfiles(prev => {
        const next = prev.filter(p => p.id !== id);
        profilesCache = next;
        return next;
      });
    } catch (e) {}
  };

  const addSkill = () => {
    const val = (intake.skillInput || '').trim();
    if (!val) return;
    const tags = val.split(',').map(s => s.trim()).filter(s => s && !intake.skills.includes(s));
    setIntake(p => ({ ...p, skills: [...p.skills, ...tags], skillInput: '' }));
  };
  const removeSkill = (sk) => setIntake(p => ({ ...p, skills: p.skills.filter(s => s !== sk) }));

  const updateWorkHistory = (idx, field, val) => {
    setIntake(p => {
      const workHistory = [...p.workHistory];
      workHistory[idx] = { ...workHistory[idx], [field]: val };
      return { ...p, workHistory };
    });
  };
  const addWorkHistoryRow = () => {
    if (intake.workHistory.length >= 3) return;
    setIntake(p => ({ ...p, workHistory: [...p.workHistory, { title: '', company: '', notes: '' }] }));
  };

  // Printable worksheet - same question set as the intake form, with blank
  // space instead of inputs, so it can be handed to someone else to fill in
  // offline (e.g. printed or saved as PDF via the browser print dialog).
  const downloadWorksheet = () => {
    const win = window.open('', '_blank');
    if (!win) { alert('Your browser blocked the popup for this worksheet. Please allow popups for this site and try again.'); return; }
    const line = (h) => `<div class="q"><div class="h">${h}</div><div class="blank"></div></div>`;
    const bigLine = (h) => `<div class="q"><div class="h">${h}</div><div class="blank tall"></div></div>`;
    const section = (n, title) => `<div class="section"><span class="num">${n}</span>${title}</div>`;
    win.document.write(`<!DOCTYPE html><html><head><title>LinkedIn Optimization AI Intake Form</title><style>
      *{margin:0;padding:0;box-sizing:border-box;}
      body{font-family:Arial,Helvetica,sans-serif;color:#111;padding:32px;}
      h1{font-size:20px;margin-bottom:4px;}
      .sub{font-size:12px;color:#555;margin-bottom:24px;}
      .section{font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#2563EB;border-bottom:2px solid #2563EB;padding-bottom:6px;margin:26px 0 14px;}
      .section:first-of-type{margin-top:8px;}
      .num{display:inline-block;width:22px;}
      .q{margin-bottom:18px;}
      .h{font-size:13px;font-weight:700;margin-bottom:6px;}
      .blank{border-bottom:1px solid #999;height:22px;}
      .blank.tall{height:50px;border:1px solid #999;border-radius:4px;}
      @page{size:A4;margin:16mm;}
    </style></head><body>
      <h1>LinkedIn Optimization AI Intake Form</h1>
      <div class="sub">Fill this in, then enter the answers into the LinkedIn Optimizer to generate your profile content.</div>

      ${section(1, 'Professional Identity')}
      ${line('Target job titles (list 2-3 exact roles)')}
      ${line('Target industry & niche (e.g. SaaS Fintech, Healthcare AI)')}
      ${line('Total years of experience')}
      ${line('Location preferences (cities, remote, or hybrid)')}

      ${section(2, 'Core Experience & Metrics')}
      ${bigLine('Current/past roles (paste raw text from your resume or job history)')}
      ${bigLine('Top 3 professional achievements (include data, percentages, or revenue impact)')}
      ${bigLine('Core hard skills & tools (software, methodologies, technical skills)')}
      ${bigLine('Education, certifications, & licenses')}

      ${section(3, 'Brand & Positioning')}
      ${line('Tone preference (e.g. Professional & Authoritative, or Casual & Innovative)')}
      ${bigLine('Unique value proposition (what specific problem do you solve better than anyone else?)')}
      ${line('Ideal company culture/type (e.g. Early-stage startup, Fortune 500 enterprise)')}
      ${line('Contact info & external links (portfolio, email, GitHub)')}
    </body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 400);
  };

  const isIntakeValid = label.trim() && intake.currentRole.trim() && intake.skills.length > 0;

  const submitIntake = async () => {
    if (!isIntakeValid) return;
    setSaving(true);
    setError('');
    const { skillInput, ...payload } = intake;
    try {
      let profileId = activeProfile?.id;
      if (profileId) {
        const res = await fetch(`${API}/api/linkedin/profiles/${profileId}/intake`, {
          method: 'PUT', headers, body: JSON.stringify({ label, ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Failed to save answers');
        setActiveProfile(data.profile);
      } else {
        const res = await fetch(`${API}/api/linkedin/profiles`, {
          method: 'POST', headers, body: JSON.stringify({ label, ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Failed to create profile');
        setActiveProfile(data.profile);
        profileId = data.profile.id;
      }
      await generate(profileId);
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  };

  const generate = async (profileId) => {
    setGenerating(true);
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/linkedin/profiles/${profileId || activeProfile.id}/generate`, {
        method: 'POST', headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Generation failed');
      setActiveProfile(p => ({ ...p, generated: data.generated }));
      setActiveStepKey(STEPS[0].key);
      setView('wizard');
      loadProfiles();
      loadUsage();
    } catch (e) {
      setError(e.message);
    } finally {
      setGenerating(false);
      setSaving(false);
    }
  };

  const active = STEPS.find(s => s.key === activeStepKey);
  const stepState = activeProfile?.generated?.steps?.[activeStepKey] || {};

  useEffect(() => {
    setDraftText(stepState.content || '');
    setCopied(false);
    setOpenProjectIdx(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStepKey, activeProfile?.id]);

  const doneCount = STEPS.filter(s => activeProfile?.generated?.steps?.[s.key]?.done).length;
  const pct = Math.round((doneCount / STEPS.length) * 100);

  const saveStep = async (patch) => {
    try {
      const res = await fetch(`${API}/api/linkedin/profiles/${activeProfile.id}/step`, {
        method: 'PUT', headers, body: JSON.stringify({ step: activeStepKey, ...patch }),
      });
      const data = await res.json();
      if (res.ok) setActiveProfile(p => ({ ...p, generated: data.generated }));
    } catch (e) {}
  };
  const toggleDone = () => saveStep({ done: !stepState.done });

  const copyText = () => {
    navigator.clipboard.writeText(draftText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  };

  // Warm, mature amber-brown used in place of the bright blue accent
  // throughout this form specifically, easier on the eyes across a long
  // multi-section intake than a saturated blue repeated on every label.
  // A single mid-tone value here reads clearly on both light and dark card
  // backgrounds, since this component isn't passed a light/dark mode flag.
  const warmAccent = '#B45309';

  const inputStyle = { width: '100%', padding: '11px 14px', borderRadius: 10, border: `1px solid ${t.border}`, background: t.bgCard, color: t.text, fontSize: 14, fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box' };
  const labelStyle = { fontSize: 13, fontWeight: 800, color: warmAccent, display: 'block', marginBottom: 7, letterSpacing: 0.2 };
  const btnPrimary = { background: t.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '11px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' };
  const btnOutline = { background: 'transparent', color: t.textMuted, border: `1.5px solid ${t.border}`, borderRadius: 10, padding: '11px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
  const sectionHeader = { fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: warmAccent, margin: '10px 0 -4px', paddingBottom: 8, borderBottom: `1px solid ${t.border}` };

  // ── PROFILE LIST VIEW ─────────────────────────────────────────────────────────
  if (view === 'list') {
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <p style={{ fontSize: 13, color: t.textMuted, margin: 0, maxWidth: 460 }}>
            Create a profile for anyone whose LinkedIn you're optimizing, yourself included. Each one is saved separately.
          </p>
          <button onClick={openNewProfile} style={btnPrimary}>+ New Profile</button>
        </div>
        {usage?.linkedin && !usage.linkedin.unlimited && (
          <div style={{ marginBottom: 16, padding: '10px 14px', background: t.bgSecondary || t.bg, border: `1px solid ${t.border}`, borderRadius: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Optimizations this month</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: usage.linkedin.used >= usage.linkedin.limit ? t.danger : t.textMuted }}>
                {usage.linkedin.used} of {usage.linkedin.limit} used
              </span>
            </div>
            <div style={{ height: 5, borderRadius: 3, background: t.border, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${Math.min(100, Math.round((usage.linkedin.used / Math.max(usage.linkedin.limit, 1)) * 100))}%`, borderRadius: 3, background: usage.linkedin.used >= usage.linkedin.limit ? t.danger : t.accent, transition: 'width 0.3s' }} />
            </div>
          </div>
        )}
        {loadingList ? (
          <div style={{ padding: 24, color: t.textMuted, fontSize: 14 }}>Loading…</div>
        ) : profiles.length === 0 ? (
          <div style={{ ...card, textAlign: 'center', padding: '48px 32px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>💼</div>
            <p style={{ color: t.textMuted, fontSize: 14 }}>No profiles yet, create one to get started.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {profiles.map(p => (
              <div key={p.id} onClick={() => openProfile(p.id)} style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '16px 20px' }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: t.text }}>{p.label}</div>
                  <div style={{ fontSize: 12, color: t.textMuted, marginTop: 2 }}>{p.doneCount}/{STEPS.length} complete · updated {new Date(p.updated_at).toLocaleDateString()}</div>
                </div>
                <button onClick={(e) => deleteProfile(p.id, e)} aria-label="Delete profile" style={{ background: 'none', border: 'none', color: t.danger, cursor: 'pointer', fontSize: 18, width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>🗑</button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── INTAKE FORM VIEW ───────────────────────────────────────────────────────────
  if (view === 'intake') {
    return (
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
          <button onClick={() => setView(activeProfile ? 'wizard' : 'list')} style={{ ...btnOutline, fontSize: 13, padding: '7px 14px' }}>← Back</button>
          <button onClick={downloadWorksheet} style={{ ...btnOutline, fontSize: 13, padding: '7px 14px' }}>📄 Download Worksheet (PDF)</button>
        </div>
        <h3 style={{ fontSize: 17, fontWeight: 800, color: t.text, marginBottom: 4 }}>A Few Questions to Get Started</h3>
        <p style={{ fontSize: 13, color: t.textMuted, marginBottom: 20 }}>Honest, specific answers produce a much better result than a generic profile (takes about 2 minutes). Answer for yourself, or hand the worksheet to whoever you're optimizing this profile for.</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={labelStyle}>Profile label (e.g. "Myself" or "John, backend dev") *</label>
            <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Myself" style={inputStyle} />
          </div>

          {/* ── 1. PROFESSIONAL IDENTITY ── */}
          <p style={sectionHeader}>1. Professional Identity</p>
          <div>
            <label style={labelStyle}>Target job titles * (list 2-3 exact roles)</label>
            <input value={intake.currentRole} onChange={e => setIntake(p => ({ ...p, currentRole: e.target.value }))} placeholder="e.g. Senior Backend Engineer, Staff Software Engineer" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Target industry & niche</label>
            <input value={intake.niche} onChange={e => setIntake(p => ({ ...p, niche: e.target.value }))} placeholder="e.g. SaaS Fintech, Healthcare AI" style={inputStyle} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Total years of experience</label>
              <input value={intake.yearsExperience} onChange={e => setIntake(p => ({ ...p, yearsExperience: e.target.value }))} placeholder="e.g. 7" style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Location preference</label>
              <input value={intake.locationPreference} onChange={e => setIntake(p => ({ ...p, locationPreference: e.target.value }))} placeholder="e.g. Remote, Lagos, Hybrid" style={inputStyle} />
            </div>
          </div>
          <div>
            <label style={labelStyle}>Experience level</label>
            <div style={{ display: 'flex', gap: 8 }}>
              {EXP_LEVELS.map(lvl => (
                <button key={lvl.label} onClick={() => setIntake(p => ({ ...p, experienceLevel: lvl.label }))} style={{
                  ...btnOutline, flex: 1, padding: '9px 8px', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2,
                  ...(intake.experienceLevel === lvl.label ? { border: `1.5px solid ${warmAccent}`, color: warmAccent, background: `${warmAccent}10` } : {}),
                }}>
                  <span style={{ fontWeight: 700 }}>{lvl.label}</span>
                  <span style={{ fontSize: 10, opacity: 0.8 }}>{lvl.sub}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ── 2. CORE EXPERIENCE & METRICS ── */}
          <p style={sectionHeader}>2. Core Experience & Metrics</p>
          <div>
            <label style={labelStyle}>Skills & tools * (type, press Enter or comma-separate)</label>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <input value={intake.skillInput} onChange={e => setIntake(p => ({ ...p, skillInput: e.target.value }))} onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addSkill())} placeholder="e.g. Node.js, PostgreSQL" style={{ ...inputStyle, flex: 1 }} />
              <button onClick={addSkill} style={btnOutline}>Add</button>
            </div>
            {intake.skills.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {intake.skills.map(sk => (
                  <span key={sk} style={{ background: `${warmAccent}15`, color: warmAccent, fontSize: 12, fontWeight: 600, padding: '5px 10px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {sk}<button type="button" onClick={() => removeSkill(sk)} aria-label={`Remove ${sk}`} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14, padding: '2px 4px', lineHeight: 1, fontFamily: 'inherit' }}>×</button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <div>
            <label style={labelStyle}>Current / past roles (up to 3, structured)</label>
            {intake.workHistory.map((w, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                <input value={w.title} onChange={e => updateWorkHistory(i, 'title', e.target.value)} placeholder="Job title" style={inputStyle} />
                <input value={w.company} onChange={e => updateWorkHistory(i, 'company', e.target.value)} placeholder="Company" style={inputStyle} />
                <textarea value={w.notes} onChange={e => updateWorkHistory(i, 'notes', e.target.value)} placeholder="Key responsibilities / achievements" rows={2} style={{ ...inputStyle, gridColumn: '1/-1', resize: 'vertical' }} />
              </div>
            ))}
            {intake.workHistory.length < 3 && (
              <button onClick={addWorkHistoryRow} style={{ ...btnOutline, fontSize: 12, padding: '7px 14px' }}>+ Add another role</button>
            )}
          </div>
          <div>
            <label style={labelStyle}>Or just paste your raw resume / job history text (optional, faster)</label>
            <textarea value={intake.resumeRawText} onChange={e => setIntake(p => ({ ...p, resumeRawText: e.target.value }))} rows={4} placeholder="Paste directly from your resume or LinkedIn, the AI will read it as-is" style={{ ...inputStyle, resize: 'vertical' }} />
          </div>
          <div>
            <label style={labelStyle}>Top 3 professional achievements (include data, %, or revenue impact)</label>
            <textarea value={intake.achievements} onChange={e => setIntake(p => ({ ...p, achievements: e.target.value }))} rows={2} placeholder="e.g. Cut API latency by 40%, led a team of 5, grew revenue by $2M" style={{ ...inputStyle, resize: 'vertical' }} />
          </div>
          <div>
            <label style={labelStyle}>Education, certifications & licenses</label>
            <textarea value={intake.education} onChange={e => setIntake(p => ({ ...p, education: e.target.value }))} rows={2} placeholder="e.g. BSc Computer Science, AWS Solutions Architect" style={{ ...inputStyle, resize: 'vertical' }} />
          </div>

          {/* ── 3. BRAND & POSITIONING ── */}
          <p style={sectionHeader}>3. Brand & Positioning</p>
          <div>
            <label style={labelStyle}>Tone preference</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {TONE_OPTIONS.map(opt => (
                <button key={opt} onClick={() => setIntake(p => ({ ...p, tone: opt }))} style={{
                  ...btnOutline, fontSize: 12, padding: '9px 12px',
                  ...(intake.tone === opt ? { border: `1.5px solid ${warmAccent}`, color: warmAccent, background: `${warmAccent}10` } : {}),
                }}>{opt}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>Unique value proposition</label>
            <textarea value={intake.uvp} onChange={e => setIntake(p => ({ ...p, uvp: e.target.value }))} rows={2} placeholder="What specific problem do you solve better than anyone else?" style={{ ...inputStyle, resize: 'vertical' }} />
          </div>
          <div>
            <label style={labelStyle}>Ideal company culture / type</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {COMPANY_CULTURE_OPTIONS.map(opt => (
                <button key={opt} onClick={() => setIntake(p => ({ ...p, companyCulture: opt }))} style={{
                  ...btnOutline, fontSize: 12, padding: '9px 12px',
                  ...(intake.companyCulture === opt ? { border: `1.5px solid ${warmAccent}`, color: warmAccent, background: `${warmAccent}10` } : {}),
                }}>{opt}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>Who should see this profile?</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {TARGET_AUDIENCES.map(aud => (
                <button key={aud} onClick={() => setIntake(p => ({ ...p, targetAudience: aud }))} style={{
                  ...btnOutline, fontSize: 12, padding: '9px 12px',
                  ...(intake.targetAudience === aud ? { border: `1.5px solid ${warmAccent}`, color: warmAccent, background: `${warmAccent}10` } : {}),
                }}>{aud}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>What should this profile produce?</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {GOALS.map(g => (
                <button key={g} onClick={() => setIntake(p => ({ ...p, goal: g }))} style={{
                  ...btnOutline, fontSize: 12, padding: '9px 12px',
                  ...(intake.goal === g ? { border: `1.5px solid ${warmAccent}`, color: warmAccent, background: `${warmAccent}10` } : {}),
                }}>{g}</button>
              ))}
            </div>
          </div>
          <div>
            <label style={labelStyle}>Roles, tasks, or industries to avoid</label>
            <textarea value={intake.dislikes} onChange={e => setIntake(p => ({ ...p, dislikes: e.target.value }))} rows={2} placeholder="e.g. No on-call/support-heavy roles" style={{ ...inputStyle, resize: 'vertical' }} />
          </div>
          <div>
            <label style={labelStyle}>Contact info & external links</label>
            <input value={intake.externalLinks} onChange={e => setIntake(p => ({ ...p, externalLinks: e.target.value }))} placeholder="Portfolio, email, GitHub" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>Current headline, if any (optional, AI will improve it)</label>
            <input value={intake.currentHeadline} onChange={e => setIntake(p => ({ ...p, currentHeadline: e.target.value }))} style={inputStyle} />
          </div>
        </div>

        {error && <p style={{ fontSize: 13, color: t.danger, marginTop: 16 }}>{error}</p>}

        <button onClick={submitIntake} disabled={!isIntakeValid || saving} style={{ ...btnPrimary, marginTop: 20, opacity: (!isIntakeValid || saving) ? 0.6 : 1, width: '100%' }}>
          {generating ? '✨ Generating your optimization…' : saving ? 'Saving…' : '✨ Generate My Optimization'}
        </button>
      </div>
    );
  }

  // ── WIZARD VIEW ────────────────────────────────────────────────────────────────
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
        <button onClick={() => setView('list')} style={{ ...btnOutline, fontSize: 13, padding: '7px 14px' }}>← All Profiles</button>
        <button onClick={editAnswers} style={{ ...btnOutline, fontSize: 13, padding: '7px 14px' }}>✏️ Edit Answers</button>
        <button onClick={() => generate()} disabled={generating} style={{ ...btnOutline, fontSize: 13, padding: '7px 14px', opacity: generating ? 0.6 : 1 }}>
          {generating ? '⏳ Regenerating…' : '🔄 Regenerate All'}
        </button>
      </div>

      {error && (
        <div style={{ background: `${t.danger}10`, border: `1px solid ${t.danger}30`, borderRadius: 10, padding: '12px 14px', marginBottom: 16, fontSize: 13, color: t.danger }}>
          {error}
        </div>
      )}

      {activeProfile?.generated?.strategy && (
        <div style={{ ...card, marginBottom: 20, background: `${t.accent}08`, border: `1px solid ${t.accent}30` }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: t.accent, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>🎯 Your LinkedIn Strategy</div>
          <p style={{ fontSize: 14, color: t.text, lineHeight: 1.7, margin: 0 }}>{activeProfile.generated.strategy}</p>
        </div>
      )}

      <div style={{ ...card, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{activeProfile?.label}: LinkedIn Strength Score</span>
          <span style={{ fontSize: 14, fontWeight: 800, color: t.accent }}>{doneCount}/{STEPS.length} complete</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: t.border, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct}%`, background: t.accent, borderRadius: 4, transition: 'width 0.3s' }} />
        </div>
      </div>

      <style>{`@media(max-width:768px){.li-opt-grid{grid-template-columns:1fr!important;}}`}</style>
      <div className="li-opt-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(220px,280px) 1fr', gap: 20, alignItems: 'start' }}>
        <div style={{ ...card, padding: 8, display: 'flex', flexDirection: 'column', gap: 2 }}>
          {STEPS.map(s => {
            const done = !!activeProfile?.generated?.steps?.[s.key]?.done;
            const isActive = s.key === activeStepKey;
            return (
              <button key={s.key} onClick={() => setActiveStepKey(s.key)} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10,
                border: 'none', background: isActive ? `${t.accent}15` : 'transparent',
                color: isActive ? t.accent : t.text, cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 13, fontWeight: isActive ? 700 : 500, textAlign: 'left', width: '100%',
              }}>
                <span style={{ fontSize: 16 }}>{s.icon}</span>
                <span style={{ flex: 1 }}>{s.label}</span>
                {done && <span style={{ color: t.success || '#22C55E', fontSize: 14 }}>✓</span>}
              </button>
            );
          })}
        </div>

        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <span style={{ fontSize: 22 }}>{active.icon}</span>
            <h3 style={{ fontSize: 17, fontWeight: 800, color: t.text, margin: 0 }}>{active.label}</h3>
            {active.ai && <span style={{ background: `${t.accent}15`, color: t.accent, fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20 }}>🧠 Prompt-Engineered AI</span>}
          </div>
          <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.6, marginBottom: 16 }}>{active.why}</p>

          {!active.ai && !active.special && stepState.tip && (
            <div style={{ background: `${t.accent}10`, border: `1px solid ${t.accent}30`, borderRadius: 10, padding: '12px 14px', marginBottom: 16, fontSize: 13, color: t.text, lineHeight: 1.6 }}>
              💡 <strong>Personalized tip:</strong> {stepState.tip}
            </div>
          )}

          {active.special === true && active.key === 'portfolio_projects' && (
            <div style={{ marginBottom: 16 }}>
              {!activeProfile?.generated?.portfolioProjects?.length ? (
                <p style={{ fontSize: 13, color: t.textMuted }}>Generate this profile to see 5 project ideas tailored to your niche.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {activeProfile.generated.portfolioProjects.map((proj, i) => (
                    <div key={i} onClick={() => setOpenProjectIdx(i)} style={{ border: `1px solid ${t.border}`, borderRadius: 10, padding: '14px 16px', cursor: 'pointer', background: t.bgCard }}>
                      <div style={{ fontSize: 14, fontWeight: 700, color: t.text, marginBottom: 4 }}>{proj.title}</div>
                      <div style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.5 }}>{proj.description}</div>
                      <div style={{ fontSize: 12, color: t.accent, fontWeight: 600, marginTop: 8 }}>Click to view AI prompt →</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {active.guide && (
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Checklist</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {active.guide.map((g, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, color: t.text, lineHeight: 1.5 }}>
                    <span style={{ color: t.accent, flexShrink: 0 }}>•</span><span>{g}</span>
                  </div>
                ))}
              </div>
              {active.avoid && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: t.danger, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Avoid</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {active.avoid.map((g, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, fontSize: 13, color: t.textMuted, lineHeight: 1.5 }}>
                        <span style={{ color: t.danger, flexShrink: 0 }}>✕</span><span>{g}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {active.ai && (
            <div style={{ marginBottom: 16 }}>
              <textarea
                value={draftText}
                onChange={e => setDraftText(e.target.value)}
                onBlur={() => saveStep({ content: draftText })}
                rows={active.key === 'summary' ? 18 : active.key === 'experience' ? 14 : 5}
                placeholder="Content will appear here after generation. Feel free to edit before copying."
                style={{ width: '100%', padding: 12, borderRadius: 10, border: `1px solid ${t.border}`, background: t.bgCard, color: t.text, fontSize: 13, lineHeight: 1.6, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
              />
              <button onClick={copyText} style={{ ...btnOutline, marginTop: 10, fontSize: 13, padding: '9px 16px' }}>
                {copied ? '✅ Copied!' : '📋 Copy to Clipboard'}
              </button>
            </div>
          )}

          <button onClick={toggleDone} style={
            stepState.done
              ? { ...btnOutline, border: `1.5px solid ${t.success || '#22C55E'}`, color: t.success || '#22C55E' }
              : btnOutline
          }>
            {stepState.done ? '✓ Marked Done (Click to Undo)' : 'Mark as Done'}
          </button>
        </div>
      </div>

      {openProjectIdx !== null && activeProfile?.generated?.portfolioProjects?.[openProjectIdx] && (
        <div onClick={() => setOpenProjectIdx(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ ...card, maxWidth: 560, width: '100%', maxHeight: '80vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 800, color: t.text, margin: 0 }}>{activeProfile.generated.portfolioProjects[openProjectIdx].title}</h3>
              <button onClick={() => setOpenProjectIdx(null)} style={{ background: 'none', border: 'none', color: t.textMuted, fontSize: 20, cursor: 'pointer', lineHeight: 1 }}>×</button>
            </div>
            <p style={{ fontSize: 13, color: t.textMuted, marginBottom: 16, lineHeight: 1.6 }}>{activeProfile.generated.portfolioProjects[openProjectIdx].description}</p>
            <div style={{ fontSize: 12, fontWeight: 700, color: t.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>AI Prompt: copy into ChatGPT or Claude</div>
            <div style={{ background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 10, padding: 14, fontSize: 13, color: t.text, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {activeProfile.generated.portfolioProjects[openProjectIdx].prompt}
            </div>
            <button onClick={() => {
              navigator.clipboard.writeText(activeProfile.generated.portfolioProjects[openProjectIdx].prompt);
              setPromptCopied(true);
              setTimeout(() => setPromptCopied(false), 2000);
            }} style={{ ...btnPrimary, marginTop: 14, width: '100%' }}>
              {promptCopied ? '✅ Copied!' : '📋 Copy Prompt'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
