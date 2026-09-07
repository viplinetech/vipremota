const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { getCalendar, generateCalendar, generatePost, getStats } = require('../controllers/contentCalendarController');

router.get('/', protect, getCalendar);
router.get('/stats', protect, getStats);
router.post('/generate', protect, generateCalendar);
router.post('/generate-post', protect, generatePost);

module.exports = router;
