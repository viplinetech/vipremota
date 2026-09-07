// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Batch Job Import Route
// POST /api/admin/batch-import
//
// HOW IT WORKS:
//   1. Admin uploads screenshots (1.png, 2.png, etc.) + links.txt
//   2. links.txt contains one URL per line matching screenshot order
//   3. Gemini Vision reads each screenshot → extracts structured job data
//   4. Jobs saved as status='active' directly (admin already reviewed screenshot)
//   5. Smart rate limiting: 35s delay between calls — safe for 50+ jobs/day
//   6. Auto-retry on rate limit (429) with 65s backoff
//   7. On JSON parse failure — saves what it can (title/company minimum)
//
// GROQ FREE TIER MATH:
//   Descriptions are extracted in FULL (not summarized/capped), so per-job
//   token usage is higher than a short summary — budget ~5,500 tokens/job
//   (image input + full-length JSON output) vs. the 500,000/day limit.
//   35s delay × 50 jobs = ~29 minutes total processing time
//
// ROUTES:
//   POST /api/admin/batch-import              → upload + process screenshots
//   GET  /api/admin/batch-import/queue        → draft jobs for review
//   PUT  /api/admin/batch-import/:id/approve  → approve draft → active
//   PUT  /api/admin/batch-import/:id/reject   → delete job
//   PUT  /api/admin/batch-import/approve-all  → approve all drafts
// ─────────────────────────────────────────────────────────────────────────────

'use strict';
const express  = require('express');
const router   = express.Router();
const multer   = require('multer');
const axios    = require('axios');
const supabase = require('../config/db');

// Groq's vision-capable models (meta-llama/llama-4-scout-17b-16e-instruct)
// were removed from Groq's catalog - verified live, GET /v1/models no longer
// lists any image-input model on this account. Screenshot extraction uses
// Gemini instead (utils/geminiText.js's callGeminiVision), same free→paid
// key fallback already used for CV/Cover Letter generation, and natively
// supports image input.
//
// This has its OWN monthly budget cap, completely independent from the CV
// Builder's spend - the two never share or compete for the same dollars.
// Once this cap is hit, remaining screenshots in the current batch are
// skipped (not charged) until next month. Cost is only counted against
// whichever key actually served the call - the free-tier key has no
// dollar cost, so a free-served call is free (0) here; only paid-key
// calls accrue against VISION_MONTHLY_BUDGET_USD.
const { callGeminiVision } = require('../utils/geminiText');
const VISION_MONTHLY_BUDGET_USD = 10; // adjust here if you need more headroom
const VISION_INPUT_PRICE_PER_TOKEN  = 0.75 / 1_000_000; // gemini-3.6-flash standard pricing
const VISION_OUTPUT_PRICE_PER_TOKEN = 3.75 / 1_000_000;
const VISION_SPEND_SETTING_KEY = 'batch_import_vision_spend_tracker_json';

const currentMonthKey = () => new Date().toISOString().slice(0, 7); // "2026-08"

const loadVisionSpendTracker = async () => {
  let row = null;
  try {
    ({ data: row } = await supabase.from('site_settings').select('value').eq('key', VISION_SPEND_SETTING_KEY).single());
  } catch (e) { /* no tracker row yet */ }
  try { return JSON.parse(row?.value || '{}'); } catch (e) { return {}; }
};

const getVisionMonthSpend = async () => {
  const tracker = await loadVisionSpendTracker();
  return tracker[currentMonthKey()] || 0;
};

const addVisionMonthSpend = async (amount) => {
  const tracker = await loadVisionSpendTracker();
  const month = currentMonthKey();
  tracker[month] = (tracker[month] || 0) + amount;
  const months = Object.keys(tracker).sort().slice(-3); // last 3 months only - running cap, not a ledger
  const trimmed = Object.fromEntries(months.map(m => [m, tracker[m]]));
  await supabase.from('site_settings').upsert(
    { key: VISION_SPEND_SETTING_KEY, value: JSON.stringify(trimmed), updated_at: new Date() },
    { onConflict: 'key' }
  );
};

const isVisionUnderBudget = async () => (await getVisionMonthSpend()) < VISION_MONTHLY_BUDGET_USD;
const { adminProtect: protect, requirePermission } = require('../middleware/adminAuth');
const requireJobs = requirePermission('jobs');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── MULTER ────────────────────────────────────────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB per file
});

// ── CATEGORIES — must match DB exactly ───────────────────────────────────────
const CATEGORIES = [
  'Tech & Development',
  'Design & Creative',
  'Marketing & Growth',
  'Writing & Content',
  'Customer Support',
  'Sales & Business Dev',
  'Business & Operations',
  'Virtual & Executive Assistant',
  'Project & Program Management',
  'Product',
  'Data & Analytics',
  'Finance & Accounting',
  'HR & Recruiting',
  'Education & Training',
];

// ── RATE LIMIT CONFIG ─────────────────────────────────────────────────────────
const CALL_DELAY_MS     = 35000; // 35s between calls — safe for free tier
const RATE_LIMIT_WAIT   = 65000; // 65s wait on 429 error
const MAX_RETRIES       = 2;     // Retry failed calls up to 2 times
const GROQ_TIMEOUT      = 90000; // 90s timeout per call

// ── JSON CLEANER ──────────────────────────────────────────────────────────────
// Handles: markdown fences, smart quotes, control chars, truncated JSON
const cleanAndRepairJson = (raw = '') => {
  let str = raw.trim();

  // Step 1: Strip markdown fences ```json ... ``` or ``` ... ```
  const fenceMatch = str.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    str = fenceMatch[1].trim();
  } else {
    // Extract first complete-looking JSON object
    const objMatch = str.match(/\{[\s\S]*\}/);
    if (objMatch) str = objMatch[0];
  }

  // Step 2: Fix unicode typography characters
  str = str
    .replace(/[\u2018\u2019\u0060\u00B4\uFF07]/g, "'")   // smart single quotes
    .replace(/[\u201C\u201D\uFF02]/g, '"')                // smart double quotes
    .replace(/[\u2013\u2014\u2015]/g, '-')                // em/en dashes
    .replace(/[\u2026]/g, '...')                          // ellipsis
    .replace(/[\u00A0\u202F\u205F]/g, ' ')                // non-breaking spaces
    .replace(/[\u200B-\u200D\uFEFF]/g, '');               // zero-width chars

  // Step 3: Fix control characters INSIDE JSON string values
  // Walk char by char — only escape when inside a string
  let fixed = '';
  let inString = false;
  let escaped  = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (escaped) { fixed += ch; escaped = false; continue; }
    if (ch === '\\') { fixed += ch; escaped = true; continue; }
    if (ch === '"') { inString = !inString; fixed += ch; continue; }
    if (inString) {
      if      (ch === '\n') { fixed += '\\n'; continue; }
      else if (ch === '\r') { fixed += '\\r'; continue; }
      else if (ch === '\t') { fixed += '\\t'; continue; }
      else if (ch.charCodeAt(0) < 32) continue; // strip other control chars
    }
    fixed += ch;
  }
  str = fixed.trim();

  // Step 4: Try to repair truncated JSON
  // If JSON was cut off mid-string, close the string and the object
  if (!str.endsWith('}')) {
    // Close any open string
    const quoteCount = (str.match(/(?<!\\)"/g) || []).length;
    if (quoteCount % 2 !== 0) str += '"';
    // Close any open arrays
    const openBrackets = (str.match(/\[/g) || []).length - (str.match(/\]/g) || []).length;
    for (let i = 0; i < Math.max(0, openBrackets); i++) str += ']';
    // Remove trailing comma before closing
    str = str.replace(/,\s*$/, '');
    // Close the object
    str += '}';
  }

  return str;
};

// ── DESCRIPTION FORMATTER ─────────────────────────────────────────────────────
// Ensures description has bold section headers using ** markers
const formatDescription = (text = '') => {
  if (!text) return '';
  // Section headers Groq commonly produces
  const HEADERS = [
    /^(about\s+(the\s+)?(role|company|us|position|team|job|organization))\s*[:\-–]?$/i,
    /^(responsibilities|key\s+responsibilities|your\s+responsibilities|what\s+you.ll\s+do)\s*[:\-–]?$/i,
    /^(requirements|qualifications|what\s+we.re\s+looking\s+for|must\s+have)\s*[:\-–]?$/i,
    /^(benefits?|perks?|what\s+we\s+offer|compensation|why\s+join\s+us)\s*[:\-–]?$/i,
    /^(within\s+\d+\s+months?|in\s+your\s+first\s+\d+\s+months?)\s*[:\-–]?$/i,
    /^(what\s+you.ll\s+bring|what\s+you.ll\s+get|nice\s+to\s+have)\s*[:\-–]?$/i,
    /^(about\s+us|the\s+team|our\s+team|the\s+company|our\s+mission)\s*[:\-–]?$/i,
    /^(how\s+to\s+apply|next\s+steps?|interview\s+process)\s*[:\-–]?$/i,
    /^(tech\s+stack|tools?|technologies|skills?\s+required)\s*[:\-–]?$/i,
  ];

  return text.split('\\n').map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (trimmed.startsWith('**') && trimmed.endsWith('**')) return line; // already bold
    const isHeader = HEADERS.some(p => p.test(trimmed))
      || (trimmed.endsWith(':') && trimmed.length < 60 && !trimmed.startsWith('•') && !trimmed.startsWith('-'))
      || (/^[A-Z][A-Z\s&\/\-:]{3,}$/.test(trimmed) && trimmed.length < 60);
    if (isHeader) {
      const clean = trimmed.replace(/[:\-–]+$/, '').trim();
      return line.replace(trimmed, `**${clean}**`);
    }
    return line;
  }).join('\\n');
};

// ── HASHTAGS ───────────────────────────────────────────────────────────────────
// Cleans up whatever hashtag strings the AI returns and guarantees #vipremota
// is always present, so every job post is ready to share on WhatsApp/social
// without any admin cleanup. Also backfills from the job's own category/tags/
// title if the AI came back with too few, so every post ends up with at
// least 6 hashtags regardless of how the model responded.
const normalizeHashtags = (rawTags = [], fallbackSeeds = []) => {
  const clean = (s) => '#' + String(s).trim().replace(/^#+/, '').replace(/[^a-zA-Z0-9]/g, '');
  const seen = new Set();
  const out = [];
  const add = (t) => {
    const tag = clean(t);
    const key = tag.toLowerCase();
    if (tag.length > 1 && !seen.has(key)) { seen.add(key); out.push(tag); return true; }
    return false;
  };
  rawTags.forEach(add);
  if (out.length < 6) fallbackSeeds.forEach(add); // e.g. category words, tags, "remotejobs", "hiring"
  if (!seen.has('#vipremota')) out.push('#vipremota');
  return out.slice(0, 20);
};

// ── GEMINI VISION CALL ────────────────────────────────────────────────────────
// Single call with retry logic for rate limits
const callVisionModel = async (base64Image, mimeType, retryCount = 0) => {
  if (!process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY_FREE) throw new Error('Gemini is not configured (set GEMINI_API_KEY / GEMINI_API_KEY_FREE in .env)');

  // Full description extraction — do NOT summarize or truncate. Every section
  // visible in the screenshot (About, Responsibilities, Requirements, Benefits,
  // How to Apply, etc.) must be captured completely. max_tokens below is sized
  // generously to fit a full listing plus JSON overhead.
  const prompt =
    `Extract this remote job listing for VipRemota (African remote job platform).\n\n` +
    `RULES:\n` +
    `- Return ONLY a JSON object — no markdown, no backticks, no extra text\n` +
    `- Use straight double quotes only. Escape newlines as \\n\n` +
    `- Extract the COMPLETE job description exactly as shown in the screenshot — ` +
    `do NOT summarize, do NOT truncate, do NOT omit any section. Include every ` +
    `paragraph, responsibility, requirement, and benefit visible, in full.\n` +
    `- Format description with **Bold Headers** for sections\n` +
    `- Every responsibility, requirement, or benefit that reads as a distinct point must be its own line starting with "• " (one bullet, one point, no run-on sentences combined into a single bullet)\n` +
    `- The "hashtags" array is MANDATORY and must contain AT LEAST 10 items, ideally 12 to 15. ` +
    `Base them on the specific role, seniority, skills/tools mentioned, industry, employment type, and the remote/Africa-friendly angle — be specific to THIS job, not generic filler. ` +
    `Each entry is lowercase, no spaces, no punctuation, no # symbol (the # is added automatically later).\n\n` +
    `{\n` +
    `  "title": "exact job title from screenshot",\n` +
    `  "company": "company name",\n` +
    `  "location": "Remote / Worldwide / or location shown",\n` +
    `  "employment_type": "Full-time or Part-time or Contract or Freelance",\n` +
    `  "salary": "salary text or empty string",\n` +
    `  "salary_min": 0,\n` +
    `  "salary_max": 0,\n` +
    `  "salary_currency": "USD",\n` +
    `  "description": "The FULL job description with **Bold Section Headers** and • bullet points, one point per line — every section from the screenshot, complete, not summarized",\n` +
    `  "category": "MUST be exactly one of: ${CATEGORIES.join(' | ')}",\n` +
    `  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5"],\n` +
    `  "hashtags": ["remotejobs", "techjobs", "hiringnow", "reactdeveloper", "africaremote", "..."],\n` +
    `  "nigeria_eligible": true,\n` +
    `  "eligibility_reason": "one sentence — why Nigerians can or cannot apply"\n` +
    `}\n\n` +
    `nigeria_eligible: true ONLY if fully remote with no country/visa/citizenship restrictions.\n` +
    `RETURN ONLY THE JSON OBJECT.`;

  try {
    const { text: raw, usageMetadata, keyType } = await callGeminiVision(base64Image, mimeType, prompt, 4096, 'batch-import-vision');

    // Only the paid key actually costs money - a free-key call is $0, so
    // only accrue against the budget cap when the paid key served it.
    if (keyType === 'paid' && usageMetadata) {
      const cost = ((usageMetadata.promptTokenCount || 0) * VISION_INPUT_PRICE_PER_TOKEN)
        + ((usageMetadata.candidatesTokenCount || 0) * VISION_OUTPUT_PRICE_PER_TOKEN);
      await addVisionMonthSpend(cost);
    }

    if (!raw) throw new Error('Gemini returned empty response');
    return raw;

  } catch (err) {
    // Rate limit — wait and retry
    if (err.status === 429 && retryCount < MAX_RETRIES) {
      const waitMs = RATE_LIMIT_WAIT * (retryCount + 1);
      console.log(`[BatchImport] Rate limited — waiting ${waitMs/1000}s before retry ${retryCount+1}/${MAX_RETRIES}...`);
      await sleep(waitMs);
      return callVisionModel(base64Image, mimeType, retryCount + 1);
    }
    // Timeout — retry once
    if ((err.name === 'APIConnectionTimeoutError' || err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') && retryCount < 1) {
      console.log(`[BatchImport] Timeout — retrying once...`);
      await sleep(10000);
      return callVisionModel(base64Image, mimeType, retryCount + 1);
    }
    throw err;
  }
};

// ── MAIN EXTRACTOR ────────────────────────────────────────────────────────────
const extractJobFromScreenshot = async (base64Image, mimeType, applyLink) => {
  const raw     = await callVisionModel(base64Image, mimeType);
  const cleaned = cleanAndRepairJson(raw);

  // Parse attempt 1 — cleaned string
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed.title) return parsed;
  } catch (e1) {
    console.warn('[BatchImport] Parse attempt 1 failed:', e1.message.substring(0, 80));
  }

  // Parse attempt 2 — extract largest {} block
  try {
    const blocks = [];
    let depth = 0, start = -1;
    for (let i = 0; i < cleaned.length; i++) {
      if (cleaned[i] === '{') { if (depth === 0) start = i; depth++; }
      else if (cleaned[i] === '}') {
        depth--;
        if (depth === 0 && start >= 0) { blocks.push(cleaned.substring(start, i+1)); start = -1; }
      }
    }
    // Try largest block first
    blocks.sort((a,b) => b.length - a.length);
    for (const block of blocks) {
      try { const p = JSON.parse(block); if (p.title) return p; } catch(e) {}
    }
  } catch (e2) {
    console.warn('[BatchImport] Parse attempt 2 failed:', e2.message.substring(0, 80));
  }

  // Parse attempt 3 — extract fields manually via regex (last resort)
  console.warn('[BatchImport] All JSON parse attempts failed — using regex extraction');
  const extract = (key) => {
    const m = raw.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*(?:\\\\.[^"]*)*)"`));
    return m ? m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"') : '';
  };
  const extractNum = (key) => {
    const m = raw.match(new RegExp(`"${key}"\\s*:\\s*(\\d+(?:\\.\\d+)?)`));
    return m ? Number(m[1]) : 0;
  };
  const extractBool = (key) => {
    const m = raw.match(new RegExp(`"${key}"\\s*:\\s*(true|false)`));
    return m ? m[1] === 'true' : true;
  };
  const extractArr = (key) => {
    const m = raw.match(new RegExp(`"${key}"\\s*:\\s*\\[([^\\]]*)\\]`));
    if (!m) return [];
    return m[1].match(/"([^"]*)"/g)?.map(s => s.replace(/"/g,'')) || [];
  };
  const title = extract('title');
  if (!title) throw new Error(`Could not parse AI response as JSON: ${raw.substring(0,200)}`);
  return {
    title,
    company:           extract('company'),
    location:          extract('location') || 'Worldwide',
    employment_type:   extract('employment_type') || 'Full-time',
    salary:            extract('salary'),
    salary_min:        extractNum('salary_min'),
    salary_max:        extractNum('salary_max'),
    salary_currency:   extract('salary_currency') || 'USD',
    description:       extract('description'),
    category:          extract('category') || 'Business & Operations',
    tags:              extractArr('tags'),
    hashtags:          extractArr('hashtags'),
    nigeria_eligible:  extractBool('nigeria_eligible'),
    eligibility_reason:extract('eligibility_reason'),
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/admin/batch-import
// Upload screenshots + links.txt → process with Gemini Vision → save to DB
// ─────────────────────────────────────────────────────────────────────────────
router.post('/', protect, requireJobs, upload.any(), async (req, res) => {
  try {
    const files = req.files || [];

    const screenshots = files
      .filter(f => f.mimetype.startsWith('image/'))
      .sort((a, b) => {
        const numA = parseInt(a.originalname) || 0;
        const numB = parseInt(b.originalname) || 0;
        return numA - numB || a.originalname.localeCompare(b.originalname);
      });

    const linkFile = files.find(f => f.originalname.toLowerCase().endsWith('.txt'));

    // Source-access gate: even though every job here is admin-reviewed, this
    // still goes through the same access-status kill switch every other
    // source does - an admin can pause manual imports entirely by changing
    // 'batch_import' in source_policies without touching code.
    const { getPolicy, isApproved } = require('../jobs/shared/sourcePolicy');
    const batchPolicy = await getPolicy('batch_import');
    if (!isApproved(batchPolicy.access_status)) {
      return res.status(403).json({ error: `Batch import is currently disabled (access_status: ${batchPolicy.access_status}). An admin must re-approve it in Source Access Policy first.` });
    }

    if (screenshots.length === 0)
      return res.status(400).json({ error: 'No screenshot images uploaded' });
    if (!linkFile)
      return res.status(400).json({ error: 'No links.txt file uploaded' });

    const links = linkFile.buffer.toString('utf-8')
      .split('\n').map(l => l.trim()).filter(Boolean);

    if (links.length !== screenshots.length) {
      return res.status(400).json({
        error: `Mismatch: ${screenshots.length} screenshots but ${links.length} URLs in links.txt. They must match exactly — one URL per line.`,
        screenshots: screenshots.map(s => s.originalname),
        urls_found: links.length,
      });
    }

    // Optional auto-archive duration - applies to every job in this batch.
    // Left unset (0/blank), a manually imported job never auto-expires by
    // itself; the link checker is still the only thing watching its apply
    // link afterward.
    const expiryDays = Number(req.body?.expiryDays) || 0;
    const expiresAt = expiryDays > 0
      ? new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    console.log(`[BatchImport] Starting: ${screenshots.length} jobs to process`);
    console.log(`[BatchImport] Estimated time: ~${Math.ceil(screenshots.length * CALL_DELAY_MS / 60000)} minutes`);

    const results = [];
    const errors  = [];
    let budgetStoppedAt = null;

    for (let i = 0; i < screenshots.length; i++) {
      // eslint-disable-next-line no-await-in-loop
      if (!(await isVisionUnderBudget())) {
        budgetStoppedAt = i;
        console.log(`[BatchImport] ⚠️  Monthly vision budget ($${VISION_MONTHLY_BUDGET_USD}) reached - stopping at ${i}/${screenshots.length}`);
        break;
      }

      const screenshot = screenshots[i];
      const applyLink  = links[i];
      const jobNum     = `${i + 1}/${screenshots.length}`;

      console.log(`[BatchImport] Processing ${jobNum}: ${screenshot.originalname} → ${applyLink}`);

      try {
        const base64   = screenshot.buffer.toString('base64');
        const mime     = screenshot.mimetype;
        const extracted = await extractJobFromScreenshot(base64, mime, applyLink);

        // Format description with bold section headers, then append an
        // attribution line naming the original poster — visible to users
        // reading the job, not just the admin-only `attribution` field.
        const companyName = (extracted.company || 'Unknown Company').trim();
        const description = formatDescription(extracted.description || '')
          + `\n\n**Originally posted by:** ${companyName}`;

        // Category decided by the same smart categorizer every other job
        // source uses (keyword scoring, escalating to an AI classification
        // pass when ambiguous) - deliberately NOT just trusting whatever
        // free-form guess the screenshot-extraction prompt made, since that
        // AI call is optimized for pulling fields off an image, not for
        // picking the single best-fit category from the platform's real list.
        const { smartCategorize } = require('../jobs/shared/categorizer');
        const categoryResult = await smartCategorize(extracted.title || '', extracted.description || '', CATEGORIES);
        const category = categoryResult.category;

        const jobRecord = {
          title:           (extracted.title || 'Untitled Job').substring(0, 200),
          company:         (extracted.company || 'Unknown Company').substring(0, 200),
          description,
          apply_link:      applyLink,
          source_url:      applyLink,
          source:          'batch_import',
          source_name:     'Manual Import',
          attribution:     'Manually curated by VipRemota',
          employment_type: extracted.employment_type || 'Full-time',
          salary_display:  extracted.salary || '',
          salary_min:      Number(extracted.salary_min) || 0,
          salary_max:      Number(extracted.salary_max) || 0,
          salary_currency: extracted.salary_currency || 'USD',
          category,
          tags:            Array.isArray(extracted.tags) ? extracted.tags.slice(0, 10) : [],
          hashtags:        normalizeHashtags(
                              Array.isArray(extracted.hashtags) ? extracted.hashtags : [],
                              [
                                ...(Array.isArray(extracted.tags) ? extracted.tags : []),
                                category.replace(/\s*&\s*/g, ''),
                                (extracted.employment_type || 'Full-time'),
                                'remotejobs', 'hiring', 'africaremote', 'nigeriajobs', 'careers',
                              ]
                            ),
          country:         extracted.location || 'Worldwide',
          is_curated:      true,
          is_verified:     false,
          is_hot:          false,
          status:          'active', // Published directly — admin reviewed screenshot
          posted_date:     new Date().toISOString(),
          expires_at:      expiresAt,
        };

        // Handle duplicate source_url gracefully
        const { data, error } = await supabase
          .from('jobs')
          .insert([jobRecord])
          .select('id, title, company')
          .single();

        if (error) {
          if (error.code === '23505') {
            // Duplicate URL — still count as success since job exists
            console.log(`[BatchImport] ${jobNum}: Duplicate URL skipped — ${applyLink}`);
            results.push({
              index: i + 1, file: screenshot.originalname, url: applyLink,
              title: extracted.title, company: extracted.company,
              status: 'duplicate', message: 'Job already exists in database',
            });
          } else {
            throw error;
          }
        } else {
          console.log(`[BatchImport] ${jobNum}: ✅ Saved — "${data.title}" at ${data.company}`);
          results.push({
            index: i + 1, file: screenshot.originalname, url: applyLink,
            job_id: data.id, title: data.title, company: data.company,
            category, status: 'success',
          });
        }

      } catch (err) {
        console.error(`[BatchImport] ${jobNum}: ❌ Failed — ${err.message.substring(0, 120)}`);
        errors.push({
          index: i + 1, file: screenshot.originalname, url: applyLink,
          error: err.message.substring(0, 200), status: 'failed',
        });
      }

      // Rate limiting delay between calls - kept conservative; safe to
      // shorten once you've confirmed your Gemini plan's actual rate limits.
      // Skip delay after the last job
      if (i < screenshots.length - 1) {
        console.log(`[BatchImport] Waiting ${CALL_DELAY_MS/1000}s before next job...`);
        await sleep(CALL_DELAY_MS);
      }
    }

    const successCount   = results.filter(r => r.status === 'success').length;
    const duplicateCount = results.filter(r => r.status === 'duplicate').length;

    console.log(`[BatchImport] Complete: ${successCount} saved, ${duplicateCount} duplicates, ${errors.length} failed`);

    res.json({
      message: budgetStoppedAt !== null
        ? `Processed ${budgetStoppedAt}/${screenshots.length} screenshots - stopped early: monthly vision budget ($${VISION_MONTHLY_BUDGET_USD}) reached. Remaining ${screenshots.length - budgetStoppedAt} will need to wait until next month, or raise VISION_MONTHLY_BUDGET_USD in batchImportRoute.js.`
        : `Processed ${screenshots.length} screenshots`,
      successful: successCount,
      duplicates: duplicateCount,
      failed:     errors.length,
      budgetStopped: budgetStoppedAt !== null,
      skippedForBudget: budgetStoppedAt !== null ? screenshots.length - budgetStoppedAt : 0,
      results,
      errors,
    });

  } catch (err) {
    console.error('[BatchImport] Fatal error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/admin/batch-import/queue
// ─────────────────────────────────────────────────────────────────────────────
router.get('/queue', protect, requireJobs, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('jobs')
      .select('id, title, company, category, country, salary_display, apply_link, source, source_name, attribution, description, posted_date, status')
      .in('status', ['draft', 'needs_review'])
      .order('posted_date', { ascending: false });

    if (error) throw error;
    res.json({ jobs: data || [], total: data?.length || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/admin/batch-import/:id/approve  →  draft/needs_review → active
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id/approve', protect, requireJobs, async (req, res) => {
  try {
    const { error } = await supabase
      .from('jobs').update({ status: 'active' }).eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true, message: 'Job approved and live' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/admin/batch-import/:id/reject  →  delete permanently
// ─────────────────────────────────────────────────────────────────────────────
router.put('/:id/reject', protect, requireJobs, async (req, res) => {
  try {
    const { error } = await supabase
      .from('jobs').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ success: true, message: 'Job deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PUT /api/admin/batch-import/approve-all  →  all drafts → active
// ─────────────────────────────────────────────────────────────────────────────
router.put('/approve-all', protect, requireJobs, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('jobs')
      .update({ status: 'active' })
      .in('status', ['draft', 'needs_review'])
      .select('id');
    if (error) throw error;
    res.json({ success: true, approved: data?.length || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;