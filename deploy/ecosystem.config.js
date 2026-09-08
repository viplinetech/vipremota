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
      name: 'vipremota-next',
      cwd: path.join(__dirname, '..', 'frontend-next'),
      script: 'npm',
      args: 'start',
      env: { NODE_ENV: 'production' },
    },
    // CRA is not a process — it's a static build served directly by Nginx
    // from frontend/build (see deploy/nginx.conf). Rebuild + redeploy it
    // with `npm run build` whenever Tier 3 pages change.
  ],
};
