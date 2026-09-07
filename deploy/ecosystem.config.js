// pm2 process list for the VipRemota production box.
// Usage: pm2 start deploy/ecosystem.config.js
module.exports = {
  apps: [
    {
      name: 'vipremota-api',
      cwd: '../backend',
      script: 'index.js',
      env: { NODE_ENV: 'production', PORT: 5000 },
    },
    {
      name: 'vipremota-next',
      cwd: '../frontend-next',
      script: 'npm',
      args: 'start',
      env: { NODE_ENV: 'production' },
    },
    // CRA is not a process — it's a static build served directly by Nginx
    // from frontend/build (see deploy/nginx.conf). Rebuild + redeploy it
    // with `npm run build` whenever Tier 3 pages change.
  ],
};
