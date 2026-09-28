import React, { useState, useEffect, useCallback } from 'react';

const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WEEKDAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

// Generation now runs through a provider cascade behind the scenes
// (DeepSeek → Groq → Gemini, see backend/utils/deepseekJSON.js) so it can
// occasionally take a bit longer than a single fast call - this keeps the
// wait feeling alive and purposeful instead of a dead spinner, rotating
// through genuinely relevant status lines rather than generic "loading…"
// filler.
const CALENDAR_MESSAGES = [
  'Studying your niche…',
  'Mapping out post ideas for every day…',
  'Writing scroll-stopping hooks…',
  'Balancing variety across the month…',
  'Polishing the calendar…',
];
const POST_MESSAGES = [
  'Reading the hook for this day…',
  'Drafting your full post…',
  'Tightening the opening line…',
  'Making sure it sounds like you…',
  'Final polish…',
];

const GeneratingProgress = ({ t, messages, label }) => {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setIdx(i => (i + 1) % messages.length), 2200);
    return () => clearInterval(id);
  }, [messages]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '10px 4px' }}>
      <style>{`
        @keyframes ccBarSlide { 0%{transform:translateX(-100%);} 100%{transform:translateX(250%);} }
        @keyframes ccFade { 0%{opacity:0;transform:translateY(4px);} 15%{opacity:1;transform:translateY(0);} 85%{opacity:1;} 100%{opacity:0;transform:translateY(-4px);} }
      `}</style>
      <div style={{ width: '100%', maxWidth: 220, height: 5, borderRadius: 3, background: `${t.accent}22`, overflow: 'hidden', position: 'relative' }}>
        <div style={{ position: 'absolute', top: 0, left: 0, width: '40%', height: '100%', borderRadius: 3, background: t.accent, animation: 'ccBarSlide 1.3s ease-in-out infinite' }} />
      </div>
      <p key={idx} style={{ fontSize: 12.5, color: t.textMuted, fontWeight: 600, animation: 'ccFade 2.2s ease-in-out', minHeight: 16 }}>
        {messages[idx]}
      </p>
      {label && <p style={{ fontSize: 10.5, color: t.textFaint }}>{label}</p>}
    </div>
  );
};

const currentYearMonth = () => new Date().toISOString().slice(0, 7);

// Must mirror backend/controllers/contentCalendarController.js's own
// DAILY_REGEN_LIMITS exactly - this copy was missing 'basic' entirely, so
// Basic-plan users silently fell through to the `|| 2` default below and
// were shown "1 of 2 remaining" instead of the correct 1-per-day limit.
const DAILY_REGEN_LIMITS = { basic: 1, pro: 2, elite: 4 };

// Module-level cache, same pattern as LinkedIn/Upwork Optimizer - persists
// across tab switches for the page's lifetime so revisiting Post Calendar
// shows the month instantly instead of refetching every time.
let calendarCache = null; // { calendar, stats }

// Called by the dashboard shell right after login/profile load, well before
// the user ever clicks into this tab, so it opens instantly with zero spinner.
export const prefetchContentCalendar = async (API, token) => {
  if (calendarCache !== null || !token) return;
  const headers = { Authorization: `Bearer ${token}` };
  try {
    const yearMonth = currentYearMonth();
    const res = await fetch(`${API}/api/content-calendar?month=${yearMonth}`, { headers });
    const data = await res.json();
    let stats = null;
    if (data.calendar) {
      try {
        const statsRes = await fetch(`${API}/api/content-calendar/stats?month=${yearMonth}`, { headers });
        const statsData = await statsRes.json();
        if (statsData.hasCalendar) stats = statsData;
      } catch (e) {}
    }
    calendarCache = { calendar: data.calendar || null, stats };
  } catch (e) {}
};

const ContentCalendar = ({ t, card, API, token, profile, setActiveNav }) => {
  const dailyLimit = DAILY_REGEN_LIMITS[profile?.subscription_plan] || 2;
  const [yearMonth]      = useState(currentYearMonth());
  const [calendar,       setCalendar]       = useState(calendarCache?.calendar ?? null);
  const [loading,        setLoading]        = useState(calendarCache === null);
  const [generating,     setGenerating]     = useState(false);
  const [selectedDay,    setSelectedDay]    = useState(null);
  const [postLoading,    setPostLoading]    = useState(false);
  const [error,          setError]          = useState('');
  const [copied,         setCopied]         = useState(false);
  const [stats,          setStats]          = useState(calendarCache?.stats ?? null);

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/content-calendar/stats?month=${yearMonth}`, { headers });
      const data = await res.json();
      if (data.hasCalendar) { setStats(data); calendarCache = { ...calendarCache, stats: data }; }
    } catch (e) { /* stats are non-critical, fail quietly */ }
  }, [API, yearMonth]);

  const fetchCalendar = useCallback(async () => {
    // Only block on a spinner for a true first load. If we already have a
    // cached calendar (from prefetch or an earlier visit this session),
    // show it immediately and refresh silently in the background.
    if (calendarCache === null) setLoading(true);
    try {
      const res = await fetch(`${API}/api/content-calendar?month=${yearMonth}`, { headers });
      const data = await res.json();
      setCalendar(data.calendar || null);
      calendarCache = { calendar: data.calendar || null, stats: calendarCache?.stats ?? null };
      if (data.calendar) fetchStats();
    } catch (e) {
      setError('Could not load your calendar. Please refresh.');
    } finally {
      setLoading(false);
    }
  }, [API, yearMonth, fetchStats]);

  useEffect(() => { fetchCalendar(); }, [fetchCalendar]);

  const generateCalendar = async () => {
    setGenerating(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/content-calendar/generate`, {
        method: 'POST', headers, body: JSON.stringify({ month: yearMonth }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Generation failed');
      setCalendar(data.calendar);
      calendarCache = { calendar: data.calendar, stats: calendarCache?.stats ?? null };
      fetchStats();
    } catch (e) {
      setError(e.message || 'Generation failed. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const generatePost = async (day) => {
    setPostLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/content-calendar/generate-post`, {
        method: 'POST', headers, body: JSON.stringify({ month: yearMonth, day }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.dailyLimitReached) {
          setError(data.message);
          return;
        }
        throw new Error(data.message || 'Generation failed');
      }
      setCalendar(data.calendar);
      calendarCache = { calendar: data.calendar, stats: calendarCache?.stats ?? null };
      const updated = data.calendar.days.find(d => d.day === day);
      setSelectedDay(updated);
      fetchStats();
    } catch (e) {
      setError(e.message || 'Generation failed. Please try again.');
    } finally {
      setPostLoading(false);
    }
  };

  const copyPost = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const [year, monthNum] = yearMonth.split('-').map(Number);
  const monthLabel = `${MONTH_NAMES[monthNum - 1]} ${year}`;
  const leadingBlanks = calendar ? new Date(year, monthNum - 1, 1).getDay() : 0;

  if (loading) {
    return <div style={{ ...card, textAlign: 'center', padding: '48px' }}><p style={{ color: t.textMuted }}>Loading your calendar…</p></div>;
  }

  return (
    <div>
      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: `1px solid ${t.danger}40`, borderRadius: '10px', padding: '12px 16px', marginBottom: '16px', color: t.danger, fontSize: '13px' }}>
          {error}
        </div>
      )}

      {!calendar ? (
        <div style={{
          ...card, textAlign: 'center', padding: '56px 32px',
          background: 'linear-gradient(135deg,rgba(59,130,246,0.08),rgba(124,58,237,0.06))',
        }}>
          <div style={{ fontSize: '56px', marginBottom: '16px' }}>📅</div>
          <h2 style={{ fontSize: '20px', fontWeight: 800, color: t.text, marginBottom: '10px' }}>{monthLabel} Is Wide Open</h2>
          <p style={{ fontSize: '14px', color: t.textMuted, marginBottom: '28px', maxWidth: '460px', margin: '0 auto 28px', lineHeight: 1.7 }}>
            Generate a unique post idea and a scroll-stopping hook for every day this month, tailored to your niche and profile.
          </p>
          {generating ? (
            <GeneratingProgress t={t} messages={CALENDAR_MESSAGES} label="Usually takes under a minute" />
          ) : (
            <button onClick={generateCalendar} disabled={generating} className="dash-btn-primary" style={{ padding: '14px 34px', fontSize: '15px', fontWeight: 700 }}>
              ✨ Generate This Month's Calendar
            </button>
          )}
        </div>
      ) : (
        <>
          {(() => {
            const calUsed = calendar.generations_used || 0;
            const calLimitHit = calUsed >= dailyLimit;
            return (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap', gap: '10px' }}>
                <h2 style={{ fontSize: '17px', fontWeight: 800, color: t.text }}>{monthLabel}</h2>
                <button onClick={generateCalendar} disabled={generating || calLimitHit} className="dash-btn-outline" style={{ padding: '9px 18px', fontSize: '13px', opacity: calLimitHit ? 0.5 : 1, cursor: calLimitHit ? 'not-allowed' : 'pointer' }}>
                  🔄 Regenerate Calendar
                </button>
              </div>
            );
          })()}
          {generating ? (
            <div style={{ marginBottom: '16px' }}>
              <GeneratingProgress t={t} messages={CALENDAR_MESSAGES} />
            </div>
          ) : (
            <p style={{ fontSize: '12px', color: t.textFaint, marginBottom: '16px' }}>
              {Math.max(0, dailyLimit - (calendar.generations_used || 0))} of {dailyLimit} full-calendar generations remaining this month.
            </p>
          )}

          {stats && (
            <div style={{
              display: 'flex', gap: '12px', flexWrap: 'wrap', marginBottom: '20px',
            }}>
              <div style={{ ...card, flex: '1 1 160px', padding: '16px 18px', textAlign: 'center' }}>
                <div style={{ fontSize: '24px', fontWeight: 800, color: t.accent }}>🔥 {stats.currentStreak}</div>
                <div style={{ fontSize: '12px', color: t.textMuted, marginTop: '4px' }}>Day Posting Streak</div>
              </div>
              <div style={{ ...card, flex: '1 1 160px', padding: '16px 18px', textAlign: 'center' }}>
                <div style={{ fontSize: '24px', fontWeight: 800, color: t.gold }}>🏆 {stats.longestStreak}</div>
                <div style={{ fontSize: '12px', color: t.textMuted, marginTop: '4px' }}>Best Streak This Month</div>
              </div>
              <div style={{ ...card, flex: '1 1 160px', padding: '16px 18px', textAlign: 'center' }}>
                <div style={{ fontSize: '24px', fontWeight: 800, color: t.success }}>{stats.completionRate}%</div>
                <div style={{ fontSize: '12px', color: t.textMuted, marginTop: '4px' }}>Days Posted So Far</div>
              </div>
            </div>
          )}

          {stats?.isMonthComplete && stats?.appraisal && (
            <div style={{
              ...card, marginBottom: '20px', padding: '30px 32px',
              background: 'linear-gradient(135deg,rgba(59,130,246,0.10),rgba(124,58,237,0.08))',
              border: `1px solid ${t.accent}35`,
            }}>
              <p style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: t.accent, marginBottom: '10px' }}>
                📊 {monthLabel} Performance Report
              </p>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: t.text, marginBottom: '14px', lineHeight: 1.4 }}>
                {stats.appraisal.headline}
              </h3>
              <p style={{ fontSize: '14px', color: t.textMuted, lineHeight: 1.8, marginBottom: '16px' }}>
                {stats.appraisal.body}
              </p>
              <p style={{ fontSize: '14px', color: t.text, lineHeight: 1.8, fontWeight: 600, marginBottom: '22px' }}>
                {stats.appraisal.advice}
              </p>
              <button onClick={() => setActiveNav && setActiveNav('subscription')} className="dash-btn-primary" style={{ padding: '13px 30px', fontSize: '14px', fontWeight: 700 }}>
                👑 Stay Visible, Keep Your Plan Active
              </button>
            </div>
          )}

          <div style={{ ...card, padding: '18px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: '6px', marginBottom: '8px' }}>
              {WEEKDAYS.map(w => (
                <div key={w} style={{ textAlign: 'center', fontSize: '11px', fontWeight: 700, color: t.textFaint, padding: '4px 0' }}>{w}</div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: '6px' }}>
              {Array.from({ length: leadingBlanks }).map((_, i) => <div key={`b${i}`} />)}
              {calendar.days.map(d => (
                <button
                  key={d.day}
                  onClick={() => setSelectedDay(d)}
                  style={{
                    textAlign: 'left', padding: '8px 6px', minHeight: '64px', borderRadius: '10px', cursor: 'pointer',
                    border: `1px solid ${selectedDay?.day === d.day ? t.accent : t.border}`,
                    background: selectedDay?.day === d.day ? `${t.accent}15` : t.bgCard,
                    display: 'flex', flexDirection: 'column', gap: '4px',
                  }}
                >
                  <span style={{ fontSize: '11px', fontWeight: 700, color: t.textMuted, display: 'flex', justifyContent: 'space-between' }}>
                    {d.day}{d.done && <span style={{ color: t.success }}>✓</span>}
                  </span>
                  <span style={{ fontSize: '10px', color: t.textFaint, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                    {d.title}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selectedDay && (
            <div style={{ ...card, marginTop: '20px', padding: '26px' }}>
              <p style={{ fontSize: '12px', color: t.textFaint, fontWeight: 700, marginBottom: '6px' }}>
                {selectedDay.weekday}, {MONTH_NAMES[monthNum - 1]} {selectedDay.day}
              </p>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: t.text, marginBottom: '14px' }}>{selectedDay.title}</h3>
              <div style={{
                fontSize: '20px', fontWeight: 800, color: t.accent, lineHeight: 1.5,
                padding: '18px 20px', borderRadius: '12px', background: `${t.accent}10`, marginBottom: '20px',
              }}>
                "{selectedDay.hook}"
              </div>

              {(() => {
                const used = selectedDay.generations_used || 0;
                const remaining = Math.max(0, dailyLimit - used);
                const limitHit = used >= dailyLimit;
                return (
                  <>
                    {selectedDay.done && (
                      <p style={{ fontSize: '12px', color: limitHit ? t.danger : t.textFaint, marginBottom: '12px', fontWeight: 600 }}>
                        {limitHit
                          ? `You have used your final generation for this post today. Please try again tomorrow.`
                          : `${remaining} of ${dailyLimit} generation${dailyLimit === 1 ? '' : 's'} remaining for this post today.`}
                      </p>
                    )}
                    {!selectedDay.done ? (
                      postLoading ? (
                        <GeneratingProgress t={t} messages={POST_MESSAGES} />
                      ) : (
                        <button onClick={() => generatePost(selectedDay.day)} disabled={postLoading} className="dash-btn-primary" style={{ padding: '13px 28px', fontSize: '14px', fontWeight: 700 }}>
                          ✨ Generate LinkedIn Post
                        </button>
                      )
                    ) : (
                      <>
                        <textarea
                          value={selectedDay.full_post}
                          onChange={(e) => setSelectedDay({ ...selectedDay, full_post: e.target.value })}
                          style={{
                            width: '100%', minHeight: '260px', padding: '16px', borderRadius: '10px',
                            border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontSize: '14px',
                            lineHeight: 1.7, resize: 'vertical', fontFamily: 'inherit',
                          }}
                        />
                        <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
                          <button onClick={() => copyPost(selectedDay.full_post)} className="dash-btn-primary" style={{ padding: '11px 24px', fontSize: '13px', fontWeight: 700 }}>
                            {copied ? '✅ Copied!' : '📋 Copy'}
                          </button>
                          {!postLoading && (
                            <button onClick={() => generatePost(selectedDay.day)} disabled={postLoading || limitHit} className="dash-btn-outline" style={{ padding: '11px 24px', fontSize: '13px', opacity: limitHit ? 0.5 : 1, cursor: limitHit ? 'not-allowed' : 'pointer' }}>
                              🔄 Regenerate Post
                            </button>
                          )}
                        </div>
                        {postLoading && <div style={{ marginTop: '14px' }}><GeneratingProgress t={t} messages={POST_MESSAGES} /></div>}
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ContentCalendar;
