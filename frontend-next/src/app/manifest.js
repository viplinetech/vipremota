export default function manifest() {
  return {
    short_name: 'VipRemota',
    name: 'VipRemota: Remote Jobs for Nigerians',
    description: 'Verified remote jobs for Nigerians and Africans that pay in USD. AI CV builder, scam detection, email job alerts.',
    icons: [
      { src: '/favicon.ico', sizes: '64x64 32x32 24x24 16x16', type: 'image/x-icon' },
      { src: '/logo192.png', type: 'image/png', sizes: '192x192', purpose: 'any' },
      { src: '/logo192.png', type: 'image/png', sizes: '192x192', purpose: 'maskable' },
      { src: '/logo512.png', type: 'image/png', sizes: '512x512', purpose: 'any' },
      { src: '/logo512.png', type: 'image/png', sizes: '512x512', purpose: 'maskable' },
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
  };
}
