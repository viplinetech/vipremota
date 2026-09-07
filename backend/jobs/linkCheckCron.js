// ─── VipRemota Job Link Check Cron ────────────────────────────────────────
// Runs the dead-link checker twice daily, offset from the job-fetch cron
// (5:00/17:00 UTC) and alert cron (6:00 UTC) so they never overlap.
//   9:00 UTC  = 10AM WAT
//   21:00 UTC = 10PM WAT
// Same self-rolled minute-poll pattern as jobCron.js/alertCron.js/blogCron.js
// - no external cron dependency in this codebase.
// ─────────────────────────────────────────────────────────────────────────

const { checkJobLinks } = require('./shared/linkChecker');

const SCHEDULES = [
  { hour: 9,  minute: 0, label: '10:00 AM WAT' },
  { hour: 21, minute: 0, label: '10:00 PM WAT' },
];

let lastRunDate = null;
let isRunning   = false;

const checkAndRun = async () => {
  if (isRunning) return;

  const now    = new Date();
  const hour   = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const today  = now.toDateString() + '-' + hour;

  const shouldRun = SCHEDULES.some(s => s.hour === hour && s.minute === minute);
  if (!shouldRun || lastRunDate === today) return;

  lastRunDate = today;
  isRunning   = true;

  const schedule = SCHEDULES.find(s => s.hour === hour);
  console.log(`\n🔗 Link check cron triggered at ${schedule?.label || 'scheduled time'}`);

  try {
    await checkJobLinks();
  } catch (e) {
    console.error('Link check cron error:', e.message);
  } finally {
    isRunning = false;
  }
};

const startLinkCheckCron = () => {
  console.log('🔗 Job link-check cron scheduler started');
  console.log('   Runs at: 10:00 AM WAT and 10:00 PM WAT daily');
  setInterval(checkAndRun, 60 * 1000);
};

module.exports = { startLinkCheckCron };
