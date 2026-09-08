// pm2 process list for the VipRemota production box.
// Usage: pm2 start deploy/ecosystem.config.js
//
// `cwd` is resolved by PM2 relative to the directory you run `pm2 start`
// from, not relative to this file's own location - so a plain '../backend'
// only worked if you happened to invoke it from inside deploy/. The
// README has you run it from the repo root instead, so build the absolute
// path off __dirname (this file's real location) to make it work no
// matter where `pm2 start` is invoked from.
const path = require('path');
module.exports = {
  apps: [
    {
      name: 'vipremota-api',
      cwd: path.join(__dirname, '..', 'backend'),
      script: 'index.js',
      env: { NODE_ENV: 'production', PORT: 5000 },
    },
    {
      // Port 3013, not the Next.js default 3000 - this box also hosts an
      // unrelated site (viplinetech.com) whose own Nginx config proxies to
      // localhost:3000. That site's own app wasn't running, so Nginx
      // silently forwarded all of viplinetech.com's traffic to whatever
      // WAS listening on 3000 - this app - serving VipRemota's landing
      // page to viplinetech.com visitors. Confirmed live. A dedicated port
      // avoids this class of collision regardless of what else runs here.
      // frontend-next's own package.json hardcodes `next start -p 3000`
      // (kept that way for local dev, where it needs to match the CRA
      // dev-server split) - a plain PORT env var here gets silently
      // ignored by Next.js whenever an explicit -p flag is already
      // present, confirmed live (this app kept starting on 3000 despite
      // PORT:3013 below, until args passed `-- -p 3013` through npm to
      // override the hardcoded flag).
      name: 'vipremota-next',
      cwd: path.join(__dirname, '..', 'frontend-next'),
      script: 'npm',
      args: 'start -- -p 3013',
      env: { NODE_ENV: 'production', PORT: 3013 },
    },
    // CRA is not a process — it's a static build served directly by Nginx
    // from frontend/build (see deploy/nginx.conf). Rebuild + redeploy it
    // with `npm run build` whenever Tier 3 pages change.
  ],
};
