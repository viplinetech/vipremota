'use strict';

// Posts a message to the VipRemota Jobs Telegram channel via the Bot API.
// Credentials come from site_settings (admin-configurable in Payment & API
// Keys), same pattern as Flutterwave/other keys - falls back to env vars so
// a server-level default still works if nothing's been set in the admin UI.

const axios = require('axios');
const supabase = require('../config/db');

const getTelegramConfig = async () => {
  const { data } = await supabase
    .from('site_settings')
    .select('key, value')
    .in('key', ['telegram_bot_token', 'telegram_channel_username']);
  const map = Object.fromEntries((data || []).map(r => [r.key, r.value]));
  return {
    botToken: (map.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || '').trim(),
    channel: (map.telegram_channel_username || process.env.TELEGRAM_CHANNEL_USERNAME || '').trim(),
  };
};

// `text` is plain text (Telegram parses URLs as clickable links automatically,
// no markdown/HTML needed for the simple hook+summary+link+hashtags shape
// this is used for).
const postToTelegramChannel = async (text) => {
  const { botToken, channel } = await getTelegramConfig();
  if (!botToken || !channel) {
    throw new Error('Telegram is not configured - add the bot token and channel username in Admin > Settings > Payment & API Keys.');
  }
  // A real BotFather token is always digits:35-alphanumeric-characters, e.g.
  // "8833980025:AAE39Qyu94xoJ46QLgaHK7J9eLpFhj98LF0" - anything else (extra
  // words pasted alongside it, spaces, etc.) means the saved field is wrong,
  // and sending it to Telegram as-is just produces an opaque 404 rather than
  // a clear error, so this catches that exact mistake before it ever reaches
  // the API call.
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
    throw new Error('The saved Telegram Bot Token looks malformed (it should be just digits, a colon, then letters/numbers, nothing else). Re-check it in Admin > Settings > Payment & API Keys.');
  }
  const chatId = channel.startsWith('@') ? channel : `@${channel}`;

  const res = await axios.post(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    chat_id: chatId,
    text,
    disable_web_page_preview: false,
  }, { timeout: 15000 });

  if (!res.data?.ok) throw new Error(res.data?.description || 'Telegram API returned an error');
  return res.data.result;
};

module.exports = { getTelegramConfig, postToTelegramChannel };
