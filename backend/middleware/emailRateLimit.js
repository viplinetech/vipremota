// emailRateLimit.js
// Both magic-link and forgot-password requests are unauthenticated by
// necessity (the whole point is signing in without being logged in yet),
// which makes them an obvious target for someone scripting requests to
// drain the app's daily Resend/SES email quota. Two layers of defense:
// a per-IP cap (stops a single scripted source) and a per-email cap
// (stops someone cycling IPs to spam one specific inbox).

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const byIp = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests from this device today. Please try again tomorrow, or contact support if you need help sooner.' },
});

const byEmail = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.body?.email || '').trim().toLowerCase() || ipKeyGenerator(req.ip),
  skip: (req) => !req.body?.email,
  message: { message: "You've requested this too many times today. Please check your inbox (and spam folder), or try again tomorrow." },
});

module.exports = { emailRequestLimiter: [byIp, byEmail] };
