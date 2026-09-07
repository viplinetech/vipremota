'use strict';

// groqUsage.js — captures and persists the real, live rate-limit snapshot
// Groq returns on every API response (x-ratelimit-* headers), unlike
// Claude/Gemini where there's no such endpoint and usage has to be
// self-estimated from token counts. This is authoritative data straight
// from Groq's own systems, not a guess.

const supabase = require('../config/db');

const SNAPSHOT_KEY = 'groq_rate_limit_snapshot_json';

// Called after every real Groq call (see groqJSON.js) with the raw fetch
// Response. Fire-and-forget from the caller's side - a failure here should
// never block or slow down the actual feature that triggered the call.
const recordGroqRateLimit = async (response, model) => {
  try {
    const h = response.headers;
    const snapshot = {
      model,
      limitRequests:     Number(h.get('x-ratelimit-limit-requests')) || null,
      remainingRequests: Number(h.get('x-ratelimit-remaining-requests')) || null,
      limitTokens:        Number(h.get('x-ratelimit-limit-tokens')) || null,
      remainingTokens:    Number(h.get('x-ratelimit-remaining-tokens')) || null,
      resetRequests: h.get('x-ratelimit-reset-requests') || null,
      resetTokens:   h.get('x-ratelimit-reset-tokens') || null,
      capturedAt: new Date().toISOString(),
    };
    if (snapshot.limitRequests === null && snapshot.limitTokens === null) return; // headers missing, skip silently
    await supabase.from('site_settings').upsert(
      { key: SNAPSHOT_KEY, value: JSON.stringify(snapshot), updated_at: new Date() },
      { onConflict: 'key' }
    );
  } catch (e) {
    console.error('[groqUsage] Failed to record rate-limit snapshot:', e.message);
  }
};

const getGroqRateLimitSnapshot = async () => {
  try {
    const { data } = await supabase.from('site_settings').select('value').eq('key', SNAPSHOT_KEY).single();
    return data?.value ? JSON.parse(data.value) : null;
  } catch (e) {
    return null;
  }
};

module.exports = { recordGroqRateLimit, getGroqRateLimitSnapshot };
