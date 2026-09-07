'use strict';

// achievementsController.js — AI-drafts a starting-point set of work
// achievements for the Work Experience section (used from both Onboarding
// and Settings), given only a job title + company. Deliberately runs on
// Groq (unmetered here), not Claude - this is a supporting draft-assist
// feature, not the core CV-generation product, so it shouldn't compete
// with cvController.js's hard $20/month Claude budget every time a user
// adds a row or clicks regenerate.
//
// IMPORTANT FRAMING: this generates a plausible, well-written STARTING
// DRAFT for the user to personalize with their own real numbers before it
// goes on their CV - not a fabricated, verified record of what they
// actually did. The prompt below is written to produce achievements that
// are realistic and typical for the exact job title given, in the voice of
// someone who genuinely held that role.

const { callGroqJSON } = require('../utils/groqJSON');

const buildPrompt = (jobTitle, company, careerContext = [], skills = [], existingTools = '') => `You are helping a job seeker draft a strong, realistic set of work achievements for their CV, based on their job title and what you know about them. This is a starting draft they will personalize with their own real numbers before using - write it as if you were a career coach who has seen hundreds of real resumes for this exact role and knows precisely what a strong one looks like.

Job Title: ${jobTitle}
${company ? `Company: ${company}` : ''}
${careerContext.length ? `\nThis person's other roles on their CV, most to least relevant: ${careerContext.map(c => `${c.job_title}${c.company ? ` at ${c.company}` : ''}`).join('; ')}. Use this only to keep the seniority and skill level of this draft consistent with the rest of their career (for example, don't write entry-level bullets for someone whose other roles show years of seniority, and don't repeat the exact same accomplishment phrasing they'd plausibly also use for those other roles). Do not mention these other roles directly in the output.` : ''}
${skills.length ? `\nSkills this person has listed on their profile: ${skills.join(', ')}. Where a skill genuinely fits this exact role, work it naturally into an achievement instead of a generic equivalent - don't force every skill in, and never list them as a group.` : ''}
${existingTools ? `\nThey've already named these tools for this role: ${existingTools}. At least one achievement should reflect real use of one of these tools, not a generic unnamed "system" or "platform."` : ''}

Write:
1. "responsibilities" - one plain sentence (max 25 words) describing what someone in this exact role typically owns day-to-day. No fluff, no "responsible for."
2. "achievements" - exactly 6 achievement bullet points. Each one:
   - Is ONE sentence, max 20 words
   - Starts with a strong, VARIED action verb - never repeat the same starting verb across bullets, and never start with "Responsible for", "Helped", "Assisted", or "Worked on"
   - Includes ONE specific, plausible, quantified result: a percentage, a dollar/naira figure, a time saved, a volume/scale, or a team size - never a vague phrase like "significantly improved" with no number attached
   - Reads like a specific, real thing a real person did in this exact role - not a generic corporate description that could apply to any job
   - Covers a DIFFERENT kind of contribution than the others (e.g. one about efficiency, one about a team/leadership angle if the seniority implied by the title supports it, one about a metric the role is typically measured on, one about a project or process they improved, one about a tool/system they owned, one about a result for the business or the customer) - avoid two bullets making basically the same point with different words
3. "tools_used" - a comma-separated list of 4 to 8 real tools, software, or skills someone in this exact role would typically use day to day.${existingTools ? ` Include the tools they already named (${existingTools}) plus any other genuinely relevant ones, without duplicates.` : ''}

STRICTLY AVOID - these instantly read as AI-generated and undermine the CV:
- Corporate buzzwords: leverage, utilize, synergy, streamline, spearheaded, optimize, robust, seamless, dynamic, cutting-edge, game-changer, holistic, best-in-class
- Vague filler with no number attached: "helped improve", "contributed to", "played a key role in"
- Starting more than one bullet with the same word
- Throat-clearing like "In this role, I..." or "As a [title], I..."
- Em dashes anywhere in the output

Return ONLY valid JSON, exactly this shape, nothing else:
{
  "responsibilities": "one sentence",
  "achievements": ["bullet 1", "bullet 2", "bullet 3", "bullet 4", "bullet 5", "bullet 6"],
  "tools_used": "Tool A, Tool B, Tool C"
}`;

const generateAchievements = async (req, res) => {
  try {
    const jobTitle = (req.body?.job_title || '').trim();
    const company = (req.body?.company || '').trim();
    if (!jobTitle) return res.status(400).json({ message: 'Job title is required' });

    const careerContext = Array.isArray(req.body?.career_context)
      ? req.body.career_context
          .map(c => ({ job_title: String(c?.job_title || '').trim(), company: String(c?.company || '').trim() }))
          .filter(c => c.job_title)
          .slice(0, 8)
      : [];

    const skills = Array.isArray(req.body?.skills)
      ? req.body.skills.map(s => String(s || '').trim()).filter(Boolean).slice(0, 20)
      : [];

    const existingTools = (req.body?.existing_tools || '').trim();

    const result = await callGroqJSON(buildPrompt(jobTitle, company, careerContext, skills, existingTools), 900);

    const achievements = Array.isArray(result.achievements)
      ? result.achievements.map(a => String(a || '').trim()).filter(Boolean)
      : [];

    if (achievements.length < 5) {
      // A real quality miss, not just an edge case - log it so a pattern of
      // this shows up, but still return whatever usable output came back
      // rather than failing the request outright.
      console.warn(`[generateAchievements] Only ${achievements.length} achievements returned for "${jobTitle}"`);
    }

    res.json({
      responsibilities: (result.responsibilities || '').trim(),
      achievements,
      achievements_text: achievements.map(a => `• ${a}`).join('\n'),
      tools_used: (result.tools_used || '').trim(),
    });
  } catch (err) {
    console.error('[generateAchievements] error:', err.message);
    res.status(500).json({ message: 'Could not generate achievements right now. Please try again.' });
  }
};

module.exports = { generateAchievements };
