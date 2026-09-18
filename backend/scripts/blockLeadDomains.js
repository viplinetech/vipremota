// One-off runner: adds domains to the cross-source lead blocklist
// (site_settings key blocked_lead_domains_json) immediately, the same
// mechanism a dismiss triggers automatically - see
// jobs/shared/leadDomainBlocklist.js.
//
// Usage: node scripts/blockLeadDomains.js domain1.com domain2.com ...
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { blockDomainFromUrl } = require('../jobs/shared/leadDomainBlocklist');

(async () => {
  const domains = process.argv.slice(2);
  if (domains.length === 0) {
    console.log('Usage: node scripts/blockLeadDomains.js domain1.com domain2.com ...');
    process.exit(1);
  }
  for (const domain of domains) {
    const result = await blockDomainFromUrl(domain, { reason: 'Blocked via admin request', blockedBy: 'admin (manual script)' });
    console.log(domain, '→', result);
  }
  process.exit();
})();
