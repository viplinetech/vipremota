// Shared plan feature-comparison table - used by PricingPage.js (marketing
// comparison table) and UserDashboard.js (downgrade feature-loss warning).
// Keep this the single source of truth so the two never drift apart.
export const PLAN_ORDER = ['free', 'basic', 'pro', 'elite'];

export const COMPARE = [
  { feature: 'Job Matches',            free: '✓ (7 days)',  basic: '✓',         pro: '✓',           elite: '✓' },
  { feature: 'Saved Jobs',             free: 'Unlimited',   basic: 'Unlimited',  pro: 'Unlimited',   elite: 'Unlimited' },
  { feature: 'Email Job Alerts',       free: '✓',           basic: '✓',          pro: '✓ Priority',  elite: '✓ Dedicated' },
  { feature: 'AI CV Builder',          free: '2 (7-day trial)',  basic: '5/month',      pro: '30/month',   elite: '60/month' },
  { feature: 'Cover Letter Builder',   free: '1 (7-day trial)',  basic: '3/month',      pro: '15/month',   elite: '30/month' },
  { feature: 'LinkedIn Optimizer',     free: '✓ (7 days)',  basic: '✗',          pro: '✓',           elite: '✓' },
  { feature: 'Upwork Optimizer',       free: '✗',           basic: '✗',          pro: '✗',           elite: '✓' },
  { feature: 'Referral Credits',       free: '✗',           basic: '✓',          pro: '✓',           elite: '✓' },
  { feature: 'Zoom Coaching',          free: '✗',           basic: '✗',          pro: '✗',           elite: 'Monthly' },
  { feature: 'Verified Badge',         free: '✗',           basic: '✗',          pro: '✗',           elite: '✓' },
];

// A feature "value" reads as worse if it's ✗ where the other plan has
// something, or lacks a qualifier the other plan has (Priority/Dedicated/
// Unlimited/Monthly) - good enough heuristic for a downgrade warning list,
// doesn't need to be perfectly exhaustive.
const isWorse = (fromVal, toVal) => {
  if (fromVal === toVal) return false;
  if (toVal.includes('✗') && !fromVal.includes('✗')) return true;
  if (fromVal.includes('Unlimited') && !toVal.includes('Unlimited')) return true;
  if (fromVal.includes('Priority') && !toVal.includes('Priority')) return true;
  if (fromVal.includes('Dedicated') && !toVal.includes('Dedicated')) return true;
  if (fromVal.includes('Monthly') && !toVal.includes('Monthly')) return true;
  return false;
};

// Returns the list of feature names the user would lose moving from
// `fromPlan` to `toPlan` (both lowercase plan ids matching COMPARE's keys).
export const getLostFeatures = (fromPlan, toPlan) => {
  return COMPARE
    .filter(row => isWorse(row[fromPlan] || '✗', row[toPlan] || '✗'))
    .map(row => ({ feature: row.feature, from: row[fromPlan], to: row[toPlan] }));
};
