# Deploying VipRemota on one domain

Single VPS, single domain (`vipremota.com`), no `app.` subdomain. Nginx
splits traffic by path between Next.js (SEO pages), the CRA static build
(dashboard/admin), and the Express API. See `nginx.conf` for the exact
path split and `ecosystem.config.js` for the two long-running processes
(API + Next.js — CRA has none, it's static files).

## One-time setup

```
git clone <repo> /var/www/vipremota
cd /var/www/vipremota

# backend
cd backend && npm ci --production
cd ..

# CRA (static build, served by Nginx directly)
cd frontend && npm ci && npm run build
cd ..

# Next.js (long-running process via pm2)
cd frontend-next && npm ci && npm run build
cd ..

pm2 start deploy/ecosystem.config.js
pm2 save

sudo cp deploy/nginx.conf /etc/nginx/sites-available/vipremota
sudo ln -s /etc/nginx/sites-available/vipremota /etc/nginx/sites-enabled/
sudo certbot --nginx -d vipremota.com
sudo nginx -t && sudo systemctl reload nginx
```

## Required environment variables

`backend/.env`:
```
FRONTEND_URL=https://vipremota.com
```
(single origin now — the `:3000,:3001` dev-only allowlist was just for
running the CRA and Next.js dev servers side by side locally)

`frontend-next/.env.production`:
```
NEXT_PUBLIC_API_URL=https://vipremota.com
NEXT_PUBLIC_SITE_URL=https://vipremota.com
```
(bare origin, no `/api` suffix - every call site does
`API_URL + '/api/...'` itself, see `src/lib/api.js`. The same mistake in
`frontend/.env.production`'s `REACT_APP_API_URL` broke login the same way
and was confirmed live - see git history.)
(leave `NEXT_PUBLIC_DASHBOARD_URL` **unset** in production — it's a
dev-only override. See `frontend-next/.env.local` for why it's needed
locally and `src/lib/dashboardHandoff.js` for the mechanism.)

`frontend/.env.production` (CRA):
```
REACT_APP_API_URL=https://vipremota.com/api
```

## Redeploying after a change

- Next.js page/component changed: `cd frontend-next && npm run build && pm2 restart vipremota-next`
- CRA page/component changed: `cd frontend && npm run build` (no restart needed, Nginx just serves the new static files)
- Backend changed: `cd backend && pm2 restart vipremota-api`

## Why this fixes the login redirect

`LoginView.jsx` (Next.js) redirects to `/dashboard`, `/onboarding`, or
`/influencer-dashboard` after a successful login. Those paths are matched
by the CRA block in `nginx.conf` before falling through to Next.js, so
the browser lands on the same origin the login page just set
`localStorage` on — no cross-origin token handoff needed, and the `redirect`/
`vr-pending-job` params `LoginView` already reads keep working exactly as
they did in the CRA-only app.
