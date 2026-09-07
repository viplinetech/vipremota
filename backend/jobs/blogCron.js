// blogCron.js
// Self-rolled cron, same style as jobCron.js/alertCron.js: checks every
// minute, fires once when the clock hits the target time. Frequency
// ("daily" or "weekly") and auto-publish are both admin-controlled via
// site_settings, read fresh on every check so a setting change takes effect
// on the very next run without a server restart.

const supabase = require('../config/db');
const { generateBlogPost } = require('../controllers/blogController');

const publishGeneratedPost = async () => {
  const { data: setting } = await supabase.from('site_settings').select('value').eq('key', 'blog_auto_publish').single();
  const autoPublish = setting?.value !== 'false';

  const post = await generateBlogPost();
  const { data: saved, error } = await supabase.from('blog_posts').insert({
    ...post,
    status: autoPublish ? 'published' : 'draft',
    published_at: autoPublish ? new Date() : null,
  }).select().single();
  if (error) throw error;
  console.log(`   ✅ Blog post ${autoPublish ? 'published' : 'saved as draft'}: "${post.title}"`);
  return saved;
};

let lastRunKey = null;
let running = false;

const checkAndRun = async () => {
  if (running) return;
  try {
    const { data: freqSetting } = await supabase.from('site_settings').select('value').eq('key', 'blog_frequency').single();
    const frequency = freqSetting?.value || 'off'; // 'off' | 'daily' | 'weekly'
    if (frequency === 'off') return;

    const now = new Date();
    const hour = now.getUTCHours();
    const minute = now.getUTCMinutes();
    const dayKey = now.toDateString();

    // 8:00 AM WAT (7:00 UTC), daily every day, weekly only on Monday.
    const isTargetTime = hour === 7 && minute === 0;
    const isTargetDay = frequency === 'daily' || (frequency === 'weekly' && now.getUTCDay() === 1);

    if (isTargetTime && isTargetDay && lastRunKey !== dayKey) {
      lastRunKey = dayKey;
      running = true;
      console.log('\n📝 Generating scheduled blog post...');
      try { await publishGeneratedPost(); } catch (e) { console.error('Blog cron error:', e.message); }
      running = false;
    }
  } catch (e) {
    console.error('Blog cron check error:', e.message);
  }
};

const startBlogCron = () => {
  console.log('📝 Blog generation cron scheduler started (frequency set in Admin → Settings → Blog)');
  setInterval(checkAndRun, 60 * 1000);
};

module.exports = { startBlogCron, publishGeneratedPost };
