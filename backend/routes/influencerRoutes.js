const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const supabase = require('../config/db');
const { protect } = require('../middleware/auth');
const { hasPriorSubscription } = require('../controllers/paymentController');
const { notifyUser } = require('../utils/notify');

// ── Notification helper ──────────────────────────────────────────────────────
const insertNotification = async (userId, type, title, message, metadata = {}) => {
  try {
    await notifyUser(userId, { type, title, message, metadata });
  } catch (e) {
    console.error('[insertNotification] error:', e.message);
  }
};

// ── GET /api/influencer/profile ──────────────────────────────────────────────
// Returns the influencer_profiles row for the logged-in user
router.get('/profile', protect, async (req, res) => {
  try {
    const userId = req.user.id;

    const { data: profile, error } = await supabase
      .from('influencer_profiles')
      .select('id, user_id, handle, platform, community_desc, niche, audience_size, commission_rate, discount_pct, total_referrals, active_referrals, total_earnings, withdrawn_amount, available_balance, pending_withdrawal, status, coupon_code, created_at')
      .eq('user_id', userId)
      .single();

    if (error || !profile) {
      return res.status(404).json({ message: 'Influencer profile not found. You may not be approved yet.' });
    }

    res.json({ message: 'Profile retrieved', profile });
  } catch (err) {
    console.error('GET /influencer/profile error:', err.message);
    res.status(500).json({ message: 'Server error fetching influencer profile' });
  }
});

// ── POST /api/influencer/coupon ──────────────────────────────────────────────
// Influencer sets their own coupon code (one-time, validated uniqueness)
router.post('/coupon', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { coupon_code } = req.body;

    if (!coupon_code) {
      return res.status(400).json({ message: 'Coupon code is required' });
    }

    const code = coupon_code.toUpperCase().trim();

    if (!/^[A-Z0-9]{3,20}$/.test(code)) {
      return res.status(400).json({ message: 'Code must be 3-20 letters/numbers only, no spaces or symbols' });
    }

    // Find the influencer profile for this user
    const { data: profile, error: profileErr } = await supabase
      .from('influencer_profiles')
      .select('id, coupon_code, status')
      .eq('user_id', userId)
      .single();

    if (profileErr || !profile) {
      return res.status(404).json({ message: 'Influencer profile not found. You may not be approved yet.' });
    }

    if (profile.status !== 'active' && profile.status !== 'approved') {
      return res.status(403).json({ message: 'Your influencer account is not yet approved by admin.' });
    }

    if (profile.coupon_code) {
      return res.status(400).json({ message: `You already have an active coupon code: ${profile.coupon_code}. Contact support to change it.` });
    }

    // Check uniqueness across all influencers
    const { data: existing } = await supabase
      .from('influencer_profiles')
      .select('id')
      .eq('coupon_code', code)
      .neq('id', profile.id)
      .single();

    if (existing) {
      return res.status(400).json({ message: `The code "${code}" is already taken. Please choose another.` });
    }

    const { error: updateErr } = await supabase
      .from('influencer_profiles')
      .update({ coupon_code: code, updated_at: new Date() })
      .eq('id', profile.id);

    if (updateErr) {
      console.error('Coupon save error:', updateErr.message);
      return res.status(500).json({ message: 'Error saving coupon code', error: updateErr.message });
    }

    // Confirmation notification
    await insertNotification(
      userId,
      'coupon',
      `Your Coupon Code: ${code}`,
      `Your coupon code ${code} is now active. Share it with your audience to start earning commission!`,
      { coupon_code: code }
    );

    res.json({ message: 'Coupon code activated successfully', coupon_code: code });
  } catch (err) {
    console.error('POST /influencer/coupon error:', err.message);
    res.status(500).json({ message: 'Server error saving coupon code' });
  }
});

// ── POST /api/influencer/apply ───────────────────────────────────────────────
// User applies to become an influencer (from UserDashboard Settings)
router.post('/apply', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { handle, platform, audience_size, niche, community_desc, whatsapp } = req.body;

    if (!handle || !platform) {
      return res.status(400).json({ message: 'Handle and platform are required' });
    }

    // Server-side backstop for the frontend's sanitizeWhatsapp() input
    // filter, same rule as profileController.js updateProfile: digits only,
    // one optional leading "+", max 14 digits.
    const cleanWhatsapp = whatsapp
      ? (String(whatsapp).trim().startsWith('+') ? '+' : '') + String(whatsapp).replace(/[^\d]/g, '').slice(0, 14)
      : null;

    // Check if already applied
    const { data: existingUser } = await supabase
      .from('users')
      .select('inf_application_status, inf_banned')
      .eq('id', userId)
      .single();

    if (existingUser?.inf_banned) {
      return res.status(403).json({ message: 'Your account is not eligible to apply as an influencer. Contact support if you believe this is a mistake.' });
    }

    if (existingUser && ['pending', 'approved'].includes(existingUser.inf_application_status)) {
      return res.status(400).json({ message: `You already have an application with status: ${existingUser.inf_application_status}` });
    }

    // Application status lives on the users row; influencer_profiles is only
    // created on approval (see PUT /admin/influencer-applications/:userId/approve),
    // since its status column only allows post-approval states.
    const { error: updateErr } = await supabase
      .from('users')
      .update({
        inf_application_status: 'pending',
        inf_handle: handle,
        inf_platform: platform,
        inf_audience_size: audience_size || null,
        inf_niche: niche || null,
        inf_community_desc: community_desc || null,
        inf_whatsapp: cleanWhatsapp,
        inf_applied_at: new Date(),
        updated_at: new Date(),
      })
      .eq('id', userId);

    if (updateErr) {
      console.error('Influencer apply error:', updateErr.message);
      return res.status(500).json({ message: 'Error submitting application', error: updateErr.message });
    }

    res.json({ message: 'Application submitted successfully. Admin will review it shortly.' });
  } catch (err) {
    console.error('POST /influencer/apply error:', err.message);
    res.status(500).json({ message: 'Server error submitting application' });
  }
});

// ── POST /api/coupon/validate ─────────────────────────────────────────────────
// Public endpoint — validates coupon code and returns discount info
// Called by PricingPage before checkout
router.post('/coupon/validate', async (req, res) => {
  try {
    const { coupon_code } = req.body;
    if (!coupon_code) return res.status(400).json({ valid: false, message: 'Coupon code is required' });

    const code = coupon_code.toUpperCase().trim();

    // Optional auth — this endpoint is also used by logged-out visitors browsing
    // pricing, so a missing/invalid token just means we can't check eligibility yet
    // (real enforcement still happens at checkout). If the visitor IS logged in,
    // coupons are a first-time-subscriber offer only.
    const token = req.headers.authorization?.split(' ')[1];
    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const { data: userRow } = await supabase.from('users').select('id').eq('id', decoded.id).single();
        if (userRow && await hasPriorSubscription(userRow.id)) {
          return res.status(200).json({ valid: false, message: 'Coupon not applied. Coupon codes are valid for first-time subscribers only.' });
        }
      } catch (e) { /* invalid/expired token — treat as anonymous, checkout will still enforce this */ }
    }

    // Find influencer with this coupon code
    const { data: inf, error } = await supabase
      .from('influencer_profiles')
      .select('id, user_id, coupon_code, commission_rate, status')
      .eq('coupon_code', code)
      .eq('status', 'active')
      .single();

    if (error || !inf) {
      return res.status(200).json({ valid: false, message: 'Coupon code not found or inactive.' });
    }

    // Get discount percentage from site_settings
    const { data: setting } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'coupon_discount_pct')
      .single();

    const discountPct = Number(setting?.value || 10);

    res.json({
      valid: true,
      coupon_code: code,
      influencer_id: inf.id,
      discount_pct: discountPct,
      message: `Code ${code} gives you ${discountPct}% off your first payment!`,
    });
  } catch (err) {
    console.error('Coupon validate error:', err.message);
    res.status(500).json({ valid: false, message: 'Server error validating coupon.' });
  }
});

// ── GET /api/influencer/inactive-subscribers ─────────────────────────────────
// Returns list of users who signed up via influencer's coupon but not yet active
router.get('/inactive-subscribers', protect, async (req, res) => {
  try {
    // Resolve influencer profile from email
    const { data: userRow } = await supabase
      .from('users')
      .select('id')
      .eq('email', req.user.email)
      .single();

    if (!userRow) return res.status(404).json({ message: 'User not found' });

    const { data: infProfile } = await supabase
      .from('influencer_profiles')
      .select('id, coupon_code')
      .eq('user_id', userRow.id)
      .single();

    if (!infProfile?.coupon_code) {
      return res.json({ message: 'No coupon code set', inactive: [] });
    }

    // Find all subscriptions using this coupon
    const { data: subs } = await supabase
      .from('subscriptions')
      .select('user_id, plan, status, coupon_code')
      .eq('coupon_code', infProfile.coupon_code);

    if (!subs || subs.length === 0) {
      return res.json({ message: 'No subscribers yet', inactive: [] });
    }

    // Get user details for each subscriber
    const userIds = [...new Set(subs.map(s => s.user_id))];
    const { data: users } = await supabase
      .from('users')
      .select('id, name, email, whatsapp, subscription_plan, subscription_expires')
      .in('id', userIds);

    // Filter for inactive (trial or expired)
    const now = new Date();
    const inactive = (users || []).filter(u => {
      const isExpired = u.subscription_expires && new Date(u.subscription_expires) < now;
      return u.subscription_plan === 'trial' || isExpired ||
             !['basic','pro','elite'].includes(u.subscription_plan);
    }).map(u => ({
      id:                u.id,
      name:              u.name || 'VipRemota User',
      whatsapp:          u.whatsapp || null,
      subscription_plan: u.subscription_plan || 'trial',
      status:            ['basic','pro','elite'].includes(u.subscription_plan) &&
                         u.subscription_expires && new Date(u.subscription_expires) > now
                           ? 'Active' : 'Inactive',
    }));

    res.json({ message: 'Inactive subscribers retrieved', inactive, coupon_code: infProfile.coupon_code });
  } catch (err) {
    console.error('[inactive-subscribers] Error:', err.message);
    res.status(500).json({ message: 'Server error' });
  }
});

// ── GET /api/influencer/subscribers ──────────────────────────────────────────
// Real subscribers this influencer actually earned commission from, sourced
// directly from subscriptions.influencer_id. IMPORTANT, confirmed live
// against real data rather than assumed: subscriptions.influencer_id
// references influencer_profiles.id (the profile's own primary key), NOT
// users.id - a different convention than withdrawals.influencer_id, which
// does reference users.id. Also returns a monthly earnings rollup computed
// from these same real rows, replacing what used to be an always-empty
// array (the old /api/referrals response never actually included a
// monthly_earnings field, and its "referrals" were an unrelated flat-credit
// referral system, not influencer commission - confirmed live, not assumed).
router.get('/subscribers', protect, async (req, res) => {
  try {
    const { data: userRow } = await supabase.from('users').select('id').eq('email', req.user.email).single();
    if (!userRow) return res.status(404).json({ message: 'User not found' });

    const { data: inf } = await supabase
      .from('influencer_profiles')
      .select('id, commission_rate')
      .eq('user_id', userRow.id)
      .single();
    if (!inf) return res.status(404).json({ message: 'Influencer profile not found' });

    const { data: subs, error } = await supabase
      .from('subscriptions')
      .select('id, plan, amount_paid, status, created_at, users:user_id(name, email, whatsapp)')
      .eq('influencer_id', inf.id)
      .order('created_at', { ascending: false });
    if (error) throw error;

    const commissionRate = Number(inf.commission_rate || 0);
    // Field names match exactly what the dashboard's referral table
    // already expects (r.name, r.plan, r.revenue, r.commission, r.email,
    // r.whatsapp, r.joined) - it was written for this shape, but the old
    // /api/referrals data never actually had these fields.
    const subscribers = (subs || []).map(s => {
      const isActive = s.status === 'active';
      const revenue = Number(s.amount_paid || 0);
      return {
        id: s.id,
        name: s.users?.name || 'VipRemota User',
        email: s.users?.email || '',
        whatsapp: s.users?.whatsapp || null,
        plan: s.plan,
        status: isActive ? 'Active' : 'Trial',
        joined: s.created_at ? s.created_at.split('T')[0] : '-',
        revenue,
        commission: isActive ? Math.round(revenue * commissionRate / 100) : 0,
        created_at: s.created_at,
      };
    });

    // Monthly rollup for the current year only - matches the existing
    // report picker's short-month-name format ("Jul") and its "Period: {x}
    // 2026" label, which already assumes the current year.
    const currentYear = new Date().getFullYear();
    const monthlyMap = {};
    subscribers.filter(s => s.status === 'Active' && new Date(s.created_at).getFullYear() === currentYear)
      .forEach(s => {
        const month = new Date(s.created_at).toLocaleString('default', { month: 'short' });
        if (!monthlyMap[month]) monthlyMap[month] = { month, referrals: 0, revenue: 0, earnings: 0, _sort: new Date(s.created_at).getMonth() };
        monthlyMap[month].referrals += 1;
        monthlyMap[month].revenue += s.revenue;
        monthlyMap[month].earnings += s.commission;
      });
    const monthlyEarnings = Object.values(monthlyMap)
      .sort((a, b) => a._sort - b._sort)
      .map(({ _sort, ...m }) => m);

    res.json({ subscribers, monthlyEarnings, commissionRate });
  } catch (err) {
    console.error('[influencer/subscribers] error:', err.message);
    res.status(500).json({ message: 'Server error fetching subscribers' });
  }
});

module.exports = router;