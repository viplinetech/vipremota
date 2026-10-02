'use strict';

// Posts any job whose scheduled Telegram post time has arrived. Runs on a
// short interval (see index.js) since posts are often scheduled for a
// specific minute - checking every 5 minutes keeps actual posting time
// close enough to what the admin picked without hammering the DB.

const supabase = require('../config/db');
const { generateSocialPosts, assemblePostText } = require('../utils/jobSocialPost');
const { postToTelegramChannel } = require('../utils/telegram');

const runTelegramPostCron = async () => {
  const { data: due, error } = await supabase
    .from('jobs')
    .select('id, title, description, company, category, country')
    .eq('telegram_status', 'scheduled')
    .lte('telegram_scheduled_at', new Date().toISOString());

  if (error) { console.error('⚠️  Telegram post cron: could not load due jobs:', error.message); return { posted: 0, failed: 0 }; }
  if (!due?.length) return { posted: 0, failed: 0 };

  console.log(`📨 Telegram post cron: ${due.length} job(s) due`);
  let posted = 0, failed = 0;

  for (const job of due) {
    try {
      const posts = await generateSocialPosts(job);
      const shareUrl = `${process.env.SITE_URL || 'https://vipremota.com'}/jobs/share/${job.id}`;
      const text = assemblePostText(posts.linkedin, shareUrl, 'linkedin');
      await postToTelegramChannel(text);
      await supabase.from('jobs').update({
        telegram_status: 'posted', telegram_posted_at: new Date().toISOString(), telegram_error: null,
      }).eq('id', job.id);
      posted++;
      console.log(`  ✅ Posted to Telegram: "${job.title}"`);
    } catch (e) {
      failed++;
      console.error(`  ❌ Failed to post "${job.title}" to Telegram:`, e.message);
      await supabase.from('jobs').update({ telegram_status: 'failed', telegram_error: e.message }).eq('id', job.id);
    }
    // Small delay so a batch of due posts doesn't all hit Telegram/Groq at once
    await new Promise(r => setTimeout(r, 2000));
  }

  console.log(`📨 Telegram post cron: ${posted} posted, ${failed} failed`);
  return { posted, failed };
};

module.exports = { runTelegramPostCron };
