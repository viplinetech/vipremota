'use strict';

// Shared AI generation for a job's social post text - used by the admin
// "copy post" buttons (LinkedIn/X/Threads) and by Telegram auto-posting
// (immediate + scheduled), so there's one prompt/shape instead of two
// copies drifting apart.

const supabase = require('../config/db');

const stripHtml = (desc = '') => String(desc)
  .replace(/<[^>]+>/g, ' ').replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

// Generates all 3 platform versions (LinkedIn/X/Threads) in one Groq call.
// Returns { linkedin, x, threads }, each { hook, title_line, summary, hashtags }.
const generateSocialPosts = async (job) => {
  const { callGroqJSON } = require('./groqJSON');
  const plainDesc = stripHtml(job.description);

  const prompt = `You are writing social media posts to promote ONE specific remote job listing on VipRemota, a platform helping Nigerians find legitimate remote jobs that pay in foreign currency (USD/GBP/EUR). You need THREE versions: LinkedIn (generous length, professional but warm), X/Twitter (must fit in 280 characters total INCLUDING the hashtags, so be ruthlessly concise), and Threads (must fit in roughly 450 characters total, punchier and more casual than LinkedIn).

JOB TITLE: ${job.title}
COMPANY: ${job.company || 'Not specified'}
CATEGORY: ${job.category || 'Not specified'}
COUNTRY HIRING FROM: ${job.country || 'Not specified'}
FULL JOB DESCRIPTION:
${plainDesc.slice(0, 4000)}

Read the full description carefully and identify ONLY the genuinely attractive, specific details that would make a Nigerian job seeker want to check this out (real pay/salary figures, remote flexibility, benefits, growth, what makes this role stand out). Ignore and discard generic filler: equal-opportunity boilerplate, generic company-culture statements, repeated requirements, legal disclaimers, anything that could apply to any job anywhere.

Shared rules for all three versions: no em dashes anywhere, no AI-sounding marketing cliches ("unlock", "elevate", "seamless", "game-changer", "in today's world"), never use the word "Africa" anywhere, read like a real person wrote it, not an ad. Each version's "hook" should be personal and hopeful, speak directly to a Nigerian reader tired of searching for real remote work, and create genuine urgency, LinkedIn's hook can be 3-4 lines, X and Threads need to be 1-2 lines only given the length limits. Each version's "title_line" leads with an attention-grabbing phrase (vary this naturally, don't always use the same one) followed by a SHORTENED version of the job title using only its core keywords, not the full original title. Each version's "summary" pulls only the most compelling, specific real details found in the description, LinkedIn gets 2-3 sentences, X and Threads get at most 1 short sentence given the length limits. Each version's "hashtags" is an array of hashtags specific to this exact job/category, not generic ones - LinkedIn gets 3-5, X gets at most 2 (since every character counts there), Threads gets 2-3.

Return ONLY valid JSON in exactly this shape:
{
  "linkedin": {"hook": "...", "title_line": "...", "summary": "...", "hashtags": ["...", "..."]},
  "x": {"hook": "...", "title_line": "...", "summary": "...", "hashtags": ["...", "..."]},
  "threads": {"hook": "...", "title_line": "...", "summary": "...", "hashtags": ["...", "..."]}
}`;

  const result = await callGroqJSON(prompt, 2000, 'admin-job-social-posts');
  if (!result?.linkedin?.hook || !result?.x?.hook || !result?.threads?.hook) {
    throw new Error('AI did not return all three expected platform versions');
  }

  const clean = (v, maxHashtags) => ({
    hook: v.hook,
    title_line: v.title_line || job.title,
    summary: v.summary,
    hashtags: Array.isArray(v.hashtags) ? v.hashtags.slice(0, maxHashtags) : [],
  });

  return {
    linkedin: clean(result.linkedin, 5),
    x: clean(result.x, 2),
    threads: clean(result.threads, 3),
  };
};

// Assembles the final postable text for one platform version, same shape
// used by both the admin copy buttons and Telegram auto-posting.
const assemblePostText = (v, shareUrl, platform = 'linkedin') => {
  const ctaByPlatform = {
    linkedin: 'Apply for free on VipRemota below. If you are not registered yet, you can sign up in under a minute, and it will bring you straight back to this job to apply.',
    x: 'Apply free on VipRemota, sign up in seconds if you are not registered:',
    threads: 'Apply free on VipRemota below, sign up in seconds if you are not registered yet.',
  };
  return [
    v.hook,
    v.title_line,
    v.summary,
    ctaByPlatform[platform] || ctaByPlatform.linkedin,
    shareUrl,
    v.hashtags?.length ? v.hashtags.map(h => h.startsWith('#') ? h : '#' + h).join(' ') : '',
  ].filter(Boolean).join('\n\n');
};

module.exports = { generateSocialPosts, assemblePostText };
