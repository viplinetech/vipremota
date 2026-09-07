// getSetting.js
// Resolves a runtime credential/setting: admin-configured value in
// site_settings takes priority, falling back to the equivalent env var.
// Lets the admin's Payment & API Keys panel actually control live behavior
// for providers that support it, without ever hardcoding secrets in code.

const supabase = require('../config/db');

const getSetting = async (key, envFallback) => {
  try {
    const { data } = await supabase.from('site_settings').select('value').eq('key', key).single();
    if (data?.value) return data.value;
  } catch (e) {}
  return envFallback || null;
};

module.exports = { getSetting };
