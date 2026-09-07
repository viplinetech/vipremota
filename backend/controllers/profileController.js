/**
 * profileController.js
 *
 * IMPORTANT — Run these grants in Supabase SQL Editor if you get permission errors:
 *
 *   GRANT ALL ON public.users TO service_role;
 *   GRANT ALL ON public.work_experience TO service_role;
 *   GRANT ALL ON public.education TO service_role;
 *   GRANT ALL ON public.certifications TO service_role;
 *   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;
 */

const supabase = require('../config/db');
const { hasPriorSubscription } = require('./paymentController');
const toDateStr = (d) => !d ? null : d.length === 7 ? `${d}-01` : d;

// work_experience.achievements and .tools_used are text[] columns in
// Postgres, but both Onboarding and Settings edit them as plain free-text
// (a bullet-per-line textarea, a comma-separated input) - inserting a bare
// string into a text[] column fails outright ("malformed array literal"),
// which was silently losing every save. Convert at this boundary instead of
// reshaping the UI into a structured multi-value editor.
const achievementsToArray = (val) => {
  if (Array.isArray(val)) return val;
  if (!val) return null;
  const items = String(val).split('\n').map(s => s.replace(/^[•\-*]\s*/, '').trim()).filter(Boolean);
  return items.length ? items : null;
};
// The `achievements` column is actually plain `text` in the live DB, not
// `text[]` like the comment above assumes (`tools_used` genuinely is an
// array column and round-trips fine; `achievements` doesn't) - so
// PostgREST silently JSON-encodes a real JS array on insert, and a read
// comes back as a literal JSON string ('["a","b"]'), not a native array.
// Confirmed live against real rows. Rather than a risky column-type
// migration on production data (some of which is already stored this
// way), this just also recognizes and correctly unpacks that shape.
const achievementsToString = (val) => {
  if (Array.isArray(val)) return val.map(a => `• ${a}`).join('\n');
  if (typeof val === 'string' && val.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(a => `• ${a}`).join('\n');
    } catch (e) { /* not actually JSON - fall through, treat as plain text */ }
  }
  return val || '';
};

const toolsUsedToArray = (val) => {
  if (Array.isArray(val)) return val;
  if (!val) return null;
  const items = String(val).split(',').map(s => s.trim()).filter(Boolean);
  return items.length ? items : null;
};
const toolsUsedToString = (val) => Array.isArray(val) ? val.join(', ') : (val || '');
// ─── Get full user profile ────────────────────────────────────────────────────
const getProfile = async (req, res) => {
  try {
    const userEmail = req.user.email;

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select(`
        id, name, email, whatsapp, country, employment_status,
        years_experience, experience_level, job_categories, specialties,
        job_headline, keywords, skills, min_salary, max_salary,
        preferred_currency, alert_frequency,
        headline, linkedin_url, portfolio_url, career_level, current_job_title,
        remote_setup, remote_setups, timezone, overlap_availability, contract_type, contract_types,
        onboarding_complete, profile_complete, subscription_plan,
        subscription_expires, pending_plan, credits, my_referral_code, user_type,
        is_verified, created_at, inf_application_status, applied_coupon_code,
        notif_job_alerts, notif_email_alerts,
        notif_weekly_digest, notif_referral_alerts
      `)
      .eq('email', userEmail)
      .single();

    if (userErr) {
      console.error('[getProfile] User fetch error:', userErr);
      return res.status(500).json({ message: 'Error fetching user', error: userErr.message });
    }
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userId = user.id;

    const { data: experienceRows, error: expErr } = await supabase
      .from('work_experience')
      .select('*')
      .eq('user_id', userId)
      .order('start_date', { ascending: false });

    if (expErr) console.error('[getProfile] work_experience fetch error:', expErr);
    const experience = (experienceRows || []).map(row => ({
      ...row,
      achievements: achievementsToString(row.achievements),
      tools_used:   toolsUsedToString(row.tools_used),
    }));

    const { data: education, error: eduErr } = await supabase
      .from('education')
      .select('*')
      .eq('user_id', userId);

    if (eduErr) console.error('[getProfile] education fetch error:', eduErr);

    const { data: certifications, error: certErr } = await supabase
      .from('certifications')
      .select('*')
      .eq('user_id', userId);

    if (certErr) console.error('[getProfile] certifications fetch error:', certErr);

    // The influencer coupon a user arrived with only ever prefills the
    // checkout once, on their very first purchase. Expose whether they've
    // already made one so the frontend can hide the coupon field entirely
    // (and stop prefilling it) on every purchase after that.
    const hasPurchased = await hasPriorSubscription(userId);

    res.json({
      message: 'Profile retrieved successfully',
      profile: {
        ...user,
        experience:     experience     || [],
        education:      education      || [],
        certifications: certifications || [],
        has_purchased:  hasPurchased,
      },
    });

  } catch (err) {
    console.error('[getProfile] Unexpected error:', err.message);
    res.status(500).json({ message: 'Server error getting profile' });
  }
};

// ─── Update user profile ──────────────────────────────────────────────────────
const updateProfile = async (req, res) => {
  try {
    const userEmail = req.user.email;

    const allowed = [
      'name', 'whatsapp', 'country', 'employment_status',
      'years_experience', 'experience_level', 'job_categories', 'specialties',
      'job_headline', 'keywords', 'skills', 'min_salary', 'max_salary',
      'preferred_currency', 'alert_frequency',
      'headline', 'linkedin_url', 'portfolio_url', 'career_level',
      'current_job_title', 'remote_setup', 'remote_setups', 'timezone', 'overlap_availability',
      'contract_type', 'contract_types', 'onboarding_complete', 'profile_complete',
      'notif_email_alerts', 'notif_weekly_digest',
      'notif_job_alerts', 'notif_referral_alerts',
    ];

    const updates = {};
    allowed.forEach(field => {
      if (req.body[field] !== undefined) {
        updates[field] = req.body[field];
      }
    });

    // Server-side backstop for the frontend's sanitizeWhatsapp() input
    // filter - a direct API call bypasses the input's onChange handler
    // entirely, so this has to be enforced here too, not just in the UI.
    // Digits only, one optional leading "+", max 14 digits.
    if (updates.whatsapp !== undefined && updates.whatsapp !== null) {
      const hasPlus = String(updates.whatsapp).trim().startsWith('+');
      const digits = String(updates.whatsapp).replace(/[^\d]/g, '').slice(0, 14);
      updates.whatsapp = (hasPlus ? '+' : '') + digits;
    }

    // Name is permanently locked from the moment someone REQUESTS to become
    // an influencer (not only once approved) - VipRemota's bank-payout
    // identity check (see paymentController.js hasStrongNameMatch) compares
    // a verified account name against this exact field, so letting it
    // change after the influencer application is submitted would let
    // someone route around that fraud check entirely. Applicants are warned
    // of this permanent lock on the application form itself, before they submit.
    let nameLocked = false;
    if (updates.name !== undefined) {
      const { data: statusRow } = await supabase.from('users').select('inf_application_status').eq('email', userEmail).single();
      if (['pending', 'approved'].includes(statusRow?.inf_application_status)) {
        delete updates.name;
        nameLocked = true;
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(nameLocked ? 403 : 400).json({
        message: nameLocked
          ? 'Your name is locked because you have an influencer application on file. Contact support if you believe this is an error.'
          : 'No valid fields to update',
        nameLocked,
      });
    }

    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('email', userEmail)
      .select()
      .single();

    if (error) {
      console.error('[updateProfile] Supabase error:', error);
      return res.status(500).json({ message: 'Error updating profile', error: error.message });
    }

    res.json({
      message: nameLocked ? 'Profile updated - your name was not changed, it is locked by your influencer application' : 'Profile updated successfully',
      user: data,
      nameLocked,
    });

  } catch (err) {
    console.error('[updateProfile] Unexpected error:', err.message);
    res.status(500).json({ message: 'Server error updating profile' });
  }
};

// ─── Save work experience ─────────────────────────────────────────────────────
// Supports single entry (plain body fields) OR bulk array (body.entries[])
// Bulk mode: deletes all existing entries for the user first to prevent duplicates
const addWorkExperience = async (req, res) => {
  try {
    const userEmail = req.user.email;

    // Resolve the user's UUID from their email
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id')
      .eq('email', userEmail)
      .single();

    if (userErr || !userRow) {
      console.error('[addWorkExperience] User lookup error:', userErr);
      return res.status(404).json({ message: 'User not found' });
    }
    const userId = userRow.id;

    const isBulk = Array.isArray(req.body.entries);

    const entries = isBulk
      ? req.body.entries
      : [{
          company:          req.body.company,
          job_title:        req.body.job_title,
          start_date:       req.body.start_date,
          end_date:         req.body.end_date,
          is_current:       req.body.is_current,
          is_remote:        req.body.is_remote,
          responsibilities: req.body.responsibilities,
          achievements:     req.body.achievements,
          tools_used:       req.body.tools_used,
        }];

    if (isBulk) {
      const { error: delErr } = await supabase
        .from('work_experience')
        .delete()
        .eq('user_id', userId);
      if (delErr) console.error('[addWorkExperience] Delete error:', delErr.message);
    }

    const rows = entries
      .filter(e => e.job_title && e.company)
      .map(e => ({
        user_id:          userId,
        company:          e.company,
        job_title:        e.job_title,
        start_date:       e.start_date ? `${e.start_date}-01` : null,
        end_date:         e.is_current ? null : (e.end_date ? `${e.end_date}-01` : null),
        is_current:       e.is_current        || false,
        is_remote:        e.is_remote         || false,
        responsibilities: e.responsibilities  || null,
        achievements:     achievementsToArray(e.achievements),
        tools_used:       toolsUsedToArray(e.tools_used),
      }));

    if (rows.length === 0) {
      return res.json({ message: 'No valid entries to save', experience: [] });
    }

    const { data, error } = await supabase
      .from('work_experience')
      .insert(rows)
      .select();

    if (error) {
      console.error('[addWorkExperience] Insert error:', error);
      return res.status(500).json({ message: 'Error saving work experience', error: error.message });
    }

    console.log(`[addWorkExperience] Saved ${data.length} entries for user ${userId}`);
    const experience = data.map(row => ({
      ...row,
      achievements: achievementsToString(row.achievements),
      tools_used:   toolsUsedToString(row.tools_used),
    }));
    res.json({ message: 'Work experience saved successfully', experience });

  } catch (err) {
    console.error('[addWorkExperience] Unexpected error:', err.message);
    res.status(500).json({ message: 'Server error saving work experience' });
  }
};

// ─── Save education ───────────────────────────────────────────────────────────
// Supports single entry OR bulk array (body.entries[])
// Bulk mode: deletes all existing entries first to prevent duplicates
const addEducation = async (req, res) => {
  try {
    const userEmail = req.user.email;

    // Resolve the user's UUID from their email
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('id')
      .eq('email', userEmail)
      .single();

    if (userErr || !userRow) {
      console.error('[addEducation] User lookup error:', userErr);
      return res.status(404).json({ message: 'User not found' });
    }
    const userId = userRow.id;

    const isBulk = Array.isArray(req.body.entries);

    const entries = isBulk
      ? req.body.entries
      : [{
          institution:     req.body.institution,
          degree:          req.body.degree,
          field:           req.body.field,
          graduation_year: req.body.graduation_year,
          grade:           req.body.grade,
        }];

    if (isBulk) {
      const { error: delErr } = await supabase
        .from('education')
        .delete()
        .eq('user_id', userId);
      if (delErr) console.error('[addEducation] Delete error:', delErr.message);
    }

    const rows = entries
      .filter(e => e.degree && e.institution)
      .map(e => ({
        user_id:         userId,
        institution:     e.institution,
        degree:          e.degree,
        field:           e.field           || null,
        graduation_year: e.graduation_year || null,
        grade:           e.grade           || null,
      }));

    if (rows.length === 0) {
      return res.json({ message: 'No valid entries to save', education: [] });
    }

    const { data, error } = await supabase
      .from('education')
      .insert(rows)
      .select();

    if (error) {
      console.error('[addEducation] Insert error:', error);
      return res.status(500).json({ message: 'Error saving education', error: error.message });
    }

    console.log(`[addEducation] Saved ${data.length} entries for user ${userId}`);
    res.json({ message: 'Education saved successfully', education: data });

  } catch (err) {
    console.error('[addEducation] Unexpected error:', err.message);
    res.status(500).json({ message: 'Server error saving education' });
  }
};

module.exports = { getProfile, updateProfile, addWorkExperience, addEducation };