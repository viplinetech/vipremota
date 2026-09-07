'use strict';
const webpush = require('web-push');
const supabase = require('../config/db');

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || 'mailto:support@vipremota.com',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// Sends a real system push notification to every device a user has
// subscribed from (they can have more than one, e.g. phone + desktop).
// Dead subscriptions (uninstalled app, revoked permission) return 404/410
// from the push service and are pruned automatically.
const sendPushToUser = async (userId, { title, body, url = '/', badgeCount }) => {
  if (!process.env.VAPID_PRIVATE_KEY) return;

  const { data: subs } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, keys_p256dh, keys_auth')
    .eq('user_id', userId);

  if (!subs || !subs.length) return;

  const payload = JSON.stringify({ title, body, url, badgeCount });

  await Promise.all(subs.map(async (sub) => {
    const pushSubscription = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys_p256dh, auth: sub.keys_auth },
    };
    try {
      await webpush.sendNotification(pushSubscription, payload);
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      } else {
        console.error('[sendPushToUser] push error:', err.message);
      }
    }
  }));
};

module.exports = { sendPushToUser };
