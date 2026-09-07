const express = require('express');
const router = express.Router();
const { register, login, logout, verifyOtp, resendOtp, checkEmail, changePassword, forgotPassword, resetPassword, requestMagicLink, verifyMagicLink, deleteAccount } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { emailRequestLimiter } = require('../middleware/emailRateLimit');
const { registerLimiter, loginLimiter, otpLimiter, resendOtpLimiter, checkEmailLimiter } = require('../middleware/authRateLimit');

router.post('/check-email', checkEmailLimiter, checkEmail);
router.post('/forgot-password', emailRequestLimiter, forgotPassword);
router.post('/reset-password', resetPassword);
router.post('/magic-link/request', emailRequestLimiter, requestMagicLink);
router.post('/magic-link/verify', verifyMagicLink);

// POST /api/auth/register
router.post('/register', registerLimiter, register);
router.post('/verify-otp', otpLimiter, verifyOtp);
router.post('/resend-otp', resendOtpLimiter, resendOtp);

// POST /api/auth/login
router.post('/login', loginLimiter, login);

// POST /api/auth/logout (requires auth) - see authController.logout for why
// this exists despite the JWT being stateless.
router.post('/logout', protect, logout);

// POST /api/auth/change-password (requires auth)
router.post('/change-password', protect, changePassword);

// DELETE /api/auth/account (requires auth + current password in body)
router.delete('/account', protect, deleteAccount);

module.exports = router;