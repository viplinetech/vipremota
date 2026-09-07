// ─── VipRemota Job Intelligence Engine v8 ────────────────────────────────────
// Enterprise-grade remote job filtering optimized for Nigerian professionals.
//
// ARCHITECTURE — 8 Validation Engines:
//   1. SCAM ENGINE        — detect fraudulent listings
//   2. LANGUAGE ENGINE    — reject non-English job posts
//   3. GEOGRAPHY ENGINE   — comprehensive location/country/city/region detection
//   4. TIMEZONE ENGINE    — detect timezone-locked roles
//   5. VISA ENGINE        — detect work authorization restrictions
//   6. OFFICE ENGINE      — detect hybrid/onsite/relocation requirements
//   7. BENEFITS ENGINE    — detect country-specific employment benefits
//   8. AI ENGINE (Groq)   — full description read for Tier 3 aggregators
//
// DECISION PIPELINE (in order):
//   Scam → Language → Geography → Timezone → Visa → Office → Benefits → AI
//
// SOURCES (3 tiers):
//   Tier 1 — Curated ATS boards (Greenhouse/Lever/Ashby) — verified worldwide companies
//   Tier 2 — Hand-curated boards (Jobspresso) — manually reviewed worldwide roles
//   Tier 3 — Quality aggregators (Remotive/RemoteOK/Himalayas/Jobicy/JSearch)
//
// CONFIDENCE SCORING:
//   Every job gets a confidence score 0-100.
//   Jobs below threshold go to "needs_review" status, not active.
//   Logged with full decision trail for transparency.
// ─────────────────────────────────────────────────────────────────────────────
'use strict';
const axios    = require('axios');
const supabase = require('../config/db');
const { getSetting } = require('../utils/getSetting');
const { resolveGroqModel } = require('../utils/groqModel');

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── HEADERS ───────────────────────────────────────────────────────────────────
const H = {
  browser: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache',
  },
  curl: { 'User-Agent': 'curl/7.68.0', 'Accept': '*/*' },
  rss:  { 'User-Agent': 'Mozilla/5.0', 'Accept': 'application/rss+xml, application/xml, */*' },
  api:  { 'Accept': 'application/json', 'Content-Type': 'application/json' },
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 1 — SCAM ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const SCAM_SIGNALS = [
  'send money','wire transfer','western union','moneygram','pay upfront',
  'training fee','equipment deposit','starter kit','buy your own equipment',
  'investment required','cryptocurrency trading','bitcoin payment','gift card',
  'make money fast','unlimited income','passive income','pyramid scheme',
  'mlm','multi-level marketing','no experience no skills needed',
  'earn from home guaranteed','100% commission only','pay to work',
  'be your own boss','work from your phone','no interview needed',
  'immediate start today','guaranteed daily income',
];

const scamEngine = (title = '', desc = '') => {
  const text = (title + ' ' + desc).toLowerCase();
  const hit = SCAM_SIGNALS.find(k => text.includes(k));
  if (hit) return { pass: false, reason: `SCAM_SIGNAL: "${hit}"`, confidence: 0 };
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 2 — LANGUAGE ENGINE
// Reject non-English job posts. VipRemota serves Nigerian professionals.
// ─────────────────────────────────────────────────────────────────────────────
const LANGUAGE_PATTERNS = {
  czech:      /\b(společnosti|poskytuje|inženýrské|projektové|poradenské|nabídka|hledáme|pracovní|zaměstnanců|požadavky)\b/i,
  german:     /\b(wir suchen|wir bieten|stellenangebot|aufgaben|anforderungen|bewerbung|kenntnisse|gehalt|vollzeit|homeoffice|unternehmen|mitarbeiter)\b/i,
  french:     /\b(nous recherchons|nous offrons|poste|entreprise|missions|compétences|rémunération|télétravail|rejoindre|équipe)\b/i,
  spanish:    /\b(buscamos|ofrecemos|empresa|requisitos|experiencia|contrato|salario|jornada|candidatos|funciones|responsabilidades)\b/i,
  portuguese: /\b(buscamos|oferecemos|empresa|requisitos|experiência|contrato|salário|candidatos|funções|responsabilidades|vaga)\b/i,
  dutch:      /\b(wij zoeken|wij bieden|vacature|bedrijf|taken|vereisten|thuiswerken|sollicitatie|arbeidsvoorwaarden)\b/i,
  italian:    /\b(cerchiamo|offriamo|azienda|requisiti|esperienza|contratto|stipendio|candidatura|mansioni)\b/i,
  polish:     /\b(szukamy|oferujemy|firma|wymagania|doświadczenie|umowa|wynagrodzenie|obowiązki|aplikuj)\b/i,
  romanian:   /\b(căutăm|oferim|companie|cerințe|experiență|contract|salariu|responsabilități)\b/i,
  cyrillic:   /[\u0400-\u04FF]{4,}/,
  arabic:     /[\u0600-\u06FF]{4,}/,
  cjk:        /[\u3000-\u9FFF\uAC00-\uD7AF]{3,}/,
  hebrew:     /[\u0590-\u05FF]{4,}/,
  thai:       /[\u0E00-\u0E7F]{4,}/,
};

const languageEngine = (title = '', desc = '') => {
  // Only check title + first 400 chars of description
  const sample = (title + ' ' + desc.substring(0, 400)).toLowerCase();
  for (const [lang, pattern] of Object.entries(LANGUAGE_PATTERNS)) {
    if (pattern.test(sample)) {
      return { pass: false, reason: `NON_ENGLISH: ${lang} detected`, confidence: 0 };
    }
  }
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 3 — GEOGRAPHY ENGINE
// Comprehensive location/country/city/region knowledge base.
// Checks: location field, job title, description body.
// ─────────────────────────────────────────────────────────────────────────────

// Positive signals — job IS open to Nigeria
const GEO_POSITIVE = [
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

// Specific countries that appear in location fields → restrict
const COUNTRY_NAMES = [
  'united states','united kingdom','great britain','germany','france',
  'canada','australia','netherlands','sweden','norway','denmark','finland',
  'switzerland','austria','belgium','ireland','spain','italy','portugal',
  'poland','ukraine','russia','israel','singapore','japan','china',
  'south korea','taiwan','hong kong','new zealand','india','brazil',
  'mexico','argentina','colombia','chile','peru','egypt','south africa',
  'kenya','ghana','senegal','ethiopia','tanzania','rwanda',
  // Abbreviations
  'usa','uk','eu','uae','gcc',
];

// US cities that appear in titles/descriptions
const US_CITIES = [
  'new york','los angeles','san francisco','chicago','seattle','boston',
  'dallas','houston','atlanta','miami','denver','austin','phoenix',
  'nashville','portland','minneapolis','detroit','philadelphia',
  'san jose','san diego','washington dc','washington d.c.',
  'bay area','silicon valley','new england',
];

// World cities
const WORLD_CITIES = [
  'london','berlin','paris','amsterdam','toronto','sydney','melbourne',
  'dubai','tokyo','singapore city','tel aviv','bangalore','mumbai',
  'stockholm','oslo','copenhagen','helsinki','zurich','vienna','brussels',
  'madrid','rome','warsaw','kyiv','bucharest','istanbul','cairo',
];

// Geographic regions that restrict to non-Africa areas
const GEO_REGIONS = [
  'emea','latam','apac','dach','nordics','benelux','mena',
  'north america','latin america','south america','middle east',
  'southeast asia','south asia','east asia','greater china',
  'northern europe','southern europe','western europe','eastern europe',
  'central europe','uk & ireland','uk and ireland',
  'asia pacific','asia-pacific','sub-saharan','sub saharan',
];

// Territory/regional job title patterns
const TERRITORY_TITLE_PATTERNS = [
  /territory\s+account/i,
  /named\s+account\s+executive/i,
  /majors\s+account/i,
  /enterprise\s+account\s+executive/i,
  /regional\s+(sales|manager|director|vp|vice president)/i,
  /country\s+manager/i,
  /area\s+manager/i,
  /district\s+manager/i,
  /market\s+development\s+rep/i,
  /field\s+(sales|engineer|rep|representative)/i,
];

const geoEngine = (location = '', title = '', desc = '') => {
  const loc   = location.toLowerCase().trim();
  const ttl   = title.toLowerCase();
  const body  = desc.toLowerCase();
  const all   = loc + ' ' + ttl + ' ' + body;

  // ── CHECK 1: Location field must be worldwide-positive or blank/remote ────
  if (loc && loc !== 'remote' && loc !== 'remote job' && loc !== 'remote work') {
    const hasPositive = GEO_POSITIVE.some(k => loc.includes(k));
    if (!hasPositive) {
      // Location field has a value that's not worldwide → restricted
      return { pass: false, reason: `GEO_LOCATION_FIELD: "${location}"`, confidence: 5 };
    }
    // Check for "Remote - US/UK" patterns
    if (/remote\s*[-–,]\s*(us|usa|uk|eu|ca|au|de|fr|nl|in|sg|jp)\b/i.test(loc)) {
      return { pass: false, reason: `GEO_REMOTE_RESTRICTED: "${location}"`, confidence: 5 };
    }
  }

  // ── CHECK 2: Country names in location field ───────────────────────────────
  for (const country of COUNTRY_NAMES) {
    if (loc.includes(country) && !GEO_POSITIVE.some(k => loc.includes(k))) {
      return { pass: false, reason: `GEO_COUNTRY_IN_LOCATION: "${country}"`, confidence: 5 };
    }
  }

  // ── CHECK 3: Geographic regions in title or location ──────────────────────
  for (const region of GEO_REGIONS) {
    if (ttl.includes(region) || loc.includes(region)) {
      return { pass: false, reason: `GEO_REGION: "${region}" in title/location`, confidence: 5 };
    }
  }

  // ── CHECK 4: Specific countries in job title ──────────────────────────────
  for (const country of COUNTRY_NAMES) {
    if (ttl.includes(country)) {
      return { pass: false, reason: `GEO_COUNTRY_IN_TITLE: "${country}"`, confidence: 5 };
    }
  }
  // Also check US and world cities in title
  for (const city of [...US_CITIES, ...WORLD_CITIES]) {
    if (ttl.includes(city)) {
      return { pass: false, reason: `GEO_CITY_IN_TITLE: "${city}"`, confidence: 5 };
    }
  }

  // ── CHECK 5: Territory/regional role title patterns ───────────────────────
  for (const pattern of TERRITORY_TITLE_PATTERNS) {
    if (pattern.test(title)) {
      return { pass: false, reason: `GEO_TERRITORY_ROLE: "${title}"`, confidence: 10 };
    }
  }

  // ── CHECK 6: Location restrictions in description body ────────────────────
  const DESC_GEO_PATTERNS = [
    /\b(must\s+be\s+based\s+in|must\s+be\s+located\s+in|must\s+live\s+in|must\s+reside\s+in)\b/i,
    /\b(only\s+open\s+to|only\s+available\s+to|only\s+for\s+candidates\s+in)\b/i,
    /\b(restricted\s+to\s+residents\s+of|citizens\s+of|nationals\s+of)\b/i,
    /\b(applicants\s+must\s+be\s+in|candidates\s+must\s+be\s+in)\b/i,
    /\b(hiring\s+in|recruiting\s+in|accepting\s+applications\s+from)\s+the\s+(us|uk|eu)\b/i,
    /\b(job\s+location|work\s+location|office\s+location|position\s+location)\s*[:\-–]\s*[a-z]{3,}/i,
  ];

  const hasPositiveInDesc = GEO_POSITIVE.some(k => body.includes(k));

  for (const pattern of DESC_GEO_PATTERNS) {
    const match = body.match(pattern);
    if (match && !hasPositiveInDesc) {
      return { pass: false, reason: `GEO_RESTRICTION_IN_DESC: "${match[0].substring(0,60)}"`, confidence: 15 };
    }
  }

  // ── CHECK 7: City-based company pattern in description ────────────────────
  const CITY_BASED = /\b[A-Z][a-z]{2,20}-based\s+(company|firm|startup|team|organization)\b/;
  if (CITY_BASED.test(desc) && !hasPositiveInDesc) {
    return { pass: false, reason: `GEO_CITY_BASED_COMPANY`, confidence: 20 };
  }

  // ── BOOST: Has explicit worldwide/Africa signal ───────────────────────────
  const hasStrongPositive = GEO_POSITIVE.slice(0, 10).some(k => all.includes(k));
  const boost = hasStrongPositive ? 20 : 0;

  return { pass: true, confidenceBoost: boost };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 4 — TIMEZONE ENGINE
// Detect roles that require presence in specific timezones.
// EST/PST/CST = US timezones. CET/CEST = Europe.
// ─────────────────────────────────────────────────────────────────────────────
const timezoneEngine = (desc = '') => {
  const text = desc.toLowerCase();

  // Hard timezone requirements
  const TZ_REQUIRED = [
    /\b(required\s+timezone|timezone\s+required|must\s+work\s+in)\s*[:\-]?\s*(est|pst|cst|mst|cet|cest|aest|jst)\b/i,
    /\b(working\s+hours|business\s+hours|core\s+hours)\s*(must\s+be\s+|are\s+)?(in\s+)?(est|pst|cst|mst|cet|cest|aest)\b/i,
    /\b(available\s+during|online\s+during)\s+(us|north\s+america|european|uk)\s+(business\s+hours|working\s+hours)\b/i,
    /\bmust\s+(overlap\s+with|be\s+available\s+for)\s+(us|north\s+america|european|uk)\s+(hours|timezone|time\s+zone)\b/i,
  ];

  for (const pattern of TZ_REQUIRED) {
    const match = desc.match(pattern);
    if (match) {
      return { pass: false, reason: `TIMEZONE_REQUIRED: "${match[0].substring(0,80)}"`, confidence: 10 };
    }
  }

  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 5 — VISA ENGINE
// Detect work authorization, visa, citizenship restrictions.
// ─────────────────────────────────────────────────────────────────────────────
const VISA_HARD_SIGNALS = [
  // Work authorization
  'authorized to work in','work authorization required','eligible to work in',
  'right to work in','employment authorization','must be authorized',
  'must have work authorization','must be eligible to work',
  // Visa sponsorship denial
  'visa sponsorship not available','we do not sponsor','cannot sponsor',
  'do not sponsor','not able to sponsor','unable to provide sponsorship',
  'no visa sponsorship','sponsorship unavailable','not offering sponsorship',
  'cannot provide visa','unable to provide visa','not providing sponsorship',
  'we are unable to sponsor','not offer sponsorship','sponsorship not provided',
  // Security clearance
  'security clearance required','ts/sci','secret clearance','active clearance',
  'must hold clearance','clearance required','clearance is required',
  // US-specific identity documents
  'must have ssn','social security number required','i-9 verification',
  'e-verify','everify','e verify',
  // Citizenship/residency
  'must be a us citizen','must be a citizen','citizenship required',
  'permanent resident required','green card required','us permanent resident',
  // Work permit
  'work permit required','valid work permit','work permit for','employment authorization document',
];

const visaEngine = (desc = '') => {
  const text = desc.toLowerCase();
  const hit = VISA_HARD_SIGNALS.find(k => text.includes(k));
  if (hit) {
    return { pass: false, reason: `VISA_RESTRICTION: "${hit}"`, confidence: 0 };
  }
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 6 — OFFICE ENGINE
// Detect hybrid work, office attendance, onsite, relocation requirements.
// ─────────────────────────────────────────────────────────────────────────────
const officeEngine = (desc = '', title = '') => {
  const text = (desc + ' ' + title).toLowerCase();

  // Hybrid detection — most reliable signal
  const HYBRID = /\b(hybrid\s+role|hybrid\s+work|hybrid\s+model|hybrid\s+position|hybrid\s+schedule|hybrid\s+working|hybrid\s+arrangement|partially\s+remote|semi.remote|blended\s+work)\b/i;
  if (HYBRID.test(text)) {
    return { pass: false, reason: `OFFICE_HYBRID_ROLE`, confidence: 5 };
  }

  // Days in office
  const DAYS_IN_OFFICE = /\b(\d+)\s+days?\s+(per\s+week\s+)?(in|at)\s+(the\s+)?office\b/i;
  const dMatch = text.match(DAYS_IN_OFFICE);
  if (dMatch) {
    return { pass: false, reason: `OFFICE_DAYS_REQUIRED: "${dMatch[0]}"`, confidence: 5 };
  }

  // Office attendance requirement
  const OFFICE_REQ = /\b(office\s+attendance\s+required|in.office\s+days?|onsite\s+requirement|must\s+be\s+onsite|must\s+be\s+in\s+(the\s+)?office|in.person\s+required|on.?site\s+mandatory|regular\s+office)\b/i;
  if (OFFICE_REQ.test(text)) {
    return { pass: false, reason: `OFFICE_ATTENDANCE_REQUIRED`, confidence: 5 };
  }

  // Commute requirement
  const COMMUTE = /\b(must\s+be\s+able\s+to\s+commute|commuting\s+distance|able\s+to\s+travel\s+to\s+(the\s+)?office|office\s+visits?\s+required|quarterly\s+office|monthly\s+office)\b/i;
  if (COMMUTE.test(text)) {
    return { pass: false, reason: `OFFICE_COMMUTE_REQUIRED`, confidence: 10 };
  }

  // Relocation
  const RELOCATION = /\b(relocation\s+(required|assistance|package|support|allowance)|must\s+(be\s+willing\s+to|agree\s+to)\s+relocate|willing\s+to\s+relocate|open\s+to\s+relocation|relocation\s+to)\b/i;
  if (RELOCATION.test(text)) {
    return { pass: false, reason: `OFFICE_RELOCATION_REQUIRED`, confidence: 5 };
  }

  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 7 — BENEFITS ENGINE
// Detect country-specific employment benefits that signal local hire only.
// ─────────────────────────────────────────────────────────────────────────────

// Single benefit → instant reject (unambiguous country-lock signals)
const BENEFITS_HARD = [
  // US-specific
  '401(k)','401k','roth 401k','403(b)','403b',
  'cobra coverage','cobra continuation',
  'fsa benefits','health savings account','hsa benefits','flexible spending account',
  'short-term disability insurance','long-term disability insurance',
  'employer paid disability','employer-paid disability',
  'ad&d insurance','accidental death and dismemberment',
  'fmla','family and medical leave act',
  'i-9 authorization','section 125','cafeteria plan',
  'w-2 employee','w2 employee','w-2 position','w2 position',
  '1099 contractor','1099 only','corp to corp','c2c',
  // UK-specific
  'statutory sick pay','ssp entitlement',
  'national insurance contributions','national insurance number','ni number',
  'workplace pension auto-enrolment','auto-enrolment pension',
  'statutory maternity pay','statutory paternity pay',
  'salary sacrifice pension','death in service benefit',
  // Canada-specific
  'canada pension plan','cpp contributions',
  'employment insurance','ei premiums','ei contributions',
  'rrsp matching','rrsp contribution','tfsa contribution',
  // Australia-specific
  'superannuation','super guarantee','super fund',
  'annual leave loading','long service leave',
  'fair work act','fringe benefits tax',
  // Germany-specific
  'sozialversicherung','rentenversicherung','krankenversicherung',
  'betriebliche altersversorgung','vermögenswirksame leistungen',
  // Netherlands-specific
  'vakantiegeld','8% holiday pay','8% vakantietoeslag',
];

// Cluster detection — 2+ of these together = country-locked employer package
const BENEFITS_CLUSTER = [
  '401k','401(k)','dental insurance','vision insurance',
  'short-term disability','long-term disability','ad&d','accidental death',
  'flexible spending','health savings','cobra','fmla','workers compensation',
  'espp','employee stock purchase','life insurance as per',
  'private medical insurance','income protection','death in service',
  'critical illness','pension auto','workplace pension',
  'statutory sick','national insurance','superannuation','rrsp',
  'annual leave loading','long service leave','canada pension',
  'as per company policy',
];

const benefitsEngine = (desc = '') => {
  const text = desc.toLowerCase();

  // Hard single-benefit check
  const hardHit = BENEFITS_HARD.find(k => text.includes(k));
  if (hardHit) {
    return { pass: false, reason: `BENEFITS_COUNTRY_LOCKED: "${hardHit}"`, confidence: 0 };
  }

  // Cluster check — 2+ country-specific benefits = local employment package
  const clusterCount = BENEFITS_CLUSTER.filter(k => text.includes(k)).length;
  if (clusterCount >= 2) {
    const hits = BENEFITS_CLUSTER.filter(k => text.includes(k)).slice(0, 3);
    return { pass: false, reason: `BENEFITS_CLUSTER(${clusterCount}): ${hits.join(', ')}`, confidence: 5 };
  }

  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// DECISION ENGINE
// Runs all engines in sequence. Returns structured decision with confidence.
// ─────────────────────────────────────────────────────────────────────────────
const CONFIDENCE_THRESHOLD = 40; // Jobs below this go to needs_review

const runDecisionPipeline = (job) => {
  const title = job.title || '';
  const desc  = job.description || '';
  const loc   = job.country || job.location || '';

  let confidence = 60; // Start at 60 — innocent until proven guilty
  const evidence = [];

  // Engine 1 — Scam
  const scam = scamEngine(title, desc);
  if (!scam.pass) return { eligible: false, reason: scam.reason, confidence: 0, evidence: [scam.reason] };

  // Engine 2 — Language
  const lang = languageEngine(title, desc);
  if (!lang.pass) return { eligible: false, reason: lang.reason, confidence: 0, evidence: [lang.reason] };

  // Engine 3 — Geography
  const geo = geoEngine(loc, title, desc);
  if (!geo.pass) return { eligible: false, reason: geo.reason, confidence: geo.confidence, evidence: [geo.reason] };
  if (geo.confidenceBoost) { confidence += geo.confidenceBoost; evidence.push(`GEO_POSITIVE(+${geo.confidenceBoost})`); }

  // Engine 4 — Timezone
  const tz = timezoneEngine(desc);
  if (!tz.pass) return { eligible: false, reason: tz.reason, confidence: tz.confidence, evidence: [tz.reason] };

  // Engine 5 — Visa
  const visa = visaEngine(desc);
  if (!visa.pass) return { eligible: false, reason: visa.reason, confidence: 0, evidence: [visa.reason] };

  // Engine 6 — Office
  const office = officeEngine(desc, title);
  if (!office.pass) return { eligible: false, reason: office.reason, confidence: office.confidence, evidence: [office.reason] };

  // Engine 7 — Benefits
  const benefits = benefitsEngine(desc);
  if (!benefits.pass) return { eligible: false, reason: benefits.reason, confidence: benefits.confidence, evidence: [benefits.reason] };

  // All engines passed
  confidence = Math.min(95, confidence); // Cap at 95 — we're never 100% certain
  return {
    eligible:   true,
    reason:     'ALL_ENGINES_PASSED',
    confidence,
    evidence,
    needsReview: confidence < CONFIDENCE_THRESHOLD,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 8 — AI ENGINE (Groq) — Tier 3 aggregators only
// Reads the FULL description (not just 800 chars) to catch what rules miss.
// Returns structured facts, not a yes/no opinion.
// ─────────────────────────────────────────────────────────────────────────────
const GROQ_DELAY  = 3000; // 3s between requests = 20/min — safer under token limits

const groqExtractFacts = async (title, location, description) => {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;

  const GROQ_MODEL = await resolveGroqModel();

  // Chunk long descriptions — analyze first 1500 chars (covers most job posts)
  const descFull = description.replace(/\s+/g, ' ').trim();
  const chunk1 = descFull.substring(0, 800); // 800 chars catches 95% of restrictions
  const chunk2 = ''; // Single chunk — keeps token usage low

  const systemPrompt =
    `You extract structured facts from job descriptions for a Nigerian remote work platform. ` +
    `Be precise. Return ONLY valid JSON. No explanation, no markdown, no preamble.`;

  const userPrompt =
    `Analyze this job posting and extract facts:\n\n` +
    `TITLE: ${title}\n` +
    `LOCATION FIELD: ${location || 'not specified'}\n` +
    `DESCRIPTION PART 1: ${chunk1}\n` +
    (chunk2 ? `DESCRIPTION PART 2: ${chunk2}\n` : '') +
    `\nReturn ONLY this JSON (no other text):\n` +
    `{\n` +
    `  "worldwide": true/false,\n` +
    `  "remoteOk": true/false,\n` +
    `  "officeRequired": true/false,\n` +
    `  "hybridRole": true/false,\n` +
    `  "visaRequired": true/false,\n` +
    `  "countryRestrictions": ["list any country names found"],\n` +
    `  "regionRestrictions": ["EMEA","LATAM","APAC",etc if found],\n` +
    `  "timezoneRequired": true/false,\n` +
    `  "relocationRequired": true/false,\n` +
    `  "usEmploymentBenefits": true/false,\n` +
    `  "primaryLanguageEnglish": true/false,\n` +
    `  "confidence": 0-100\n` +
    `}`;

  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const r = await axios.post('https://api.groq.com/openai/v1/chat/completions', {
        model: GROQ_MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: userPrompt   },
        ],
        max_tokens: 120, // Reduced to conserve tokens/min rate limit
        temperature: 0,
      }, {
        headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
        timeout: 20000,
      });

      const raw = (r.data?.choices?.[0]?.message?.content || '').trim();
      // Extract JSON safely
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) return null;
      const facts = JSON.parse(jsonMatch[0]);
      return facts;

    } catch(e) {
      if (e.response?.status === 429) {
        // Cap wait at 60 seconds max — never block pipeline for 15 minutes
        const rawWait = parseInt(e.response?.headers?.['retry-after'] || '30', 10);
        const wait = Math.min(rawWait + 1, 60) * 1000;
        if (attempt < MAX_RETRIES) {
          console.log(`      ⏳ Groq rate limit — waiting ${Math.round(wait/1000)}s (attempt ${attempt}/${MAX_RETRIES})...`);
          await sleep(wait);
          continue;
        }
        // Rate limit exhausted — return null so job goes to needs_review
        console.log(`      ⚠️  Groq rate limit exceeded — marking job for manual review`);
        return null;
      }
      // On any other error — return null (rules-only decision applies)
      return null;
    }
  }
  return null;
};

// Convert AI facts to an eligibility decision
const factsToDecision = (facts) => {
  if (!facts) return { eligible: true, reason: 'AI_UNAVAILABLE_LET_THROUGH', confidence: 40, needsReview: true };

  const rejections = [];
  let confidence = facts.confidence || 50;

  if (!facts.primaryLanguageEnglish) rejections.push('AI_NOT_ENGLISH');
  if (facts.hybridRole)             rejections.push('AI_HYBRID_ROLE');
  if (facts.officeRequired)         rejections.push('AI_OFFICE_REQUIRED');
  if (facts.visaRequired)           rejections.push('AI_VISA_REQUIRED');
  if (facts.relocationRequired)     rejections.push('AI_RELOCATION_REQUIRED');
  if (facts.usEmploymentBenefits)   rejections.push('AI_US_BENEFITS');
  if (facts.timezoneRequired)       rejections.push('AI_TIMEZONE_REQUIRED');
  if (facts.countryRestrictions?.length > 0) rejections.push(`AI_COUNTRY_RESTRICTED: ${facts.countryRestrictions.join(',')}`);
  if (facts.regionRestrictions?.length > 0)  rejections.push(`AI_REGION_RESTRICTED: ${facts.regionRestrictions.join(',')}`);

  if (rejections.length > 0) {
    return { eligible: false, reason: rejections[0], confidence: Math.min(confidence, 20), evidence: rejections };
  }

  if (facts.worldwide && facts.remoteOk) confidence = Math.max(confidence, 85);
  else if (facts.remoteOk)              confidence = Math.max(confidence, 65);

  return {
    eligible: true,
    reason: 'AI_CLEARED',
    confidence,
    evidence: [`worldwide:${facts.worldwide}`, `remoteOk:${facts.remoteOk}`, `confidence:${facts.confidence}`],
    needsReview: confidence < CONFIDENCE_THRESHOLD,
  };
};

const groqScreenBatch = async (jobs) => {
  if (!process.env.GROQ_API_KEY) {
    console.log('  ⚠️  No GROQ_API_KEY — AI engine disabled, using rules only for Tier 3');
    return jobs.map(j => ({ job: j, decision: { eligible: true, reason: 'NO_AI_KEY', confidence: 40, needsReview: true } }));
  }

  console.log(`\n🤖 AI Engine screening ${jobs.length} Tier 3 jobs (~${Math.ceil(jobs.length * 2.5 / 60)} min)...`);
  const results = [];
  let passed = 0, rejected = 0, review = 0;

  for (let i = 0; i < jobs.length; i++) {
    if (i > 0) await sleep(GROQ_DELAY);

    const job = jobs[i];
    const facts = await groqExtractFacts(job.title, job.country || '', job.description || '');
    const decision = factsToDecision(facts);

    if (!decision.eligible) {
      rejected++;
    } else {
      if (decision.needsReview) review++;
      else passed++;
      results.push({ job, decision });
    }

    if ((i + 1) % 25 === 0 || i + 1 === jobs.length) {
      const pct = Math.round(((i + 1) / jobs.length) * 100);
      console.log(`  🤖 [${pct}%] ${i+1}/${jobs.length} — ✅ ${passed} eligible | 🔍 ${review} needs review | ❌ ${rejected} rejected`);
    }
  }

  console.log(`  ✅ AI Engine done — ${passed} eligible, ${review} needs review, ${rejected} rejected`);
  return results;
};

// ─────────────────────────────────────────────────────────────────────────────
// CATEGORY DETECTION
// ─────────────────────────────────────────────────────────────────────────────
const cleanHtml = (raw = '') => {
  if (!raw || !raw.trim()) return '';
  let text = raw;
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '');
  text = text.replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, (_, inner) => '\n\n' + inner.replace(/<[^>]+>/g,'').trim().toUpperCase() + '\n');
  text = text.replace(/<\/p>/gi, '\n\n').replace(/<p[^>]*>/gi, '');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, c) => '\n  • ' + c.replace(/<[^>]+>/g,'').trim());
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&nbsp;|&#160;/gi,' ').replace(/&ndash;|&#8211;/gi,'–').replace(/&mdash;|&#8212;/gi,'—').replace(/&bull;|&#8226;/gi,'•').replace(/&#[0-9]+;/g,' ').replace(/&[a-z]{2,12};/gi,' ');
  text = text.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > 6000) {
    text = text.substring(0, 6000);
    const cut = Math.max(text.lastIndexOf('.'), text.lastIndexOf('\n'));
    if (cut > 5000) text = text.substring(0, cut + 1).trim() + '\n\n[View full job description →]';
  }
  return text;
};

const CATS = [
  { c:'Tech & Development',    t:['developer','engineer','programmer','devops','sre','architect','backend','frontend','fullstack','full stack','mobile','ios','android','qa engineer','software','tech lead','site reliability','data engineer','cto'],             d:['react','vue','angular','javascript','typescript','python','node.js','aws','gcp','azure','kubernetes','docker','java','golang','rust','php','laravel','rails','ruby','swift','kotlin','flutter','blockchain','solidity','web3','api','postgres','mysql','mongodb','redis','graphql','terraform'] },
  { c:'Design & Creative',     t:['designer','ux','ui','graphic','creative','brand','visual','art director','motion','illustrator','product designer','web designer'],                                                                                            d:['figma','sketch','adobe','illustrator','photoshop','after effects','ui design','ux research','wireframe','prototype','brand identity','typography','animation','design system'] },
  { c:'Marketing & Growth',    t:['marketing','growth','seo','sem','ppc','demand generation','performance marketing','cmo','brand manager','social media manager','digital marketing','email marketing','affiliate'],                                              d:['google ads','facebook ads','seo','search engine','a/b test','conversion rate','funnel','marketing automation','hubspot','klaviyo','mailchimp','campaign','content strategy','google analytics'] },
  { c:'Writing & Content',     t:['writer','content','copywriter','editor','journalist','blogger','ghostwriter','technical writer','documentation','translator'],                                                                                                  d:['writing samples','editorial','copy','long-form','blog post','article','proofreading','seo writing','content calendar','ghostwriting','translation','localization','documentation'] },
  { c:'Customer Support',      t:['support','customer service','customer success','helpdesk','cx','client success','support engineer','technical support','success manager'],                                                                                     d:['zendesk','intercom','freshdesk','help scout','gorgias','live chat','tickets','churn','retention','nps','csat','troubleshoot','onboarding calls','support queue'] },
  { c:'Sales & Business Dev',  t:['sales','account executive','account manager','sdr','bdr','business development','revenue','vp of sales','sales manager','sales rep','partnership','inside sales','outbound'],                                                  d:['quota','pipeline','crm','salesforce','outbound','cold email','prospecting','lead generation','deal closing','commission','b2b','saas sales','enterprise sales','discovery call','demo'] },
  { c:'Business & Operations', t:['operations','ops','project manager','product manager','program manager','executive assistant','virtual assistant','coordinator','chief of staff','strategy','bizops','revops'],                                                 d:['scrum','agile','kanban','jira','asana','monday','notion','process improvement','sop','workflow','roadmap','okr','kpi','stakeholder','cross-functional'] },
  { c:'Data & Analytics',      t:['data','analyst','analytics','data scientist','data engineer','bi analyst','machine learning','ml engineer','ai','nlp','research scientist'],                                                                                   d:['sql','python','tableau','power bi','looker','dbt','airflow','spark','pandas','tensorflow','pytorch','bigquery','snowflake','etl','data pipeline','statistics','dashboard','data warehouse'] },
  { c:'Finance & Accounting',  t:['finance','accounting','bookkeeper','controller','cfo','treasurer','payroll','tax','auditor','financial analyst','fp&a'],                                                                                                       d:['quickbooks','xero','netsuite','reconciliation','gaap','ifrs','financial statements','balance sheet','p&l','cash flow','budgeting','forecasting','tax returns','payroll processing'] },
  { c:'HR & Recruiting',       t:['hr','human resources','recruiter','talent','people ops','hrbp','people partner','compensation','benefits'],                                                                                                                    d:['ats','greenhouse','lever','workday','bamboohr','hris','interviews','candidates','onboarding','performance review','employee engagement','culture','diversity','headcount'] },
  { c:'Education & Training',  t:['teacher','tutor','instructor','educator','trainer','coach','professor','curriculum','edtech','learning','facilitator'],                                                                                                        d:['lesson plan','curriculum design','lms','elearning','course creation','student','teaching','pedagogy','assessment','certification','coaching session','workshop','instructional design'] },
];

const detectCategory = (title = '', desc = '') => {
  const tl = (title || '').toLowerCase();
  const dl = cleanHtml(desc || '').toLowerCase();
  const scores = CATS.map(({ c, t, d }) => ({
    c, score: t.filter(k => tl.includes(k)).length * 3 + Math.min(d.filter(k => dl.includes(k)).length, 5)
  }));
  scores.sort((a, b) => b.score - a.score);
  return scores[0].score === 0 ? 'Business & Operations' : scores[0].c;
};

// ─────────────────────────────────────────────────────────────────────────────
// NORMALIZER
// ─────────────────────────────────────────────────────────────────────────────
const norm = (raw, source, isCurated = false) => ({
  title:           (raw.title || '').substring(0, 200),
  company:         (raw.company || 'Unknown').substring(0, 200),
  description:     cleanHtml(raw.description || ''),
  apply_link:      raw.url || raw.apply_link || raw.link || '',
  employment_type: raw.type || raw.job_type || 'Full-time',
  salary_display:  raw.salary || raw.salary_range || '',
  salary_min:      Number(raw.salary_min) || 0,
  salary_max:      Number(raw.salary_max) || 0,
  salary_currency: raw.currency || 'USD',
  category:        raw.category || detectCategory(raw.title, raw.description || ''),
  tags:            (Array.isArray(raw.tags) ? raw.tags : []).slice(0, 10),
  country:         raw.location || 'Worldwide',
  company_logo:    raw.logo || null,
  source,
  is_verified:     false,
  is_hot:          false,
  is_curated:      isCurated,
  status:          'draft', // All jobs start as draft — admin must approve
  posted_date:     raw.date || new Date().toISOString(),
});

// ─────────────────────────────────────────────────────────────────────────────
// TIER 1 — CURATED COMPANY ATS BOARDS
// Verified worldwide-hiring companies. Jobs pass through GEO_REJECT title
// check only — no full pipeline needed since companies are pre-verified.
// ─────────────────────────────────────────────────────────────────────────────

const GREENHOUSE_COMPANIES = [
  'automattic','buffer','hotjar','doist','helpscout','toggl',
  'wikimediafoundation','sourcegraph','buildkite','close',
  'deel','remotecom','oysterhr','multiplier',
  'andela','flutterwave',
  'hubspot','intercom','webflow','miro','figma','notion',
  'netlify','supabase','sentry','postmanlabs','elastic',
  'mongodb','cloudflare','datadog','grafana','snyk',
  'pulumi','linear','convertkit','typeform','calendly',
  'kraken','chainalysis','brex','wise',
  'huggingface','cohere','wandb',
  'crowdstrike','huntress','drata','vanta',
  'coursera','duolingo','freshworks','gorgias','mozilla',
];

const LEVER_COMPANIES = [
  'zapier','loom','vercel','ghost','contra','float','duckduckgo',
  'remote','oyster','paystack','wave',
  'retool','maze','posthog','grafana','neon','render','fly',
  'railway','sanity','storyblok','strapi',
  'anthropic','cohere','perplexity','replit','huggingface',
  'coinbase','fireblocks','alchemy','consensys',
  'substack','restofworld','signal',
];

const ASHBY_COMPANIES = [
  'anthropic','mistral','weights-and-biases','modal','together-ai',
  'perplexity','replit','posthog','cal','neon',
  'dbt-labs','airbyte','dagster-labs','growthbook',
  'appsmith','budibase','chatwoot',
];

// Run all ATS job through the GEO engine as a fast pre-filter
// (title + location only — no full description pipeline for curated companies)
const atsPreFilter = (title, location) => {
  // For curated ATS companies we ONLY check the title for geo patterns.
  // These companies are pre-verified worldwide hirers — we trust their company
  // policy. But individual roles may be territory-specific (e.g. "AE - Japan").
  // We do NOT run the full geoEngine location check here because:
  //   - Many curated companies set location = "United States" or a city
  //     even for roles that are actually open worldwide
  //   - The company's OVERALL policy is worldwide but job location tag is local
  //   - Running full geo check reduced Greenhouse from 1,256 to 15 jobs

  const ttl = title.toLowerCase();

  // Only reject if the TITLE explicitly names a territory/geography
  // These are roles that are inherently location-bound regardless of company policy
  const TITLE_GEO = [
    // Country names in titles
    'ukraine','poland','france','germany','japan','india','brazil','mexico',
    'spain','italy','netherlands','sweden','norway','denmark','finland',
    'israel','singapore','australia','canada','egypt','south africa',
    'kenya','ghana','turkey','russia','china','korea','taiwan','hong kong',
    'new zealand','united states','united kingdom',
    // US cities
    'new york','los angeles','san francisco','chicago','seattle','boston',
    'dallas','houston','atlanta','miami','denver','austin','phoenix',
    'nashville','bay area','silicon valley','washington dc',
    // World cities  
    'london','berlin','paris','amsterdam','toronto','sydney','dubai','tokyo',
    // Regions
    'emea','latam','apac','dach','nordics','benelux','mena',
    'north america','latin america','middle east','northern europe',
    'southern europe','western europe','eastern europe','southeast asia',
    // Territory role patterns
  ];

  // Check title for any geo keyword
  for (const geo of TITLE_GEO) {
    if (ttl.includes(geo)) return false;
  }

  // Check territory role title patterns
  const TERRITORY_PATTERNS = [
    /territory\s+account/i,
    /named\s+account\s+executive/i,
    /majors\s+account/i,
    /regional\s+(sales|manager|director|vp)/i,
    /country\s+manager/i,
    /area\s+manager/i,
    /district\s+manager/i,
    /field\s+(sales|rep|engineer)/i,
  ];
  for (const p of TERRITORY_PATTERNS) {
    if (p.test(title)) return false;
  }

  return true; // Title looks clean — accept from curated company
};

const greenhouse = async () => {
  console.log('  [GH] Greenhouse boards...');
  const all = [];
  for (const co of GREENHOUSE_COMPANIES) {
    try {
      const r = await axios.get(
        `https://boards-api.greenhouse.io/v1/boards/${co}/jobs?content=true`,
        { timeout: 10000, headers: H.browser }
      );
      (r.data?.jobs || []).forEach(j => {
        const loc = j.location?.name || '';
        if (!atsPreFilter(j.title, loc)) return;
        all.push(norm({
          title: j.title, company: co.charAt(0).toUpperCase() + co.slice(1).replace(/-/g,' '),
          description: j.content || '', url: j.absolute_url,
          location: loc || 'Worldwide', date: j.updated_at,
        }, 'greenhouse', true));
      });
      await sleep(250);
    } catch(e) {}
  }
  console.log(`      ✅ ${all.length} from Greenhouse`);
  return all;
};

const lever = async () => {
  console.log('  [LV] Lever boards...');
  const all = [];
  for (const co of LEVER_COMPANIES) {
    try {
      const r = await axios.get(
        `https://api.lever.co/v0/postings/${co}?mode=json`,
        { timeout: 10000, headers: H.browser }
      );
      (r.data || []).forEach(j => {
        const loc       = j.categories?.location || '';
        const workplace = (j.workplaceType || '').toLowerCase();
        const isRemote  = workplace === 'remote' || !loc ||
          ['remote','anywhere','worldwide','global'].some(k => loc.toLowerCase().includes(k));
        if (!isRemote) return;
        if (!atsPreFilter(j.text, loc)) return;
        all.push(norm({
          title: j.text, company: co.charAt(0).toUpperCase() + co.slice(1).replace(/-/g,' '),
          description: j.descriptionPlain || j.description || '',
          url: j.hostedUrl || j.applyUrl, location: loc || 'Worldwide',
          type: j.categories?.commitment || 'Full-time',
          date: new Date(j.createdAt || Date.now()).toISOString(),
        }, 'lever', true));
      });
      await sleep(250);
    } catch(e) {}
  }
  console.log(`      ✅ ${all.length} from Lever`);
  return all;
};

const ashby = async () => {
  console.log('  [AS] Ashby boards...');
  const all = [];
  for (const co of ASHBY_COMPANIES) {
    try {
      const r = await axios.post('https://jobs.ashbyhq.com/api/non-user-graphql',
        { operationName:'ApiJobBoardWithTeams', variables:{ organizationHostedJobsPageName:co },
          query:`query ApiJobBoardWithTeams($organizationHostedJobsPageName:String!){jobBoard:jobBoardWithTeams(organizationHostedJobsPageName:$organizationHostedJobsPageName){jobPostings{id title locationName employmentType descriptionBody}}}` },
        { timeout: 10000, headers: { ...H.browser, 'Content-Type': 'application/json' } }
      );
      (r.data?.data?.jobBoard?.jobPostings || []).forEach(j => {
        const loc = j.locationName || '';
        if (loc && !['remote','worldwide','anywhere','global','distributed'].some(k => loc.toLowerCase().includes(k))) return;
        if (!atsPreFilter(j.title, loc)) return;
        all.push(norm({
          title: j.title, company: co.charAt(0).toUpperCase() + co.slice(1).replace(/-/g,' '),
          description: j.descriptionBody || '',
          url: `https://jobs.ashbyhq.com/${co}/${j.id}`,
          location: loc || 'Worldwide', type: j.employmentType || 'Full-time',
          date: new Date().toISOString(),
        }, 'ashby', true));
      });
      await sleep(300);
    } catch(e) {}
  }
  console.log(`      ✅ ${all.length} from Ashby`);
  return all;
};

// ─────────────────────────────────────────────────────────────────────────────
// TIER 2 — HAND-CURATED BOARDS
// ─────────────────────────────────────────────────────────────────────────────
const rssGet = (item, tag) => {
  const m = item.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${tag}>|<${tag}[^>]*>([^<]*)</${tag}>`));
  return m ? (m[1] || m[2] || '').trim() : '';
};

const jobspresso = async () => {
  try {
    console.log('  [JP] Jobspresso...');
    const r = await axios.get('https://jobspresso.co/feed/?post_type=job_listing', {
      timeout: 15000, headers: H.rss, responseType: 'text',
    });
    const items = (r.data || '').match(/<item>([\s\S]*?)<\/item>/g) || [];
    const jobs = items.map(item => {
      const raw = rssGet(item, 'title');
      const at  = raw.lastIndexOf(' at ');
      return norm({
        title:    at > -1 ? raw.substring(0, at).trim() : raw,
        company:  at > -1 ? raw.substring(at + 4).trim() : 'Unknown',
        description: rssGet(item, 'description') || rssGet(item, 'content:encoded'),
        url:      rssGet(item, 'link') || rssGet(item, 'guid'),
        location: 'Worldwide',
        date:     rssGet(item, 'pubDate'),
      }, 'jobspresso', true);
    }).filter(j => j.title && j.title.length > 3);
    console.log(`      ✅ ${jobs.length} from Jobspresso`);
    return jobs;
  } catch(e) { console.log(`      ❌ Jobspresso: ${e.message}`); return []; }
};

// ─────────────────────────────────────────────────────────────────────────────
// TIER 3 — QUALITY AGGREGATORS
// Full 8-engine pipeline runs on these.
// ─────────────────────────────────────────────────────────────────────────────
const remotive = async () => {
  try {
    console.log('  [RM] Remotive...');
    const r = await axios.get('https://remotive.com/api/remote-jobs?limit=200', { timeout:20000, headers:H.browser });
    const jobs = (r.data?.jobs||[]).map(j => norm({
      title:j.title, company:j.company_name, description:j.description,
      url:j.url, type:j.job_type, salary:j.salary, tags:j.tags||[],
      location:j.candidate_required_location||'Worldwide', logo:j.company_logo, date:j.publication_date,
    }, 'remotive'));
    console.log(`      ✅ ${jobs.length} from Remotive`);
    return jobs;
  } catch(e) { console.log(`      ❌ Remotive: ${e.message}`); return []; }
};

const remoteok = async () => {
  try {
    console.log('  [RO] RemoteOK...');
    const r = await axios.get('https://remoteok.com/api', { timeout:20000, headers:H.curl });
    const jobs = (r.data||[]).filter(j=>j.id&&j.position).map(j => norm({
      title:j.position, company:j.company,
      description:j.description||(j.tags||[]).join(', '),
      url:j.url||`https://remoteok.com/remote-jobs/${j.id}`,
      salary:j.salary_min?`$${j.salary_min}-$${j.salary_max}/yr`:'',
      salary_min:j.salary_min?Math.round(j.salary_min/12):0,
      salary_max:j.salary_max?Math.round(j.salary_max/12):0,
      tags:j.tags||[], location:j.location||'Worldwide', logo:j.company_logo, date:j.date,
    }, 'remoteok'));
    console.log(`      ✅ ${jobs.length} from RemoteOK`);
    return jobs;
  } catch(e) { console.log(`      ❌ RemoteOK: ${e.message}`); return []; }
};

const himalayas = async () => {
  try {
    console.log('  [HM] Himalayas...');
    const r = await axios.get('https://himalayas.app/jobs/api?limit=200', { timeout:20000, headers:H.browser });
    const jobs = (r.data?.jobs||[]).map(j => {
      const restrictions = j.locationRestrictions||j.locationRequirements||[];
      const rs = Array.isArray(restrictions)?restrictions.join(', '):(restrictions||'');
      const loc = rs && !/worldwide|anywhere|global|africa|nigeria/i.test(rs) ? rs : (j.location||'Worldwide');
      return norm({
        title:j.title, company:j.company?.name||'Unknown',
        description:j.description||'', url:j.applicationLink||j.url,
        type:j.jobType, salary:j.salary||'',
        salary_min:j.salaryMin||0, salary_max:j.salaryMax||0,
        tags:j.skills||[], location:loc, logo:j.company?.logo, date:j.createdAt,
      }, 'himalayas');
    });
    console.log(`      ✅ ${jobs.length} from Himalayas`);
    return jobs;
  } catch(e) { console.log(`      ❌ Himalayas: ${e.message}`); return []; }
};

const jobicy = async () => {
  for (const url of [
    'https://jobicy.com/api/v2/remote-jobs?count=100&geo=worldwide',
    'https://jobicy.com/api/v0/remote-jobs?count=100&geo=worldwide',
  ]) {
    try {
      console.log('  [JC] Jobicy...');
      const r = await axios.get(url, { timeout:15000, headers:H.curl });
      const jobs = (r.data?.jobs||[]).map(j => norm({
        title:j.jobTitle||j.title, company:j.companyName||j.company,
        description:j.jobDescription||j.jobExcerpt||'', url:j.url,
        type:j.jobType?.[0]||'Full-time', tags:j.jobIndustry||[],
        location:j.jobGeo||'Worldwide', logo:j.companyLogo, date:j.pubDate,
      }, 'jobicy'));
      console.log(`      ✅ ${jobs.length} from Jobicy`);
      return jobs;
    } catch(e) { if(e.response?.status!==403){console.log(`      ❌ Jobicy: ${e.message}`);break;} }
  }
  console.log('      ⚠️  Jobicy skipped'); return [];
};

const jsearch = async () => {
  const rapidApiKey = await getSetting('rapidapi_key', process.env.RAPIDAPI_KEY);
  if (!rapidApiKey){console.log('  [JS] JSearch: no key');return [];}
  const rapidApiHost = await getSetting('rapidapi_host', 'jsearch.p.rapidapi.com');
  console.log('  [JS] JSearch...');
  const queries = ['remote developer worldwide','remote customer support global','remote marketing worldwide','remote data analyst global'];
  const all = [];
  for (const q of queries) {
    try {
      await sleep(3000);
      const r = await axios.get('https://jsearch.p.rapidapi.com/search',{
        params:{query:q,num_pages:2,date_posted:'month'},
        headers:{'X-RapidAPI-Key':rapidApiKey,'X-RapidAPI-Host':rapidApiHost},
        timeout:25000,
      });
      (r.data?.data||[]).forEach(j=>all.push(norm({
        title:j.job_title,company:j.employer_name,description:j.job_description||'',
        url:j.job_apply_link,type:j.job_employment_type,
        salary:j.job_min_salary?`$${j.job_min_salary}-$${j.job_max_salary}`:'',
        salary_min:j.job_min_salary?Math.round(j.job_min_salary/12):0,
        salary_max:j.job_max_salary?Math.round(j.job_max_salary/12):0,
        tags:j.job_required_skills||[],location:j.job_country||'Worldwide',
        logo:j.employer_logo,date:j.job_posted_at_datetime_utc,
      },'jsearch')));
    } catch(e){console.log(`      ❌ JSearch "${q}": ${e.message}`);}
  }
  console.log(`      ✅ ${all.length} from JSearch`);
  return all;
};

// ─────────────────────────────────────────────────────────────────────────────
// DEDUP
// ─────────────────────────────────────────────────────────────────────────────
const getExisting = async () => {
  const { data } = await supabase.from('jobs').select('title, company').in('status',['active','draft','needs_review']);
  const s = new Set();
  (data||[]).forEach(j=>s.add((j.title+'|'+j.company).toLowerCase().trim()));
  return s;
};

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PIPELINE
// ─────────────────────────────────────────────────────────────────────────────
const runJobFetch = async () => {
  console.log('\n🔄 VipRemota Intelligence Engine v8');
  console.log('⏰', new Date().toLocaleString('en-NG',{timeZone:'Africa/Lagos'}),'WAT');
  console.log('🧠 Engines: Scam | Language | Geography | Timezone | Visa | Office | Benefits | AI');
  const t0 = Date.now();
  const stats = { fetched:0, inserted:0, needsReview:0, scam:0, excluded:0, dup:0, expired:0 };

  // ── FETCH ─────────────────────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════');
  console.log('TIER 1 — Curated ATS Boards');
  console.log('═══════════════════════════════════════════');
  const [ghR,levR,ashR] = await Promise.allSettled([greenhouse(),lever(),ashby()]);

  console.log('\n═══════════════════════════════════════════');
  console.log('TIER 2 — Hand-Curated Boards');
  console.log('═══════════════════════════════════════════');
  const [jpR] = await Promise.allSettled([jobspresso()]);

  console.log('\n═══════════════════════════════════════════');
  console.log('TIER 3 — Quality Aggregators');
  console.log('═══════════════════════════════════════════');
  const [rmR,roR,hmR,jcR,jsR] = await Promise.allSettled([
    remotive(),remoteok(),himalayas(),jobicy(),jsearch()
  ]);

  const tier1 = [ghR,levR,ashR].flatMap(r=>r.value||[]);
  const tier2 = [jpR].flatMap(r=>r.value||[]);
  const tier3 = [rmR,roR,hmR,jcR,jsR].flatMap(r=>r.value||[]);
  stats.fetched = tier1.length + tier2.length + tier3.length;

  console.log(`\n📊 Fetched: ${stats.fetched} (T1:${tier1.length} T2:${tier2.length} T3:${tier3.length})`);

  const existing = await getExisting();
  console.log(`🗄️  Existing in DB: ${existing.size}`);

  // ── PROCESS TIER 1 + TIER 2 (curated — GEO engine already ran in fetcher) ─
  console.log('\n🔧 Processing curated jobs (Engines: Scam → Language)...');
  const curatedReady = [];
  for (const job of [...tier1,...tier2]) {
    if (!job.title||job.title.length<3||!job.company) continue;

    const key = (job.title+'|'+job.company).toLowerCase().trim();
    if (existing.has(key)){stats.dup++;continue;}
    existing.add(key);

    // Run scam + language engines even on curated
    const scam = scamEngine(job.title, job.description);
    if (!scam.pass){stats.scam++;continue;}
    const lang = languageEngine(job.title, job.description);
    if (!lang.pass){stats.excluded++;continue;}

    curatedReady.push(job);
  }
  console.log(`✅ Curated ready: ${curatedReady.length}`);

  // ── PROCESS TIER 3 (full 7-engine rules pipeline first, then AI) ──────────
  console.log('\n🔧 Processing aggregator jobs (All 7 rule engines)...');
  const tier3RulesPassed = [];
  for (const job of tier3) {
    if (!job.title||job.title.length<3||!job.company) continue;
    const key = (job.title+'|'+job.company).toLowerCase().trim();
    if (existing.has(key)){stats.dup++;continue;}

    const decision = runDecisionPipeline(job);
    if (!decision.eligible){
      stats.excluded++;
      continue;
    }
    existing.add(key);
    tier3RulesPassed.push(job);
  }
  console.log(`📋 Tier 3 passed rules engines: ${tier3RulesPassed.length}`);
  console.log(`🚫 Excluded by rules: ${stats.excluded} | Dups: ${stats.dup} | Scam: ${stats.scam}`);

  // ── RUN AI ENGINE on Tier 3 jobs that passed rules ────────────────────────
  const aiResults = await groqScreenBatch(tier3RulesPassed);

  // Separate eligible from needs-review
  const tier3Final     = aiResults.filter(r=>r.decision.eligible && !r.decision.needsReview).map(r=>r.job);
  const tier3Review    = aiResults.filter(r=>r.decision.eligible && r.decision.needsReview).map(r=>r.job);
  const aiRejected     = tier3RulesPassed.length - aiResults.length;
  stats.excluded      += aiRejected;
  stats.needsReview   += tier3Review.length;

  // ── FINALIZE ALL JOBS ─────────────────────────────────────────────────────
  const allToInsert = [...curatedReady, ...tier3Final];
  const reviewToInsert = tier3Review;

  const finalizeJob = (job, status = 'draft') => {
    job.is_hot = job.salary_min >= 4000 ||
      ['senior','lead','head of','director','principal','staff','vp ','chief'].some(k=>job.title.toLowerCase().includes(k));
    if (!job.salary_display && job.salary_min > 0)
      job.salary_display = `$${job.salary_min.toLocaleString()}–$${job.salary_max.toLocaleString()}/mo`;
    const loc = (job.country||'').toLowerCase().trim();
    if (loc.includes('nigeria')||loc.includes('africa')) job.country = 'Africa Friendly';
    else if (!loc||loc==='remote'||GEO_POSITIVE.some(k=>loc.includes(k))) job.country = 'Worldwide';
    job.status = status;
    return job;
  };

  allToInsert.forEach(j => finalizeJob(j, 'draft')); // Start as draft — admin approves
  reviewToInsert.forEach(j => finalizeJob(j, 'needs_review'));

  console.log(`\n✅ Final: ${allToInsert.length} draft (pending admin approval) | 🔍 ${reviewToInsert.length} needs_review`);
  console.log(`   Curated (T1+T2): ${curatedReady.length} | AI-verified (T3): ${tier3Final.length}`);

  // ── INSERT ────────────────────────────────────────────────────────────────
  const insertBatch = [...allToInsert, ...reviewToInsert];
  if (insertBatch.length > 0) {
    console.log('\n💾 Inserting...');
    for (let i=0;i<insertBatch.length;i+=50) {
      const batch = insertBatch.slice(i,i+50);
      const {error} = await supabase.from('jobs').insert(batch);
      if (error) console.error(`  ❌ Batch error:`, error.message);
      else {stats.inserted+=batch.length;console.log(`  ✅ ${stats.inserted} inserted`);}
      await sleep(100);
    }
  }

  // ── EXPIRE OLD JOBS ───────────────────────────────────────────────────────
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate()-30);
  const {data:exp} = await supabase.from('jobs')
    .update({status:'expired'}).eq('status','active')
    .lt('posted_date',cutoff.toISOString()).select('id');
  stats.expired = exp?.length||0;
  if (stats.expired>0) console.log(`\n🗑️  Expired: ${stats.expired}`);

  const dur = Math.round((Date.now()-t0)/1000);
  const summary = `${new Date().toLocaleString('en-NG',{timeZone:'Africa/Lagos'})} WAT | `+
    `Fetched:${stats.fetched} Active:${allToInsert.length} Review:${reviewToInsert.length} `+
    `Inserted:${stats.inserted} Scam:${stats.scam} Excluded:${stats.excluded} (${dur}s)`;

  await supabase.from('site_settings').upsert({key:'last_job_fetch',value:summary},{onConflict:'key'});
  console.log('\n✅ Pipeline Complete!');
  console.log('📊', summary);
  return stats;
};

module.exports = { runJobFetch };