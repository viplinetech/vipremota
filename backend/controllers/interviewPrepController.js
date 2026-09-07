// interviewPrepController.js
// Available to every active subscriber, strictly scoped to jobs the user
// has actually applied to (never all matched jobs). Text mode on Basic,
// Pro and Elite, voice mode also unlocked on Pro and Elite, video mode
// Elite only. Voice and video answers are transcribed to text and
// immediately discarded, only the resulting transcript and AI feedback
// are ever stored.

const Groq = require('groq-sdk');
const supabase = require('../config/db');
const { callGroqJSON } = require('../utils/groqJSON');
const { getEffectivePlan } = require('../utils/planUtils');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const MODE_LIMITS = { basic: ['text'], pro: ['text', 'voice'], elite: ['text', 'voice', 'video'] };
const MONTHLY_GENERATION_LIMIT = { basic: 6, pro: 15, elite: -1 };

const requirePro = async (email) => {
  const { data: user } = await supabase
    .from('users')
    .select('id, subscription_plan, subscription_expires')
    .eq('email', email)
    .single();

  if (!user) return { allowed: false, status: 404, message: 'User not found' };

  const plan = getEffectivePlan(user.subscription_plan, user.subscription_expires);
  if (!['basic', 'pro', 'elite'].includes(plan)) {
    return { allowed: false, status: 403, message: 'Interview Prep is available on active Basic, Pro and Elite plans. Please subscribe or renew your plan.' };
  }
  return { allowed: true, userId: user.id, plan };
};

const checkMonthlyLimit = async (userId, plan) => {
  const limit = MONTHLY_GENERATION_LIMIT[plan] ?? 15;
  if (limit === -1) return { allowed: true, unlimited: true };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('interview_prep_generation_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart.toISOString());

  if (count >= limit) {
    return { allowed: false, reason: `Monthly limit reached. Your plan allows ${limit} new interview prep sessions per month. Upgrade to Elite for unlimited access.`, used: count, limit };
  }
  return { allowed: true, used: count, limit };
};

// ── GET /api/interview-prep/usage — visible "X of Y used this month" meter ──
const getUsage = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const r = await checkMonthlyLimit(access.userId, access.plan);
    return res.json({
      plan: access.plan,
      interviewPrep: { used: r.used ?? 0, limit: r.limit ?? -1, unlimited: !!r.unlimited },
    });
  } catch (error) {
    console.error('[getUsage] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load usage' });
  }
};

const HUMAN_RULES = `
Rules:
1. Sound 100% human, direct, and specific to this exact role and company, never generic filler
2. NEVER use an em dash (—) anywhere in the output. Use a period, comma, or colon instead
3. Return ONLY the JSON object, nothing else`;

// ── GET /api/interview-prep/eligible-applications ────────────────────────────
// Jobs this user has actually applied to AND deliberately marked "Preparing
// for Interview" in My Applications - not every applied job. The user picks
// which applications they actually want to prep for by setting that status
// themselves (the dropdown in My Applications); this list only ever shows
// what they've chosen, so it stays curated instead of cluttered with every
// job they've ever applied to. 'interviewing' also shows here - a real
// interview being scheduled is always further along than prep, never a
// reason to lose access to it.
const getEligibleApplications = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { data: applications, error } = await supabase
      .from('job_applications')
      .select('id, job_id, status, applied_at, jobs(id, title, company, company_logo, description)')
      .eq('user_id', access.userId)
      .in('status', ['preparing', 'interviewing'])
      .order('applied_at', { ascending: false });

    if (error) throw error;

    const { data: sessions } = await supabase
      .from('interview_prep_sessions')
      .select('id, application_id, mode, overall_feedback, created_at')
      .eq('user_id', access.userId);

    const sessionsByApp = {};
    (sessions || []).forEach(s => {
      if (!sessionsByApp[s.application_id]) sessionsByApp[s.application_id] = [];
      sessionsByApp[s.application_id].push(s);
    });

    const result = (applications || []).map(app => ({
      application_id: app.id,
      job_title: app.jobs?.title || 'Untitled Role',
      company: app.jobs?.company || '',
      company_logo: app.jobs?.company_logo || null,
      applied_at: app.applied_at,
      sessions: sessionsByApp[app.id] || [],
    }));

    res.json({ applications: result, plan: access.plan, availableModes: MODE_LIMITS[access.plan] });
  } catch (error) {
    console.error('[getEligibleApplications] Error:', error.message);
    res.status(500).json({ message: 'Failed to load applied jobs' });
  }
};

// ── GET /api/interview-prep/:sessionId ────────────────────────────────────────
const getSession = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { data, error } = await supabase
      .from('interview_prep_sessions')
      .select('*')
      .eq('id', req.params.sessionId)
      .eq('user_id', access.userId)
      .single();

    if (error || !data) return res.status(404).json({ message: 'Session not found' });
    res.json({ session: data });
  } catch (error) {
    console.error('[getSession] Error:', error.message);
    res.status(500).json({ message: 'Failed to load session' });
  }
};

// ── POST /api/interview-prep/generate ─────────────────────────────────────────
// body: { application_id, mode }
const generateSession = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { application_id, mode } = req.body;
    if (!application_id || !mode) return res.status(400).json({ message: 'application_id and mode are required' });

    const allowedModes = MODE_LIMITS[access.plan] || ['text'];
    if (!allowedModes.includes(mode)) {
      return res.status(403).json({ message: `The ${mode} mode is not available on your current plan.` });
    }

    // Each applied job gets exactly one attempt per mode, three total across
    // text, voice and video (whichever the plan unlocks). If a session for
    // this exact job+mode already exists, resume it instead of burning
    // another attempt on a brand new one, unless it's already finished, in
    // which case that attempt is used up for good.
    const { data: existingSession } = await supabase
      .from('interview_prep_sessions')
      .select('*')
      .eq('user_id', access.userId)
      .eq('application_id', application_id)
      .eq('mode', mode)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();

    if (existingSession) {
      if (!existingSession.overall_feedback) {
        return res.json({ message: 'Resuming your existing session', session: existingSession });
      }
      return res.status(403).json({
        message: `You've already used your ${mode} attempt for this job. Each job you apply to gets one attempt per mode (text, voice, video), try a different mode if your plan unlocks it.`,
        attemptUsed: true,
      });
    }

    const limitCheck = await checkMonthlyLimit(access.userId, access.plan);
    if (!limitCheck.allowed) return res.status(429).json({ message: limitCheck.reason, limitReached: true });

    const { data: application, error: appErr } = await supabase
      .from('job_applications')
      .select('id, job_id, status, jobs(id, title, company, description)')
      .eq('id', application_id)
      .eq('user_id', access.userId)
      .single();

    if (appErr || !application) return res.status(404).json({ message: 'Application not found. You can only prepare for jobs you have applied to.' });

    // Enforced server-side too, not just hidden from the eligible-applications
    // list - the user marks a job "Preparing for Interview" (or later,
    // "Interviewing") themselves in My Applications, and that's what
    // actually unlocks prep for it, not the reverse.
    if (!['preparing', 'interviewing'].includes(application.status)) {
      return res.status(403).json({ message: 'Mark this job "Preparing for Interview" in My Applications first, then come back here to start practicing.' });
    }

    const job = application.jobs;
    const { data: user } = await supabase
      .from('users')
      .select('job_headline, specialties, skills')
      .eq('id', access.userId)
      .single();

    const skills = Array.isArray(user?.skills) ? user.skills.join(', ') : (user?.skills || '');

    const prompt = `You are an expert interview coach preparing a candidate for a real interview.

JOB THEY APPLIED TO:
Title: ${job?.title || 'Unknown role'}
Company: ${job?.company || 'Unknown company'}
Job description: ${(job?.description || '').slice(0, 2500)}

CANDIDATE:
Current role/headline: ${user?.job_headline || ''}
Specialties: ${user?.specialties || ''}
Skills: ${skills}

Generate exactly 6 interview questions this candidate should practice, specifically tailored to this job description and company, covering a mix of: role-specific technical or skills questions, behavioral questions relevant to the responsibilities listed, and one question about why they want to work at this specific company.

Return a JSON object with EXACTLY this shape:
{
  "questions": [
    { "id": 1, "question": "the exact interview question text" },
    ... exactly 6 entries, numbered 1 to 6 ...
  ]
}
${HUMAN_RULES}`;

    const result = await callGroqJSON(prompt, 1800);
    const questions = (Array.isArray(result.questions) ? result.questions : []).map((q, i) => ({
      id: i + 1,
      question: q.question || `Question ${i + 1}`,
      answer_transcript: null,
      feedback: null,
      done: false,
    }));

    const { data: session, error: insertErr } = await supabase
      .from('interview_prep_sessions')
      .insert({
        user_id: access.userId,
        application_id,
        job_title: job?.title || 'Untitled Role',
        company: job?.company || '',
        mode,
        questions,
        overall_feedback: null,
      })
      .select()
      .single();

    if (insertErr) throw insertErr;

    await supabase.from('interview_prep_generation_log').insert({ user_id: access.userId });

    res.json({ message: 'Interview prep session created', session });
  } catch (error) {
    console.error('[generateSession] Error:', error.message);
    res.status(500).json({ message: 'Generation failed. Please check your connection and try again.', error: error.message });
  }
};

// ── POST /api/interview-prep/transcribe ───────────────────────────────────────
// multipart audio upload (field "audio"). Transcribes and immediately
// discards the audio, only the returned text is ever used or stored.
const transcribeAnswer = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    if (!req.file) return res.status(400).json({ message: 'No audio file received' });

    const file = new File([req.file.buffer], 'answer.webm', { type: req.file.mimetype || 'audio/webm' });
    const transcription = await groq.audio.transcriptions.create({
      file,
      model: 'whisper-large-v3',
      response_format: 'json',
    });

    res.json({ transcript: transcription.text || '' });
  } catch (error) {
    console.error('[transcribeAnswer] Error:', error.message);
    res.status(500).json({ message: 'Could not transcribe your answer. Please try again or switch to text mode.' });
  }
};

// Camera-presence penalty for Video mode. Deterministic and transparent
// (never left to the AI to guess at), computed from the on-device tracker's
// summary for that single answer: how much of the answer was spent looking
// away, and how many distinct times the candidate looked away for long
// enough to count. Brief natural glances never reach this at all, the
// tracker itself only reports sustained away-streaks past its grace period.
const MAX_ATTENTION_PENALTY = 30;
const computeAttentionPenalty = (attention) => {
  if (!attention || !attention.totalSeconds) return { penalty: 0, awayRatio: 0 };
  const awaySeconds = Math.max(0, Number(attention.awaySeconds) || 0);
  const totalSeconds = Math.max(1, Number(attention.totalSeconds) || 1);
  const awayEvents = Math.max(0, Number(attention.awayEvents) || 0);
  const awayRatio = Math.min(1, awaySeconds / totalSeconds);
  const penalty = Math.min(MAX_ATTENTION_PENALTY, Math.round(awayRatio * 40) + awayEvents * 3);
  return { penalty, awayRatio };
};

// ── POST /api/interview-prep/:sessionId/answer ────────────────────────────────
// body: { questionId, transcript, attention? }
const submitAnswer = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { questionId, transcript, attention } = req.body;
    if (!questionId || !transcript?.trim()) return res.status(400).json({ message: 'questionId and transcript are required' });

    const { data: session, error: fetchErr } = await supabase
      .from('interview_prep_sessions')
      .select('id, mode, questions')
      .eq('id', req.params.sessionId)
      .eq('user_id', access.userId)
      .single();

    if (fetchErr || !session) return res.status(404).json({ message: 'Session not found' });

    const questions = session.questions || [];
    const idx = questions.findIndex(q => Number(q.id) === Number(questionId));
    if (idx === -1) return res.status(404).json({ message: 'Question not found in this session' });

    // Spoken delivery (voice and video, both go through the same transcript)
    // is scored on a separate axis from content: content quality asks "was
    // this a good answer", delivery quality asks "did it sound like a
    // confident, real interview answer when spoken aloud". Evaluated from
    // the transcript itself, since filler words, false starts, hedging
    // language and run-on sentences all show up in text exactly as spoken.
    const isSpoken = session.mode === 'voice' || session.mode === 'video';
    const audioSection = isSpoken ? `

Separately, score the SPOKEN DELIVERY of this answer 0 to 100, judged purely from how it would sound aloud, not the content itself:
- Filler words and verbal tics ("um", "uh", "like", "you know", "so yeah") dragging down clarity
- False starts, self-interruptions, or visibly rambling, unfinished sentences
- Hedging language that undercuts confidence ("I think maybe", "I'm not really sure but", "kind of, sort of")
- Pacing: does it read like a controlled, confident answer, or a rushed/meandering one

Scoring bands: 0-40 heavy filler or hedging throughout, hard to follow spoken aloud. 41-65 noticeable filler or hesitation but understandable. 66-84 mostly clean delivery, a little filler or one rough patch. 85-99 confident and clean with at most a minor slip. 100 reserved for genuinely polished, filler-free delivery.

Write audio feedback in the same sharp coach's voice, maximum 2 short sentences: if below 100, name the specific delivery habit to fix (e.g. "Cut the \\"um\\" at the start of sentences.", "Finish the thought before moving to the next point.").` : '';

    const audioSchema = isSpoken ? `,
  "audio_score": 0,
  "audio_feedback": "short, punchy delivery feedback, maximum 2 sentences"` : '';

    const prompt = `You are a senior hiring manager scoring a candidate's real interview answer. Whether this answer came from typing or from a transcribed voice recording, judge only the words, exactly as a hiring manager reading a transcript would.

QUESTION: ${questions[idx].question}
CANDIDATE'S ANSWER: ${transcript}

Score this answer 0 to 100, strictly and realistically, never generously:
- Relevance: does it actually answer the question asked, or dodge it
- Specificity: real examples, numbers, and named outcomes beat vague claims ("I'm a team player" with nothing behind it scores low)
- Structure: for behavioral questions, is there a clear situation, action, and result (STAR); for technical/role questions, is the reasoning clear and correct
- Communication: is it confident and concise, not rambling or padded with filler

Scoring bands: 0-40 vague/off-topic/no real content. 41-65 on-topic but generic or thin on specifics. 66-84 solid, specific, reasonably structured. 85-99 strong, specific, well-structured with only a minor gap. 100 reserved only for an answer with zero room for improvement, do not give 100 unless it is genuinely flawless.

Then write feedback in a sharp coach's voice, maximum 2 short sentences, no padding, no generic praise like "good job" without saying exactly what:
- If score is 100: one crisp line naming exactly what made it excellent.
- If score is below 100: one line naming the single biggest gap, then one line giving the exact fix as a direct instruction (e.g. "Lead with the result first.", "Add a real number.", "Name the actual tool you used.").

Separately, write an answer hint: plain-language guidance on what a strong answer to THIS exact question should actually say, grounded in the candidate's own answer where it's already on the right track. Not a script to memorize word for word, explain the shape and substance of a great answer: what to lead with, what specific kind of detail or example belongs in the middle, and how to close. For a behavioral question, walk through it as situation, action, result in plain words. For a technical or role question, name the specific points a strong answer would cover. Maximum 3 sentences, plain and direct, no jargon, no filler.
${audioSection}
Return a JSON object with EXACTLY this shape:
{
  "score": 0,
  "feedback": "the short, punchy feedback, maximum 2 sentences",
  "hint": "plain-language guidance on what a strong answer should say, maximum 3 sentences"${audioSchema}
}
${HUMAN_RULES}`;

    const result = await callGroqJSON(prompt, isSpoken ? 750 : 550);
    const aiScore = Math.max(0, Math.min(100, Math.round(Number(result.score) || 0)));

    const { penalty: attentionPenalty, awayRatio } = computeAttentionPenalty(attention);
    const score = Math.max(0, aiScore - attentionPenalty);

    let feedback = result.feedback || '';
    if (attentionPenalty > 0) {
      const awaySeconds = Math.round(Number(attention.awaySeconds) || 0);
      const awayEvents = Math.round(Number(attention.awayEvents) || 0);
      feedback += ` You looked away from the camera for about ${awaySeconds}s across ${awayEvents} moment${awayEvents === 1 ? '' : 's'} on this answer, costing you ${attentionPenalty} point${attentionPenalty === 1 ? '' : 's'}. Keep your eyes on the camera the way you would hold eye contact with a real interviewer.`;
    }

    // Content score and delivery score are judged on entirely separate
    // grounds, by design, and never blended into one number: a great answer
    // delivered with heavy filler still scores well on content, and a
    // clean, confident delivery of a weak answer still scores poorly on
    // content. Each gets its own score and its own feedback.
    const audioScore = isSpoken ? Math.max(0, Math.min(100, Math.round(Number(result.audio_score) || 0))) : null;

    questions[idx] = {
      ...questions[idx],
      answer_transcript: transcript, feedback, hint: result.hint || '', score, done: true,
      ...(isSpoken ? { audio_score: audioScore, audio_feedback: result.audio_feedback || '' } : {}),
      ...(attention ? { attention: { awaySeconds: attention.awaySeconds, awayEvents: attention.awayEvents, totalSeconds: attention.totalSeconds, awayRatio, penalty: attentionPenalty } } : {}),
    };

    const { error: updateErr } = await supabase
      .from('interview_prep_sessions')
      .update({ questions, updated_at: new Date() })
      .eq('id', session.id);

    if (updateErr) throw updateErr;

    res.json({ message: 'Answer recorded', questions });
  } catch (error) {
    console.error('[submitAnswer] Error:', error.message);
    res.status(500).json({ message: 'Failed to process your answer. Please try again.', error: error.message });
  }
};

// Deterministic, tiered camera-presence commendation/advice for the whole
// session — never left to the AI, so a candidate with a perfect 100%
// average is always commended, and one who wasn't is always given real,
// specific advice, with zero risk of an AI-generated summary contradicting
// the exact numbers already shown per answer.
const buildPresenceSummary = (avgPresence) => {
  if (avgPresence >= 100) {
    return "Outstanding camera presence: you held eye contact with the camera through every single answer, exactly the confidence a real interviewer reads as trustworthy and prepared. Keep this up, it's a genuine strength.";
  }
  if (avgPresence >= 90) {
    return `Strong camera presence at ${avgPresence}% average, with only brief lapses. You're close to holding full eye contact the entire session, tighten that last stretch and this becomes a real strength in the actual interview.`;
  }
  if (avgPresence >= 70) {
    return `Solid but inconsistent camera presence at ${avgPresence}% average. You looked away often enough that a real interviewer would notice. Before your next session, practice keeping your eyes on the camera lens itself, not the screen, even while thinking through an answer.`;
  }
  if (avgPresence >= 40) {
    return `Camera presence needs real work at ${avgPresence}% average: you spent a meaningful share of this session looking away, which reads as distracted or unprepared to an interviewer. Try positioning your notes directly behind your camera, and practice pausing silently instead of glancing away when you need a moment to think.`;
  }
  return `Camera presence was a significant issue this session at ${avgPresence}% average. In a real interview, this reads as disengaged even if your answers are strong. Before your next attempt, remove any second screen or notes from view and practice holding eye contact with your camera through short, low-pressure recordings first.`;
};

// Same pattern for spoken delivery quality, averaged across every voice or
// video answer in the session, kept entirely separate from both content
// score and camera-presence score.
const buildAudioSummary = (avgAudio) => {
  if (avgAudio >= 100) {
    return "Your spoken delivery was polished throughout, clean, confident, and free of filler. That's exactly how a strong candidate sounds in a real interview.";
  }
  if (avgAudio >= 85) {
    return `Confident, clean delivery at ${avgAudio}% average with only minor slips. A little more polish on filler words and this is interview-ready.`;
  }
  if (avgAudio >= 65) {
    return `Understandable delivery at ${avgAudio}% average, but noticeable filler words and hesitation crept in. Practice pausing silently instead of saying "um" or "like" when you need a moment, silence reads far more confident than filler.`;
  }
  if (avgAudio >= 40) {
    return `Delivery needs focused practice at ${avgAudio}% average: frequent filler words, hedging phrases, or rambling made your answers harder to follow aloud. Try recording yourself answering out loud and counting your filler words, awareness alone cuts them fast.`;
  }
  return `Spoken delivery was a real weak point this session at ${avgAudio}% average, heavy on filler and hesitation. Slow down, plan your first sentence before you start speaking, and practice pausing instead of filling silence, this alone will noticeably change how confident you sound.`;
};

// ── POST /api/interview-prep/:sessionId/complete ──────────────────────────────
const completeSession = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { data: session, error: fetchErr } = await supabase
      .from('interview_prep_sessions')
      .select('id, mode, job_title, company, questions')
      .eq('id', req.params.sessionId)
      .eq('user_id', access.userId)
      .single();

    if (fetchErr || !session) return res.status(404).json({ message: 'Session not found' });

    const answered = (session.questions || []).filter(q => q.done);
    if (!answered.length) return res.status(400).json({ message: 'Answer at least one question before completing the session' });

    // The overall score is a hard average of the real per-answer scores
    // already computed in submitAnswer, not a fresh AI guess, so it can
    // never disagree with the individual question scores shown to the user.
    const overallScore = Math.round(answered.reduce((sum, q) => sum + (Number(q.score) || 0), 0) / answered.length);

    // Camera presence (Video only) and spoken delivery (Voice + Video) are
    // summarized on their own separate grounds from the content score above.
    let presenceSummary = null, avgPresence = null;
    if (session.mode === 'video') {
      const withAttention = answered.filter(q => q.attention);
      if (withAttention.length) {
        avgPresence = Math.round(withAttention.reduce((sum, q) => sum + (1 - Math.min(1, Number(q.attention.awayRatio) || 0)) * 100, 0) / withAttention.length);
        presenceSummary = buildPresenceSummary(avgPresence);
      }
    }
    let audioSummary = null, avgAudio = null;
    if (session.mode === 'voice' || session.mode === 'video') {
      const withAudio = answered.filter(q => q.audio_score !== undefined && q.audio_score !== null);
      if (withAudio.length) {
        avgAudio = Math.round(withAudio.reduce((sum, q) => sum + (Number(q.audio_score) || 0), 0) / withAudio.length);
        audioSummary = buildAudioSummary(avgAudio);
      }
    }

    const transcriptSummary = answered.map(q => `Q: ${q.question}\nA: ${q.answer_transcript}\nScore: ${q.score}/100`).join('\n\n');

    const prompt = `You are a senior hiring manager. This candidate just completed a mock interview for the role of ${session.job_title} at ${session.company}, scoring ${overallScore}/100 overall.

${transcriptSummary}

Write a short, punchy performance summary, maximum 3 sentences total, no padding, no generic filler: one sentence naming their strongest specific moment (reference what they actually said), one sentence naming the single biggest thing to fix before the real interview, one closing sentence of direct encouragement grounded in something real they did well.

Return a JSON object with EXACTLY this shape:
{
  "overall_feedback": "the short punchy summary, maximum 3 sentences"
}
${HUMAN_RULES}`;

    const result = await callGroqJSON(prompt, 500);

    const { error: updateErr } = await supabase
      .from('interview_prep_sessions')
      .update({
        overall_feedback: result.overall_feedback || '', updated_at: new Date(),
        presence_summary: presenceSummary, avg_presence: avgPresence,
        audio_summary: audioSummary, avg_audio_score: avgAudio,
      })
      .eq('id', session.id);

    if (updateErr) throw updateErr;

    res.json({
      message: 'Session completed', overall_feedback: result.overall_feedback, overall_score: overallScore,
      presence_summary: presenceSummary, avg_presence: avgPresence,
      audio_summary: audioSummary, avg_audio_score: avgAudio,
    });
  } catch (error) {
    console.error('[completeSession] Error:', error.message);
    res.status(500).json({ message: 'Failed to complete session', error: error.message });
  }
};

module.exports = {
  getEligibleApplications,
  getSession,
  generateSession,
  transcribeAnswer,
  submitAnswer,
  completeSession,
  getUsage,
};
