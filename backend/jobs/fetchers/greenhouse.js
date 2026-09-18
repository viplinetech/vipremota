'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Greenhouse ATS Fetcher
//
// Source:  https://boards-api.greenhouse.io
// Type:    Tier 1 — Curated ATS (no auth required, public API)
// Docs:    https://developers.greenhouse.io/job-board.html
//
// STRATEGY:
//   Greenhouse has no global search endpoint — you must know each company's
//   board token. We maintain a curated list of companies known to hire
//   worldwide. For each company we:
//     1. Fetch all their jobs from boards-api.greenhouse.io/{token}/jobs
//     2. Filter client-side for location = "Global Anywhere" (exact string)
//        plus other worldwide signals
//     3. Apply title-level geo check (no full geo engine — Tier 1 bypass)
//     4. Normalize and return
//
// WHY "GLOBAL ANYWHERE" ONLY:
//   As seen in your screenshot, Greenhouse companies explicitly tag truly
//   worldwide roles as "Global Anywhere". This is a clean binary signal —
//   no guessing, no description scanning needed.
//
// ATTRIBUTION:
//   source_name = 'Greenhouse ({company})'
//   attribution = 'Originally posted on {company} via Greenhouse'
//   source_url  = direct link to the job on the company's Greenhouse board
//
// RATE LIMITING:
//   API is public, cached, not rate limited per Greenhouse docs.
//   We add a 200ms delay between companies to be polite.
// ─────────────────────────────────────────────────────────────────────────────

const axios    = require('axios');
const { norm }                = require('../shared/normalizer');
const { runDecisionPipeline } = require('../shared/validators');
const supabase                = require('../../config/db');

const SOURCE_KEY = 'greenhouse';
const API_BASE   = 'https://boards-api.greenhouse.io/v1/boards';
const TIMEOUT    = 15000;
const DELAY_MS   = 200;

const sleep = ms => new Promise(r => setTimeout(r, ms));

const HEADERS = {
  'User-Agent': 'VipRemota/1.0 (vipremota.com; remote jobs for African professionals)',
  'Accept':     'application/json',
};

// ── WORLDWIDE LOCATION SIGNALS ────────────────────────────────────────────────
// Greenhouse companies use various strings for truly worldwide roles.
// We accept any of these — "Global Anywhere" is the primary one.
// Strict worldwide signals only — must contain "global" or "worldwide"
// "Anywhere", "all locations", "international" are too vague and
// often mean continent-restricted (e.g. "Anywhere in Europe")
const WORLDWIDE_LOCATIONS = [
  'global anywhere',      // Greenhouse's exact tag for truly worldwide roles
  'global',               // e.g. "Global", "Global / Remote", "Global Remote"
  'worldwide',            // e.g. "Worldwide", "Remote Worldwide", "Remote - Worldwide"
];

const isWorldwideLocation = (location = '') => {
  const loc = location.toLowerCase().trim();
  if (!loc) return false; // blank = unknown, don't assume worldwide
  return WORLDWIDE_LOCATIONS.some(w => loc.includes(w));
};

// ── TITLE GEO CHECK ───────────────────────────────────────────────────────────
// Tier 1 ATS: only check the title, not full description geo scan
// Matches existing atsPreFilter logic in old jobFetcher.js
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
  for (const geo of TITLE_GEO_REJECT) {
    if (ttl.includes(geo)) return false;
  }
  for (const pattern of TERRITORY_PATTERNS) {
    if (pattern.test(title)) return false;
  }
  return true;
};

// ── CURATED COMPANY LIST ──────────────────────────────────────────────────────
// Companies confirmed to hire worldwide + use Greenhouse ATS.
// board_token = the slug used in boards-api.greenhouse.io/v1/boards/{token}
// Add more companies here as you discover them.
const COMPANIES = [
  // ── Fully distributed / known worldwide hirers ──
  { name: 'GitLab',              token: 'gitlab'              },
  { name: 'Automattic',          token: 'automattic'          },
  { name: 'Zapier',              token: 'zapier'              },
  { name: 'Canonical',           token: 'canonical'           },
  { name: 'Wikimedia Foundation',token: 'wikimediafoundation' },
  { name: 'Deel',                token: 'deel'                },
  { name: 'Remote',              token: 'remotecom'           },
  { name: 'Toptal',              token: 'toptal'              },
  { name: 'Invisible Technologies',token:'invisible'          },
  { name: 'Xapo Bank',           token: 'xapo'               },
  { name: 'Superside',           token: 'superside'           },
  { name: 'John Snow Labs',      token: 'johnsnowlabs'        },
  { name: 'Constructor',         token: 'constructor'         },
  { name: 'Circle',              token: 'circle'              },
  { name: 'Cloudflare',          token: 'cloudflare'          },
  { name: 'Figma',               token: 'figma'               },
  { name: 'Notion',              token: 'notion'              },
  { name: 'Vercel',              token: 'vercel'              },
  { name: 'Linear',              token: 'linear'              },
  { name: 'Stripe',              token: 'stripe'              },
  { name: 'Brex',                token: 'brex'                },
  { name: 'Coinbase',            token: 'coinbase'            },
  { name: 'Kraken',              token: 'kraken'              },
  { name: 'Chainalysis',         token: 'chainalysis'         },
  { name: 'HashiCorp',           token: 'hashicorp'           },
  { name: 'Grafana Labs',        token: 'grafanalabs'         },
  { name: 'PlanetScale',         token: 'planetscale'         },
  { name: 'Netlify',             token: 'netlify'             },
  { name: 'Fly.io',              token: 'flyio'               },
  { name: 'Postman',             token: 'postman'             },
  { name: 'Weights & Biases',    token: 'wandb'               },
  { name: 'Hugging Face',        token: 'huggingface'         },
  { name: 'Scale AI',            token: 'scaleai'             },
  { name: 'Cohere',              token: 'cohere'              },
  { name: 'Anthropic',           token: 'anthropic'           },
  { name: 'Perplexity',          token: 'perplexity'          },
  { name: 'Replit',              token: 'replit'              },
  { name: 'Railway',             token: 'railway'             },
  { name: 'Neon',                token: 'neondatabase'        },
  { name: 'Supabase',            token: 'supabase'            },
  { name: 'Airtable',            token: 'airtable'            },
  { name: 'Retool',              token: 'retool'              },
  { name: 'Webflow',             token: 'webflow'             },
  { name: 'Ghost',               token: 'ghost'               },
  { name: 'Basecamp',            token: 'basecamp'            },
  { name: 'InVision',            token: 'invision'            },
  { name: 'Hotjar',              token: 'hotjar'              },
  { name: 'Miro',                token: 'miro'                },
  { name: 'Loom',                token: 'loom'                },
  { name: 'Descript',            token: 'descript'            },
  { name: 'Pitch',               token: 'pitch'               },
  { name: 'Typeform',            token: 'typeform'            },
  { name: 'Papaya Global',       token: 'papayaglobal'        },
  { name: 'Oyster HR',           token: 'oysterhr'            },
  { name: 'Multiplier',          token: 'multiplier'          },
  { name: 'Rippling',            token: 'rippling'            },
  { name: 'HiBob',               token: 'hibob'               },
  { name: 'Personio',            token: 'personio'            },
  { name: 'Lattice',             token: 'lattice'             },
  { name: 'Leapsome',            token: 'leapsome'            },
  { name: 'Culture Amp',         token: 'cultureamp'          },
  { name: 'Greenhouse',          token: 'greenhouse'          },
  { name: 'Lever',               token: 'leverco'             },
  { name: 'Ashby',               token: 'ashbyhq'             },
  { name: 'AngelList',           token: 'angellist'           },
  { name: 'Braintrust',          token: 'braintrust'          },
  { name: 'Contra',              token: 'contra'              },
  { name: 'Andela',              token: 'andela'              },
  { name: 'Turing',              token: 'turing'              },
  { name: 'Lemon.io',            token: 'lemon-io'            },
  { name: 'Proxify',             token: 'proxify'             },
  { name: 'X-Team',              token: 'xteam'               },
  { name: 'Toggl',               token: 'toggl'               },
  { name: 'Doist',               token: 'doist'               },
  { name: 'Trello (Atlassian)',   token: 'atlassian'           },
  { name: 'GitBook',             token: 'gitbook'             },
  { name: 'Sentry',              token: 'sentry'              },
  { name: 'Datadog',             token: 'datadog'             },
  { name: 'PagerDuty',           token: 'pagerduty'           },
  { name: 'New Relic',           token: 'newrelic'            },
  { name: 'Twilio',              token: 'twilio'              },
  { name: 'SendGrid',            token: 'sendgrid'            },
  { name: 'Mailchimp',           token: 'mailchimp'           },
  { name: 'HubSpot',             token: 'hubspot'             },
  { name: 'Intercom',            token: 'intercom'            },
  { name: 'Zendesk',             token: 'zendesk'             },
  { name: 'Freshworks',          token: 'freshworks'          },
  { name: 'Front',               token: 'front'               },
  { name: 'Help Scout',          token: 'helpscout'           },
  { name: 'Gorgias',             token: 'gorgias'             },
  { name: 'Chargebee',           token: 'chargebee'           },
  { name: 'Paddle',              token: 'paddle'              },
  { name: 'Stripe',              token: 'stripe'              },
  { name: 'Wise',                token: 'wise'                },
  { name: 'Revolut',             token: 'revolut'             },
  { name: 'Monzo',               token: 'monzo'               },
  { name: 'N26',                 token: 'n26'                 },
  { name: 'Pleo',                token: 'pleo'                },
  { name: 'Spendesk',            token: 'spendesk'            },
  { name: 'Ramp',                token: 'ramp'                },
  { name: 'Mercury',             token: 'mercury'             },
  { name: 'Plaid',               token: 'plaid'               },
  { name: 'Marqeta',             token: 'marqeta'             },
  { name: 'Adyen',               token: 'adyen'               },
  { name: 'Bolt',                token: 'bolt'                },
  { name: 'Checkout.com',        token: 'checkoutcom'         },
  { name: 'Paysafe',             token: 'paysafe'             },
  { name: 'dLocal',              token: 'dlocal'              },
  { name: 'Flutterwave',         token: 'flutterwave'         },
  { name: 'Chipper Cash',        token: 'chippercash'         },
  { name: 'Wave',                token: 'wave'                },
  { name: 'PostHog',             token: 'posthog'             },
  { name: 'Amplitude',           token: 'amplitude'           },
  { name: 'Mixpanel',            token: 'mixpanel'            },
  { name: 'Segment',             token: 'segment'             },
  { name: 'Heap',                token: 'heap'                },
  { name: 'FullStory',           token: 'fullstory'           },
  { name: 'LogRocket',           token: 'logrocket'           },
  { name: 'Contentsquare',       token: 'contentsquare'       },
  { name: 'Contentful',          token: 'contentful'          },
  { name: 'Sanity',              token: 'sanity'              },
  { name: 'Prismic',             token: 'prismic'             },
  { name: 'Storyblok',           token: 'storyblok'           },
  { name: 'Algolia',             token: 'algolia'             },
  { name: 'Elastic',             token: 'elastic'             },
  { name: 'MeiliSearch',         token: 'meilisearch'         },
  { name: 'Typesense',           token: 'typesense'           },
  { name: 'Cloudinary',          token: 'cloudinary'          },
  { name: 'imgix',               token: 'imgix'               },
  { name: 'Fastly',              token: 'fastly'              },
  { name: 'Bunny.net',           token: 'bunnynet'            },
  { name: 'Kong',                token: 'kong'                },
  { name: 'Tyk',                 token: 'tyk'                 },
  { name: 'Auth0',               token: 'auth0'               },
  { name: 'Okta',                token: 'okta'                },
  { name: 'OneLogin',            token: 'onelogin'            },
  { name: 'JumpCloud',           token: 'jumpcloud'           },
  { name: 'Tailscale',           token: 'tailscale'           },
  { name: 'Wiz',                 token: 'wiz'                 },
  { name: 'Snyk',                token: 'snyk'                },
  { name: 'Semgrep',             token: 'semgrep'             },
  { name: 'Socket',              token: 'socket'              },
  { name: 'Chainguard',          token: 'chainguard'          },
  { name: 'Teleport',            token: 'teleport'            },
  { name: 'Doppler',             token: 'doppler'             },
  { name: 'Infisical',           token: 'infisical'           },
  { name: 'GitGuardian',         token: 'gitguardian'         },
  { name: 'Drata',               token: 'drata'               },
  { name: 'Vanta',               token: 'vanta'               },
  { name: 'Tugboat Logic',       token: 'tugboatlogic'        },
  { name: 'Laika',               token: 'laika'               },
  { name: 'Thoropass',           token: 'thoropass'           },
  // Batch added and verified live (this session) via a direct call to each
  // token's boards-api endpoint, confirming a real, non-empty board - same
  // verification standard as the rest of this list.
  { name: 'Together AI',         token: 'togetherai'          },
  { name: 'AssemblyAI',          token: 'assemblyai'          },
  { name: 'Fivetran',            token: 'fivetran'            },
  { name: 'Sigma Computing',     token: 'sigmacomputing'      },
  { name: 'Asana',               token: 'asana'               },
  { name: 'Make',                token: 'make'                },
  { name: 'Hootsuite',           token: 'hootsuite'           },
  { name: 'Sprout Social',       token: 'sproutsocial'        },
  { name: 'Salesloft',           token: 'salesloft'           },
  { name: 'Pendo',               token: 'pendo'               },
  { name: 'Wrike',               token: 'wrike'               },
  { name: 'Gusto',               token: 'gusto'               },
  { name: 'Checkr',              token: 'checkr'              },
  { name: 'Affirm',              token: 'affirm'              },
  { name: 'Block',               token: 'block'               },
  { name: 'Bitwarden',           token: 'bitwarden'           },
  { name: 'JetBrains',           token: 'jetbrains'           },
  { name: 'MongoDB',             token: 'mongodb'             },
  { name: 'Cockroach Labs',      token: 'cockroachlabs'       },
  // Batch 3 added and verified live
  { name: 'Labelbox',            token: 'labelbox'            },
  { name: 'Hightouch',           token: 'hightouch'           },
  { name: 'Starburst',           token: 'starburst'           },
  { name: 'Dremio',              token: 'dremio'              },
  { name: 'Databricks',          token: 'databricks'          },
  { name: 'StackBlitz',          token: 'stackblitz'          },
  { name: 'Yugabyte',            token: 'yugabyte'            },
  { name: 'Sendbird',            token: 'sendbird'            },
  { name: 'Vonage',              token: 'vonage'              },
  { name: 'Bandwidth',           token: 'bandwidth'           },
  { name: 'Cybereason',          token: 'cybereason'          },
  { name: 'Dashlane',            token: 'dashlane'            },
  { name: 'Chime',               token: 'chime'               },
  { name: 'Current',             token: 'current'             },
  { name: 'Justworks',           token: 'justworks'           },
  { name: 'Smartsheet',          token: 'smartsheet'          },
  { name: 'ZoomInfo',            token: 'zoominfo'            },
  { name: 'Buildkite',           token: 'buildkite'           },
  { name: 'CircleCI',            token: 'circleci'            },
  { name: 'JFrog',               token: 'jfrog'               },
  // Batch 4 added and verified live — consumer/marketplace employers, tend to run larger distributed CS/support teams
  { name: 'Robinhood',           token: 'robinhood'           },
  { name: 'Airbnb',              token: 'airbnb'              },
  { name: 'TaskRabbit',          token: 'taskrabbit'          },
  { name: 'Instacart',           token: 'instacart'           },
  { name: 'Faire',               token: 'faire'               },
  { name: 'Stitch Fix',          token: 'stitchfix'           },
  { name: 'Calendly',            token: 'calendly'            },
  { name: 'Attentive',           token: 'attentive'           },
  { name: 'Klaviyo',             token: 'klaviyo'             },
  { name: 'Postscript',          token: 'postscript'          },
  { name: 'Dialpad',             token: 'dialpad'             },
  { name: 'Nextiva',             token: 'nextiva'             },
  { name: 'Flexport',            token: 'flexport'            },
  { name: 'Samsara',             token: 'samsara'             },
  { name: 'Motive',              token: 'motive'              },
  { name: 'Narvar',              token: 'narvar'              },
  { name: 'Forter',              token: 'forter'              },
  { name: 'Riskified',           token: 'riskified'           },
  { name: 'Trustpilot',          token: 'trustpilot'          },
  { name: 'Upwork',              token: 'upwork'              },
];

// ── SALARY EXTRACTOR ─────────────────────────────────────────────────────────
const extractSalary = (content = '') => {
  if (!content) return { salary_display: '', salary_min: 0, salary_max: 0 };
  const text = content.replace(/<[^>]+>/g, ' ');
  // Match patterns like $80,000 - $120,000 or $80K-$120K or €50k
  const rangeMatch = text.match(/[\$€£](\d[\d,\.]+)[kK]?\s*[-–—to]+\s*[\$€£]?(\d[\d,\.]+)[kK]?/);
  if (rangeMatch) {
    const parseVal = (s) => {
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
  }
  return { salary_display: '', salary_min: 0, salary_max: 0 };
};

// ── FETCH SINGLE COMPANY ──────────────────────────────────────────────────────
const fetchCompany = async (company) => {
  try {
    const url = `${API_BASE}/${company.token}/jobs?content=true`;
    const res  = await axios.get(url, { timeout: TIMEOUT, headers: HEADERS });
    const jobs = res.data?.jobs || [];

    // Filter: only "Global Anywhere" or equivalent worldwide locations
    const worldwide = jobs.filter(job => {
      const loc = job.location?.name || '';
      return isWorldwideLocation(loc);
    });

    return { company: company.name, token: company.token, jobs: worldwide, total: jobs.length };
  } catch (e) {
    // 404 = company has no Greenhouse board or token is wrong — silent skip
    if (e.response?.status === 404) {
      return { company: company.name, token: company.token, jobs: [], total: 0, skipped: true };
    }
    console.error(`  [GH] ❌ ${company.name}: ${e.message}`);
    return { company: company.name, token: company.token, jobs: [], total: 0, error: e.message };
  }
};

// ── NORMALIZE GREENHOUSE JOB ──────────────────────────────────────────────────
const normalizeJob = (raw, companyName) => {
  const salary = extractSalary(raw.content || '');
  const sourceUrl = raw.absolute_url || '';

  return norm({
    title:          raw.title,
    company:        companyName,
    description:    raw.content || '',
    apply_link:     raw.absolute_url || '',
    source_url:     sourceUrl,
    type:           raw.metadata?.find(m => m.name === 'Employment Type')?.value || 'Full-time',
    salary_display: salary.salary_display,
    salary_min:     salary.salary_min,
    salary_max:     salary.salary_max,
    currency:       'USD',
    category:       '', // Let detectCategory() in normalizer assign correct VipRemota category
    tags:           [],
    location:       raw.location?.name || 'Worldwide',
    logo:           null,
    date:           raw.updated_at || new Date().toISOString(),
  }, SOURCE_KEY, `Greenhouse (${companyName})`, true); // isCurated = true → Tier 1
};

// ── MAIN EXPORT ───────────────────────────────────────────────────────────────
const fetchGreenhouse = async () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('📡 GREENHOUSE FETCHER');
  console.log(`   Checking ${COMPANIES.length} companies for "Global Anywhere" jobs...`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  const stats = {
    companies:        COMPANIES.length,
    companiesActive:  0,
    companiesSkipped: 0,
    rawWorldwide:     0,
    preFilterFailed:  0,
    validationPassed: 0,
    validationFailed: 0,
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
      console.log(`  [GH] ✅ ${company.name}: ${result.jobs.length} worldwide jobs (of ${result.total} total)`);

      for (const job of result.jobs) {
        // Title geo check (Tier 1 — no full geo engine)
        if (!titlePassesGeoFilter(job.title || '')) {
          stats.preFilterFailed++;
          continue;
        }
        // Must have a URL
        if (!job.absolute_url) {
          stats.preFilterFailed++;
          continue;
        }

        // ── DESCRIPTION QUALITY CHECK ──────────────────────────────────────
        // Strip HTML tags to get plain text for analysis
        const descText = (job.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

        // Must have a real description — not empty or just the title
        if (!descText || descText.length < 150) {
          stats.preFilterFailed++;
          console.log(`  [GH] ⚠️  No description: "${job.title}" @ ${company.name}`);
          continue;
        }

        // Must NOT be just an application form
        // Some companies post placeholder jobs with only form fields, no description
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
          console.log(`  [GH] ⚠️  Application form only: "${job.title}" @ ${company.name}`);
          continue;
        }

        // Must NOT be a duplicate of just the title repeated as description
        const titleLow = (job.title || '').toLowerCase().trim();
        if (descText.toLowerCase().trim() === titleLow || descText.length < titleLow.length + 50) {
          stats.preFilterFailed++;
          console.log(`  [GH] ⚠️  Description is just title: "${job.title}" @ ${company.name}`);
          continue;
        }

        const normalized = normalizeJob(job, company.name);
        if (normalized.title && normalized.company) {
          allNormalized.push(normalized);
        }
      }
    }

    // Polite delay between companies
    if (i < COMPANIES.length - 1) await sleep(DELAY_MS);
  }

  // Tier 1 — skip full validation pipeline (curated companies)
  // Only run scam + language engines
  const { scamEngine, languageEngine } = require('../shared/validators');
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

  // ── EXPIRE FILLED JOBS ──────────────────────────────────────────────────────
  // Compare fresh fetch against jobs currently in DB from Greenhouse.
  // Any DB job whose source_url is no longer in the fresh fetch has been
  // filled/closed by the company — mark it as expired automatically.
  //
  // IMPORTANT: Use allNormalized (all worldwide jobs found, before validation)
  // so we don't accidentally expire a job just because it failed our validators.
  // A job that failed validation is still OPEN on the source — just not suitable
  // for VipRemota. We only expire jobs that are GONE from the source entirely.
  let expiredCount = 0;
  try {
    // Build set of all source_urls from this fresh fetch (ALL worldwide jobs found)
    const freshUrls = new Set(allNormalized.map(j => (j.source_url||'').toLowerCase().trim()).filter(Boolean));
    console.log(`  [GH] 🔍 Checking expiry: ${freshUrls.size} fresh URLs vs DB jobs...`);

    // Pull all active/draft Greenhouse jobs currently in DB
    const { data: dbJobs, error: dbErr } = await supabase
      .from('jobs')
      .select('id, title, company, source_url')
      .eq('source', 'greenhouse')
      .in('status', ['active', 'draft']);

    if (!dbErr && dbJobs && dbJobs.length > 0) {
      console.log(`  [GH] 🔍 Found ${dbJobs.length} active Greenhouse jobs in DB to check`);
      // Find jobs no longer in the fresh fetch → filled/closed on the company's board
      const toExpire = dbJobs.filter(j => j.source_url && !freshUrls.has(j.source_url.toLowerCase().trim()));

      if (toExpire.length > 0) {
        const expireIds = toExpire.map(j => j.id);
        const { error: expErr } = await supabase
          .from('jobs')
          .update({ status: 'expired' })
          .in('id', expireIds);

        if (!expErr) {
          expiredCount = toExpire.length;
          console.log(`  [GH] 🗑️  Expired ${expiredCount} filled/closed jobs:`);
          toExpire.forEach(j => console.log(`         - ${j.title} @ ${j.company}`));
        }
      } else {
        console.log(`  [GH] ✅ No expired jobs found — all DB jobs still active on source`);
      }
    }
  } catch (expireErr) {
    console.error('  [GH] ⚠️  Expiry check failed:', expireErr.message);
  }

  console.log(`\n  [GH] ✅ GREENHOUSE SUMMARY:`);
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

module.exports = { fetchGreenhouse };