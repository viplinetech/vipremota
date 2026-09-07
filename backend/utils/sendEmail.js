// sendEmail.js
// Tries Resend first (cheap/free-tier, primary provider). If Resend isn't
// configured, or rejects the send for any reason (quota exhausted, rate
// limited, key revoked, etc.), automatically falls back to Amazon SES so a
// production app never silently drops an email just because one provider
// ran out of daily/monthly allowance.

const axios = require('axios');
const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const { getSetting } = require('./getSetting');

const sendViaResend = async ({ to, subject, html }) => {
  const apiKey = await getSetting('resend_api_key', process.env.RESEND_API_KEY);
  const fromEmail = await getSetting('resend_from_email', process.env.RESEND_FROM_EMAIL || 'notifications@vipremota.com');
  const fromName = await getSetting('resend_from_name', process.env.RESEND_FROM_NAME || 'VipRemota');
  const replyTo = await getSetting('resend_reply_to', process.env.RESEND_REPLY_TO || '');

  if (!apiKey) return { sent: false, reason: 'no_api_key' };

  try {
    const res = await axios.post('https://api.resend.com/emails', {
      from: `${fromName} <${fromEmail}>`,
      to, subject, html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }, {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      validateStatus: () => true,
    });

    if (res.status >= 200 && res.status < 300) return { sent: true, id: res.data?.id, provider: 'resend' };
    console.error('[sendEmail][Resend] rejected:', res.status, res.data);
    return { sent: false, reason: res.data?.message || `status ${res.status}` };
  } catch (e) {
    console.error('[sendEmail][Resend] error:', e.message);
    return { sent: false, reason: e.message };
  }
};

const sendViaSES = async ({ to, subject, html }) => {
  const accessKeyId = await getSetting('aws_ses_access_key_id', process.env.AWS_SES_ACCESS_KEY_ID);
  const secretAccessKey = await getSetting('aws_ses_secret_access_key', process.env.AWS_SES_SECRET_ACCESS_KEY);
  const region = await getSetting('aws_ses_region', process.env.AWS_SES_REGION || 'us-east-1');
  const fromEmail = await getSetting('aws_ses_from_email', process.env.AWS_SES_FROM_EMAIL)
    || await getSetting('resend_from_email', process.env.RESEND_FROM_EMAIL || 'notifications@vipremota.com');
  const fromName = await getSetting('resend_from_name', process.env.RESEND_FROM_NAME || 'VipRemota');

  if (!accessKeyId || !secretAccessKey) return { sent: false, reason: 'no_aws_credentials' };

  try {
    const client = new SESClient({ region, credentials: { accessKeyId, secretAccessKey } });
    const toList = Array.isArray(to) ? to : [to];
    const res = await client.send(new SendEmailCommand({
      Source: `${fromName} <${fromEmail}>`,
      Destination: { ToAddresses: toList },
      Message: {
        Subject: { Data: subject, Charset: 'UTF-8' },
        Body: { Html: { Data: html, Charset: 'UTF-8' } },
      },
    }));
    return { sent: true, id: res.MessageId, provider: 'ses' };
  } catch (e) {
    console.error('[sendEmail][SES] error:', e.message);
    return { sent: false, reason: e.message };
  }
};

const sendEmail = async ({ to, subject, html }) => {
  const resendResult = await sendViaResend({ to, subject, html });
  if (resendResult.sent) return resendResult;

  console.warn(`[sendEmail] Resend failed (${resendResult.reason}), falling back to SES for`, to);
  const sesResult = await sendViaSES({ to, subject, html });
  if (sesResult.sent) return sesResult;

  console.error(`[sendEmail] Both providers failed for ${to} — Resend: ${resendResult.reason} | SES: ${sesResult.reason}`);
  return { sent: false, reason: `Resend: ${resendResult.reason} | SES: ${sesResult.reason}` };
};

module.exports = { sendEmail };
