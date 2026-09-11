// One-off repair for the silent-activation-failure bug fixed in
// paymentController.js (commit ab664f5): before that fix, a payment could
// go through Flutterwave successfully, but if the users-table write that
// activates the plan failed for any reason, nothing surfaced the error -
// the user was left showing 'trial' forever despite having an 'active'
// row in the subscriptions table. That fix only stops it happening to
// *future* payments; this script finds and corrects anyone it already
// happened to.
//
// Usage (run on the server, where SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
// are set in the environment):
//   node backend/scripts/fixStuckTrialUsers.js            (dry run - report only)
//   node backend/scripts/fixStuckTrialUsers.js --apply    (actually fix them)
'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const supabase = require('../config/db');

const APPLY = process.argv.includes('--apply');

(async () => {
  console.log(`Running in ${APPLY ? 'APPLY' : 'DRY RUN'} mode.\n`);

  // Every subscription Flutterwave/wallet ever marked 'active' - this is
  // the source of truth for "this user really did pay for this plan".
  const { data: activeSubs, error: subsErr } = await supabase
    .from('subscriptions')
    .select('user_id, plan, billing_period, status, started_at, expires_at')
    .eq('status', 'active')
    .order('started_at', { ascending: true }); // oldest first, so latest wins when we fold by user below

  if (subsErr) {
    console.error('Could not read subscriptions table:', subsErr.message);
    process.exit(1);
  }

  // Fold to each user's MOST RECENT active subscription record (a user can
  // have several over time - only the latest one should currently apply).
  const latestByUser = new Map();
  for (const row of activeSubs || []) {
    latestByUser.set(row.user_id, row); // later rows in the ascending-ordered list overwrite earlier ones
  }

  console.log(`Found ${latestByUser.size} user(s) with an active subscription record.\n`);

  let checked = 0, mismatched = 0, fixed = 0, skippedExpired = 0;
  const mismatchReport = [];

  for (const [userId, sub] of latestByUser) {
    checked++;
    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, email, name, subscription_plan, subscription_expires, pending_plan')
      .eq('id', userId)
      .single();

    if (userErr || !user) {
      console.warn(`  ⚠ Could not load user ${userId} (${userErr?.message || 'not found'}) - skipping.`);
      continue;
    }

    // If the subscription record itself has already lapsed, don't touch this
    // user - a real, later expiry is not this script's business.
    if (sub.expires_at && new Date(sub.expires_at) < new Date()) {
      skippedExpired++;
      continue;
    }

    const planMismatch   = user.subscription_plan !== sub.plan;
    const expiryMismatch = !user.subscription_expires
      || new Date(user.subscription_expires).getTime() !== new Date(sub.expires_at).getTime();

    if (!planMismatch && !expiryMismatch) continue; // already correct, nothing to do

    mismatched++;
    mismatchReport.push({
      email: user.email,
      was_plan: user.subscription_plan,
      was_expires: user.subscription_expires,
      should_be_plan: sub.plan,
      should_be_expires: sub.expires_at,
    });

    if (APPLY) {
      const { error: fixErr } = await supabase.from('users').update({
        subscription_plan:    sub.plan,
        billing_period:       sub.billing_period || 'monthly',
        subscription_expires: sub.expires_at,
        pending_plan:         null,
        updated_at:           new Date().toISOString(),
      }).eq('id', userId);

      if (fixErr) {
        console.error(`  ❌ Failed to fix ${user.email}:`, fixErr.message);
      } else {
        fixed++;
        console.log(`  ✅ Fixed ${user.email}: '${user.subscription_plan}' → '${sub.plan}' (expires ${sub.expires_at})`);
      }
    }
  }

  console.log(`\n── Summary ──`);
  console.log(`Checked:            ${checked}`);
  console.log(`Already correct:    ${checked - mismatched - skippedExpired}`);
  console.log(`Expired since paid: ${skippedExpired} (left alone - not this bug)`);
  console.log(`Mismatched found:   ${mismatched}`);
  if (APPLY) {
    console.log(`Fixed:              ${fixed}`);
  } else if (mismatched > 0) {
    console.log(`\nMismatches (not yet fixed - re-run with --apply to correct):`);
    mismatchReport.forEach(m => {
      console.log(`  - ${m.email}: showing '${m.was_plan}' (expires ${m.was_expires || 'none'}), should be '${m.should_be_plan}' (expires ${m.should_be_expires})`);
    });
    console.log(`\nRe-run as: node backend/scripts/fixStuckTrialUsers.js --apply`);
  } else {
    console.log(`\nNo one is affected - every active subscription already matches its user record.`);
  }

  process.exit(0);
})().catch(err => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
