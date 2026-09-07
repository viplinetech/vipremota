'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Shared Validators
// All 7 rule-based validation engines. Used by every fetcher.
// Groq AI engine (Engine 8) lives in groqAI.js — only used by Tier 3 sources.
//
// ENGINES:
//   1. Scam Engine       — detect fraudulent listings
//   2. Language Engine   — reject non-English posts
//   3. Geography Engine  — detect location/country/region restrictions
//   4. Timezone Engine   — detect timezone-locked roles
//   5. Visa Engine       — detect work authorization restrictions
//   6. Office Engine     — detect hybrid/onsite/relocation/travel requirements
//   7. Benefits Engine   — detect country-specific employment benefits
//
// DECISION PIPELINE pre-checks (before engines):
//   - Intern/Part-time rejection (not aligned with VipRemota mission)
// ─────────────────────────────────────────────────────────────────────────────

const { GEO_POSITIVE } = require('./normalizer');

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
  const hit  = SCAM_SIGNALS.find(k => text.includes(k));
  if (hit) return { pass: false, reason: `SCAM_SIGNAL: "${hit}"`, confidence: 0 };
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 2 — LANGUAGE ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const LANGUAGE_PATTERNS = {
  czech:      /\b(společnosti|poskytuje|inženýrské|projektové|poradenské|nabídka|hledáme|pracovní|zaměstnanců|požadavky)\b/i,
  german:     /\b(wir suchen|wir bieten|stellenangebot|aufgaben|anforderungen|bewerbung|kenntnisse|gehalt|vollzeit|homeoffice|unternehmen|mitarbeiter|einleitung|unser kunde|tochtergesellschaft|die rolle|das unternehmen|ihre aufgaben|ihr profil|wir sind|du bist|du ubernimmst|du arbeitest|deine aufgaben|dein profil|osterreich|schweiz|deutschkenntnisse|deutschsprachig)\b/i,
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
  const sample = (title + ' ' + desc.substring(0, 800)).toLowerCase();
  for (const [lang, pattern] of Object.entries(LANGUAGE_PATTERNS)) {
    if (pattern.test(sample)) {
      return { pass: false, reason: `NON_ENGLISH: ${lang} detected`, confidence: 0 };
    }
  }
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 3 — GEOGRAPHY ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const COUNTRY_NAMES = [
  'united states','united kingdom','great britain','germany','france',
  'canada','australia','netherlands','sweden','norway','denmark','finland',
  'switzerland','austria','belgium','ireland','spain','italy','portugal',
  'poland','ukraine','russia','israel','singapore','japan','china',
  'south korea','taiwan','hong kong','new zealand','india','brazil',
  'mexico','argentina','colombia','chile','peru','egypt','south africa',
  'kenya','ghana','senegal','ethiopia','tanzania','rwanda',
  'usa','uk','eu','uae','gcc',
];

const US_CITIES = [
  'new york','los angeles','san francisco','chicago','seattle','boston',
  'dallas','houston','atlanta','miami','denver','austin','phoenix',
  'nashville','portland','minneapolis','detroit','philadelphia',
  'san jose','san diego','washington dc','washington d.c.',
  'bay area','silicon valley','new england',
];

const WORLD_CITIES = [
  'london','berlin','paris','amsterdam','toronto','sydney','melbourne',
  'dubai','tokyo','singapore city','tel aviv','bangalore','mumbai',
  'stockholm','oslo','copenhagen','helsinki','zurich','vienna','brussels',
  'madrid','rome','warsaw','kyiv','bucharest','istanbul','cairo',
];

const GEO_REGIONS = [
  'emea','latam','apac','dach','nordics','benelux','mena',
  'north america','latin america','south america','middle east',
  'southeast asia','south asia','east asia','greater china',
  'northern europe','southern europe','western europe','eastern europe',
  'central europe','uk & ireland','uk and ireland',
  'asia pacific','asia-pacific','sub-saharan','sub saharan',
];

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
  const loc  = location.toLowerCase().trim();
  const ttl  = title.toLowerCase();
  const body = desc.toLowerCase();
  const all  = loc + ' ' + ttl + ' ' + body;

  // Check 1: location field must be worldwide-positive or blank/remote
  if (loc && loc !== 'remote' && loc !== 'remote job' && loc !== 'remote work') {
    const hasPositive = GEO_POSITIVE.some(k => loc.includes(k));
    if (!hasPositive) {
      return { pass: false, reason: `GEO_LOCATION_FIELD: "${location}"`, confidence: 5 };
    }
    if (/remote\s*[-–,]\s*(us|usa|uk|eu|ca|au|de|fr|nl|in|sg|jp)\b/i.test(loc)) {
      return { pass: false, reason: `GEO_REMOTE_RESTRICTED: "${location}"`, confidence: 5 };
    }
  }

  // Check 2: country names in location field
  for (const country of COUNTRY_NAMES) {
    if (loc.includes(country) && !GEO_POSITIVE.some(k => loc.includes(k))) {
      return { pass: false, reason: `GEO_COUNTRY_IN_LOCATION: "${country}"`, confidence: 5 };
    }
  }

  // Check 3: geographic regions in title or location
  for (const region of GEO_REGIONS) {
    if (ttl.includes(region) || loc.includes(region)) {
      return { pass: false, reason: `GEO_REGION: "${region}" in title/location`, confidence: 5 };
    }
  }

  // Check 4: country names in title
  for (const country of COUNTRY_NAMES) {
    if (ttl.includes(country)) {
      return { pass: false, reason: `GEO_COUNTRY_IN_TITLE: "${country}"`, confidence: 5 };
    }
  }

  // Check 5: cities in title
  for (const city of [...US_CITIES, ...WORLD_CITIES]) {
    if (ttl.includes(city)) {
      return { pass: false, reason: `GEO_CITY_IN_TITLE: "${city}"`, confidence: 5 };
    }
  }

  // Check 6: territory/regional role title patterns
  for (const pattern of TERRITORY_TITLE_PATTERNS) {
    if (pattern.test(title)) {
      return { pass: false, reason: `GEO_TERRITORY_ROLE: "${title}"`, confidence: 10 };
    }
  }

  // Check 7: location restrictions in description body
  const DESC_GEO_PATTERNS = [
    /\b(must\s+be\s+based\s+in|must\s+be\s+located\s+in|must\s+live\s+in|must\s+reside\s+in)\b/i,
    /\b(only\s+open\s+to|only\s+available\s+to|only\s+for\s+candidates\s+in)\b/i,
    /\b(restricted\s+to\s+residents\s+of|citizens\s+of|nationals\s+of)\b/i,
    /\b(applicants\s+must\s+be\s+in|candidates\s+must\s+be\s+in)\b/i,
    /\b(hiring\s+in|recruiting\s+in|accepting\s+applications\s+from)\s+the\s+(us|uk|eu)\b/i,
    /\b(job\s+location|work\s+location|office\s+location|position\s+location)\s*[:\-–]\s*[a-z]{3,}/i,
    // Catches "remote from EU" style patterns
    /\bremote\s+(from|in|within)\s+(eu|europe|uk|us|usa|canada|australia)\b/i,
    /\b(eu|europe|european)\s+(citizens?|residents?|candidates?)\s+only\b/i,
    /\bonly\s+(eu|european|uk|us|american)\s+(citizens?|residents?|candidates?)\b/i,
    /\b(european\s+countries|european\s+market|european\s+media|austrian\s+market|german\s+market|dach\s+market|dach\s+region)\b/i,
    /\bactive\s+in\s+\d+\s+european\b/i,
  ];

  const hasPositiveInDesc = GEO_POSITIVE.some(k => body.includes(k));

  for (const pattern of DESC_GEO_PATTERNS) {
    const match = body.match(pattern);
    if (match && !hasPositiveInDesc) {
      return { pass: false, reason: `GEO_RESTRICTION_IN_DESC: "${match[0].substring(0, 60)}"`, confidence: 15 };
    }
  }

  // Also scan title for restriction patterns
  const TITLE_RESTRICTION = [
    /\bremote\s+(from|in|within)\s+(eu|europe|uk|us|usa|canada|australia)\b/i,
    /\b(eu|europe|uk|us)\s+only\b/i,
  ];
  for (const pattern of TITLE_RESTRICTION) {
    if (pattern.test(title)) {
      return { pass: false, reason: `GEO_RESTRICTION_IN_TITLE: "${title.substring(0, 60)}"`, confidence: 5 };
    }
  }

  // Check 8: city-based company pattern in description
  const CITY_BASED = /\b[A-Z][a-z]{2,20}-based\s+(company|firm|startup|team|organization)\b/;
  if (CITY_BASED.test(desc) && !hasPositiveInDesc) {
    return { pass: false, reason: 'GEO_CITY_BASED_COMPANY', confidence: 20 };
  }

  // Boost: has explicit worldwide/Africa signal
  const hasStrongPositive = GEO_POSITIVE.slice(0, 10).some(k => all.includes(k));
  const boost = hasStrongPositive ? 20 : 0;

  return { pass: true, confidenceBoost: boost };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 4 — TIMEZONE ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const TZ_REQUIRED_PATTERNS = [
  /\b(required\s+timezone|timezone\s+required|must\s+work\s+in)\s*[:\-]?\s*(est|pst|cst|mst|cet|cest|aest|jst)\b/i,
  /\b(working\s+hours|business\s+hours|core\s+hours)\s*(must\s+be\s+|are\s+)?(in\s+)?(est|pst|cst|mst|cet|cest|aest)\b/i,
  /\b(available\s+during|online\s+during)\s+(us|north\s+america|european|uk)\s+(business\s+hours|working\s+hours)\b/i,
  /\bmust\s+(overlap\s+with|be\s+available\s+for)\s+(us|north\s+america|european|uk)\s+(hours|timezone|time\s+zone)\b/i,
  /\b(us\s+west\s+coast\s+hours|us\s+east\s+coast\s+hours|pacific\s+time\s+hours|eastern\s+time\s+hours|schedule\s*:\s*u\.s\.)\b/i,
  /\bschedule\s*[:\-]\s*(us|u\.s\.)\s+(west|east|pacific|eastern|central|mountain)\b/i,
];

const timezoneEngine = (desc = '') => {
  for (const pattern of TZ_REQUIRED_PATTERNS) {
    const match = desc.match(pattern);
    if (match) {
      return { pass: false, reason: `TIMEZONE_REQUIRED: "${match[0].substring(0, 80)}"`, confidence: 10 };
    }
  }
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 5 — VISA ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const VISA_HARD_SIGNALS = [
  'authorized to work in','work authorization required','eligible to work in',
  'right to work in','employment authorization','must be authorized',
  'must have work authorization','must be eligible to work',
  'visa sponsorship not available','we do not sponsor','cannot sponsor',
  'do not sponsor','not able to sponsor','unable to provide sponsorship',
  'no visa sponsorship','sponsorship unavailable','not offering sponsorship',
  'cannot provide visa','unable to provide visa','not providing sponsorship',
  'we are unable to sponsor','not offer sponsorship','sponsorship not provided',
  'security clearance required','ts/sci','secret clearance','active clearance',
  'must hold clearance','clearance required','clearance is required',
  'must have ssn','social security number required','i-9 verification',
  'e-verify','everify','e verify',
  'must be a us citizen','must be a citizen','citizenship required',
  'permanent resident required','green card required','us permanent resident',
  'work permit required','valid work permit','work permit for',
  'employment authorization document',
];

const visaEngine = (desc = '') => {
  const text = desc.toLowerCase();
  const hit  = VISA_HARD_SIGNALS.find(k => text.includes(k));
  if (hit) return { pass: false, reason: `VISA_RESTRICTION: "${hit}"`, confidence: 0 };
  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 6 — OFFICE ENGINE
// Detects: hybrid, onsite, relocation, travel, transport, shift requirements
// ─────────────────────────────────────────────────────────────────────────────
const officeEngine = (desc = '', title = '') => {
  const text = (desc + ' ' + title).toLowerCase();

  // Hybrid detection
  const HYBRID = /\b(hybrid\s+role|hybrid\s+work|hybrid\s+model|hybrid\s+position|hybrid\s+schedule|hybrid\s+working|hybrid\s+arrangement|partially\s+remote|semi.remote|blended\s+work)\b/i;
  if (HYBRID.test(text)) return { pass: false, reason: 'OFFICE_HYBRID_ROLE', confidence: 5 };

  // Days in office
  const DAYS_IN_OFFICE = /\b(\d+)\s+days?\s+(per\s+week\s+)?(in|at)\s+(the\s+)?office\b/i;
  const dMatch = text.match(DAYS_IN_OFFICE);
  if (dMatch) return { pass: false, reason: `OFFICE_DAYS_REQUIRED: "${dMatch[0]}"`, confidence: 5 };

  // Office attendance requirement
  const OFFICE_REQ = /\b(office\s+attendance\s+required|in.office\s+days?|onsite\s+requirement|must\s+be\s+onsite|must\s+be\s+in\s+(the\s+)?office|in.person\s+required|on.?site\s+mandatory|regular\s+office)\b/i;
  if (OFFICE_REQ.test(text)) return { pass: false, reason: 'OFFICE_ATTENDANCE_REQUIRED', confidence: 5 };

  // Commute requirement
  const COMMUTE = /\b(must\s+be\s+able\s+to\s+commute|commuting\s+distance|able\s+to\s+travel\s+to\s+(the\s+)?office|office\s+visits?\s+required|quarterly\s+office|monthly\s+office)\b/i;
  if (COMMUTE.test(text)) return { pass: false, reason: 'OFFICE_COMMUTE_REQUIRED', confidence: 10 };

  // Relocation requirement
  const RELOCATION = /\b(relocation\s+(required|assistance|package|support|allowance)|must\s+(be\s+willing\s+to|agree\s+to)\s+relocate|willing\s+to\s+relocate|open\s+to\s+relocation|relocation\s+to)\b/i;
  if (RELOCATION.test(text)) return { pass: false, reason: 'OFFICE_RELOCATION_REQUIRED', confidence: 5 };

  // Travel requirement — signals physical presence needed. Bounded, infrequent
  // travel ("twice a year", "1-2 times annually", "quarterly offsite") is
  // normal even for genuinely fully-remote, globally-distributed companies,
  // so only open-ended or clearly frequent travel language should disqualify.
  const TRAVEL_BOUNDED = /\b(willingness\s+to\s+travel|ability\s+to\s+travel|must\s+travel)\b[^.;]{0,60}\b(once|twice|\d+\s*(times?|x))\b[^.;]{0,20}\b(a|per|each|every)\s+(year|annum|quarter)\b/i;
  const TRAVEL_REQ = /\b(willingness\s+to\s+travel|travel\s+up\s+to\s+\d+\s*%|travel\s+required|frequent\s+travel|must\s+travel|ability\s+to\s+travel|up\s+to\s+\d+\s*%\s+travel)\b/i;
  if (TRAVEL_REQ.test(text) && !TRAVEL_BOUNDED.test(text)) return { pass: false, reason: 'OFFICE_TRAVEL_REQUIRED', confidence: 10 };

  // Transportation/driving requirement — signals physical local presence
  const TRANSPORT_REQ = /\b(valid\s+driver'?s?\s+licen[sc]e|reliable\s+transportation|own\s+vehicle|personal\s+vehicle|must\s+drive|ability\s+to\s+drive|access\s+to\s+a\s+vehicle)\b/i;
  if (TRANSPORT_REQ.test(text)) return { pass: false, reason: 'OFFICE_TRANSPORT_REQUIRED', confidence: 10 };

  // Shift/onsite signals — nights, weekends, assignment location
  const SHIFT_SIGNALS = /\b(assignment\s+location|shift\s+work|night\s+shift|weekend\s+shift|frequent\s+nights|frequent\s+weekends|nights\s+and\s+weekends|flexible\s+hours\s+including\s+(frequent|nights|weekends))\b/i;
  if (SHIFT_SIGNALS.test(text)) return { pass: false, reason: 'OFFICE_SHIFT_ONSITE', confidence: 10 };

  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// ENGINE 7 — BENEFITS ENGINE
// ─────────────────────────────────────────────────────────────────────────────
const BENEFITS_HARD = [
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
  'statutory sick pay','ssp entitlement',
  'national insurance contributions','national insurance number','ni number',
  'workplace pension auto-enrolment','auto-enrolment pension',
  'statutory maternity pay','statutory paternity pay',
  'salary sacrifice pension','death in service benefit',
  'canada pension plan','cpp contributions',
  'employment insurance','ei premiums','ei contributions',
  'rrsp matching','rrsp contribution','tfsa contribution',
  'superannuation','super guarantee','super fund',
  'annual leave loading','long service leave',
  'fair work act','fringe benefits tax',
  'sozialversicherung','rentenversicherung','krankenversicherung',
  'betriebliche altersversorgung','vermögenswirksame leistungen',
  'vakantiegeld','8% holiday pay','8% vakantietoeslag',
];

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
  const text    = desc.toLowerCase();
  const hardHit = BENEFITS_HARD.find(k => text.includes(k));
  if (hardHit) return { pass: false, reason: `BENEFITS_COUNTRY_LOCKED: "${hardHit}"`, confidence: 0 };

  const clusterCount = BENEFITS_CLUSTER.filter(k => text.includes(k)).length;
  if (clusterCount >= 2) {
    const hits = BENEFITS_CLUSTER.filter(k => text.includes(k)).slice(0, 3);
    return { pass: false, reason: `BENEFITS_CLUSTER(${clusterCount}): ${hits.join(', ')}`, confidence: 5 };
  }

  return { pass: true };
};

// ─────────────────────────────────────────────────────────────────────────────
// DECISION PIPELINE
// Runs all 7 engines in sequence. Returns structured decision + confidence.
// isTier1 = true → skip geo/timezone/visa/office/benefits (curated companies)
// ─────────────────────────────────────────────────────────────────────────────
const CONFIDENCE_THRESHOLD = 40;

const runDecisionPipeline = (job, isTier1 = false) => {
  const title = job.title       || '';
  const desc  = job.description || '';
  const loc   = job.country     || job.location || '';

  let confidence = 60;
  const evidence = [];

  // ── PRE-CHECK: Intern / Part-time roles ───────────────────────────────────
  // VipRemota's mission is full-time foreign-currency remote work.
  // Intern and part-time roles don't serve Nigerian professionals' income goals.
  // This is a platform policy — not a scam signal.
  const INTERN_PARTTIME = /\b(intern|internship|part.time|part\s+time)\b/i;
  if (INTERN_PARTTIME.test(title)) {
    return {
      eligible: false,
      reason:   `INTERN_OR_PARTTIME: "${title}"`,
      confidence: 0,
      evidence: ['INTERN_OR_PARTTIME'],
    };
  }

  // Engine 1 — Scam (runs on everything)
  const scam = scamEngine(title, desc);
  if (!scam.pass) return { eligible: false, reason: scam.reason, confidence: 0, evidence: [scam.reason] };

  // Engine 2 — Language (runs on everything)
  const lang = languageEngine(title, desc);
  if (!lang.pass) return { eligible: false, reason: lang.reason, confidence: 0, evidence: [lang.reason] };

  // Engines 3-7 skipped for Tier 1 (curated ATS companies already verified)
  if (isTier1) {
    return { eligible: true, reason: 'TIER1_CURATED', confidence: 90, evidence: ['CURATED_SOURCE'] };
  }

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

  confidence = Math.min(95, confidence);
  return {
    eligible:    true,
    reason:      'ALL_ENGINES_PASSED',
    confidence,
    evidence,
    needsReview: confidence < CONFIDENCE_THRESHOLD,
  };
};

module.exports = {
  scamEngine,
  languageEngine,
  geoEngine,
  timezoneEngine,
  visaEngine,
  officeEngine,
  benefitsEngine,
  runDecisionPipeline,
  CONFIDENCE_THRESHOLD,
};