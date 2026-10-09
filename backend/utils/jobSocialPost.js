'use strict';

// Shared AI generation for a job's social post text - used by the admin
// "copy post" buttons (X/LinkedIn/Threads/Telegram/WhatsApp) and by
// Telegram auto-posting (immediate + scheduled), so there's one prompt/
// shape instead of copies drifting apart.
//
// Each platform's post is written FULLY FORMED by the AI (hook, body,
// CTA, link and hashtags all included in one string) rather than
// assembled from fragments afterward - the platforms now differ enough
// in structure (Telegram's bold-markdown job alert vs. X's bulleted
// breakdown vs. WhatsApp's 100-word broadcast) that reassembling a
// shared {hook, summary, hashtags} shape client-side no longer fits all
// five.

const stripHtml = (desc = '') => String(desc)
  .replace(/<[^>]+>/g, ' ').replace(/\*\*([^*]+)\*\*/g, '$1')
  .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

const HOOK_BANK = `- "Your 9-5 is not paying in dollars. This [Job Title] role is."
- "This [Job Title] role does not care where you live. It pays in [currency]."
- "Stop applying to local companies for [Job Title] roles. Go international."
- "A [Country]-based client needs a [Job Title]. You can do this from anywhere in Nigeria."
- "75% of Nigerian CVs never reach a recruiter. This one goes straight to the source."
- "Remote. [Full-time/Part-time]. Dollars. This [Job Title] role checks every box."
- "The [Job Title] role you have been waiting for just landed on VipRemota."
- "No JAPA required. This [Job Title] role pays in [currency] and you work from home."
- "If you have [key skill from job], there is a verified [Job Title] role waiting for you."
- "Forget the fake jobs on WhatsApp. This [Job Title] role is verified and ready."
- "Every day Nigerians miss roles like this. Not today."
- "This is what dollar-paying remote work actually looks like for Nigerians."`;

// Generates all 5 platform versions (X/LinkedIn/Threads/Telegram/WhatsApp)
// in one Groq call. Returns { x, linkedin, threads, telegram, whatsapp },
// each a ready-to-post string with the link and hashtags already in place.
const generateSocialPosts = async (job, shareUrl) => {
  const { callGroqJSON } = require('./groqJSON');
  const plainDesc = stripHtml(job.description);

  const prompt = `You are a professional social media content writer for VipRemota, a platform that curates verified international remote jobs for Nigerians that pay in USD, GBP or EUR. VipRemota is not a job board, it is a gateway. It verifies every job before listing it. No scams. No fake recruiters. Job seekers discover the role on VipRemota then go directly to the recruiter platform to apply.

You will be given one job listing. Generate platform-specific social media posts for this job.

RULES THAT NEVER CHANGE:
- Never use em dashes anywhere in any post
- Always end every post with #VipRemota on platforms that use hashtags
- Always extract or infer the exact job title from the listing and use it prominently
- Detect the country or region the client is based in and mention it naturally (example: "A US-based client", "A UK-based company", "An Australian firm"). Never mention the actual company name
- Never sound generic or corporate. Speak directly to a Nigerian job seeker who is tired of scams and zero callbacks
- Every post must open with a strong scroll-stopping hook as the first line
- Never mention subscription or pricing. Always say "Sign up free" or "Access this role free on VipRemota"
- Always include the VipRemota job link at the end of every post, exactly as given below, do not alter it
- Use correct English grammar at all times, including article agreement ("An Australian-based client" not "A Australian-based client", "A UK-based company" not "An UK-based company")
- Keep descriptions short and punchy. Provide just enough detail to excite, not overwhelm
- Every post is both a job alert and a marketing tool for VipRemota. Every post should make people curious about the platform

HOOK BANK (rotate across the 5 posts you write below, never reuse the same hook twice in this batch, adapt the bracketed placeholders to this specific job):
${HOOK_BANK}

PLATFORM RULES:

X (TWITTER), key "x" - user has Twitter Premium (longer posts allowed):
- Up to 500 words maximum but keep it tight and valuable
- Structure: Hook + brief role description (2 to 3 lines) + 3 bullet points of key details + VipRemota trust line + call to action + link + hashtags
- Use exactly 4 to 5 hashtags, always including #VipRemota and #NaijaJobs, plus role-specific hashtags (admin: #AdminJobs, tech: #TechJobs, customer service: #CustomerService, finance: #FinanceJobs, writing: #ContentJobs, design: #DesignJobs)
- Tone: direct, confident, relatable to Nigerian job seekers

LINKEDIN, key "linkedin":
- Professional but warm and human tone, 150 to 300 words
- No hashtags in the body, put 4 to 5 hashtags at the very end, always including #VipRemota #RemoteWork and one role-specific hashtag
- Structure: Hook + brief role overview + 3 key bullet points + VipRemota trust line + call to action + link + hashtags
- Speak to ambitious Nigerians building international careers

THREADS, key "threads":
- Conversational and punchy like a friend sharing a good find, 2 to 3 short connected paragraphs
- 3 to 5 hashtags at the end, always including #VipRemota
- Tone: warm, real, zero corporate speak

TELEGRAM, key "telegram":
- No hashtags
- Bold the job title and key details using **markdown**
- Clean formatting with generous line breaks
- 1 to 2 emojis maximum to draw attention to key lines
- End with a clear call to action and the link on its own line
- Tone: clean job alert, direct and informative

WHATSAPP, key "whatsapp":
- No hashtags
- Maximum 100 words, scannable on mobile
- Use *bold* WhatsApp markdown (single asterisks) for job title, currency and key details
- Generous line breaks for easy reading
- End with the link on its own line
- Tone: friendly broadcast, something you would forward to a serious group

JOB DETAILS:
Job Title: ${job.title}
Job Description: ${plainDesc.slice(0, 4000)}
Client Location: ${job.country || 'Not specified, infer from the description if possible, otherwise speak generally about an international client'}
Pay Currency: ${job.salary_currency || 'USD'}
Job Type: ${job.employment_type || 'Full-time'}
VipRemota Job Link: ${shareUrl}

Read the full description carefully and identify ONLY the genuinely attractive, specific details that would make a Nigerian job seeker want to check this out (real pay/salary figures, remote flexibility, benefits, growth, what makes this role stand out). Ignore and discard generic filler: equal-opportunity boilerplate, generic company-culture statements, repeated requirements, legal disclaimers, anything that could apply to any job anywhere.

Return ONLY valid JSON in exactly this shape, each value being the complete, ready-to-post text for that platform (link and hashtags already included where that platform uses them):
{
  "x": "...",
  "linkedin": "...",
  "threads": "...",
  "telegram": "...",
  "whatsapp": "..."
}`;

  const result = await callGroqJSON(prompt, 2800, 'admin-job-social-posts');
  if (!result?.x || !result?.linkedin || !result?.threads || !result?.telegram || !result?.whatsapp) {
    throw new Error('AI did not return all five expected platform versions');
  }

  return {
    x: String(result.x).trim(),
    linkedin: String(result.linkedin).trim(),
    threads: String(result.threads).trim(),
    telegram: String(result.telegram).trim(),
    whatsapp: String(result.whatsapp).trim(),
  };
};

module.exports = { generateSocialPosts };
