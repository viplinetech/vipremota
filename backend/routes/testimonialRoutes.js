const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { submitTestimonial, getMyTestimonials } = require('../controllers/testimonialController');

router.post('/submit', protect, submitTestimonial);
router.get('/mine', protect, getMyTestimonials);

module.exports = router;
