'use strict';

// Shared DeepSeek JSON-mode caller — the cheapest first-tier for
// non-sensitive, non-personal bulk content (Content Calendar today; never
// anything carrying a user's name/CV/contact details - see the honesty
// concerns that keep CV/Cover Letter on Gemini only).
//
// Cascade: ANY failure here (insufficient balance/402, rate limit/429,
// invalid JSON, network error, DeepSeek not configured at all) falls
// through to callGroqJSON - which itself cascades to Gemini free, then
// Gemini paid, on its own failure. So the full standing chain for any
// feature that calls this is:
//   DeepSeek -> Groq -> Gemini (free) -> Gemini (paid)
// and generation only actually errors out to the user if every single
// one of those is exhausted/unavailable.

const axios = require('axios');
const { callGroqJSON } = require('./groqJSON');
const { recordDeepSeekUsage } = require('./deepseekUsage');

const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
// Flash is the cheap/fast tier - plenty for structured short-form content
// like calendar entries and post drafts, no need for the Pro model's cost.
const MODEL = 'deepseek-v4-flash';
const TIMEOUT_MS = 20000; // fail fast so the cascade to Groq doesn't stall the user

const callDeepSeekJSON = async (prompt, maxTokens = 2200, feature = 'deepseek-json') => {
  if (!process.env.DEEPSEEK_API_KEY) {
    // Not configured - skip straight to the next link in the chain, no error.
    return callGroqJSON(prompt, maxTokens, feature);
  }

  try {
    const response = await axios.post(
      DEEPSEEK_URL,
      {
        model: MODEL,
        max_tokens: maxTokens,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: `${prompt}\n\nRespond with ONLY a valid JSON object.` }],
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
          'Content-Type': 'application/json',
        },
        timeout: TIMEOUT_MS,
      }
    );

    const usage = response.data?.usage;
    recordDeepSeekUsage(usage, feature); // fire-and-forget

    const raw = response.data?.choices?.[0]?.message?.content;
    if (!raw) throw new Error('DeepSeek returned an empty response');

    try {
      return JSON.parse(raw);
    } catch (e) {
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        try { return JSON.parse(match[0]); } catch (e2) { /* fall through */ }
      }
      throw new Error('DeepSeek response was not valid JSON');
    }
  } catch (err) {
    const status = err.response?.status;
    const reason = status === 402 ? 'insufficient balance'
      : status === 429 ? 'rate limited'
      : err.message;
    console.warn(`[deepseekJSON] DeepSeek failed for "${feature}" (${reason}), falling back to Groq`);
    return callGroqJSON(prompt, maxTokens, feature);
  }
};

module.exports = { callDeepSeekJSON };
