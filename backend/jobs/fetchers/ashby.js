'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Ashby ATS Fetcher
//
// Source:  https://api.ashbyhq.com/posting-api/job-board/{boardName}
// Type:    Tier 1 — Curated ATS (no auth required, public API)
//
// STRATEGY (mirrors jobs/fetchers/greenhouse.js exactly):
//   Ashby has no global search endpoint - you must know each company's
//   board name. We maintain a curated list of companies known to use Ashby,
//   each verified live (this session) to have a real, reachable board with
//   active postings. For each company we:
//     1. Fetch every job from api.ashbyhq.com/posting-api/job-board/{token}
//     2. Filter client-side for location containing "global"/"worldwide" -
//        verified live: Ashby's own bare "Remote" tag is NOT reliably
//        worldwide (sampled live - a job tagged plain "Remote" had
//        addressCountry: "United States", i.e. US-only despite the label).
//        Only an explicit "Remote, Global" (or similar) is trustworthy,
//        same strict-signal-only rule Greenhouse already uses here.
//     3. Apply the same title-level geo check as Greenhouse (Tier 1 bypass -
//        no full geo engine)
//     4. Normalize and return
//
// WHY AUTO-PUBLISH INSTEAD OF THE LEADS QUEUE:
//   Unlike remote.com/Japan Dev/OpenTrain (leads-only - each of those hides
//   the real apply destination behind client-side JS or a tracking
//   redirect), Ashby's own job page IS the employer's real, chosen
//   application form - verified when Publish support was first added for
//   jobs.ashbyhq.com leads. Nothing here needs a human to click through and
//   confirm a destination, so a job passing every criterion below is
//   inserted straight into `jobs`, same as Greenhouse.
//
// EXPIRY BY SOURCE-COMPARISON (mirrors Greenhouse):
//   Every run's fresh fetch is compared against every 'ashby' job currently
//   active/draft in the DB. Anything no longer present on the source board
//   has been filled/closed by the company and is marked expired. The
//   already-scheduled automatic cleanup (deduplicator.js
//   deleteUnappliedExpiredJobs, runs at the end of every fetch cycle) then
//   hard-deletes anything that's sat expired with zero saves/applications -
//   no separate deletion logic needed here.
// ─────────────────────────────────────────────────────────────────────────────

const axios = require('axios');
const { norm } = require('../shared/normalizer');
const { scamEngine, languageEngine } = require('../shared/validators');
const supabase = require('../../config/db');

const SOURCE_KEY = 'ashby';
const API_BASE   = 'https://api.ashbyhq.com/posting-api/job-board';
const TIMEOUT    = 15000;
const DELAY_MS   = 200;

const sleep = ms => new Promise(r => setTimeout(r, ms));

const HEADERS = {
  'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)',
  'Accept':     'application/json',
};

// ── WORLDWIDE LOCATION SIGNALS ────────────────────────────────────────────────
// Strict signal only, same reasoning as Greenhouse's WORLDWIDE_LOCATIONS -
// "Remote" alone is NOT trustworthy on Ashby (verified live, see file header).
const WORLDWIDE_LOCATIONS = ['global', 'worldwide'];

const isWorldwideLocation = (location = '') => {
  const loc = location.toLowerCase().trim();
  if (!loc) return false;
  return WORLDWIDE_LOCATIONS.some(w => loc.includes(w));
};

// ── TITLE GEO CHECK (identical list to greenhouse.js, kept in sync) ──────────
const TITLE_GEO_REJECT = [
  'ukraine','poland','france','germany','japan','india','brazil','mexico',
  'spain','italy','netherlands','sweden','norway','denmark','finland',
  'israel','singapore','australia','canada','egypt','south africa',
  'kenya','ghana','turkey','russia','china','korea','taiwan','hong kong',
  'new zealand','united states','united kingdom','great britain',
  'new york','los angeles','san francisco','chicago','seattle','boston',
  'dallas','houston','atlanta','miami','denver','austin','phoenix',
  'nashville','bay area','silicon valley','washington dc','washington d.c.',
  'london','berlin','paris','amsterdam','toronto','sydney','dubai','tokyo',
  'emea','latam','apac','dach','nordics','benelux','mena',
  'north america only','latin america only','europe only','us only','uk only',
];

const TERRITORY_PATTERNS = [
  /territory\s+account/i,
  /named\s+account\s+executive/i,
  /regional\s+(sales|manager|director|vp)/i,
  /country\s+manager/i,
  /area\s+manager/i,
  /district\s+manager/i,
  /field\s+(sales|rep|engineer)/i,
  /remote\s+(from|in|within)\s+(eu|europe|uk|us|usa|canada|australia)/i,
  /\b(eu|europe|uk|us)\s+only\b/i,
];

const titlePassesGeoFilter = (title = '') => {
  const ttl = title.toLowerCase();
  for (const geo of TITLE_GEO_REJECT) if (ttl.includes(geo)) return false;
  for (const pattern of TERRITORY_PATTERNS) if (pattern.test(title)) return false;
  return true;
};

// ── CURATED COMPANY LIST ──────────────────────────────────────────────────────
// Every token below was verified live this session: a real, reachable Ashby
// board with active postings (api.ashbyhq.com/posting-api/job-board/{token}
// returned 200 with a non-empty jobs array). Add more here as discovered -
// an invalid/renamed token just gets silently skipped (see fetchCompany).
const COMPANIES = [
  { name: 'OpenAI',        token: 'openai'       },
  { name: 'Linear',        token: 'linear'       },
  { name: 'Ramp',          token: 'ramp'         },
  { name: 'Notion',        token: 'notion'       },
  { name: 'Runway',        token: 'runway'       },
  { name: 'Substack',      token: 'substack'     },
  { name: 'Replit',        token: 'replit'       },
  { name: 'Watershed',     token: 'watershed'    },
  { name: 'ClickHouse',    token: 'clickhouse'   },
  { name: 'Temporal',      token: 'temporal'     },
  { name: 'Warp',          token: 'warp'         },
  { name: 'Cursor',        token: 'cursor'       },
  { name: 'Lambda',        token: 'lambda'       },
  { name: 'Deepgram',      token: 'deepgram'     },
  { name: 'ElevenLabs',    token: 'elevenlabs'   },
  { name: 'Writer',        token: 'writer'       },
  { name: 'Harvey',        token: 'harvey'       },
  { name: 'Sierra',        token: 'sierra'       },
  { name: 'Decagon',       token: 'decagon'      },
  { name: 'Attio',         token: 'attio'        },
  { name: 'Vanta',         token: 'vanta'        },
  { name: 'Drata',         token: 'drata'        },
  { name: 'Secureframe',   token: 'secureframe'  },
  { name: 'Oso',           token: 'oso'          },
  { name: 'Render',        token: 'render'       },
  { name: 'Neon',          token: 'neon'         },
  { name: 'Supabase',      token: 'supabase'     },
  { name: 'Clerk',         token: 'clerk'        },
  { name: 'WorkOS',        token: 'workos'       },
  { name: 'Stytch',        token: 'stytch'       },
  // Batch added and verified live (this session) via a direct call to each
  // token's posting-api endpoint, confirming a real, non-empty board -
  // same verification standard as the list above.
  { name: 'Pinecone',      token: 'pinecone'     },
  { name: 'Weaviate',      token: 'weaviate'     },
  { name: 'LangChain',     token: 'langchain'    },
  { name: 'Browserbase',   token: 'browserbase'  },
  { name: 'Airbyte',       token: 'airbyte'      },
  { name: 'Hightouch',     token: 'hightouch'    },
  { name: 'n8n',           token: 'n8n'          },
  { name: 'Bubble',        token: 'bubble'       },
  { name: 'Buffer',        token: 'buffer'       },
  { name: 'Help Scout',    token: 'helpscout'    },
  { name: 'Gorgias',       token: 'gorgias'      },
  { name: 'Close',         token: 'close'        },
  { name: 'FullStory',     token: 'fullstory'    },
  { name: 'Mux',           token: 'mux'          },
  { name: 'Vultr',         token: 'vultr'        },
  { name: 'Pika',          token: 'pika'         },
  { name: 'Synthesia',     token: 'synthesia'    },
  { name: 'tldraw',        token: 'tldraw'       },
  { name: 'ClickUp',       token: 'clickup'      },
  { name: 'Float',         token: 'float'        },
  { name: 'Expensify',     token: 'expensify'    },
  { name: 'Dave',          token: 'dave'         },
  // Batch 3 added and verified live
  { name: 'Baseten',       token: 'baseten'      },
  { name: 'Modal',         token: 'modal'        },
  { name: 'Anyscale',      token: 'anyscale'     },
  { name: 'Langfuse',      token: 'langfuse'     },
  { name: 'Prefect',       token: 'prefect'      },
  { name: 'Materialize',   token: 'materialize'  },
  { name: 'Confluent',     token: 'confluent'    },
  { name: 'Snowflake',     token: 'snowflake'    },
  { name: 'Railway',       token: 'railway'      },
  { name: 'Inngest',       token: 'inngest'      },
  { name: 'Snyk',          token: 'snyk'         },
  { name: 'Semgrep',       token: 'semgrep'      },
  { name: '1Password',     token: '1password'    },
  { name: 'Plaid',         token: 'plaid'        },
  { name: 'Miro',          token: 'miro'         },
  { name: 'Sentry',        token: 'sentry'       },
  // Batch 4 added and verified live — consumer/marketplace employers, tend to run larger distributed CS/support teams
  { name: 'Thumbtack',     token: 'thumbtack'    },
  { name: 'Poshmark',      token: 'poshmark'     },
  { name: 'Zapier',        token: 'zapier'       },
  { name: 'Recharge',      token: 'recharge'     },
  { name: 'Kustomer',      token: 'kustomer'     },
];

// ── SALARY EXTRACTOR (same shape as leadExtractors.js extractFromAshby) ──────
const extractSalary = (job) => {
  const salaryText = job.compensation?.compensationTierSummary || job.compensation?.summaryComponents?.[0]?.summary || '';
  const rangeMatch = salaryText.match(/\$(\d[\d,.]*)\s*[kK]?\s*[-–—]\s*\$?(\d[\d,.]*)\s*[kK]?/);
  if (!rangeMatch) return { salary_display: '', salary_min: 0, salary_max: 0 };
  const parseVal = s => {
    const n = parseFloat(s.replace(/,/g, ''));
    return n < 1000 ? n * 1000 : n;
  };
  const min = parseVal(rangeMatch[1]);
  const max = parseVal(rangeMatch[2]);
  const toMonthly = n => Math.round(n / 12);
  return {
    salary_display: `$${min.toLocaleString()}–$${max.toLocaleString()}/yr`,
    salary_min: toMonthly(min),
    salary_max: toMonthly(max),
  };
};

const EMPLOYMENT_TYPE_MAP = {
  FullTime: 'Full-time', PartTime: 'Part-time',
  Contract: 'Contract', Temporary: 'Contract', Intern: 'Full-time',
};

// ── FETCH SINGLE COMPANY ──────────────────────────────────────────────────────
const fetchCompany = async (company) => {
  try {
    const url = `${API_BASE}/${company.token}?includeCompensation=true`;
    const res  = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const jobs = res.data?.jobs || [];
    const worldwide = jobs.filter(job => isWorldwideLocation(job.location || ''));
    return { company: company.name, token: company.token, jobs: worldwide, total: jobs.length };
  } catch (e) {
    if (e.response?.status === 404) {
      return { company: company.name, token: company.token, jobs: [], total: 0, skipped: true };
    }
    console.error(`  [AB] ❌ ${company.name}: ${e.message}`);
    return { company: company.name, token: company.token, jobs: [], total: 0, error: e.message };
  }
};

// ── NORMALIZE ASHBY JOB ───────────────────────────────────────────────────────
const normalizeJob = (raw, companyName) => {
  const salary = extractSalary(raw);
  const descText = (raw.descriptionHtml || raw.descriptionPlain || '');

  return norm({
    title:          raw.title,
    company:        companyName,
    description:    descText,
    apply_link:     raw.applyUrl || raw.jobUrl || '',
    source_url:     raw.jobUrl || '',
    type:           EMPLOYMENT_TYPE_MAP[raw.employmentType] || 'Full-time',
    salary_display: salary.salary_display,
    salary_min:     salary.salary_min,
    salary_max:     salary.salary_max,
    currency:       'USD',
    category:       '',
    tags:           [],
    location:       raw.location || 'Worldwide',
    logo:           null,
    date:           raw.publishedAt || new Date().toISOString(),
  }, SOURCE_KEY, `Ashby (${companyName})`, true); // isCurated = true → Tier 1
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchAshby = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 ASHBY FETCHER');
  console.log(`   Checking ${COMPANIES.length} companies for "Global"/"Worldwide" jobs...`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    companies: COMPANIES.length, companiesActive: 0, companiesSkipped: 0,
    rawWorldwide: 0, preFilterFailed: 0, validationPassed: 0, validationFailed: 0,
  };

  const allNormalized = [];

  for (let i = 0; i < COMPANIES.length; i++) {
    const company = COMPANIES[i];
    const result  = await fetchCompany(company);

    if (result.skipped) {
      stats.companiesSkipped++;
    } else if (result.jobs.length > 0) {
      stats.companiesActive++;
      stats.rawWorldwide += result.jobs.length;
      console.log(`  [AB] ✅ ${company.name}: ${result.jobs.length} worldwide jobs (of ${result.total} total)`);

      for (const job of result.jobs) {
        if (!titlePassesGeoFilter(job.title || '')) { stats.preFilterFailed++; continue; }
        if (!job.jobUrl) { stats.preFilterFailed++; continue; }

        const descText = (job.descriptionHtml || job.descriptionPlain || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!descText || descText.length < 150) {
          stats.preFilterFailed++;
          console.log(`  [AB] ⚠️  No description: "${job.title}" @ ${company.name}`);
          continue;
        }

        const descLow = descText.toLowerCase();
        const FORM_SIGNALS = [
          'first name', 'last name', 'resume/cv', 'cover letter',
          'linkedin profile', 'voluntary self-identification',
          'equal employment opportunity', 'form cc-305',
          'submit application', 'attach', 'enter manually',
          'required field', 'indicates a required field',
        ];
        const formHits = FORM_SIGNALS.filter(s => descLow.includes(s)).length;
        if (formHits >= 3) {
          stats.preFilterFailed++;
          console.log(`  [AB] ⚠️  Application form only: "${job.title}" @ ${company.name}`);
          continue;
        }

        const titleLow = (job.title || '').toLowerCase().trim();
        if (descText.toLowerCase().trim() === titleLow || descText.length < titleLow.length + 50) {
          stats.preFilterFailed++;
          console.log(`  [AB] ⚠️  Description is just title: "${job.title}" @ ${company.name}`);
          continue;
        }

        const normalized = normalizeJob(job, company.name);
        if (normalized.title && normalized.company) allNormalized.push(normalized);
      }
    }

    if (i < COMPANIES.length - 1) await sleep(DELAY_MS);
  }

  // Tier 1 - skip full validation pipeline (curated companies), just scam + language
  const validated = [];
  for (const job of allNormalized) {
    const scam = scamEngine(job.title, job.description);
    if (!scam.pass) { stats.validationFailed++; continue; }
    const lang = languageEngine(job.title, job.description);
    if (!lang.pass) { stats.validationFailed++; continue; }
    job.status = 'active';
    validated.push(job);
    stats.validationPassed++;
  }

  // ── EXPIRE FILLED/CLOSED JOBS (source-comparison, same as Greenhouse) ────────
  let expiredCount = 0;
  try {
    const freshUrls = new Set(allNormalized.map(j => (j.source_url || '').toLowerCase().trim()).filter(Boolean));
    console.log(`  [AB] 🔍 Checking expiry: ${freshUrls.size} fresh URLs vs DB jobs...`);

    const { data: dbJobs, error: dbErr } = await supabase
      .from('jobs')
      .select('id, title, company, source_url')
      .eq('source', 'ashby')
      .in('status', ['active', 'draft']);

    if (!dbErr && dbJobs && dbJobs.length > 0) {
      console.log(`  [AB] 🔍 Found ${dbJobs.length} active Ashby jobs in DB to check`);
      const toExpire = dbJobs.filter(j => j.source_url && !freshUrls.has(j.source_url.toLowerCase().trim()));

      if (toExpire.length > 0) {
        const expireIds = toExpire.map(j => j.id);
        const { error: expErr } = await supabase.from('jobs').update({ status: 'expired' }).in('id', expireIds);
        if (!expErr) {
          expiredCount = toExpire.length;
          console.log(`  [AB] 🗑️  Expired ${expiredCount} filled/closed jobs:`);
          toExpire.forEach(j => console.log(`         - ${j.title} @ ${j.company}`));
        }
      } else {
        console.log(`  [AB] ✅ No expired jobs found — all DB jobs still active on source`);
      }
    }
  } catch (expireErr) {
    console.error('  [AB] ⚠️  Expiry check failed:', expireErr.message);
  }

  console.log(`\n  [AB] ✅ ASHBY SUMMARY:`);
  console.log(`       Companies checked:   ${stats.companies}`);
  console.log(`       Companies with jobs: ${stats.companiesActive}`);
  console.log(`       Companies skipped:   ${stats.companiesSkipped} (no board / 404)`);
  console.log(`       Raw worldwide jobs:  ${stats.rawWorldwide}`);
  console.log(`       Pre-filter fail:     ${stats.preFilterFailed}`);
  console.log(`       Validation pass:     ${stats.validationPassed} (→ active)`);
  console.log(`       Validation fail:     ${stats.validationFailed} (→ discarded)`);
  console.log(`       Jobs expired:        ${expiredCount} (filled/closed on source)`);
  console.log(`       Ready for dedup:     ${validated.length}`);

  return validated;
};

module.exports = { fetchAshby };
