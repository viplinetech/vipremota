const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { checkJobScam } = require('../controllers/scamController');
const supabase = require('../config/db');

// POST /api/scam/check          — AI scam detection (auth required)
router.post('/check', protect, checkJobScam);

// POST /api/scam/report         — report a scam job
router.post('/report', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { job_id, reason, details } = req.body;

    if (!reason) return res.status(400).json({ message: 'Reason is required' });

    const { data, error } = await supabase
      .from('scam_reports')
      .insert([{ job_id, reported_by: userId, reason, details }])
      .select()
      .single();

    if (error) return res.status(500).json({ message: 'Error submitting report', error: error.message });
    res.json({ message: 'Scam report submitted. Thank you!', report: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error submitting report' });
  }
});

module.exports = router;
