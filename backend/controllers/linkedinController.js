// linkedinController.js
// Pro/Elite-only LinkedIn Profile Optimizer — intake-driven, one batch AI
// call per generation (not one call per section), multi-profile so an
// account can optimize LinkedIn profiles for other people too.

const supabase  = require('../config/db');
const { callGroqJSON } = require('../utils/groqJSON');
const { getEffectivePlan } = require('../utils/planUtils');

// LinkedIn Optimizer is a Pro/Elite feature — enforce this server-side too,
// not just via the frontend gate. Uses the expiry-aware effective plan so an
// expired Pro/Elite subscription is correctly excluded, not just raw
// subscription_plan (which never expires on its own).
const requireProOrElite = async (email) => {
  const { data: user } = await supabase
    .from('users')
    .select('id, subscription_plan, subscription_expires')
    .eq('email', email)
    .single();

  if (!user) return { allowed: false, status: 404, message: 'User not found' };
  const plan = getEffectivePlan(user.subscription_plan, user.subscription_expires);
  if (!['pro', 'elite'].includes(plan)) {
    return { allowed: false, status: 403, message: 'LinkedIn Optimizer is a Pro/Elite feature. Please subscribe or renew your plan.' };
  }
  return { allowed: true, userId: user.id, plan };
};

const GUIDE_STEP_KEYS = [
  'photo', 'banner', 'featured', 'education', 'certifications',
  'custom_url', 'contact_info', 'open_to_work', 'industry_location', 'posting',
];

// ── Helper: monthly generation cap, tiered by plan (mirrors cvController's
// checkCVLimit, but counts against a dedicated log table since a single
// profile can be regenerated many times — profile rows don't map 1:1 to
// generation calls) ────────────────────────────────────────────────────────
const checkMonthlyLimit = async (userId, plan) => {
  const { data: setting } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'plans_json')
    .single();

  let plansJson = {};
  try {
    plansJson = typeof setting?.value === 'string' ? JSON.parse(setting.value) : (setting?.value || {});
  } catch {}

  const planData = plansJson[plan] || {};
  const perMonth = planData.linkedin_per_month !== undefined
    ? Number(planData.linkedin_per_month)
    : (plan === 'elite' ? -1 : 5);

  if (perMonth === -1 || perMonth === 0) return { allowed: true, unlimited: true };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('linkedin_generation_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart.toISOString());

  if (count >= perMonth) {
    return {
      allowed: false,
      reason: `Monthly limit reached: ${planData.name || plan} plan allows ${perMonth} LinkedIn optimizations per month. Upgrade for unlimited access.`,
      used: count, limit: perMonth,
    };
  }

  return { allowed: true, used: count, limit: perMonth };
};

// ── GET /api/linkedin/usage — visible "X of Y used this month" meter ────────
const getUsage = async (req, res) => {
  try {
    const access = await requireProOrElite(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const r = await checkMonthlyLimit(access.userId, access.plan);
    return res.json({
      plan: access.plan,
      linkedin: { used: r.used ?? 0, limit: r.limit ?? -1, unlimited: !!r.unlimited },
    });
  } catch (error) {
    console.error('[getUsage] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load usage' });
  }
};

// ── GET /api/linkedin/profiles — list saved profiles for this account ─────────
const listProfiles = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('linkedin_profiles')
      .select('id, label, generated, updated_at')
      .eq('user_id', req.user.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const profiles = (data || []).map(p => {
      const steps = p.generated?.steps || {};
      const doneCount = Object.values(steps).filter(s => s?.done).length;
      return { id: p.id, label: p.label, updated_at: p.updated_at, doneCount };
    });

    return res.json({ profiles });
  } catch (error) {
    console.error('[listProfiles] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load profiles' });
  }
};

// ── POST /api/linkedin/profiles — create a new profile from intake ────────────
const createProfile = async (req, res) => {
  try {
    const { label, ...intake } = req.body;
    if (!label || !label.trim()) return res.status(400).json({ message: 'A profile label is required' });

    const { data, error } = await supabase
      .from('linkedin_profiles')
      .insert({ user_id: req.user.id, label: label.trim(), intake, generated: { steps: {} } })
      .select('id, label, intake, generated, updated_at')
      .single();

    if (error) throw error;
    return res.json({ profile: data });
  } catch (error) {
    console.error('[createProfile] Error:', error.message);
    return res.status(500).json({ message: 'Failed to create profile' });
  }
};

// ── GET /api/linkedin/profiles/:id — full profile (intake + generated) ────────
const getProfile = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('linkedin_profiles')
      .select('id, label, intake, generated, updated_at')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single();

    if (error || !data) return res.status(404).json({ message: 'Profile not found' });
    return res.json({ profile: data });
  } catch (error) {
    console.error('[getProfile] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load profile' });
  }
};

// ── PUT /api/linkedin/profiles/:id/intake — update intake answers ─────────────
const updateIntake = async (req, res) => {
  try {
    const { label, ...intake } = req.body;
    const updates = { intake, updated_at: new Date() };
    if (label && label.trim()) updates.label = label.trim();

    const { data, error } = await supabase
      .from('linkedin_profiles')
      .update(updates)
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .select('id, label, intake, generated, updated_at')
      .single();

    if (error || !data) return res.status(404).json({ message: 'Profile not found' });
    return res.json({ profile: data });
  } catch (error) {
    console.error('[updateIntake] Error:', error.message);
    return res.status(500).json({ message: 'Failed to save answers' });
  }
};

// ── PUT /api/linkedin/profiles/:id/step — mark a step done, edit its content ──
const updateStep = async (req, res) => {
  try {
    const { step, done, content, tip } = req.body;
    if (!step) return res.status(400).json({ message: 'step is required' });

    const { data: row, error: fetchErr } = await supabase
      .from('linkedin_profiles')
      .select('id, generated')
      .eq('id', req.params.id)
      .eq('user_id', req.user.id)
      .single();

    if (fetchErr || !row) return res.status(404).json({ message: 'Profile not found' });

    const current = row.generated || { steps: {} };
    const steps = current.steps || {};
    const existing = steps[step] || {};

    const updatedGenerated = {
      ...current,
      steps: {
        ...steps,
        [step]: {
          ...existing,
          ...(done !== undefined ? { done: !!done } : {}),
          ...(content !== undefined ? { content } : {}),
          ...(tip !== undefined ? { tip } : {}),
        },
      },
    };

    const { error: updateErr } = await supabase
      .from('linkedin_profiles')
      .update({ generated: updatedGenerated, updated_at: new Date() })
      .eq('id', row.id);

    if (updateErr) throw updateErr;
    return res.json({ generated: updatedGenerated });
  } catch (error) {
    console.error('[updateStep] Error:', error.message);
    return res.status(500).json({ message: 'Failed to save progress' });
  }
};

// ── DELETE /api/linkedin/profiles/:id ──────────────────────────────────────────
const deleteProfile = async (req, res) => {
  try {
    const { error } = await supabase
      .from('linkedin_profiles')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', req.user.id);

    if (error) throw error;
    return res.json({ message: 'Profile deleted' });
  } catch (error) {
    console.error('[deleteProfile] Error:', error.message);
    return res.status(500).json({ message: 'Failed to delete profile' });
  }
};

// ── Build the single batch prompt from intake answers ─────────────────────────
const buildBatchPrompt = (intake) => {
  const skills   = Array.isArray(intake.skills) ? intake.skills.join(', ') : (intake.skills || '');
  const history  = Array.isArray(intake.workHistory)
    ? intake.workHistory.filter(w => w?.title || w?.company).map((w, i) =>
        `${i + 1}. ${w.title || ''} at ${w.company || ''}: ${w.notes || ''}`).join('\n')
    : '';

  return `You are the LinkedIn Authority Architect, a specialist conversion copywriter and profile strategist. Based on the candidate information below, generate a complete, professional, captivating LinkedIn profile rebuild and return it as a single JSON object, nothing else, no markdown fences, no commentary.

CANDIDATE INFORMATION:

1. Professional Identity
Name: ${intake.fullName || ''}
Target job titles: ${intake.currentRole || ''}
Target industry & niche: ${intake.niche || ''}
Total years of experience: ${intake.yearsExperience || intake.experienceLevel || ''}
Location preference: ${intake.locationPreference || ''}

2. Core Experience & Metrics
Skills & tools: ${skills}
Structured work history:
${history || '(none provided)'}
Raw resume / job history text (if provided, treat as authoritative source alongside the structured history above): ${intake.resumeRawText || '(none provided)'}
Top achievements (include any stated data, percentages, or revenue impact verbatim, never invent numbers that were not given): ${intake.achievements || ''}
Education, certifications & licenses: ${intake.education || ''}

3. Brand & Positioning
Tone preference: ${intake.tone || 'Professional & Authoritative'}
Unique value proposition (what they solve better than anyone else): ${intake.uvp || ''}
Ideal company culture/type: ${intake.companyCulture || ''}
Wants to avoid / dislikes: ${intake.dislikes || ''}
Target audience (who they want to attract): ${intake.targetAudience || ''}
Primary goal of their LinkedIn presence (e.g. booked calls, inbound leads, newsletter subscribers, job opportunities, partnerships): ${intake.goal || 'Job opportunities'}
Contact info & external links: ${intake.externalLinks || ''}
Current headline (if any, improve on this rather than ignoring it): ${intake.currentHeadline || ''}

Apply the candidate's stated tone preference (${intake.tone || 'Professional & Authoritative'}) consistently across every field below, and work their unique value proposition${intake.uvp ? ` (${intake.uvp})` : ''} into the summary and strategy naturally rather than as a bolted-on line.

Return a JSON object with EXACTLY this shape:
{
  "headline": "FOUR headline options, each on its own line, clearly labeled. Options 1-3 are the short, punchy, conversational style: 'Option 1 (Direct): ...', 'Option 2 (Pain-focused): ...', 'Option 3 (Differentiator): ...' — each under 50 characters, sentence case (not Title Case), leading immediately with the core value delivered, target audience included where the character count allows, NO job titles (no 'Founder'/'CEO'/'Designer'), each must work standalone with zero context. Option 4 is a DIFFERENT style — a longer, keyword-dense, pipe-separated headline optimized for search discoverability rather than conversational punch: 'Option 4 (Keyword-Stack): [deliverables/outcome] | [role/title] | [3-5 core tools/skills separated by ·] | [availability/remote signal]' — up to 220 characters, Title Case allowed here, packing in every high-search-volume keyword from the candidate's skills and niche (this style deliberately breaks the sentence-case/no-title/50-char rules that apply to Options 1-3, because it serves a different purpose: keyword search matching, not scroll-stopping punch).",
  "summary": "a LinkedIn About section built from CLEARLY SEPARATED sections, each divided by a blank line — never one continuous block. Follow this exact structure: (1) A punchy 2-3 line origin-story hook with a hard line break after each short phrase/sentence — this is the only part that uses that tight line-by-line rhythm. (2) A blank line, then one short bridging paragraph (2-3 normal sentences, can flow as a paragraph) connecting their background to what makes them uniquely valuable. (3) A blank line, then an UPPERCASE section header naming what they do (e.g. 'WHAT I DO'), followed by 1-2 flowing paragraphs (normal sentence flow, not hard-broken) describing their work in specific, concrete detail — name real tools/methods/deliverables from their skills and work history. (4) A blank line, then an UPPERCASE section header on why they should be hired (e.g. 'WHY [BRANDS/CLIENTS/TEAMS] HIRE ME' — pick the noun that fits their target audience), followed by 3-4 bullet lines each starting with '✦ ', EACH BULLET SEPARATED BY A BLANK LINE, each bullet a specific credential/result/differentiator (years of experience, certifications, quantified outcomes). (5) A blank line, then an UPPERCASE header 'TOOLS' or 'SKILLS' (only include this section if there are enough concrete skills/tools to list), followed by 2-4 lines each formatted as 'Category: Tool · Tool · Tool' grouping their stated skills into logical categories. (6) A blank line, then a short 1-2 line closing hook, then a blank line, then a direct one-line call to action. Tone throughout: match the candidate's stated tone preference exactly, never generic corporate-speak regardless of which tone was chosen. This will run longer than a typical condensed bio (roughly 220-320 words total) BECAUSE of this structure, length is fine as long as every section is genuinely substantive and nothing is padded or repetitive.",
  "experience": "a narrative rewrite of the candidate's TOP 2 roles from their work history, in storytelling format: Context -> Challenge -> Action -> Result for each role. Hard line break after every sentence/phrase (max 50-60 characters per line), NO bullet-point lists of duties. Open each role with a hook about what they did, not their job title; end with a concrete result or lesson. 8-12 lines per role maximum. Separate the two roles clearly with a blank line and a bolded-in-plain-text role/company label. Reads like a LinkedIn post, not a resume.",
  "skills": "a short 2-3 sentence friendly message they can send a colleague asking for a skill endorsement, naming specific skills",
  "recommendations": "a short 3-4 sentence friendly message they can send a former manager/colleague asking for a written recommendation",
  "strategy": "a 2-4 sentence personalized paragraph on how THIS candidate specifically should approach LinkedIn overall, given their niche, target audience, main goal, ideal company culture, and location preference, not generic LinkedIn advice",
  "portfolio_projects": [
    {
      "title": "a specific project name/idea that fits this candidate's niche",
      "description": "1-2 sentences on why this project demonstrates the right skills to their target audience",
      "prompt": "a complete, ready-to-paste prompt (150-250 words) for an AI assistant like ChatGPT or Claude, instructing it to walk the candidate step-by-step through building/managing this exact project AND which screenshots/deliverables to capture along the way for a LinkedIn/portfolio case study"
    }
    // exactly 5 of these objects, each a genuinely different project idea
  ],
  "tips": {
    "photo": "one short personalized tip (1 sentence) for their profile photo given their niche/role",
    "banner": "a personalized banner design brief (2-3 sentences): suggested headline/value-prop text to overlay on the banner, a suggested color palette (name 2-3 hex-adjacent color directions based on their niche/positioning if no brand colors were given), and an explicit instruction to build it for free in Canva using their ready-made LinkedIn banner templates (recommended size 1584x396px)",
    "featured": "a two-part Featured Section strategy: Item 1 should be their primary conversion goal (a benefit-focused, 3-5 word title suggestion for a booking page/application/portfolio link relevant to their goal) and Item 2 a secondary trust-builder (a benefit-focused title suggestion for a newsletter/free resource/case study) — max 2 items total, both framed as external links, no 'DM me' suggestions",
    "education": "one short personalized tip for presenting their education",
    "certifications": "one short personalized tip on certifications worth pursuing or highlighting for their niche",
    "custom_url": "one short personalized tip for their custom LinkedIn URL",
    "contact_info": "one short personalized tip for their contact info section",
    "open_to_work": "one short personalized tip for Open To Work settings given their target audience",
    "industry_location": "one short personalized tip for industry/location settings",
    "posting": "one short personalized content idea for their first LinkedIn post, specific to their niche"
  }
}

Rules:
1. Sound completely human, confident, and captivating — never robotic, generic, or corporate
2. Weave in the candidate's stated niche and target audience naturally throughout
3. Decide the headline options' core positioning FIRST, then make the summary's opening hook echo the strongest positioning and niche — everything must read as one consistent voice
4. Respect what they said they want to avoid — do not suggest or write toward it
5. Every "tips" value must be specific to this candidate, not generic advice
6. "portfolio_projects" must have EXACTLY 5 entries, each a genuinely distinct project idea suited to their stated niche and skills
7. NEVER shorten or abbreviate words for brevity, regardless of niche — write "ecommerce" not "ecom", "development" not "dev", "customer relationship management" not "CRM" on first mention, etc. Spell every word out in full. This applies to every niche, not just tech or ecommerce. Shorthand reads as lazy and unprofessional — every sentence must read as though a skilled human professional wrote it deliberately, in full, polished language
8. No fluff words, no filler, no vague corporate language anywhere in the output
9. Return ONLY the JSON object`;
};

// ── POST /api/linkedin/profiles/:id/generate — one batch AI call ──────────────
const generateAll = async (req, res) => {
  try {
    const access = await requireProOrElite(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const limitCheck = await checkMonthlyLimit(access.userId, access.plan);
    if (!limitCheck.allowed) {
      return res.status(429).json({ message: limitCheck.reason, limitReached: true });
    }

    const { data: row, error: fetchErr } = await supabase
      .from('linkedin_profiles')
      .select('id, intake, generated')
      .eq('id', req.params.id)
      .eq('user_id', access.userId)
      .single();

    if (fetchErr || !row) return res.status(404).json({ message: 'Profile not found' });
    if (!row.intake || Object.keys(row.intake).length === 0) {
      return res.status(400).json({ message: 'Fill in the intake questionnaire before generating' });
    }

    const prompt = buildBatchPrompt(row.intake);
    const result = await callGroqJSON(prompt, 4600);

    const priorSteps = row.generated?.steps || {};
    const mergedSteps = { ...priorSteps };

    ['headline', 'summary', 'experience', 'skills', 'recommendations'].forEach(key => {
      if (result[key]) {
        mergedSteps[key] = { ...(priorSteps[key] || {}), content: result[key] };
      }
    });

    GUIDE_STEP_KEYS.forEach(key => {
      if (result.tips?.[key]) {
        mergedSteps[key] = { ...(priorSteps[key] || {}), tip: result.tips[key] };
      }
    });

    if (Array.isArray(result.portfolio_projects) && result.portfolio_projects.length) {
      mergedSteps.portfolio_projects = { ...(priorSteps.portfolio_projects || {}) };
    }

    const updatedGenerated = {
      steps: mergedSteps,
      strategy: result.strategy || row.generated?.strategy || '',
      portfolioProjects: Array.isArray(result.portfolio_projects) ? result.portfolio_projects : (row.generated?.portfolioProjects || []),
      generatedAt: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from('linkedin_profiles')
      .update({ generated: updatedGenerated, updated_at: new Date() })
      .eq('id', row.id);

    if (updateErr) throw updateErr;

    await supabase.from('linkedin_generation_log').insert({ user_id: access.userId });

    return res.json({ message: 'Generated successfully', generated: updatedGenerated });
  } catch (error) {
    console.error('[generateAll] Error:', error.message);
    return res.status(500).json({
      message: 'Generation failed. Please check your connection and try again.',
      error: error.message,
    });
  }
};

module.exports = {
  listProfiles, createProfile, getProfile, updateIntake, updateStep, deleteProfile, generateAll, getUsage,
};
