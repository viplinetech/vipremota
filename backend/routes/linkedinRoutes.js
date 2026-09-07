const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const {
  listProfiles, createProfile, getProfile, updateIntake, updateStep, deleteProfile, generateAll, getUsage,
} = require('../controllers/linkedinController');

// GET    /api/linkedin/profiles           — list saved profiles for this account
// POST   /api/linkedin/profiles           — create a new profile from intake answers
// GET    /api/linkedin/profiles/:id       — fetch one profile (intake + generated content)
// PUT    /api/linkedin/profiles/:id/intake — update intake answers
// PUT    /api/linkedin/profiles/:id/step   — mark a step done / edit its content
// POST   /api/linkedin/profiles/:id/generate — one batch AI call generating all steps
// DELETE /api/linkedin/profiles/:id       — delete a profile

router.get('/profiles', protect, listProfiles);
router.post('/profiles', protect, createProfile);
router.get('/profiles/:id', protect, getProfile);
router.put('/profiles/:id/intake', protect, updateIntake);
router.put('/profiles/:id/step', protect, updateStep);
router.post('/profiles/:id/generate', protect, generateAll);
router.delete('/profiles/:id', protect, deleteProfile);

// GET /api/linkedin/usage — this month's usage + limit
router.get('/usage', protect, getUsage);

module.exports = router;
