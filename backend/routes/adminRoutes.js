const express = require('express');
const router = express.Router();
const axios = require('axios');
const supabase = require('../config/db');
const { sanitizeSearch } = require('../utils/sanitizeSearch');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { adminProtect, requireSuperAdmin, requirePermission } = require('../middleware/adminAuth');
const { uploadAsset } = require('../controllers/settingsController');
const { sendEmail } = require('../utils/sendEmail');
const { wrapEmail, getEmailLogoUrl } = require('../utils/emailTemplates');
const adminMgmt = require('../controllers/adminManagementController');
const blog = require('../controllers/blogController');
const { loginLimiter } = require('../middleware/authRateLimit');

// ── Blog (AI-generated + manually-written career content, gated by the
// 'blog' permission) ────────────────────────────────────────────────────
const blogImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB — featured/cover images only
});
router.get('/blog', adminProtect, requirePermission('blog'), blog.listAdminPosts);
router.get('/blog/:id', adminProtect, requirePermission('blog'), blog.getAdminPost);
router.post('/blog/generate', adminProtect, requirePermission('blog'), blog.generateNow);
router.post('/blog/upload-image', adminProtect, requirePermission('blog'), blogImageUpload.single('file'), blog.uploadCoverImage);
router.post('/blog', adminProtect, requirePermission('blog'), blog.createPost);
router.put('/blog/:id', adminProtect, requirePermission('blog'), blog.updatePost);
router.delete('/blog/:id', adminProtect, requirePermission('blog'), blog.deletePost);

// ── Admin management (Super Admin only) ───────────────────────────────────
// Creating, editing, and deleting sub-admin accounts + their permissions.
// Locked behind requireSuperAdmin so no sub-admin can ever reach it, no
// matter what sections they were granted.
router.get('/admins', adminProtect, requireSuperAdmin, adminMgmt.listAdmins);
router.post('/admins', adminProtect, requireSuperAdmin, adminMgmt.createAdmin);
router.put('/admins/bulk-action', adminProtect, requireSuperAdmin, adminMgmt.bulkAction);
router.put('/admins/:id', adminProtect, requireSuperAdmin, adminMgmt.updateAdmin);
router.put('/admins/:id/reset-password', adminProtect, requireSuperAdmin, adminMgmt.resetAdminPassword);
router.delete('/admins/:id', adminProtect, requireSuperAdmin, adminMgmt.deleteAdmin);

// PUT /api/admin/change-password — self-service, any logged-in admin
// (superadmin or sub-admin) changes their own password. Deliberately NOT
// behind requireSuperAdmin - every admin should be able to rotate their own
// password without needing another admin to do it for them.
router.put('/change-password', adminProtect, adminMgmt.changeOwnPassword);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB — brand/ad images only
});

// POST /api/admin/upload-asset — upload a brand asset or ad banner image
router.post('/upload-asset', adminProtect, requirePermission('settings'), upload.single('file'), uploadAsset);

// POST /api/admin/login
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    const { data: admin, error: adminError } = await supabase
      .from('admin_users')
      .select('*')
      .ilike('email', (email || '').trim())
      .eq('is_active', true)
      .single();

    if (!admin) return res.status(400).json({ message: 'Invalid credentials' });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials' });

    await supabase.from('admin_users').update({ last_login: new Date() }).eq('id', admin.id);

    // Superadmins implicitly have every section, sub-admins only get what
    // was explicitly granted. This list travels in the JWT so every admin
    // route can check it server-side, not just the frontend nav.
    const ALL_SECTIONS = ['overview','users','influencers','applications','withdrawals','jobs','scam-reports','knowledge-base','batch-import','subscriptions','messaging','settings','blog','marketing-content'];
    const permissions = admin.role === 'superadmin' ? ALL_SECTIONS : (Array.isArray(admin.permissions) ? admin.permissions : []);

    const token = jwt.sign(
      { id: admin.id, email: admin.email, isAdmin: true, role: admin.role, permissions },
      process.env.JWT_SECRET,
      { expiresIn: '12h' }
    );

    res.json({ message: 'Admin login successful', token, admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role, permissions } });
  } catch (err) {
    res.status(500).json({ message: 'Server error during admin login' });
  }
});

// GET /api/admin/stats  — dashboard overview stats
router.get('/stats', adminProtect, requirePermission('overview'), async (req, res) => {
  try {
    const [users, jobs, influencers, withdrawals, applications, plansRow] = await Promise.all([
      supabase.from('users').select('id, subscription_plan, created_at', { count: 'exact' }),
      supabase.from('jobs').select('id, status', { count: 'exact' }),
      supabase.from('influencer_profiles').select('id, status', { count: 'exact' }),
      supabase.from('withdrawals').select('id, amount, status').eq('status', 'pending'),
      supabase.from('users').select('id', { count: 'exact', head: true }).eq('inf_application_status', 'pending'),
      supabase.from('site_settings').select('value').eq('key', 'plans_json').single(),
    ]);

    const activeSubscribers = users.data?.filter(u => ['basic','pro','elite'].includes(u.subscription_plan)).length || 0;
    const trialUsers = users.data?.filter(u => u.subscription_plan === 'trial').length || 0;
    const pendingWithdrawals = withdrawals.data?.length || 0;
    const pendingAmount = withdrawals.data?.reduce((sum, w) => sum + Number(w.amount), 0) || 0;

    // ── Monthly Recurring Revenue: sum of each active subscriber's current plan price ──
    // No billing ledger exists yet, so this is current MRR (live run-rate), not a
    // historical "amount actually collected this month" figure.
    let plansJson = {};
    try { plansJson = typeof plansRow.data?.value === 'string' ? JSON.parse(plansRow.data.value) : (plansRow.data?.value || {}); } catch (e) {}
    const monthlyRevenue = (users.data || []).reduce((sum, u) => {
      const price = Number(plansJson?.[u.subscription_plan]?.price) || 0;
      return sum + price;
    }, 0);

    const now = Date.now();
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
    const day30Ago = now - 30 * 24 * 60 * 60 * 1000;
    const day60Ago = now - 60 * 24 * 60 * 60 * 1000;

    const newUsersThisMonth = (users.data || []).filter(u => new Date(u.created_at).getTime() >= startOfMonth).length;

    // ── Revenue growth proxy: new paid signups in the last 30 days vs the 30 before that ──
    // Approximated from signup timestamps since there is no payments ledger to diff
    // actual collected revenue month over month.
    const isPaid = (u) => ['basic','pro','elite'].includes(u.subscription_plan);
    const newPaidThisPeriod = (users.data || []).filter(u => isPaid(u) && new Date(u.created_at).getTime() >= day30Ago).length;
    const newPaidPrevPeriod = (users.data || []).filter(u => isPaid(u) && new Date(u.created_at).getTime() >= day60Ago && new Date(u.created_at).getTime() < day30Ago).length;
    const revenueGrowth = newPaidPrevPeriod === 0
      ? (newPaidThisPeriod > 0 ? 100 : 0)
      : Math.round(((newPaidThisPeriod - newPaidPrevPeriod) / newPaidPrevPeriod) * 100);

    res.json({
      totalUsers: users.count || 0,
      activeSubscribers,
      trialUsers,
      totalJobs: jobs.count || 0,
      activeJobs: jobs.data?.filter(j => j.status === 'active').length || 0,
      expiredJobs: jobs.data?.filter(j => j.status === 'expired').length || 0,
      totalInfluencers: influencers.count || 0,
      pendingWithdrawals,
      pendingAmount,
      pendingApplications: applications.count || 0,
      monthly_revenue: monthlyRevenue,
      revenue_growth: revenueGrowth,
      new_users_this_month: newUsersThisMonth,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching stats' });
  }
});

// GET /api/admin/users
// GET /api/admin/analytics/traffic — everything the Traffic Analytics
// screen needs in one call: today/week/month unique visitors, a daily
// histogram series, top countries, device breakdown, and the latest 20
// visitors. All aggregated in a single Postgres function (see
// migrations/VipRemota_TrafficAnalytics.sql) rather than pulling raw rows
// into Node, so this stays cheap even at high traffic.
router.get('/analytics/traffic', adminProtect, async (req, res) => {
  try {
    const days = Math.min(Number(req.query.days) || 30, 90);
    const device = ['Desktop', 'Mobile', 'Tablet'].includes(req.query.device) ? req.query.device : null;

    const { data, error } = await supabase.rpc('get_traffic_overview', { days_back: days, p_device: device });
    if (error) return res.status(500).json({ message: 'Error fetching traffic analytics', error: error.message });

    res.json({ message: 'Traffic analytics retrieved', analytics: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching traffic analytics', error: err.message });
  }
});

router.get('/users', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { plan, status, search, limit = 50, offset = 0 } = req.query;

    let query = supabase
      .from('users')
      .select('id, name, email, whatsapp, subscription_plan, subscription_expires, user_type, is_verified, is_suspended, onboarding_complete, created_at, last_seen_at, credits')
      .order('created_at', { ascending: false })
      .range(Number(offset), Number(offset) + Number(limit) - 1);

    if (plan)   query = query.eq('subscription_plan', plan);
    if (search) {
      const s = sanitizeSearch(search);
      if (s) query = query.or(`name.ilike.%${s}%,email.ilike.%${s}%`);
    }

    const { data, error } = await query;
    if (error) return res.status(500).json({ message: 'Error fetching users', error: error.message });
    res.json({ message: 'Users retrieved', users: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching users' });
  }
});

// GET /api/admin/users/:id/details — full professional profile for the
// "Manage" modal: the plain user row plus every count an admin actually
// needs to judge account health at a glance (CVs generated, cover letters,
// applications, saved jobs, referrals, wallet balance) - none of this lives
// on the user row itself, so it's pulled from cv_history/job_applications/
// saved_jobs/referrals in parallel rather than one at a time.
router.get('/users/:id/details', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;

    const { data: user, error: userErr } = await supabase
      .from('users')
      .select('id, name, email, whatsapp, subscription_plan, subscription_expires, user_type, is_verified, is_suspended, onboarding_complete, created_at, last_seen_at, credits, my_referral_code, inf_application_status')
      .eq('id', id)
      .single();

    if (userErr || !user) return res.status(404).json({ message: 'User not found' });

    const [
      cvCount, coverLetterCount, applicationsCount, savedJobsCount, referralsCount, recentApplications,
    ] = await Promise.all([
      supabase.from('cv_history').select('id', { count: 'exact', head: true }).eq('user_id', id).in('doc_type', ['cv', 'cvprompt']),
      supabase.from('cv_history').select('id', { count: 'exact', head: true }).eq('user_id', id).eq('doc_type', 'coverletter'),
      supabase.from('job_applications').select('id', { count: 'exact', head: true }).eq('user_id', id),
      supabase.from('saved_jobs').select('id', { count: 'exact', head: true }).eq('user_id', id),
      supabase.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', id),
      supabase.from('job_applications').select('id, status, applied_at, jobs(title, company)').eq('user_id', id).order('applied_at', { ascending: false }).limit(5),
    ]);

    res.json({
      message: 'User details retrieved',
      user,
      stats: {
        cv_count:             cvCount.count || 0,
        cover_letter_count:   coverLetterCount.count || 0,
        applications_count:   applicationsCount.count || 0,
        saved_jobs_count:     savedJobsCount.count || 0,
        referrals_count:      referralsCount.count || 0,
        wallet_balance:       user.credits || 0,
      },
      recent_applications: recentApplications.data || [],
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching user details', error: err.message });
  }
});

// GET /api/admin/influencers
router.get('/influencers', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('influencer_profiles')
      .select('*, user:user_id(name, email, whatsapp)')
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ message: 'Error fetching influencers', error: error.message });
    res.json({ message: 'Influencers retrieved', influencers: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching influencers' });
  }
});

// GET /api/admin/influencer-applications  — pending influencer applications
router.get('/influencer-applications', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, email, whatsapp, inf_handle, inf_platform, inf_audience_size, inf_community_desc, inf_niche, inf_whatsapp, inf_applied_at')
      .eq('inf_application_status', 'pending')
      .order('inf_applied_at', { ascending: false });

    if (error) return res.status(500).json({ message: 'Error fetching applications', error: error.message });
    res.json({ message: 'Applications retrieved', applications: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
});

// PUT /api/admin/influencer-applications/:userId/approve
router.put('/influencer-applications/:userId/approve', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { userId } = req.params;
    const { commission_pct, commission_rate, discount_pct } = req.body;
    let rate = commission_pct || commission_rate;
    if (!rate) {
      const { data: setting } = await supabase.from('site_settings').select('value').eq('key', 'default_commission').single();
      rate = Number(setting?.value) || 10;
    }

    // Get user info
    const { data: user } = await supabase
      .from('users')
      .select('inf_handle, inf_platform, inf_audience_size, inf_community_desc, inf_niche')
      .eq('id', userId)
      .single();

    if (!user) return res.status(404).json({ message: 'User not found' });

    // Create influencer profile. discount_pct is optional and peculiar to
    // this influencer — when set it overrides the platform-wide
    // coupon_discount_pct default for every checkout using her coupon code;
    // left null, checkout falls back to the global default automatically.
    const { error: upsertErr } = await supabase.from('influencer_profiles').upsert({
      user_id: userId,
      handle: user.inf_handle,
      platform: user.inf_platform,
      audience_size: user.inf_audience_size,
      community_desc: user.inf_community_desc,
      niche: user.inf_niche,
      commission_rate: rate,
      discount_pct: (discount_pct !== undefined && discount_pct !== null && discount_pct !== '') ? Number(discount_pct) : null,
      approved_at: new Date(),
      approved_by: req.admin.id
    }, { onConflict: 'user_id' });

    if (upsertErr) {
      console.error('Influencer approve error:', upsertErr.message);
      return res.status(500).json({ message: `Error creating influencer profile: ${upsertErr.message}` });
    }

    // Update user status
    await supabase.from('users').update({
      inf_application_status: 'approved',
      user_type: 'both'
    }).eq('id', userId);

    notifyUser(userId, {
      type: 'account',
      title: 'Your Influencer Account is Approved!',
      message: `Congratulations! Your VipRemota Influencer account has been approved. You now earn ${rate}% commission on every subscriber who signs up through your referral link or coupon code. Head to your Influencer Dashboard to get your link and start sharing.`,
    }).catch(e => console.error('[influencer approve] notifyUser error:', e.message));

    res.json({ message: 'Influencer application approved' });
  } catch (err) {
    console.error('POST /influencer-applications/approve error:', err.message);
    res.status(500).json({ message: 'Server error approving application' });
  }
});

// PUT /api/admin/influencer-applications/:userId/reject
router.put('/influencer-applications/:userId/reject', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { userId } = req.params;
    await supabase.from('users').update({ inf_application_status: 'rejected' }).eq('id', userId);

    notifyUser(userId, {
      type: 'account',
      title: 'Your Influencer Application',
      message: `Thanks for applying to become a VipRemota Influencer. We're unable to approve your application at this time. You're welcome to reapply later once your audience or content niche is a stronger fit.`,
    }).catch(e => console.error('[influencer reject] notifyUser error:', e.message));

    res.json({ message: 'Influencer application rejected' });
  } catch (err) {
    res.status(500).json({ message: 'Server error rejecting application' });
  }
});

// GET /api/admin/influencers/:id/subscribers — per-subscriber revenue/commission
// breakdown for one influencer, so admin can see exactly what each referred
// customer paid (already after any first-time coupon discount) and what
// commission that produced at her current rate, not just the aggregate
// total_earnings figure. Mirrors GET /api/influencer/subscribers, just
// scoped by influencer_profiles.id directly instead of the logged-in user.
router.get('/influencers/:id/subscribers', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { data: inf } = await supabase
      .from('influencer_profiles')
      .select('id, commission_rate')
      .eq('id', req.params.id)
      .single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });

    const { data: subs, error } = await supabase
      .from('subscriptions')
      .select('id, plan, amount_paid, status, created_at, users:user_id(name, email)')
      .eq('influencer_id', inf.id)
      .order('created_at', { ascending: false });
    if (error) throw error;

    const commissionRate = Number(inf.commission_rate || 0);
    const subscribers = (subs || []).map(s => {
      const isActive = s.status === 'active';
      const revenue = Number(s.amount_paid || 0);
      return {
        id: s.id,
        name: s.users?.name || 'VipRemota User',
        email: s.users?.email || '',
        plan: s.plan,
        status: isActive ? 'Active' : 'Trial',
        joined: s.created_at ? s.created_at.split('T')[0] : '-',
        amountPaid: revenue,
        commission: isActive ? Math.round(revenue * commissionRate / 100) : 0,
      };
    });

    res.json({ subscribers, commissionRate });
  } catch (err) {
    console.error('[admin/influencers/:id/subscribers] error:', err.message);
    res.status(500).json({ message: 'Server error fetching subscribers' });
  }
});

// PUT /api/admin/influencers/:id/commission  — update commission rate and/or her personal discount %
// PUT /api/admin/influencers/bulk-action — bulk Activate / Suspend for the Influencers table
router.put('/influencers/bulk-action', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { ids, action } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'No influencers selected' });
    if (!['activate', 'suspend'].includes(action)) return res.status(400).json({ message: 'Unknown action' });

    const { error } = await supabase
      .from('influencer_profiles')
      .update({ status: action === 'activate' ? 'active' : 'suspended' })
      .in('id', ids);
    if (error) return res.status(500).json({ message: 'Bulk action failed', error: error.message });
    res.json({ message: `${ids.length} influencer${ids.length !== 1 ? 's' : ''} ${action === 'activate' ? 'activated' : 'suspended'}` });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// DELETE /api/admin/influencers/:id/revoke — fully revoke an approved
// influencer: deletes their influencer_profiles row and resets the users
// row back to a plain jobseeker. Critically, this is the ONLY place
// besides approve/reject that resets inf_application_status - deleting the
// influencer_profiles row alone (or changing user_type alone) does NOT
// unlock the name field, since that lock (see profileController.js
// updateProfile) checks inf_application_status specifically. Confirmed
// live: a manually-deleted influencer_profiles row left inf_application_status
// stuck on 'approved', permanently locking that user's name with no way to
// undo it except a direct DB edit - this route exists so that never has to
// happen again.
router.delete('/influencers/:id/revoke', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id').eq('id', id).single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });

    const { error: delErr } = await supabase.from('influencer_profiles').delete().eq('id', id);
    if (delErr) return res.status(500).json({ message: 'Error deleting influencer profile', error: delErr.message });

    const { error: userErr } = await supabase.from('users').update({
      user_type: 'jobseeker',
      inf_application_status: null,
    }).eq('id', inf.user_id);
    if (userErr) return res.status(500).json({ message: 'Influencer profile deleted, but error resetting user record', error: userErr.message });

    await insertNotification(inf.user_id, 'account', 'Your Influencer Status Has Been Revoked',
      'Your VipRemota influencer status, commission rate, and coupon code have been removed. You can still use VipRemota as a job seeker, and may reapply to become an influencer in the future.', { action: 'influencer_revoked' });

    res.json({ message: 'Influencer status fully revoked' });
  } catch (err) {
    console.error('[revoke influencer] error:', err.message);
    res.status(500).json({ message: 'Server error revoking influencer status' });
  }
});

// POST /api/admin/influencers/:id/pause — reversible, temporary hold. Their
// coupon code and commission attribution both key off influencer_profiles.
// status === 'active' already (see paymentController.js's coupon-validate,
// initializePayment and walletSubscribe checks) - setting it to 'paused'
// switches all of that off with no other code changes needed, while
// keeping their commission rate, coupon code, and earnings history intact
// for when they're resumed. Distinct from /revoke (which deletes their
// profile entirely) and /ban (permanent, see below).
router.post('/influencers/:id/pause', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id').eq('id', id).single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });

    const { error } = await supabase.from('influencer_profiles').update({ status: 'paused' }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error pausing influencer', error: error.message });

    await insertNotification(inf.user_id, 'account', 'Your Influencer Access Has Been Paused',
      'Your VipRemota influencer access has been temporarily paused by our team. Your coupon code will not apply a discount and new referral commissions will not be tracked while this is in effect. Your commission rate, coupon code, and earnings history are all safely preserved, and everything will resume normally once your access is reinstated. If you have questions, please contact support.',
      { action: 'influencer_paused' });

    res.json({ message: 'Influencer access paused' });
  } catch (err) {
    console.error('[pause influencer] error:', err.message);
    res.status(500).json({ message: 'Server error pausing influencer' });
  }
});

// POST /api/admin/influencers/:id/resume — reverses /pause.
router.post('/influencers/:id/resume', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id').eq('id', id).single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });

    const { error } = await supabase.from('influencer_profiles').update({ status: 'active' }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error resuming influencer', error: error.message });

    await insertNotification(inf.user_id, 'account', 'Your Influencer Access Has Been Restored',
      'Good news - your VipRemota influencer access has been reinstated. Your coupon code is active again and new referral commissions will be tracked as usual.',
      { action: 'influencer_resumed' });

    res.json({ message: 'Influencer access resumed' });
  } catch (err) {
    console.error('[resume influencer] error:', err.message);
    res.status(500).json({ message: 'Server error resuming influencer' });
  }
});

// POST /api/admin/influencers/:id/ban — permanent. Does everything /revoke
// does (deletes their influencer_profiles row, downgrades the user back to
// a plain jobseeker) PLUS sets users.inf_banned so they can never submit a
// new influencer application again (checked in influencerRoutes.js's
// apply-to-become-an-influencer route) - unlike /revoke, which explicitly
// allows a fresh application later.
router.post('/influencers/:id/ban', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id').eq('id', id).single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });

    const { error: delErr } = await supabase.from('influencer_profiles').delete().eq('id', id);
    if (delErr) return res.status(500).json({ message: 'Error deleting influencer profile', error: delErr.message });

    const { error: userErr } = await supabase.from('users').update({
      user_type: 'jobseeker',
      inf_application_status: null,
      inf_banned: true,
    }).eq('id', inf.user_id);
    if (userErr) return res.status(500).json({ message: 'Influencer profile deleted, but error resetting user record', error: userErr.message });

    await insertNotification(inf.user_id, 'account', 'Your Influencer Account Has Been Banned',
      'Your VipRemota influencer status, commission rate, and coupon code have been permanently removed, and your account is no longer eligible to reapply as an influencer. You can still use VipRemota as a job seeker. If you believe this was a mistake, please contact support.',
      { action: 'influencer_banned' });

    res.json({ message: 'Influencer account permanently banned' });
  } catch (err) {
    console.error('[ban influencer] error:', err.message);
    res.status(500).json({ message: 'Server error banning influencer' });
  }
});

router.put('/influencers/:id/commission', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { commission_pct, commission_rate, discount_pct } = req.body;
    const rate = commission_pct || commission_rate;

    const updates = {};
    if (rate) updates.commission_rate = rate;
    // Explicit null/empty string clears her custom rate back to the platform
    // default; a real number sets her own override.
    if (discount_pct !== undefined) {
      updates.discount_pct = (discount_pct === null || discount_pct === '') ? null : Number(discount_pct);
    }

    const { error } = await supabase
      .from('influencer_profiles')
      .update(updates)
      .eq('id', id);

    if (error) return res.status(500).json({ message: 'Error updating commission', error: error.message });
    res.json({ message: 'Commission rate updated' });
  } catch (err) {
    res.status(500).json({ message: 'Server error updating commission' });
  }
});

// GET /api/admin/withdrawals
router.get('/withdrawals', adminProtect, requirePermission('withdrawals'), async (req, res) => {
  try {
    const { status } = req.query;

    let query = supabase
      .from('withdrawals')
      .select('*, influencer:influencer_id(name, email)')
      .order('requested_at', { ascending: false });

    if (status) query = query.eq('status', status);

    const { data, error } = await query;
    if (error) return res.status(500).json({ message: 'Error fetching withdrawals', error: error.message });
    res.json({ message: 'Withdrawals retrieved', withdrawals: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching withdrawals' });
  }
});

// PUT /api/admin/withdrawals/:id/mark-paid  — mark withdrawal as paid
router.put('/withdrawals/:id/mark-paid', adminProtect, requirePermission('withdrawals'), async (req, res) => {
  try {
    const { id } = req.params;
    const { flw_reference, reference } = req.body;
    const ref = flw_reference || reference;

    if (!ref) return res.status(400).json({ message: 'Flutterwave reference is required' });

    const { data: withdrawal } = await supabase
      .from('withdrawals')
      .select('influencer_id, amount')
      .eq('id', id)
      .single();

    await supabase.from('withdrawals').update({
      status: 'paid',
      flw_reference: ref,
      paid_at: new Date(),
      paid_by_admin: req.admin.id
    }).eq('id', id);

    // Update influencer balance
    try {
      // RPC optional — manual update fallback
      await supabase.rpc('decrement_pending_withdrawal', {
        p_user_id: withdrawal.influencer_id,
        p_amount: withdrawal.amount
      });
    } catch (e) { console.error('decrement_pending_withdrawal error:', e.message); }

    if (withdrawal?.influencer_id) {
      notifyUser(withdrawal.influencer_id, {
        type: 'bonus',
        title: 'Your Withdrawal Has Been Paid',
        message: `Your withdrawal of ₦${Number(withdrawal.amount).toLocaleString('en-NG')} has been paid out. Reference: ${ref}. Thanks for being a VipRemota Influencer!`,
      }).catch(e => console.error('[withdrawal mark-paid] notifyUser error:', e.message));
    }

    res.json({ message: 'Withdrawal marked as paid', reference: ref });
  } catch (err) {
    res.status(500).json({ message: 'Server error marking withdrawal as paid' });
  }
});

// GET /api/admin/jobs
router.get('/jobs', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { status, search, source } = req.query;

    let query = supabase
      .from('jobs')
      .select('*')
      .order('created_at', { ascending: false });

    if (status) query = query.eq('status', status);
    if (search) query = query.ilike('title', `%${search}%`);
    // Used by the Manual Jobs admin tab to show only screenshot-imported
    // listings (source='batch_import'), separate from every automatically
    // fetched source.
    if (source) query = query.eq('source', source);

    const { data, error } = await query;
    if (error) return res.status(500).json({ message: 'Error fetching jobs', error: error.message });
    res.json({ message: 'Jobs retrieved', jobs: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching jobs' });
  }
});

// POST /api/admin/jobs/:id/social-posts — AI-generated promo post for ONE
// specific job listing, written for three platforms (LinkedIn, X, Threads)
// in a single Groq call rather than three separate calls - one request, one
// token cost, instead of tripling both. Reads the job's actual
// title+description and extracts the genuinely attractive details (pay,
// remote setup, benefits, what makes the role worth clicking), discarding
// boilerplate/filler, rather than the old client-side version which just
// truncated the raw description and used the full job title verbatim.
router.post('/jobs/:id/social-posts', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { data: job, error } = await supabase
      .from('jobs')
      .select('id, title, description, company, category, country')
      .eq('id', req.params.id)
      .single();
    if (error || !job) return res.status(404).json({ message: 'Job not found' });

    const { generateSocialPosts } = require('../utils/jobSocialPost');
    const posts = await generateSocialPosts(job);
    res.json(posts);
  } catch (err) {
    console.error('[admin/jobs/:id/social-posts] error:', err.message);
    res.status(500).json({ message: 'Could not generate social posts', error: err.message });
  }
});

// POST /api/admin/jobs/:id/telegram-post-now — generate (reusing the same
// LinkedIn-style text, no length constraint so it fits Telegram fine) and
// immediately post this job to the VipRemota Jobs Telegram channel.
router.post('/jobs/:id/telegram-post-now', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { data: job, error } = await supabase
      .from('jobs')
      .select('id, title, description, company, category, country')
      .eq('id', req.params.id)
      .single();
    if (error || !job) return res.status(404).json({ message: 'Job not found' });

    const { generateSocialPosts, assemblePostText } = require('../utils/jobSocialPost');
    const { postToTelegramChannel } = require('../utils/telegram');
    const posts = await generateSocialPosts(job);
    const shareUrl = `${process.env.SITE_URL || 'https://vipremota.com'}/jobs/share/${job.id}`;
    const text = assemblePostText(posts.linkedin, shareUrl, 'linkedin');

    await postToTelegramChannel(text);

    await supabase.from('jobs').update({
      telegram_status: 'posted', telegram_posted_at: new Date().toISOString(), telegram_error: null,
    }).eq('id', job.id);

    res.json({ message: 'Posted to Telegram' });
  } catch (err) {
    console.error('[admin/jobs/:id/telegram-post-now] error:', err.message);
    await supabase.from('jobs').update({ telegram_status: 'failed', telegram_error: err.message }).eq('id', req.params.id);
    res.status(500).json({ message: err.message || 'Could not post to Telegram' });
  }
});

// PUT /api/admin/jobs/:id/telegram-schedule — schedule (or reschedule) this
// job to auto-post to Telegram at a future time. Body: { scheduled_at }
// (ISO string). The actual posting happens via the telegramPostCron.
router.put('/jobs/:id/telegram-schedule', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { scheduled_at } = req.body;
    if (!scheduled_at || isNaN(Date.parse(scheduled_at))) {
      return res.status(400).json({ message: 'A valid scheduled_at date/time is required' });
    }
    const { error } = await supabase.from('jobs').update({
      telegram_status: 'scheduled', telegram_scheduled_at: new Date(scheduled_at).toISOString(), telegram_error: null,
    }).eq('id', req.params.id);
    if (error) return res.status(500).json({ message: error.message });
    res.json({ message: 'Scheduled' });
  } catch (err) {
    res.status(500).json({ message: 'Could not schedule Telegram post' });
  }
});

// DELETE /api/admin/jobs/:id/telegram-schedule — cancel a pending schedule.
router.delete('/jobs/:id/telegram-schedule', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { error } = await supabase.from('jobs').update({
      telegram_status: 'none', telegram_scheduled_at: null, telegram_error: null,
    }).eq('id', req.params.id);
    if (error) return res.status(500).json({ message: error.message });
    res.json({ message: 'Schedule cancelled' });
  } catch (err) {
    res.status(500).json({ message: 'Could not cancel Telegram schedule' });
  }
});

// PUT /api/admin/jobs/:id/verify  — verify (or unverify) a job listing.
// Body: { verified: boolean } - was previously hardcoded to always set
// true regardless of body, so clicking "unverify" on an already-verified
// job looked like it worked in the UI (optimistic local state flip) but
// silently left it verified server-side. Fixed to actually honor the flag.
router.put('/jobs/:id/verify', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { id } = req.params;
    const verified = req.body?.verified !== false; // default true for any caller not yet passing the field
    const { error } = await supabase.from('jobs').update({ is_verified: verified }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error updating job', error: error.message });
    res.json({ message: verified ? 'Job verified' : 'Job unverified' });
  } catch (err) {
    res.status(500).json({ message: 'Server error verifying job' });
  }
});

// PUT /api/admin/jobs/bulk-action — bulk Verify / Unpublish / Expire / Delete
// for the Job Listings (and Manual Jobs) admin tables.
// Body: { ids: [...], action: 'verify'|'unpublish'|'expire'|'delete' }
router.put('/jobs/bulk-action', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { ids, action } = req.body || {};
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'ids array required' });
    if (!['verify', 'unpublish', 'expire', 'delete'].includes(action)) return res.status(400).json({ message: 'action must be "verify", "unpublish", "expire", or "delete"' });

    if (action === 'delete') {
      const { error, count } = await supabase.from('jobs').delete({ count: 'exact' }).in('id', ids);
      if (error) return res.status(500).json({ message: 'Error deleting jobs', error: error.message });
      return res.json({ message: `Deleted ${count ?? ids.length} job(s)`, count: count ?? ids.length });
    }

    if (action === 'expire') {
      // Same status a dead apply link gets from the automatic link checker -
      // an expired job stays out of every public listing (getJobs only
      // returns 'active') without deleting it outright, so a member who
      // already saved/applied to it doesn't lose that history.
      const { error, count } = await supabase.from('jobs').update({ status: 'expired' }, { count: 'exact' }).in('id', ids);
      if (error) return res.status(500).json({ message: 'Error expiring jobs', error: error.message });
      return res.json({ message: `Marked ${count ?? ids.length} job(s) as expired`, count: count ?? ids.length });
    }

    // "Unpublish" pulls a live job back to draft (recoverable via the
    // existing Approve action) rather than deleting or expiring it outright
    // - the admin can review and re-approve it, same as a fresh import.
    const updates = action === 'verify' ? { is_verified: true } : { status: 'draft' };
    const { error, count } = await supabase.from('jobs').update(updates, { count: 'exact' }).in('id', ids);
    if (error) return res.status(500).json({ message: `Error ${action === 'verify' ? 'verifying' : 'unpublishing'} jobs`, error: error.message });
    res.json({ message: `${action === 'verify' ? 'Verified' : 'Unpublished'} ${count ?? ids.length} job(s)`, count: count ?? ids.length });
  } catch (err) {
    res.status(500).json({ message: 'Server error running bulk action', error: err.message });
  }
});

// GET /api/admin/scam-reports
router.get('/scam-reports', adminProtect, requirePermission('scam-reports'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('scam_reports')
      .select('*, job:job_id(title, company, status), reporter:reported_by(name, email)')
      .order('reported_at', { ascending: false });

    if (error) return res.status(500).json({ message: 'Error fetching reports', error: error.message });
    res.json({ message: 'Scam reports retrieved', reports: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching reports' });
  }
});

// DELETE /api/admin/scam-reports/:id — dismiss a report (reviewed, no action needed)
router.delete('/scam-reports/:id', adminProtect, requirePermission('scam-reports'), async (req, res) => {
  try {
    const { error } = await supabase.from('scam_reports').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error dismissing report', error: error.message });
    res.json({ message: 'Report dismissed' });
  } catch (err) {
    res.status(500).json({ message: 'Server error dismissing report' });
  }
});

// PUT /api/admin/scam-reports/:id/unpublish-job — take the reported job down and clear the report
router.put('/scam-reports/:id/unpublish-job', adminProtect, requirePermission('scam-reports'), async (req, res) => {
  try {
    const { data: report, error: fetchErr } = await supabase.from('scam_reports').select('job_id').eq('id', req.params.id).single();
    if (fetchErr || !report) return res.status(404).json({ message: 'Report not found' });

    const { error: jobErr } = await supabase.from('jobs').update({ status: 'expired', is_verified: false }).eq('id', report.job_id);
    if (jobErr) return res.status(500).json({ message: 'Error unpublishing job', error: jobErr.message });

    await supabase.from('scam_reports').delete().eq('id', req.params.id);
    res.json({ message: 'Job unpublished and report cleared' });
  } catch (err) {
    res.status(500).json({ message: 'Server error unpublishing job' });
  }
});



// POST /api/admin/test-api-key — real live check for providers we actually
// integrate with; honest "not yet integrated" response for the rest, never
// a fake pass/fail based on string length.
router.post('/test-api-key', adminProtect, requirePermission('settings'), async (req, res) => {
  const { provider, key, extra } = req.body || {};
  if (!provider || !key) return res.status(400).json({ success: false, message: 'Provider and key are required' });

  try {
    if (provider === 'flutterwave') {
      const r = await axios.get('https://api.flutterwave.com/v3/transactions', {
        params: { page: 1 },
        headers: { Authorization: `Bearer ${key}` },
        validateStatus: () => true,
      });
      if (r.status === 200) return res.json({ success: true, message: 'Flutterwave key is valid and active.' });
      return res.json({ success: false, message: r.data?.message || `Flutterwave rejected this key (status ${r.status}).` });
    }

    if (provider === 'resend') {
      const r = await axios.get('https://api.resend.com/domains', {
        headers: { Authorization: `Bearer ${key}` },
        validateStatus: () => true,
      });
      if (r.status === 200) return res.json({ success: true, message: 'Resend key is valid and active.' });
      if (r.status === 401) return res.json({ success: false, message: 'Resend rejected this key. Check that it was copied correctly.' });
      return res.json({ success: false, message: `Unexpected response from Resend (status ${r.status}).` });
    }

    if (provider === 'ses') {
      const { region } = req.body || {};
      if (!extra) return res.json({ success: false, message: 'Secret Access Key is required to test SES.' });
      try {
        const { SESClient, GetSendQuotaCommand } = require('@aws-sdk/client-ses');
        const client = new SESClient({ region: region || 'us-east-1', credentials: { accessKeyId: key, secretAccessKey: extra } });
        const quota = await client.send(new GetSendQuotaCommand({}));
        return res.json({ success: true, message: `AWS SES credentials are valid. Daily quota: ${quota.Max24HourSend}, sent in last 24h: ${quota.SentLast24Hours}.` });
      } catch (e) {
        return res.json({ success: false, message: e.message || 'AWS rejected these credentials.' });
      }
    }

    if (provider === 'rapidapi') {
      const r = await axios.get('https://jsearch.p.rapidapi.com/search', {
        params: { query: 'test', num_pages: 1 },
        headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': extra || 'jsearch.p.rapidapi.com' },
        validateStatus: () => true,
        timeout: 10000,
      });
      if (r.status === 200) return res.json({ success: true, message: 'RapidAPI key is valid and active.' });
      if (r.status === 401 || r.status === 403) return res.json({ success: false, message: 'RapidAPI rejected this key. Check the key and your subscription to JSearch.' });
      return res.json({ success: false, message: `Unexpected response from RapidAPI (status ${r.status}).` });
    }

    return res.json({
      success: false,
      message: `${provider ? provider.charAt(0).toUpperCase() + provider.slice(1) : 'This provider'} is not yet integrated into VipRemota's codebase. This key saves to your settings but has no effect on live functionality until that integration is built.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Could not reach the provider to verify this key. Please try again.' });
  }
});

// ── Knowledge Base & AI FAQ (admin) ───────────────────────────────────────────
const kb = require('../controllers/knowledgeBaseController');
router.get('/kb-articles', adminProtect, requirePermission('knowledge-base'), kb.listArticles);
router.post('/kb-articles', adminProtect, requirePermission('knowledge-base'), kb.createArticle);
router.post('/kb-articles/upload', adminProtect, requirePermission('knowledge-base'), upload.single('file'), kb.uploadArticle);
router.put('/kb-articles/:id', adminProtect, requirePermission('knowledge-base'), kb.updateArticle);
router.delete('/kb-articles/:id', adminProtect, requirePermission('knowledge-base'), kb.deleteArticle);
router.post('/kb-articles/generate-faqs', adminProtect, requirePermission('knowledge-base'), kb.generateFaqsFromKB);
router.get('/faq-unanswered', adminProtect, requirePermission('knowledge-base'), kb.listUnansweredQuestions);
router.put('/faq-unanswered/:id/resolve', adminProtect, requirePermission('knowledge-base'), kb.resolveUnansweredQuestion);

// GET /api/admin/testimonial-submissions — pending queue
router.get('/testimonial-submissions', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('testimonial_submissions')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) return res.status(500).json({ message: 'Error fetching submissions', error: error.message });
    res.json({ submissions: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching submissions' });
  }
});

// PUT /api/admin/testimonial-submissions/:id/approve — pushes into the live testimonials_json
router.put('/testimonial-submissions/:id/approve', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { data: sub, error: fetchErr } = await supabase.from('testimonial_submissions').select('*').eq('id', req.params.id).single();
    if (fetchErr || !sub) return res.status(404).json({ message: 'Submission not found' });

    const { data: settingRow } = await supabase.from('site_settings').select('value').eq('key', 'testimonials_json').single();
    let testimonials = [];
    try { testimonials = JSON.parse(settingRow?.value || '[]'); } catch (e) {}

    testimonials.unshift({
      id: Date.now(), name: sub.name, role: sub.role || '', quote: sub.quote, stars: sub.stars || 5, active: true,
    });

    await supabase.from('site_settings').upsert({ key: 'testimonials_json', value: JSON.stringify(testimonials), updated_at: new Date() }, { onConflict: 'key' });
    await supabase.from('testimonial_submissions').update({ status: 'approved', reviewed_at: new Date() }).eq('id', req.params.id);

    if (sub.user_id) {
      await insertNotification(sub.user_id, 'testimonial_approved', 'Your testimonial is live! 🎉',
        'Thank you for sharing your story, it now appears on VipRemota for other job seekers to see.', {});
    }
    res.json({ message: 'Testimonial approved and published' });
  } catch (err) {
    res.status(500).json({ message: 'Server error approving testimonial' });
  }
});

// PUT /api/admin/testimonial-submissions/:id/reject
router.put('/testimonial-submissions/:id/reject', adminProtect, requirePermission('applications'), async (req, res) => {
  try {
    const { error } = await supabase.from('testimonial_submissions').update({ status: 'rejected', reviewed_at: new Date() }).eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error rejecting submission', error: error.message });
    res.json({ message: 'Submission rejected' });
  } catch (err) {
    res.status(500).json({ message: 'Server error rejecting submission' });
  }
});

// POST /api/admin/run-job-alerts — manually trigger the daily job-alert or
// weekly-digest email batch right now, for testing without waiting on the
// schedule (7:00 AM / Monday 8:00 AM WAT).
router.post('/run-job-alerts', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { type } = req.body || {};
    const { runDailyJobAlerts, runWeeklyDigest } = require('../jobs/alertCron');
    if (type === 'weekly') await runWeeklyDigest();
    else await runDailyJobAlerts();
    res.json({ message: `${type === 'weekly' ? 'Weekly digest' : 'Daily job alert'} batch run complete. Check server logs for send counts.` });
  } catch (err) {
    res.status(500).json({ message: 'Server error running job alerts', error: err.message });
  }
});

// ── Job Leads (JSearch review queue) ──────────────────────────────────────────
// Links extracted by jobs/fetchers/jsearchIndeed.js, held here for an admin
// to manually verify (click the link, confirm the company/role is real)
// before publishing anything through the existing screenshot batch importer.
// This queue never touches the jobs table itself.

// GET /api/admin/job-leads?status=pending — list leads, newest first
router.get('/job-leads', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const status = req.query.status || 'pending';
    const { data, error } = await supabase
      .from('job_leads')
      .select('*')
      .eq('status', status)
      .order('fetched_at', { ascending: false })
      .limit(500);
    if (error) return res.status(500).json({ message: 'Error fetching job leads', error: error.message });
    res.json({ leads: data || [], total: data?.length || 0 });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching job leads' });
  }
});

// GET /api/admin/job-leads/count — pending count only, for the sidebar badge
router.get('/job-leads/count', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { count, error } = await supabase
      .from('job_leads')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');
    if (error) return res.status(500).json({ message: 'Error counting job leads', error: error.message });
    res.json({ total: count || 0 });
  } catch (err) {
    res.status(500).json({ message: 'Server error counting job leads' });
  }
});

// PUT /api/admin/job-leads/:id/dismiss — mark a lead reviewed and remove it
// from the pending queue (doesn't delete it, so it stays out of future
// upserts thanks to the apply_link unique constraint - it just won't come
// back if JSearch surfaces the same link again). Also blocks the lead's
// whole domain immediately (see leadDomainBlocklist.js) - dismissing one
// bad lead from a domain means an admin has already judged that domain not
// worth surfacing, so every OTHER leads fetcher (jsearchIndeed, remoteCom,
// remoteIo, realWorkFromAnywhere) stops surfacing anything from it too,
// starting with their very next run.
router.put('/job-leads/:id/dismiss', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { data: lead } = await supabase.from('job_leads').select('apply_link, title, company').eq('id', req.params.id).single();

    const { error } = await supabase
      .from('job_leads')
      .update({ status: 'dismissed', reviewed_at: new Date().toISOString(), reviewed_by: req.admin?.email || 'admin', notes: req.body?.notes || null })
      .eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error dismissing lead', error: error.message });

    // Permanent record, independent of this row - survives "Clear History".
    const { recordLeadReviewed } = require('../jobs/shared/leadReviewHistory');
    if (lead) await recordLeadReviewed(lead, 'dismissed', { reviewedBy: req.admin?.email, notes: req.body?.notes });

    let blockedDomain = null;
    if (lead?.apply_link) {
      const { blockDomainFromUrl } = require('../jobs/shared/leadDomainBlocklist');
      const result = await blockDomainFromUrl(lead.apply_link, { reason: `Dismissed lead: "${lead.title}"`, blockedBy: req.admin?.email });
      if (result.blocked && !result.alreadyBlocked) blockedDomain = result.host;
    }

    res.json({ message: blockedDomain ? `Lead dismissed. "${blockedDomain}" blocked from future leads.` : 'Lead dismissed', blockedDomain });
  } catch (err) {
    res.status(500).json({ message: 'Server error dismissing lead' });
  }
});

// PUT /api/admin/job-leads/:id/mark-imported — bookkeeping only, for after
// an admin has manually created the real listing via the batch importer.
router.put('/job-leads/:id/mark-imported', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { data: lead } = await supabase.from('job_leads').select('apply_link, title, company').eq('id', req.params.id).single();

    const { error } = await supabase
      .from('job_leads')
      .update({ status: 'imported', reviewed_at: new Date().toISOString(), reviewed_by: req.admin?.email || 'admin' })
      .eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error updating lead', error: error.message });

    // Permanent record, independent of this row - survives "Clear History".
    const { recordLeadReviewed } = require('../jobs/shared/leadReviewHistory');
    if (lead) await recordLeadReviewed(lead, 'imported', { reviewedBy: req.admin?.email });

    res.json({ message: 'Lead marked as imported' });
  } catch (err) {
    res.status(500).json({ message: 'Server error updating lead' });
  }
});

// DELETE /api/admin/job-leads/clear?status=dismissed — permanently wipe every
// lead with the given status (dismissed/imported history only - pending is
// blocked so an admin can't accidentally nuke the active review queue).
router.delete('/job-leads/clear', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const status = req.query.status;
    if (!['dismissed', 'imported'].includes(status)) {
      return res.status(400).json({ message: 'status must be "dismissed" or "imported"' });
    }
    const { error, count } = await supabase
      .from('job_leads')
      .delete({ count: 'exact' })
      .eq('status', status);
    if (error) return res.status(500).json({ message: 'Error clearing leads', error: error.message });
    res.json({ message: `Cleared ${count ?? 0} ${status} lead(s)`, count: count ?? 0 });
  } catch (err) {
    res.status(500).json({ message: 'Server error clearing leads' });
  }
});

// DELETE /api/admin/job-leads/bulk — permanently delete a specific set of
// leads by id (used for selective history cleanup on the dismissed/imported
// tabs). Body: { ids: [...] }
router.delete('/job-leads/bulk', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ message: 'ids array required' });
    const { error, count } = await supabase
      .from('job_leads')
      .delete({ count: 'exact' })
      .in('id', ids);
    if (error) return res.status(500).json({ message: 'Error deleting leads', error: error.message });
    res.json({ message: `Deleted ${count ?? 0} lead(s)`, count: count ?? 0 });
  } catch (err) {
    res.status(500).json({ message: 'Server error deleting leads' });
  }
});

// DELETE /api/admin/job-leads/:id — permanently delete a single lead (used
// on the dismissed/imported history tabs; pending leads should be
// dismissed/imported/published instead of deleted directly).
router.delete('/job-leads/:id', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { error } = await supabase.from('job_leads').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error deleting lead', error: error.message });
    res.json({ message: 'Lead deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Server error deleting lead' });
  }
});

// POST /api/admin/job-leads/:id/publish — auto-extract a lead's real job
// data (title/description/salary/category) and publish it. Supported
// domains: remote.com, jobs.ashbyhq.com, job-boards.greenhouse.io - each has
// a real public API/structured-data source (see jobs/shared/
// leadExtractors.js). For remote.com specifically, "Quick Apply"'s actual
// destination is decided by client-side JS per employer and can't be
// determined automatically, so an admin should have already clicked through
// and confirmed the real destination before calling this. Body: { applyLink }
// - the confirmed final URL; omit to publish using the lead's own page as-is
// (safe for Ashby/Greenhouse, which host the real application directly).
router.post('/job-leads/:id/publish', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { applyLink } = req.body || {};

    const { data: lead, error: leadErr } = await supabase.from('job_leads').select('*').eq('id', req.params.id).single();
    if (leadErr || !lead) return res.status(404).json({ message: 'Lead not found' });

    const finalApplyLink = (applyLink || '').trim() || lead.apply_link;

    // Proactive duplicate check BEFORE spending an extraction call - matches
    // on either the lead's own page URL (source_url) or the confirmed final
    // apply link, since a job could already exist in the table under either
    // one depending on how it originally got there (a normal fetcher run,
    // batch import, or an earlier lead publish).
    const { recordLeadReviewed } = require('../jobs/shared/leadReviewHistory');

    // Two separate .eq() queries instead of building one .or() filter
    // string - these are exact-match URLs, which legitimately contain
    // commas/parentheses (query strings, encoded characters), so the same
    // comma/paren-stripping fix used for the ilike search endpoints would
    // corrupt real URLs here instead of just closing the injection safely.
    const [{ data: bySourceUrl }, { data: byApplyLink }] = await Promise.all([
      supabase.from('jobs').select('id, title, company, status').eq('source_url', lead.apply_link).limit(1).maybeSingle(),
      supabase.from('jobs').select('id, title, company, status').eq('apply_link', finalApplyLink).limit(1).maybeSingle(),
    ]);
    const existing = bySourceUrl || byApplyLink;
    if (existing) {
      await supabase.from('job_leads').update({
        status: 'imported', reviewed_at: new Date().toISOString(), reviewed_by: req.admin?.email || 'admin',
        notes: `Skipped - already exists in jobs table as "${existing.title}" (id: ${existing.id}, status: ${existing.status}).`,
      }).eq('id', req.params.id);
      await recordLeadReviewed(lead, 'imported', { reviewedBy: req.admin?.email, notes: 'Already existed in jobs table' });
      return res.json({
        message: `Skipped - "${existing.title}" is already in the jobs table (status: ${existing.status}). Lead marked as handled.`,
        alreadyExists: true, existingJob: existing,
      });
    }

    const { extractLeadJobData } = require('../jobs/shared/leadExtractors');
    const { norm } = require('../jobs/shared/normalizer');

    let extracted;
    try {
      extracted = await extractLeadJobData(lead.apply_link);
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }
    const { source, data: posting } = extracted;

    const SOURCE_META = {
      remote_com: { key: 'remote_com_lead', name: 'Remote.com' },
      real_work_from_anywhere: { key: 'real_work_from_anywhere_lead', name: 'RealWorkFromAnywhere' },
      ashby:      { key: 'ashby_lead',      name: 'Ashby' },
      greenhouse: { key: 'greenhouse_lead', name: 'Greenhouse' },
      japan_dev:  { key: 'japan_dev_lead',  name: 'Japan Dev' },
      opentrain:  { key: 'opentrain_lead',  name: 'OpenTrain AI' },
      applytojob: { key: 'applytojob_lead', name: 'ApplyToJob' },
    };
    const meta = SOURCE_META[source];

    // Same smart categorizer every other job source uses - keyword scoring,
    // escalating to an AI classification pass when the title/description is
    // genuinely ambiguous - rather than leaving it to norm()'s fast
    // keyword-only fallback (fine for a fetcher mid-run, but this is a
    // single admin-triggered publish, so it's worth the extra accuracy).
    const { smartCategorize, loadLiveCategories } = require('../jobs/shared/categorizer');
    const categoryList = await loadLiveCategories();
    const { category: smartCategory } = await smartCategorize(posting.title || lead.title, posting.description || '', categoryList);

    const job = norm({
      title:       posting.title || lead.title,
      company:     posting.company || lead.company,
      description: posting.description,
      apply_link:  finalApplyLink,
      source_url:  lead.apply_link, // the lead's own page - stable identity for dedup/attribution
      type:        posting.employment_type,
      category:    smartCategory,
      salary_min:  posting.salary_min,
      salary_max:  posting.salary_max,
      currency:    posting.salary_currency,
      location:    'Anywhere',
      logo:        posting.logo,
      date:        posting.posted_date,
    }, meta.key, meta.name, true);

    job.status      = 'active'; // an admin personally verified this lead before calling this - publish directly, same treatment as batch_import
    job.is_verified  = true;
    job.attribution  = `Manually verified via ${meta.name} lead review`;

    const { data: inserted, error: insertErr } = await supabase.from('jobs').insert([job]).select().single();
    if (insertErr) {
      // Fallback safety net for a race (another request inserted the same
      // job between the pre-check above and this insert) - same "skipped,
      // not an error" treatment, not left dangling as still-pending.
      if (insertErr.code === '23505' || insertErr.message?.includes('jobs_source_url_unique')) {
        await supabase.from('job_leads').update({
          status: 'imported', reviewed_at: new Date().toISOString(), reviewed_by: req.admin?.email || 'admin',
          notes: 'Skipped - already exists in jobs table (caught on insert).',
        }).eq('id', req.params.id);
        await recordLeadReviewed(lead, 'imported', { reviewedBy: req.admin?.email, notes: 'Already existed in jobs table (caught on insert)' });
        return res.json({ message: 'Skipped - this job is already in the jobs table. Lead marked as handled.', alreadyExists: true });
      }
      return res.status(500).json({ message: 'Error publishing job', error: insertErr.message });
    }

    await supabase.from('job_leads').update({
      status: 'imported', reviewed_at: new Date().toISOString(), reviewed_by: req.admin?.email || 'admin',
    }).eq('id', req.params.id);
    await recordLeadReviewed(lead, 'imported', { reviewedBy: req.admin?.email, notes: `Published as "${job.title}"` });

    res.json({ message: `Published "${job.title}" (category: ${job.category}).`, job: inserted });
  } catch (err) {
    res.status(500).json({ message: 'Server error publishing lead', error: err.message });
  }
});

// POST /api/admin/run-job-fetch — manually trigger the full job-fetch cycle
// right now (every active fetcher: Greenhouse, ScaleArmy, TalentSafari,
// TheGlobalTalentCo, WorkingNomads), for testing without waiting on the
// twice-daily schedule (6AM/6PM WAT). This single run also expires jobs no
// longer present at their source, runs duration/age-based expiry, and
// re-verifies source access policy - see jobs/index.js runJobFetch().
router.post('/run-job-fetch', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { runJobFetch } = require('../jobs/index');
    const stats = await runJobFetch();
    res.json({ message: `Fetch complete: ${stats.inserted} inserted, ${stats.expired || 0} expired (source no longer has it), ${stats.expiredByDuration || 0} expired (duration), ${stats.expiredByNoInterest || 0} expired (no applications), ${stats.deletedUnapplied || 0} deleted (expired + never applied/saved), ${stats.keptExpiredWithHistory || 0} kept expired (someone applied/saved it), ${stats.rejectedByPolicy || 0} rejected (source policy), ${stats.categoriesChecked || 0} jobs checked for category (${stats.categoriesReassigned || 0} reassigned).`, stats });
  } catch (err) {
    res.status(500).json({ message: 'Server error running job fetch', error: err.message });
  }
});

// POST /api/admin/recategorize-jobs — manually run just the smart category
// sweep (jobs/shared/categorizer.js) right now, without waiting for the next
// full fetch cycle - checks every active/draft/needs_review job's title and
// description and fixes its category if it's wrong, however it got there.
router.post('/recategorize-jobs', adminProtect, requirePermission('jobs'), async (req, res) => {
  try {
    const { recategorizeAllJobs } = require('../jobs/shared/categorizer');
    const result = await recategorizeAllJobs();
    res.json({ message: `Checked ${result.checked} job(s), reassigned ${result.changed}, used AI for ${result.aiCalls} ambiguous case(s).`, ...result });
  } catch (err) {
    res.status(500).json({ message: 'Server error running category sweep', error: err.message });
  }
});

// POST /api/admin/run-link-check — manually trigger the dead-link checker
// right now, for testing without waiting on the schedule (10AM/10PM WAT).
router.post('/run-link-check', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { checkJobLinks } = require('../jobs/shared/linkChecker');
    const result = await checkJobLinks();
    res.json({ message: `Checked ${result.checked} jobs, expired ${result.expired}.`, ...result });
  } catch (err) {
    res.status(500).json({ message: 'Server error running link check', error: err.message });
  }
});

// GET /api/admin/gemini-usage — this month's Gemini request/token usage,
// tracked SEPARATELY for the free-tier key and the paid key (they're on
// genuinely different Google projects/quotas - see utils/geminiUsage.js).
// Not Google's actual live quota balance (no API exposes that) - this is
// VipRemota's own tracked usage, self-accumulated from each real call's
// usageMetadata, which is what actually governs CV/Cover Letter generation
// and batch job-import screenshot extraction.
router.get('/gemini-usage', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { getGeminiUsageSummary } = require('../utils/geminiUsage');
    const usage = await getGeminiUsageSummary();
    res.json(usage);
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching Gemini usage', error: err.message });
  }
});

// GET /api/admin/groq-usage — the real, live rate-limit snapshot from
// Groq's own x-ratelimit-* response headers (captured on the most recent
// real Groq call across achievements/blog/LinkedIn Optimizer/Content
// Calendar/etc. - see groqUsage.js). Unlike the Gemini usage card, this
// isn't a self-estimated tracker - it's authoritative data straight from
// Groq, just current as of whenever the last real call happened rather
// than truly live-polled.
router.get('/groq-usage', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { getGroqRateLimitSnapshot } = require('../utils/groqUsage');
    const snapshot = await getGroqRateLimitSnapshot();
    res.json({ snapshot });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching Groq usage', error: err.message });
  }
});

// GET /api/admin/deepseek-usage — this month's DeepSeek request/token usage
// (currently just Content Calendar - the one feature whose prompts carry no
// user PII, see deepseekJSON.js). Self-accumulated from each real call's
// usage block, same pattern as geminiUsage.js.
router.get('/deepseek-usage', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { getDeepSeekUsageSummary } = require('../utils/deepseekUsage');
    const usage = await getDeepSeekUsageSummary();
    res.json(usage);
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching DeepSeek usage', error: err.message });
  }
});

// POST /api/admin/run-source-health-check — manually re-verify every
// currently-approved job source for payment/subscription/login gating
// language right now, for testing without waiting on the fetch cron.
router.post('/run-source-health-check', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { runAllHealthChecks } = require('../jobs/shared/sourcePolicy');
    const results = await runAllHealthChecks();
    const newlyGated = results.filter(r => r.outcome === 'newly_gated');
    res.json({ message: `Checked ${results.length} source(s), ${newlyGated.length} newly gated.`, results });
  } catch (err) {
    res.status(500).json({ message: 'Server error running source health check', error: err.message });
  }
});

// GET /api/admin/source-policies — list every source's current access policy
router.get('/source-policies', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { data, error } = await supabase.from('source_policies').select('*').order('source_name');
    if (error) return res.status(500).json({ message: 'Error fetching source policies', error: error.message });
    res.json({ policies: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching source policies' });
  }
});

// PUT /api/admin/source-policies/:sourceKey — update one policy field, with
// audit log (see sourcePolicy.js updatePolicyField). Body: { field, value }.
router.put('/source-policies/:sourceKey', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { field, value } = req.body || {};
    const ALLOWED_FIELDS = [
      'access_status', 'requires_account', 'requires_subscription', 'requires_payment',
      'full_listing_visible_without_payment', 'application_link_visible_without_payment',
      'direct_employer_link_available', 'evidence_url', 'evidence_text', 'manually_verified',
      'notes', 'next_review_at',
    ];
    if (!ALLOWED_FIELDS.includes(field)) return res.status(400).json({ message: `Field '${field}' cannot be edited this way.` });

    const { updatePolicyField } = require('../jobs/shared/sourcePolicy');
    await updatePolicyField(req.params.sourceKey, field, value, req.admin?.email || 'admin');
    res.json({ message: 'Updated.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error updating source policy', error: err.message });
  }
});

// GET /api/admin/source-policy-audit-log — recent policy change history
router.get('/source-policy-audit-log', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { data, error } = await supabase.from('source_policy_audit_log').select('*').order('changed_at', { ascending: false }).limit(200);
    if (error) return res.status(500).json({ message: 'Error fetching audit log', error: error.message });
    res.json({ log: data });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching audit log' });
  }
});

// POST /api/admin/run-duration-expiry — manually trigger the duration-based
// archiver right now (jobs whose admin-set expires_at has passed), for
// testing without waiting on the twice-daily fetch cron.
router.post('/run-duration-expiry', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { expireDurationJobs } = require('../jobs/shared/deduplicator');
    const expired = await expireDurationJobs();
    res.json({ message: `Expired ${expired} job(s) past their set duration.`, expired });
  } catch (err) {
    res.status(500).json({ message: 'Server error running duration expiry', error: err.message });
  }
});

// POST /api/admin/purge-expired-jobs — permanently deletes expired jobs from
// the jobs table, keeping the database from growing forever. A job is only
// hard-deleted if NOTHING references it (no saved_jobs row, no
// job_applications row) - if a member ever saved or applied to it, it's left
// as status:'expired' (already invisible in getJobs, which only returns
// 'active') so their Saved Jobs / My Applications history never breaks.
// Body: { olderThanDays } (default 60) - only jobs originally posted at
// least this long ago are eligible, so a job doesn't vanish the moment it
// expires.
router.post('/purge-expired-jobs', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const olderThanDays = Number(req.body?.olderThanDays) || 60;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - olderThanDays);

    // posted_date (not link_check_last_at) is the age reference - a job can
    // also be expired by age-based cleanup, source-comparison, or an admin
    // scam report, none of which touch link_check_last_at, so that column
    // would leave those jobs permanently un-purgeable.
    const { data: candidates, error: findErr } = await supabase
      .from('jobs')
      .select('id')
      .eq('status', 'expired')
      .lt('posted_date', cutoff.toISOString());
    if (findErr) return res.status(500).json({ message: 'Error finding expired jobs', error: findErr.message });

    const candidateIds = (candidates || []).map(j => j.id);
    if (!candidateIds.length) return res.json({ message: 'No expired jobs old enough to purge.', eligible: 0, deleted: 0, kept: 0 });

    const [{ data: saved }, { data: applied }] = await Promise.all([
      supabase.from('saved_jobs').select('job_id').in('job_id', candidateIds),
      supabase.from('job_applications').select('job_id').in('job_id', candidateIds),
    ]);
    const referencedIds = new Set([...(saved || []).map(r => r.job_id), ...(applied || []).map(r => r.job_id)]);
    const deletableIds = candidateIds.filter(id => !referencedIds.has(id));

    if (!deletableIds.length) {
      return res.json({ message: `${candidateIds.length} expired jobs found, all still referenced by a member's saved/applied list - none deleted.`, eligible: candidateIds.length, deleted: 0, kept: candidateIds.length });
    }

    const { recordPurgedJobs } = require('../jobs/shared/deduplicator');
    await recordPurgedJobs(deletableIds, `admin purge (olderThanDays=${olderThanDays})`);

    const { error: delErr } = await supabase.from('jobs').delete().in('id', deletableIds);
    if (delErr) return res.status(500).json({ message: 'Error deleting expired jobs', error: delErr.message });

    const keptCount = candidateIds.length - deletableIds.length;
    res.json({
      message: `Deleted ${deletableIds.length} expired job${deletableIds.length !== 1 ? 's' : ''}${keptCount ? `, kept ${keptCount} still referenced by a member's history` : ''}.`,
      eligible: candidateIds.length, deleted: deletableIds.length, kept: keptCount,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error purging expired jobs', error: err.message });
  }
});

// POST /api/admin/reconcile-ashby-expiry — one-time fix-up for a real false-
// positive risk found in the link checker's first version: it scraped an
// Ashby apply page's rendered text for "Job not found", but Ashby's SPA can
// show that even when Ashby's OWN public board API still reports the job as
// isListed:true (a caching/hydration mismatch on Ashby's end). The checker
// now asks that same API directly instead of scraping (see
// jobs/shared/linkChecker.js), but this restores any job that got wrongly
// expired by the old text-scraping logic before that fix shipped. Safe to
// run more than once - only touches jobs the link checker itself expired
// (link_check_last_result not null) whose apply link is an Ashby URL.
router.post('/reconcile-ashby-expiry', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { data: candidates, error: findErr } = await supabase
      .from('jobs')
      .select('id, apply_link, source_url')
      .eq('status', 'expired')
      .not('link_check_last_result', 'is', null)
      .ilike('apply_link', '%jobs.ashbyhq.com%');
    if (findErr) return res.status(500).json({ message: 'Error finding candidates', error: findErr.message });
    if (!candidates?.length) return res.json({ message: 'No link-checker-expired Ashby jobs found.', checked: 0, restored: 0 });

    const boardCache = new Map();
    const getBoard = async (boardName) => {
      if (!boardCache.has(boardName)) {
        const apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardName)}?includeCompensation=true`;
        boardCache.set(boardName, axios.get(apiUrl, { timeout: 15000, headers: { 'User-Agent': 'VipRemota/1.0', 'Accept': 'application/json' } })
          .then(r => r.data?.jobs || []).catch(() => null));
      }
      return boardCache.get(boardName);
    };

    let restored = 0;
    for (const job of candidates) {
      const url = job.apply_link || job.source_url;
      const m = url.match(/^https?:\/\/jobs\.ashbyhq\.com\/([^/]+)\/([0-9a-f-]{36})/i);
      if (!m) continue;
      const boardJobs = await getBoard(decodeURIComponent(m[1]));
      if (!boardJobs) continue; // couldn't reach Ashby's API, leave as-is rather than guess
      const match = boardJobs.find(j => (j.jobUrl || '').includes(m[2]));
      if (match && match.isListed !== false) {
        await supabase.from('jobs').update({
          status: 'active', link_check_fail_count: 0, link_check_last_result: 'ok', link_check_last_at: new Date().toISOString(),
        }).eq('id', job.id);
        restored++;
      }
    }

    res.json({ message: `Checked ${candidates.length} Ashby jobs, restored ${restored} that were actually still open.`, checked: candidates.length, restored });
  } catch (err) {
    res.status(500).json({ message: 'Server error reconciling Ashby jobs', error: err.message });
  }
});

// GET /api/admin/settings — return all site_settings as flat object
router.get('/settings', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value');

    if (error) return res.status(500).json({ message: 'Error fetching settings', error: error.message });

    const settings = {};
    (data || []).forEach(row => { settings[row.key] = row.value; });

    res.json({ message: 'Settings retrieved', settings });
  } catch (err) {
    res.status(500).json({ message: 'Server error fetching settings' });
  }
});

// POST /api/admin/settings — upsert key-value pairs into site_settings
router.post('/settings', adminProtect, requirePermission('settings'), async (req, res) => {
  try {
    const updates = req.body;

    if (!updates || typeof updates !== 'object') {
      return res.status(400).json({ message: 'Invalid settings payload' });
    }

    const rows = Object.entries(updates).map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value) : String(value ?? ''),
      updated_at: new Date(),
    }));

    const { error } = await supabase
      .from('site_settings')
      .upsert(rows, { onConflict: 'key' });

    if (error) return res.status(500).json({ message: 'Error saving settings', error: error.message });

    res.json({ message: 'Settings saved successfully', count: rows.length });
  } catch (err) {
    res.status(500).json({ message: 'Server error saving settings' });
  }
});


// ── NOTIFICATION HELPER ──────────────────────────────────────────────────────
const { notifyUser } = require('../utils/notify');
const insertNotification = async (userId, type, title, message, metadata = {}) => {
  try {
    return await notifyUser(userId, { type, title, message, metadata });
  } catch (e) {
    console.error('[insertNotification] error:', e.message);
    return { inserted: false, error: e.message };
  }
};

// POST /api/admin/users/:id/upgrade-plan
router.post('/users/:id/upgrade-plan', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;
    const { plan, expiry_date } = req.body;
    if (!plan) return res.status(400).json({ message: 'Plan is required' });
    const updates = { subscription_plan: plan, updated_at: new Date() };
    if (expiry_date) updates.subscription_expires = new Date(expiry_date);
    const { error } = await supabase.from('users').update(updates).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error updating plan', error: error.message });
    const planLabels = { trial:'Free Trial', basic:'Basic', pro:'Pro', elite:'Elite' };
    await insertNotification(id, 'plan_change',
      `Plan Updated to ${planLabels[plan] || plan}`,
      `Your account plan has been updated to ${planLabels[plan] || plan} by the VipRemota team.`,
      { plan, expiry_date }
    );
    res.json({ message: 'Plan updated' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// POST /api/admin/users/:id/give-bonus
router.post('/users/:id/give-bonus', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, note } = req.body;
    if (!amount || Number(amount) <= 0) return res.status(400).json({ message: 'Valid amount required' });
    const bonusAmount = Number(amount);
    const { data: user } = await supabase.from('users').select('name, credits').eq('id', id).single();
    if (!user) return res.status(404).json({ message: 'User not found' });
    const newCredits = Number(user.credits || 0) + bonusAmount;
    const { error } = await supabase.from('users').update({ credits: newCredits, updated_at: new Date() }).eq('id', id);
    if (error) return res.status(500).json({ message: `Error updating credits: ${error.message}` });
    try {
      await supabase.from('credit_transactions').insert({
        user_id: id, type: 'admin_bonus', amount: bonusAmount,
        description: note || 'Admin bonus', created_at: new Date(),
      });
    } catch (e) { console.error('credit_transactions insert error:', e.message); }
    await insertNotification(id, 'bonus',
      `You received a Bonus Credit of ${bonusAmount.toLocaleString('en-NG')} Naira`,
      note || `The VipRemota team added bonus credits to your wallet. New balance: ${newCredits.toLocaleString('en-NG')} Naira.`,
      { amount: bonusAmount, new_balance: newCredits }
    );
    res.json({ message: 'Bonus added', new_balance: newCredits });
  } catch (err) { console.error('give-bonus error:', err); res.status(500).json({ message: err.message || 'Server error adding bonus' }); }
});

// POST /api/admin/users/:id/send-message
router.post('/users/:id/send-message', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;
    const { message, title } = req.body;
    if (!message) return res.status(400).json({ message: 'Message required' });
    // insertNotification → notifyUser is the single choke point that fans
    // this out to in-app notification, push, AND a branded email (subject
    // to the user's notif_email_alerts preference), so no separate email
    // call is needed here.
    const result = await insertNotification(id, 'admin_message', title || 'Message from VipRemota', message, { sent_at: new Date() });
    if (result && result.inserted === false) {
      return res.status(500).json({ message: `Message failed to save: ${result.error || 'unknown error'}` });
    }
    res.json({ message: 'Message sent' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// POST /api/admin/users/:id/edit-name — admin override for a locked name.
// The self-service updateProfile endpoint permanently locks a user's name
// once they have an influencer application on file (pending or approved),
// so their bank-payout identity check can't be routed around by editing
// the name after verification - see profileController.js. This route is
// the deliberate escape hatch: an admin, having manually verified the
// user's real identity (e.g. government ID/proof of bank ownership sent
// via support), can still correct a genuine typo or legal name change.
// Intentionally has NO lock check of its own - that's the whole point.
router.post('/users/:id/edit-name', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ message: 'Name is required' });

    const { error } = await supabase.from('users').update({ name: name.trim(), updated_at: new Date() }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error updating name', error: error.message });

    // notifyUser is the single choke point that fans this out to the
    // in-app notification bell, push, AND a branded email (see utils/notify.js) -
    // no separate email call needed here.
    await insertNotification(
      id,
      'account',
      'Your Name Has Been Updated',
      `As requested, your name on VipRemota has been updated to "${name.trim()}" to match your bank account details for payout verification. If you did not request this change, please contact our support team immediately.`,
      { updated_at: new Date() }
    ).catch(() => {});

    res.json({ message: 'Name updated' });
  } catch (err) {
    res.status(500).json({ message: 'Server error updating name' });
  }
});

// POST /api/admin/users/:id/toggle-suspend
router.post('/users/:id/toggle-suspend', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { id } = req.params;
    const { suspend } = req.body;
    const isSuspending = suspend === true || suspend === 'true';
    const { error } = await supabase.from('users').update({
      is_suspended: isSuspending,
      suspended_at: isSuspending ? new Date() : null,
      suspended_by: isSuspending ? null : null,
      updated_at: new Date(),
    }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error updating account', error: error.message });
    if (isSuspending) {
      await insertNotification(id, 'account', 'Your Account Has Been Suspended',
        'Your VipRemota account has been suspended by an administrator. Contact support if you believe this is a mistake.', { action: 'suspended' });
    } else {
      await insertNotification(id, 'account', 'Your Account Has Been Restored',
        'Your VipRemota account has been reactivated. You now have full access.', { action: 'unsuspended' });
    }
    res.json({ message: isSuspending ? 'User suspended' : 'User unsuspended' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// PUT /api/admin/users/bulk-action — bulk Suspend / Unsuspend for the Users table
router.put('/users/bulk-action', adminProtect, requirePermission('users'), async (req, res) => {
  try {
    const { ids, action } = req.body;
    if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ message: 'No users selected' });
    if (!['suspend', 'unsuspend'].includes(action)) return res.status(400).json({ message: 'Unknown action' });

    const isSuspending = action === 'suspend';
    const { error } = await supabase.from('users').update({
      is_suspended: isSuspending,
      suspended_at: isSuspending ? new Date() : null,
      updated_at: new Date(),
    }).in('id', ids);
    if (error) return res.status(500).json({ message: 'Bulk action failed', error: error.message });

    if (!isSuspending) {
      await Promise.all(ids.map(id => insertNotification(id, 'account', 'Your Account Has Been Restored',
        'Your VipRemota account has been reactivated. You now have full access.', { action: 'unsuspended' }).catch(() => {})));
    }
    res.json({ message: `${ids.length} user${ids.length !== 1 ? 's' : ''} ${isSuspending ? 'suspended' : 'unsuspended'}` });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// PUT /api/admin/influencers/:id/coupon
router.put('/influencers/:id/coupon', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { coupon_code } = req.body;
    if (!coupon_code) return res.status(400).json({ message: 'Coupon code required' });
    const code = coupon_code.toUpperCase().trim();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return res.status(400).json({ message: 'Code must be 3-20 letters/numbers only' });
    const { data: existing } = await supabase.from('influencer_profiles').select('id').eq('coupon_code', code).neq('id', id).single();
    if (existing) return res.status(400).json({ message: `Code ${code} is already taken` });
    const { error } = await supabase.from('influencer_profiles').update({ coupon_code: code, updated_at: new Date() }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error saving coupon', error: error.message });
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id').eq('id', id).single();
    if (inf?.user_id) {
      await insertNotification(inf.user_id, 'coupon', `Your Coupon Code: ${code}`,
        `Your coupon code ${code} is now active. Share it with your audience!`, { coupon_code: code });
    }
    res.json({ message: 'Coupon saved', coupon_code: code });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// POST /api/admin/influencers/:id/bonus
router.post('/influencers/:id/bonus', adminProtect, requirePermission('influencers'), async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, note } = req.body;
    if (!amount || Number(amount) <= 0) return res.status(400).json({ message: 'Valid amount required' });
    const bonusAmount = Number(amount);
    const { data: inf } = await supabase.from('influencer_profiles').select('user_id, available_balance, total_earnings').eq('id', id).single();
    if (!inf) return res.status(404).json({ message: 'Influencer not found' });
    const newBalance = Number(inf.available_balance || 0) + bonusAmount;
    const newEarnings = Number(inf.total_earnings || 0) + bonusAmount;
    const { error } = await supabase.from('influencer_profiles').update({ available_balance: newBalance, total_earnings: newEarnings, updated_at: new Date() }).eq('id', id);
    if (error) return res.status(500).json({ message: 'Error adding bonus', error: error.message });
    if (inf.user_id) {
      await insertNotification(inf.user_id, 'bonus', `Admin Bonus: ${bonusAmount.toLocaleString('en-NG')} Naira`,
        note || `Bonus added to your account. New balance: ${newBalance.toLocaleString('en-NG')} Naira.`,
        { amount: bonusAmount, new_balance: newBalance });
    }
    res.json({ message: 'Bonus added', new_balance: newBalance });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// POST /api/admin/send-bulk-message
router.post('/send-bulk-message', adminProtect, requirePermission('messaging'), async (req, res) => {
  try {
    const { segment, title, message } = req.body;
    if (!segment || !title || !message) return res.status(400).json({ message: 'segment, title and message required' });
    let userIds = [];
    if (segment === 'influencers') {
      const { data } = await supabase.from('influencer_profiles').select('user_id').eq('status', 'active');
      userIds = (data || []).map(r => r.user_id).filter(Boolean);
    } else {
      let query = supabase.from('users').select('id, subscription_plan');
      if (segment === 'active') query = query.in('subscription_plan', ['basic','pro','elite']);
      else if (segment === 'trial') query = query.eq('subscription_plan', 'trial');
      else if (segment === 'expired') query = query.eq('subscription_plan', 'expired');
      const { data } = await query;
      userIds = (data || []).map(r => r.id).filter(Boolean);
    }
    if (userIds.length === 0) return res.json({ message: 'No users in segment', recipients_count: 0 });
    const now = new Date();

    // Fetch names up front so BOTH the in-app notification and the email
    // can open with "Hi {FirstName}," automatically - the admin pastes just
    // the message body, no greeting needed, per explicit request. First
    // name only (not the full name) since that's what actually reads as
    // personal in a greeting.
    const { data: recipients } = await supabase.from('users').select('id, email, name, notif_email_alerts').in('id', userIds);
    const nameById = Object.fromEntries((recipients || []).map(u => [u.id, u.name]));
    const getFirstName = (fullName) => (fullName || '').trim().split(/\s+/)[0] || 'there';
    const personalize = (userId) => `Hi ${getFirstName(nameById[userId])},\n\n${message}`;

    const batchSize = 100;
    let total = 0;
    for (let i = 0; i < userIds.length; i += batchSize) {
      const batch = userIds.slice(i, i + batchSize).map(userId => ({
        user_id: userId, type: 'admin_broadcast', title, message: personalize(userId), is_read: false,
        metadata: JSON.stringify({ segment, sent_at: now }), created_at: now,
      }));
      const { error } = await supabase.from('notifications').insert(batch);
      if (!error) total += batch.length;
    }

    // Email every opted-in recipient too, in small concurrent chunks so we
    // don't hammer the Resend API on a large segment. Failures here don't
    // block the response, the in-app notification is already the source of truth.
    let emailsSent = 0;
    const emailChunkSize = 20;
    const recipientList = (recipients || []).filter(u => u.email && u.notif_email_alerts !== false);
    const bulkLogoUrl = await getEmailLogoUrl();
    for (let i = 0; i < recipientList.length; i += emailChunkSize) {
      const chunk = recipientList.slice(i, i + emailChunkSize);
      const results = await Promise.all(chunk.map(u => sendEmail({
        to: u.email,
        subject: title,
        html: wrapEmail({
          heading: title,
          body: `<p>Hi ${getFirstName(u.name)},</p><p>${message.replace(/\n/g, '<br/>')}</p>`,
          ctaText: 'Open VipRemota',
          ctaUrl: process.env.FRONTEND_URL || 'https://vipremota.com/dashboard',
          logoUrl: bulkLogoUrl,
        }),
      })));
      emailsSent += results.filter(r => r.sent).length;
    }

    let histRow = null;
    try {
      ({ data: histRow } = await supabase.from('site_settings').select('value').eq('key', 'message_history_json').single());
    } catch (e) { /* no history row yet */ }
    let history = [];
    try { history = JSON.parse(histRow?.value || '[]'); } catch(e) {}
    history.unshift({ id: Date.now(), segment, title, message, recipients_count: total, emails_sent: emailsSent, created_at: now });
    if (history.length > 100) history = history.slice(0, 100);
    await supabase.from('site_settings').upsert({ key: 'message_history_json', value: JSON.stringify(history), updated_at: now }, { onConflict: 'key' });
    res.json({ message: `Sent to ${total} users (${emailsSent} emails delivered)`, recipients_count: total, emails_sent: emailsSent });
  } catch (err) { res.status(500).json({ message: 'Server error sending bulk message' }); }
});

// GET /api/admin/message-history
router.get('/message-history', adminProtect, requirePermission('messaging'), async (req, res) => {
  try {
    const { data } = await supabase.from('site_settings').select('value').eq('key', 'message_history_json').single();
    let messages = [];
    try { messages = JSON.parse(data?.value || '[]'); } catch(e) {}
    res.json({ message: 'History retrieved', messages });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});

// ── Marketing content prompt builder — VipRemota's own brand voice, distinct
// from the user-facing Content Calendar (which writes as the individual
// subscriber, not as VipRemota). Admin-only. This used to call Groq/Gemini
// directly and bill the site's own API keys for every post - since this is
// VipRemota's own marketing (one admin, occasional use), not a paid user
// feature, it now instead builds a single copy-paste prompt the admin runs
// in Gemini's own free consumer chat app (which can both write the posts
// AND generate the accompanying images natively in the same conversation),
// at zero cost to the site's billed API keys. The admin pastes the
// resulting JSON back in via /marketing-content/import to keep the same
// history/browse UI this always had - only the generation step moved off
// the metered API.
const MARKETING_CONTENT_TYPES = ['Pain Point', 'Scam Warning', 'Success Positioning', 'Job-Seeking Tips', 'Interview Preparation', 'Application Strategy', 'Myth-Busting', 'Motivation'];

const loadMarketingPostHistory = async () => {
  let row = null;
  try {
    ({ data: row } = await supabase.from('site_settings').select('value').eq('key', 'linkedin_marketing_posts_json').single());
  } catch (e) { /* no history row yet */ }
  try { return JSON.parse(row?.value || '[]'); } catch (e) { return []; }
};

// Safety net on top of the HASHTAG RULE given to the AI — guarantees
// #vipremota is present even if a generation forgets it, rather than
// trusting the prompt alone.
const ensureBrandHashtags = (text) => {
  if (!text) return text;
  if (/#vipremota\b/i.test(text)) return text;
  return `${text.trimEnd()}\n\n#vipremota`;
};

// GET /api/admin/marketing-content/prompt-template?days=N — builds the
// copy-paste prompt for Gemini's own free chat app. No AI call happens
// here at all, this just assembles text server-side (so the well-tuned
// rules below live in exactly one place) and reads recent history purely
// to tell Gemini which content types to avoid repeating.
router.get('/marketing-content/prompt-template', adminProtect, requirePermission('marketing-content'), async (req, res) => {
  try {
    const days = Math.min(31, Math.max(1, parseInt(req.query.days, 10) || 10));
    const month = (req.query.month || '').toString().trim().slice(0, 40);
    const history = await loadMarketingPostHistory();
    const recentTypes = history.slice(0, 5).map(p => p.content_type).filter(Boolean);

    const prompt = `You are writing social and content-marketing posts FOR the VipRemota company account, Africa's verified remote job platform built specifically for Nigerians. VipRemota is a SaaS company posting as itself, not an individual influencer or job seeker posting about their own life. Your job is to write content that genuinely helps young Nigerians with their job search, feels 100% human and professional (never corporate-robotic, never desperate, never like an ad), and makes the reader curious enough to look up VipRemota on their own. The goal is content strong enough to spread on its own, the kind people screenshot, save, and send to a friend, not content that only reaches people who already follow the page.

I need a ${days}-day content calendar${month ? ` for ${month}` : ''}: ${days} distinct posts, one per day, each a different core idea, published across EIGHT platforms at once (LinkedIn, X/Twitter, Instagram, Threads, Medium, Quora, Reddit, Substack).${month ? ` If anything naturally references timing (a season, a holiday, a time of year), keep it consistent with ${month} - don't force it into every post, only where it fits naturally.` : ''}

NIGERIA-FIRST RULE (non-negotiable, applies to every single platform version below, even the ones whose usual audience skews international like Medium, Quora and Reddit):
- Nigerians are the primary, first audience, always, on every platform. Never write generic "African" or "global remote worker" content that just happens to be postable in Nigeria. Write FOR a Nigerian reading it first.
- Weave in real, specific Nigerian context wherever it fits naturally: WAT timezone and US/EU overlap hours, Naira versus USD/foreign currency, the "japa" conversation, NYSC and fresh graduate job hunting, Lagos/Abuja/Port Harcourt job market realities, Nigerian university experience, local scam patterns (fake recruiter DMs on WhatsApp/Telegram, fake "registration fee" job offers).
- Other Africans and diaspora Nigerians reading the same post should still feel it applies to them too, but Nigeria is always the lead, never an afterthought or a footnote.

CONTENT TYPES (rotate through all of these across the ${days} days, don't repeat the same type on consecutive days, spread them out evenly):
1. Pain Point Post - speak to a specific struggle Nigerians face getting remote jobs
2. Scam Warning Post - expose a common remote job scam pattern with a VipRemota CTA
3. Success Positioning Post - paint a picture of what life looks like after landing a remote job
4. Job-Seeking Tips Post - a real, specific technique for finding legitimate remote roles (where to look, how to filter noise, how to stand out in a crowded pool)
5. Interview Preparation Post - concrete advice for winning a remote interview (how to prepare, common questions, red flags to watch for in the interviewer too)
6. Application Strategy Post - the best way to actually apply: tailoring a CV/cover letter, what gets an application binned in 6 seconds, how to follow up
7. Myth-Busting Post - destroy a common false belief about remote work for Africans
8. Motivation Post - raw, emotional, relatable encouragement
${recentTypes.length ? `\nThe last posts already published were: ${recentTypes.join(', ')}. Don't open day 1 with the same type as whichever of these was most recent.` : ''}

VOICE RULE (critical, this is a company account, never break it, on every platform including Reddit and Quora):
- This is VipRemota the company talking, never an individual person narrating their own life. NEVER write in first person about something that happened TO the writer personally.
- BANNED phrasing: "I almost lost 200k", "I applied for a job and", "I got scammed when", "my interview last week", or any sentence that claims a personal job-seeking experience belongs to the account itself.
- Speak as "we" (VipRemota, the team) advising, observing, and protecting the community, e.g. "we see this constantly", "our team reviews thousands of listings a week", "here's what we always tell job seekers".
- When a post uses a story or anecdote, it must always be framed as something VipRemota witnessed, was told, or sees repeated in the community, never as the account's own personal experience. Use framings like: "One of our users told us she almost lost 200k to...", "We've seen this exact message reported by three different job seekers this month", "Someone in a Nigerian job seeker group shared that...". The story belongs to someone VipRemota is protecting, not to VipRemota itself.

CURIOSITY RULE (the actual promotion mechanic on the social platforms, treat it as important as the writing rules):
- Never explain what VipRemota does or list its features. That kills curiosity instead of creating it.
- Every post should end in a way that makes the reader think "wait, what is this VipRemota thing, I need to look it up", not a way that already answered that question for them.
- Tease a specific, concrete outcome or insider detail tied to VipRemota (a number, a result, a thing VipRemota does differently) rather than a generic "VipRemota can help you" line.
- Mention VipRemota exactly once, late in the piece, woven into the story or advice, never as a bolted-on plug at the end.

HOOK RULE (applies to every platform version, non-negotiable):
- The very first line must be a genuine hook that stops the scroll and makes the reader commit to reading the rest: a bold specific claim, a striking number or statistic, a direct provocative question, or a sharp contradiction to common belief.
- No throat-clearing before the hook. The first line IS the hook, not a warm-up to it.
- The piece must then read as one continuous pull from that hook through the body to the close, each line earning the next.

STRICT WRITING RULES (every platform, no exceptions, ever):
- Sound 100% human and professional, like a real company account run by people who genuinely care, not a corporate press release and never desperate or salesy.
- Never start with "In today's world" or "Are you tired of" or any cliche opener.
- NEVER use an em dash (the "—" character, U+2014) anywhere, on any platform, in any field, including titles. If you would naturally reach for an em dash, use a period, a comma, a colon, or a regular hyphen instead. This rule has zero exceptions.
- Keep the practical advice specific and real, never vague filler like "network more" or "stay positive" with nothing concrete behind it.

NO-AI-TELLS RULE (very important, this is what makes it look hand-typed, not generated):
- Do not scatter emoji through the body of any post as decoration or as bullet markers. No emoji used as list icons (no checkmarks, fire, rockets, arrows, or any icon standing in for a bullet point).
- If a list is needed, use a plain hyphen "-" at the start of the line, exactly what a real person types on a normal keyboard, never a special bullet character, arrow symbol, or emoji.
- LinkedIn, X, Threads, Medium, Quora, Reddit and Substack should have no emoji at all, or at most one used naturally the way a real person occasionally would. Instagram may use emoji a little more freely since that is normal there, but still never one per line and never as bullet markers.

FORMATTING RULE (applies inside every platform string, written as literal \\n characters in the JSON):
- Separate every paragraph with a blank line (\\n\\n), never a wall of unbroken text.
- If a piece includes a list of bullets (a hyphen list), put a blank line before the first bullet and after the last bullet, so it is visually separated from surrounding paragraphs.
- Where hashtags apply, always put a blank line (\\n\\n) before the hashtag line. Hashtags never sit jammed directly onto the last sentence.

PLATFORM-BY-PLATFORM RULES, each one written to genuinely fit how content actually spreads on that specific platform, not the same idea copy-pasted eight times:

1. LINKEDIN (linkedin_post): 150 to 250 words. Professional but warm, generous line breaks, short paragraphs (2 to 4 sentences) for mobile. LinkedIn rewards dwell time and comments, not just likes, so always end with a genuine question that invites a real answer, not a rhetorical one. At most 3 hashtags on their own final line (#vipremota plus up to 2 topic-specific searchable hashtags).

2. X / TWITTER (twitter_post): Under 280 characters total including hashtags. One sharp idea only, not a summary of the whole topic. X rewards a strong, quotable, sometimes mildly contrarian opinion stated with total confidence in the first sentence. At most 2 hashtags (#vipremota plus 1 topic-specific hashtag).

3. INSTAGRAM (instagram_post): Caption style, the first line is the hook since Instagram truncates captions. More casual and warm than LinkedIn, light natural emoji use, ends with the engagement question. Written to work well underneath a single bright, scroll-stopping image (the image_prompt below). At most 5 hashtags on their own final line (#vipremota plus up to 4 topic-specific hashtags).

4. THREADS (threads_post): Under 500 characters. Threads culture is conversational and low-polish compared to LinkedIn, almost no hashtags (0 to 1 at most, skip #vipremota here if it feels forced), reads like a genuine, slightly informal take someone would reply to, not a broadcast. End with something that invites a reply, not just a like.

5. MEDIUM (medium_title, medium_post, medium_tags): A genuine long-form article, 700 to 1100 words, built around the SAME core idea as the day's other posts but explored properly: real structure with 3 to 5 clearly separated sections (each section starts with a short, plain-text subheading line on its own, no markdown symbols), specific examples, a real walkthrough or step-by-step where relevant, and a strong closing thought, not a hard sales pitch. medium_title is a clear, honest, curiosity-driving headline (no clickbait exaggeration, no ALL CAPS). medium_tags is an array of up to 5 short topic tags in Medium's own style (e.g. "Remote Work", "Career Advice", "Nigeria", "Job Search"), not hashtags, no # symbol.

6. QUORA (quora_question, quora_post): quora_question is the exact real-sounding question this answers, phrased exactly how a Nigerian job seeker would actually type it into Quora's search bar (e.g. "How do I find a legit remote job as a Nigerian without getting scammed?"). quora_post is a direct, generous, genuinely expert-level answer to that exact question, 200 to 400 words, establishing credibility early, giving real specific steps, and mentioning VipRemota naturally once near the end as where this insight or tool comes from, never as a hard pitch. Quora rewards answers that would still be useful even if VipRemota were removed entirely.

7. REDDIT (reddit_subreddit, reddit_post): reddit_subreddit is the single most fitting real subreddit for this post's topic (e.g. r/Nigeria, r/careerguidance, r/remotework). reddit_post is written EXACTLY like a genuine, low-key community member sharing something useful, not a company post at all: no hook-and-CTA structure, no polished marketing rhythm, plain conversational language, VipRemota mentioned at most once and only if it adds real value, phrased almost as an aside rather than the point. Reddit is the most anti-marketing platform of the eight; err on the side of sounding like a helpful person, not a brand.

8. SUBSTACK (substack_title, substack_post): Written as one issue of a career-advice newsletter, 500 to 800 words. substack_title is the issue's subject-line-style title. substack_post opens with a short warm greeting-style line (like a real newsletter writer would), 2 to 4 sections building on the day's core idea, and closes with a brief sign-off and optionally one short "P.S." bonus tip, a classic newsletter device that boosts open rates on the next issue.

IMAGE PROMPT RULE:
- Describe a bright, vibrant, well-lit scene. Never a dark, moody, dim, or low-key image. Explicitly mention natural or bright studio lighting in the prompt.
- The image must contain absolutely no text, words, letters, numbers, or writing of any kind, no signage, no screens with visible text, no captions baked into the scene. Describe only the visual scene itself.
- Photorealistic or clean modern illustration style, professional enough for a company's own social media, never stock-photo generic.

REDDIT SAFETY NOTE (read before posting, this is not optional): every subreddit has its own self-promotion rules, and many ban or heavily restrict anything that looks like brand marketing, some require a minimum account history or specific flair. Always check the actual rules of reddit_subreddit before posting there, this content is a strong starting draft, not a guarantee that posting it as-is is allowed in that specific community.

STEP 1 - TEXT: Return a single JSON object with this exact shape (a "posts" array with exactly ${days} entries, one per day, in order):
{
  "posts": [
    {
      "day": 1,
      "content_type": "one of: ${MARKETING_CONTENT_TYPES.join(' / ')}",
      "linkedin_post": "the full LinkedIn version",
      "twitter_post": "the full X/Twitter version",
      "instagram_post": "the full Instagram version",
      "threads_post": "the full Threads version",
      "medium_title": "the Medium article headline",
      "medium_post": "the full long-form Medium article",
      "medium_tags": ["Remote Work", "Nigeria", "Career Advice"],
      "quora_question": "the exact question this answers",
      "quora_post": "the full Quora answer",
      "reddit_subreddit": "r/mostfittingsubreddit",
      "reddit_post": "the full Reddit post, low-key and conversational",
      "substack_title": "the newsletter issue title",
      "substack_post": "the full Substack issue",
      "image_prompt": "detailed image generation prompt for this specific post, following the IMAGE PROMPT RULE above",
      "hashtags": ["#tag1", "#tag2", "#tag3"]
    }
  ]
}
Wrap the JSON in a single \`\`\`json code block so it's easy for me to copy out separately from the images below. Given how much text this is per day across eight platforms, if you need to split the JSON across more than one reply to fit it all in, that is fine, just tell me clearly and continue the same "posts" array in your next message rather than starting over.

STEP 2 - IMAGES: After the JSON block, generate an actual image for EVERY one of the ${days} posts using your image generation, one at a time, each based on that post's own image_prompt field and following the IMAGE PROMPT RULE above. Before each image, put a clear label on its own line: "Image for Day X - <content_type>" so I can match every image back to its post. Go through all ${days} days in order, don't skip any.`;

    res.json({ prompt, days });
  } catch (err) {
    res.status(500).json({ message: 'Server error building prompt', error: err.message });
  }
});

// POST /api/admin/marketing-content/import — no AI call. Takes the JSON
// block the admin copied back out of Gemini's chat response (the "posts"
// array from the STEP 1 schema above) and saves it into the same history
// this page has always shown, so browsing/copying individual posts keeps
// working exactly like before. Images are NOT stored here (Gemini
// generates them inline in its own chat, not as a URL we can fetch) - the
// admin keeps/downloads those directly from the Gemini conversation.
router.post('/marketing-content/import', adminProtect, requirePermission('marketing-content'), async (req, res) => {
  try {
    const incoming = Array.isArray(req.body?.posts) ? req.body.posts : null;
    if (!incoming || !incoming.length) {
      return res.status(400).json({ message: 'Paste the "posts" array from Gemini\'s JSON response.' });
    }
    const month = (req.body?.month || '').toString().trim().slice(0, 40);

    const normalized = incoming.map((p, i) => ({
      id: Date.now() + i,
      day: Number.isFinite(Number(p.day)) ? Number(p.day) : (i + 1),
      month: month || null,
      content_type: MARKETING_CONTENT_TYPES.includes(p.content_type) ? p.content_type : (p.content_type || 'Unspecified'),
      platforms: {
        linkedin: ensureBrandHashtags(p.linkedin_post || ''),
        twitter: ensureBrandHashtags(p.twitter_post || ''),
        instagram: ensureBrandHashtags(p.instagram_post || ''),
        threads: p.threads_post || '',
        reddit: p.reddit_post || '',
        quora: p.quora_post || '',
        medium: p.medium_post || '',
        substack: p.substack_post || '',
      },
      // Fields specific to one platform, not shared across the "platforms"
      // tab set above - kept separate so the browse UI can show them where
      // they actually belong (Medium's title above its body, Quora's
      // question above its answer, Reddit's subreddit next to its post).
      medium_title: p.medium_title || '',
      medium_tags: Array.isArray(p.medium_tags) ? p.medium_tags.slice(0, 5) : [],
      quora_question: p.quora_question || '',
      reddit_subreddit: p.reddit_subreddit || '',
      substack_title: p.substack_title || '',
      image_prompt: p.image_prompt || '',
      image_url: null,
      image_provider: null,
      image_error: null,
      hashtags: [...new Set(['#vipremota', ...(Array.isArray(p.hashtags) ? p.hashtags : [])])].slice(0, 5),
      created_at: new Date(),
      created_by: req.admin.id,
    }));

    const history = await loadMarketingPostHistory();
    const updatedHistory = [...normalized, ...history].slice(0, 200);
    await supabase.from('site_settings').upsert(
      { key: 'linkedin_marketing_posts_json', value: JSON.stringify(updatedHistory), updated_at: new Date() },
      { onConflict: 'key' }
    );

    res.json({ message: `Saved ${normalized.length} post(s) to history`, imported: normalized.length });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Import failed. Please check the pasted JSON.' });
  }
});

// DELETE /api/admin/marketing-content/clear — wipes saved posts. Pass
// ?month=<label> to clear only that month's batch (matches the "month"
// tag set at import time); omit it to clear everything. Used to reset
// between monthly batches without piling up old drafts forever.
router.delete('/marketing-content/clear', adminProtect, requirePermission('marketing-content'), async (req, res) => {
  try {
    const month = (req.query.month || '').toString().trim();
    const history = await loadMarketingPostHistory();
    const remaining = month ? history.filter(p => p.month !== month) : [];
    const removed = history.length - remaining.length;

    await supabase.from('site_settings').upsert(
      { key: 'linkedin_marketing_posts_json', value: JSON.stringify(remaining), updated_at: new Date() },
      { onConflict: 'key' }
    );

    res.json({ message: month ? `Cleared ${removed} post(s) for ${month}` : `Cleared all ${removed} post(s)`, removed });
  } catch (err) {
    res.status(500).json({ message: err.message || 'Clear failed' });
  }
});

// GET /api/admin/marketing-content/history
router.get('/marketing-content/history', adminProtect, requirePermission('marketing-content'), async (req, res) => {
  try {
    const posts = await loadMarketingPostHistory();
    res.json({ posts });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
});


module.exports = router;