const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const supabase = require('../config/db');
const { notifyUser } = require('../utils/notify');

router.use(protect);

// GET /api/referrals — get my referrals and wallet summary
router.get('/', async (req, res) => {
  try {
    // ── Resolve UUID from email (matches auth pattern across project) ──
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id, credits, my_referral_code')
      .eq('email', req.user.email)
      .single();

    if (userErr || !userRow) {
      console.error('[referrals] User lookup error:', userErr?.message);
      return res.status(404).json({ message: 'User not found' });
    }

    const userId = userRow.id;

    // ── Fetch referrals with referred user details ──
    const { data: referrals, error: refErr } = await supabase
      .from('referrals')
      .select(`
        id, joined_at, credit_earned,
        referred_user:referred_user_id (
          name, subscription_plan, whatsapp, created_at
        )
      `)
      .eq('referrer_id', userId)
      .order('joined_at', { ascending: false });

    if (refErr) {
      console.error('[referrals] Fetch error:', refErr.message);
      return res.status(500).json({ message: 'Error fetching referrals', error: refErr.message });
    }

    // ── Fetch credit transaction history ──
    const { data: creditHistory } = await supabase
      .from('credit_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    // ── Flatten referral list for frontend ──
    // Frontend expects: referred_name, subscription_plan, created_at, credit_earned at top level
    const flatReferrals = (referrals || []).map(r => ({
      id:                r.id,
      referred_name:     r.referred_user?.name       || 'VipRemota User',
      subscription_plan: r.referred_user?.subscription_plan || 'trial',
      whatsapp:          r.referred_user?.whatsapp   || null,
      created_at:        r.joined_at || r.referred_user?.created_at,
      credit_earned:     r.credit_earned             || 0,
      status:            ['basic','pro','elite'].includes(r.referred_user?.subscription_plan)
                           ? 'Active' : 'Trial',
    }));

    const activeCount = flatReferrals.filter(r => r.status === 'Active').length;

    res.json({
      message:       'Referral data retrieved',
      referral_code: userRow.my_referral_code || '',
      total_credits: userRow.credits          || 0,
      wallet: {
        balance: userRow.credits || 0,
      },
      stats: {
        total:   flatReferrals.length,
        active:  activeCount,
        credits: userRow.credits || 0,
      },
      referrals:     flatReferrals,
      creditHistory: creditHistory || [],
    });

  } catch (err) {
    console.error('[referrals] Unexpected error:', err.message);
    res.status(500).json({ message: 'Server error fetching referrals' });
  }
});

// GET /api/referrals/withdrawals — my withdrawal request history
router.get('/withdrawals', async (req, res) => {
  try {
    const { data: userRow, error: userErr } = await supabase
      .from('users').select('id').eq('email', req.user.email).single();
    if (userErr || !userRow) return res.status(404).json({ message: 'User not found' });

    // Joined so the dashboard can actually show which account each payout
    // went to - the withdrawals table itself only stores payment_method_id.
    const { data, error } = await supabase
      .from('withdrawals')
      .select('*, payment_methods:payment_method_id(type, bank_name, account_number, account_name, phone_number)')
      .eq('influencer_id', userRow.id)
      .order('requested_at', { ascending: false });

    if (error) return res.status(500).json({ message: 'Error fetching withdrawals', error: error.message });
    res.json({ withdrawals: data || [] });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching withdrawals' });
  }
});

// POST /api/referrals/withdraw — request a payout of referral/influencer earnings
router.post('/withdraw', async (req, res) => {
  try {
    const { amount, payment_method_id } = req.body;
    const requested = Number(amount);
    if (!requested || requested <= 0) return res.status(400).json({ message: 'A valid amount is required' });
    if (!payment_method_id) return res.status(400).json({ message: 'A payout method is required' });

    const { data: userRow, error: userErr } = await supabase
      .from('users').select('id, name').eq('email', req.user.email).single();
    if (userErr || !userRow) return res.status(404).json({ message: 'User not found' });

    const { data: method } = await supabase
      .from('payment_methods').select('id').eq('id', payment_method_id).eq('user_id', userRow.id).single();
    if (!method) return res.status(400).json({ message: 'That payout method was not found on your account' });

    const { data: minSetting } = await supabase.from('site_settings').select('value').eq('key', 'min_withdrawal').single();
    const minWithdrawal = Number(minSetting?.value) || 5000;
    if (requested < minWithdrawal) {
      return res.status(400).json({ message: `Minimum withdrawal is ₦${minWithdrawal.toLocaleString('en-NG')}` });
    }

    const { data: infProfile } = await supabase
      .from('influencer_profiles').select('available_balance').eq('user_id', userRow.id).single();
    const availableBalance = Number(infProfile?.available_balance || 0);

    const { data: pendingRows } = await supabase
      .from('withdrawals').select('amount').eq('influencer_id', userRow.id).eq('status', 'pending');
    const pendingSum = (pendingRows || []).reduce((s, w) => s + Number(w.amount || 0), 0);

    const effectiveAvailable = availableBalance - pendingSum;
    if (requested > effectiveAvailable) {
      return res.status(400).json({ message: `Insufficient balance. Available: ₦${effectiveAvailable.toLocaleString('en-NG')}` });
    }

    const { data: withdrawal, error: insertErr } = await supabase
      .from('withdrawals')
      .insert({
        influencer_id: userRow.id, amount: requested, status: 'pending',
        payment_method_id, requested_at: new Date(),
      })
      .select()
      .single();

    if (insertErr) return res.status(500).json({ message: 'Error creating withdrawal request', error: insertErr.message });

    await notifyUser(userRow.id, {
      type: 'withdrawal_requested',
      title: 'Withdrawal Request Received',
      message: `Your request to withdraw ₦${requested.toLocaleString('en-NG')} has been received and is being processed. This usually takes 1-3 business days.`,
      metadata: { amount: requested, withdrawal_id: withdrawal.id },
    }).catch(() => {});

    res.json({ message: 'Withdrawal request submitted', withdrawal });
  } catch (err) {
    console.error('[withdraw] error:', err.message);
    res.status(500).json({ message: 'Server error processing withdrawal request' });
  }
});

module.exports = router;