import React, { useState, useEffect, useRef } from 'react';
import { loadAttentionModels, AttentionTracker } from '../utils/attentionMonitor';

// Module-level cache, same pattern as LinkedIn/Upwork Optimizer and Post
// Calendar - persists across tab switches for the page's lifetime so
// revisiting Interview Prep shows the applied-jobs list instantly instead
// of refetching (and spinning) every single time.
let applicationsCache = null; // { applications, availableModes }

// Called by the dashboard shell right after login/profile load, well before
// the user ever clicks into this tab, so it opens instantly with zero spinner.
export const prefetchInterviewApplications = async (API, token) => {
  if (applicationsCache !== null || !token) return;
  try {
    const res = await fetch(`${API}/api/interview-prep/eligible-applications`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
      const data = await res.json();
      applicationsCache = { applications: data.applications || [], availableModes: data.availableModes || ['text'] };
    }
  } catch (e) {}
};

// Consistent score-band coloring used everywhere a percentage is shown.
const scoreColor = (score, t) => score >= 85 ? t.success : score >= 60 ? t.gold : t.danger;

const ScoreBadge = ({ score, t, size = 'md' }) => {
  const big = size === 'lg';
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: big ? '8px 16px' : '3px 10px', borderRadius: 999,
      background: `${scoreColor(score, t)}18`, border: `1.5px solid ${scoreColor(score, t)}`,
    }}>
      <span style={{ fontSize: big ? 22 : 12, fontWeight: 800, color: scoreColor(score, t) }}>{score}%</span>
      {big && <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>SCORE</span>}
    </div>
  );
};

// Muted pulsing bar standing in for text that hasn't arrived yet - used to
// render the real question-screen layout instantly on click, before the AI
// has actually generated the questions, so there's something standard and
// substantial on screen immediately instead of a blank wait.
const SkeletonBar = ({ width = '100%', height = 16, style = {} }) => (
  <div className="ip-skeleton" style={{ width, height, borderRadius: 6, ...style }} />
);

// Click-to-reveal "what a strong answer should say" - kept collapsed by
// default so the direct gap/fix feedback stays the primary focus, with the
// fuller guidance one click away for anyone who wants it.
const AnswerHint = ({ hint, t }) => {
  const [open, setOpen] = useState(false);
  if (!hint) return null;
  return (
    <div style={{ marginTop: 10 }}>
      <button onClick={() => setOpen(o => !o)} style={{
        display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
        cursor: 'pointer', padding: 0, fontSize: 12, fontWeight: 700, color: t.accent, fontFamily: 'inherit',
      }}>
        💡 {open ? 'Hide' : 'See'} answer hint
        <span style={{ fontSize: 10, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▼</span>
      </button>
      {open && (
        <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.7, marginTop: 8, paddingLeft: 2 }}>{hint}</p>
      )}
    </div>
  );
};

// Read-only, after the fact only - this is what makes a "one take, scored
// as spoken" answer trustworthy rather than a black box. It's never shown
// before or during submission, and it's never editable, so it can't be used
// to quietly rewrite what was actually said.
const TranscriptReveal = ({ transcript, t }) => {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ marginTop: 10 }}>
      <button onClick={() => setOpen(o => !o)} style={{
        display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
        cursor: 'pointer', padding: 0, fontSize: 12, fontWeight: 700, color: t.textMuted, fontFamily: 'inherit',
      }}>
        🎙️ {open ? 'Hide' : 'What we heard'}
        <span style={{ fontSize: 10, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>▼</span>
      </button>
      {open && (
        <p style={{ fontSize: 12, color: t.textFaint, lineHeight: 1.7, marginTop: 8, paddingLeft: 2, fontStyle: 'italic' }}>"{transcript}"</p>
      )}
    </div>
  );
};

const MODE_INFO = {
  text: { icon: '⌨️', label: 'Text', requiresLabel: 'Basic+' },
  voice: { icon: '🎙️', label: 'Voice', requiresLabel: 'Pro+' },
  video: { icon: '🎥', label: 'Video', requiresLabel: 'Elite only' },
};

// Presence % = the inverse of time spent looking away, from the tracker's
// summary for that one answer. Only rendered for Video-mode answers.
const CameraPresenceBadge = ({ attention, t }) => {
  if (!attention) return null;
  const presence = Math.round((1 - Math.min(1, Number(attention.awayRatio) || 0)) * 100);
  const color = presence >= 90 ? t.success : presence >= 70 ? t.gold : t.danger;
  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '3px 10px', borderRadius: 999,
      background: `${color}18`, border: `1.5px solid ${color}`,
    }}>
      <span style={{ fontSize: 12 }}>👁️</span>
      <span style={{ fontSize: 12, fontWeight: 800, color }}>{presence}%</span>
      <span style={{ fontSize: 10, fontWeight: 700, color: t.textMuted }}>PRESENCE</span>
    </div>
  );
};

// Shown once, before the first recording in a Video session - sets the
// expectation for the camera-presence coaching feature in a motivating,
// coaching tone rather than a surveillance-style warning, and makes sure
// nobody is surprised by it mid-answer.
const VideoBriefing = ({ t, onReady }) => (
  <div style={{
    borderRadius: 14, border: `1.5px solid ${t.accent}40`,
    background: `linear-gradient(135deg, ${t.accent}0c, ${t.gold}08)`, padding: '26px 24px',
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
      <div style={{ width: 40, height: 40, borderRadius: 10, background: `${t.accent}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0 }}>👁️</div>
      <div>
        <p style={{ fontSize: 15, fontWeight: 800, color: t.text }}>Camera Presence Coaching</p>
        <p style={{ fontSize: 11, fontWeight: 700, color: t.gold, letterSpacing: '0.03em', textTransform: 'uppercase' }}>Elite Feature</p>
      </div>
    </div>
    <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.75, marginBottom: 14 }}>
      This mode quietly watches whether you're looking at the camera while you speak, the exact presence a real interviewer reads in the first few seconds. It's built to train the habit, not catch you out: brief glances and natural movement are always fine and never penalized.
    </p>
    <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.75, marginBottom: 18 }}>
      Only sustained looking away, such as reading notes off-screen or checking a phone, is flagged. You'll see a live indicator while recording, and your camera-presence score alongside your feedback after each answer. Nothing is ever uploaded or stored, this runs entirely on your own device.
    </p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 20 }}>
      {['Live on-screen presence indicator', 'Never penalizes natural glances', '100% on-device, nothing uploaded'].map((f, i) => (
        <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: t.text, background: t.bgCard, border: `1px solid ${t.border}`, borderRadius: 999, padding: '5px 12px' }}>
          <span style={{ color: t.success }}>✓</span>{f}
        </span>
      ))}
    </div>
    <button onClick={onReady} className="dash-btn-primary" style={{ padding: '12px 26px', fontSize: 13, fontWeight: 700 }}>
      I'm ready, look at the camera →
    </button>
  </div>
);

const InterviewPrep = ({ t, card, API, token }) => {
  const headers = { Authorization: `Bearer ${token}` };
  const jsonHeaders = { ...headers, 'Content-Type': 'application/json' };

  const [loading, setLoading] = useState(applicationsCache === null);
  const [applications, setApplications] = useState(applicationsCache?.applications ?? []);
  const [availableModes, setAvailableModes] = useState(applicationsCache?.availableModes ?? ['text']);
  const [selectedApp, setSelectedApp] = useState(null);
  const [selectedMode, setSelectedMode] = useState(null);
  const [session, setSession] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [usage, setUsage] = useState(null); // { plan, interviewPrep:{used,limit,unlimited} }

  const [textAnswer, setTextAnswer] = useState('');
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState(null);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [lastAnswered, setLastAnswered] = useState(null);

  // ── Camera-presence anti-cheat (Video mode only) ──────────────────────────
  const [videoBriefingSeen, setVideoBriefingSeen] = useState(false);
  const [liveAttention, setLiveAttention] = useState('centered'); // 'centered' | 'away', live during recording only
  const attentionTrackerRef = useRef(null);

  const cancelledRef = useRef(false);
  const streamRef = useRef(null);
  const audioRecorderRef = useRef(null);
  const videoRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const videoChunksRef = useRef([]);
  const liveVideoRef = useRef(null);

  // Start downloading the camera-presence detection model the moment Video
  // mode is picked, well before "Start Recording" is even clickable, so
  // there's no first-use delay when the candidate actually starts speaking.
  useEffect(() => {
    if (selectedMode === 'video' || session?.mode === 'video') {
      loadAttentionModels().catch(() => {});
    }
  }, [selectedMode, session]);

  const fetchApplications = async () => {
    // Only block on a spinner for a true first load. If we already have a
    // cached list (from prefetch or an earlier visit this session), show it
    // immediately and refresh silently in the background.
    if (applicationsCache === null) setLoading(true);
    try {
      const res = await fetch(`${API}/api/interview-prep/eligible-applications`, { headers });
      const data = await res.json();
      const applications = data.applications || [];
      const availableModes = data.availableModes || ['text'];
      applicationsCache = { applications, availableModes };
      setApplications(applications);
      setAvailableModes(availableModes);
    } catch (e) {
      setError('Could not load your applied jobs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchApplications(); }, []);

  const fetchUsage = async () => {
    try {
      const res = await fetch(`${API}/api/interview-prep/usage`, { headers });
      if (res.ok) setUsage(await res.json());
    } catch (e) {}
  };
  useEffect(() => { fetchUsage(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startSession = async () => {
    if (!selectedApp || !selectedMode) return;
    cancelledRef.current = false;
    setGenerating(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/interview-prep/generate`, {
        method: 'POST', headers: jsonHeaders,
        body: JSON.stringify({ application_id: selectedApp.application_id, mode: selectedMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Generation failed');
      if (cancelledRef.current) return; // user hit Back before generation finished
      setSession(data.session);
      fetchUsage();
    } catch (e) {
      if (!cancelledRef.current) setError(e.message || 'Could not start this session. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const resumeSession = async (sessionId) => {
    setGenerating(true);
    setError('');
    setLastAnswered(null);
    try {
      const res = await fetch(`${API}/api/interview-prep/${sessionId}`, { headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setSession(data.session);
    } catch (e) {
      setError('Could not load that session.');
    } finally {
      setGenerating(false);
    }
  };

  const currentQuestion = session?.questions?.find(q => !q.done);
  const allDone = session && session.questions?.length > 0 && session.questions.every(q => q.done);

  const stopMediaTracks = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(tr => tr.stop());
      streamRef.current = null;
    }
  };

  const startRecording = async () => {
    setError('');
    if (videoPreviewUrl) { URL.revokeObjectURL(videoPreviewUrl); setVideoPreviewUrl(null); }
    try {
      const wantsVideo = session.mode === 'video';
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantsVideo });
      streamRef.current = stream;

      if (wantsVideo && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        liveVideoRef.current.muted = true;
        liveVideoRef.current.play().catch(() => {});
      }

      // Audio-only stream for transcription upload, video (if any) is never uploaded, only played back locally.
      const audioOnlyStream = new MediaStream(stream.getAudioTracks());
      audioChunksRef.current = [];
      const audioRecorder = new MediaRecorder(audioOnlyStream);
      audioRecorder.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      audioRecorderRef.current = audioRecorder;
      audioRecorder.start();

      if (wantsVideo) {
        videoChunksRef.current = [];
        const videoRecorder = new MediaRecorder(stream);
        videoRecorder.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data); };
        videoRecorderRef.current = videoRecorder;
        videoRecorder.start();

        // Camera-presence coaching starts the instant recording does - 
        // models were already warming up in the background from the moment
        // Video mode was picked, so this begins with zero delay.
        setLiveAttention('centered');
        const tracker = new AttentionTracker({ onStateChange: (state) => setLiveAttention(state) });
        attentionTrackerRef.current = tracker;
        tracker.start(liveVideoRef.current).catch(() => {});
      }

      setRecording(true);
    } catch (e) {
      setError('Could not access your microphone' + (session.mode === 'video' ? '/camera' : '') + '. Please check permissions.');
    }
  };

  // A real interview is one take: speak, and it's judged on exactly what
  // was said, no reviewing or rewriting the transcript afterward. So the
  // moment recording stops, this transcribes and submits immediately - 
  // the transcript only ever appears afterward, read-only, next to the
  // score and feedback, purely so the candidate can see what the system
  // actually heard if a result ever looks off.
  const stopRecording = async () => {
    setRecording(false);
    setTranscribing(true);

    // Camera-presence tracking ends the moment recording does, its verdict
    // for this answer is now final and travels with the transcript.
    let attentionSummary = null;
    if (attentionTrackerRef.current) {
      attentionSummary = attentionTrackerRef.current.stop();
      attentionTrackerRef.current = null;
    }

    const audioBlobPromise = new Promise((resolve) => {
      audioRecorderRef.current.onstop = () => resolve(new Blob(audioChunksRef.current, { type: 'audio/webm' }));
      audioRecorderRef.current.stop();
    });

    if (videoRecorderRef.current) {
      const videoBlobPromise = new Promise((resolve) => {
        videoRecorderRef.current.onstop = () => resolve(new Blob(videoChunksRef.current, { type: 'video/webm' }));
        videoRecorderRef.current.stop();
      });
      videoBlobPromise.then(blob => setVideoPreviewUrl(URL.createObjectURL(blob)));
    }

    const audioBlob = await audioBlobPromise;
    stopMediaTracks();

    try {
      const formData = new FormData();
      formData.append('audio', audioBlob, 'answer.webm');
      const res = await fetch(`${API}/api/interview-prep/transcribe`, { method: 'POST', headers, body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Transcription failed');
      const heard = data.transcript || '';
      if (!heard.trim()) {
        setError("We couldn't make out an answer in that recording. Please try again, speaking clearly into your microphone.");
        return;
      }
      setTranscribing(false);
      await submitAnswer(heard, attentionSummary);
    } catch (e) {
      setError(e.message || 'Could not transcribe your answer. Please try again.');
    } finally {
      setTranscribing(false);
    }
  };

  const submitAnswer = async (answerText, attention) => {
    if (!answerText?.trim() || !currentQuestion) return;
    setSubmittingAnswer(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/interview-prep/${session.id}/answer`, {
        method: 'POST', headers: jsonHeaders,
        body: JSON.stringify({ questionId: currentQuestion.id, transcript: answerText, attention }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to submit answer');
      setSession(s => ({ ...s, questions: data.questions }));
      setLastAnswered(data.questions.find(q => Number(q.id) === Number(currentQuestion.id)) || null);
      setTextAnswer('');
    } catch (e) {
      setError(e.message || 'Failed to submit answer. Please try again.');
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const completeSession = async () => {
    setCompleting(true);
    setError('');
    try {
      const res = await fetch(`${API}/api/interview-prep/${session.id}/complete`, { method: 'POST', headers: jsonHeaders });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setSession(s => ({
        ...s, overall_feedback: data.overall_feedback, overall_score: data.overall_score,
        presence_summary: data.presence_summary, avg_presence: data.avg_presence,
        audio_summary: data.audio_summary, avg_audio_score: data.avg_audio_score,
      }));
    } catch (e) {
      setError(e.message || 'Failed to complete session.');
    } finally {
      setCompleting(false);
    }
  };

  const backToStart = () => {
    cancelledRef.current = true;
    setGenerating(false);
    stopMediaTracks();
    if (attentionTrackerRef.current) { attentionTrackerRef.current.stop(); attentionTrackerRef.current = null; }
    setSession(null);
    setSelectedApp(null);
    setSelectedMode(null);
    setTextAnswer('');
    setLastAnswered(null);
    if (videoPreviewUrl) { URL.revokeObjectURL(videoPreviewUrl); setVideoPreviewUrl(null); }
    fetchApplications();
  };

  if (loading) {
    return <div style={{ ...card, textAlign: 'center', padding: '48px' }}><p style={{ color: t.textMuted }}>Loading your applied jobs…</p></div>;
  }

  // ── Session complete summary ──────────────────────────────────────────────
  if (session && allDone && session.overall_feedback) {
    const answered = session.questions.filter(q => q.done);
    return (
      <div>
        <div style={{ ...card, padding: '30px', textAlign: 'center' }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: t.success, marginBottom: 14 }}>✅ Session Complete</p>
          <div style={{ marginBottom: 14 }}>
            <ScoreBadge score={session.overall_score ?? 0} t={t} size="lg" />
          </div>
          <h2 style={{ fontSize: 19, fontWeight: 800, color: t.text, marginBottom: 10 }}>{session.job_title} at {session.company}</h2>
          <p style={{ fontSize: 14, color: t.textMuted, lineHeight: 1.8, marginBottom: 20, textAlign: 'left' }}>{session.overall_feedback}</p>
          <button onClick={backToStart} className="dash-btn-primary" style={{ padding: '12px 26px', fontSize: 14, fontWeight: 700 }}>Practice Another Job</button>
        </div>

        {(session.presence_summary || session.audio_summary) && (
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: session.presence_summary && session.audio_summary ? '1fr 1fr' : '1fr', marginTop: 16 }}>
            {session.presence_summary && (
              <div style={{ ...card, padding: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <p style={{ fontSize: 12, fontWeight: 800, color: t.text }}>👁️ Camera Presence</p>
                  <CameraPresenceBadge attention={{ awayRatio: 1 - (session.avg_presence ?? 0) / 100 }} t={t} />
                </div>
                <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.7 }}>{session.presence_summary}</p>
              </div>
            )}
            {session.audio_summary && (
              <div style={{ ...card, padding: '20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <p style={{ fontSize: 12, fontWeight: 800, color: t.text }}>🎙️ Spoken Delivery</p>
                  <ScoreBadge score={session.avg_audio_score ?? 0} t={t} />
                </div>
                <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.7 }}>{session.audio_summary}</p>
              </div>
            )}
          </div>
        )}

        <div style={{ ...card, padding: '22px', marginTop: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 800, color: t.text, marginBottom: 16 }}>Answer-by-Answer Breakdown</p>
          <div style={{ display: 'grid', gap: 12 }}>
            {answered.map(q => (
              <div key={q.id} style={{ borderRadius: 10, border: `1px solid ${t.border}`, padding: '14px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 8 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: t.text, lineHeight: 1.5 }}>{q.question}</p>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {session.mode === 'video' && <CameraPresenceBadge attention={q.attention} t={t} />}
                    <ScoreBadge score={q.score ?? 0} t={t} />
                  </div>
                </div>
                <p style={{ fontSize: 12, fontWeight: 700, color: t.textFaint, marginBottom: 2 }}>Content</p>
                <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.6 }}>{q.feedback}</p>
                <AnswerHint hint={q.hint} t={t} />
                {session.mode !== 'text' && q.audio_feedback && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${t.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                      <p style={{ fontSize: 12, fontWeight: 700, color: t.textFaint }}>Spoken Delivery</p>
                      <ScoreBadge score={q.audio_score ?? 0} t={t} />
                    </div>
                    <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.6 }}>{q.audio_feedback}</p>
                  </div>
                )}
                {session.mode !== 'text' && q.answer_transcript && (
                  <TranscriptReveal transcript={q.answer_transcript} t={t} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Question interface pops up the instant a mode is picked, before the
  // AI has actually finished writing the questions - same layout as the
  // real thing, just with skeleton content standing in for the question
  // text, so there's no dead wait staring at a spinner. ────────────────────
  if (generating && !session) {
    return (
      <div>
        <style>{`
          @keyframes ipPulse { 0%,100%{opacity:0.35;} 50%{opacity:0.7;} }
          .ip-skeleton { background:${t.border}; animation: ipPulse 1.3s ease-in-out infinite; }
        `}</style>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <p style={{ fontSize: 12, color: t.textFaint, fontWeight: 700 }}>{selectedApp?.job_title} at {selectedApp?.company}</p>
            <p style={{ fontSize: 12, color: t.textMuted }}>Preparing your questions…</p>
          </div>
          <button onClick={backToStart} className="dash-btn-outline" style={{ padding: '8px 16px', fontSize: 12 }}>← Back</button>
        </div>
        <div style={{ ...card, padding: '26px' }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: t.accent, marginBottom: 10 }}>Question 1 of 6</p>
          <SkeletonBar height={22} width="90%" style={{ marginBottom: 10 }} />
          <SkeletonBar height={22} width="65%" style={{ marginBottom: 22 }} />
          {selectedMode === 'text' ? (
            <SkeletonBar height={160} style={{ borderRadius: 10 }} />
          ) : (
            <SkeletonBar height={46} width={180} style={{ borderRadius: 10 }} />
          )}
        </div>
      </div>
    );
  }

  // ── Active session: question flow ─────────────────────────────────────────
  if (session) {
    return (
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <p style={{ fontSize: 12, color: t.textFaint, fontWeight: 700 }}>{session.job_title} at {session.company}</p>
            <p style={{ fontSize: 12, color: t.textMuted }}>{session.questions.filter(q => q.done).length} of {session.questions.length} questions answered</p>
          </div>
          <button onClick={backToStart} className="dash-btn-outline" style={{ padding: '8px 16px', fontSize: 12 }}>← Back</button>
        </div>

        {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: `1px solid ${t.danger}40`, borderRadius: 10, padding: '10px 14px', marginBottom: 14, color: t.danger, fontSize: 13 }}>{error}</div>}

        {allDone ? (
          <div style={{ ...card, textAlign: 'center', padding: '40px 28px' }}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🎉</div>
            <h3 style={{ fontSize: 17, fontWeight: 800, color: t.text, marginBottom: 10 }}>All questions answered</h3>
            <p style={{ fontSize: 13, color: t.textMuted, marginBottom: 20 }}>Get your overall performance summary for this mock interview.</p>
            <button onClick={completeSession} disabled={completing} className="dash-btn-primary" style={{ padding: '12px 26px', fontSize: 14, fontWeight: 700 }}>
              {completing ? 'Analyzing your answers…' : '✨ Get My Summary'}
            </button>
          </div>
        ) : (
          <div style={{ ...card, padding: '26px' }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: t.accent, marginBottom: 10 }}>Question {currentQuestion.id} of {session.questions.length}</p>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: t.text, marginBottom: 22, lineHeight: 1.5 }}>{currentQuestion.question}</h3>

            {session.mode === 'text' && (
              <>
                <textarea
                  value={textAnswer}
                  onChange={e => setTextAnswer(e.target.value)}
                  placeholder="Type your answer as if you were in the actual interview…"
                  style={{ width: '100%', minHeight: 160, padding: 14, borderRadius: 10, border: `1px solid ${t.border}`, background: t.bg, color: t.text, fontSize: 14, lineHeight: 1.7, resize: 'vertical', fontFamily: 'inherit' }}
                />
                <button onClick={() => submitAnswer(textAnswer)} disabled={submittingAnswer || !textAnswer.trim()} className="dash-btn-primary" style={{ marginTop: 14, padding: '11px 24px', fontSize: 13, fontWeight: 700 }}>
                  {submittingAnswer ? 'Getting feedback…' : 'Submit Answer'}
                </button>
              </>
            )}

            {session.mode === 'video' && !videoBriefingSeen ? (
              <VideoBriefing t={t} onReady={() => setVideoBriefingSeen(true)} />
            ) : (session.mode === 'voice' || session.mode === 'video') && (
              <div>
                {session.mode === 'video' && (
                  <div style={{ marginBottom: 14, borderRadius: 12, overflow: 'hidden', background: '#000', maxWidth: 420, position: 'relative' }}>
                    {videoPreviewUrl ? (
                      <video src={videoPreviewUrl} controls style={{ width: '100%', display: 'block' }} />
                    ) : (
                      <video ref={liveVideoRef} style={{ width: '100%', display: recording ? 'block' : 'none' }} />
                    )}
                    {!recording && !videoPreviewUrl && (
                      <div style={{ padding: 40, textAlign: 'center', color: '#888', fontSize: 13 }}>Your camera preview will appear here</div>
                    )}
                    {recording && (
                      <div style={{
                        position: 'absolute', top: 12, left: 12, display: 'flex', alignItems: 'center', gap: 6,
                        padding: '6px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                        background: liveAttention === 'away' ? 'rgba(239,68,68,0.92)' : 'rgba(34,197,94,0.92)',
                        color: '#fff', transition: 'background 0.25s',
                      }}>
                        {liveAttention === 'away' ? '⚠️ Look at the camera' : '👁️ Eyes on camera'}
                      </div>
                    )}
                  </div>
                )}

                {!recording && !transcribing && !submittingAnswer && (
                  <button onClick={startRecording} className="dash-btn-primary" style={{ padding: '12px 24px', fontSize: 13, fontWeight: 700 }}>
                    {MODE_INFO[session.mode].icon} Start Recording
                  </button>
                )}
                {recording && (
                  <button onClick={stopRecording} className="dash-btn-outline" style={{ padding: '12px 24px', fontSize: 13, fontWeight: 700, borderColor: t.danger, color: t.danger }}>
                    ⏹ Stop Recording
                  </button>
                )}
                {!recording && (transcribing || submittingAnswer) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                    <div style={{ width: 16, height: 16, border: `2px solid ${t.border}`, borderTopColor: t.accent, borderRadius: '50%', animation: 'spin 0.7s linear infinite' }}/>
                    <p style={{ fontSize: 13, color: t.textMuted }}>{transcribing ? 'Transcribing your answer…' : 'Scoring your answer…'}</p>
                  </div>
                )}
                <p style={{ fontSize: 11, color: t.textFaint, marginTop: 14 }}>One take, just like the real thing: your answer is scored the moment you stop recording, exactly as spoken.</p>
              </div>
            )}
          </div>
        )}

        {lastAnswered?.feedback && (
          <div style={{ ...card, marginTop: 16, padding: '20px 22px', background: `${t.accent}08` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: t.accent }}>💡 Feedback on your last answer</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {session.mode === 'video' && <CameraPresenceBadge attention={lastAnswered.attention} t={t} />}
                <ScoreBadge score={lastAnswered.score ?? 0} t={t} />
              </div>
            </div>
            <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.7 }}>{lastAnswered.feedback}</p>
            <AnswerHint hint={lastAnswered.hint} t={t} />
            {session.mode !== 'text' && lastAnswered.audio_feedback && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${t.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <p style={{ fontSize: 12, fontWeight: 700, color: t.accent }}>🎙️ Spoken Delivery</p>
                  <ScoreBadge score={lastAnswered.audio_score ?? 0} t={t} />
                </div>
                <p style={{ fontSize: 13, color: t.textMuted, lineHeight: 1.7 }}>{lastAnswered.audio_feedback}</p>
              </div>
            )}
            {session.mode !== 'text' && lastAnswered.answer_transcript && (
              <TranscriptReveal transcript={lastAnswered.answer_transcript} t={t} />
            )}
          </div>
        )}
      </div>
    );
  }

  // ── Mode + job picker (before generating a session) ───────────────────────
  return (
    <div>
      {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: `1px solid ${t.danger}40`, borderRadius: 10, padding: '10px 14px', marginBottom: 14, color: t.danger, fontSize: 13 }}>{error}</div>}

      {usage?.interviewPrep && !usage.interviewPrep.unlimited && (
        <div style={{ marginBottom: 16, padding: '10px 14px', background: t.bgSecondary || t.bg, border: `1px solid ${t.border}`, borderRadius: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: t.textMuted }}>Sessions this month</span>
            <span style={{ fontSize: 11, fontWeight: 700, color: usage.interviewPrep.used >= usage.interviewPrep.limit ? t.danger : t.textMuted }}>
              {usage.interviewPrep.used} of {usage.interviewPrep.limit} used
            </span>
          </div>
          <div style={{ height: 5, borderRadius: 3, background: t.border, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(100, Math.round((usage.interviewPrep.used / Math.max(usage.interviewPrep.limit, 1)) * 100))}%`, borderRadius: 3, background: usage.interviewPrep.used >= usage.interviewPrep.limit ? t.danger : t.accent, transition: 'width 0.3s' }} />
          </div>
        </div>
      )}

      {applications.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: '48px 28px' }}>
          <div style={{ fontSize: 44, marginBottom: 14 }}>📋</div>
          <h3 style={{ fontSize: 17, fontWeight: 800, color: t.text, marginBottom: 8 }}>Nothing Marked for Interview Prep Yet</h3>
          <p style={{ fontSize: 13, color: t.textMuted }}>Go to <strong>My Applications</strong> and set a job's status to <strong>"Preparing for Interview"</strong> - it'll show up here the moment you do.</p>
        </div>
      ) : (
        <>
          <div style={{ ...card, padding: '22px' }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 14 }}>1. Choose a job you're preparing for</p>
            <div style={{ display: 'grid', gap: 10 }}>
              {applications.map(app => (
                <button
                  key={app.application_id}
                  onClick={() => { setSelectedApp(app); setSelectedMode(null); }}
                  style={{
                    textAlign: 'left', padding: '14px 16px', borderRadius: 10, cursor: 'pointer',
                    border: `1.5px solid ${selectedApp?.application_id === app.application_id ? t.accent : t.border}`,
                    background: selectedApp?.application_id === app.application_id ? `${t.accent}0c` : t.bgCard,
                  }}
                >
                  <p style={{ fontSize: 14, fontWeight: 700, color: t.text }}>{app.job_title}</p>
                  <p style={{ fontSize: 12, color: t.textMuted }}>{app.company}{app.sessions.length > 0 ? ` · ${app.sessions.length} of 3 attempts used` : ''}</p>
                </button>
              ))}
            </div>
          </div>

          {selectedApp && (
            <div style={{ ...card, padding: '22px', marginTop: 16 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: t.text, marginBottom: 4 }}>2. Choose how you want to practice</p>
              <p style={{ fontSize: 12, color: t.textMuted, marginBottom: 14 }}>Each job gets one attempt per mode, three attempts total. Click a completed or in-progress mode to view it or keep going.</p>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {['text', 'voice', 'video'].map(m => {
                  const available = availableModes.includes(m);
                  const existing = selectedApp.sessions.find(s => s.mode === m);
                  const isDone = existing && existing.overall_feedback;
                  const isInProgress = existing && !existing.overall_feedback;
                  return (
                    <button
                      key={m}
                      onClick={() => {
                        if (!available) return;
                        if (existing) { resumeSession(existing.id); return; }
                        setSelectedMode(m);
                      }}
                      disabled={!available}
                      style={{
                        position: 'relative', flex: '1 1 140px', padding: '16px', borderRadius: 12, textAlign: 'center', cursor: available ? 'pointer' : 'not-allowed',
                        border: `1.5px solid ${selectedMode === m ? t.accent : isDone ? t.success : isInProgress ? t.gold : t.border}`,
                        background: selectedMode === m ? `${t.accent}0c` : isDone ? `${t.success}0a` : isInProgress ? `${t.gold}0a` : t.bgCard,
                        opacity: available ? 1 : 0.45,
                      }}
                    >
                      <div style={{ fontSize: 24, marginBottom: 6 }}>{MODE_INFO[m].icon}</div>
                      <p style={{ fontSize: 13, fontWeight: 700, color: t.text }}>{MODE_INFO[m].label}</p>
                      {m === 'video' && (
                        <p style={{ fontSize: 9, fontWeight: 800, color: t.gold, marginTop: 3, letterSpacing: '0.02em' }}>👁️ AI CAMERA PRESENCE COACHING</p>
                      )}
                      {!available && <p style={{ fontSize: 10, color: t.gold, marginTop: 4 }}>{MODE_INFO[m].requiresLabel}</p>}
                      {available && isDone && <p style={{ fontSize: 10, fontWeight: 700, color: t.success, marginTop: 4 }}>✅ Completed · View</p>}
                      {available && isInProgress && <p style={{ fontSize: 10, fontWeight: 700, color: t.gold, marginTop: 4 }}>⏳ In Progress · Continue</p>}
                      {available && !existing && <p style={{ fontSize: 10, color: t.textFaint, marginTop: 4 }}>Attempt available</p>}
                    </button>
                  );
                })}
              </div>
              {!availableModes.includes('video') && (
                <div style={{ marginTop: 14, padding: '12px 16px', borderRadius: 10, background: `${t.gold}0c`, border: `1px solid ${t.gold}30`, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 18 }}>👑</span>
                  <p style={{ fontSize: 12, color: t.textMuted, lineHeight: 1.6 }}>
                    <strong style={{ color: t.text }}>Elite unlocks Video mode with AI Camera Presence Coaching</strong> - practice holding real eye contact with the camera, with live feedback and a presence score, the exact confidence a hiring manager reads in your first few seconds.
                  </p>
                </div>
              )}

              <button onClick={startSession} disabled={!selectedMode || generating} className="dash-btn-primary" style={{ marginTop: 20, padding: '13px 28px', fontSize: 14, fontWeight: 700 }}>
                {generating ? '✨ Preparing your questions…' : '✨ Start Mock Interview'}
              </button>
            </div>
          )}

        </>
      )}
    </div>
  );
};

export default InterviewPrep;
