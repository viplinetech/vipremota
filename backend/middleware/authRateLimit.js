// authRateLimit.js
// Brute-force protection for credential/OTP endpoints. Two independent
// layers, same principle as emailRateLimit.js: a per-IP cap (stops a
// single scripted attacker) and a per-account cap keyed on the identifier
// in the request body (stops credential stuffing spread across many IPs
// or a botnet targeting one specific account).

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const accountKey = (field) => (req) =>
  (req.body?.[field] || '').toString().trim().toLowerCase() || ipKeyGenerator(req.ip);

// Register: no legitimate reason to create accounts at high frequency from
// one device - also closes an unlimited-speed email-enumeration oracle
// (register's own "Email already registered" response) and unlimited
// automated fake-trial creation, confirmed exploitable live (this route
// previously had zero rate limiting at all, unlike every other
// credential-adjacent route in this file).
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many accounts created from this device. Please try again later.' },
});

// Login (user + admin): 30 attempts / 15 min per IP, 8 attempts / 15 min per account.
const loginByIp = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts from this device. Please try again in a few minutes.' },
});

const loginByAccount = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: accountKey('email'),
  skip: (req) => !req.body?.email,
  message: { message: 'Too many login attempts for this account. Please wait a few minutes before trying again.' },
});

// OTP verification: numeric 6-digit codes are guessable fast without a cap.
// Tight window, low ceiling.
const otpByIp = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many verification attempts from this device. Please request a new code and try again shortly.' },
});

// Keyed on 'email', not 'whatsapp' - OTP verification switched to email
// earlier (see authController.js verifyOtp/resendOtp, which only ever read
// req.body.email), but this limiter was never updated to match, so
// skip: (req) => !req.body?.whatsapp was true on every real call - this
// per-account cap was silently dead the whole time, leaving only the
// per-IP cap (otpByIp) as a defense, brute-forceable with a modest
// rotating-IP pool against one target's 6-digit code.
const otpByAccount = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: accountKey('email'),
  skip: (req) => !req.body?.email,
  message: { message: 'Too many verification attempts for this account. Please request a new code and try again shortly.' },
});

// Resend-OTP: cheap to abuse for SMS/WhatsApp quota draining, same shape as
// the email limiter.
const resendOtpByIp = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many code requests from this device. Please try again later.' },
});

// Same fix as otpByAccount above - keyed on 'email' to match what
// resendOtp actually reads (req.body.email), not the unused 'whatsapp'.
const resendOtpByAccount = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: accountKey('email'),
  skip: (req) => !req.body?.email,
  message: { message: 'Too many code requests for this account. Please try again later.' },
});

// Account-existence check: no legitimate reason to call this at high
// frequency; also closes the enumeration gap by making mass-probing slow.
const checkEmailLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests from this device. Please try again later.' },
});

module.exports = {
  registerLimiter,
  loginLimiter: [loginByIp, loginByAccount],
  otpLimiter: [otpByIp, otpByAccount],
  resendOtpLimiter: [resendOtpByIp, resendOtpByAccount],
  checkEmailLimiter,
};
