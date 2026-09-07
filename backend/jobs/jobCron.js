// ─── VipRemota Job Cron Scheduler ────────────────────────────────────────────
// Runs the job fetcher twice daily at 6AM and 6PM WAT (UTC+1)
// WAT = UTC+1, so:
//   6AM WAT = 5AM UTC
//   6PM WAT = 5PM UTC
// ─────────────────────────────────────────────────────────────────────────────

// ✅ CHANGED: now points to index.js (orchestrator) instead of jobFetcher.js
const { runJobFetch } = require('./index');

// Simple cron implementation without external dependencies
// Checks every minute if it's time to run
const SCHEDULES = [
  { hour: 5,  minute: 0, label: '6:00 AM WAT' },  // 5AM UTC = 6AM WAT
  { hour: 17, minute: 0, label: '6:00 PM WAT' },  // 5PM UTC = 6PM WAT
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
  console.log(`\n⏰ Cron triggered at ${schedule?.label || 'scheduled time'}`);

  try {
    await runJobFetch();
  } catch (e) {
    console.error('Cron job error:', e.message);
  } finally {
    isRunning = false;
  }
};

const startCron = () => {
  console.log('⏰ Job cron scheduler started');
  console.log('   Runs at: 6:00 AM WAT and 6:00 PM WAT daily');

  // Check every minute
  setInterval(checkAndRun, 60 * 1000);

  // Run once on startup after 10 seconds (so server is fully ready)
  // Comment this out if you don't want a fetch on every restart
  setTimeout(async () => {
    console.log('\n🚀 Running initial job fetch on server start...');
    if (!isRunning) {
      isRunning = true;
      try {
        await runJobFetch();
      } catch (e) {
        console.error('Initial fetch error:', e.message);
      } finally {
        isRunning = false;
      }
    }
  }, 10000);
};

module.exports = { startCron, runJobFetch };