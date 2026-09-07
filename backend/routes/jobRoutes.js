const express  = require('express');
const router   = express.Router();
const { protect } = require('../middleware/auth');
const { searchJobs } = require('../controllers/jobsController');
const supabase = require('../config/db');
const { getEffectivePlan, getRequesterEffectivePlan, redactJobsForFreeTier } = require('../utils/planUtils');
const { sanitizeSearch } = require('../utils/sanitizeSearch');

// ── Fuzzy category normalizer (fixes legacy short IDs like "support" → "Customer Support")
const DB_CATEGORIES = [
  'Tech & Development','Design & Creative','Marketing & Growth','Writing & Content',
  'Customer Support','Sales & Business Dev','Data & Analytics','Finance & Accounting',
  'HR & Recruiting','Business & Operations','Education & Training',
  'Virtual & Executive Assistant','Project & Program Management','Product',
];
const LEGACY_MAP = {
  'support':'Customer Support','tech':'Tech & Development','design':'Design & Creative',
  'marketing':'Marketing & Growth','writing':'Writing & Content','sales':'Sales & Business Dev',
  'data':'Data & Analytics','finance':'Finance & Accounting','hr':'HR & Recruiting',
  'ops':'Business & Operations','education':'Education & Training',
  'business':'Business & Operations','product':'Product',
  // Onboarding's Business & Operations specialty list still offers these as
  // free-text specialties (see frontend/src/data/jobCategories.js) - map them
  // straight to their new dedicated category so an existing user's saved
  // profile still matches correctly against the split-out categories.
  'virtual assistant':'Virtual & Executive Assistant','executive assistant':'Virtual & Executive Assistant',
  'project management':'Project & Program Management',
};
const normalizeCategory = (raw) => {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  const exact = DB_CATEGORIES.find(c => c.toLowerCase() === lower);
  if (exact) return exact;
  if (LEGACY_MAP[lower]) return LEGACY_MAP[lower];
  const partial = DB_CATEGORIES.find(c => c.toLowerCase().includes(lower) || lower.includes(c.toLowerCase()));
  return partial || null;
};

// ── EXACT columns that exist in your jobs table ───────────────────────────────
const JOB_COLUMNS = [
  'id','title','company','company_logo','description','apply_link','source_url',
  'employment_type','salary_display','salary_min','salary_max','salary_currency',
  'category','tags','country','location','location_type',
  'is_verified','is_hot','is_remote','posted_date',
  'is_curated','source','source_name','attribution','status',
].join(', ');

// GET /api/jobs — all active jobs (public)
router.get('/', async (req, res) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit)  || 500, 1000);
    const offset = parseInt(req.query.offset) || 0;
    const { category, type, search } = req.query;

    let query = supabase
      .from('jobs')
      .select('*', { count: 'exact' })
      .eq('status', 'active')
      .order('posted_date', { ascending: false })
      .range(offset, offset + limit - 1);

    if (category && category !== 'All Categories') query = query.eq('category', category);
    if (type && type !== 'All Types') query = query.ilike('employment_type', `%${type}%`);
    if (search) {
      const s = sanitizeSearch(search);
      if (s) query = query.or(`title.ilike.%${s}%,company.ilike.%${s}%`);
    }

    const { data, error, count } = await query;
    if (error) return res.status(500).json({ message: error.message });

    const effectivePlan = await getRequesterEffectivePlan(req, supabase);
    const isFree = effectivePlan === 'free';
    const jobs = redactJobsForFreeTier(data, isFree);

    return res.json({ success: true, total: count || 0, jobs, effective_plan: effectivePlan });
  } catch (err) {
    return res.status(500).json({ message: 'Server error fetching jobs' });
  }
});

// GET /api/jobs/matches — personalized matched jobs (auth required)
router.get('/matches', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    // Fetch user profile
    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('job_categories, skills, min_salary, max_salary, subscription_plan, subscription_expires')
      .eq('id', userId)
      .single();

    if (userErr) console.error('Profile fetch error:', userErr.message);

    const isFree = getEffectivePlan(user?.subscription_plan, user?.subscription_expires) === 'free';

    // Normalize categories (handles both "support" and "Customer Support")
    const rawCategories   = user?.job_categories || [];
    const normalizedCats  = [...new Set(rawCategories.map(normalizeCategory).filter(Boolean))];

    console.log(`[Matches] User ${userId} | raw: ${JSON.stringify(rawCategories)} | normalized: ${JSON.stringify(normalizedCats)}`);

    let query = supabase
      .from('jobs')
      .select(JOB_COLUMNS)
      .eq('status', 'active')
      .order('posted_date', { ascending: false })
      .limit(200);

    // Filter by category only if user has preferences set
    // Otherwise return all active jobs so dashboard is never empty
    if (normalizedCats.length > 0) {
      query = query.in('category', normalizedCats);
    }

    const { data: jobs, error: jobsErr } = await query;
    if (jobsErr) {
      console.error('Jobs fetch error:', jobsErr.message);
      return res.status(500).json({ message: jobsErr.message });
    }

    // Score by skill overlap
    const userSkills = (user?.skills || []).map(s => s.toLowerCase());
    const scored = (jobs || []).map(job => {
      const jobTags = (job.tags || []).map(t => t.toLowerCase());
      const overlap = userSkills.filter(s => jobTags.includes(s)).length;
      return { ...job, match_score: overlap > 0 ? Math.min(99, 70 + overlap * 5) : null };
    });
    scored.sort((a, b) => (b.match_score || 0) - (a.match_score || 0));

    const redacted = redactJobsForFreeTier(scored, isFree);

    return res.json({ jobs: redacted, total: redacted.length, categories_used: normalizedCats, effective_plan: isFree ? 'free' : (user?.subscription_plan || 'trial') });
  } catch (err) {
    console.error('Matches error:', err.message);
    return res.status(500).json({ message: 'Server error fetching matches' });
  }
});

// GET /api/jobs/saved — get saved jobs (auth required)
router.get('/saved', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    // Step 1: get saved job IDs and timestamps
    const { data: savedRows, error: savedErr } = await supabase
      .from('saved_jobs')
      .select('job_id, saved_at')
      .eq('user_id', userId)
      .order('saved_at', { ascending: false });

    if (savedErr) return res.status(500).json({ message: savedErr.message });
    if (!savedRows || savedRows.length === 0) return res.json({ jobs: [], total: 0 });

    const jobIds = savedRows.map(r => r.job_id);

    // Step 2: fetch full job details for those IDs
    const { data: jobData, error: jobErr } = await supabase
      .from('jobs')
      .select(JOB_COLUMNS)
      .in('id', jobIds);

    if (jobErr) return res.status(500).json({ message: jobErr.message });

    // Merge: preserve save order and attach saved_at timestamp
    const jobMap = {};
    (jobData || []).forEach(j => { jobMap[j.id] = j; });

    const jobs = savedRows
      .filter(r => jobMap[r.job_id])          // skip deleted jobs
      .map(r => ({
        ...jobMap[r.job_id],
        id:       r.job_id,
        job_id:   r.job_id,
        saved_at: r.saved_at,
      }));

    return res.json({ jobs, total: jobs.length });
  } catch (err) {
    return res.status(500).json({ message: 'Server error fetching saved jobs' });
  }
});

// POST /api/jobs/save/:jobId — save a job
router.post('/save/:jobId', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { jobId } = req.params;

    // Check not already saved
    const { data: existing } = await supabase
      .from('saved_jobs').select('id').eq('user_id', userId).eq('job_id', jobId).single();
    if (existing) return res.json({ success: true, message: 'Already saved' });

    const { error } = await supabase.from('saved_jobs').insert({ user_id: userId, job_id: jobId });
    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true, message: 'Job saved' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error saving job' });
  }
});

// DELETE /api/jobs/save/:jobId — unsave a job
router.delete('/save/:jobId', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { jobId } = req.params;
    const { error } = await supabase
      .from('saved_jobs').delete().eq('user_id', userId).eq('job_id', jobId);
    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true, message: 'Job unsaved' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error unsaving job' });
  }
});

// GET /api/jobs/search — legacy JSearch
router.get('/search', protect, searchJobs);

// GET /api/jobs/:id — single job (must be LAST)
router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('jobs').select('*').eq('id', req.params.id).single();
    if (error || !data) return res.status(404).json({ message: 'Job not found' });

    const effectivePlan = await getRequesterEffectivePlan(req, supabase);
    const [job] = redactJobsForFreeTier([data], effectivePlan === 'free');

    return res.json({ job, effective_plan: effectivePlan });
  } catch (err) {
    return res.status(500).json({ message: 'Server error' });
  }
});

module.exports = router;