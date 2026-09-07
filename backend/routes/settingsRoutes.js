const express = require('express');
const router = express.Router();
const { getSettings, getAdminSettings, updateSettings } = require('../controllers/settingsController');
const { protect } = require('../middleware/auth');

// PUBLIC — no auth required
// Frontend pages call this on load to get site name, plans, announcements, etc.
router.get('/', getSettings);

// ADMIN ONLY — full settings including sensitive API keys
router.get('/admin', protect, getAdminSettings);

// ADMIN ONLY — update settings (single key or bulk)
router.put('/admin', protect, updateSettings);

module.exports = router;
