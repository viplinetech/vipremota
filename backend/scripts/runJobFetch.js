// One-off local runner for the full job-fetch cycle - same function the
// cron and the admin "run-job-fetch" route both call, just invoked directly
// from the backend without going through HTTP/admin auth.
//
// Usage:  node scripts/runJobFetch.js   (run from the backend/ directory)
require('dotenv').config();
const { runJobFetch } = require('../jobs/index');

(async () => {
  console.log('🚀 Running full job-fetch cycle...\n');
  try {
    const stats = await runJobFetch();
    console.log('\n✅ Done. Summary:');
    console.log(JSON.stringify(stats, null, 2));
  } catch (e) {
    console.error('❌ Job fetch failed:', e.message);
    process.exitCode = 1;
  }
  process.exit();
})();
