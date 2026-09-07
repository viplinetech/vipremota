const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const {
  listProfiles, createProfile, getProfile, updateIntake, deleteProfile,
  generateNiches, generateHeadline, getUsage,
} = require('../controllers/upworkController');

// GET    /api/upwork/profiles                       — list saved profiles for this account
// POST   /api/upwork/profiles                       — create a new profile from intake answers
// GET    /api/upwork/profiles/:id                    — fetch one profile (intake + generated content)
// PUT    /api/upwork/profiles/:id/intake             — update intake answers
// POST   /api/upwork/profiles/:id/generate-niches    — worksheet-based niche market scan (top 3 ranked)
// POST   /api/upwork/profiles/:id/generate-headline  — headline + overview + keywords for the selected niche
// DELETE /api/upwork/profiles/:id                    — delete a profile

router.get('/profiles', protect, listProfiles);
router.post('/profiles', protect, createProfile);
router.get('/profiles/:id', protect, getProfile);
router.put('/profiles/:id/intake', protect, updateIntake);
router.post('/profiles/:id/generate-niches', protect, generateNiches);
router.post('/profiles/:id/generate-headline', protect, generateHeadline);
router.delete('/profiles/:id', protect, deleteProfile);

// GET /api/upwork/usage — this month's usage + limit
router.get('/usage', protect, getUsage);

module.exports = router;
