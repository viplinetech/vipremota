// upworkController.js
// Elite-only Upwork Optimizer — intake-driven, multi-profile (an account can
// optimize Upwork profiles for other people too, the same pattern as the
// LinkedIn Optimizer). Two batch AI calls per profile:
//   1. Niche analysis — implements the "Find Your Most Profitable Upwork
//      Niche" worksheet methodology (skills/tools/experience/preferences →
//      top 3 ranked niches with fit, exact services, target clients, and a
//      competition/positioning strategy).
//   2. Headline & Overview — once a niche is picked, generates a scannable
//      Upwork headline, a keyword-seeded overview, and a keyword list, built
//      from that specific niche's positioning.

const supabase  = require('../config/db');
const { callGroqJSON } = require('../utils/groqJSON');
const { getEffectivePlan } = require('../utils/planUtils');

// Upwork Optimizer is an Elite-only feature — enforced server-side too, not
// just via the frontend gate. Uses the expiry-aware effective plan so an
// expired Elite subscription is correctly excluded.
const requireElite = async (email) => {
  const { data: user } = await supabase
    .from('users')
    .select('id, subscription_plan, subscription_expires')
    .eq('email', email)
    .single();

  if (!user) return { allowed: false, status: 404, message: 'User not found' };
  const plan = getEffectivePlan(user.subscription_plan, user.subscription_expires);
  if (plan !== 'elite') {
    return { allowed: false, status: 403, message: 'Upwork Optimizer is an Elite feature. Please subscribe to Elite or renew your plan.' };
  }
  return { allowed: true, userId: user.id, plan };
};

// ── Monthly generation cap, mirrors the LinkedIn Optimizer's pattern ─────────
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

  const planData = plansJson.elite || {};
  const perMonth = planData.upwork_per_month !== undefined ? Number(planData.upwork_per_month) : -1;
  if (perMonth === -1 || perMonth === 0) return { allowed: true, unlimited: true };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('upwork_generation_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart.toISOString());

  if (count >= perMonth) {
    return { allowed: false, reason: `Monthly limit reached: your plan allows ${perMonth} Upwork generations per month.`, used: count, limit: perMonth };
  }
  return { allowed: true, used: count, limit: perMonth };
};

// ── GET /api/upwork/profiles — list saved profiles for this account ──────────
const listProfiles = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('upwork_profiles')
      .select('id, label, generated, updated_at')
      .eq('user_id', req.user.id)
      .order('updated_at', { ascending: false });

    if (error) throw error;

    const profiles = (data || []).map(p => ({
      id: p.id,
      label: p.label,
      updated_at: p.updated_at,
      hasNiches: Array.isArray(p.generated?.niches) && p.generated.niches.length > 0,
      hasHeadline: Array.isArray(p.generated?.headlines) && p.generated.headlines.length > 0,
    }));

    return res.json({ profiles });
  } catch (error) {
    console.error('[listProfiles] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load profiles' });
  }
};

// ── POST /api/upwork/profiles — create a new profile from intake ─────────────
const createProfile = async (req, res) => {
  try {
    const { label, ...intake } = req.body;
    if (!label || !label.trim()) return res.status(400).json({ message: 'A profile label is required' });

    const { data, error } = await supabase
      .from('upwork_profiles')
      .insert({ user_id: req.user.id, label: label.trim(), intake, generated: {} })
      .select('id, label, intake, generated, updated_at')
      .single();

    if (error) throw error;
    return res.json({ profile: data });
  } catch (error) {
    console.error('[createProfile] Error:', error.message);
    return res.status(500).json({ message: 'Failed to create profile' });
  }
};

// ── GET /api/upwork/profiles/:id ──────────────────────────────────────────────
const getProfile = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('upwork_profiles')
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

// ── PUT /api/upwork/profiles/:id/intake ───────────────────────────────────────
const updateIntake = async (req, res) => {
  try {
    const { label, ...intake } = req.body;
    const updates = { intake, updated_at: new Date() };
    if (label && label.trim()) updates.label = label.trim();

    const { data, error } = await supabase
      .from('upwork_profiles')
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

// ── DELETE /api/upwork/profiles/:id ───────────────────────────────────────────
const deleteProfile = async (req, res) => {
  try {
    const { error } = await supabase
      .from('upwork_profiles')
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

// ── Step 1: Niche analysis — implements the worksheet's Step 7 AI prompt ─────
const buildNichePrompt = (intake) => `Act as an Upwork market analyst, search algorithm, and hiring manager combined. Your job is to identify niches that rank well, convert fast, and pay high on Upwork.

INPUT PROVIDED:
- Skills: ${intake.skills || ''}
- Tools & Platforms: ${intake.tools || ''}
- Experience & Proof: ${intake.experience || ''}
- Tasks I enjoy: ${intake.tasksEnjoy || ''}
- Tasks I hate: ${intake.tasksHate || ''}
- Ideal client type: ${intake.idealClient || ''}

YOUR TASK — MARKET SCAN:
Identify the TOP 3 niches on Upwork that match: high client demand, low-to-medium freelancer saturation, and genuine fit for these skills and preferences.

For each niche, return:
1. name — the niche name
2. whyFit — why this candidate is a strong fit, tied directly to their skills, tools, experience and work preferences
3. services — an array of 5-7 exact services to offer, written using real Upwork job-post language clients actually use
4. targetClients — who hires this niche, and what triggers them to post a job
5. painPoints — an array of exactly 3 specific, concrete pain points this niche's clients have, written the way a client would describe their own problem (these will be used verbatim as the opening hook and pain-point section of the candidate's profile overview, so they must be real and specific, not vague)
6. results — an array of 2-3 realistic outcomes/results this candidate could credibly deliver in this niche, grounded only in their stated skills and experience, phrased as outcomes not tasks (e.g. "faster response times" not "answering emails")
7. positioning — what most freelancers in this niche get wrong, and how this candidate can position themselves to stand out in the top 10%

Return a JSON object with EXACTLY this shape:
{
  "niches": [
    { "rank": 1, "name": "...", "whyFit": "...", "services": ["...","..."], "targetClients": "...", "painPoints": ["...","...","..."], "results": ["...","..."], "positioning": "..." }
  ]
}

Rules:
1. Rank niches from TOP RECOMMENDATION (rank 1) to LOW RECOMMENDATION (rank 3).
2. Be specific, not generic, never invent skills or experience not stated above.
3. Use real Upwork-style service language throughout.
4. No fluff, no motivational talk, only strategy and positioning.
5. Return ONLY the JSON object, no markdown fences, no commentary.`;

// ── POST /api/upwork/profiles/:id/generate-niches ─────────────────────────────
const generateNiches = async (req, res) => {
  try {
    const access = await requireElite(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const limitCheck = await checkMonthlyLimit(access.userId, access.plan);
    if (!limitCheck.allowed) return res.status(429).json({ message: limitCheck.reason, limitReached: true });

    const { data: row, error: fetchErr } = await supabase
      .from('upwork_profiles')
      .select('id, intake, generated')
      .eq('id', req.params.id)
      .eq('user_id', access.userId)
      .single();

    if (fetchErr || !row) return res.status(404).json({ message: 'Profile not found' });
    if (!row.intake?.skills) return res.status(400).json({ message: 'Fill in the niche worksheet before generating' });

    const result = await callGroqJSON(buildNichePrompt(row.intake), 2600);
    const niches = Array.isArray(result.niches) ? result.niches : [];

    const updatedGenerated = {
      ...row.generated,
      niches,
      selectedNicheIndex: null,
      headline: null,
      overview: null,
      keywords: [],
      nichesGeneratedAt: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from('upwork_profiles')
      .update({ generated: updatedGenerated, updated_at: new Date() })
      .eq('id', row.id);

    if (updateErr) throw updateErr;
    await supabase.from('upwork_generation_log').insert({ user_id: access.userId });

    return res.json({ message: 'Niche analysis generated', generated: updatedGenerated });
  } catch (error) {
    console.error('[generateNiches] Error:', error.message);
    return res.status(500).json({ message: 'Niche analysis failed. Please try again.', error: error.message });
  }
};

// ── Step 2: Headline + long-form structured Overview, built from the ─────────
// selected niche. Combines two proven frameworks: the Upwork Profile
// Optimization Template's section structure (Hook → Pain Points → Services →
// Results → Tools → CTA, headline formula [Role] | [Service]+[Service]+
// [Industry/Tool]) and the high-converting overview prompt's SEO rules
// (job-post language, keyword repeated 5-7x naturally, first-200-character
// stacking formula, micro-specialist positioning, no AI-sounding phrases).
const buildHeadlinePrompt = (intake, niche) => `You are an elite Upwork profile copywriter and Upwork's own search/ranking algorithm expert combined. A freelancer has chosen their niche after a market analysis. Write their Upwork headline and a long-form, structured, keyword-dense profile overview built specifically around this niche's positioning, using real Upwork job-post language.

SELECTED NICHE: ${niche.name}
Why they fit: ${niche.whyFit}
Services offered: ${(niche.services || []).join(', ')}
Target clients: ${niche.targetClients}
Client pain points: ${(niche.painPoints || []).join(' | ')}
Results this candidate can credibly deliver: ${(niche.results || []).join(', ')}
Positioning strategy: ${niche.positioning}

CANDIDATE BACKGROUND:
Skills: ${intake.skills || ''}
Tools & Platforms: ${intake.tools || ''}
Experience & Proof: ${intake.experience || ''}

YOUR TASK, in this exact order:

1. keywords — FIRST, determine 10-15 exact keywords/phrases this niche's clients actually type into Upwork search and use in their job posts (service names, tools, deliverables, industry terms). Decide these before writing anything else below, the headlines and overview must be built around them.

2. headlines — write exactly 3 classic Upwork headline formulas, each a genuinely different angle, each maximum 70 characters, each using 1-2 of the keywords above naturally:
   a. "direct" — follow the exact formula [Primary Role] | [Tool], [Tool] & [Tool] (2-3 of their strongest tools/platforms for this niche, comma-separated with an ampersand before the last one), stated plainly and confidently, exactly like a real top-performing profile would: "E-commerce Customer Support Expert | Shopify, Gorgias & Zendesk"
   b. "results" — leads with a concrete outcome the candidate can credibly claim from their background (e.g. "I've Grown 12 Shopify Stores Past $10K/mo")
   c. "differentiator" — leads with what makes this candidate different from the crowd in this niche (e.g. "The Shopify Dev Who Also Writes Converting Copy")
   Quality bar for all three: every headline must stop a scrolling client immediately, use the strongest, most specific noun for the niche (never "Expert" or "Specialist" alone with nothing else specific attached), and read like it was written by someone who has actually done this work, not a template. Weak, vague, or interchangeable-with-any-other-freelancer headlines are a failure, rewrite until every word is pulling weight. Generic filler ("Experienced Freelancer", "Hardworking", "Dedicated") is banned in all three.

3. overview — ONE long-form, structured, keyword-rich Upwork profile overview, at least 350 words, formatted as clean plain text with line breaks and "•" bullet characters (never markdown, never numbered headings like "1." or "##"), built in this exact section order so nothing can be left out when copied. Model the tone and structure directly on this real, fully-optimized example (write your own version for THIS candidate's niche, don't copy its wording, but match its shape exactly):

   "E-commerce Customer Support Expert helping e-commerce store owners deliver fast resolutions, reduce ticket volume, retain customers, and keep support operations running smoothly using Shopify, Gorgias, Zendesk, Freshdesk, and Intercom.

   When e-commerce store owners are dealing with overloaded support queues, unresolved refunds, and frustrated customers piling up inside Gorgias or Zendesk, slow response times and customer trust suffer. I provide fast, reliable e-commerce customer support that keeps your customers satisfied and your support inbox under control.

   If your e-commerce store is dealing with any of these:
   • Overloaded support queues with no one managing them
   • Refunds and chargebacks sitting unresolved for days
   • Frustrated customers with no professional response system
   • Support inboxes that are completely disorganized

   I can help you resolve it all.

   E-commerce brands hire me when they need:
   • Shopify customer support: order tracking, refunds, cancellations, and exchanges handled directly inside Shopify admin
   • Gorgias helpdesk management: organized workflows, macros, tags, priorities, and SLA response handling
   • Zendesk helpdesk support: ticket escalation, inbox organization, and structured communication
   • Live chat and email support: real-time customer communication across all time zones
   • Chargeback and dispute handling: identifying risks early and resolving issues before they escalate

   What I Have Delivered:
   • Managed 100+ customer support tickets weekly across Shopify, Gorgias, and Zendesk
   • Reduced repeated support issues using structured Gorgias and Zendesk workflows
   • Resolved refunds, chargebacks, and order escalations efficiently with zero backlog buildup
   • Delivered consistent customer support across US and UK time zones for e-commerce brands

   Tools & Platforms:
   Shopify · Gorgias · Zendesk · Freshdesk · Intercom · WooCommerce · Gmail · Slack

   If your e-commerce store is currently overwhelmed with customer support tickets, refunds, or chargebacks, click the Invite button or send me a message today. I respond promptly and can start within 24 hours."

   Following that exact shape, structure THIS candidate's overview as:
   SECTION A — Hook, 2 short paragraphs (no heading): first paragraph is "[Primary Role] helping [target client type] achieve [result], [result], and [result] using [their top tools]", the way the example opens. Second paragraph names the client's #1 pain point and promises relief. The first 200 characters must naturally stack [Primary Role] + [Niche] + [Core Tool] + [Core Deliverable] + [Outcome].
   SECTION B — "If your [niche/business type] is dealing with any of these:" followed by exactly 3-4 bullets, one per pain point above, written the way the client would describe their own problem, then a one-line transition ("I can help you resolve it all." or similar).
   SECTION C — "[Niche] brands hire me when they need:" followed by one bullet per service, each bullet leading with the service name then a colon then a one-line value statement, exactly like the example's "Shopify customer support: order tracking, refunds..." pattern.
   SECTION D — "What I Have Delivered:" followed by 3-5 bullets, each an outcome-phrased result grounded in the candidate's real background, realistic performance language, never invented hard numbers unless implied by the background.
   SECTION E — "Tools & Platforms:" followed by a single line listing the tools separated by " · " (not bulleted individually, exactly like the example).
   SECTION F — Call to action: a warm, low-friction closing line inviting the client to click "Invite to Job" or send a message, signaling both immediate availability and fast response time, matching the example's closing tone exactly.

   Across the whole overview, the main niche keyword/phrase must repeat naturally 5-7 times total (not stuffed, spread across sections), and at least 10 of the 10-15 keywords from step 1 must appear somewhere in the text.

Return a JSON object with EXACTLY this shape:
{
  "keywords": ["...","..."],
  "headlines": [
    { "style": "direct", "label": "Direct & Clear", "text": "..." },
    { "style": "results", "label": "Result-Focused", "text": "..." },
    { "style": "differentiator", "label": "Stand Out", "text": "..." }
  ],
  "overview": "..."
}

Rules:
1. Sound completely human and confident, never robotic or corporate, never a buzzword, cliche, or AI-sounding phrase ("passionate", "dynamic", "results-driven", "leverage synergies" and similar are all banned).
2. Never use an em dash (—) anywhere in the output, use a period or comma instead.
3. Ground every claim in the candidate background above, never invent experience or numbers not implied by it.
4. Position this candidate as a micro-specialist in this one niche, never a generalist.
5. Speak to ONE clear client type throughout, not a broad audience.
6. Return ONLY the JSON object, no markdown fences, no commentary.`;

// ── POST /api/upwork/profiles/:id/generate-headline ───────────────────────────
const generateHeadline = async (req, res) => {
  try {
    const access = await requireElite(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const limitCheck = await checkMonthlyLimit(access.userId, access.plan);
    if (!limitCheck.allowed) return res.status(429).json({ message: limitCheck.reason, limitReached: true });

    const { nicheIndex } = req.body;
    if (nicheIndex === undefined || nicheIndex === null) return res.status(400).json({ message: 'nicheIndex is required' });

    const { data: row, error: fetchErr } = await supabase
      .from('upwork_profiles')
      .select('id, intake, generated')
      .eq('id', req.params.id)
      .eq('user_id', access.userId)
      .single();

    if (fetchErr || !row) return res.status(404).json({ message: 'Profile not found' });
    const niche = row.generated?.niches?.[nicheIndex];
    if (!niche) return res.status(400).json({ message: 'Generate the niche analysis first and select a niche' });

    const result = await callGroqJSON(buildHeadlinePrompt(row.intake, niche), 3200);

    const updatedGenerated = {
      ...row.generated,
      selectedNicheIndex: nicheIndex,
      headlines: Array.isArray(result.headlines) ? result.headlines : [],
      overview: result.overview || '',
      keywords: Array.isArray(result.keywords) ? result.keywords : [],
      headlineGeneratedAt: new Date().toISOString(),
    };

    const { error: updateErr } = await supabase
      .from('upwork_profiles')
      .update({ generated: updatedGenerated, updated_at: new Date() })
      .eq('id', row.id);

    if (updateErr) throw updateErr;
    await supabase.from('upwork_generation_log').insert({ user_id: access.userId });

    return res.json({ message: 'Headline and overview generated', generated: updatedGenerated });
  } catch (error) {
    console.error('[generateHeadline] Error:', error.message);
    return res.status(500).json({ message: 'Generation failed. Please try again.', error: error.message });
  }
};

// ── GET /api/upwork/usage — visible "X of Y used this month" meter ──────────
const getUsage = async (req, res) => {
  try {
    const access = await requireElite(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const r = await checkMonthlyLimit(access.userId, access.plan);
    return res.json({
      plan: access.plan,
      upwork: { used: r.used ?? 0, limit: r.limit ?? -1, unlimited: !!r.unlimited },
    });
  } catch (error) {
    console.error('[getUsage] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load usage' });
  }
};

module.exports = {
  listProfiles, createProfile, getProfile, updateIntake, deleteProfile,
  generateNiches, generateHeadline, getUsage,
};
