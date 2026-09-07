const axios  = require('axios');
const supabase = require('../config/db');
const { getSetting } = require('../utils/getSetting');
const { sanitizeSearch } = require('../utils/sanitizeSearch');

// ── Exact DB category names — must match what jobs table stores ───────────────
const DB_CATEGORIES = [
  'Tech & Development',
  'Design & Creative',
  'Marketing & Growth',
  'Writing & Content',
  'Customer Support',
  'Sales & Business Dev',
  'Data & Analytics',
  'Finance & Accounting',
  'HR & Recruiting',
  'Business & Operations',
  'Education & Training',
];

// ── Fuzzy map: handles any legacy stored value → exact DB category name ───────
// (covers users who onboarded before this fix)
const LEGACY_MAP = {
  'support':          'Customer Support',
  'customer support': 'Customer Support',
  'tech':             'Tech & Development',
  'development':      'Tech & Development',
  'design':           'Design & Creative',
  'creative':         'Design & Creative',
  'marketing':        'Marketing & Growth',
  'growth':           'Marketing & Growth',
  'writing':          'Writing & Content',
  'content':          'Writing & Content',
  'sales':            'Sales & Business Dev',
  'business dev':     'Sales & Business Dev',
  'data':             'Data & Analytics',
  'analytics':        'Data & Analytics',
  'finance':          'Finance & Accounting',
  'accounting':       'Finance & Accounting',
  'hr':               'HR & Recruiting',
  'recruiting':       'HR & Recruiting',
  'ops':              'Business & Operations',
  'operations':       'Business & Operations',
  'education':        'Education & Training',
  'training':         'Education & Training',
};

// Normalize a stored category value to the exact DB name
const normalizeCategory = (raw) => {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  // Already exact match (case-insensitive)
  const exact = DB_CATEGORIES.find(c => c.toLowerCase() === lower);
  if (exact) return exact;
  // Legacy short-id map
  if (LEGACY_MAP[lower]) return LEGACY_MAP[lower];
  // Partial match — if stored value is contained in a DB category or vice versa
  const partial = DB_CATEGORIES.find(c =>
    c.toLowerCase().includes(lower) || lower.includes(c.toLowerCase())
  );
  return partial || null;
};

// ── GET ALL JOBS (public) ─────────────────────────────────────────────────────
const getJobs = async (req, res) => {
  try {
    const {
      category, type, experience, search,
      limit = 500, offset = 0,
    } = req.query;

    let query = supabase
      .from('jobs')
      .select('*', { count: 'exact' })
      .eq('status', 'active')
      .order('posted_date', { ascending: false })
      .range(Number(offset), Number(offset) + Number(limit) - 1);

    if (category) query = query.eq('category', category);
    if (type)     query = query.ilike('employment_type', `%${type}%`);
    if (search) {
      const s = sanitizeSearch(search);
      if (s) query = query.or(
        `title.ilike.%${s}%,company.ilike.%${s}%,description.ilike.%${s}%`
      );
    }

    const { data, error, count } = await query;
    if (error) return res.status(500).json({ message: error.message });

    return res.json({ jobs: data || [], total: count || 0 });
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── GET SINGLE JOB ────────────────────────────────────────────────────────────
const getJobById = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('jobs')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error || !data) return res.status(404).json({ message: 'Job not found' });
    return res.json({ job: data });
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── GET MATCHED JOBS (auth required) ─────────────────────────────────────────
const getMatchedJobs = async (req, res) => {
  try {
    const userId = req.user.id;

    // Fetch user profile
    const { data: profile, error: profileErr } = await supabase
      .from('users')
      .select('job_categories, skills, experience_level, min_salary, max_salary')
      .eq('id', userId)
      .single();

    if (profileErr) {
      console.error('Profile fetch error:', profileErr.message);
    }

    // Normalize stored categories to exact DB names
    // Handles both new format (labels) and old format (ids like "support")
    const rawCategories = profile?.job_categories || [];
    const normalizedCategories = rawCategories
      .map(raw => normalizeCategory(raw))
      .filter(Boolean);

    // Remove duplicates (e.g. if user had both "support" and "Customer Support")
    const uniqueCategories = [...new Set(normalizedCategories)];

    console.log(
      `[Matches] User ${userId} | raw: ${JSON.stringify(rawCategories)} | normalized: ${JSON.stringify(uniqueCategories)}`
    );

    let query = supabase
      .from('jobs')
      .select(
        'id, title, company, company_logo, description, apply_link, source_url, ' +
        'employment_type, salary_display, salary_min, salary_max, salary_currency, ' +
        'category, tags, hashtags, country, location, location_type, ' +
        'is_verified, is_hot, is_remote, posted_date, ' +
        'is_curated, source, source_name, attribution, status'
      )
      .eq('status', 'active')
      .order('posted_date', { ascending: false })
      .limit(200);

    // Only filter by category if the user actually has categories set
    // If no categories, show ALL active jobs (better than showing nothing)
    if (uniqueCategories.length > 0) {
      query = query.in('category', uniqueCategories);
    }

    const { data: jobs, error: jobsErr } = await query;

    if (jobsErr) {
      console.error('Jobs fetch error:', jobsErr.message);
      return res.status(500).json({ message: jobsErr.message });
    }

    // Score jobs by skill overlap if user has skills set. This is a loose
    // CATEGORY/TAG relevance signal for sorting Job Matches - "how much of
    // what this job lists do you cover" - not the same thing as the CV
    // Builder's deep ATS keyword-density check against the full job
    // description text. The two are expected to disagree: a job can be a
    // reasonable category fit (worth showing here) while still being a
    // real stretch once scored against every word of its full description.
    const userSkills = (profile?.skills || []).map(s => s.toLowerCase());
    const scored = (jobs || []).map(job => {
      const jobTags = (job.tags || []).map(t => t.toLowerCase());
      const overlap = userSkills.filter(s => jobTags.includes(s)).length;
      return { ...job, match_score: overlap > 0 ? Math.min(98, Math.max(15, Math.round((overlap / Math.max(jobTags.length, 1)) * 100))) : null };
    });

    // Sort: skill-matched jobs first, then by date
    scored.sort((a, b) => {
      if (a.match_score && !b.match_score) return -1;
      if (!a.match_score && b.match_score) return 1;
      return 0;
    });

    return res.json({
      jobs: scored,
      total: scored.length,
      categories_used: uniqueCategories,
      raw_categories: rawCategories,
    });

  } catch (err) {
    console.error('getMatchedJobs error:', err.message);
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── GET SAVED JOBS (auth required) ───────────────────────────────────────────
const getSavedJobs = async (req, res) => {
  try {
    const userId = req.user.id;

    const { data, error } = await supabase
      .from('saved_jobs')
      .select(
        'job_id, created_at, ' +
        'jobs(id, title, company, company_logo, description, apply_link, source_url, ' +
        'employment_type, salary_display, salary_min, salary_max, salary_currency, ' +
        'category, tags, hashtags, country, location, location_type, ' +
        'is_verified, is_hot, is_remote, posted_date, ' +
        'is_curated, source, source_name, attribution)'
      )
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ message: error.message });

    // Flatten: return the job objects with saved timestamp
    const jobs = (data || []).map(row => ({
      ...row.jobs,
      saved_at: row.created_at,
    }));

    return res.json({ jobs, total: jobs.length });
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── SAVE JOB (auth required) ──────────────────────────────────────────────────
const saveJob = async (req, res) => {
  try {
    const userId = req.user.id;
    const { jobId } = req.params;

    // Check not already saved
    const { data: existing } = await supabase
      .from('saved_jobs')
      .select('id')
      .eq('user_id', userId)
      .eq('job_id', jobId)
      .single();

    if (existing) return res.json({ success: true, message: 'Already saved' });

    const { error } = await supabase
      .from('saved_jobs')
      .insert({ user_id: userId, job_id: jobId });

    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true, message: 'Job saved' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── UNSAVE JOB (auth required) ────────────────────────────────────────────────
const unsaveJob = async (req, res) => {
  try {
    const userId = req.user.id;
    const { jobId } = req.params;

    const { error } = await supabase
      .from('saved_jobs')
      .delete()
      .eq('user_id', userId)
      .eq('job_id', jobId);

    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true, message: 'Job removed from saved' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error', error: err.message });
  }
};

// ── LEGACY: JSearch manual search ────────────────────────────────────────────
const searchJobs = async (req, res) => {
  try {
    const { niche } = req.query;
    if (!niche) return res.status(400).json({ message: 'Please provide a job niche' });

    const rapidApiKey = await getSetting('rapidapi_key', process.env.RAPIDAPI_KEY || process.env.JSEARCH_API_KEY);
    const rapidApiHost = await getSetting('rapidapi_host', 'jsearch.p.rapidapi.com');

    const response = await axios.get('https://jsearch.p.rapidapi.com/search', {
      params: {
        query: `${niche} remote worldwide`,
        page: '1', num_pages: '1', remote_jobs_only: 'true',
      },
      headers: {
        'x-rapidapi-key':  rapidApiKey,
        'x-rapidapi-host': rapidApiHost,
      },
    });

    const jobs = (response.data.data || []).map(job => ({
      title:           job.job_title,
      company:         job.employer_name,
      description:     job.job_description,
      salary_min:      job.job_min_salary,
      salary_max:      job.job_max_salary,
      salary_currency: job.job_salary_currency,
      employment_type: job.job_employment_type,
      apply_link:      job.job_apply_link,
      posted_date:     job.job_posted_at_datetime_utc,
      status:          'draft',
    }));

    return res.json({ message: 'Jobs found', total: jobs.length, jobs });
  } catch (err) {
    return res.status(500).json({ message: 'Error searching jobs', error: err.message });
  }
};

// ── Shared matching core, used by both getMatchedJobs (HTTP) and the ──────────
// job-alert / weekly-digest cron (email). Kept identical to getMatchedJobs's
// logic so what a user sees in-app is exactly what they get emailed.
const matchJobsForUser = async (userId, { sincePostedDate, limit = 10 } = {}) => {
  const { data: profile } = await supabase
    .from('users')
    .select('job_categories, skills')
    .eq('id', userId)
    .single();

  const uniqueCategories = [...new Set((profile?.job_categories || []).map(normalizeCategory).filter(Boolean))];

  let query = supabase
    .from('jobs')
    .select('id, title, company, employment_type, salary_display, category, tags, location, is_remote, posted_date, apply_link, source_url')
    .eq('status', 'active')
    .order('posted_date', { ascending: false })
    .limit(200);

  if (uniqueCategories.length > 0) query = query.in('category', uniqueCategories);
  if (sincePostedDate) query = query.gte('posted_date', sincePostedDate);

  const { data: jobs } = await query;

  const userSkills = (profile?.skills || []).map(s => s.toLowerCase());
  const scored = (jobs || []).map(job => {
    const jobTags = (job.tags || []).map(t => t.toLowerCase());
    const overlap = userSkills.filter(s => jobTags.includes(s)).length;
    return { ...job, match_score: overlap > 0 ? Math.min(98, Math.max(15, Math.round((overlap / Math.max(jobTags.length, 1)) * 100))) : null };
  });

  scored.sort((a, b) => {
    if (a.match_score && !b.match_score) return -1;
    if (!a.match_score && b.match_score) return 1;
    return new Date(b.posted_date) - new Date(a.posted_date);
  });

  return scored.slice(0, limit);
};

module.exports = {
  getJobs,
  getJobById,
  getMatchedJobs,
  getSavedJobs,
  saveJob,
  unsaveJob,
  searchJobs,
  matchJobsForUser,
};