'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { API_URL } from '@/lib/api';

// Fires a single, tiny, fire-and-forget request on every route change so
// the admin's Traffic Analytics screen has real visitor data - see
// backend/routes/trackingRoutes.js for what happens server-side (nothing
// heavy: an offline IP lookup and one small insert, after the response
// already went out). keepalive lets the request survive a fast page
// navigation away; the try/catch and .catch() make sure a tracking
// failure (ad blocker, offline, whatever) never breaks the actual page.
export default function TrafficTracker() {
  const pathname = usePathname();

  useEffect(() => {
    try {
      fetch(`${API_URL}/api/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: pathname, referrer: document.referrer || '' }),
        keepalive: true,
      }).catch(() => {});
    } catch (e) { /* never let tracking break the page */ }
  }, [pathname]);

  return null;
}
