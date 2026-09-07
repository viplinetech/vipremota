// nameMatch.js
// Shared name-comparison helpers - used by both the bank-payout identity
// check (paymentController.js) and the signup duplicate-account detector
// (authController.js), so the "how similar are two names" rule only ever
// lives in one place.

// Word-overlap similarity, not a strict/full-string match - real people's
// names legitimately differ in ordering ("Okafor John A" vs "John Adamu
// Okafor"), included middle names, or initials. Score = fraction of the
// shorter name's tokens found in the other name.
const nameSimilarity = (a, b) => {
  const tokenize = (s) => (s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const ta = tokenize(a), tb = tokenize(b);
  if (!ta.length || !tb.length) return null;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const matches = short.filter(tok => long.some(t => t === tok || t.startsWith(tok) || tok.startsWith(t))).length;
  return matches / short.length;
};

// Stricter check requiring at least TWO real name tokens in common (not
// just a percentage/ratio) - a single shared word (one common first name,
// or an initial) isn't strong enough evidence two records are the same
// real person. Falls back to requiring every token to match when one side
// only has one token to begin with (can't demand 2 out of 1).
const countNameMatches = (a, b) => {
  const tokenize = (s) => (s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  const ta = tokenize(a), tb = tokenize(b);
  if (!ta.length || !tb.length) return { matches: 0, shortLen: 0 };
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const matches = short.filter(tok => long.some(t => t === tok || t.startsWith(tok) || tok.startsWith(t))).length;
  return { matches, shortLen: short.length };
};
const hasStrongNameMatch = (a, b) => {
  const { matches, shortLen } = countNameMatches(a, b);
  if (shortLen === 0) return true; // nothing to compare against - treat as a match, not a reason to flag everything
  return matches >= Math.min(2, shortLen);
};

// Looser check requiring only ONE shared real name token (e.g. just the
// surname). Deliberately used ONLY for the signup duplicate-account
// detector (authController.js), never the bank-payout identity check above
// - the two have opposite failure costs. There, a false positive wrongly
// blocks someone from adding their own real payout account, so 2+ tokens
// is the right bar. Here, the account owner explicitly asked to prioritize
// stopping trial abuse over the rarer case of genuine family members
// signing up separately from one shared device - a single shared surname
// combined with a matching device fingerprint/IP is treated as suspicious
// enough to flag, even though it will occasionally catch real relatives.
const hasAnyNameMatch = (a, b) => {
  const { matches, shortLen } = countNameMatches(a, b);
  if (shortLen === 0) return true;
  return matches >= 1;
};

module.exports = { nameSimilarity, countNameMatches, hasStrongNameMatch, hasAnyNameMatch };
