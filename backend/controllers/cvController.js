// cvController.js
// CV and Cover Letter generation — Gemini (see callGeminiText), using the
// same comprehensive, heavily-tuned prompts this app has refined across
// many rounds of live testing. No pure-code skeleton pipeline (that
// approach was tried and removed, see backend/cv/ deletion) and no Claude.
// Gemini specifically (not Groq, used for the rest of this app's AI
// features) because live side-by-side testing showed it respecting the
// "never invent a number/claim" instruction where Groq did not - slower
// per generation, but this is the one place in the app where a fabricated
// fact in the output is the worst possible failure mode.
const supabase = require('../config/db');
const { callGeminiText } = require('../utils/geminiText');

// Separate monthly caps for CV vs Cover Letter (admin-overridable via
// plans_json: cv_per_month / coverletter_per_month, -1 = unlimited). This
// is the single source of truth for these numbers — nothing in the
// frontend should ever hardcode them; they're read from here via
// GET /api/cv/plan-limits (see getPlanLimits below).
// cvprompt is its OWN pool, separate from cv - the free "Get CV Prompt"
// (copy-to-ChatGPT/Claude) path used to draw down the SAME quota as a paid
// direct AI generation, which meant once a Basic user used their AI CVs for
// the month, the free prompt fallback was ALSO blocked - defeating its
// purpose as a fallback. Now it has its own monthly allowance so it's
// genuinely still available after the AI-generation quota runs out.
const DEFAULT_MONTHLY_LIMITS = {
  trial: { cv: 2,  coverletter: 1,  cvprompt: 3  },
  basic: { cv: 5,  coverletter: 3,  cvprompt: 10 },
  pro:   { cv: 30, coverletter: 15, cvprompt: -1 },
  elite: { cv: 60, coverletter: 30, cvprompt: -1 },
};

const loadPlansJson = async () => {
  const { data: setting } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'plans_json')
    .single();
  try {
    return typeof setting?.value === 'string' ? JSON.parse(setting.value) : (setting?.value || {});
  } catch {
    return {};
  }
};

// ── Helper: get user plan and check the monthly CV/Cover Letter limit ────────
// docType is 'cv' or 'coverletter' — each has its own separate monthly pool.
const checkCVLimit = async (userEmail, docType) => {
  // Get user plan
  const { data: user } = await supabase
    .from('users')
    .select('id, subscription_plan, subscription_expires')
    .eq('email', userEmail)
    .single();

  if (!user) return { allowed: false, reason: 'User not found' };

  const plan    = user.subscription_plan || 'trial';
  const expires = user.subscription_expires ? new Date(user.subscription_expires) : null;
  const expired = expires && expires < new Date();

  // If plan expired, treat as trial
  const effectivePlan = expired ? 'trial' : plan;

  const plansJson = await loadPlansJson();
  const planData = plansJson[effectivePlan] || {};

  const overrideKey = docType === 'cv' ? 'cv_per_month' : docType === 'cvprompt' ? 'cvprompt_per_month' : 'coverletter_per_month';
  const defaultLimit = (DEFAULT_MONTHLY_LIMITS[effectivePlan] || DEFAULT_MONTHLY_LIMITS.trial)[docType];
  const monthlyLimit = planData[overrideKey] !== undefined ? Number(planData[overrideKey]) : defaultLimit;

  // -1 means unlimited
  if (monthlyLimit === -1) {
    return { allowed: true, plan: effectivePlan, userId: user.id };
  }

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  let countQuery = supabase
    .from('cv_history')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('doc_type', docType)
    .gte('created_at', monthStart.toISOString());

  // Free "Get Prompt" usage recorded under 'cv'/'coverletter' before the
  // dedicated 'cvprompt' pool existed (or if it's ever mistagged again for
  // any reason) must never count against the REAL paid-generation quota -
  // excluded here by its known placeholder output text rather than by
  // doc_type alone, so old mistagged rows are caught too, not just new ones.
  if (docType === 'cv' || docType === 'coverletter') {
    countQuery = countQuery.not('output', 'ilike', '[Generated via the free copy%');
  }

  const { count } = await countQuery;

  if (count >= monthlyLimit) {
    const label = docType === 'cv' ? 'CV' : docType === 'cvprompt' ? 'CV Prompt' : 'Cover Letter';
    return {
      allowed:   false,
      reason:    `Monthly limit reached. ${planData.name || effectivePlan} plan allows ${monthlyLimit} ${label} generations per month. Upgrade for more.`,
      limit:     monthlyLimit,
      used:      count,
      plan:      effectivePlan,
    };
  }

  return { allowed: true, plan: effectivePlan, userId: user.id, used: count, limit: monthlyLimit };
};

// ── GENERATE CV ───────────────────────────────────────────────────────────────
const generateCV = async (req, res) => {
  try {
    // Check monthly limit
    const limitCheck = await checkCVLimit(req.user.email, 'cv');
    if (!limitCheck.allowed) {
      return res.status(429).json({ message: limitCheck.reason, limitReached: true });
    }

    const { job_id, jobTitle, jobDescription, company, userProfile, systemPrompt, userPrompt } = req.body;

    if (!jobTitle || !jobDescription || !userProfile) {
      return res.status(400).json({ message: 'Job title, description and user profile are required' });
    }

    // Generating an ATS CV for a job outside VipRemota's own listings (no
    // job_id — the job was pasted in manually) is a Pro/Elite capability.
    // A real VipRemota job_id always passes, regardless of plan.
    if (!job_id && !['pro', 'elite'].includes(limitCheck.plan)) {
      return res.status(403).json({
        message: 'Generating a CV for a job outside VipRemota is available on the Pro and Elite plans. Upgrade to unlock this, or apply to a job listed on VipRemota to generate a CV for it on your current plan.',
        upgradeRequired: true,
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error('Gemini is not configured on this server. Please contact support.');
    }

    // If frontend sent its own rich prompts, use them directly (preferred path)
    if (systemPrompt && userPrompt) {
      // gemini-3.6-flash is a reasoning model - its hidden "thinking"
      // tokens count against this SAME budget, not a separate one, and
      // this prompt's elaborate rule set ("silently identify... silently
      // verify...") induces a lot of it. Confirmed live: this exact prompt
      // burned 2,877-3,259 thinking tokens alone, leaving under 500 for
      // the actual CV and hitting MAX_TOKENS before EDUCATION - the root
      // cause of "The AI is having trouble completing your CV" errors.
      // 8000 leaves comfortable margin over both the measured worst-case
      // thinking cost and the ~900-1200 visible output tokens a typical
      // CV under this prompt needs.
      const cv = await callGeminiText(`${systemPrompt}\n\n${userPrompt}`, 8000, 'cv');
      console.log(`[generateCV] response length: ${cv.length} chars, ~${Math.round(cv.length / 4)} tokens. Starts: "${cv.slice(0, 80).replace(/\n/g, ' ')}" Ends: "${cv.slice(-80).replace(/\n/g, ' ')}"`);
      const wordCount = cv.split(/\s+/).length;
      const jobKeywords = jobDescription.toLowerCase().split(/\s+/).filter(w => w.length > 4);
      const matchedKeywords = jobKeywords.filter(kw => cv.toLowerCase().includes(kw));
      const atsScore = Math.min(98, Math.round((matchedKeywords.length / Math.max(jobKeywords.length, 1)) * 100) + 40);
      return res.json({ cv, wordCount, atsScore, provider: 'gemini' });
    }

    const prompt = `You are a professional CV writer specializing in remote jobs for African professionals.

Create a tailored ATS-optimized CV for this candidate applying for a remote role.

JOB TITLE: ${jobTitle}

JOB DESCRIPTION:
${jobDescription}

CANDIDATE PROFILE:
Name: ${userProfile.name}
Headline: ${userProfile.headline || userProfile.job_headline || ''}
Skills: ${Array.isArray(userProfile.skills) ? userProfile.skills.join(', ') : userProfile.skills || ''}
Experience Level: ${userProfile.experience_level || ''}
Years of Experience: ${userProfile.years_experience || ''}
Categories: ${Array.isArray(userProfile.job_categories) ? userProfile.job_categories.join(', ') : ''}
Country: ${userProfile.country || 'Nigeria'}
LinkedIn: ${userProfile.linkedin_url || ''}
Portfolio: ${userProfile.portfolio_url || ''}

Follow this exact structure:

[FULL NAME]
[Job Title matching the role applied for]
${userProfile.country || 'Nigeria'} | Remote Worldwide | [email] | [linkedin]

PROFESSIONAL SUMMARY
2-3 sentences packed with keywords from the job description. Position the candidate as the ideal fit.

CORE COMPETENCIES
Organize skills into 3 groups of 4 that match job requirements.

PROFESSIONAL EXPERIENCE
[Most Recent Job Title] | [Date Range]
[Company Name] | Remote
• Achievement with measurable result and tool used
• Achievement with business impact
• Achievement with scope or scale

EDUCATION
[Degree] | [Institution] | [Year]

CERTIFICATIONS
[List relevant certifications if applicable]

Rules:
1. Extract all keywords from job description naturally — this is for ATS
2. No tables, columns, or special characters — plain text only
3. Every bullet point starts with a strong action verb
4. Mention WAT timezone and overlap availability for US/EU hours
5. Sound completely human, professional and confident
6. Tailor everything specifically to the job description provided
7. Return only the CV text — no extra commentary`;

    // Same reasoning-model token budget fix as the rich-prompt path above -
    // this legacy prompt is simpler so needs less, but still enough
    // headroom over hidden thinking tokens to avoid the same truncation.
    const cv = await callGeminiText(prompt, 5000, 'cv');

    // ATS score calculation
    const wordCount = cv.split(/\s+/).length;
    const jobKeywords = jobDescription.toLowerCase().split(/\s+/).filter(w => w.length > 4);
    const cvLower = cv.toLowerCase();
    const matchedKeywords = jobKeywords.filter(kw => cvLower.includes(kw));
    const atsScore = Math.min(
      98,
      Math.round((matchedKeywords.length / Math.max(jobKeywords.length, 1)) * 100) + 40
    );

    return res.json({
      message: 'CV generated successfully',
      cv,
      wordCount,
      atsScore,
      provider: 'gemini',
    });

  } catch (error) {
    console.error('CV generation error:', error.message);
    return res.status(500).json({
      message: error.message || 'Something went wrong while generating your CV. Please try again in a moment.',
    });
  }
};

// ── GENERATE COVER LETTER ─────────────────────────────────────────────────────
const generateCoverLetter = async (req, res) => {
  try {
    // Check monthly limit
    const limitCheck = await checkCVLimit(req.user.email, 'coverletter');
    if (!limitCheck.allowed) {
      return res.status(429).json({ message: limitCheck.reason, limitReached: true });
    }

    const { job_id, jobTitle, company, jobDescription, userProfile, tone, systemPrompt, userPrompt } = req.body;

    // Same Pro/Elite gate as CV generation — no job_id means this is a
    // job pasted in from outside VipRemota.
    if (!job_id && !['pro', 'elite'].includes(limitCheck.plan)) {
      return res.status(403).json({
        message: 'Generating a cover letter for a job outside VipRemota is available on the Pro and Elite plans. Upgrade to unlock this, or apply to a job listed on VipRemota to generate one for it on your current plan.',
        upgradeRequired: true,
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error('Gemini is not configured on this server. Please contact support.');
    }

    // Use rich prompts from frontend if provided
    if (systemPrompt && userPrompt) {
      // Confirmed live: this prompt's thinking tokens alone (2,736 measured)
      // exceeded the old 1200 budget, truncating letters mid-sentence -
      // same root cause and fix as the CV path above.
      const coverLetter = await callGeminiText(`${systemPrompt}\n\n${userPrompt}`, 4000, 'cover-letter');
      return res.json({ coverLetter, provider: 'gemini' });
    }

    if (!jobTitle || !company || !jobDescription || !userProfile) {
      return res.status(400).json({
        message: 'Job title, company, description and user profile are required',
      });
    }

    const toneInstruction =
      tone === 'enthusiastic' ? 'Write with high energy and genuine excitement.' :
      tone === 'concise'      ? 'Be direct and brief — no fluff, every sentence earns its place.' :
                                'Write in a polished, professional tone.';

    const prompt = `Write a compelling cover letter for a remote job application. ${toneInstruction}

JOB TITLE: ${jobTitle}
COMPANY: ${company}

JOB DESCRIPTION:
${jobDescription}

CANDIDATE:
Name: ${userProfile.name}
Skills: ${Array.isArray(userProfile.skills) ? userProfile.skills.join(', ') : userProfile.skills || ''}
Experience Level: ${userProfile.experience_level || ''}
Years of Experience: ${userProfile.years_experience || ''}
Country: ${userProfile.country || 'Nigeria'}

Requirements:
1. Address the hiring team professionally
2. Show genuine interest in ${company} specifically
3. Connect candidate skills directly to job requirements
4. Mention remote work readiness and timezone (WAT — overlap with US/EU available)
5. Keep to exactly 3 paragraphs
6. Sound warm, human and confident — not robotic
7. End with a clear, confident call to action

Return only the cover letter text. No subject line, no labels.`;

    const coverLetter = await callGeminiText(prompt, 3000, 'cover-letter');

    return res.json({
      message: 'Cover letter generated successfully',
      coverLetter,
      provider: 'gemini',
    });

  } catch (error) {
    console.error('Cover letter error:', error.message);
    return res.status(500).json({
      message: error.message || 'Something went wrong while generating your cover letter. Please try again in a moment.',
    });
  }
};

// ── POST /api/cv/prompt-usage — gates and records the free "Generate CV
// Prompt" (copy-to-ChatGPT/Claude) path. For the CV prompt specifically,
// this draws from its OWN separate "cvprompt" monthly pool, NOT the same
// pool as a paid direct AI generation - it's meant to still be available
// as a fallback after a user's AI-generation quota for the month is used
// up, so sharing one pool between them would defeat that purpose. Cover
// Letter's free-prompt path is unchanged and still shares the coverletter
// pool. Still respects the same Pro/Elite external-job gate as
// generateCV, rather than being a free, unlimited bypass. ──
const usePromptQuota = async (req, res) => {
  try {
    const { docType, job_id, jobTitle } = req.body;
    const type = docType === 'coverletter' ? 'coverletter' : 'cvprompt';

    const limitCheck = await checkCVLimit(req.user.email, type);
    if (!limitCheck.allowed) {
      return res.status(429).json({ message: limitCheck.reason, limitReached: true });
    }

    // Same rule as generateCV: a prompt for a job outside VipRemota's own
    // listings is a Pro/Elite capability.
    if (!job_id && !['pro', 'elite'].includes(limitCheck.plan)) {
      return res.status(403).json({
        message: 'Getting a CV prompt for a job outside VipRemota is available on the Pro and Elite plans. Upgrade to unlock this, or apply to a job listed on VipRemota to use this on your current plan.',
        upgradeRequired: true,
      });
    }

    await supabase.from('cv_history').insert({
      user_id:   limitCheck.userId,
      doc_type:  type,
      job_title: jobTitle || 'Untitled',
      output:    '[Generated via the free copy-to-ChatGPT/Claude prompt, not VipRemota AI]',
      ats_score: 0,
      job_desc:  '',
    });

    return res.json({ allowed: true });
  } catch (error) {
    console.error('[usePromptQuota] Error:', error.message);
    return res.status(500).json({ message: 'Server error checking usage' });
  }
};

// ── GET /api/cv/usage — this month's CV/Cover Letter usage + limits ──────────
// Read-only: reuses checkCVLimit's counting logic without ever blocking a
// generation. Powers a visible "3 of 5 used this month" meter in the UI —
// showing users where they stand against their plan builds trust and is
// what turns a hard-block error into an expected, unsurprising limit.
const getCVUsage = async (req, res) => {
  try {
    const [cv, coverletter, cvprompt] = await Promise.all([
      checkCVLimit(req.user.email, 'cv'),
      checkCVLimit(req.user.email, 'coverletter'),
      checkCVLimit(req.user.email, 'cvprompt'),
    ]);

    if (!cv.allowed && cv.reason === 'User not found') {
      return res.status(404).json({ message: 'User not found' });
    }

    const toUsage = (r) => ({
      used: r.used ?? 0,
      limit: r.limit ?? -1, // -1 = unlimited
      unlimited: r.limit === undefined,
    });

    return res.json({ plan: cv.plan, cv: toUsage(cv), coverletter: toUsage(coverletter), cvprompt: toUsage(cvprompt) });
  } catch (error) {
    console.error('[getCVUsage] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load usage' });
  }
};

// ── GET /api/cv/plan-limits — PUBLIC, no auth. Returns the real effective
// CV/Cover Letter monthly caps for every plan (admin overrides from
// plans_json merged with the hard-coded defaults above). This is the one
// place the frontend should ever get these numbers from - pricing pages,
// upgrade modals, and plan comparisons must fetch this instead of
// hardcoding a number, so an admin override is reflected everywhere
// instantly with no frontend deploy needed. ──
const getPlanLimits = async (req, res) => {
  try {
    const plansJson = await loadPlansJson();
    const limits = {};
    for (const plan of Object.keys(DEFAULT_MONTHLY_LIMITS)) {
      const override = plansJson[plan] || {};
      const cv = override.cv_per_month !== undefined ? Number(override.cv_per_month) : DEFAULT_MONTHLY_LIMITS[plan].cv;
      const coverletter = override.coverletter_per_month !== undefined ? Number(override.coverletter_per_month) : DEFAULT_MONTHLY_LIMITS[plan].coverletter;
      const cvprompt = override.cvprompt_per_month !== undefined ? Number(override.cvprompt_per_month) : DEFAULT_MONTHLY_LIMITS[plan].cvprompt;
      limits[plan] = { cv, coverletter, cvprompt };
    }
    return res.json({ limits });
  } catch (error) {
    console.error('[getPlanLimits] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load plan limits' });
  }
};

module.exports = { generateCV, generateCoverLetter, getCVUsage, getPlanLimits, usePromptQuota };