const axios   = require('axios');
const crypto  = require('crypto');
const jwt     = require('jsonwebtoken');
const supabase = require('../config/db');
const { notifyUser } = require('../utils/notify');

// ── Helper: load all relevant site_settings in one query ─────────────────────
const loadSettings = async () => {
  const { data, error } = await supabase
    .from('site_settings')
    .select('key, value')
    .in('key', [
      // Plans & pricing
      'plans_json',
      // Discounts
      'quarterly_discount_pct',
      'annual_discount_pct',
      'coupon_discount_pct',
      'coupon_commission_pct',
      // Commission
      'default_commission',
      'commission_method',
      // Branding for Flutterwave
      'site_name',
      'company_name',
      'logo_url',
      'app_icon_url',
      // Payment config
      'payment_redirect_url',
      'frontend_url',
      // API keys (read from DB if admin saved them)
      'flw_secret_key',
      'flw_public_key',
    ]);

  if (error) console.error('[loadSettings] Error:', error.message);

  const s = {};
  (data || []).forEach(r => { s[r.key] = r.value; });

  // Parse plans_json
  if (s.plans_json && typeof s.plans_json === 'string') {
    try { s.plans_json = JSON.parse(s.plans_json); } catch (e) { s.plans_json = {}; }
  }

  return s;
};

// ── Helper: has this user ever had an activated (paid) subscription before? ──
// Used to restrict the coupon discount + influencer attribution to a user's
// very first-ever paid subscription — not renewals, not later purchases.
const hasPriorSubscription = async (userId) => {
  const { data } = await supabase
    .from('subscriptions')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'active')
    .limit(1);
  return !!(data && data.length);
};

// ── Helper: credit influencer commission on a successful payment ─────────────
// First-ever coupon-driven payment: attributes the user to the influencer
// permanently (users.referred_by_influencer_id) and pays commission.
// Later renewals: only pays commission if commission_method is 'monthly' —
// no coupon re-entry required, no discount reapplied.
const creditInfluencerCommission = async (userId, subRecord, amountPaid, now, s) => {
  try {
    const { data: user } = await supabase
      .from('users')
      .select('referred_by_influencer_id')
      .eq('id', userId)
      .single();

    const isFirstAttribution = !user?.referred_by_influencer_id && !!(subRecord.coupon_code && subRecord.influencer_id);
    const isRecurring        = !!user?.referred_by_influencer_id && s.commission_method === 'monthly';
    if (!isFirstAttribution && !isRecurring) return;

    const influencerId = isFirstAttribution ? subRecord.influencer_id : user.referred_by_influencer_id;

    const { data: inf } = await supabase
      .from('influencer_profiles')
      .select('user_id, commission_rate, available_balance, total_earnings, total_referrals, active_referrals')
      .eq('id', influencerId)
      .single();
    if (!inf) return;

    // Per-influencer rate set on approval takes precedence over the site-wide default
    const commPct    = Number(inf.commission_rate || s.coupon_commission_pct || s.default_commission || 15) / 100;
    const commission = Math.round(amountPaid * commPct);

    const update = {
      available_balance: (inf.available_balance || 0) + commission,
      total_earnings:    (inf.total_earnings    || 0) + commission,
      updated_at:        now,
    };
    if (isFirstAttribution) {
      update.total_referrals  = (inf.total_referrals  || 0) + 1;
      update.active_referrals = (inf.active_referrals || 0) + 1;
    }
    await supabase.from('influencer_profiles').update(update).eq('id', influencerId);

    if (isFirstAttribution) {
      await supabase.from('users').update({ referred_by_influencer_id: influencerId }).eq('id', userId);
    }

    if (inf.user_id) {
      await notifyUser(inf.user_id, {
        type: 'referral_converted',
        title: `💰 Commission Earned: ₦${commission.toLocaleString('en-NG')}`,
        message: isFirstAttribution
          ? `Someone subscribed using coupon ${subRecord.coupon_code}. You earned ₦${commission.toLocaleString('en-NG')} commission!`
          : `Your referral renewed their subscription. You earned ₦${commission.toLocaleString('en-NG')} commission!`,
      });
    }
  } catch (e) { console.error('[creditInfluencerCommission] Error:', e.message); }
};

// ─────────────────────────────────────────────────────────────────────────────
const initializePayment = async (req, res) => {
  try {
    // 1. Resolve user from email
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id, name, email, credits')
      .eq('email', req.user.email)
      .single();

    if (userErr || !userRow) {
      return res.status(404).json({ message: 'User not found' });
    }
    const userId = userRow.id;

    const { plan, billing_period = 'monthly', coupon_code } = req.body;

    // 2. Load ALL settings from DB
    const s = await loadSettings();

    const plansJson    = s.plans_json || {};
    const validPlans   = Object.keys(plansJson).filter(k => plansJson[k]?.price);
    const validPeriods = ['monthly', 'quarterly', 'annual'];

    if (!validPlans.includes(plan)) {
      return res.status(400).json({
        message: `Invalid plan "${plan}". Available plans: ${validPlans.join(', ')}`,
      });
    }
    if (!validPeriods.includes(billing_period)) {
      return res.status(400).json({ message: 'Invalid billing period.' });
    }

    // 3. Plan details — 100% from admin site_settings
    const planData  = plansJson[plan] || {};
    const planPrice = Number(planData.price);
    const planName  = planData.name || plan.charAt(0).toUpperCase() + plan.slice(1) + ' Plan';

    if (!planPrice || planPrice <= 0) {
      return res.status(400).json({
        message: `Price for "${plan}" plan is not configured. Please ask admin to set it in Settings → Pricing.`,
      });
    }

    // 4. Discounts — from admin settings, default 0 if not set
    const quarterlyDisc  = Number(s.quarterly_discount_pct || 0) / 100;
    const annualDisc     = Number(s.annual_discount_pct    || 0) / 100;

    // 5. Billing period multiplier
    const PERIOD_MONTHS  = { monthly: 1, quarterly: 3, annual: 12 };
    const months         = PERIOD_MONTHS[billing_period];
    const periodDisc     = billing_period === 'quarterly' ? quarterlyDisc
                         : billing_period === 'annual'    ? annualDisc : 0;

    // 6. Coupon validation — only valid on a user's very first-ever paid subscription.
    // Each influencer can carry her own discount_pct set at approval time,
    // overriding the platform default (site_settings.coupon_discount_pct)
    // — falls back to the default only if she was never given a custom one.
    let couponValid       = false;
    let couponInfluencerId = null;
    let couponDiscPct     = Number(s.coupon_discount_pct || 10) / 100;
    if (coupon_code && !(await hasPriorSubscription(userId))) {
      const { data: inf } = await supabase
        .from('influencer_profiles')
        .select('id, status, discount_pct')
        .eq('coupon_code', coupon_code.toUpperCase().trim())
        .eq('status', 'active')
        .single();
      if (inf) {
        couponValid        = true;
        couponInfluencerId = inf.id;
        if (inf.discount_pct !== null && inf.discount_pct !== undefined) {
          couponDiscPct = Number(inf.discount_pct) / 100;
        }
      }
    }

    // 7. Calculate amounts
    const originalAmount  = planPrice * months;
    const afterPeriodDisc = Math.round(originalAmount * (1 - periodDisc));
    const finalAmount     = couponValid
      ? Math.round(afterPeriodDisc * (1 - couponDiscPct))
      : afterPeriodDisc;
    const saving          = originalAmount - finalAmount;

    // 8. Branding from admin settings
    const siteName    = s.site_name   || 'VipRemota';
    const logoUrl     = s.logo_url    || s.app_icon_url || process.env.APP_LOGO_URL || '';
    const redirectUrl = s.payment_redirect_url || process.env.PAYMENT_REDIRECT_URL || 'http://localhost:3000/payment/verify';

    // 9. Flutterwave keys — from DB first, then env fallback
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;
    if (!flwSecretKey) {
      return res.status(500).json({ message: 'Flutterwave secret key not configured.' });
    }

    // 10. Build txRef and description
    const txRef      = `vipremota-${userId}-${plan}-${billing_period}-${Date.now()}`;
    const discDesc   = [];
    if (billing_period !== 'monthly') discDesc.push(`${billing_period} billing`);
    if (couponValid)                  discDesc.push(`coupon ${coupon_code}`);
    const descSuffix = discDesc.length ? ` (${discDesc.join(', ')})` : '';

    // 11. Flutterwave payload — all values dynamic
    const payload = {
      tx_ref:          txRef,
      amount:          finalAmount,
      currency:        'NGN',
      redirect_url:    redirectUrl,
      // Bank Transfer only. Flutterwave's checkout picks the default tab by
      // its own fixed internal priority (Card > USSD > Bank Transfer), not
      // by the order listed here, so Transfer only opens by default when
      // every higher-priority method (Card, USSD) is excluded entirely.
      payment_options: 'banktransfer',
      customer:        { email: userRow.email, name: userRow.name },
      customizations:  {
        title:       `${siteName} Subscription`,
        description: `${planName}, ${months} month${months > 1 ? 's' : ''}${descSuffix}`,
        logo:        logoUrl,
      },
      meta: {
        plan, billing_period, months,
        coupon_code:     couponValid ? coupon_code : null,
        influencer_id:   couponInfluencerId,
        original_amount: originalAmount,
        discount_pct:    Math.round((1 - finalAmount / originalAmount) * 100),
      },
    };

    // 12. Call Flutterwave
    const response = await axios.post(
      'https://api.flutterwave.com/v3/payments',
      payload,
      { headers: { Authorization: `Bearer ${flwSecretKey}`, 'Content-Type': 'application/json' } }
    );

    // 13. Save pending subscription record
    const insertPayload = {
      user_id:        userId,
      plan,
      billing_period,
      period_months:  months,
      amount_paid:    finalAmount,
      original_amount: originalAmount,
      discount_pct:   originalAmount > 0 ? Math.round((1 - finalAmount / originalAmount) * 100) : 0,
      currency:       'NGN',
      status:         'pending',
      tx_ref:         txRef,
    };
    if (couponValid && coupon_code) insertPayload.coupon_code = coupon_code;
    if (couponInfluencerId)         insertPayload.influencer_id = couponInfluencerId;

    const { error: subInsertErr } = await supabase.from('subscriptions').insert([insertPayload]);
    if (subInsertErr) {
      console.error('[initializePayment] ❌ subscriptions insert failed:', JSON.stringify(subInsertErr));
    } else {
      console.log('[initializePayment] ✅ subscriptions record created for txRef:', txRef);
    }

    console.log(`[initializePayment] ✅ ${plan} ₦${finalAmount} txRef: ${txRef}`);

    res.json({
      message:      'Payment initialized successfully',
      paymentLink:  response.data.data.link,
      txRef,
      amount:       finalAmount,
      original:     originalAmount,
      saving,
      billing_period,
      months,
    });

  } catch (error) {
    console.error('[initializePayment] Error:', error.message);
    res.status(500).json({ message: 'Error initializing payment', error: error.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
const verifyPayment = async (req, res) => {
  try {
    const { transaction_id, tx_ref } = req.query;

    // Load settings for keys and URLs
    const s            = await loadSettings();
    const frontendUrl  = s.frontend_url  || process.env.FRONTEND_URL  || 'http://localhost:3000';
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;

    if (!transaction_id || !tx_ref) {
      return res.redirect(`${frontendUrl}/dashboard?payment=failed&reason=missing_params`);
    }

    // Verify with Flutterwave
    const response = await axios.get(
      `https://api.flutterwave.com/v3/transactions/${transaction_id}/verify`,
      { headers: { Authorization: `Bearer ${flwSecretKey}` } }
    );

    const flwData = response.data.data;
    if (flwData.status !== 'successful') {
      return res.redirect(`${frontendUrl}/dashboard?payment=failed`);
    }

    // Fetch subscription record
    const { data: subRecord, error: subErr } = await supabase
      .from('subscriptions')
      .select('*')
      .eq('tx_ref', tx_ref)
      .single();

    if (subErr || !subRecord) {
      console.error('[verifyPayment] Record not found:', tx_ref);
      return res.redirect(`${frontendUrl}/dashboard?payment=failed&reason=record_not_found`);
    }

    const userId         = subRecord.user_id;
    const plan           = subRecord.plan;
    const months         = subRecord.period_months || 1;
    const couponCode     = subRecord.coupon_code;
    const influencerId   = subRecord.influencer_id;
    const amountPaid     = flwData.amount;
    const billing_period = subRecord.billing_period || 'monthly';

    // Expiry date
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + months);
    const now = new Date().toISOString();

    // Update user subscription
    const { error: userUpdateErr } = await supabase.from('users').update({
      subscription_plan:       plan,
      billing_period,
      subscription_expires:    expiryDate.toISOString(),
      subscription_started_at: now,
      pending_plan:            null, // a completed payment supersedes any scheduled downgrade
      updated_at:              now,
    }).eq('id', userId);

    // Flutterwave already has the user's money at this point, so a failed
    // write here can't just be swallowed - the user would be charged and
    // silently left on 'trial' forever with nothing in the logs to explain
    // why. Redirect to a distinct failure reason so support can spot it
    // immediately, and the frontend can prompt the user to contact support
    // rather than showing a false success.
    if (userUpdateErr) {
      console.error(`[verifyPayment] ❌ users.update FAILED for user ${userId}, plan ${plan}, tx_ref ${tx_ref}:`, userUpdateErr.message);
      return res.redirect(`${frontendUrl}/dashboard?payment=failed&reason=activation_write_failed&tx_ref=${encodeURIComponent(tx_ref)}`);
    }

    // Update subscription record
    await supabase.from('subscriptions').update({
      flw_transaction_id: transaction_id,
      status:             'active',
      started_at:         now,
      expires_at:         expiryDate.toISOString(),
      amount_paid:        amountPaid,
    }).eq('tx_ref', tx_ref);

    // Update referral
    await supabase.from('referrals')
      .update({ status: 'active', current_plan: plan })
      .eq('referred_user_id', userId);

    // Handle influencer commission (first-attribution or recurring monthly)
    await creditInfluencerCommission(userId, subRecord, amountPaid, now, s);

    // Credit referrer if applicable (referral_credit from site_settings)
    const referralCredit = Number(s.referral_credit || 0);
    if (referralCredit > 0) {
      try {
        const { data: referral } = await supabase
          .from('referrals')
          .select('referrer_id')
          .eq('referred_user_id', userId)
          .single();

        if (referral?.referrer_id) {
          const { data: referrer } = await supabase
            .from('users')
            .select('credits')
            .eq('id', referral.referrer_id)
            .single();

          if (referrer) {
            await supabase.from('users').update({
              credits: (referrer.credits || 0) + referralCredit,
            }).eq('id', referral.referrer_id);

            await supabase.from('credit_transactions').insert({
              user_id:     referral.referrer_id,
              amount:      referralCredit,
              type:        'referral',
              description: `Referral credit: your referral subscribed to ${plan} plan`,
              created_at:  now,
            });

            await notifyUser(referral.referrer_id, {
              type: 'referral_converted',
              title: `🎉 Referral Credit: ₦${referralCredit.toLocaleString('en-NG')} added`,
              message: `Someone you referred just subscribed! ₦${referralCredit.toLocaleString('en-NG')} has been added to your wallet credits.`,
            });
          }
        }
      } catch (e) { console.error('[verifyPayment] Referral credit error:', e.message); }
    }

    // Notify user — plan name from site_settings
    const plansJson  = s.plans_json || {};
    const planLabel  = plansJson[plan]?.name || plan.charAt(0).toUpperCase() + plan.slice(1);
    const siteName   = s.site_name || 'VipRemota';

    await notifyUser(userId, {
      type: 'plan_change',
      title: `✅ ${planLabel} Plan Activated`,
      message: `Welcome to ${siteName} ${planLabel}! Your plan is now active${months > 1 ? ` for ${months} months` : ''}. Access expires on ${expiryDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    }).catch(() => {});

    console.log(`[verifyPayment] ✅ ${plan} activated for user ${userId} until ${expiryDate.toISOString()}`);
    res.redirect(`${frontendUrl}/dashboard?payment=success&plan=${plan}&billing=${billing_period}`);

  } catch (error) {
    console.error('[verifyPayment] Error:', error.message);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
    res.redirect(`${frontendUrl}/dashboard?payment=failed&reason=server_error`);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
const validateCoupon = async (req, res) => {
  try {
    const { coupon_code } = req.body;
    if (!coupon_code || !coupon_code.trim()) {
      return res.status(400).json({ message: 'Coupon code is required' });
    }

    // Coupon codes are a first-time-subscriber offer only — mirrors the same
    // rule enforced at actual checkout (initializePayment/walletSubscribe),
    // so the preview never promises a discount the charge won't honor.
    const { data: userRow } = await supabase
      .from('users')
      .select('id')
      .eq('email', req.user.email)
      .single();

    if (userRow && await hasPriorSubscription(userRow.id)) {
      return res.status(400).json({ message: 'Coupon not applied. Coupon codes are valid for first-time subscribers only.' });
    }

    // Look up coupon in influencer_profiles
    const { data: inf, error } = await supabase
      .from('influencer_profiles')
      .select('id, user_id, coupon_code, status, discount_pct')
      .eq('coupon_code', coupon_code.toUpperCase().trim())
      .eq('status', 'active')
      .single();

    if (error || !inf) {
      return res.status(404).json({ message: 'Coupon code is invalid or has expired' });
    }

    // This influencer's own discount_pct overrides the platform default,
    // if she was given a custom one at approval time.
    const s = await loadSettings();
    const discountPct = (inf.discount_pct !== null && inf.discount_pct !== undefined)
      ? Number(inf.discount_pct)
      : Number(s.coupon_discount_pct || 10);

    return res.json({
      valid:    true,
      discount: discountPct,
      label:    `Coupon ${coupon_code.toUpperCase().trim()} · ${discountPct}% off`,
    });

  } catch (err) {
    console.error('[validateCoupon] Error:', err.message);
    res.status(500).json({ message: 'Error validating coupon' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// verifyInline — called by frontend fetch with keepalive:true after popup closes
// Returns JSON (no redirect) since frontend handles navigation
const verifyInline = async (req, res) => {
  try {
    const { transaction_id, tx_ref } = req.body;
    if (!transaction_id || !tx_ref) {
      return res.status(400).json({ message: 'Missing transaction_id or tx_ref' });
    }

    const s            = await loadSettings();
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;

    const response = await axios.get(
      `https://api.flutterwave.com/v3/transactions/${transaction_id}/verify`,
      { headers: { Authorization: `Bearer ${flwSecretKey}` } }
    );
    const flwData = response.data.data;
    if (flwData.status !== 'successful') {
      return res.status(400).json({ message: 'Payment not successful' });
    }

    const { data: subRecord, error: subErr } = await supabase
      .from('subscriptions').select('*').eq('tx_ref', tx_ref).single();
    if (subErr || !subRecord) {
      return res.status(404).json({ message: 'Subscription record not found' });
    }
    if (subRecord.status === 'active') {
      return res.json({ message: 'Already activated', plan: subRecord.plan });
    }

    const userId         = subRecord.user_id;
    const plan           = subRecord.plan;
    const months         = subRecord.period_months || 1;
    const couponCode     = subRecord.coupon_code;
    const influencerId   = subRecord.influencer_id;
    const amountPaid     = flwData.amount;
    const billing_period = subRecord.billing_period || 'monthly';
    const expiryDate     = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + months);
    const now = new Date().toISOString();

    const { error: userUpdateErr } = await supabase.from('users').update({
      subscription_plan:       plan,
      billing_period,
      subscription_expires:    expiryDate.toISOString(),
      subscription_started_at: now,
      pending_plan:            null, // a completed payment supersedes any scheduled downgrade
      updated_at:              now,
    }).eq('id', userId);

    // Flutterwave already has the user's money, so a failed write here can't
    // just be swallowed - it used to leave the user charged but silently
    // stuck on 'trial' forever with nothing in the logs to explain why.
    // Fail loudly instead of returning a false "activated" response.
    if (userUpdateErr) {
      console.error(`[verifyInline] ❌ users.update FAILED for user ${userId}, plan ${plan}, tx_ref ${tx_ref}:`, userUpdateErr.message);
      return res.status(500).json({
        message: 'Payment succeeded but activation failed to save. Please contact support with your transaction ID.',
        transaction_id,
      });
    }

    await supabase.from('subscriptions').update({
      flw_transaction_id: transaction_id,
      status:             'active',
      started_at:         now,
      expires_at:         expiryDate.toISOString(),
      amount_paid:        amountPaid,
    }).eq('tx_ref', tx_ref);

    await supabase.from('referrals')
      .update({ status: 'active', current_plan: plan })
      .eq('referred_user_id', userId);

    await creditInfluencerCommission(userId, subRecord, amountPaid, now, s);

    const referralCredit = Number(s.referral_credit || 0);
    if (referralCredit > 0) {
      try {
        const { data: referral } = await supabase
          .from('referrals').select('referrer_id').eq('referred_user_id', userId).single();
        if (referral?.referrer_id) {
          const { data: referrer } = await supabase
            .from('users').select('credits').eq('id', referral.referrer_id).single();
          if (referrer) {
            await supabase.from('users').update({
              credits: (referrer.credits || 0) + referralCredit,
            }).eq('id', referral.referrer_id);
            await supabase.from('credit_transactions').insert({
              user_id: referral.referrer_id, amount: referralCredit, type: 'referral',
              description: `Referral credit: your referral subscribed to ${plan} plan`, created_at: now,
            });
            await notifyUser(referral.referrer_id, {
              type: 'referral_converted',
              title: `🎉 Referral Credit: ₦${referralCredit.toLocaleString('en-NG')} added`,
              message: `Someone you referred just subscribed! ₦${referralCredit.toLocaleString('en-NG')} has been added to your wallet credits.`,
            });
          }
        }
      } catch (e) { console.error('[verifyInline] Referral credit error:', e.message); }
    }

    const plansJson = s.plans_json || {};
    const planLabel = plansJson[plan]?.name || plan.charAt(0).toUpperCase() + plan.slice(1);
    await notifyUser(userId, {
      type: 'plan_change',
      title: `✅ ${planLabel} Plan Activated`,
      message: `Your ${planLabel} plan is now active. Access expires on ${expiryDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    }).catch(() => {});

    console.log(`[verifyInline] ✅ ${plan} activated for user ${userId}`);

    // Generate a short-lived signed token for the frontend redirect
    // This means the URL carries no readable plan/status info — just an opaque token
    const secret    = process.env.JWT_SECRET;
    const tokenData = `${userId}:${plan}:${tx_ref}:${Date.now()}`;
    const signature = crypto.createHmac('sha256', secret).update(tokenData).digest('hex');
    const pt        = Buffer.from(JSON.stringify({ d: tokenData, s: signature })).toString('base64url');

    // Store token in DB — single use, expires in 90 seconds
    const { error: ptErr } = await supabase.from('payment_tokens').insert({
      token:      pt,
      user_id:    userId,
      plan,
      tx_ref,
      expires_at: new Date(Date.now() + 90000).toISOString(),
      used:       false,
    });
    if (ptErr) console.error('[verifyInline] ❌ payment_tokens insert error:', JSON.stringify(ptErr));
    else console.log('[verifyInline] ✅ payment_tokens token stored');

    res.json({ message: 'Plan activated successfully', plan, expires: expiryDate.toISOString(), pt });

  } catch (error) {
    console.error('[verifyInline] Error:', error.message);
    res.status(500).json({ message: 'Error verifying payment', error: error.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// initializeBankTransferCharge — calls Flutterwave's Charge API directly
// (type=bank_transfer) instead of the hosted checkout page, so the virtual
// account number/bank name come back immediately and we render our own
// "pay to this account" screen, no Flutterwave iframe, no extra click.
const initializeBankTransferCharge = async (req, res) => {
  try {
    // 1. Resolve user
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id, name, email, credits')
      .eq('email', req.user.email)
      .single();
    if (userErr || !userRow) {
      return res.status(404).json({ message: 'User not found' });
    }
    const userId = userRow.id;

    const { plan, billing_period = 'monthly', coupon_code } = req.body;

    // 2. Load settings
    const s = await loadSettings();
    const plansJson    = s.plans_json || {};
    const validPlans   = Object.keys(plansJson).filter(k => plansJson[k]?.price);
    const validPeriods = ['monthly', 'quarterly', 'annual'];

    if (!validPlans.includes(plan)) {
      return res.status(400).json({ message: `Invalid plan "${plan}". Available plans: ${validPlans.join(', ')}` });
    }
    if (!validPeriods.includes(billing_period)) {
      return res.status(400).json({ message: 'Invalid billing period.' });
    }

    // 3. Plan pricing
    const planData  = plansJson[plan] || {};
    const planPrice = Number(planData.price);
    const planName  = planData.name || plan.charAt(0).toUpperCase() + plan.slice(1) + ' Plan';
    if (!planPrice || planPrice <= 0) {
      return res.status(400).json({ message: `Price for "${plan}" plan is not configured. Please ask admin to set it in Settings → Pricing.` });
    }

    // 4. Discounts
    const quarterlyDisc = Number(s.quarterly_discount_pct || 0) / 100;
    const annualDisc    = Number(s.annual_discount_pct    || 0) / 100;

    // 5. Billing period
    const PERIOD_MONTHS = { monthly: 1, quarterly: 3, annual: 12 };
    const months        = PERIOD_MONTHS[billing_period];
    const periodDisc    = billing_period === 'quarterly' ? quarterlyDisc
                         : billing_period === 'annual'    ? annualDisc : 0;

    // 6. Coupon validation — first-ever paid subscription only. Each
    // influencer's own discount_pct overrides the platform default.
    let couponValid       = false;
    let couponInfluencerId = null;
    let couponDiscPct     = Number(s.coupon_discount_pct || 10) / 100;
    if (coupon_code && !(await hasPriorSubscription(userId))) {
      const { data: inf } = await supabase
        .from('influencer_profiles')
        .select('id, status, discount_pct')
        .eq('coupon_code', coupon_code.toUpperCase().trim())
        .eq('status', 'active')
        .single();
      if (inf) {
        couponValid = true; couponInfluencerId = inf.id;
        if (inf.discount_pct !== null && inf.discount_pct !== undefined) couponDiscPct = Number(inf.discount_pct) / 100;
      }
    }

    // 7. Amounts
    const originalAmount  = planPrice * months;
    const afterPeriodDisc = Math.round(originalAmount * (1 - periodDisc));
    const finalAmount     = couponValid
      ? Math.round(afterPeriodDisc * (1 - couponDiscPct))
      : afterPeriodDisc;
    const saving = originalAmount - finalAmount;

    // 8. Flutterwave key
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;
    if (!flwSecretKey) {
      return res.status(500).json({ message: 'Flutterwave secret key not configured.' });
    }

    // 9. tx_ref
    const txRef = `vipremota-${userId}-${plan}-${billing_period}-${Date.now()}`;

    // 10. Call Flutterwave's direct Charge API for bank transfer.
    // Flutterwave's own infra occasionally 502s (Cloudflare "origin_bad_gateway",
    // which their error body explicitly marks retryable) — retry a couple of
    // times with a short backoff before giving up.
    let chargeRes;
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        chargeRes = await axios.post(
          'https://api.flutterwave.com/v3/charges?type=bank_transfer',
          {
            tx_ref:   txRef,
            amount:   finalAmount,
            currency: 'NGN',
            email:    userRow.email,
            fullname: userRow.name,
            narration: `VipRemota ${planName} ${months} Month${months > 1 ? 's' : ''}`,
            is_permanent: false,
          },
          { headers: { Authorization: `Bearer ${flwSecretKey}`, 'Content-Type': 'application/json' } }
        );
        lastErr = null;
        break;
      } catch (e) {
        lastErr = e;
        const isRetryable502 = e.response?.status === 502 || e.response?.data?.retryable;
        if (!isRetryable502 || attempt === 2) throw e;
        console.warn(`[initializeBankTransferCharge] Flutterwave 502, retrying (attempt ${attempt + 1})...`);
        await new Promise(r => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
    if (lastErr) throw lastErr;

    // This account's response has no `data` wrapper at all — authorization
    // sits directly under the top-level `meta`, and there is no numeric
    // transaction id in this shape, so verification later has to go through
    // Flutterwave's verify-by-reference (tx_ref) endpoint instead of an id.
    const authInfo = chargeRes.data?.data?.meta?.authorization || chargeRes.data?.meta?.authorization;

    if (!authInfo?.transfer_account) {
      console.error('[initializeBankTransferCharge] Unexpected Flutterwave response:', JSON.stringify(chargeRes.data));
      return res.status(500).json({
        message: chargeRes.data?.message && chargeRes.data.message !== 'Charge initiated'
          ? `Flutterwave: ${chargeRes.data.message}`
          : 'Could not generate a bank transfer account. Please try again.',
      });
    }

    // 11. Save pending subscription record. No numeric transaction id comes
    // back from this account's charge response, so status is verified later
    // by tx_ref rather than flw_transaction_id.
    const insertPayload = {
      user_id:         userId,
      plan,
      billing_period,
      period_months:   months,
      amount_paid:     finalAmount,
      original_amount: originalAmount,
      discount_pct:    originalAmount > 0 ? Math.round((1 - finalAmount / originalAmount) * 100) : 0,
      currency:        'NGN',
      status:          'pending',
      tx_ref:          txRef,
    };
    if (couponValid && coupon_code) insertPayload.coupon_code = coupon_code;
    if (couponInfluencerId)         insertPayload.influencer_id = couponInfluencerId;

    const { error: subInsertErr } = await supabase.from('subscriptions').insert([insertPayload]);
    if (subInsertErr) console.error('[initializeBankTransferCharge] ❌ subscriptions insert failed:', JSON.stringify(subInsertErr));

    console.log(`[initializeBankTransferCharge] ✅ ${plan} ₦${finalAmount} txRef: ${txRef}`);

    res.json({
      message: 'Bank transfer account generated',
      txRef,
      amount:          finalAmount,
      original:        originalAmount,
      saving,
      billing_period,
      months,
      bank_name:       authInfo.transfer_bank,
      account_name:    `VipRemota ${planName} ${months} Month${months > 1 ? 's' : ''}`,
      account_number:  authInfo.transfer_account,
      transfer_amount: authInfo.transfer_amount || finalAmount,
      transfer_note:   authInfo.transfer_note || null,
      expires_at:      authInfo.account_expiration || null,
    });
  } catch (error) {
    const flwError = error.response?.data;
    console.error('[initializeBankTransferCharge] Error:', flwError || error.message);
    const isGateway502 = error.response?.status === 502 || flwError?.error_category === 'origin';
    res.status(500).json({
      message: isGateway502
        ? "Flutterwave's payment service is temporarily unavailable. Please wait a minute and try again."
        : (flwError?.title || flwError?.message ? `Flutterwave: ${flwError.title || flwError.message}` : 'Error generating bank transfer account'),
      error: error.message,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// checkBankTransferStatus — polled by the frontend while the user has the
// account details on screen. Verifies with Flutterwave and, the moment the
// transfer clears, activates the subscription (identical business logic to
// verifyInline: plan activation, referral credit, influencer commission).
const checkBankTransferStatus = async (req, res) => {
  try {
    const { tx_ref } = req.query;
    if (!tx_ref) return res.status(400).json({ message: 'tx_ref is required' });

    const { data: subRecord, error: subErr } = await supabase
      .from('subscriptions').select('*').eq('tx_ref', tx_ref).single();
    if (subErr || !subRecord) return res.status(404).json({ message: 'Subscription record not found' });

    if (subRecord.status === 'active') {
      return res.json({ status: 'successful', plan: subRecord.plan });
    }

    const s            = await loadSettings();
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;

    // No numeric transaction id for this account's charge flow — verify by
    // tx_ref instead of /transactions/:id/verify.
    const response = await axios.get(
      `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(tx_ref)}`,
      { headers: { Authorization: `Bearer ${flwSecretKey}` } }
    );
    const flwData = response.data?.data;

    if (!flwData || flwData.status !== 'successful') {
      return res.json({ status: flwData?.status === 'failed' ? 'failed' : 'pending' });
    }

    // Activate — same logic as verifyInline
    const userId         = subRecord.user_id;
    const plan            = subRecord.plan;
    const months          = subRecord.period_months || 1;
    const amountPaid      = flwData.amount;
    const billing_period  = subRecord.billing_period || 'monthly';
    const expiryDate      = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + months);
    const now = new Date().toISOString();

    const { error: userUpdateErr } = await supabase.from('users').update({
      subscription_plan:       plan,
      billing_period,
      subscription_expires:    expiryDate.toISOString(),
      subscription_started_at: now,
      pending_plan:            null,
      updated_at:              now,
    }).eq('id', userId);

    // The bank transfer already cleared, so a failed write here can't just
    // be swallowed - it used to leave the user's money received but the
    // account silently stuck on 'trial' with nothing logged to explain why.
    if (userUpdateErr) {
      console.error(`[checkBankTransferStatus] ❌ users.update FAILED for user ${userId}, plan ${plan}, tx_ref ${tx_ref}:`, userUpdateErr.message);
      return res.status(500).json({
        message: 'Payment received but activation failed to save. Please contact support with your transaction reference.',
        tx_ref,
      });
    }

    await supabase.from('subscriptions').update({
      status:      'active',
      started_at:  now,
      expires_at:  expiryDate.toISOString(),
      amount_paid: amountPaid,
      ...(flwData.id ? { flw_transaction_id: flwData.id } : {}),
    }).eq('tx_ref', tx_ref);

    await supabase.from('referrals')
      .update({ status: 'active', current_plan: plan })
      .eq('referred_user_id', userId);

    await creditInfluencerCommission(userId, subRecord, amountPaid, now, s);

    const referralCredit = Number(s.referral_credit || 0);
    if (referralCredit > 0) {
      try {
        const { data: referral } = await supabase
          .from('referrals').select('referrer_id').eq('referred_user_id', userId).single();
        if (referral?.referrer_id) {
          const { data: referrer } = await supabase
            .from('users').select('credits').eq('id', referral.referrer_id).single();
          if (referrer) {
            await supabase.from('users').update({
              credits: (referrer.credits || 0) + referralCredit,
            }).eq('id', referral.referrer_id);
            await supabase.from('credit_transactions').insert({
              user_id: referral.referrer_id, amount: referralCredit, type: 'referral',
              description: `Referral credit: your referral subscribed to ${plan} plan`, created_at: now,
            });
            await notifyUser(referral.referrer_id, {
              type: 'referral_converted',
              title: `🎉 Referral Credit: ₦${referralCredit.toLocaleString('en-NG')} added`,
              message: `Someone you referred just subscribed! ₦${referralCredit.toLocaleString('en-NG')} has been added to your wallet credits.`,
            });
          }
        }
      } catch (e) { console.error('[checkBankTransferStatus] Referral credit error:', e.message); }
    }

    const plansJson = s.plans_json || {};
    const planLabel  = plansJson[plan]?.name || plan.charAt(0).toUpperCase() + plan.slice(1);
    await notifyUser(userId, {
      type: 'plan_change',
      title: `✅ ${planLabel} Plan Activated`,
      message: `Your ${planLabel} plan is now active. Access expires on ${expiryDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
    }).catch(() => {});

    console.log(`[checkBankTransferStatus] ✅ ${plan} activated for user ${userId}`);
    res.json({ status: 'successful', plan, expires: expiryDate.toISOString() });
  } catch (error) {
    console.error('[checkBankTransferStatus] Error:', error.message);
    res.status(500).json({ message: 'Error checking payment status', error: error.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// verifyBeacon — called via navigator.sendBeacon (no auth header possible)
// Validates tx_ref ownership via the subscriptions table itself
const verifyBeacon = async (req, res) => {
  // sendBeacon doesn't wait for response — reply immediately so browser doesn't abort
  res.status(200).json({ received: true });

  // Process async after response sent
  setImmediate(async () => {
    try {
      const { transaction_id, tx_ref } = req.body;
      if (!transaction_id || !tx_ref) return;

      const s            = await loadSettings();
      const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;

      // Verify with Flutterwave
      const flwRes  = await axios.get(
        `https://api.flutterwave.com/v3/transactions/${transaction_id}/verify`,
        { headers: { Authorization: `Bearer ${flwSecretKey}` } }
      );
      const flwData = flwRes.data.data;
      if (flwData.status !== 'successful') return;

      // tx_ref is unguessable so looking it up is safe without user auth
      const { data: subRecord } = await supabase
        .from('subscriptions').select('*').eq('tx_ref', tx_ref).single();
      if (!subRecord || subRecord.status === 'active') return;

      const userId         = subRecord.user_id;
      const plan           = subRecord.plan;
      const months         = subRecord.period_months || 1;
      const couponCode     = subRecord.coupon_code;
      const influencerId   = subRecord.influencer_id;
      const amountPaid     = flwData.amount;
      const billing_period = subRecord.billing_period || 'monthly';
      const expiryDate     = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + months);
      const now = new Date().toISOString();

      const { error: userUpdateErr } = await supabase.from('users').update({
        subscription_plan:       plan,
        billing_period,
        subscription_expires:    expiryDate.toISOString(),
        subscription_started_at: now,
        pending_plan:            null, // a completed payment supersedes any scheduled downgrade
        updated_at:              now,
      }).eq('id', userId);

      // This is the sendBeacon fallback path - the response was already sent
      // to the browser before this ran, so there's no client left to report
      // a failure to. But this write failing used to mean a charged user was
      // silently left on 'trial' forever with zero trace of why. Logging it
      // loudly at least makes it show up in server logs/monitoring instead
      // of vanishing - and other completion paths (verifyInline, redirect,
      // bank transfer poll) still get a chance to activate the same tx_ref
      // if the user reloads the dashboard.
      if (userUpdateErr) {
        console.error(`[verifyBeacon] ❌ users.update FAILED for user ${userId}, plan ${plan}, tx_ref ${tx_ref}:`, userUpdateErr.message);
        return;
      }

      await supabase.from('subscriptions').update({
        flw_transaction_id: transaction_id,
        status:             'active',
        started_at:         now,
        expires_at:         expiryDate.toISOString(),
        amount_paid:        amountPaid,
      }).eq('tx_ref', tx_ref);

      await supabase.from('referrals')
        .update({ status: 'active', current_plan: plan })
        .eq('referred_user_id', userId);

      await creditInfluencerCommission(userId, subRecord, amountPaid, now, s);

      const referralCredit = Number(s.referral_credit || 0);
      if (referralCredit > 0) {
        const { data: referral } = await supabase
          .from('referrals').select('referrer_id').eq('referred_user_id', userId).single();
        if (referral?.referrer_id) {
          const { data: referrer } = await supabase
            .from('users').select('credits').eq('id', referral.referrer_id).single();
          if (referrer) {
            await supabase.from('users').update({
              credits: (referrer.credits || 0) + referralCredit,
            }).eq('id', referral.referrer_id);
            await supabase.from('credit_transactions').insert({
              user_id: referral.referrer_id, amount: referralCredit, type: 'referral',
              description: `Referral credit: your referral subscribed to ${plan} plan`, created_at: now,
            });
            await notifyUser(referral.referrer_id, {
              type: 'referral_converted',
              title: `🎉 Referral Credit: ₦${referralCredit.toLocaleString('en-NG')} added`,
              message: `Someone you referred just subscribed! ₦${referralCredit.toLocaleString('en-NG')} has been added to your wallet credits.`,
            });
          }
        }
      }

      const plansJson = s.plans_json || {};
      const planLabel = plansJson[plan]?.name || plan.charAt(0).toUpperCase() + plan.slice(1);
      await notifyUser(userId, {
        type: 'plan_change',
        title: `✅ ${planLabel} Plan Activated`,
        message: `Your ${planLabel} plan is now active. Access expires on ${expiryDate.toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}.`,
      }).catch(() => {});

      console.log(`[verifyBeacon] ✅ ${plan} activated for user ${userId}`);
    } catch (e) {
      console.error('[verifyBeacon] Error:', e.message);
    }
  });
};

// ─────────────────────────────────────────────────────────────────────────────
// walletSubscribe — activates plan using wallet credits only (no Flutterwave)
const walletSubscribe = async (req, res) => {
  try {
    const { plan, billing_period = 'monthly', coupon_code } = req.body;

    // 1. Resolve user
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id, name, email, credits')
      .eq('email', req.user.email)
      .single();
    if (userErr || !userRow) return res.status(404).json({ message: 'User not found' });
    const userId = userRow.id;

    // 2. Load settings + plan price
    const s         = await loadSettings();
    const plansJson = s.plans_json || {};
    const planData  = plansJson[plan];
    if (!planData?.price) return res.status(400).json({ message: `Plan "${plan}" not found or has no price` });

    const monthlyPrice = Number(planData.price);
    const planName      = planData.name || plan.charAt(0).toUpperCase() + plan.slice(1) + ' Plan';

    // 2b. Billing period discount, same logic as the paid-checkout flows
    const validPeriods = ['monthly', 'quarterly', 'annual'];
    if (!validPeriods.includes(billing_period)) {
      return res.status(400).json({ message: 'Invalid billing period.' });
    }
    const PERIOD_MONTHS = { monthly: 1, quarterly: 3, annual: 12 };
    const months         = PERIOD_MONTHS[billing_period];
    const quarterlyDisc  = Number(s.quarterly_discount_pct || 0) / 100;
    const annualDisc     = Number(s.annual_discount_pct    || 0) / 100;
    const periodDisc     = billing_period === 'quarterly' ? quarterlyDisc
                          : billing_period === 'annual'    ? annualDisc : 0;
    const planPrice = Math.round(monthlyPrice * months * (1 - periodDisc));

    // 3. Coupon discount if any — only valid on a user's very first-ever paid subscription
    let couponSaving = 0;
    let couponInfluencerId = null;
    if (coupon_code && !(await hasPriorSubscription(userId))) {
      const { data: inf } = await supabase
        .from('influencer_profiles')
        .select('id, status, discount_pct')
        .eq('coupon_code', coupon_code.toUpperCase().trim())
        .eq('status', 'active')
        .single();
      if (inf) {
        // This influencer's own discount_pct overrides the platform default.
        const discPct  = ((inf.discount_pct !== null && inf.discount_pct !== undefined) ? Number(inf.discount_pct) : Number(s.coupon_discount_pct || 10)) / 100;
        couponSaving   = Math.round(planPrice * discPct);
        couponInfluencerId = inf.id;
      }
    }

    const priceAfterCoupon = Math.max(0, planPrice - couponSaving);

    // 4. Check wallet balance covers full amount
    const walletBalance = Number(userRow.credits || 0);
    if (walletBalance < priceAfterCoupon) {
      return res.status(400).json({
        message: `Insufficient wallet balance. You have ₦${walletBalance.toLocaleString('en-NG')} but need ₦${priceAfterCoupon.toLocaleString('en-NG')}.`,
      });
    }

    // 5. Deduct from wallet
    const newBalance = walletBalance - priceAfterCoupon;
    const now        = new Date().toISOString();
    const expiryDate = new Date();
    expiryDate.setMonth(expiryDate.getMonth() + months);

    const { error: userUpdateErr } = await supabase.from('users').update({
      credits:                 newBalance,
      subscription_plan:       plan,
      billing_period,
      subscription_expires:    expiryDate.toISOString(),
      subscription_started_at: now,
      pending_plan:            null, // a completed payment supersedes any scheduled downgrade
      updated_at:              now,
    }).eq('id', userId);

    // Wallet credits are already deducted at this point (in memory - the
    // deduction is part of this same update), so a failed write here can't
    // just be swallowed: it used to mean the user's balance and plan just
    // silently stayed on 'trial' with no error surfaced anywhere.
    if (userUpdateErr) {
      console.error(`[walletSubscribe] ❌ users.update FAILED for user ${userId}, plan ${plan}:`, userUpdateErr.message);
      return res.status(500).json({
        message: 'Could not activate your plan. Your wallet was not charged - please try again or contact support.',
      });
    }

    // 6. Record transaction
    const txRef = `vipremota-wallet-${userId}-${plan}-${Date.now()}`;
    await supabase.from('subscriptions').insert([{
      user_id:         userId,
      plan,
      billing_period,
      period_months:   months,
      amount_paid:     priceAfterCoupon,
      original_amount: planPrice,
      discount_pct:    planPrice > 0 ? Math.round((1 - priceAfterCoupon / planPrice) * 100) : 0,
      currency:        'NGN',
      status:          'active',
      tx_ref:          txRef,
      started_at:      now,
      expires_at:      expiryDate.toISOString(),
      ...(coupon_code && couponInfluencerId ? { coupon_code, influencer_id: couponInfluencerId } : {}),
    }]);

    try {
      await supabase.from('credit_transactions').insert({
        user_id:     userId,
        amount:      -priceAfterCoupon,
        type:        'subscription',
        description: `${planName} subscription, paid with wallet credits`,
        created_at:  now,
      });
    } catch (e) { console.error('credit_transactions insert error:', e.message); }

    // 7. Handle influencer commission (first-attribution or recurring monthly)
    await creditInfluencerCommission(
      userId,
      { coupon_code: coupon_code && couponInfluencerId ? coupon_code : null, influencer_id: couponInfluencerId },
      priceAfterCoupon,
      now,
      s
    );

    // 8. Notify user
    const siteName = s.site_name || 'VipRemota';
    await notifyUser(userId, {
      type: 'plan_change',
      title: `✅ ${planName} Activated`,
      message: `Your ${planName} is now active. ₦${priceAfterCoupon.toLocaleString('en-NG')} was deducted from your wallet. New balance: ₦${newBalance.toLocaleString('en-NG')}.`,
    }).catch(() => {});

    // 9. Generate signed pt token for frontend redirect
    const secret    = process.env.JWT_SECRET;
    const tokenData = `${userId}:${plan}:${txRef}:${Date.now()}`;
    const signature = crypto.createHmac('sha256', secret).update(tokenData).digest('hex');
    const pt        = Buffer.from(JSON.stringify({ d: tokenData, s: signature })).toString('base64url');

    const { error: ptErr2 } = await supabase.from('payment_tokens').insert({
      token:      pt,
      user_id:    userId,
      plan,
      tx_ref:     txRef,
      expires_at: new Date(Date.now() + 90000).toISOString(),
      used:       false,
    });
    if (ptErr2) console.error('[walletSubscribe] ❌ payment_tokens insert error:', JSON.stringify(ptErr2));
    else console.log('[walletSubscribe] ✅ payment_tokens token stored');

    console.log(`[walletSubscribe] ✅ ${plan} activated for user ${userId} via wallet. New balance: ₦${newBalance}`);
    res.json({ message: 'Plan activated successfully', plan, pt });

  } catch (err) {
    console.error('[walletSubscribe] Error:', err.message);
    res.status(500).json({ message: 'Error processing wallet payment', error: err.message });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// redeemToken — frontend sends ?pt=TOKEN, backend validates and returns plan
// Single-use, 90-second expiry, HMAC-signed — cannot be faked or reused
const redeemToken = async (req, res) => {
  try {
    const { pt } = req.body;
    if (!pt) return res.status(400).json({ message: 'No token provided' });

    // 1. Decode and verify signature
    let tokenData, signature;
    try {
      const parsed = JSON.parse(Buffer.from(pt, 'base64url').toString());
      tokenData = parsed.d;
      signature = parsed.s;
    } catch {
      return res.status(400).json({ message: 'Invalid token' });
    }

    const secret      = process.env.JWT_SECRET;
    const expected    = crypto.createHmac('sha256', secret).update(tokenData).digest('hex');
    if (expected !== signature) {
      return res.status(400).json({ message: 'Invalid token signature' });
    }

    // 2. Check expiry from DB (also prevents reuse)
    const { data: tokenRow, error } = await supabase
      .from('payment_tokens')
      .select('*')
      .eq('token', pt)
      .single();

    if (error || !tokenRow) {
      return res.status(404).json({ message: 'Token not found or already used' });
    }
    if (tokenRow.used) {
      return res.status(400).json({ message: 'Token already used' });
    }
    if (new Date(tokenRow.expires_at) < new Date()) {
      return res.status(400).json({ message: 'Token expired' });
    }

    // 3. Mark token as used immediately
    await supabase.from('payment_tokens').update({ used: true }).eq('token', pt);

    // 4. Return plan info — frontend uses this to show the banner
    res.json({
      valid:   true,
      plan:    tokenRow.plan,
      user_id: tokenRow.user_id,
    });

  } catch (err) {
    console.error('[redeemToken] Error:', err.message);
    res.status(500).json({ message: 'Error redeeming token' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// Downgrades never charge and never touch the currently-active, already-paid
// plan/expiry — they only record intent, since this app has no auto-recurring
// billing. The user keeps their current plan until it naturally expires (at
// which point access already falls back to Trial the same way it does today
// for anyone who doesn't renew); pending_plan is just what to suggest/apply
// the next time they manually pay.
const PLAN_ORDER = ['trial', 'basic', 'pro', 'elite'];

// POST /api/payment/schedule-downgrade — body: { plan }
const scheduleDowngrade = async (req, res) => {
  try {
    const { plan } = req.body;
    if (!PLAN_ORDER.includes(plan)) {
      return res.status(400).json({ message: 'Invalid plan' });
    }

    const { data: user, error: fetchErr } = await supabase
      .from('users')
      .select('id, subscription_plan')
      .eq('email', req.user.email)
      .single();

    if (fetchErr || !user) return res.status(404).json({ message: 'User not found' });

    const currentIdx = PLAN_ORDER.indexOf(user.subscription_plan || 'trial');
    const targetIdx  = PLAN_ORDER.indexOf(plan);

    if (targetIdx >= currentIdx) {
      return res.status(400).json({ message: 'That is not a downgrade, upgrades must go through checkout.' });
    }

    const { error: updateErr } = await supabase
      .from('users')
      .update({ pending_plan: plan, updated_at: new Date() })
      .eq('id', user.id);

    if (updateErr) throw updateErr;

    return res.json({ message: 'Downgrade scheduled', pending_plan: plan });
  } catch (err) {
    console.error('[scheduleDowngrade] Error:', err.message);
    res.status(500).json({ message: 'Failed to schedule downgrade' });
  }
};

// POST /api/payment/cancel-scheduled-downgrade
const cancelScheduledDowngrade = async (req, res) => {
  try {
    const { data: user, error: fetchErr } = await supabase
      .from('users')
      .select('id')
      .eq('email', req.user.email)
      .single();

    if (fetchErr || !user) return res.status(404).json({ message: 'User not found' });

    const { error: updateErr } = await supabase
      .from('users')
      .update({ pending_plan: null, updated_at: new Date() })
      .eq('id', user.id);

    if (updateErr) throw updateErr;

    return res.json({ message: 'Scheduled downgrade cancelled' });
  } catch (err) {
    console.error('[cancelScheduledDowngrade] Error:', err.message);
    res.status(500).json({ message: 'Failed to cancel scheduled downgrade' });
  }
};

// POST /api/payment/verify-account — resolve a bank account name via
// Flutterwave before an influencer saves it as a payout method, so they
// (and we) know the name on the account before money is ever sent to it.
// Some real, working Nigerian digital banks (OPay, Moniepoint, Kuda,
// PalmPay and others) aren't in Flutterwave's own bank registry for this
// endpoint - confirmed live: sending their real NIBSS bank codes gets
// "Unknown Bank Code" straight back from Flutterwave itself, while
// traditional banks (GTBank, Zenith, etc.) resolve normally. That response
// is surfaced with unverifiable:true so the frontend can offer a clear,
// honest "we can't auto-check this one, please confirm it yourself"
// path instead of a dead end.
// Shared with authController.js's signup duplicate-account detector - see
// utils/nameMatch.js for the actual comparison logic.
const { nameSimilarity, hasStrongNameMatch } = require('../utils/nameMatch');

// Paystack's own bank list, cached in memory - its bank codes are its OWN
// registry, NOT the same codes Flutterwave uses for the same bank (e.g.
// Kuda is 90267 on Flutterwave but 50211 on Paystack, confirmed live) - so
// falling back to Paystack means looking the bank up again by NAME, not
// reusing Flutterwave's bank_code. Refetched at most once an hour.
let paystackBankCache = { list: null, fetchedAt: 0 };
const getPaystackBankCode = async (bankName, paystackKey) => {
  const ONE_HOUR = 60 * 60 * 1000;
  if (!paystackBankCache.list || Date.now() - paystackBankCache.fetchedAt > ONE_HOUR) {
    const r = await axios.get('https://api.paystack.co/bank?country=nigeria&currency=NGN', {
      headers: { Authorization: `Bearer ${paystackKey}` },
      validateStatus: () => true,
    });
    if (r.status === 200 && r.data?.status) {
      paystackBankCache = { list: r.data.data, fetchedAt: Date.now() };
    }
  }
  if (!paystackBankCache.list) return null;
  let best = null, bestScore = 0;
  for (const b of paystackBankCache.list) {
    const score = nameSimilarity(bankName, b.name) || 0;
    if (score > bestScore) { bestScore = score; best = b; }
  }
  return bestScore >= 0.5 ? best?.code : null;
};

// Proof that THIS server (not the client) actually called Flutterwave/
// Paystack and got a genuine name-match for THIS exact account_number/
// bank_code/email combination - addPaymentMethod (paymentMethodsController.js)
// requires and re-verifies this token before ever trusting is_verified:true,
// instead of taking the client's own claim at face value. Without this, a
// raw POST to the save endpoint with a fabricated is_verified:true and an
// arbitrary account_name (e.g. someone else's real account under a name
// that was never actually checked) would have silently bypassed the whole
// bank-verification anti-fraud system - confirmed exploitable before this fix.
const signVerificationToken = (email, account_number, bank_code, account_name) =>
  jwt.sign(
    { purpose: 'payment_method_verification', email, account_number, bank_code, account_name },
    process.env.JWT_SECRET,
    { expiresIn: '15m' }
  );

const verifyAccount = async (req, res) => {
  try {
    const { account_number, bank_code, bank_name } = req.body;
    if (!account_number || !bank_code) {
      return res.status(400).json({ message: 'Account number and bank are required' });
    }

    const s = await loadSettings();
    const flwSecretKey = s.flw_secret_key || process.env.FLW_SECRET_KEY;
    if (!flwSecretKey) {
      return res.status(503).json({ message: 'Account verification is not configured yet. Please contact support.' });
    }

    const r = await axios.post('https://api.flutterwave.com/v3/accounts/resolve', {
      account_number, account_bank: bank_code,
    }, {
      headers: { Authorization: `Bearer ${flwSecretKey}` },
      validateStatus: () => true,
    });

    if (r.status === 200 && r.data?.status === 'success') {
      const account_name = r.data.data.account_name;
      const { data: userRow } = await supabase.from('users').select('name').eq('email', req.user.email).single();
      // At least two real name tokens must match (see hasStrongNameMatch) -
      // a single shared word isn't strong enough evidence for a payout account.
      const name_match = hasStrongNameMatch(account_name, userRow?.name);
      return res.json({
        account_name, name_match,
        ...(name_match ? { verification_token: signVerificationToken(req.user.email, account_number, bank_code, account_name) } : { registered_name: userRow?.name }),
      });
    }

    const providerMessage = (r.data?.message || '').toLowerCase();
    if (providerMessage.includes('unknown bank code')) {
      // Flutterwave's bank registry hasn't caught up with this bank (mostly
      // newer digital banks - OPay, Moniepoint, Kuda, PalmPay) - before
      // falling back to the "confirm it yourself" override, try Paystack,
      // which carries a wider/fresher bank list and resolves these same
      // banks for free (confirmed live against real OPay/Moniepoint/PalmPay
      // accounts).
      const paystackKey = s.paystack_secret_key || process.env.PAYSTACK_SECRET_KEY;
      if (paystackKey && bank_name) {
        try {
          const psBankCode = await getPaystackBankCode(bank_name, paystackKey);
          if (psBankCode) {
            const pr = await axios.get(
              `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(account_number)}&bank_code=${encodeURIComponent(psBankCode)}`,
              { headers: { Authorization: `Bearer ${paystackKey}` }, validateStatus: () => true }
            );
            if (pr.status === 200 && pr.data?.status && pr.data.data?.account_name) {
              const account_name = pr.data.data.account_name;
              const { data: userRow } = await supabase.from('users').select('name').eq('email', req.user.email).single();
              const name_match = hasStrongNameMatch(account_name, userRow?.name);
              return res.json({
                account_name, name_match,
                ...(name_match ? { verification_token: signVerificationToken(req.user.email, account_number, bank_code, account_name) } : { registered_name: userRow?.name }),
              });
            }
          }
        } catch (e) {
          console.error('[verifyAccount] Paystack fallback error:', e.message);
        }
      }

      return res.status(400).json({
        message: `We can't automatically verify accounts at this bank yet.`,
        unverifiable: true,
      });
    }

    return res.status(400).json({ message: r.data?.message || 'Could not verify this account. Please check the details and try again.' });
  } catch (err) {
    console.error('[verifyAccount] error:', err.message);
    res.status(500).json({ message: 'Server error verifying account' });
  }
};

module.exports = { initializePayment, verifyPayment, verifyInline, verifyBeacon, validateCoupon, walletSubscribe, redeemToken, hasPriorSubscription, scheduleDowngrade, cancelScheduledDowngrade, initializeBankTransferCharge, checkBankTransferStatus, verifyAccount };