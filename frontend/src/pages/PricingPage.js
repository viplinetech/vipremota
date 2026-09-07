import React, { useState, useEffect } from 'react';
import BrandLogo from '../components/BrandLogo';
import { useNavigate } from 'react-router-dom';
import { COMPARE } from '../data/planComparison';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const T = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', bgCardHover: '#111E33',
    border: '#1A2940', borderHover: '#2A4060',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.12)',
    gold: '#F59E0B', goldBg: 'rgba(245,158,11,0.12)',
    success: '#22C55E', successBg: 'rgba(34,197,94,0.1)',
    nav: '#080F1F', navBorder: '#0F1E35',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', bgCardHover: '#F4F7FF',
    border: '#E2E8F0', borderHover: '#CBD5E1',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)',
    gold: '#D97706', goldBg: 'rgba(217,119,6,0.1)',
    success: '#16A34A', successBg: 'rgba(22,163,74,0.08)',
    nav: '#FFFFFF', navBorder: '#E2E8F0',
  },
};

const PLANS = [
  {
    id: 'free',
    name: 'Free Trial',
    price: '₦0',
    period: '{trialDays} days, full Pro access',
    badge: '🎁 Try Pro Free',
    color: 'accent',
    cta: 'Start Free Trial',
    ctaStyle: 'outline',
    features: [
      'Full Pro access for 7 days',
      'Unlimited job matches',
      'Unlimited job saves',
      'AI CV Builder ({cvLimit} during trial)',
      'AI Cover Letter Builder ({clLimit} during trial)',
      'Email Job Alerts',
      'LinkedIn Profile Optimizer',
      'No credit card required',
    ],
    missing: ['Upwork Optimizer (Elite only)', 'Zoom coaching (Elite only)'],
  },
  {
    id: 'basic',
    name: 'Basic',
    price: '₦2,000',
    period: 'per month',
    badge: null,
    color: 'accent',
    cta: 'Get Started',
    ctaStyle: 'outline',
    features: [
      'Unlimited job matches',
      'Unlimited job saves',
      'Full profile & onboarding',
      'Referral credits',
      'Access to all job categories',
      'AI CV Builder ({cvLimit}/month)',
      'AI Cover Letter Builder ({clLimit}/month)',
      'Email Job Alerts',
      'Email support',
    ],
    missing: ['LinkedIn Optimizer', 'Upwork Optimizer', 'Zoom coaching'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '₦5,000',
    period: 'per month',
    badge: 'Most Popular',
    color: 'accent',
    cta: 'Go Pro',
    ctaStyle: 'filled',
    features: [
      'Everything in Basic',
      'AI CV Builder ({cvLimit}/month)',
      'AI Cover Letter Builder ({clLimit}/month)',
      'Priority Email Job Alerts 🔔',
      'LinkedIn Profile Optimizer 💼',
      'Priority job matching',
      'Priority support',
    ],
    missing: ['Upwork Optimizer (Elite only)', 'Zoom coaching (Elite only)'],
  },
  {
    id: 'elite',
    name: 'Elite',
    price: '₦10,000',
    period: 'per month',
    badge: '👑 Best Value',
    color: 'gold',
    cta: 'Go Elite',
    ctaStyle: 'gold',
    features: [
      'Everything in Pro',
      'AI CV Builder ({cvLimit}/month)',
      'AI Cover Letter Builder ({clLimit}/month)',
      'Upwork Profile Optimizer 🟢',
      'Monthly group Zoom coaching',
      'Verified profile badge',
      '1-on-1 career consultation',
      'WhatsApp group access',
      'Early access to new features',
      'Dedicated job match alerts',
    ],
    missing: [],
  },
];

const FAQ = [
  {
    q: 'Do I need a credit card for the free trial?',
    a: 'No. The {trialDays}-day free trial requires only a WhatsApp OTP verification. No payment details needed until you decide to subscribe.',
  },
  {
    q: 'Can I cancel at any time?',
    a: 'Yes. You can cancel your subscription anytime from your dashboard. Your access continues until the end of your current billing period.',
  },
  {
    q: 'What happens when I upgrade my plan?',
    a: 'Your new plan starts immediately on the upgrade date. You are charged the full new plan price, and your next billing date is one month from the upgrade date.',
  },
  {
    q: 'Are the jobs verified?',
    a: 'Yes. VipRemota manually vets every job listing. We do not scrape unverified boards: each opportunity is checked before it reaches your dashboard.',
  },
  {
    q: 'What currency are the jobs paid in?',
    a: 'All jobs on VipRemota pay in USD or other foreign currencies, so your earnings are protected from naira fluctuations.',
  },
  {
    q: 'Can I earn money by referring others?',
    a: 'Yes. You earn ₦200 in credits for every person who signs up and becomes an active subscriber using your referral code. Credits apply toward your subscription.',
  },
  {
    q: 'What is the AI CV Builder?',
    a: 'Available on all plans, with a monthly generation allowance that grows with your plan: {basicCv} CVs and {basicCl} cover letters on Basic, {proCv} and {proCl} on Pro, {eliteCv} and {eliteCl} on Elite. Select a job and our AI instantly generates a tailored, ATS-optimised CV for that specific role, with real keyword scoring and professional formatting.',
  },
  {
    q: 'What is the LinkedIn Profile Optimizer?',
    a: 'Available on Pro and Elite plans. Our AI rewrites your LinkedIn headline, summary, and experience sections to attract remote-first recruiters and increase your profile visibility. It also identifies skill gaps based on your target roles.',
  },
  {
    q: 'What is the Upwork Profile Optimizer?',
    a: 'Available exclusively on the Elite plan. Our AI rewrites your Upwork bio, helps you craft winning proposals, suggests your optimal hourly rate, and positions you in the right niche to win more contracts from international clients.',
  },
  {
    q: 'What is the Zoom coaching on Elite?',
    a: 'Elite members get access to a monthly group Zoom session where career experts walk through remote job strategies, interview prep, and profile optimisation specifically for African professionals.',
  },
];

export default function PricingPage() {
  const navigate = useNavigate();
  const { resolved: themeMode, toggle: toggleTheme } = useTheme();
  const [openFaq, setOpenFaq] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  useEffect(() => { setIsLoggedIn(!!localStorage.getItem('vr-token')); }, []);
  const t = T[themeMode];

  useEffect(() => {
    document.title = 'Pricing: VipRemota';
  }, []);

  const [dynamicPlans,    setDynamicPlans]    = useState(PLANS);
  const [dynamicFaqs,    setDynamicFaqs]    = useState(FAQ);
  const [trialDays,      setTrialDays]      = useState('7');
  const [referralCredit, setReferralCredit] = useState('200');
  const [billingPeriod,  setBillingPeriod]  = useState('monthly');
  const [quarterlyDisc,  setQuarterlyDisc]  = useState(17);
  const [annualDisc,     setAnnualDisc]     = useState(25);
  const [couponInput,    setCouponInput]    = useState('');
  const [couponStatus,   setCouponStatus]   = useState(null); // null | {valid, discount, message, influencer_id}
  const [couponLoading,  setCouponLoading]  = useState(false);
  const [footerSettings, setFooterSettings] = useState({
    company_name:     'Vipline Technologies Limited',
    footer_copyright: '',
    support_email:    'support@vipremota.com',
  });
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());
  // Real, admin-configurable CV/Cover Letter monthly caps - fetched live,
  // never hardcoded, so an admin override in plans_json shows up here
  // immediately with no frontend deploy needed.
  const [planLimits, setPlanLimits] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/api/cv/plan-limits`);
        if (res.ok) {
          const data = await res.json();
          setPlanLimits(data.limits || null);
        }
      } catch {}
    })();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/api/settings`);
        if (!res.ok) return;
        const data = await res.json();
        const s = data.settings || {};
        setSiteSettings(s);
        setCachedSettings(s);
        if (s.trial_days)           setTrialDays(String(s.trial_days));
        setFooterSettings(prev => ({
          ...prev,
          company_name:     s.company_name     || prev.company_name,
          footer_copyright: s.footer_copyright || prev.footer_copyright,
          support_email:    s.support_email    || prev.support_email,
        }));
        if (s.referral_credit)      setReferralCredit(String(s.referral_credit));
        if (s.quarterly_discount_pct) setQuarterlyDisc(Number(s.quarterly_discount_pct));
        if (s.annual_discount_pct)    setAnnualDisc(Number(s.annual_discount_pct));

        // Load plans
        if (s.plans_json) {
          try {
            // /api/settings auto-parses plans_json server-side, so s.plans_json
            // already arrives as an object - re-parsing a non-string throws and
            // was silently swallowed below, which is why admin edits never showed.
            const parsed = typeof s.plans_json === 'string' ? JSON.parse(s.plans_json) : s.plans_json;
            const planArray = [
              // Free trial: id/badge/cta/color/period stay fixed (drive
              // routing elsewhere in the app), but the feature list comes
              // from the admin's "trial" entry when present so it's no
              // longer permanently hardcoded.
              parsed.trial ? { ...PLANS[0], features: (parsed.trial.features || PLANS[0].features) } : PLANS[0],
              // Then dynamic plans from admin
              ...Object.entries(parsed).filter(([id]) => id !== 'trial').map(([id, plan]) => ({
                id,
                name:     plan.name,
                price:    '₦' + Number(plan.price || 0).toLocaleString('en-NG'),
                period:   'per month',
                badge:    plan.popular ? 'Most Popular' : id === 'elite' ? '👑 Best Value' : null,
                color:    id === 'elite' ? 'gold' : 'accent',
                cta:      id === 'elite' ? 'Go Elite' : id === 'pro' ? 'Go Pro' : 'Get Started',
                ctaStyle: id === 'elite' ? 'gold' : id === 'pro' ? 'filled' : 'outline',
                features: (plan.features || []),
                missing:  [],
              }))
            ];
            setDynamicPlans(planArray);
          } catch(e) {}
        }

        // Load FAQs
        if (s.faqs_json) {
          try {
            const parsed = typeof s.faqs_json === 'string' ? JSON.parse(s.faqs_json) : s.faqs_json;
            const active = parsed.filter(f => f.active !== false);
            if (active.length) setDynamicFaqs(active.map(f => ({ q: f.q, a: f.a })));
          } catch(e) {}
        }
      } catch(e) {}
    })();
  }, []);

  // ── Template substitution - fills {trialDays}, {cvLimit}, {clLimit}, and
  // the per-plan FAQ tokens from live-fetched values, never a hardcoded
  // number baked into the copy itself. Safe no-op on any string with no
  // matching placeholder (admin-authored feature text, etc). ──
  const fillTemplate = (str, planId) => {
    if (typeof str !== 'string') return str;
    const limits = planLimits?.[planId === 'free' ? 'trial' : planId] || {};
    return str
      .replace(/\{trialDays\}/g, trialDays)
      .replace(/\{cvLimit\}/g, limits.cv ?? 'N/A')
      .replace(/\{clLimit\}/g, limits.coverletter ?? 'N/A')
      .replace(/\{basicCv\}/g, planLimits?.basic?.cv ?? 'N/A')
      .replace(/\{basicCl\}/g, planLimits?.basic?.coverletter ?? 'N/A')
      .replace(/\{proCv\}/g, planLimits?.pro?.cv ?? 'N/A')
      .replace(/\{proCl\}/g, planLimits?.pro?.coverletter ?? 'N/A')
      .replace(/\{eliteCv\}/g, planLimits?.elite?.cv ?? 'N/A')
      .replace(/\{eliteCl\}/g, planLimits?.elite?.coverletter ?? 'N/A');
  };

  // ── The AI CV/Cover Letter Builder feature lines are ALWAYS generated
  // from the real live limits, never from admin-typed free text - this is
  // what makes it impossible for the displayed number to drift from what's
  // actually enforced. Any legacy "AI CV Builder"/"AI Cover Letter
  // Builder" line an admin might still have in their saved features array
  // is filtered out so it can never show twice or show a stale number. ──
  const getDisplayFeatures = (plan) => {
    const limits = planLimits?.[plan.id === 'free' ? 'trial' : plan.id];
    const custom = (plan.features || []).filter(f => !/AI (CV|Cover Letter) Builder/i.test(f));
    if (!limits) return custom;
    const suffix = plan.id === 'free' ? 'during trial' : '/month';
    const fmt = (n) => n === -1 ? 'Unlimited' : `${n}${suffix === '/month' ? suffix : ` ${suffix}`}`;
    return [
      `AI CV Builder (${fmt(limits.cv)})`,
      `AI Cover Letter Builder (${fmt(limits.coverletter)})`,
      ...custom,
    ];
  };

  // ── BILLING PERIOD HELPERS ──────────────────────────────────────────────────
  const PERIOD_MONTHS = { monthly: 1, quarterly: 3, annual: 12 };

  const computePrice = (baseMonthlyPrice) => {
    if (!baseMonthlyPrice || baseMonthlyPrice === 0) return { display: '₦0', total: 0, saving: 0, perMonth: 0 };
    const months = PERIOD_MONTHS[billingPeriod];
    const disc = billingPeriod === 'quarterly' ? quarterlyDisc : billingPeriod === 'annual' ? annualDisc : 0;
    const total = Math.round(baseMonthlyPrice * months * (1 - disc / 100));
    const original = baseMonthlyPrice * months;
    const saving = original - total;
    const perMonth = Math.round(total / months);
    return {
      display: '₦' + total.toLocaleString('en-NG'),
      perMonth: '₦' + perMonth.toLocaleString('en-NG') + '/mo',
      saving: saving > 0 ? '₦' + saving.toLocaleString('en-NG') : null,
      total,
      months,
      disc,
    };
  };

  const getPlanBasePrice = (plan) => {
    const prices = { basic: 2000, pro: 5000, elite: 10000, free: 0 };
    // Try to extract from plan.price string e.g. "₦2,000"
    if (plan.price) {
      const num = parseInt(plan.price.replace(/[₦,]/g, ''));
      if (!isNaN(num)) return num;
    }
    return prices[plan.id] || 0;
  };

  // ── Validate coupon code ───────────────────────────────────────────────────
  const validateCoupon = async () => {
    const code = couponInput.toUpperCase().trim();
    if (!code) return;
    setCouponLoading(true);
    setCouponStatus(null);
    try {
      const token = localStorage.getItem('vr-token');
      const res = await fetch(`${API}/coupon/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ coupon_code: code }),
      });
      const data = await res.json();
      if (res.ok && data.valid) {
        setCouponStatus({ valid: true, discount: data.discount_pct, influencer_id: data.influencer_id, code, message: `✅ Code applied! ${data.discount_pct}% off your first payment.` });
      } else {
        setCouponStatus({ valid: false, message: '❌ ' + (data.message || 'Invalid coupon code.') });
      }
    } catch {
      setCouponStatus({ valid: false, message: '❌ Could not validate code. Try again.' });
    } finally {
      setCouponLoading(false);
    }
  };

  const S = {
    page: { minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" },
    nav: {
      background: t.nav, borderBottom: `1px solid ${t.navBorder}`,
      padding: '0 32px', height: 64, display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 100,
    },
    logo: { fontWeight: 800, fontSize: 20, color: t.accent, cursor: 'pointer', letterSpacing: '-0.5px' },
    navLinks: { display: 'flex', alignItems: 'center', gap: 8 },
    navLink: { background: 'none', border: 'none', color: t.textMuted, fontSize: 14, cursor: 'pointer', padding: '8px 12px', borderRadius: 8 },
    navCta: { background: t.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '8px 18px', fontSize: 14, fontWeight: 600, cursor: 'pointer' },
    themeBtn: { background: 'none', border: `1px solid ${t.border}`, borderRadius: 8, color: t.textMuted, cursor: 'pointer', padding: '6px 10px', fontSize: 14 },

    hero: { textAlign: 'center', padding: '72px 24px 48px' },
    eyebrow: { display: 'inline-block', background: t.accentBg, color: t.accent, borderRadius: 20, padding: '4px 14px', fontSize: 12, fontWeight: 600, letterSpacing: '0.05em', marginBottom: 20, textTransform: 'uppercase' },
    heroTitle: { fontSize: 'clamp(32px, 5vw, 52px)', fontWeight: 800, lineHeight: 1.15, margin: '0 0 16px', letterSpacing: '-1px' },
    heroSub: { fontSize: 18, color: t.textMuted, maxWidth: 520, margin: '0 auto 12px', lineHeight: 1.6 },
    heroNote: { fontSize: 13, color: t.textFaint },

    grid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
      // Extra top padding + column gap give the popular card's scale/lift
      // transform room to breathe without visually clipping into the
      // section above it or crowding its neighbors.
      gap: 28, maxWidth: 1100, margin: '0 auto', padding: '24px 24px 80px',
      alignItems: 'stretch',
    },
    card: (plan, isGold) => ({
      background: plan.popular ? `linear-gradient(160deg, ${t.accent}, #1E3A8A)` : t.bgCard,
      border: `1px solid ${plan.popular ? 'transparent' : isGold ? t.gold : t.border}`,
      borderRadius: 20,
      // Popular card gets less top padding - the badge itself already sits
      // half-in/half-out of the top edge, so the same 28px used everywhere
      // else left a noticeably dead gap of empty space underneath it.
      padding: plan.popular ? '20px 24px 28px' : '28px 24px',
      position: 'relative',
      display: 'flex', flexDirection: 'column',
      // The popular card gets a real elevated, color-matched drop shadow
      // (not just a soft ambient glow) - that's what makes it read as
      // physically closer/forward, on top of the CSS scale transform.
      boxShadow: plan.popular
        ? `0 24px 48px -12px ${t.accent}66, 0 8px 20px -4px rgba(0,0,0,0.25)`
        : isGold ? `0 0 40px rgba(245,158,11,0.1)` : 'none',
    }),
    // "Most Popular" gets its own distinct, conspicuous treatment,
    // deliberately different from the card's own accent color so it pops
    // rather than blending in. Chosen over "Recommended": social-proof
    // framing ("other people picked this") converts better than
    // authority-framing on a pricing page with 3-4 similar tiers, and this
    // is the exact language every major SaaS pricing page already
    // converges on (Stripe, Slack, Notion) for the anchor/default tier.
    // Solid white + a gold star, not a gold gradient - a gold-on-blue
    // gradient badge reads muddy/low-contrast against the Pro card's own
    // blue background; white is the highest-contrast, crispest option
    // against it and still reads as "special" via the gold ring + star.
    popularBadge: {
      position: 'absolute', top: -13, left: '50%', transform: 'translateX(-50%)',
      background: '#FFFFFF',
      color: '#1E3A8A', fontSize: 12, fontWeight: 800, borderRadius: 20,
      padding: '6px 16px 6px 12px', whiteSpace: 'nowrap', letterSpacing: '0.03em',
      display: 'flex', alignItems: 'center', gap: 5,
      border: '2px solid #F59E0B',
      boxShadow: '0 3px 10px rgba(0,0,0,0.25)',
      zIndex: 2,
    },
    badge: (isGold) => ({
      position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)',
      background: isGold ? t.gold : t.accent,
      color: '#fff', fontSize: 11, fontWeight: 700, borderRadius: 20,
      padding: '3px 12px', whiteSpace: 'nowrap', letterSpacing: '0.04em',
    }),
    planName: (popular) => ({ fontSize: 13, fontWeight: 700, color: popular ? 'rgba(255,255,255,0.65)' : t.textMuted, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }),
    planPrice: { fontSize: 36, fontWeight: 800, letterSpacing: '-1px', marginBottom: 2 },
    planPeriod: (popular) => ({ fontSize: 13, color: popular ? 'rgba(255,255,255,0.55)' : t.textFaint, marginBottom: 20 }),
    divider: (popular) => ({ height: 1, background: popular ? 'rgba(255,255,255,0.15)' : t.border, margin: '20px 0' }),
    featureList: { listStyle: 'none', padding: 0, margin: '0 0 20px', flex: 1 },
    featureItem: (missing, popular) => ({
      display: 'flex', alignItems: 'flex-start', gap: 10,
      fontSize: 14, color: popular ? (missing ? 'rgba(255,255,255,0.35)' : '#fff') : (missing ? t.textFaint : t.text),
      marginBottom: 10, lineHeight: 1.4,
      textDecoration: missing ? 'none' : 'none',
    }),
    checkIcon: (missing, isGold, popular) => ({
      width: 16, height: 16, minWidth: 16, borderRadius: '50%',
      background: popular ? (missing ? 'transparent' : 'rgba(255,255,255,0.18)') : (missing ? 'transparent' : isGold ? t.goldBg : t.accentBg),
      color: popular ? (missing ? 'rgba(255,255,255,0.35)' : '#fff') : (missing ? t.textFaint : isGold ? t.gold : t.accent),
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 10, fontWeight: 800, marginTop: 1,
      border: missing ? `1px solid ${popular ? 'rgba(255,255,255,0.25)' : t.border}` : 'none',
    }),
    ctaBtn: (style, isGold, popular) => {
      // The popular card is already filled blue - a same-color "filled"
      // button on top of it would disappear. Invert to solid white so the
      // CTA stays the clear, high-contrast focal point.
      if (popular) return { background: '#fff', color: '#1E3A8A', border: 'none', borderRadius: 10, padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%', boxShadow: '0 4px 14px rgba(0,0,0,0.2)' };
      if (style === 'filled') return { background: t.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%' };
      if (style === 'gold') return { background: `linear-gradient(135deg, ${t.gold}, #F97316)`, color: '#fff', border: 'none', borderRadius: 10, padding: '12px 0', fontSize: 14, fontWeight: 700, cursor: 'pointer', width: '100%', boxShadow: `0 6px 18px ${t.gold}40` };
      return { background: 'transparent', color: t.text, border: `1px solid ${t.border}`, borderRadius: 10, padding: '12px 0', fontSize: 14, fontWeight: 600, cursor: 'pointer', width: '100%' };
    },

    // Comparison strip
    compareBar: { background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 16, maxWidth: 800, margin: '0 auto 80px', overflow: 'hidden' },
    compareTitle: { textAlign: 'center', fontSize: 22, fontWeight: 700, marginBottom: 32 },
    compareRow: (head) => ({
      display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr 1fr',
      padding: '12px 24px', borderBottom: `1px solid ${t.border}`,
      background: head ? t.bg : 'transparent', fontSize: head ? 12 : 14,
      fontWeight: head ? 700 : 400, color: head ? t.textMuted : t.text,
      textTransform: head ? 'uppercase' : 'none', letterSpacing: head ? '0.06em' : 0,
    }),
    compareCell: { textAlign: 'center' },

    // FAQ
    faqSection: { maxWidth: 720, margin: '0 auto', padding: '0 24px 80px' },
    faqTitle: { textAlign: 'center', fontSize: 26, fontWeight: 700, marginBottom: 32 },
    faqItem: { borderBottom: `1px solid ${t.border}`, padding: '0' },
    faqQ: { width: '100%', background: 'none', border: 'none', color: t.text, textAlign: 'left', padding: '18px 0', fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
    faqA: { fontSize: 14, color: t.textMuted, lineHeight: 1.7, paddingBottom: 18 },

    // Footer strip
    footerStrip: { borderTop: `1px solid ${t.border}`, padding: '32px 24px', textAlign: 'center' },
    footerText: { color: t.textFaint, fontSize: 13 },
    footerLink: { color: t.accent, cursor: 'pointer', background: 'none', border: 'none', fontSize: 13, textDecoration: 'underline' },
  };


  return (
    <div style={S.page}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      <style>{`
        @keyframes vr-badge-glow {
          0%, 100% { box-shadow: 0 3px 10px rgba(0,0,0,0.25), 0 0 0 0 rgba(245,158,11,0.5); }
          50%      { box-shadow: 0 3px 10px rgba(0,0,0,0.25), 0 0 0 5px rgba(245,158,11,0); }
        }
        @keyframes vr-badge-star { 0%,100% { transform: rotate(0deg) scale(1); } 50% { transform: rotate(-8deg) scale(1.12); } }
        .vr-popular-badge { animation: vr-badge-glow 2.6s ease-in-out infinite; }
        .vr-popular-badge svg { animation: vr-badge-star 1.8s ease-in-out infinite; transform-origin: center; }

        /* Cards: every card lifts on hover, the popular one sits permanently
           forward and elevated so it reads as "the" choice at a glance, not
           just via a badge someone might not even notice at a scan. */
        .vr-pricing-card { transition: transform 0.25s cubic-bezier(.2,.8,.2,1), box-shadow 0.25s ease, border-color 0.25s ease; }
        .vr-pricing-card:hover { transform: translateY(-6px); }
        .vr-pricing-card--popular { transform: scale(1.045) translateY(-4px); z-index: 3; }
        .vr-pricing-card--popular:hover { transform: scale(1.045) translateY(-10px); }
        @media (max-width: 900px) {
          .vr-pricing-card--popular { transform: none; }
          .vr-pricing-card--popular:hover { transform: translateY(-6px); }
        }

        .vr-cta-btn { transition: transform 0.15s ease, filter 0.15s ease, box-shadow 0.15s ease; }
        .vr-cta-btn:hover { transform: translateY(-2px); filter: brightness(1.08); }
        .vr-cta-btn:active { transform: translateY(0); }

        .vr-hero-glow {
          position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 0;
        }
      `}</style>

      {/* NAV */}
      <nav style={S.nav}>
        <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} style={S.logo} />
        <div style={S.navLinks}>
          <button style={S.navLink} onClick={() => navigate('/')}>Home</button>
          <button style={S.themeBtn} onClick={toggleTheme}>{themeMode === 'dark' ? '☀️' : '🌙'}</button>
          {isLoggedIn
            ? <button style={S.navCta} onClick={() => navigate('/dashboard')}>Dashboard →</button>
            : <button style={S.navCta} onClick={() => navigate('/register')}>Get Started Free</button>}
        </div>
      </nav>

      {/* HERO */}
      <div style={{ ...S.hero, position: 'relative', overflow: 'hidden' }}>
        <div className="vr-hero-glow">
          <div style={{ position:'absolute', top:-120, left:'50%', transform:'translateX(-50%)', width:600, height:400, borderRadius:'50%', background:`radial-gradient(ellipse at center, ${t.accent}${themeMode==='dark'?'33':'1a'}, transparent 70%)`, filter:'blur(10px)' }}/>
        </div>
        <div style={{ position:'relative', zIndex:1 }}>
          <span style={S.eyebrow}>Simple Pricing</span>
          <h1 style={S.heroTitle}>
            Invest in your career.<br />
            <span style={{ color: t.accent }}>Pay in naira. Earn in dollars.</span>
          </h1>
          <p style={S.heroSub}>Start free for {trialDays} days. No credit card, no stress. Upgrade whenever you're ready.</p>
          <p style={S.heroNote}>All plans include WhatsApp OTP verification · Secure · Cancel anytime</p>
        </div>
      </div>

      {/* BILLING PERIOD TOGGLE */}
      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:16, marginBottom:48 }}>
        <div style={{
          display:'flex', background:t.bgCard, border:`1px solid ${t.border}`,
          borderRadius:14, padding:4, gap:2,
        }}>
          {[
            { id:'monthly',   label:'Monthly',   sub:null },
            { id:'quarterly', label:'Quarterly', sub:`Save ${quarterlyDisc}%` },
            { id:'annual',    label:'Annual',    sub:`Save ${annualDisc}%` },
          ].map(opt => (
            <button key={opt.id} onClick={() => setBillingPeriod(opt.id)}
              style={{
                padding:'10px 22px', borderRadius:11, border:'none', cursor:'pointer',
                fontSize:14, fontWeight:billingPeriod===opt.id?700:500, fontFamily:'inherit',
                background:billingPeriod===opt.id?t.accent:'none',
                color:billingPeriod===opt.id?'#fff':t.textMuted,
                transition:'all 0.2s', position:'relative',
              }}>
              {opt.label}
              {opt.sub && (
                <span style={{
                  display:'block', fontSize:10, fontWeight:700,
                  color:billingPeriod===opt.id?'rgba(255,255,255,0.8)':t.success,
                  marginTop:1,
                }}>{opt.sub}</span>
              )}
            </button>
          ))}
        </div>
        {billingPeriod !== 'monthly' && (
          <div style={{
            display:'flex', alignItems:'center', gap:8,
            background:t.successBg, border:`1px solid ${t.success}`,
            borderRadius:20, padding:'6px 16px', fontSize:13, color:t.success, fontWeight:600,
          }}>
            🎉 {billingPeriod === 'annual' ? `${annualDisc}% off, that's ${annualDisc === 25 ? '3 months free' : `${annualDisc}% savings`}` : `${quarterlyDisc}% off when you pay quarterly`}
          </div>
        )}
      </div>

      {/* ── COUPON CODE INPUT ── */}
      <div style={{ maxWidth:480, margin:'0 auto 40px', padding:'0 24px' }}>
        <div style={{ background:t.bgCard, border:`1px solid ${couponStatus?.valid ? t.success : t.border}`, borderRadius:14, padding:'16px 18px' }}>
          <p style={{ fontSize:13, fontWeight:700, color:t.text, marginBottom:10 }}>🏷️ Have a discount coupon code?</p>
          <div style={{ display:'flex', gap:8 }}>
            <input
              value={couponInput}
              onChange={e=>{ setCouponInput(e.target.value.toUpperCase()); setCouponStatus(null); }}
              placeholder="Enter coupon code e.g. LINDA20"
              style={{
                flex:1, background:t.bg, border:`1px solid ${couponStatus?.valid ? t.success : couponStatus?.valid === false ? t.danger : t.border}`,
                borderRadius:10, padding:'10px 14px', color:t.text, fontSize:13,
                fontFamily:'inherit', fontWeight:600, letterSpacing:1, outline:'none',
              }}
              onKeyDown={e=>e.key==='Enter'&&validateCoupon()}
            />
            <button onClick={validateCoupon} disabled={couponLoading||!couponInput.trim()} style={{
              background:t.accent, color:'#fff', border:'none', borderRadius:10,
              padding:'10px 18px', fontSize:13, fontWeight:700, cursor:couponLoading||!couponInput.trim()?'not-allowed':'pointer',
              opacity:couponLoading||!couponInput.trim()?0.6:1, fontFamily:'inherit', flexShrink:0,
            }}>
              {couponLoading ? '...' : 'Apply'}
            </button>
            {couponStatus?.valid && (
              <button onClick={()=>{ setCouponInput(''); setCouponStatus(null); }} style={{
                background:'none', border:`1px solid ${t.border}`, borderRadius:10,
                padding:'10px 12px', fontSize:13, color:t.textMuted, cursor:'pointer', fontFamily:'inherit',
              }}>✕</button>
            )}
          </div>
          {couponStatus && (
            <p style={{ fontSize:12, fontWeight:600, marginTop:8, color:couponStatus.valid ? t.success : t.danger }}>
              {couponStatus.message}
            </p>
          )}
          {!couponStatus && <p style={{ fontSize:11, color:t.textFaint, marginTop:6 }}>First payment discount only. Applied at checkout.</p>}
        </div>
      </div>

      {/* PLAN CARDS */}
      <div style={S.grid}>
        {dynamicPlans.map(plan => {
          const isGold = plan.color === 'gold';
          return (
            <div key={plan.id} className={`vr-pricing-card${plan.popular ? ' vr-pricing-card--popular' : ''}`} style={S.card(plan, isGold)}>
              {plan.popular ? (
                <div className="vr-popular-badge" style={S.popularBadge}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="#F59E0B"><path d="M12 2l2.9 6.6L22 9.3l-5 4.9 1.2 7.1L12 17.8 5.8 21.3 7 14.2l-5-4.9 7.1-.7z"/></svg>
                  Most Popular
                </div>
              ) : plan.badge && <div style={S.badge(isGold)}>{plan.badge}</div>}
              <div style={S.planName(plan.popular)}>{plan.name}</div>
              {(() => {
                const base = getPlanBasePrice(plan);
                const computed = base > 0 ? computePrice(base) : null;
                const priceColor = plan.popular ? '#fff' : isGold ? t.gold : plan.ctaStyle === 'filled' ? t.accent : t.text;
                return (
                  <>
                    <div style={{ ...S.planPrice, color: priceColor }}>
                      {computed ? computed.display : plan.price}
                    </div>
                    {computed && billingPeriod !== 'monthly' && (
                      <div style={{ fontSize:12, color:plan.popular?'rgba(255,255,255,0.6)':t.textMuted, marginBottom:2 }}>
                        {computed.perMonth} · {computed.months} months
                      </div>
                    )}
                    {computed?.saving && (
                      <div style={{
                        display:'inline-block', background:plan.popular?'rgba(255,255,255,0.15)':t.successBg,
                        color:plan.popular?'#fff':t.success, fontSize:11, fontWeight:700,
                        padding:'2px 8px', borderRadius:8, marginBottom:4,
                      }}>Save {computed.saving}</div>
                    )}
                    {couponStatus?.valid && plan.id !== 'free' && (
                      <div style={{
                        display:'inline-block', background:plan.popular?'rgba(255,255,255,0.15)':`${t.success}15`,
                        color:plan.popular?'#fff':t.success, fontSize:11, fontWeight:700,
                        padding:'2px 8px', borderRadius:8, marginBottom:4, marginLeft:4,
                        border:`1px solid ${plan.popular?'rgba(255,255,255,0.3)':`${t.success}40`}`,
                      }}>🏷️ {couponStatus.discount}% off 1st payment</div>
                    )}
                    <div style={S.planPeriod(plan.popular)}>
                      {computed && billingPeriod !== 'monthly'
                        ? `billed ${billingPeriod}`
                        : fillTemplate(plan.period, plan.id)}
                    </div>
                  </>
                );
              })()}
              <div style={S.divider(plan.popular)} />
              <ul style={S.featureList}>
                {getDisplayFeatures(plan).map((f, i) => (
                  <li key={i} style={S.featureItem(false, plan.popular)}>
                    <span style={S.checkIcon(false, isGold, plan.popular)}>✓</span>
                    {fillTemplate(f, plan.id)}
                  </li>
                ))}
                {plan.missing.map((f, i) => (
                  <li key={i} style={S.featureItem(true, plan.popular)}>
                    <span style={S.checkIcon(true, false, plan.popular)}>✗</span>
                    <span style={{ color: plan.popular?'rgba(255,255,255,0.35)':t.textFaint }}>{f}</span>
                  </li>
                ))}
              </ul>
              <button className="vr-cta-btn" style={S.ctaBtn(plan.ctaStyle, isGold, plan.popular)} onClick={() => {
                if (plan.id === 'free') {
                  navigate('/register');
                } else {
                  // Store billing period for checkout
                  localStorage.setItem('vr-selected-plan', plan.id);
                  localStorage.setItem('vr-billing-period', billingPeriod);
                  if (couponStatus?.valid) localStorage.setItem('vr-coupon-code', couponStatus.code);
                  const loggedIn = localStorage.getItem('vr-token');
                  const dashboardTarget = `/dashboard?subscribe=${plan.id}&billing=${billingPeriod}${couponStatus?.valid?`&coupon=${couponStatus.code}`:''}`;
                  // Logged in: straight to the checkout modal in Subscription tab.
                  // Logged out: to Login (most people clicking a plan already have
                  // an account) carrying the intent forward, so after signing in
                  // - or signing up via the link on that page - they land back
                  // here instead of on a generic dashboard home.
                  navigate(loggedIn ? dashboardTarget : `/login?redirect=${encodeURIComponent(dashboardTarget)}`);
                }
              }}>
                {plan.cta}
                {billingPeriod !== 'monthly' && plan.id !== 'free' && (
                  <span style={{ display:'block', fontSize:11, fontWeight:600, opacity:0.85, marginTop:2 }}>
                    billed {billingPeriod}
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* COMPARISON TABLE */}
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '0 24px 80px' }}>
        <h2 style={S.compareTitle}>Compare plans</h2>
        <div style={S.compareBar}>
          <div style={S.compareRow(true)}>
            <span>Feature</span>
            <span style={S.compareCell}>Free</span>
            <span style={S.compareCell}>Basic</span>
            <span style={{ ...S.compareCell, color: t.accent }}>Pro</span>
            <span style={{ ...S.compareCell, color: t.gold }}>Elite</span>
          </div>
          {COMPARE.map((row, i) => (
            <div key={i} style={S.compareRow(false)}>
              <span style={{ color: t.textMuted }}>{row.feature}</span>
              {['free', 'basic', 'pro', 'elite'].map(k => (
                <span key={k} style={{
                  ...S.compareCell,
                  color: row[k] === '✗' ? t.textFaint : k === 'elite' ? t.gold : k === 'pro' ? t.accent : t.success,
                  fontSize: 13,
                }}>
                  {row[k]}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* FAQ */}
      <div style={S.faqSection}>
        <h2 style={S.faqTitle}>Frequently asked questions</h2>
        {dynamicFaqs.map((item, i) => (
          <div key={i} style={S.faqItem}>
            <button style={S.faqQ} onClick={() => setOpenFaq(openFaq === i ? null : i)}>
              {item.q}
              <span style={{ color: t.textFaint, fontSize: 18, marginLeft: 16 }}>{openFaq === i ? '−' : '+'}</span>
            </button>
            {openFaq === i && <p style={S.faqA}>{fillTemplate(item.a)}</p>}
          </div>
        ))}
      </div>

      {/* CTA STRIP */}
      <div style={{ background: t.accentBg, border: `1px solid ${t.border}`, borderRadius: 20, maxWidth: 600, margin: '0 auto 64px', padding: '40px 32px', textAlign: 'center' }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 10 }}>Ready to find your remote job?</h2>
        <p style={{ color: t.textMuted, fontSize: 15, marginBottom: 24 }}>Join thousands of Africans already earning in USD from home.</p>
        <button style={{ background: t.accent, color: '#fff', border: 'none', borderRadius: 10, padding: '14px 32px', fontSize: 15, fontWeight: 700, cursor: 'pointer' }} onClick={() => navigate('/register')}>
          Start Free, No Card Required
        </button>
      </div>

      {/* FOOTER STRIP */}
      <div style={S.footerStrip}>
        <p style={S.footerText}>
          {siteSettings?.footer_copyright || ('© ' + new Date().getFullYear() + ' ' + (siteSettings?.company_name || 'Vipline Technologies Limited') + '. All rights reserved.')}
          {' · '}
          <button style={S.footerLink} onClick={() => navigate('/terms')}>Terms & Privacy</button>
          {footerSettings.support_email && (<>{' · '}<a href={'mailto:' + footerSettings.support_email} style={{color:'inherit'}}>{footerSettings.support_email}</a></>)}
        </p>
      </div>
    </div>
  );
}