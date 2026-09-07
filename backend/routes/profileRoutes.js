const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getProfile,
  updateProfile,
  addWorkExperience,
  addEducation
} = require('../controllers/profileController');
const { generateAchievements } = require('../controllers/achievementsController');
const {
  listPaymentMethods,
  addPaymentMethod,
  deletePaymentMethod,
  setDefaultPaymentMethod,
} = require('../controllers/paymentMethodsController');

// All profile routes require authentication
router.use(protect);

// GET  /api/profile         — get full profile (user + experience + education + certs)
router.get('/', getProfile);

// PUT  /api/profile         — update main profile fields
router.put('/', updateProfile);

// POST /api/profile/experience  — add work experience entry
router.post('/experience', addWorkExperience);

// POST /api/profile/experience/generate-achievements — AI draft of
// responsibilities/achievements/tools for a given job title + company,
// used by both Onboarding and Settings' Work Experience editors.
router.post('/experience/generate-achievements', generateAchievements);

// POST /api/profile/education   — add education entry
router.post('/education', addEducation);

// Payout methods (bank accounts / mobile money wallets) an influencer can withdraw to
router.get('/payment-methods', listPaymentMethods);
router.post('/payment-method', addPaymentMethod);
router.delete('/payment-method/:id', deletePaymentMethod);
router.put('/payment-method/:id/default', setDefaultPaymentMethod);

module.exports = router;
