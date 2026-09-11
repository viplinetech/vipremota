const supabase = require('../config/db');
const fs = require('fs');
// Named nodePath (not path) - uploadAsset below already uses `path` as a
// local variable name for the storage filename.
const nodePath = require('path');

// Keys that are NEVER exposed to the frontend (sensitive API keys)
const PRIVATE_KEYS = [
  'flw_secret_key',
  'flw_encryption_key',
  'paystack_secret_key',
  'anthropic_api_key',
  'rapidapi_key',
  'rapidapi_host',
  'whatsapp_api_token',
  'whatsapp_phone_number_id',
  'whatsapp_api_url',
  'aws_ses_access_key_id',
  'aws_ses_secret_access_key',
  'supabase_url',
  'supabase_anon_key',
  'supabase_service_role_key',
];

// GET /api/settings — public, no auth required
const getSettings = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value');

    if (error) throw error;

    // Convert array of {key, value} rows into a plain object
    const settings = {};
    data.forEach(({ key, value }) => {
      // Strip all private/sensitive keys before sending to frontend
      if (!PRIVATE_KEYS.includes(key)) {
        // Parse JSON fields automatically
        if (
          key === 'plans_json' ||
          key === 'job_categories_json' ||
          key === 'testimonials_json' ||
          key === 'faqs_json' ||
          key === 'ad_banners_json' ||
          key === 'legal_pages_json'
        ) {
          try {
            settings[key] = JSON.parse(value);
          } catch {
            settings[key] = value;
          }
        } else {
          settings[key] = value;
        }
      }
    });

    return res.status(200).json({ success: true, settings });
  } catch (err) {
    console.error('getSettings error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load settings' });
  }
};

// GET /api/settings/admin — full settings including API keys (superadmin only)
const getAdminSettings = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value');

    if (error) throw error;

    const settings = {};
    data.forEach(({ key, value }) => {
      if (
        key === 'plans_json' ||
        key === 'job_categories_json' ||
        key === 'testimonials_json' ||
        key === 'faqs_json' ||
        key === 'ad_banners_json' ||
        key === 'legal_pages_json'
      ) {
        try {
          settings[key] = JSON.parse(value);
        } catch {
          settings[key] = value;
        }
      } else {
        settings[key] = value;
      }
    });

    return res.status(200).json({ success: true, settings });
  } catch (err) {
    console.error('getAdminSettings error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to load admin settings' });
  }
};

// PUT /api/settings/admin — update one or many settings keys (superadmin only)
const updateSettings = async (req, res) => {
  try {
    const updates = req.body; // { key: value, key: value, ... }

    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
      return res.status(400).json({ success: false, message: 'Invalid settings payload' });
    }

    const upsertRows = Object.entries(updates).map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value) : String(value),
    }));

    const { error } = await supabase
      .from('site_settings')
      .upsert(upsertRows, { onConflict: 'key' });

    if (error) throw error;

    return res.status(200).json({ success: true, message: 'Settings updated successfully' });
  } catch (err) {
    console.error('updateSettings error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to update settings' });
  }
};

// POST /admin/upload-asset — uploads a brand/ad-banner image to Supabase
// Storage (bucket: brand-assets) and returns its public URL. Expects
// multipart/form-data with fields `file` and `field` (an identifier used to
// namespace the storage path, e.g. 'logo_url' or 'ad_banner_dashboard_image').
const uploadAsset = async (req, res) => {
  try {
    const file = req.file;
    const { field } = req.body;

    if (!file) return res.status(400).json({ success: false, message: 'No file uploaded' });
    if (!field) return res.status(400).json({ success: false, message: 'field is required' });

    const ext = (file.originalname.split('.').pop() || 'png').toLowerCase();
    const path = `${field}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('brand-assets')
      .upload(path, file.buffer, { contentType: file.mimetype, upsert: true });

    if (uploadErr) {
      console.error('uploadAsset storage error:', uploadErr.message);
      return res.status(500).json({ success: false, message: 'Upload failed', error: uploadErr.message });
    }

    const { data } = supabase.storage.from('brand-assets').getPublicUrl(path);

    // Browsers speculatively request /favicon.ico at the domain root the
    // instant a page starts loading, before they've parsed the page's own
    // <link rel="icon"> tag - so however fast our settings fetch resolves,
    // there's an unavoidable flash of whatever static file actually sits at
    // that path. Overwriting the real static files with the admin's own
    // upload (instead of leaving CRA/Next's original scaffold icon there)
    // means that very first speculative request already returns the right
    // image, removing the flash entirely rather than just shortening it.
    // Browsers sniff actual image bytes rather than trusting the .ico
    // extension, so writing the uploaded PNG/ICO bytes as-is works fine.
    if (field === 'favicon_url') {
      const targets = [
        // Next.js serves its public/ folder directly at runtime - no
        // rebuild needed for this one to take effect.
        nodePath.join(__dirname, '..', '..', 'frontend-next', 'public', 'favicon.ico'),
        // CRA's public/ folder is only copied into build/ at build time,
        // so also write the file nginx is actually serving right now...
        nodePath.join(__dirname, '..', '..', 'frontend', 'build', 'favicon.ico'),
        // ...and the source public/ copy, so the next `npm run build`
        // doesn't revert to the old scaffold icon.
        nodePath.join(__dirname, '..', '..', 'frontend', 'public', 'favicon.ico'),
      ];
      targets.forEach((target) => {
        try {
          fs.writeFileSync(target, file.buffer);
        } catch (writeErr) {
          console.error(`Could not write static favicon to ${target}:`, writeErr.message);
        }
      });
    }

    return res.status(200).json({ success: true, url: data.publicUrl });
  } catch (err) {
    console.error('uploadAsset error:', err.message);
    return res.status(500).json({ success: false, message: 'Upload failed', error: err.message });
  }
};

module.exports = { getSettings, getAdminSettings, updateSettings, uploadAsset };
