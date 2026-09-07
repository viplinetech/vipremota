'use strict';

// geminiUsage.js — self-accumulated request/token usage for Gemini, tracked
// SEPARATELY per key (free-tier project vs. paid project) since they're
// genuinely different quotas/bills. Gemini has no live rate-limit-header
// endpoint the way Groq does, so this accumulates from each real call's
// response.usageMetadata (promptTokenCount / candidatesTokenCount /
// thoughtsTokenCount / totalTokenCount) — real measured numbers, not
// estimates. Persisted the same way as groqUsage.js / claudeText.js: a
// single row in site_settings.

const supabase = require('../config/db');

const USAGE_KEY = 'gemini_usage_tracker_json';
const DAILY_FREE_KEY = 'gemini_free_daily_requests_json';

// ── Rolling 60-second window tracker for the free key's real limit ─────────
// Confirmed live: the free key isn't gated by a daily allowance, it's
// gated by GenerateRequestsPerMinutePerProjectPerModel-FreeTier (15/min),
// a rolling window, not a fixed calendar-minute bucket. Gemini has no live
// "remaining quota" response header the way Groq does (it only tells you
// anything once you've already gone over), so this is self-tracked - an
// in-memory list of the free key's own attempt timestamps (success AND
// failure both count, since both are real requests sent to Google,
// whichever way its own internal accounting actually works). In-memory
// only - resets on a backend restart, which just means the indicator
// starts back at 0/15, not a source-of-truth problem, since the real
// quota lives at Google, this only mirrors it for the admin's benefit.
const FREE_WINDOW_MS = 60 * 1000;
const FREE_WINDOW_LIMIT = 15;
let freeRequestTimestamps = [];

const recordFreeAttempt = () => {
  const now = Date.now();
  freeRequestTimestamps.push(now);
  freeRequestTimestamps = freeRequestTimestamps.filter(t => now - t < FREE_WINDOW_MS);
};

const getFreeWindowStatus = () => {
  const now = Date.now();
  freeRequestTimestamps = freeRequestTimestamps.filter(t => now - t < FREE_WINDOW_MS);
  const used = freeRequestTimestamps.length;
  const oldest = freeRequestTimestamps[0];
  // Time until the oldest request in the window ages out and frees up a
  // slot - not a fixed "resets every 60s on the clock" countdown, since
  // this is a rolling window, not a fixed bucket.
  const resetInMs = used > 0 ? Math.max(0, FREE_WINDOW_MS - (now - oldest)) : 0;
  return { used, limit: FREE_WINDOW_LIMIT, resetInMs };
};

const currentMonthKey = () => new Date().toISOString().slice(0, 7); // "2026-09"
// Google's real free-tier quota resets per CALENDAR DAY, per model - the
// monthly totals below are useful for cost/volume trends, but they don't
// tell you anything about whether TODAY's free allowance is exhausted,
// which is what actually decides whether the next call falls to paid.
// Tracked separately, at day granularity, just for the free key.
const currentDayKey = () => new Date().toISOString().slice(0, 10); // "2026-09-05"

const emptyKeyStats = () => ({
  requests: 0,
  promptTokens: 0,
  outputTokens: 0,
  thoughtsTokens: 0,
  totalTokens: 0,
});

const loadTracker = async () => {
  let row = null;
  try {
    ({ data: row } = await supabase.from('site_settings').select('value').eq('key', USAGE_KEY).single());
  } catch (e) { /* no tracker row yet */ }
  try { return JSON.parse(row?.value || '{}'); } catch (e) { return {}; }
};

// Records one real call. keyType is 'free' or 'paid' — whichever key
// actually served the request (not just whichever was tried first).
// Fire-and-forget from callers — never allowed to block or fail the
// actual feature that triggered the call.
const loadDailyFreeTracker = async () => {
  let row = null;
  try {
    ({ data: row } = await supabase.from('site_settings').select('value').eq('key', DAILY_FREE_KEY).single());
  } catch (e) { /* no tracker row yet */ }
  try { return JSON.parse(row?.value || '{}'); } catch (e) { return {}; }
};

const recordGeminiUsage = async (keyType, usageMetadata, feature) => {
  try {
    if (keyType !== 'free' && keyType !== 'paid') return;
    const tracker = await loadTracker();
    const month = currentMonthKey();
    if (!tracker[month]) tracker[month] = { free: emptyKeyStats(), paid: emptyKeyStats() };
    if (!tracker[month][keyType]) tracker[month][keyType] = emptyKeyStats();

    const stats = tracker[month][keyType];
    stats.requests += 1;
    stats.promptTokens   += Number(usageMetadata?.promptTokenCount) || 0;
    stats.outputTokens   += Number(usageMetadata?.candidatesTokenCount) || 0;
    stats.thoughtsTokens += Number(usageMetadata?.thoughtsTokenCount) || 0;
    stats.totalTokens    += Number(usageMetadata?.totalTokenCount) || 0;

    // Lightweight per-feature breakdown (CV, cover-letter, batch-import-vision, etc.)
    if (feature) {
      if (!tracker[month].byFeature) tracker[month].byFeature = {};
      tracker[month].byFeature[feature] = (tracker[month].byFeature[feature] || 0) + 1;
    }

    // Keep the last 6 months only — running usage view, not a permanent ledger.
    const months = Object.keys(tracker).sort().slice(-6);
    const trimmed = Object.fromEntries(months.map(m => [m, tracker[m]]));

    await supabase.from('site_settings').upsert(
      { key: USAGE_KEY, value: JSON.stringify(trimmed), updated_at: new Date() },
      { onConflict: 'key' }
    );

    // Separate day-granularity counter, free key only - this is the number
    // that actually tracks against Google's real daily-reset quota. Never
    // cleared automatically (a new day just gets its own key, and this is
    // purely informational - Google enforces the real reset on its own
    // regardless of what this shows), kept for the last 35 days only.
    if (keyType === 'free') {
      const daily = await loadDailyFreeTracker();
      const day = currentDayKey();
      daily[day] = (daily[day] || 0) + 1;
      const days = Object.keys(daily).sort().slice(-35);
      const trimmedDaily = Object.fromEntries(days.map(d => [d, daily[d]]));
      await supabase.from('site_settings').upsert(
        { key: DAILY_FREE_KEY, value: JSON.stringify(trimmedDaily), updated_at: new Date() },
        { onConflict: 'key' }
      );
    }
  } catch (e) {
    console.error('[geminiUsage] Failed to record usage:', e.message);
  }
};

const getGeminiUsageSummary = async () => {
  const tracker = await loadTracker();
  const month = currentMonthKey();
  const current = tracker[month] || { free: emptyKeyStats(), paid: emptyKeyStats(), byFeature: {} };

  const dailyFree = await loadDailyFreeTracker();
  const today = currentDayKey();
  // Last 7 days of free-key requests, oldest first, for a small trend view -
  // this is what actually explains "why did paid get touched" (today's
  // real count against the real daily cap), not the monthly total above.
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10);
    return { day: d, requests: dailyFree[d] || 0 };
  });

  return {
    month,
    free: current.free || emptyKeyStats(),
    paid: current.paid || emptyKeyStats(),
    byFeature: current.byFeature || {},
    freeConfigured: !!process.env.GEMINI_API_KEY_FREE,
    paidConfigured: !!process.env.GEMINI_API_KEY,
    // IMPORTANT - this is genuinely different per model, confirmed LIVE
    // both times rather than assumed:
    //   gemini-3.6-flash (used until 2026-09-05): a real daily cap, 20
    //   requests/day per project (GenerateRequestsPerDayPerProjectPerModel).
    //   gemini-3.5-flash-lite (current model): NOT gated by a daily cap in
    //   testing - 25 rapid calls all hit GenerateRequestsPerMinutePerProject
    //   PerModel-FreeTier at 15 req/minute instead, a burst limit that
    //   resets every 60 seconds, never a 24-hour lockout. No daily-cap
    //   error was ever triggered, so no real RPD number is asserted here -
    //   there may not be one, or it may be high enough that a burst limit
    //   always hits first. Don't reintroduce a guessed number if this
    //   model ever changes again - re-verify live the same way.
    freeLimitKind: 'rpm', // 'rpm' (per-minute burst) or 'rpd' (per-day) - which one actually applies to the current model
    freeRpmLimit: 15,
    // The number that actually matters for "why did paid get touched" -
    // today's real free-key request count. With an RPM-gated model this is
    // informational (spread requests out and this stops mattering), not a
    // direct predictor the way it was under gemini-3.6-flash's daily cap.
    freeRequestsToday: dailyFree[today] || 0,
    freeRequestsLast7Days: last7Days,
    // Live-ish: how much of the rolling 60s free-tier window is currently
    // used, self-tracked in-memory (see recordFreeAttempt above) since
    // Gemini exposes no live "remaining quota" header. Resets to 0/15 on
    // a backend restart - cosmetic only, the real quota lives at Google.
    freeWindow: getFreeWindowStatus(),
  };
};

module.exports = { recordGeminiUsage, getGeminiUsageSummary, recordFreeAttempt, getFreeWindowStatus };
