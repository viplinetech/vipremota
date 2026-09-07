'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Talent Safari (Ashby) Fetcher
//
// Source:  https://api.ashbyhq.com/posting-api/job-board/talentsafari
// Type:    Tier 1 — Curated African talent agency (no auth, public API)
//
// WHAT IS TALENT SAFARI:
//   A talent agency that explicitly helps African startups hire — confirmed
//   by direct inspection of their live board: real listings based in Lagos,
//   Nairobi, Kigali, and Cape Town, for clients including Paystack. This is
//   an Africa-first agency, so we trust the whole board the same way we
//   trust ScaleArmy (see fetchers/scalearmy.js) — blanket "Africa Friendly"
//   rather than per-job filtering.
//
// Uses the shared Ashby fetch/validate/expire pipeline in shared/ashby.js —
// see that file for the mechanics common to every Ashby-hosted source.
// ─────────────────────────────────────────────────────────────────────────────

const { fetchAshbyBoard } = require('../shared/ashby');

const fetchTalentSafari = () => fetchAshbyBoard({
  boardName:  'talentsafari',
  sourceKey:  'talentsafari',
  sourceName: 'Talent Safari',
  geoMode:    'blanket-africa',
  logTag:     'TS',
});

module.exports = { fetchTalentSafari };
