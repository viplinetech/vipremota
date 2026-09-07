'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — ScaleArmy (Ashby) Fetcher
//
// Source:  https://api.ashbyhq.com/posting-api/job-board/Scale%20Army%20Careers
// Type:    Tier 1 — Curated single employer (no auth required, public API)
//
// WHAT IS SCALEARMY:
//   A recruiting/staffing agency (careers.scalearmy.com) that places remote
//   talent with client companies. Confirmed by direct inspection of their
//   careers page and job descriptions that they explicitly recruit from
//   "LATAM, Africa, and Eastern Europe" — i.e. this employer is already
//   Africa/Nigeria-friendly by design, unlike a generic aggregator where each
//   job's geographic eligibility must be individually verified. So we trust
//   the whole board — blanket 'Africa Friendly' rather than per-job filtering.
//
// Uses the shared Ashby fetch/validate/expire pipeline in shared/ashby.js —
// see that file for the mechanics common to every Ashby-hosted source.
// ─────────────────────────────────────────────────────────────────────────────

const { fetchAshbyBoard } = require('../shared/ashby');

const fetchScaleArmy = () => fetchAshbyBoard({
  boardName:  'Scale Army Careers',
  sourceKey:  'scalearmy',
  sourceName: 'ScaleArmy',
  geoMode:    'blanket-africa',
  logTag:     'SA',
});

module.exports = { fetchScaleArmy };
