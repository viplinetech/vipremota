// maintenanceGate.js
// When the admin toggles Maintenance Mode on, every API request except the
// admin panel itself and the public settings read (which the frontend needs
// to even know maintenance is on) is blocked with a 503. Cached briefly so
// this doesn't add a DB round-trip to every single request.

const supabase = require('../config/db');

let cache = { active: false, message: '', expires: 0 };
const CACHE_TTL_MS = 15000;

const EXEMPT_PREFIXES = ['/api/admin', '/api/settings'];

const maintenanceGate = async (req, res, next) => {
  if (EXEMPT_PREFIXES.some(p => req.path.startsWith(p))) return next();

  try {
    if (Date.now() > cache.expires) {
      const { data } = await supabase
        .from('site_settings')
        .select('key, value')
        .in('key', ['maintenance_mode', 'maintenance_message']);

      const map = {};
      (data || []).forEach(row => { map[row.key] = row.value; });
      cache = {
        active: map.maintenance_mode === 'true',
        message: map.maintenance_message || 'We are currently undergoing maintenance. Please check back soon.',
        expires: Date.now() + CACHE_TTL_MS,
      };
    }

    if (cache.active) {
      return res.status(503).json({ maintenance: true, message: cache.message });
    }
    next();
  } catch (e) {
    next(); // fail open — never let a settings-lookup error take the whole API down
  }
};

module.exports = maintenanceGate;
