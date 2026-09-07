// src/hooks/useSettings.js
// Fetches site settings from /api/settings and caches in sessionStorage
// Use this hook in any page that needs dynamic config

import { useState, useEffect } from 'react';

const CACHE_KEY = 'vr-site-settings';
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes in ms

const DEFAULT_SETTINGS = {
  site_name: 'VipRemota',
  site_tagline: "Africa's Verified Remote Job Platform",
  support_whatsapp: '',
  support_email: 'support@vipremota.com',
  trial_days: '7',
  referral_credit: '200',
  min_withdrawal: '5000',
  payout_day: '1',
  whatsapp_otp_enabled: 'false',
  maintenance_mode: 'false',
  maintenance_message: 'We are currently undergoing maintenance. Please check back soon.',
  logo_url: '',
  favicon_url: '',
  og_image_url: '',
  announcement_text: '',
  announcement_type: 'info',
  announcement_active: 'false',
  dashboard_notice: '',
  default_commission: '10',
  commission_method: 'monthly',
  plans_json: [
    {
      id: 'basic',
      name: 'Basic',
      price: 2000,
      features: ['Access to verified job listings', 'Basic job matching', 'Email alerts'],
    },
    {
      id: 'pro',
      name: 'Pro',
      price: 5000,
      popular: true,
      features: ['Everything in Basic', 'AI CV Builder', 'Priority job matches', 'Priority Email Alerts'],
    },
    {
      id: 'elite',
      name: 'Elite',
      price: 10000,
      features: ['Everything in Pro', 'Group Zoom coaching', 'Dedicated support', 'Early access to jobs'],
    },
  ],
  job_categories_json: [],
  testimonials_json: [],
  faqs_json: [],
};

const useSettings = () => {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        // Check sessionStorage cache first
        const cached = sessionStorage.getItem(CACHE_KEY);
        if (cached) {
          const { data, timestamp } = JSON.parse(cached);
          if (Date.now() - timestamp < CACHE_TTL) {
            setSettings({ ...DEFAULT_SETTINGS, ...data });
            setLoading(false);
            return;
          }
        }

        const res = await fetch('http://localhost:5000/api/settings');
        const json = await res.json();

        if (json.success && json.settings) {
          const merged = { ...DEFAULT_SETTINGS, ...json.settings };
          setSettings(merged);

          // Cache in sessionStorage
          sessionStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ data: json.settings, timestamp: Date.now() })
          );
        }
      } catch (err) {
        console.warn('Could not load site settings, using defaults:', err.message);
        setError(err.message);
        // Fall back to defaults silently - app still works
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  // Helper: clear cache and force refetch (call after admin saves settings)
  const refreshSettings = () => {
    sessionStorage.removeItem(CACHE_KEY);
    setLoading(true);
    // Re-trigger useEffect by remounting or call fetchSettings directly
    window.location.reload();
  };

  return { settings, loading, error, refreshSettings };
};

export default useSettings;
