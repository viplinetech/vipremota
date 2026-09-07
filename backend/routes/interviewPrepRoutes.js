const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth');
const {
  getEligibleApplications,
  getSession,
  generateSession,
  transcribeAnswer,
  submitAnswer,
  completeSession,
  getUsage,
} = require('../controllers/interviewPrepController');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

router.use(protect);

router.get('/eligible-applications', getEligibleApplications);
// Must come before the /:sessionId catch-all below, or "usage" would be
// captured as a sessionId instead of hitting this route.
router.get('/usage', getUsage);
router.get('/:sessionId', getSession);
router.post('/generate', generateSession);
router.post('/transcribe', upload.single('audio'), transcribeAnswer);
router.post('/:sessionId/answer', submitAnswer);
router.post('/:sessionId/complete', completeSession);

module.exports = router;
