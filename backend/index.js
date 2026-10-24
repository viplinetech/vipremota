require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const app        = express();
const PORT       = process.env.PORT || 5000;

// Every JWT sign/verify call across the codebase relies on this being set -
// a hardcoded fallback here would mean anyone reading the source could forge
// valid admin tokens. Fail loudly at boot instead of silently falling back.
if (!process.env.JWT_SECRET) {
  console.error('FATAL: JWT_SECRET is not set. Refusing to start.');
  process.exit(1);
}

// Needed for accurate client IPs behind any reverse proxy/load balancer
// (Render, Railway, Heroku, etc.) — without this, express-rate-limit would
// see the proxy's IP for every request and rate-limit all visitors as one.
app.set('trust proxy', 1);

// ── Middleware ────────────────────────────────────────────────────────────────
// FRONTEND_URL can be a comma-separated list — needed while both the CRA
// app (3000) and the Next.js migration (3001) run side by side in dev.
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000,http://localhost:3001')
  .split(',').map(o => o.trim());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(require('./middleware/maintenanceGate'));

// ── Routes ────────────────────────────────────────────────────────────────────
const settingsRoutes = require('./routes/settingsRoutes');
const batchImportRoute = require('./routes/batchImportRoute');

app.use('/api/auth',          require('./routes/authRoutes'));
app.use('/api/profile',       require('./routes/profileRoutes'));
app.use('/api/jobs',          require('./routes/jobRoutes'));
app.use('/api/cv',            require('./routes/cvRoutes'));
app.use('/api/linkedin',      require('./routes/linkedinRoutes'));
app.use('/api/upwork',        require('./routes/upworkRoutes'));
app.use('/api/content-calendar', require('./routes/contentCalendarRoutes'));
app.use('/api/interview-prep', require('./routes/interviewPrepRoutes'));
app.use('/api/payment',       require('./routes/paymentRoutes'));
app.use('/api/applications',  require('./routes/applicationRoutes'));
app.use('/api/scam',          require('./routes/scamRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/push',          require('./routes/pushRoutes'));
app.use('/api',                require('./routes/manifestRoute'));
app.use('/api/referrals',     require('./routes/referralRoutes'));
app.use('/api/admin',         require('./routes/adminRoutes'));
app.use('/api/influencer',    require('./routes/influencerRoutes'));
app.use('/api/coupon',        require('./routes/influencerRoutes'));
app.use('/api/admin/batch-import', batchImportRoute);
app.use('/api/settings',      settingsRoutes);
app.use('/api/testimonials',  require('./routes/testimonialRoutes'));
app.use('/api/track',         require('./routes/trackingRoutes'));
app.use('/api/faq',           require('./routes/faqRoutes'));
app.use('/api/blog',          require('./routes/blogRoutes'));

// Public, no-auth job feed for external automation (e.g. Make.com) - NOT
// mounted at /api/jobs, which already exists and powers the live site's own
// job browser. See routes/publicFeedRoutes.js for why application_url is
// VipRemota's own share link rather than the real external apply link.
const { publicJobsRouter, feedRouter } = require('./routes/publicFeedRoutes');
app.use('/api/public',        publicJobsRouter);
app.use('/feed',              feedRouter);

// ── Admin: Manual job fetch trigger ──────────────────────────────────────────
// This used to import the old, pre-refactor jobFetcher.js (a completely
// separate, stale pipeline that never got any of the sources added since -
// Greenhouse, Ashby, Breezy, EU Remote Jobs, the dismiss-blocklist, none of
// it) and still fetched from Himalayas, which was otherwise removed. The
// scheduled cron (jobCron.js) already pointed at this same orchestrator;
// this manual trigger had just been missed in that same refactor.
const { runJobFetch } = require('./jobs/index');
const { adminProtect } = require('./middleware/adminAuth');

app.post('/api/admin/fetch-jobs', adminProtect, async (req, res) => {
  res.json({ message: 'Job fetch started. Check server logs for progress.' });
  // Run in background
  runJobFetch().catch(e => console.error('Manual fetch error:', e.message));
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    message: 'VipRemota API is running',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
  });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ message: `Route ${req.method} ${req.path} not found` });
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('Server error:', err.message);
  res.status(500).json({ message: 'Internal server error', error: err.message });
});

// ── Start server ──────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n📦 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🚀 VipRemota API running on http://localhost:${PORT}`);
  console.log(`📡 Frontend URL: ${process.env.FRONTEND_URL || 'http://localhost:3000'}`);
  console.log(`🗄️  Supabase: ${process.env.SUPABASE_URL ? 'Connected' : '⚠️  Missing SUPABASE_URL'}`);

  // ── Start job cron scheduler ─────────────────────────────────────────────
  // Only start cron in production or when ENABLE_CRON=true
if (process.env.NODE_ENV === 'production' || process.env.ENABLE_CRON === 'true') {
  const { startCron } = require('./jobs/jobCron');
  startCron();
  console.log('✅ Job cron started');

  const { startAlertCron } = require('./jobs/alertCron');
  startAlertCron();
  console.log('✅ Job alert & digest cron started');

  const { startBlogCron } = require('./jobs/blogCron');
  startBlogCron();
  console.log('✅ Blog generation cron started');

  const { startLinkCheckCron } = require('./jobs/linkCheckCron');
  startLinkCheckCron();
  console.log('✅ Job link-check cron started');

  const { startTelegramScheduleCron } = require('./jobs/telegramScheduleCron');
  startTelegramScheduleCron();
  console.log('✅ Telegram scheduled-post cron started');
} else {
  console.log('⏸️  Job cron disabled (set ENABLE_CRON=true to enable)');
}
});