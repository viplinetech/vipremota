'use client';

import { useEffect } from 'react';
import * as serviceWorkerRegistration from '@/lib/serviceWorkerRegistration';
import { notifyUpdateReady } from './PwaPrompts';
import { disablePinchZoom } from '@/lib/disablePinchZoom';

// Mounts once at the root layout to opt this app into the same PWA update
// flow as the CRA dashboard app: precache-free service worker registration
// with an in-app "update available" prompt instead of a silent stale page.
export default function PwaRegister() {
  useEffect(() => {
    serviceWorkerRegistration.register({ onUpdate: notifyUpdateReady });
    disablePinchZoom();
  }, []);

  return null;
}
