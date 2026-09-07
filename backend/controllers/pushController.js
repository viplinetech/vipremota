'use strict';
const supabase = require('../config/db');

// GET /api/push/public-key — public, no auth required, the frontend needs
// this before it can even ask the browser to create a push subscription.
const getPublicKey = (req, res) => {
  if (!process.env.VAPID_PUBLIC_KEY) {
    return res.status(503).json({ message: 'Push notifications are not configured yet' });
  }
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
};

// POST /api/push/subscribe — saves (or refreshes) this device's push subscription.
const subscribe = async (req, res) => {
  try {
    const { endpoint, keys } = req.body?.subscription || {};
    if (!endpoint || !keys?.p256dh || !keys?.auth) {
      return res.status(400).json({ message: 'Invalid push subscription payload' });
    }

    const { error } = await supabase
      .from('push_subscriptions')
      .upsert({
        user_id: req.user.id,
        endpoint,
        keys_p256dh: keys.p256dh,
        keys_auth: keys.auth,
        user_agent: req.headers['user-agent'] || null,
        updated_at: new Date(),
      }, { onConflict: 'endpoint' });

    if (error) throw error;
    res.json({ message: 'Subscribed to push notifications' });
  } catch (err) {
    console.error('[push subscribe] Error:', err.message);
    res.status(500).json({ message: 'Failed to save push subscription' });
  }
};

// POST /api/push/unsubscribe — removes this device's subscription (user turned it off).
const unsubscribe = async (req, res) => {
  try {
    const { endpoint } = req.body || {};
    if (!endpoint) return res.status(400).json({ message: 'endpoint is required' });

    await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', req.user.id);
    res.json({ message: 'Unsubscribed from push notifications' });
  } catch (err) {
    console.error('[push unsubscribe] Error:', err.message);
    res.status(500).json({ message: 'Failed to remove push subscription' });
  }
};

module.exports = { getPublicKey, subscribe, unsubscribe };
