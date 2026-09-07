const express = require('express');
const router = express.Router();
const supabase = require('../config/db');

// GET /api/manifest.json — public, no auth. Generates the Web App Manifest
// on the fly using whatever PWA icon the admin currently has configured in
// Brand Assets, so changing it there updates the installable app icon
// without needing a new frontend build/deploy.
router.get('/manifest.json', async (req, res) => {
  try {
    const { data } = await supabase
      .from('site_settings')
      .select('key, value')
      .in('key', ['pwa_icon_url', 'site_name', 'site_tagline']);

    const settings = {};
    (data || []).forEach(({ key, value }) => { settings[key] = value; });

    const iconUrl = settings.pwa_icon_url || `${req.protocol}://${req.get('host')}/logo512.png`;
    const name = settings.site_name || 'VipRemota';

    res.set('Content-Type', 'application/manifest+json');
    res.json({
      short_name: name,
      name: `${name}: ${settings.site_tagline || 'Remote Jobs for Nigerians'}`,
      icons: [
        { src: iconUrl, type: 'image/png', sizes: '512x512', purpose: 'any' },
        { src: iconUrl, type: 'image/png', sizes: '512x512', purpose: 'maskable' },
      ],
      id: '/',
      start_url: '/?source=pwa',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait-primary',
      lang: 'en-NG',
      theme_color: '#3B82F6',
      background_color: '#050B18',
      categories: ['business', 'productivity', 'utilities'],
    });
  } catch (err) {
    console.error('[manifest] Error:', err.message);
    res.status(500).json({ message: 'Failed to build manifest' });
  }
});

module.exports = router;
