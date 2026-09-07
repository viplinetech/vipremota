'use strict';
const supabase = require('../config/db');
const { sendPushToUser } = require('./webPush');
const { sendEmail } = require('./sendEmail');
const { wrapEmail, getEmailLogoUrl } = require('./emailTemplates');

// Which user preference column gates email for each notification type.
// Anything not listed here (bonus, plan_change, coupon, account, admin_message,
// admin_broadcast) falls back to the general notif_email_alerts toggle, since
// those are account-level events users reasonably expect to be emailed about
// regardless of the more specific job/referral toggles.
const EMAIL_GATE_COLUMN = {
  job_match:          'notif_job_alerts',
  referral:           'notif_referral_alerts',
  referral_converted: 'notif_referral_alerts',
};

const dispatchPush = async (userId, title, message) => {
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  await sendPushToUser(userId, { title, body: message, badgeCount: count || 0 });
};

const dispatchEmail = async (userId, type, title, message) => {
  const { data: user } = await supabase
    .from('users')
    .select('email, name, notif_email_alerts, notif_job_alerts, notif_referral_alerts')
    .eq('id', userId)
    .single();
  if (!user?.email) return;

  const gateColumn = EMAIL_GATE_COLUMN[type] || 'notif_email_alerts';
  const allowed = user[gateColumn] !== false; // default on, only skip if explicitly turned off
  if (!allowed) return;

  await sendEmail({
    to: user.email,
    subject: title,
    html: wrapEmail({
      heading: title,
      body: `<p>Hi ${user.name || 'there'},</p><p>${message.replace(/\n/g, '<br/>')}</p>`,
      ctaText: 'Open VipRemota',
      ctaUrl: process.env.FRONTEND_URL || 'https://vipremota.com/dashboard',
      footerNote: 'You can turn this off anytime in Dashboard → Settings → Notifications.',
      logoUrl: await getEmailLogoUrl(),
    }),
  });
};

// Single choke point for creating a user-facing notification: writes the
// in-app notification bell entry (awaited, so callers know it was recorded),
// then sends a real push if the user has an active subscription and emails
// them (styled, branded HTML) if their preferences allow it for this type.
// Push and email are dispatched without awaiting them — they're side
// effects a caller (e.g. an admin action) shouldn't have to sit through a
// slow push/SES/SMTP round-trip for just to get a response back.
const notifyUser = async (userId, { type, title, message, metadata } = {}) => {
  if (!userId || !title || !message) return { inserted: false, error: 'Missing userId, title or message' };

  const { error } = await supabase.from('notifications').insert({
    user_id: userId,
    type,
    title,
    message,
    is_read: false,
    metadata: metadata && Object.keys(metadata).length ? JSON.stringify(metadata) : null,
    created_at: new Date(),
  });
  if (error) console.error('[notifyUser] insert error:', error.message);

  dispatchPush(userId, title, message).catch(e => console.error('[notifyUser] push dispatch error:', e.message));
  dispatchEmail(userId, type, title, message).catch(e => console.error('[notifyUser] email dispatch error:', e.message));

  return { inserted: !error, error: error?.message || null };
};

module.exports = { notifyUser };
