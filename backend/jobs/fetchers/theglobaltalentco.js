'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — The Global Talent Co. (Ashby) Fetcher
//
// Source:  https://api.ashbyhq.com/posting-api/job-board/the-global-talent-co
// Type:    Tier 1 — Curated agency, PER-JOB geo filter (no auth, public API)
//
// WHAT IS THE GLOBAL TALENT CO.:
//   A remote-staffing agency, but unlike ScaleArmy/Talent Safari this board
//   is NOT uniformly Africa-focused — most current listings are South Africa
//   or Latin America specific, with only some roles open to Nigeria/Africa.
//   Confirmed by inspecting the live board data. So this source uses
//   'per-job-africa' geo mode — only jobs whose location/address/
//   secondaryLocations actually mention an African country are kept; a
//   "Remote — London" or "Remote — Argentina" listing on this same board
//   is correctly discarded.
//
// Uses the shared Ashby fetch/validate/expire pipeline in shared/ashby.js —
// see that file for the mechanics common to every Ashby-hosted source.
// ─────────────────────────────────────────────────────────────────────────────

const { fetchAshbyBoard } = require('../shared/ashby');

const fetchTheGlobalTalentCo = () => fetchAshbyBoard({
  boardName:  'the-global-talent-co',
  sourceKey:  'theglobaltalentco',
  sourceName: 'The Global Talent Co.',
  geoMode:    'per-job-africa',
  logTag:     'GTC',
});

module.exports = { fetchTheGlobalTalentCo };
