'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// VipRemota — Lightweight self-hosted pageview tracking
//
// POST /api/track — called once per page/route change from the public
// Next.js site (frontend-next/src/components/TrafficTracker.jsx). Public,
// no auth - the whole point is anonymous visitors.
//
// WHY THIS IS CHEAP (the admin explicitly asked that this not load the
// server):
//   - geoip-lite is an offline, in-memory IP→country lookup (no network
//     call, no external API, no rate limit) - a single lookup costs
//     microseconds.
//   - Device/browser detection is a few regex tests against the User-Agent
//     header already present on every request - negligible.
//   - Country display name comes from Node's own built-in Intl.DisplayNames
//     - no extra dependency for that part.
//   - The response is sent immediately (204, no body) BEFORE the database
//     insert even starts, so tracking never adds latency to a visitor's
//     page load - the insert happens after the response, fire-and-forget,
//     same pattern notifyUser's email dispatch already uses elsewhere in
//     this codebase.
//   - One small indexed insert per real page navigation (not per asset/API
//     call) is trivial for Postgres even at tens of thousands of daily
//     visitors - this is the same order of magnitude of write load as any
//     one of the existing job-fetch cron runs.
// ─────────────────────────────────────────────────────────────────────────────

const express = require('express');
const router  = express.Router();
const supabase = require('../config/db');
const geoip    = require('geoip-lite');

const regionNames = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }); }
  catch { return null; }
})();

const countryName = (code) => {
  if (!code) return null;
  try { return regionNames ? regionNames.of(code) : code; }
  catch { return code; }
};

const parseDevice = (ua = '') => {
  if (/ipad|tablet(?!.*mobile)|playbook|silk(?!.*mobile)/i.test(ua)) return 'Tablet';
  if (/mobi|iphone|ipod|android.*mobile|blackberry|iemobile|opera mini/i.test(ua)) return 'Mobile';
  return 'Desktop';
};

const parseBrowser = (ua = '') => {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/chrome|crios/i.test(ua)) return 'Chrome';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/safari/i.test(ua)) return 'Safari';
  return 'Other';
};

// Real client IP behind nginx - trust proxy is already enabled (index.js),
// so req.ip already resolves correctly, but X-Forwarded-For is checked
// directly too as a belt-and-braces fallback.
const getClientIp = (req) => {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || '';
};

router.post('/', (req, res) => {
  // Respond immediately - tracking must never add latency to a page load.
  res.status(204).end();

  try {
    const { path, referrer } = req.body || {};
    const ip = getClientIp(req);
    const ua = req.headers['user-agent'] || '';
    const geo = ip ? geoip.lookup(ip) : null;

    supabase.from('site_visits').insert({
      ip:           ip || null,
      country:      countryName(geo?.country),
      country_code: geo?.country || null,
      path:         String(path || '').substring(0, 500),
      referrer:     String(referrer || '').substring(0, 500),
      device:       parseDevice(ua),
      browser:      parseBrowser(ua),
      user_agent:   ua.substring(0, 500),
    }).then(({ error }) => {
      if (error) console.error('[track] insert error:', error.message);
    });
  } catch (e) {
    console.error('[track] error:', e.message);
  }
});

module.exports = router;
