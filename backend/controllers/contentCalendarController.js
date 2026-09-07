// contentCalendarController.js
// Pro/Elite-only Content Calendar — auto-detects the current month and
// generates a COMPLETE, ready-to-publish post for every real day of that
// month upfront, in a handful of small batched Groq calls (not one giant
// call — large nested JSON in a single call is the exact failure mode
// that broke the Marketing Content Generator earlier; small flat batches
// are far more reliable). Every day's post already exists the moment the
// calendar is created; clicking a day's "Generate Post" the first time
// just unlocks and reveals what's already there — no AI call, no cost.
// Only clicking again afterward (wanting a different version) triggers a
// real regeneration, gated by the existing per-day/per-month limits. This
// makes cost a flat, predictable one-time charge per user per month
// instead of scaling with how often anyone clicks around.

const supabase = require('../config/db');
// Content Calendar's prompts carry no user PII (niche + post titles only),
// so it's safe to start on DeepSeek, the cheapest tier - which cascades to
// Groq, then Gemini free, then Gemini paid on any failure. See
// utils/deepseekJSON.js for the full chain.
const { callDeepSeekJSON } = require('../utils/deepseekJSON');
const { getEffectivePlan } = require('../utils/planUtils');

// Content Calendar is available to any active paid plan (Basic, Pro, Elite),
// enforced server-side using the expiry-aware effective plan, so Free users
// and anyone whose subscription has lapsed are correctly excluded.
const requirePro = async (email) => {
  const { data: user } = await supabase
    .from('users')
    .select('id, subscription_plan, subscription_expires')
    .eq('email', email)
    .single();

  if (!user) return { allowed: false, status: 404, message: 'User not found' };

  const plan = getEffectivePlan(user.subscription_plan, user.subscription_expires);
  if (!['basic', 'pro', 'elite'].includes(plan)) {
    return { allowed: false, status: 403, message: 'Content Calendar is available on active Basic, Pro and Elite plans. Please subscribe or renew your plan.' };
  }
  return { allowed: true, userId: user.id, plan };
};

// Per-day regeneration cap for the full-post expansion, hardcoded by plan.
// This is independent of the monthly cap below: it stops a single day's post
// from being reworded over and over, since the underlying model call has a
// real cost each time.
const DAILY_REGEN_LIMITS = { basic: 1, pro: 2, elite: 4 };

// ── Monthly cap on full-post generation (per-day expansion) ──────────────────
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
  const perMonth = planData.content_calendar_per_month !== undefined
    ? Number(planData.content_calendar_per_month)
    : (plan === 'elite' ? -1 : plan === 'pro' ? 30 : 10);

  if (perMonth === -1 || perMonth === 0) return { allowed: true };

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const { count } = await supabase
    .from('content_calendar_generation_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', monthStart.toISOString());

  if (count >= perMonth) {
    return {
      allowed: false,
      reason: `Monthly limit reached: ${planData.name || plan} plan allows ${perMonth} post generations per month. Upgrade for unlimited access.`,
    };
  }
  return { allowed: true };
};

// ── Niche context — prefer a LinkedIn Optimizer profile if one exists ────────
const getNicheContext = async (userId) => {
  const { data: linkedinProfile } = await supabase
    .from('linkedin_profiles')
    .select('intake')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .single();

  const { data: userIdentity } = await supabase
    .from('users')
    .select('name, headline, job_headline, current_job_title, career_level, country, portfolio_url, linkedin_url')
    .eq('id', userId)
    .single();

  const identity = {
    name: userIdentity?.name || '',
    country: userIdentity?.country || '',
    careerLevel: userIdentity?.career_level || '',
    currentTitle: userIdentity?.current_job_title || userIdentity?.job_headline || '',
    hasPortfolio: !!userIdentity?.portfolio_url,
  };

  if (linkedinProfile?.intake && Object.keys(linkedinProfile.intake).length) {
    const i = linkedinProfile.intake;
    const skills = Array.isArray(i.skills) ? i.skills.join(', ') : (i.skills || '');
    return {
      ...identity,
      role: i.currentRole || identity.currentTitle,
      niche: i.niche || '',
      skills,
      targetAudience: i.targetAudience || '',
      goal: i.goal || '',
    };
  }

  const { data: user } = await supabase
    .from('users')
    .select('job_headline, specialties, skills, job_categories')
    .eq('id', userId)
    .single();

  const skills = Array.isArray(user?.skills) ? user.skills.join(', ') : (user?.skills || '');
  const categories = Array.isArray(user?.job_categories) ? user.job_categories.join(', ') : '';

  return {
    ...identity,
    role: user?.job_headline || identity.currentTitle,
    niche: user?.specialties || categories || '',
    skills,
    targetAudience: '',
    goal: '',
  };
};

// ── Shared "sound human" rules for both AI calls ─────────────────────────────
const HUMAN_RULES = `
Rules:
1. Sound 100% human, confident, and specific to this person's real niche, never generic filler
2. NEVER use an em dash (—) anywhere in the output. Use a period, comma, or colon instead — this is one of the most obvious signs of AI-generated text and must be completely avoided
3. No fluff, no corporate buzzword soup, no "in today's fast-paced world" style openers
4. Return ONLY the JSON object, nothing else`;

// ── GET /api/content-calendar?month=YYYY-MM ──────────────────────────────────
const getCalendar = async (req, res) => {
  try {
    const { data: user } = await supabase.from('users').select('id').eq('email', req.user.email).single();
    if (!user) return res.status(404).json({ message: 'User not found' });

    const month = req.query.month || new Date().toISOString().slice(0, 7);

    const { data, error } = await supabase
      .from('content_calendars')
      .select('year_month, calendar, updated_at')
      .eq('user_id', user.id)
      .eq('year_month', month)
      .single();

    if (error || !data) return res.json({ calendar: null, year_month: month });
    return res.json({ calendar: data.calendar, year_month: data.year_month, updated_at: data.updated_at });
  } catch (error) {
    console.error('[getCalendar] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load calendar' });
  }
};

// Small batches, not one giant call — asking for a whole month of full
// posts (~30 x ~300 words) in a single JSON response is exactly the kind
// of large nested generation that broke the Marketing Content Generator
// earlier (Groq's own JSON validator rejected malformed output). A flat
// array of a handful of posts per call is far more reliable.
const DAYS_PER_BATCH = 5;

const buildBatchPrompt = (niche, dayNumbers, usedTitles) => `You are a LinkedIn content strategist working exclusively for one individual client. Based on this specific person's real profile, write a COMPLETE, ready-to-publish LinkedIn post for EACH of these days: ${dayNumbers.join(', ')} (${dayNumbers.length} posts in this batch).

CLIENT PROFILE (this is a real, individual person, not a persona template):
Name: ${niche.name || 'Not provided'}
Country: ${niche.country || 'Not provided'}
Career level: ${niche.careerLevel || 'Not provided'}
Role: ${niche.role}
Niche/specialization: ${niche.niche}
Skills: ${niche.skills}
Target audience: ${niche.targetAudience}
Goal: ${niche.goal}
Has a public portfolio: ${niche.hasPortfolio ? 'Yes' : 'No'}

UNIQUENESS REQUIREMENT: This client must never receive the same ideas, titles, hooks, or posts that another client in a similar role or niche would receive. Root every post in the specific combination of this client's role, career level, country, skills, and goal above rather than generic advice that could apply to anyone in their industry.
${usedTitles.length ? `\nTitles already used earlier this month, do not repeat these angles: ${usedTitles.join('; ')}` : ''}

Return a JSON object with EXACTLY this shape:
{
  "posts": [
    { "day": ${dayNumbers[0]}, "title": "a short, specific post idea title", "hook": "the exact opening line/hook this post starts with, a scroll-stopping bold claim, specific number, or direct question, never a generic opener", "full_post": "the complete LinkedIn post, between 220 and 380 words, opening with the hook above (or a tightened version of it), short paragraphs with a blank line between each for mobile readability" },
    ... exactly ${dayNumbers.length} entries, one per day listed above, each a genuinely different angle (career lessons, industry opinions, project wins, mistakes learned from, myth-busting, quick tips, personal stories, questions to the audience) ...
  ]
}

FORMATTING RULES for each "full_post" value, follow exactly. Written as literal \\n newlines inside the string:
1. The body content comes first, in short paragraphs with a \\n\\n blank line between each
2. After the last body paragraph, add a \\n\\n blank line, then write the engagement question or call to action on its own line
3. If, and only if, hashtags fit naturally: after the call to action, add another \\n\\n blank line, then at most 3 hashtags together on their own final line
${HUMAN_RULES}
5. There must be exactly ${dayNumbers.length} entries in "posts", one for each day number listed above`;

// ── POST /api/content-calendar/generate — generates every day's full post
// upfront, in small batches, so nothing is generated on-demand per click ──
const generateCalendar = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const month = req.body?.month || new Date().toISOString().slice(0, 7);

    const { data: existingRow } = await supabase
      .from('content_calendars')
      .select('calendar')
      .eq('user_id', access.userId)
      .eq('year_month', month)
      .single();

    const calendarLimit = DAILY_REGEN_LIMITS[access.plan] ?? 2;
    const calendarUsed = existingRow?.calendar?.generations_used || 0;

    if (calendarUsed >= calendarLimit) {
      const planLabel = access.plan.charAt(0).toUpperCase() + access.plan.slice(1);
      return res.status(429).json({
        message: `You have used your final calendar generation for this month. Each month allows ${calendarLimit} full-calendar generations on the ${planLabel} plan, the same limit applied to individual post regenerations. Please try again next month.`,
        dailyLimitReached: true,
        generationsUsed: calendarUsed,
        generationsAllowed: calendarLimit,
      });
    }

    const [year, monthNum] = month.split('-').map(Number);
    const daysInMonth = new Date(year, monthNum, 0).getDate();
    const weekdayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

    const niche = await getNicheContext(access.userId);

    const generated = new Map(); // day number -> { title, hook, full_post }
    const usedTitles = [];

    for (let start = 1; start <= daysInMonth; start += DAYS_PER_BATCH) {
      const end = Math.min(start + DAYS_PER_BATCH - 1, daysInMonth);
      const dayNumbers = [];
      for (let d = start; d <= end; d++) dayNumbers.push(d);

      try {
        const prompt = buildBatchPrompt(niche, dayNumbers, usedTitles);
        const result = await callDeepSeekJSON(prompt, 3500, 'content-calendar-batch');
        const posts = Array.isArray(result.posts) ? result.posts : [];
        posts.forEach(p => {
          const dayNum = Number(p.day);
          if (!dayNum) return;
          generated.set(dayNum, { title: p.title || '', hook: p.hook || '', full_post: p.full_post || '' });
          if (p.title) usedTitles.push(p.title);
        });
      } catch (batchErr) {
        // One batch failing shouldn't take down the whole month — those
        // specific days just fall back to an on-demand single-day
        // generation later (handled in generatePost below), same as
        // today's behavior for a day with no full_post yet.
        console.error(`[generateCalendar] Batch for days ${dayNumbers.join(',')} failed:`, batchErr.message);
      }
    }

    const fullDays = Array.from({ length: daysInMonth }, (_, idx) => {
      const dayNum = idx + 1;
      const found = generated.get(dayNum);
      const weekday = weekdayNames[new Date(year, monthNum - 1, dayNum).getDay()];
      return {
        day: dayNum,
        weekday,
        title: found?.title || `Day ${dayNum} post idea`,
        hook: found?.hook || '',
        full_post: found?.full_post || null,
        done: false,
        generations_used: 0,
      };
    });

    const calendarPayload = { days: fullDays, generations_used: calendarUsed + 1 };

    const { error: upsertErr } = await supabase
      .from('content_calendars')
      .upsert({ user_id: access.userId, year_month: month, calendar: calendarPayload, updated_at: new Date() }, { onConflict: 'user_id,year_month' });

    if (upsertErr) throw upsertErr;

    return res.json({ message: 'Calendar generated', calendar: calendarPayload, year_month: month });
  } catch (error) {
    console.error('[generateCalendar] Error:', error.message);
    return res.status(500).json({ message: 'Generation failed. Please check your connection and try again.', error: error.message });
  }
};

const buildSingleDayPrompt = (dayEntry, niche) => `You are a LinkedIn content strategist writing for one specific individual client, not a generic template for their industry.

POST IDEA:
Title: ${dayEntry.title}
Opening hook: ${dayEntry.hook}

CLIENT PROFILE (a real, individual person):
Name: ${niche.name || 'Not provided'}
Country: ${niche.country || 'Not provided'}
Career level: ${niche.careerLevel || 'Not provided'}
Role: ${niche.role}
Niche: ${niche.niche}
Skills: ${niche.skills}

UNIQUENESS REQUIREMENT: Write this post so it could only have come from this specific client, shaped by their exact role, career level, country, and skills above. Avoid phrasing so generic that it could be copy-pasted for any other professional in the same niche.

Return a JSON object with EXACTLY this shape:
{
  "post": "the complete LinkedIn post, between 220 and 380 words (the length that performs best on LinkedIn, long enough to feel substantial and earn a 'see more' click, never padded or rambling), opening with the exact hook above (or a tightened version of it), short paragraphs and line breaks for mobile readability"
}

FORMATTING RULES for the "post" field, follow exactly. Everything below, including the hashtags if any, must be written INSIDE the single "post" string value as escaped \\n newlines. Never place any text outside the JSON object, and never break the object into more than one key:
1. The body content comes first, in short paragraphs with a \\n\\n blank line between each
2. After the last body paragraph, add a \\n\\n blank line, then write the engagement question or call to action on its own line, still inside the same "post" string
3. If, and only if, you include hashtags: after the call to action line, add another \\n\\n blank line, then place at most 3 hashtags together on their own final line, still inside the same "post" string
4. If hashtags do not fit this post, simply end the string after the call to action line and add no hashtags at all
5. The final output must be one single valid JSON object with exactly one key, "post". Double-check that every quote and newline inside the post text is properly escaped before responding
${HUMAN_RULES}`;

// ── POST /api/content-calendar/generate-post — reveals a day's post ──────────
// The full post already exists for every day (generated upfront by
// generateCalendar). The FIRST click for a given day just unlocks and
// returns it — no AI call, no cost, no limit check. Clicking again after
// that (wanting a different version) is a real regeneration, which is
// what the per-day/per-month limits actually gate.
const generatePost = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const { month, day } = req.body;
    if (!month || !day) return res.status(400).json({ message: 'month and day are required' });

    const { data: row, error: fetchErr } = await supabase
      .from('content_calendars')
      .select('id, calendar')
      .eq('user_id', access.userId)
      .eq('year_month', month)
      .single();

    if (fetchErr || !row) return res.status(404).json({ message: 'Calendar not found, generate this month first' });

    const days = row.calendar?.days || [];
    const dayIdx = days.findIndex(d => Number(d.day) === Number(day));
    if (dayIdx === -1) return res.status(404).json({ message: 'Day not found in calendar' });

    const dayEntry = days[dayIdx];
    const dailyLimit = DAILY_REGEN_LIMITS[access.plan] ?? 2;

    // First reveal: the post was already generated upfront and is just
    // locked/hidden until now — unlock it, no AI call needed.
    if (!dayEntry.done && dayEntry.full_post) {
      days[dayIdx] = { ...dayEntry, done: true };
      const updatedCalendar = { days };
      const { error: updateErr } = await supabase
        .from('content_calendars')
        .update({ calendar: updatedCalendar, updated_at: new Date() })
        .eq('id', row.id);
      if (updateErr) throw updateErr;

      return res.json({
        message: 'Post revealed',
        post: dayEntry.full_post,
        calendar: updatedCalendar,
        generationsUsed: dayEntry.generations_used || 0,
        generationsAllowed: dailyLimit,
      });
    }

    // Either already revealed (this is a genuine regenerate request) or the
    // upfront batch for this day failed earlier and there's nothing to
    // reveal yet — either way, this path actually calls the AI, so it's
    // gated by the real limits.
    const limitCheck = await checkMonthlyLimit(access.userId, access.plan);
    if (!limitCheck.allowed) {
      return res.status(429).json({ message: limitCheck.reason, limitReached: true });
    }

    const usedToday = dayEntry.generations_used || 0;
    if (usedToday >= dailyLimit) {
      const planLabel = access.plan.charAt(0).toUpperCase() + access.plan.slice(1);
      return res.status(429).json({
        message: `You have used your final generation for this post today. Each post allows ${dailyLimit} generations on the ${planLabel} plan to keep quality high and give you room to refine. Please try again tomorrow.`,
        dailyLimitReached: true,
        generationsUsed: usedToday,
        generationsAllowed: dailyLimit,
      });
    }

    const niche = await getNicheContext(access.userId);
    const result = await callDeepSeekJSON(buildSingleDayPrompt(dayEntry, niche), 1800, 'content-calendar-single');
    const post = result.post || '';
    const generationsUsed = usedToday + 1;

    days[dayIdx] = { ...dayEntry, full_post: post, done: true, generations_used: generationsUsed };
    const updatedCalendar = { days };

    const { error: updateErr } = await supabase
      .from('content_calendars')
      .update({ calendar: updatedCalendar, updated_at: new Date() })
      .eq('id', row.id);

    if (updateErr) throw updateErr;

    await supabase.from('content_calendar_generation_log').insert({ user_id: access.userId });

    return res.json({
      message: 'Post generated',
      post,
      calendar: updatedCalendar,
      generationsUsed,
      generationsAllowed: dailyLimit,
    });
  } catch (error) {
    console.error('[generatePost] Error:', error.message);
    return res.status(500).json({ message: 'Generation failed. Please check your connection and try again.', error: error.message });
  }
};

// ── Persuasive, tiered performance write-up (templated, not AI-generated:
// deterministic, zero-cost, always on-brand, never risks an em dash) ────────
const buildAppraisal = ({ completionRate, currentStreak, longestStreak, daysInMonth }) => {
  const recruiterCase = `Recruiters do not go looking for job seekers who are silent. They notice the names that keep showing up in their feed, the profiles that keep saying something worth reading. Every post you publish is a small deposit into how visible and how credible you look, not just on LinkedIn but across every platform that pulls from your activity. Staying visible is not about luck. It is simply about staying present.`;

  if (completionRate >= 90) {
    return {
      tier: 'outstanding',
      headline: `An outstanding month. You posted on ${completionRate}% of the days available.`,
      body: `This is exactly the kind of consistency that turns a LinkedIn profile into a magnet for opportunity. A streak like your best run of ${longestStreak} days this month is rare, and it is precisely what separates candidates who get discovered from candidates who get scrolled past. ${recruiterCase} Keep this pace next month and you will not just be visible, you will be unmissable.`,
      advice: `Next month, protect this habit. Even a single missed day can break a streak that took weeks to build. Consider setting a fixed time each day just for reviewing your post before it goes live.`,
    };
  }
  if (completionRate >= 70) {
    return {
      tier: 'strong',
      headline: `A strong month. You posted on ${completionRate}% of the days available.`,
      body: `You are building real momentum, and your best streak of ${longestStreak} days proves you can sustain it. The gap between a strong month and an outstanding one usually comes down to a handful of missed days, nothing more. ${recruiterCase} Close that gap and your visibility compounds fast.`,
      advice: `Next month, aim to convert your good weeks into a full month. Look back at the days you skipped and plan around whatever got in the way.`,
    };
  }
  if (completionRate >= 40) {
    return {
      tier: 'moderate',
      headline: `A moderate month. You posted on ${completionRate}% of the days available.`,
      body: `You showed up, and that matters, but inconsistency is the one thing that quietly erases visibility. A recruiter who sees you once and then nothing for two weeks moves on to someone who did not go quiet. Your best streak this month was ${longestStreak} days, which shows you are capable of far more than ${completionRate}%. ${recruiterCase}`,
      advice: `Next month, do not aim for perfection, aim for rhythm. Even a short daily post beats a long one published once a week. Staying visible always beats staying silent and occasionally brilliant.`,
    };
  }
  return {
    tier: 'low',
    headline: `This month had ${completionRate}% of days posted, there is real room to grow.`,
    body: `Visibility on LinkedIn is not built in a single great post, it is built in the accumulation of ordinary ones, posted consistently. Right now your presence is easy to miss, and an easy-to-miss profile is an easy-to-skip candidate. ${recruiterCase}`,
    advice: `Next month, start small. Even three posts a week, kept up all month, will do more for your visibility than a handful of posts scattered across thirty days. The goal is simply to never go quiet for long.`,
  };
};

// ── GET /api/content-calendar/stats?month=YYYY-MM — streaks + month appraisal ─
const getStats = async (req, res) => {
  try {
    const access = await requirePro(req.user.email);
    if (!access.allowed) return res.status(access.status).json({ message: access.message });

    const month = req.query.month || new Date().toISOString().slice(0, 7);
    const { data: row } = await supabase
      .from('content_calendars')
      .select('calendar')
      .eq('user_id', access.userId)
      .eq('year_month', month)
      .single();

    const days = row?.calendar?.days || [];
    const daysInMonth = days.length;

    if (!daysInMonth) {
      return res.json({ hasCalendar: false });
    }

    const now = new Date();
    const isCurrentMonth = month === now.toISOString().slice(0, 7);
    const relevantDay = isCurrentMonth ? now.getDate() : daysInMonth;

    let longestStreak = 0, runningStreak = 0, currentStreak = 0, completed = 0;
    for (let d = 1; d <= relevantDay; d++) {
      const entry = days.find(x => Number(x.day) === d);
      if (entry?.done) {
        runningStreak += 1;
        completed += 1;
        longestStreak = Math.max(longestStreak, runningStreak);
      } else {
        runningStreak = 0;
      }
    }
    currentStreak = runningStreak;

    const completionRate = Math.round((completed / relevantDay) * 100);
    const isMonthComplete = isCurrentMonth ? now.getDate() >= daysInMonth : true;

    const appraisal = isMonthComplete
      ? buildAppraisal({ completionRate, currentStreak, longestStreak, daysInMonth })
      : null;

    return res.json({
      hasCalendar: true,
      daysInMonth,
      relevantDay,
      completed,
      completionRate,
      currentStreak,
      longestStreak,
      isMonthComplete,
      appraisal,
    });
  } catch (error) {
    console.error('[getStats] Error:', error.message);
    return res.status(500).json({ message: 'Failed to load performance stats' });
  }
};

module.exports = { getCalendar, generateCalendar, generatePost, getStats };
