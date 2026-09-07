// blogCover.js
// Generates a branded, on-theme cover image for every blog post entirely
// server-side, from the title and category alone — no stock photography,
// no manual uploads, no per-post image work. Consistent brand colors, a
// subtle gradient, the category as a small eyebrow tag, and the title set
// large enough to actually read as a thumbnail. Rendered as SVG, then
// rasterized to PNG via sharp so it works everywhere an <img> tag or an
// og:image meta tag needs it (SVG alone isn't reliably rendered by social
// link-preview crawlers like Twitter/WhatsApp/LinkedIn).

const sharp = require('sharp');

const WIDTH = 1200;
const HEIGHT = 630; // standard Open Graph image ratio

const CATEGORY_COLORS = {
  'job-search-strategy':   ['#2563EB', '#1E3A8A'],
  'interview-prep':        ['#7C3AED', '#4C1D95'],
  'cv-and-cover-letters':  ['#0891B2', '#164E63'],
  'remote-work-skills':    ['#059669', '#064E3B'],
  'scam-awareness':        ['#DC2626', '#7F1D1D'],
  'salary-and-negotiation':['#D97706', '#78350F'],
  'freelancing':           ['#DB2777', '#831843'],
  'career-growth':         ['#4F46E5', '#312E81'],
  'platform-insights':     ['#F59E0B', '#92400E'],
};

const CATEGORY_LABELS = {
  'job-search-strategy': 'Job Search Strategy', 'interview-prep': 'Interview Prep',
  'cv-and-cover-letters': 'CV & Cover Letters', 'remote-work-skills': 'Remote Work Skills',
  'scam-awareness': 'Scam Awareness', 'salary-and-negotiation': 'Salary & Negotiation',
  'freelancing': 'Freelancing', 'career-growth': 'Career Growth', 'platform-insights': 'Platform Insights',
};

const escapeXml = (s = '') => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Wraps title text into lines that fit the canvas width, since SVG <text>
// has no native word-wrap, this measures by character count as a practical
// approximation for a bold sans-serif at the sizes used here.
const wrapTitle = (title, maxCharsPerLine = 24) => {
  const words = title.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 4); // never more than 4 lines, keeps it readable as a thumbnail
};

const buildSvg = ({ title, category }) => {
  const [colorA, colorB] = CATEGORY_COLORS[category] || CATEGORY_COLORS['job-search-strategy'];
  const label = CATEGORY_LABELS[category] || 'Career Advice';
  const lines = wrapTitle(title);
  const lineHeight = 68;
  const startY = HEIGHT / 2 - ((lines.length - 1) * lineHeight) / 2 + 20;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${colorA}"/>
        <stop offset="100%" stop-color="${colorB}"/>
      </linearGradient>
      <radialGradient id="glow" cx="85%" cy="15%" r="60%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#glow)"/>
    <circle cx="60" cy="${HEIGHT - 70}" r="220" fill="#ffffff" fill-opacity="0.05"/>

    <rect x="64" y="64" width="${label.length * 9.5 + 40}" height="38" rx="19" fill="#ffffff" fill-opacity="0.15"/>
    <text x="${64 + (label.length * 9.5 + 40) / 2}" y="90" font-family="Arial, sans-serif" font-size="15" font-weight="700" fill="#ffffff" text-anchor="middle" letter-spacing="0.5">${escapeXml(label.toUpperCase())}</text>

    ${lines.map((line, i) => `<text x="64" y="${startY + i * lineHeight}" font-family="Arial, sans-serif" font-size="54" font-weight="800" fill="#ffffff">${escapeXml(line)}</text>`).join('\n    ')}

    <text x="64" y="${HEIGHT - 56}" font-family="Arial, sans-serif" font-size="22" font-weight="800" fill="#ffffff" fill-opacity="0.9">VipRemota</text>
    <text x="184" y="${HEIGHT - 56}" font-family="Arial, sans-serif" font-size="15" fill="#ffffff" fill-opacity="0.65">Career Blog</text>
  </svg>`;
};

// Returns a PNG buffer ready to stream as an HTTP response.
const generateCoverPng = async ({ title, category }) => {
  const svg = buildSvg({ title, category });
  return sharp(Buffer.from(svg)).png({ quality: 90 }).toBuffer();
};

module.exports = { generateCoverPng };
