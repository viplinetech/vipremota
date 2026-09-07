'use strict';

// Groq periodically retires models with little warning (llama-3.3-70b-versatile
// was pulled for free/developer-tier keys on 2026-06-17, breaking CV generation
// and the job-fetch fact-extraction cron with no visible error until someone
// went looking). Every hardcoded model string is a landmine like that one.
//
// Instead of hardcoding a single model ID, this resolves to whichever model
// from a preference-ordered list is actually live on Groq right now, so a
// future deprecation degrades to the next-best option automatically instead
// of hard-failing every request that uses it.

const Groq = require('groq-sdk');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Most-preferred first. Update this list when Groq ships a clearly better
// general-purpose chat model — but nothing breaks if you never touch it
// again, since only entries Groq has actually retired ever get skipped.
const PREFERRED_MODELS = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'llama-3.3-70b-versatile',
  'meta-llama/llama-4-maverick-17b-128e-instruct',
  'meta-llama/llama-4-scout-17b-16e-instruct',
  'qwen/qwen3-32b',
];

// Narrower-purpose models (speech-to-text, TTS, moderation, embeddings)
// that should never be auto-picked as a general chat-completion fallback.
const NON_CHAT_HINTS = ['whisper', 'tts', 'guard', 'embed', 'saferum', 'moderation'];

let cache = { ids: null, fetchedAt: 0 };
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour — model availability doesn't change minute to minute

const fetchAvailableModelIds = async () => {
  const now = Date.now();
  if (cache.ids && (now - cache.fetchedAt) < CACHE_TTL_MS) return cache.ids;
  const res = await groq.models.list();
  const ids = new Set((res?.data || []).map(m => m.id));
  cache = { ids, fetchedAt: now };
  return ids;
};

// Resolves to a model ID that's actually available on Groq right now.
// Always resolves to *something* — falls back to the first preferred
// model even if the availability check itself fails, so a network blip
// degrades to today's behavior rather than blocking every caller.
const resolveGroqModel = async () => {
  try {
    const available = await fetchAvailableModelIds();
    for (const id of PREFERRED_MODELS) {
      if (available.has(id)) return id;
    }
    // None of our known picks are live anymore — take whatever chat-capable
    // model Groq does have rather than failing outright.
    const fallback = [...available].find(id => !NON_CHAT_HINTS.some(h => id.includes(h)));
    if (fallback) {
      console.error(`[resolveGroqModel] None of the preferred models are available — falling back to "${fallback}". Update PREFERRED_MODELS in backend/utils/groqModel.js.`);
      return fallback;
    }
  } catch (e) {
    console.error('[resolveGroqModel] Could not fetch Groq model list, using default:', e.message);
  }
  return PREFERRED_MODELS[0];
};

module.exports = { resolveGroqModel };
