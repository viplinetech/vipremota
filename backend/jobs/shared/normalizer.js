'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared Normalizer
// Converts raw job data from any source into the standard VipRemota job shape.
// Used by every fetcher — guarantees consistent DB inserts.
// ─────────────────────────────────────────────────────────────────────────────

// ── HTML CLEANER ──────────────────────────────────────────────────────────────
const cleanHtml = (raw = '') => {
  if (!raw || !raw.trim()) return '';
  let text = raw;
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, inner) =>
    '\n\n' + inner.replace(/<[^>]+>/g, '').trim().toUpperCase() + '\n'
  );
  text = text.replace(/<\/p>/gi, '\n\n').replace(/<p[^>]*>/gi, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, c) =>
    '\n  • ' + c.replace(/<[^>]+>/g, '').trim()
  );
  text = text.replace(/<[^>]+>/g, '');
  text = text
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;|&#160;/gi, ' ').replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—').replace(/&bull;|&#8226;/gi, '•')
    .replace(/&#[0-9]+;/g, ' ').replace(/&[a-z]{2,12};/gi, ' ');
  text = text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
 
  return text;
};

// ── DESCRIPTION FORMATTER ─────────────────────────────────────────────────────
// Automatically bolds section headers in job descriptions.
// Detects common patterns like "About the Role:", "Requirements:", etc.
// and wraps them in **bold** markers for frontend rendering.
const formatDescription = (text = '') => {
  if (!text) return '';

  // Common section header patterns in job descriptions
  const SECTION_HEADERS = [
    // With colon
    /^(about\s+(the\s+)?(role|company|us|position|team|job)|responsibilities|key\s+responsibilities|your\s+responsibilities|what\s+you.ll\s+do|what\s+you\s+will\s+do|duties|core\s+duties|day.to.day|role\s+overview|position\s+overview|job\s+overview|job\s+summary|summary|overview|the\s+role|the\s+position|the\s+opportunity)\s*[:\-–]?$/i,
    /^(requirements|qualifications|what\s+we.re\s+looking\s+for|what\s+you.ll\s+need|what\s+you\s+need|must\s+have|nice\s+to\s+have|skills?\s+required|required\s+skills?|experience\s+required|education|background)\s*[:\-–]?$/i,
    /^(benefits?|perks?|what\s+we\s+offer|what.s\s+in\s+it\s+for\s+you|compensation|salary|pay|remuneration|why\s+(join\s+us|us|work\s+with\s+us)|we\s+offer|we\s+provide)\s*[:\-–]?$/i,
    /^(about\s+the\s+role|the\s+team|our\s+team|the\s+company|our\s+company|company\s+overview|who\s+we\s+are|our\s+mission|mission|vision|values)\s*[:\-–]?$/i,
    /^(how\s+to\s+apply|application\s+process|next\s+steps?|interview\s+process|hiring\s+process|selection\s+process)\s*[:\-–]?$/i,
    /^(location|work\s+setup|work\s+arrangement|remote\s+work|schedule|working\s+hours|hours)\s*[:\-–]?$/i,
    /^(tech\s+stack|tools?|technologies|stack|languages?|frameworks?|platforms?)\s*[:\-–]?$/i,
    /^(responsibilities\s+include|key\s+duties|primary\s+duties|main\s+responsibilities|essential\s+functions?)\s*[:\-–]?$/i,
    // ALL CAPS headers (common in job postings)
    /^[A-Z][A-Z\s&\/\-]{4,}[A-Z]$/,
  ];

  const lines = text.split('\n');
  const formatted = lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    // Already bolded — skip
    if (trimmed.startsWith('**') && trimmed.endsWith('**')) return line;

    // Check if this line matches a section header pattern
    const isHeader = SECTION_HEADERS.some(pattern => pattern.test(trimmed));

    // Also bold lines that end with colon and are short (likely headers)
    const isShortColon = trimmed.endsWith(':') && trimmed.length < 60 && !trimmed.startsWith('•') && !trimmed.startsWith('-');

    // Also bold ALL CAPS lines that are short
    const isAllCaps = /^[A-Z][A-Z\s&\/\-:]{3,}$/.test(trimmed) && trimmed.length < 60;

    if (isHeader || isShortColon || isAllCaps) {
      // Remove trailing colon before bolding, add it back after
      const clean = trimmed.replace(/[:\-–]+$/, '').trim();
      return line.replace(trimmed, `**${clean}**`);
    }

    return line;
  });

  return formatted.join('\n');
};


// ── CATEGORY DETECTOR ─────────────────────────────────────────────────────────
const CATS = [
  {
    c: 'Tech & Development',
    t: ['developer','engineer','programmer','devops','sre','architect','backend',
        'frontend','fullstack','full stack','mobile','ios','android','qa engineer',
        'software','tech lead','site reliability','data engineer','cto'],
    d: ['react','vue','angular','javascript','typescript','python','node.js','aws',
        'gcp','azure','kubernetes','docker','java','golang','rust','php','laravel',
        'rails','ruby','swift','kotlin','flutter','blockchain','solidity','web3',
        'api','postgres','mysql','mongodb','redis','graphql','terraform'],
  },
  {
    c: 'Design & Creative',
    t: ['designer','ux','ui','graphic','creative','brand','visual','art director',
        'motion','illustrator','product designer','web designer'],
    d: ['figma','sketch','adobe','illustrator','photoshop','after effects','ui design',
        'ux research','wireframe','prototype','brand identity','typography',
        'animation','design system'],
  },
  {
    c: 'Marketing & Growth',
    t: ['marketing','growth','seo','sem','ppc','demand generation',
        'performance marketing','cmo','brand manager','social media manager',
        'digital marketing','email marketing','affiliate'],
    d: ['google ads','facebook ads','seo','search engine','a/b test',
        'conversion rate','funnel','marketing automation','hubspot','klaviyo',
        'mailchimp','campaign','content strategy','google analytics'],
  },
  {
    c: 'Writing & Content',
    t: ['writer','content','copywriter','editor','journalist','blogger',
        'ghostwriter','technical writer','documentation','translator'],
    d: ['writing samples','editorial','copy','long-form','blog post','article',
        'proofreading','seo writing','content calendar','ghostwriting',
        'translation','localization','documentation'],
  },
  {
    c: 'Customer Support',
    t: ['support','customer service','customer success','helpdesk','cx',
        'client success','support engineer','technical support','success manager'],
    d: ['zendesk','intercom','freshdesk','help scout','gorgias','live chat',
        'tickets','churn','retention','nps','csat','troubleshoot',
        'onboarding calls','support queue'],
  },
  {
    c: 'Sales & Business Dev',
    t: ['sales','account executive','account manager','sdr','bdr',
        'business development','revenue','vp of sales','sales manager',
        'sales rep','partnership','inside sales','outbound'],
    d: ['quota','pipeline','crm','salesforce','outbound','cold email',
        'prospecting','lead generation','deal closing','commission',
        'b2b','saas sales','enterprise sales','discovery call','demo'],
  },
  {
    // Kept deliberately narrow after Product, Project & Program Management,
    // and Virtual & Executive Assistant were split out below - those three
    // used to be lumped in here (along with a bare 'coordinator' keyword
    // that matched ANY "X Coordinator" title regardless of domain, e.g.
    // "Marketing Coordinator"), which is exactly why a Nigerian job seeker
    // looking specifically for Executive Assistant or Project Management
    // work had no dedicated category to filter by - see file header context.
    c: 'Business & Operations',
    t: ['operations','ops','chief of staff','strategy','bizops','revops',
        'operations manager','operations analyst','operations coordinator'],
    d: ['process improvement','sop','workflow','stakeholder','cross-functional',
        'vendor management','logistics'],
  },
  {
    // Split out from Business & Operations - confirmed (admin, 2026-09) as
    // one of the most-applied-to remote job categories among Nigerian
    // jobseekers, previously had no dedicated home of its own.
    c: 'Virtual & Executive Assistant',
    t: ['executive assistant','virtual assistant','personal assistant',
        'administrative assistant','admin assistant','office manager',
        'scheduling assistant', 'ea to ceo', 'ea to founder'],
    d: ['calendar management','travel booking','inbox management',
        'scheduling meetings','expense reports','administrative support',
        'diary management','email management','gatekeeping'],
  },
  {
    // Split out from Business & Operations - same reasoning as Virtual &
    // Executive Assistant above. Kept separate from Product (project/program
    // delivery roles vs. product-strategy roles are different job searches).
    c: 'Project & Program Management',
    t: ['project manager','program manager','project coordinator',
        'project lead','delivery manager','scrum master','pmo',
        'technical project manager','project management office'],
    d: ['gantt','sprint planning','project plan','risk management','pmp',
        'prince2','project delivery','project timeline','agile','kanban',
        'jira','asana','monday.com'],
  },
  {
    // Was already a selectable category (job_categories_json, JOB_CATEGORIES
    // admin default) but had NO detection bucket here at all - every fetched
    // job's title/description was checked against every OTHER category, but
    // never matched to Product, so it silently never got auto-tagged.
    c: 'Product',
    t: ['product manager','product owner','head of product','vp of product',
        'product lead','associate product manager','group product manager',
        'director of product'],
    d: ['product roadmap','user stories','product-market fit','product strategy',
        'feature prioritization','product discovery','product-led growth',
        'backlog grooming','go-to-market'],
  },
  {
    c: 'Data & Analytics',
    t: ['data','analyst','analytics','data scientist','data engineer','bi analyst',
        'machine learning','ml engineer','ai','nlp','research scientist'],
    d: ['sql','python','tableau','power bi','looker','dbt','airflow','spark',
        'pandas','tensorflow','pytorch','bigquery','snowflake','etl',
        'data pipeline','statistics','dashboard','data warehouse'],
  },
  {
    c: 'Finance & Accounting',
    t: ['finance','accounting','bookkeeper','controller','cfo','treasurer',
        'payroll','tax','auditor','financial analyst','fp&a'],
    d: ['quickbooks','xero','netsuite','reconciliation','gaap','ifrs',
        'financial statements','balance sheet','p&l','cash flow','budgeting',
        'forecasting','tax returns','payroll processing'],
  },
  {
    c: 'HR & Recruiting',
    t: ['hr','human resources','recruiter','talent','people ops','hrbp',
        'people partner','compensation','benefits'],
    d: ['ats','greenhouse','lever','workday','bamboohr','hris','interviews',
        'candidates','onboarding','performance review','employee engagement',
        'culture','diversity','headcount'],
  },
  {
    c: 'Education & Training',
    t: ['teacher','tutor','instructor','educator','trainer','coach','professor',
        'curriculum','edtech','learning','facilitator'],
    d: ['lesson plan','curriculum design','lms','elearning','course creation',
        'student','teaching','pedagogy','assessment','certification',
        'coaching session','workshop','instructional design'],
  },
];

// Word-boundary match, not plain substring - a single-word keyword like 'ea'
// or 'hr' would otherwise match inside unrelated words (substring matching
// was already the cause of one real bug here: a bare 'coordinator' keyword
// pulling every "X Coordinator" title into Business & Operations regardless
// of domain - see the Sept 2026 category-taxonomy fix). Multi-word phrases
// still match as a whole phrase with boundaries at each end.
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const keywordRegexCache = new Map();
const keywordMatches = (text, keyword) => {
  let re = keywordRegexCache.get(keyword);
  if (!re) { re = new RegExp(`\\b${escapeRegExp(keyword)}\\b`, 'i'); keywordRegexCache.set(keyword, re); }
  return re.test(text);
};

// Returns every category's score, sorted highest first - not just the
// winner - so a caller can tell a clear-cut match from a genuinely close
// call (see jobs/shared/categorizer.js, which escalates close calls to an
// AI classification pass instead of guessing).
const scoreCategories = (title = '', desc = '') => {
  const tl = (title || '').toLowerCase();
  const dl = cleanHtml(desc || '').toLowerCase();
  const scores = CATS.map(({ c, t, d }) => ({
    c,
    score: t.filter(k => keywordMatches(tl, k)).length * 3 +
           Math.min(d.filter(k => keywordMatches(dl, k)).length, 5),
  }));
  scores.sort((a, b) => b.score - a.score);
  return scores;
};

const detectCategory = (title = '', desc = '') => {
  const scores = scoreCategories(title, desc);
  return scores[0].score === 0 ? 'Business & Operations' : scores[0].c;
};

// ── GEO POSITIVE LIST (shared — used by geoEngine + finalizeJob) ──────────────
const GEO_POSITIVE = [
  'anywhere',
  'worldwide','world wide','work from anywhere','work from any country',
  'anywhere in the world','from anywhere','remote anywhere','any country',
  'open to all countries','all countries welcome','all countries',
  'open worldwide','globally','global remote','global team',
  'no location restriction','no location requirement','location independent',
  'location agnostic','country agnostic','location flexible','location-independent',
  'candidates from any country','open to candidates worldwide',
  'globally distributed','distributed team','fully distributed','async-first',
  'international candidates','international applicants','open internationally',
  'africa','africa friendly','africa-friendly','african candidates',
  'nigeria','nigerian candidates','open to nigeria','nigeria friendly',
  'west africa','sub-saharan africa','sub saharan africa','east africa',
  'remote - worldwide','remote - global','remote (worldwide)',
  'remote (global)','remote (anywhere)','remote / worldwide',
  'remote — worldwide','remote — global','remote — anywhere',
  'hire globally','hiring globally','global hiring',
];

// ── STANDARD NORMALIZER ───────────────────────────────────────────────────────
// Every fetcher calls norm() to produce a consistent job object.
// source_key   → internal key e.g. 'himalayas'
// source_name  → human-readable e.g. 'Himalayas'
// source_url   → direct URL to this job on the original platform
// attribution  → ready-to-display string e.g. 'Originally posted on Himalayas'
// isCurated    → true for Tier 1/2 (skips full validation pipeline)

const norm = (raw, sourceKey, sourceName, isCurated = false) => {
  const title   = (raw.title || '').substring(0, 200).trim();
  const company = (raw.company || 'Unknown').substring(0, 200).trim();

  // Resolve country/location display
  const rawLoc  = (raw.location || '').trim();
  let country   = rawLoc || 'Worldwide';
  const locLow  = rawLoc.toLowerCase();
  if (locLow.includes('nigeria') || locLow.includes('africa')) {
    country = 'Africa Friendly';
  } else if (!rawLoc || rawLoc.toLowerCase() === 'remote' ||
             GEO_POSITIVE.some(k => locLow.includes(k))) {
    country = 'Worldwide';
  }

  // is_hot detection
  const isHot = Number(raw.salary_min) >= 4000 ||
    ['senior','lead','head of','director','principal','staff','vp ','chief']
      .some(k => title.toLowerCase().includes(k));

  // salary_display
  let salaryDisplay = raw.salary || raw.salary_range || '';
  if (!salaryDisplay && Number(raw.salary_min) > 0) {
    salaryDisplay = `$${Number(raw.salary_min).toLocaleString()}–$${Number(raw.salary_max).toLocaleString()}/mo`;
  }

  const sourceUrl = raw.source_url || raw.url || raw.apply_link || raw.link || '';

  return {
    title,
    company,
    description:     formatDescription(cleanHtml(raw.description || '')),
    apply_link:      raw.apply_link || raw.url || raw.link || '',
    employment_type: raw.type || raw.job_type || 'Full-time',
    salary_display:  salaryDisplay,
    salary_min:      Number(raw.salary_min) || 0,
    salary_max:      Number(raw.salary_max) || 0,
    salary_currency: raw.currency || 'USD',
    category:        raw.category || detectCategory(title, raw.description || ''),
    tags:            (Array.isArray(raw.tags) ? raw.tags : []).slice(0, 10),
    country,
    company_logo:    raw.logo || null,

    // Source attribution — displayed in UI as "Originally posted on Himalayas"
    source:          sourceKey,
    source_name:     sourceName,
    source_url:      sourceUrl,
    attribution:     `Originally posted on ${sourceName}`,

    // Flags
    is_verified:     false,
    is_hot:          isHot,
    is_curated:      isCurated,
    status:          'draft', // All jobs start as draft — admin must approve

    posted_date:     raw.date || new Date().toISOString(),
  };
};

// ── FINALIZE JOB (called just before DB insert) ───────────────────────────────
// Sets final status — 'draft' for approved jobs, 'needs_review' for low confidence
const finalizeJob = (job, status = 'draft') => {
  job.status = status;
  return job;
};

module.exports = { cleanHtml, detectCategory, scoreCategories, formatDescription, norm, finalizeJob, GEO_POSITIVE };