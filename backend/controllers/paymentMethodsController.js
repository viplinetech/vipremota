// paymentMethodsController.js
// CRUD for an influencer's (or any user's) saved payout methods — bank
// accounts and mobile-money wallets they can withdraw referral earnings to.

const jwt = require('jsonwebtoken');
const supabase = require('../config/db');

const resolveUserId = async (email) => {
  const { data } = await supabase.from('users').select('id').eq('email', email).single();
  return data?.id || null;
};

// GET /api/profile/payment-methods
const listPaymentMethods = async (req, res) => {
  try {
    const userId = await resolveUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { data, error } = await supabase
      .from('payment_methods')
      .select('*')
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ message: 'Error fetching payment methods', error: error.message });
    res.json({ payment_methods: data || [] });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching payment methods' });
  }
};

// POST /api/profile/payment-method
const addPaymentMethod = async (req, res) => {
  try {
    const userId = await resolveUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    // Nigerian bank accounts only - the real column is bank_name, not
    // "bank" (confirmed live: inserting "bank" threw PGRST204, "column
    // not found in schema cache" - that mismatch was the actual cause of
    // "Error Saving Payment Method").
    const { bank, bank_code, account_number, account_name, verification_token } = req.body;
    if (!bank || !account_number || !account_name) {
      return res.status(400).json({ message: 'Bank, account number and account name are required' });
    }

    // is_verified/account_name are NEVER trusted directly from the client -
    // only a valid, server-issued verification_token (minted by
    // paymentController.js verifyAccount, only after it genuinely called
    // Flutterwave/Paystack and confirmed a name match) for THIS exact
    // account_number/bank_code/requesting-user proves it. Confirmed
    // exploitable before this fix: a raw POST here with a fabricated
    // is_verified:true and an arbitrary account_name (e.g. someone else's
    // real account under a name that was never actually checked) bypassed
    // the entire bank-verification anti-fraud system. No token (or an
    // invalid/expired/mismatched one) always falls through as unverified -
    // the same honest outcome as the "unverifiable bank, confirm it
    // yourself" manual-override path on the frontend, which never has a
    // token to begin with.
    let verified = false;
    let finalAccountName = account_name;
    if (verification_token) {
      try {
        const decoded = jwt.verify(verification_token, process.env.JWT_SECRET);
        if (
          decoded.purpose === 'payment_method_verification' &&
          decoded.email === req.user.email &&
          decoded.account_number === account_number &&
          decoded.bank_code === bank_code
        ) {
          verified = true;
          finalAccountName = decoded.account_name;
        }
      } catch { /* invalid/expired token - falls through as unverified */ }
    }

    if (req.body.is_default) {
      await supabase.from('payment_methods').update({ is_default: false }).eq('user_id', userId);
    }

    const { data, error } = await supabase
      .from('payment_methods')
      .insert({
        user_id: userId, type: 'bank', bank_name: bank,
        account_number, account_name: finalAccountName,
        is_default: !!req.body.is_default,
        is_verified: verified,
        verified_at: verified ? new Date() : null,
      })
      .select()
      .single();

    if (error) return res.status(500).json({ message: 'Error saving payment method', error: error.message });
    res.json({ message: 'Payment method saved', payment_method: data });
  } catch (err) {
    console.error('[addPaymentMethod] error:', err.message);
    res.status(500).json({ message: 'Server error saving payment method' });
  }
};

// DELETE /api/profile/payment-method/:id
const deletePaymentMethod = async (req, res) => {
  try {
    const userId = await resolveUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { error } = await supabase
      .from('payment_methods')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', userId); // scoped to owner — can't delete someone else's method

    if (error) return res.status(500).json({ message: 'Error removing payment method', error: error.message });
    res.json({ message: 'Payment method removed' });
  } catch (err) {
    res.status(500).json({ message: 'Server error removing payment method' });
  }
};

// PUT /api/profile/payment-method/:id/default
const setDefaultPaymentMethod = async (req, res) => {
  try {
    const userId = await resolveUserId(req.user.email);
    if (!userId) return res.status(404).json({ message: 'User not found' });

    const { data: target } = await supabase.from('payment_methods').select('id').eq('id', req.params.id).eq('user_id', userId).single();
    if (!target) return res.status(404).json({ message: 'Payment method not found' });

    await supabase.from('payment_methods').update({ is_default: false }).eq('user_id', userId);
    const { error } = await supabase.from('payment_methods').update({ is_default: true }).eq('id', req.params.id);

    if (error) return res.status(500).json({ message: 'Error updating default method', error: error.message });
    res.json({ message: 'Default payment method updated' });
  } catch (err) {
    res.status(500).json({ message: 'Server error updating default method' });
  }
};

module.exports = { listPaymentMethods, addPaymentMethod, deletePaymentMethod, setDefaultPaymentMethod };
