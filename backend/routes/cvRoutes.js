const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth');
const { generateCV, generateCoverLetter, getCVUsage, getPlanLimits, usePromptQuota } = require('../controllers/cvController');
const supabase = require('../config/db');

// POST /api/cv/generate — generate ATS CV (Groq)
router.post('/generate', protect, generateCV);

// POST /api/cv/cover-letter — generate cover letter
router.post('/cover-letter', protect, generateCoverLetter);

// POST /api/cv/prompt-usage — gate + record a use of the free "Generate CV
// Prompt" (copy-to-ChatGPT/Claude) path against the same monthly quota and
// plan rules as a direct generation.
router.post('/prompt-usage', protect, usePromptQuota);

// GET /api/cv/usage — this month's CV/Cover Letter usage + limits
router.get('/usage', protect, getCVUsage);

// GET /api/cv/plan-limits — PUBLIC, no auth. Real effective monthly caps
// per plan, for pricing pages and upgrade modals to display instead of
// hardcoding a number that can silently drift from what's actually enforced.
router.get('/plan-limits', getPlanLimits);

// POST /api/cv/save — save generated doc to history
router.post('/save', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { doc_type, job_title, output, ats_score, job_desc } = req.body;

    const { data, error } = await supabase
      .from('cv_history')
      .insert({
        user_id:   userId,
        doc_type:  doc_type  || 'cv',
        job_title: job_title || 'Untitled',
        output:    output    || '',
        ats_score: ats_score || 0,
        job_desc:  job_desc  || '',
      })
      .select()
      .single();

    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true, history: data });
  } catch (err) {
    return res.status(500).json({ message: 'Server error saving CV' });
  }
});

// GET /api/cv/history — get user's CV history
router.get('/history', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    // History only ever shows documents VipRemota AI actually generated -
    // never the free "Get Prompt" copy-to-Claude/Gemini/ChatGPT usage,
    // which has nothing real to show (see usePromptQuota in
    // cvController.js: it only ever saves a placeholder marker, not a
    // document). Excluded two ways: by doc_type ('cvprompt' rows created
    // after the dedicated quota pool existed) AND by the placeholder
    // output text itself (catches older rows recorded under 'cv'/
    // 'coverletter' before that pool existed, or any future mistagging).
    const { data, error } = await supabase
      .from('cv_history')
      .select('id, doc_type, job_title, ats_score, created_at')
      .eq('user_id', userId)
      .in('doc_type', ['cv', 'coverletter'])
      .not('output', 'ilike', '[Generated via the free copy%')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return res.status(400).json({ message: error.message });
    return res.json({ history: data || [] });
  } catch (err) {
    return res.status(500).json({ message: 'Server error fetching history' });
  }
});

// GET /api/cv/history/:id — full content of one history item, for
// "view/download again" - the list endpoint above deliberately omits the
// full document text (could be 50 rows' worth), so this is fetched
// on-demand only when the user actually opens one.
router.get('/history/:id', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { data, error } = await supabase
      .from('cv_history')
      .select('id, doc_type, job_title, output, ats_score, created_at')
      .eq('id', req.params.id)
      .eq('user_id', userId) // ensure user owns it
      .single();

    if (error || !data) return res.status(404).json({ message: 'History item not found' });
    return res.json({ history: data });
  } catch (err) {
    return res.status(500).json({ message: 'Server error fetching history item' });
  }
});

// DELETE /api/cv/history/:id — delete a CV from history
router.delete('/history/:id', protect, async (req, res) => {
  try {
    const userId = req.user.id;
    const { error } = await supabase
      .from('cv_history')
      .delete()
      .eq('id', req.params.id)
      .eq('user_id', userId); // ensure user owns it

    if (error) return res.status(400).json({ message: error.message });
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ message: 'Server error deleting CV' });
  }
});

module.exports = router;