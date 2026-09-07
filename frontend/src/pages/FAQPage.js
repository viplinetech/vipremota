import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import { useTheme } from '../context/ThemeContext';
import { getCachedSettings, setCachedSettings } from '../utils/siteSettingsCache';

const API = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const T = {
  dark: {
    bg: '#050B18', bgCard: '#0D1526', border: '#1A2940',
    text: '#F0F6FF', textMuted: '#7B90B2', textFaint: '#3D5275',
    accent: '#3B82F6', accentBg: 'rgba(59,130,246,0.12)', success: '#22C55E', successBg: 'rgba(34,197,94,0.1)',
  },
  light: {
    bg: '#FAFBFF', bgCard: '#FFFFFF', border: '#E2E8F0',
    text: '#0F172A', textMuted: '#475569', textFaint: '#94A3B8',
    accent: '#2563EB', accentBg: 'rgba(37,99,235,0.08)', success: '#16A34A', successBg: 'rgba(22,163,74,0.08)',
  },
};

const AccordionItem = ({ q, a, t }) => {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: `1px solid ${t.border}`, borderRadius: 12, marginBottom: 10, overflow: 'hidden', background: t.bgCard }}>
      <button onClick={() => setOpen(o => !o)} style={{
        width: '100%', textAlign: 'left', padding: '16px 18px', background: 'none', border: 'none', cursor: 'pointer',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontFamily: 'inherit',
      }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{q}</span>
        <span style={{ fontSize: 16, color: t.textMuted, transform: open ? 'rotate(45deg)' : 'none', transition: 'transform 0.2s' }}>+</span>
      </button>
      {open && <div style={{ padding: '0 18px 16px', fontSize: 13, color: t.textMuted, lineHeight: 1.75 }}>{a}</div>}
    </div>
  );
};

export default function FAQPage() {
  const navigate = useNavigate();
  const { resolved: themeMode } = useTheme();
  const t = T[themeMode];
  const [siteSettings, setSiteSettings] = useState(() => getCachedSettings());
  const [manualFaqs, setManualFaqs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState(null);
  const [trialDays, setTrialDays] = useState('7');
  const [planLimits, setPlanLimits] = useState(null);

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

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState(null); // { answered, answer/message, whatsapp }

  useEffect(() => { document.title = 'FAQ & Support · VipRemota'; }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API}/api/settings`);
        if (res.ok) {
          const data = await res.json();
          const s = data.settings || data;
          setSiteSettings(s);
          setCachedSettings(s);
          if (s.trial_days) setTrialDays(String(s.trial_days));
          if (s.faqs_json) try { setManualFaqs((Array.isArray(s.faqs_json) ? s.faqs_json : JSON.parse(s.faqs_json)).filter(f => f.active !== false)); } catch (e) {}
        }
      } catch (e) {}
      try {
        const res2 = await fetch(`${API}/api/faq/generated`);
        if (res2.ok) {
          const data2 = await res2.json();
          setCategories(data2.categories || []);
          if (data2.categories?.length) setActiveCategory(data2.categories[0].name);
        }
      } catch (e) {}
      try {
        const res3 = await fetch(`${API}/api/cv/plan-limits`);
        if (res3.ok) { const data3 = await res3.json(); setPlanLimits(data3.limits || null); }
      } catch (e) {}
    })();
  }, []);

  const askAi = async () => {
    if (!question.trim() || asking) return;
    setAsking(true); setAnswer(null);
    const token = localStorage.getItem('vr-token');
    try {
      const res = await fetch(`${API}/api/faq/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setAnswer(data);
    } catch (e) {
      setAnswer({ answered: false, message: 'Something went wrong. Please try again.' });
    } finally {
      setAsking(false);
    }
  };

  const whatsapp = answer?.whatsapp || siteSettings?.support_whatsapp;
  const activeCat = categories.find(c => c.name === activeCategory);

  return (
    <div style={{ minHeight: '100vh', background: t.bg, color: t.text, fontFamily: "'Inter', sans-serif" }}>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet" />

      <header style={{ padding: '20px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', maxWidth: 900, margin: '0 auto' }}>
        <div style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>
          <BrandLogo siteSettings={siteSettings} mode={themeMode} accentColor={t.accent} height={26} />
        </div>
        <button onClick={() => navigate('/')} style={{ background: 'none', border: `1px solid ${t.border}`, borderRadius: 10, padding: '9px 18px', color: t.textMuted, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>← Home</button>
      </header>

      <div style={{ maxWidth: 700, margin: '0 auto', padding: '24px 24px 0', textAlign: 'center' }}>
        <h1 style={{ fontSize: 'clamp(28px,5vw,38px)', fontWeight: 900, letterSpacing: '-1px', marginBottom: 10 }}>How can we help?</h1>
        <p style={{ fontSize: 15, color: t.textMuted, marginBottom: 28 }}>Ask anything about VipRemota, our AI answers instantly from what we actually know.</p>

        <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
          <input
            value={question}
            onChange={e => setQuestion(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && askAi()}
            placeholder="e.g. How does the free trial work?"
            style={{ flex: 1, padding: '14px 18px', borderRadius: 14, border: `1.5px solid ${t.border}`, background: t.bgCard, color: t.text, fontSize: 15, outline: 'none', fontFamily: 'inherit' }}
          />
          <button onClick={askAi} disabled={asking || !question.trim()} style={{ padding: '14px 26px', borderRadius: 14, border: 'none', background: t.accent, color: '#fff', fontWeight: 700, fontSize: 14, cursor: asking ? 'wait' : 'pointer', whiteSpace: 'nowrap' }}>
            {asking ? '…' : 'Ask'}
          </button>
        </div>

        {answer && (
          <div style={{ textAlign: 'left', background: answer.answered ? t.successBg : t.accentBg, border: `1px solid ${answer.answered ? t.success : t.accent}40`, borderRadius: 14, padding: '18px 20px', marginBottom: 24 }}>
            {answer.answered ? (
              <p style={{ fontSize: 14, color: t.text, lineHeight: 1.75 }}>{answer.answer}</p>
            ) : (
              <>
                <p style={{ fontSize: 14, color: t.text, lineHeight: 1.75, marginBottom: whatsapp ? 12 : 0 }}>{answer.message || "We couldn't find a confident answer to that."}</p>
                {whatsapp && (
                  <a href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: '#25D366', color: '#fff', padding: '10px 20px', borderRadius: 10, fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                    💬 Ask on WhatsApp
                  </a>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {manualFaqs.length > 0 && (
        <div style={{ maxWidth: 700, margin: '0 auto', padding: '0 24px 40px' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 16 }}>Popular Questions</h2>
          {manualFaqs.map((f, i) => <AccordionItem key={i} q={f.q} a={fillFaqTemplate(f.a)} t={t} />)}
        </div>
      )}

      {categories.length > 0 && (
        <div style={{ maxWidth: 900, margin: '0 auto', padding: '0 24px 60px' }}>
          <h2 style={{ fontSize: 13, fontWeight: 700, color: t.textFaint, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 16 }}>Browse by Category</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
            {categories.map(c => (
              <button key={c.name} onClick={() => setActiveCategory(c.name)}
                style={{
                  padding: '9px 16px', borderRadius: 100, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit',
                  border: `1px solid ${activeCategory === c.name ? t.accent : t.border}`,
                  background: activeCategory === c.name ? t.accentBg : 'none',
                  color: activeCategory === c.name ? t.accent : t.textMuted,
                }}>
                {c.name} <span style={{ opacity: 0.6 }}>({c.faqs.length})</span>
              </button>
            ))}
          </div>
          <div style={{ maxWidth: 700 }}>
            {activeCat?.faqs.map((f, i) => <AccordionItem key={i} q={f.q} a={fillFaqTemplate(f.a)} t={t} />)}
          </div>
        </div>
      )}

      {manualFaqs.length === 0 && categories.length === 0 && (
        <div style={{ textAlign: 'center', padding: '40px 24px 80px', color: t.textMuted, fontSize: 14 }}>
          FAQs are being put together. Ask a question above and we'll get right back to you.
        </div>
      )}
    </div>
  );
}
