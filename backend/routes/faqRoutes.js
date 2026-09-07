const express = require('express');
const router = express.Router();
const { askFaq, getGeneratedFaqs } = require('../controllers/knowledgeBaseController');

// Public — no auth required to browse or ask the FAQ
router.get('/generated', getGeneratedFaqs);
router.post('/ask', askFaq);

module.exports = router;
