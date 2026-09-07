'use strict';

// Shared Groq JSON-mode caller — extracted from linkedinController.js so
// any feature needing a single structured batch AI call (LinkedIn
// Optimizer, Content Calendar, etc.) uses the exact same client/parsing
// logic instead of re-implementing it per controller.
//
// Cascade: if every Groq attempt fails for ANY reason (rate limit, invalid
// JSON, timeout, whatever), this falls through to Gemini (free key, then
// paid key automatically - see geminiText.js) rather than surfacing an
// error to the user. This makes Groq → Gemini free → Gemini paid the
// standing reliability chain for every feature that calls callGroqJSON,
// so generation only actually fails if both Gemini keys are also out of
// quota/credit.

const Groq = require('groq-sdk');
const { resolveGroqModel } = require('./groqModel');
const { recordGroqRateLimit } = require('./groqUsage');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Occasionally the model itself produces structurally invalid JSON (e.g.
// closing a nested object one level too early) — Groq's own json_object
// validation catches this server-side and returns a 400 rather than
// passing it through. This is intermittent, not systemic, so a short retry
// is the right fix rather than treating it as a hard failure — most
// prompts succeed on the very next attempt with a fresh generation.
const MAX_ATTEMPTS = 3;

const callGroqJSON = async (prompt, maxTokens = 2200, feature = 'groq-json') => {
  const model = await resolveGroqModel();
  let lastErr;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const { data: response, response: rawResponse } = await groq.chat.completions.create({
        model,
        max_tokens: maxTokens,
        temperature: 0.7,
        // gpt-oss is a reasoning model — its hidden "thinking" tokens count
        // against max_tokens, and at the default effort they can eat the
        // entire budget before any real output is written (finish_reason:
        // "length" with an empty/truncated JSON body). Keeping reasoning low
        // leaves the budget for the actual article/output instead. Only valid
        // for gpt-oss models, so only sent when the resolved model is one —
        // if a future Groq deprecation ever falls back to a non-gpt-oss model,
        // sending this param would be rejected as an unknown option.
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }).withResponse();
      // Fire-and-forget - captures the real x-ratelimit-* headers Groq
      // returns on every call, for the Admin Dashboard's live usage card.
      // Never awaited, never allowed to slow down or fail the actual
      // feature that triggered this call.
      recordGroqRateLimit(rawResponse, model);
      const raw = response.choices[0].message.content;
      try {
        return JSON.parse(raw);
      } catch (e) {
        // Defensive fallback if the model wraps JSON in commentary/markdown
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          try { return JSON.parse(match[0]); } catch (e2) { /* fall through */ }
        }
        throw new Error('AI response was not valid JSON');
      }
    } catch (err) {
      lastErr = err;
      console.error(`[callGroqJSON] attempt ${attempt}/${MAX_ATTEMPTS} failed:`, err.message);
      if (attempt < MAX_ATTEMPTS) await new Promise(r => setTimeout(r, 500 * attempt));
    }
  }

  console.warn(`[callGroqJSON] all ${MAX_ATTEMPTS} Groq attempts failed for "${feature}", falling back to Gemini:`, lastErr.message);
  const { callGeminiJSON } = require('./geminiText');
  return callGeminiJSON(prompt, maxTokens, feature);
};

module.exports = { callGroqJSON };
