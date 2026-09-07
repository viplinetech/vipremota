'use client';

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import MaintenanceView from './MaintenanceView';
import { API_URL } from '@/lib/api';

export default function MaintenanceGate({ children }) {
  const pathname = usePathname();
  const [siteSettings, setSiteSettings] = useState(null);
  const [maintenance, setMaintenance] = useState({ active: false, message: '' });

  useEffect(() => {
    fetch(`${API_URL}/api/settings`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!data?.settings) return;
        setSiteSettings(data.settings);
        setMaintenance({
          active: data.settings.maintenance_mode === 'true',
          message: data.settings.maintenance_message,
        });
      })
      .catch(() => {});
  }, []);

  const isAdminRoute = pathname?.startsWith('/admin');

  if (maintenance.active && !isAdminRoute) {
    return <MaintenanceView siteSettings={siteSettings} message={maintenance.message} />;
  }

  return children;
}
