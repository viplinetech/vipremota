// testimonialController.js
// Users submit a testimonial → sits in a pending queue → admin approves
// (pushes into site_settings.testimonials_json, the same field the Landing
// Page and User Dashboard already render) or rejects.

const supabase = require('../config/db');

// POST /api/testimonials/submit (auth required)
const submitTestimonial = async (req, res) => {
  try {
    const userId = req.user.id;
    const { role, quote, stars } = req.body;
    if (!quote || !quote.trim()) return res.status(400).json({ message: 'Please share a few words about your experience' });

    const { data: user } = await supabase.from('users').select('name').eq('id', userId).single();

    const { data, error } = await supabase.from('testimonial_submissions').insert({
      user_id: userId,
      name: user?.name || 'VipRemota User',
      role: role || null,
      quote: quote.trim(),
      stars: Math.max(1, Math.min(5, Number(stars) || 5)),
      status: 'pending',
    }).select().single();

    if (error) return res.status(500).json({ message: 'Error submitting testimonial', error: error.message });
    res.json({ message: 'Thank you! Your testimonial is pending review.', submission: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error submitting testimonial' });
  }
};

// GET /api/testimonials/mine (auth required) — so the UI can show submission status
const getMyTestimonials = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('testimonial_submissions')
      .select('*')
      .eq('user_id', req.user.id)
      .order('created_at', { ascending: false });
    if (error) return res.status(500).json({ message: 'Error fetching submissions', error: error.message });
    res.json({ submissions: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { submitTestimonial, getMyTestimonials };
