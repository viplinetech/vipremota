'use strict';

const jwt = require('jsonwebtoken');

// ─────────────────────────────────────────────────────────────────────────────
// Effective-plan computation — mirrors the pattern already used in
// cvController.js's checkCVLimit: an expired plan is treated as the lowest
// tier IN MEMORY, per request, with no DB write. This module extends that
// same idea one step further: 'free' is the tier for anyone with no active
// paid/trial plan at all (expired, never subscribed, or not logged in).
// ─────────────────────────────────────────────────────────────────────────────

// Pure — given a stored plan + expiry, what should this request be treated as.
const getEffectivePlan = (subscription_plan, subscription_expires) => {
  if (!subscription_plan) return 'free';
  const expires = subscription_expires ? new Date(subscription_expires) : null;
  if (!expires || expires < new Date()) return 'free';
  return subscription_plan; // trial/basic/pro/elite, currently active
};

// For PUBLIC routes with no `protect` middleware — tries to read a token if
// present but never rejects the request. No/invalid/expired token, or no
// matching user, all resolve to 'free' — same treatment as an expired plan.
const getRequesterEffectivePlan = async (req, supabase) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return 'free';

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const { data: user } = await supabase
      .from('users')
      .select('subscription_plan, subscription_expires')
      .eq('id', decoded.id)
      .single();

    if (!user) return 'free';
    return getEffectivePlan(user.subscription_plan, user.subscription_expires);
  } catch (e) {
    return 'free';
  }
};

// Strips company/apply identity from job rows when the requester is on the
// Free tier. Title, description, salary, category, tags all stay visible —
// only the "who is this and how do I apply" fields are redacted.
const redactJobsForFreeTier = (jobs, isFree) => (jobs || []).map(j => isFree ? ({
  ...j,
  company: null,
  company_logo: null,
  apply_link: null,
  source_url: null,
  is_gated: true,
}) : { ...j, is_gated: false });

module.exports = { getEffectivePlan, getRequesterEffectivePlan, redactJobsForFreeTier };
