// ─── VipRemota Job Alert & Weekly Digest Cron ────────────────────────────────
// Same self-rolled, no-dependency cron style as jobCron.js: checks every
// minute, fires once when the clock hits a target time.
//
//   Daily Job Alerts   — 7:00 AM WAT (6:00 UTC) — users with notif_job_alerts
//                         on and alert_frequency 'daily' or 'instant', emailed
//                         any job matching their profile posted in the last 24h.
//   Weekly Digest      — Monday 8:00 AM WAT (7:00 UTC Monday) — users with
//                         notif_weekly_digest on, emailed their top matches
//                         from the past 7 days.
//
// "Instant" alerts are batched into the same daily run rather than firing
// per job posted — true per-post instant delivery would need to hook into
// the fetch pipeline itself; this is the honest v1.
// ─────────────────────────────────────────────────────────────────────────────

const supabase = require('../config/db');
const { matchJobsForUser } = require('../controllers/jobsController');
const { sendEmail } = require('../utils/sendEmail');
const { wrapEmail, getEmailLogoUrl } = require('../utils/emailTemplates');

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://vipremota.com';

const jobRow = (job) => `
  <tr>
    <td style="padding:14px 0;border-bottom:1px solid #E2E8F0;">
      <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:#0F172A;">${job.title}</p>
      <p style="margin:0;font-size:13px;color:#64748B;">${job.company || ''}${job.location ? ' · ' + job.location : ''}${job.employment_type ? ' · ' + job.employment_type : ''}</p>
    </td>
  </tr>`;

const buildJobsEmail = ({ name, jobs, heading, intro, logoUrl }) => wrapEmail({
  heading,
  body: `
    <p>Hi ${name || 'there'},</p>
    <p>${intro}</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;">
      ${jobs.map(jobRow).join('')}
    </table>
  `,
  ctaText: 'See All Matches',
  ctaUrl: `${FRONTEND_URL}/dashboard/jobs`,
  footerNote: 'You can turn this off anytime in Dashboard → Settings → Notifications.',
  logoUrl,
});

// ── Daily Job Alerts ──────────────────────────────────────────────────────────
const runDailyJobAlerts = async () => {
  console.log('\n📬 Running daily job alerts...');
  // notif_job_alerts gates whether this user wants job alerts AT ALL (also
  // drives the in-app bell); notif_email_alerts is the separate "send them
  // by email specifically" toggle shown in Settings - both must be on,
  // since email is the only channel this cron actually sends through.
  // Missed before: this used to only check notif_job_alerts, so turning
  // off "Email Alerts" in Settings while leaving "In-app Alerts" on had no
  // effect on these emails at all.
  const { data: users } = await supabase
    .from('users')
    .select('id, email, name, alert_frequency')
    .eq('notif_job_alerts', true)
    .eq('notif_email_alerts', true)
    .in('alert_frequency', ['daily', 'instant']);

  if (!users?.length) { console.log('   No users opted into job alerts.'); return; }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const logoUrl = await getEmailLogoUrl();
  let sent = 0;

  for (const user of users) {
    if (!user.email) continue;
    try {
      const jobs = await matchJobsForUser(user.id, { sincePostedDate: since, limit: 8 });
      if (!jobs.length) continue;

      const result = await sendEmail({
        to: user.email,
        subject: `${jobs.length} new job${jobs.length > 1 ? 's' : ''} matching your profile`,
        html: buildJobsEmail({
          name: user.name,
          jobs,
          heading: `${jobs.length} New Match${jobs.length > 1 ? 'es' : ''} Today`,
          intro: 'Here are the newest jobs matching your profile, posted in the last 24 hours.',
          logoUrl,
        }),
      });
      if (result.sent) sent++;
    } catch (e) {
      console.error(`   ⚠️ Job alert failed for user ${user.id}:`, e.message);
    }
  }
  console.log(`   ✅ Sent ${sent} job alert email(s).`);
};

// ── Weekly Digest ─────────────────────────────────────────────────────────────
const runWeeklyDigest = async () => {
  console.log('\n📰 Running weekly digest...');
  const { data: users } = await supabase
    .from('users')
    .select('id, email, name')
    .eq('notif_weekly_digest', true);

  if (!users?.length) { console.log('   No users opted into the weekly digest.'); return; }

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const logoUrl = await getEmailLogoUrl();
  let sent = 0;

  for (const user of users) {
    if (!user.email) continue;
    try {
      const jobs = await matchJobsForUser(user.id, { sincePostedDate: since, limit: 10 });
      if (!jobs.length) continue;

      const result = await sendEmail({
        to: user.email,
        subject: `Your weekly VipRemota digest: ${jobs.length} top matches`,
        html: buildJobsEmail({
          name: user.name,
          jobs,
          heading: 'Your Weekly Digest',
          intro: `A curated look at the best jobs matching your profile from the past week.`,
          logoUrl,
        }),
      });
      if (result.sent) sent++;
    } catch (e) {
      console.error(`   ⚠️ Weekly digest failed for user ${user.id}:`, e.message);
    }
  }
  console.log(`   ✅ Sent ${sent} weekly digest email(s).`);
};

// ── Scheduler ──────────────────────────────────────────────────────────────────
let lastDailyRunKey = null;
let lastWeeklyRunKey = null;
let running = false;

const checkAndRun = async () => {
  if (running) return;
  const now = new Date();
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const dayKey = now.toDateString();

  const isDailyTime = hour === 6 && minute === 0;
  const isWeeklyTime = now.getUTCDay() === 1 && hour === 7 && minute === 0; // Monday

  if (isDailyTime && lastDailyRunKey !== dayKey) {
    lastDailyRunKey = dayKey;
    running = true;
    try { await runDailyJobAlerts(); } catch (e) { console.error('Daily alert cron error:', e.message); }
    running = false;
  }

  if (isWeeklyTime && lastWeeklyRunKey !== dayKey) {
    lastWeeklyRunKey = dayKey;
    running = true;
    try { await runWeeklyDigest(); } catch (e) { console.error('Weekly digest cron error:', e.message); }
    running = false;
  }
};

const startAlertCron = () => {
  console.log('📬 Job alert & digest cron scheduler started');
  console.log('   Daily alerts: 7:00 AM WAT · Weekly digest: Monday 8:00 AM WAT');
  setInterval(checkAndRun, 60 * 1000);
};

module.exports = { startAlertCron, runDailyJobAlerts, runWeeklyDigest };
