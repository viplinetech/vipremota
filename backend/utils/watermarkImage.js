'use strict';

const sharp = require('sharp');

// Composites a subtle, low-opacity "VipRemota" watermark diagonally across
// the center of a generated image, baked into the actual pixels so it
// survives saving/downloading regardless of platform. Diagonal + centered
// (rather than a small corner badge) is deliberate: cropping it out would
// mean cropping out most of the image's own subject too, while the low
// opacity and soft gradient keep it from actually distracting from the
// image itself.
const watermarkImage = async (buffer) => {
  const image = sharp(buffer);
  const { width, height } = await image.metadata();
  const shortSide = Math.min(width, height);
  const fontSize = Math.round(shortSide * 0.11);
  const angle = -28;

  const svg = `
    <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="vr-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.20"/>
          <stop offset="50%" stop-color="#93C5FD" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0.20"/>
        </linearGradient>
      </defs>
      <text x="${width / 2}" y="${height / 2}"
            transform="rotate(${angle} ${width / 2} ${height / 2})"
            font-family="Arial, Helvetica, sans-serif" font-size="${fontSize}" font-weight="800"
            fill="url(#vr-grad)" text-anchor="middle" dominant-baseline="middle" letter-spacing="4">VipRemota</text>
    </svg>`;

  return image.composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).png().toBuffer();
};

module.exports = { watermarkImage };
