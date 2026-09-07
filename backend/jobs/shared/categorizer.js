'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Smart Job Categorizer
//
// Two-tier categorization, used everywhere a job's category is decided:
//   Tier 1 — keyword scoring (normalizer.js scoreCategories) - instant, free,
//            correct for the overwhelming majority of titles ("Senior
//            Backend Engineer", "Graphic Designer", "HR Coordinator" all
//            have an unambiguous winner).
//   Tier 2 — Groq classification - only called when Tier 1 is genuinely
//            ambiguous (low top score, or the top two categories are close),
//            so this stays fast and cheap in the common case while still
//            giving every uncertain job real judgment instead of a guess.
//
// USED BY:
//   - jobs/index.js runJobFetch() - recategorizeAllJobs() sweeps EVERY job
//     in the table at the end of every fetch cycle, fixing any job (however
//     old, however it got there) that's sitting in the wrong category.
//   - routes/batchImportRoute.js - each screenshot-imported job.
//   - routes/adminRoutes.js POST /job-leads/:id/publish - each published lead.
//   - jobs/shared/normalizer.js norm() still uses the fast Tier-1-only
//     detectCategory() directly at insert time (no per-job network call
//     while a fetcher is mid-run) - the sweep above catches anything Tier 1
//     got wrong shortly after.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../../config/db');
const { cleanHtml, scoreCategories } = require('./normalizer');
const { callGroqJSON } = require('../../utils/groqJSON');

// A call is "ambiguous" (escalate to AI) if the keyword winner barely beat
// the runner-up, or if nothing matched with any real confidence at all.
const LOW_CONFIDENCE_THRESHOLD = 3; // below this, keyword signal is too thin to trust alone
const CLOSE_CALL_MARGIN = 2;        // top two categories within this many points of each other

const FALLBACK_CATEGORY = 'Business & Operations';

// Every category currently live on the platform - the admin-configured list
// (site_settings.job_categories_json) if set, else the same static fallback
// every other part of the codebase uses. Loaded once per run/sweep, not
// per-job, since the caller passes it into classifyWithAI/smartCategorize.
const loadLiveCategories = async () => {
  try {
    const { data } = await supabase.from('site_settings').select('value').eq('key', 'job_categories_json').single();
    const parsed = typeof data?.value === 'string' ? JSON.parse(data.value) : data?.value;
    const names = Array.isArray(parsed) ? parsed.filter(c => c.active !== false).map(c => c.name).filter(Boolean) : [];
    if (names.length) return names;
  } catch (e) { /* fall through to static default below */ }
  return [
    'Tech & Development', 'Design & Creative', 'Marketing & Growth', 'Writing & Content',
    'Customer Support', 'Sales & Business Dev', 'Business & Operations',
    'Virtual & Executive Assistant', 'Project & Program Management', 'Product',
    'Data & Analytics', 'Finance & Accounting', 'HR & Recruiting', 'Education & Training',
  ];
};

// Asks Groq to pick exactly one category from the platform's real list -
// the prompt hands over the list explicitly so it can never invent a
// category that doesn't exist on the site.
// Strips lone (unpaired) UTF-16 surrogates - some scraped descriptions carry
// mangled emoji/CJK bytes that break JSON.stringify inside the SDK's request
// encoding (hit live in the first full-table sweep: "no low surrogate in
// string"). Any character in a valid pair survives untouched.
const stripLoneSurrogates = (s) => s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');

const classifyWithAI = async (title, description, categoryList) => {
  // Strip AFTER truncating, not before - substring() can itself slice a
  // surrogate pair in half right at the 1200-char boundary (e.g. an emoji),
  // which would silently reintroduce exactly the bug this is meant to fix.
  const descText = stripLoneSurrogates(cleanHtml(description || '').substring(0, 1200));
  const prompt = `You classify remote job postings into exactly one category from a fixed list. Read the title and description, think about what the role actually IS (not just keywords).\n\n` +
    `Categories:\n${categoryList.map(c => `- ${c}`).join('\n')}\n\n` +
    `Job title: ${stripLoneSurrogates(title || '')}\n\n` +
    `Job description:\n${descText || '(no description available)'}\n\n` +
    `Which single category fits best? Reply with ONLY JSON: {"category": "<exact category name from the list>"}`;
  // 60 tokens was too tight - Groq's gpt-oss models spend hidden "thinking"
  // tokens against the same max_tokens budget before writing any visible
  // output (see groqJSON.js), so a category name that itself fits in a few
  // tokens can still overrun a 60-token cap and come back as an empty/
  // invalid JSON body. Confirmed live: "Growth & Ops Associate" failed all
  // 3 retries at 60 and silently fell back to the (less confident) keyword
  // result. 200 leaves real headroom for the reasoning overhead.
  const result = await callGroqJSON(prompt, 200);
  const raw = String(result?.category || '').trim();
  // Exact match first, then a tolerant match in case of minor casing/whitespace drift.
  if (categoryList.includes(raw)) return raw;
  const loose = categoryList.find(c => c.toLowerCase() === raw.toLowerCase());
  return loose || null;
};

// Returns { category, usedAI, confident } for one job. categoryList must be
// pre-loaded (loadLiveCategories()) - not fetched per-call, so a bulk sweep
// doesn't hit site_settings hundreds of times.
const smartCategorize = async (title, description, categoryList) => {
  const scores = scoreCategories(title, description);
  const [top, runnerUp] = scores;
  const ambiguous = top.score < LOW_CONFIDENCE_THRESHOLD ||
    (runnerUp && top.score - runnerUp.score <= CLOSE_CALL_MARGIN);

  if (!ambiguous) {
    return { category: top.score === 0 ? FALLBACK_CATEGORY : top.c, usedAI: false, confident: true };
  }

  try {
    const aiPick = await classifyWithAI(title, description, categoryList);
    if (aiPick) return { category: aiPick, usedAI: true, confident: true };
  } catch (e) {
    console.error('  [Categorizer] ⚠️  AI classification failed, using keyword result:', e.message);
  }
  // AI unavailable/failed/returned junk - fall back to the keyword winner
  // rather than leaving the job uncategorized.
  return { category: top.score === 0 ? FALLBACK_CATEGORY : top.c, usedAI: false, confident: false };
};

// ── FULL-TABLE SWEEP ─────────────────────────────────────────────────────────
// Re-checks every job currently visible on the platform (active, draft,
// needs_review) against its title+description, regardless of how or when it
// was originally categorized, and corrects the category if it's wrong. Runs
// at the end of every fetch cycle (jobs/index.js) and can also be triggered
// on demand (POST /api/admin/recategorize-jobs).
const recategorizeAllJobs = async (batchDelayMs = 150) => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('🧠 SMART CATEGORY SWEEP');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const categoryList = await loadLiveCategories();
  const { data: jobsToCheck, error } = await supabase
    .from('jobs')
    .select('id, title, description, category, company')
    .in('status', ['active', 'draft', 'needs_review']);

  if (error) { console.error('  [Categorizer] ❌ Could not load jobs:', error.message); return { checked: 0, changed: 0, aiCalls: 0 }; }
  if (!jobsToCheck?.length) { console.log('  [Categorizer] No jobs to check'); return { checked: 0, changed: 0, aiCalls: 0 }; }

  console.log(`  [Categorizer] Checking ${jobsToCheck.length} job(s) against ${categoryList.length} live categories...`);

  let changed = 0, aiCalls = 0, trusted = 0;
  for (const job of jobsToCheck) {
    // Cost control: if the job's stored category is already a real, live
    // category AND the free keyword pass doesn't clearly disagree with it
    // (either it IS the keyword winner, or it's within the same close-call
    // margin as the winner), trust it and skip entirely - no AI call, not
    // even a wasted keyword-only pass logged as a "check". Without this, a
    // genuinely ambiguous job (the ~40% of jobs that need AI at all) would
    // burn an AI call on EVERY future sweep forever, even after it's
    // already been correctly classified once. Only jobs with a missing/
    // invalid category, or a clear keyword-level mismatch, get re-evaluated.
    if (categoryList.includes(job.category)) {
      const scores = scoreCategories(job.title, job.description);
      const currentEntry = scores.find(s => s.c === job.category);
      const topScore = scores[0]?.score ?? 0;
      const currentIsPlausible = currentEntry && (job.category === scores[0].c || topScore - currentEntry.score <= CLOSE_CALL_MARGIN);
      if (currentIsPlausible) { trusted++; continue; }
    }

    const result = await smartCategorize(job.title, job.description, categoryList);
    if (result.usedAI) aiCalls++;

    if (result.category && result.category !== job.category && categoryList.includes(result.category)) {
      const { error: upErr } = await supabase.from('jobs').update({ category: result.category }).eq('id', job.id);
      if (upErr) {
        console.error(`  [Categorizer] ⚠️  Could not update "${job.title}":`, upErr.message);
        continue;
      }
      changed++;
      console.log(`  [Categorizer] 🔄 "${job.title}" @ ${job.company || '?'}: "${job.category || '(none)'}" → "${result.category}"${result.usedAI ? ' (AI)' : ''}`);
    }

    // Only the ambiguous ones actually hit the network (AI call) - this
    // delay just keeps those polite toward Groq's rate limits on a
    // large sweep, it's a no-op for every job that resolved via keywords.
    if (result.usedAI && batchDelayMs) await new Promise(r => setTimeout(r, batchDelayMs));
  }

  console.log(`\n  [Categorizer] ✅ Checked ${jobsToCheck.length} | Trusted (skipped, no cost) ${trusted} | Re-evaluated ${jobsToCheck.length - trusted} | Reassigned ${changed} | AI calls used: ${aiCalls}`);
  return { checked: jobsToCheck.length, trusted, changed, aiCalls };
};

module.exports = { smartCategorize, recategorizeAllJobs, loadLiveCategories };
