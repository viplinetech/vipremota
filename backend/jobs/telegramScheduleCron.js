// ─── VipRemota Telegram Scheduled-Post Cron ──────────────────────────────
// Checks every 5 minutes for any job whose admin-picked Telegram post time
// has arrived and posts it. Unlike the twice-daily link-check cron, this
// needs to run frequently since an admin can schedule a post for any
// arbitrary minute, not a fixed daily time.
// ─────────────────────────────────────────────────────────────────────────

const { runTelegramPostCron } = require('./telegramPostCron');

let isRunning = false;

const checkAndRun = async () => {
  if (isRunning) return;
  isRunning = true;
  try {
    await runTelegramPostCron();
  } catch (e) {
    console.error('Telegram schedule cron error:', e.message);
  } finally {
    isRunning = false;
  }
};

const startTelegramScheduleCron = () => {
  console.log('📨 Telegram scheduled-post cron started (checks every 5 minutes)');
  setInterval(checkAndRun, 5 * 60 * 1000);
};

module.exports = { startTelegramScheduleCron };
