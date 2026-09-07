'use strict';

// geminiText.js — plain-text (and image+text vision) Gemini caller for
// CV/Cover Letter generation and batch job-import screenshot extraction.
// Model name confirmed live against the real API - gemini-2.5-flash and
// gemini-2.0-flash are both retired for new callers as of this writing;
// the API's own error response names the current replacement (see the
// SDK's error message if this one is ever retired).
//
// Free-tier fallback: enabling billing on a Gemini project removes its
// free allowance entirely (Google doesn't layer paid billing on top of
// the free tier the way some other Google Cloud services do) - so getting
// "free quota first, then billed overflow" requires two separate
// projects/keys. GEMINI_API_KEY_FREE (a second, no-billing project) is
// tried first; only a genuine quota/rate-limit error falls through to the
// paid GEMINI_API_KEY. Any other error (bad prompt, safety block, etc.)
// is NOT retried on the paid key - it would fail identically there too,
// so retrying would just waste the extra ~40s latency for nothing.
//
// Every successful call records real usageMetadata (prompt/output/thinking
// token counts) against whichever key actually served it, via geminiUsage.js
// — this is what powers the Admin Dashboard's Free vs. Paid usage card.

const { GoogleGenAI } = require('@google/genai');
const { recordGeminiUsage, recordFreeAttempt } = require('./geminiUsage');

// gemini-3.5-flash-lite, not gemini-3.6-flash - confirmed live: 3.6-flash
// is a reasoning model whose hidden "thinking" tokens (up to ~3,700
// measured on the real CV prompt) count against the same maxOutputTokens
// budget as the visible output, which was the root cause of CVs/cover
// letters truncating mid-document ("The AI is having trouble completing
// your CV"). The lite model produced ZERO thinking tokens on the exact
// same prompts (no thoughtsTokenCount in its usageMetadata at all), used
// ~6x fewer total tokens, still supports image input (verified for the
// batch-import vision use case), and passed the same two honesty tests
// that originally justified choosing Gemini over Groq for this feature
// (a thin/no-work-history CV and a real-experience-but-no-metrics CV,
// both correctly avoiding any fabricated number or em dash).
const TEXT_MODEL = 'gemini-3.5-flash-lite';

const freeClient = process.env.GEMINI_API_KEY_FREE
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY_FREE })
  : null;
const paidClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
  : null;

// Covers both the REST error shape (a numeric `status`/`code` of 429) and
// the gRPC-style status string Google's SDKs sometimes throw instead.
const isQuotaError = (err) => {
  const status = err?.status ?? err?.code;
  const msg = (err?.message || '').toUpperCase();
  return status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA') || msg.includes('RATE LIMIT');
};

const generate = async (client, contents, maxTokens) => {
  return client.models.generateContent({
    model: TEXT_MODEL,
    contents,
    config: { maxOutputTokens: maxTokens },
  });
};

// Shared free→paid fallback runner. `contents` is whatever shape the
// caller needs (a plain string for text-only, or a parts array for
// multimodal image+text). Returns { response, keyType } - keyType is
// 'free' or 'paid', whichever key actually served the request, and is
// what usage recording and vision cost tracking key off of.
const runWithFallback = async (contents, maxTokens, feature) => {
  if (!freeClient && !paidClient) {
    throw new Error('Gemini is not configured on this server. Please contact support.');
  }

  if (freeClient) {
    recordFreeAttempt(); // counts toward the rolling 60s window regardless of outcome below
    try {
      const response = await generate(freeClient, contents, maxTokens);
      recordGeminiUsage('free', response.usageMetadata, feature); // fire-and-forget
      return { response, keyType: 'free' };
    } catch (err) {
      if (!isQuotaError(err) || !paidClient) throw err;
      console.warn('[geminiText] free-tier key exhausted/rate-limited, falling back to paid key:', err.message);
    }
  }

  if (!paidClient) throw new Error('Gemini free-tier quota reached and no paid key is configured.');
  const response = await generate(paidClient, contents, maxTokens);
  recordGeminiUsage('paid', response.usageMetadata, feature); // fire-and-forget
  return { response, keyType: 'paid' };
};

const callGeminiText = async (prompt, maxTokens = 3000, feature = 'text') => {
  const { response } = await runWithFallback(prompt, maxTokens, feature);
  return response.text || '';
};

// Vision call — image (base64) + text prompt in one turn. Used by the
// batch job-import screenshot extractor. mimeType e.g. 'image/png'.
// Returns { text, usageMetadata, keyType } (not just text) since the
// caller needs real token counts + which key served it for its own
// budget tracking - unlike callGeminiText's callers, which don't.
const callGeminiVision = async (base64Image, mimeType, prompt, maxTokens = 4096, feature = 'vision') => {
  const contents = [{
    role: 'user',
    parts: [
      { inlineData: { mimeType, data: base64Image } },
      { text: prompt },
    ],
  }];
  const { response, keyType } = await runWithFallback(contents, maxTokens, feature);
  return { text: response.text || '', usageMetadata: response.usageMetadata, keyType };
};

// JSON-mode wrapper — used as the final, always-succeeds link in the
// DeepSeek → Groq → Gemini free → Gemini paid cascade (see groqJSON.js and
// deepseekJSON.js). Free→paid fallback is already handled inside
// callGeminiText, so this is genuinely the backstop: as long as either
// Gemini key still has quota/credit, this does not throw.
const parseJSON = (raw) => {
  try { return JSON.parse(raw); }
  catch (e) {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try { return JSON.parse(match[0]); } catch (e2) { /* fall through */ }
    }
    throw new Error('Gemini response was not valid JSON');
  }
};

const callGeminiJSON = async (prompt, maxTokens = 2200, feature = 'json') => {
  const jsonPrompt = `${prompt}\n\nRespond with ONLY a valid JSON object - no markdown, no backticks, no commentary.`;
  // gemini-3.6-flash is a reasoning model - its hidden "thinking" tokens
  // count against the same maxOutputTokens budget as the visible response
  // (confirmed live: a 200-token budget left only 4 tokens of real output
  // after ~192 tokens of thinking, truncating the JSON mid-string). Add a
  // fixed reasoning buffer on top of whatever the caller actually needs for
  // visible output, rather than making every caller account for this.
  const raw = await callGeminiText(jsonPrompt, maxTokens + 1500, feature);
  return parseJSON(raw);
};

module.exports = { callGeminiText, callGeminiVision, callGeminiJSON };
