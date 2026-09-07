'use strict';

// deepseekUsage.js — self-accumulated request/token usage for DeepSeek,
// same pattern as geminiUsage.js. DeepSeek exposes real token counts in
// every response's `usage` block (prompt_tokens/completion_tokens), so
// this is measured, not estimated.

const supabase = require('../config/db');

const USAGE_KEY = 'deepseek_usage_tracker_json';
const currentMonthKey = () => new Date().toISOString().slice(0, 7);

const loadTracker = async () => {
  let row = null;
  try {
    ({ data: row } = await supabase.from('site_settings').select('value').eq('key', USAGE_KEY).single());
  } catch (e) { /* no tracker row yet */ }
  try { return JSON.parse(row?.value || '{}'); } catch (e) { return {}; }
};

const recordDeepSeekUsage = async (usage, feature) => {
  try {
    const tracker = await loadTracker();
    const month = currentMonthKey();
    if (!tracker[month]) tracker[month] = { requests: 0, promptTokens: 0, outputTokens: 0, byFeature: {} };
    const stats = tracker[month];
    stats.requests += 1;
    stats.promptTokens += Number(usage?.prompt_tokens) || 0;
    stats.outputTokens += Number(usage?.completion_tokens) || 0;
    if (feature) stats.byFeature[feature] = (stats.byFeature[feature] || 0) + 1;

    const months = Object.keys(tracker).sort().slice(-6);
    const trimmed = Object.fromEntries(months.map(m => [m, tracker[m]]));
    await supabase.from('site_settings').upsert(
      { key: USAGE_KEY, value: JSON.stringify(trimmed), updated_at: new Date() },
      { onConflict: 'key' }
    );
  } catch (e) {
    console.error('[deepseekUsage] Failed to record usage:', e.message);
  }
};

const getDeepSeekUsageSummary = async () => {
  const tracker = await loadTracker();
  const month = currentMonthKey();
  const current = tracker[month] || { requests: 0, promptTokens: 0, outputTokens: 0, byFeature: {} };
  return { month, ...current, configured: !!process.env.DEEPSEEK_API_KEY };
};

module.exports = { recordDeepSeekUsage, getDeepSeekUsageSummary };
