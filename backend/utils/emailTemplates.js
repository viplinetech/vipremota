// emailTemplates.js
// One shared, branded HTML wrapper so every email sent from VipRemota
// (admin messages, bonuses, referral credit, plan changes, etc.) looks like
// it comes from the same real product, not a plain-text system alert.
// Deliberately simple, table-based HTML: inline styles only, no external
// assets besides the logo, since that's what survives every major inbox
// (Gmail, Outlook, Yahoo) without being stripped or flagged.

const { getSetting } = require('./getSetting');

// Resolves the logo to show in the email header. The header background is
// always a dark navy/blue gradient, so this must be the "dark mode" logo
// variant (the one meant to sit on dark backgrounds, same as the dashboard's
// dark theme), not the dedicated "Email Logo" asset — that one was uploaded
// with no guarantee it's light-colored, and rendering it here can blend
// into the dark header (a dark logo on a dark background is invisible).
// Falls back to the "Email Logo" asset only if no dark-mode logo exists,
// and to the styled text wordmark if neither does.
const getEmailLogoUrl = async () => {
  const darkLogo = await getSetting('logo_dark_url', null);
  if (darkLogo) return darkLogo;
  return await getSetting('email_logo_url', null);
};

const wrapEmail = ({ heading, body, ctaText, ctaUrl, footerNote, logoUrl }) => `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#EEF2FB;font-family:'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF2FB;padding:40px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:20px;overflow:hidden;box-shadow:0 12px 40px rgba(15,23,42,0.12);">
        <tr>
          <td style="background:linear-gradient(135deg,#1E3A8A 0%,#2563EB 55%,#3B82F6 100%);padding:36px 32px;">
            <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">
              ${logoUrl
                ? `<img src="${logoUrl}" alt="VipRemota" height="32" style="height:32px;width:auto;display:block;border:0;">`
                : `<span style="font-size:22px;font-weight:900;color:#FFFFFF;letter-spacing:-0.5px;">Vip<span style="color:#93C5FD;">Remota</span></span>`}
            </a>
          </td>
        </tr>
        <tr>
          <td style="height:4px;background:linear-gradient(90deg,#F59E0B,#FBBF24,#F59E0B);"></td>
        </tr>
        <tr>
          <td style="padding:36px 32px 32px;">
            <h1 style="margin:0 0 18px;font-size:22px;font-weight:800;color:#0F172A;letter-spacing:-0.4px;line-height:1.3;">${heading}</h1>
            <div style="font-size:15px;line-height:1.75;color:#334155;">${body}</div>
            ${ctaText && ctaUrl ? `
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:28px;">
              <tr><td style="border-radius:12px;background:linear-gradient(135deg,#2563EB,#1D4ED8);box-shadow:0 4px 14px rgba(37,99,235,0.35);">
                <a href="${ctaUrl}" style="display:inline-block;padding:14px 32px;font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;letter-spacing:0.2px;">${ctaText} →</a>
              </td></tr>
            </table>` : ''}
          </td>
        </tr>
        <tr>
          <td style="padding:0 32px;">
            <div style="height:1px;background:#E7ECF6;line-height:1px;font-size:1px;">&nbsp;</div>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px;background:#F8FAFF;">
            <p style="margin:0 0 10px;font-size:12px;color:#94A3B8;line-height:1.6;">${footerNote || `You're receiving this because you have an account on <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="color:#94A3B8;text-decoration:none;">VipRemota</a>.`}</p>
            <p style="margin:0;font-size:12px;color:#64748B;line-height:1.7;">
              &copy; ${new Date().getFullYear()}
              <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="color:#64748B;font-weight:700;text-decoration:none;">VipRemota</a>.
              All rights reserved.<br/>
              <span style="color:#94A3B8;">
                <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="color:#94A3B8;text-decoration:none;">VipRemota</a>
                is Africa's verified remote job platform &mdash; a product of Vipline Technologies Limited.
              </span>
            </p>
          </td>
        </tr>
      </table>
      <p style="max-width:560px;margin:22px auto 0;font-size:11px;color:#A6B0C3;text-align:center;line-height:1.7;">
        This is an automated message from
        <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="color:#A6B0C3;text-decoration:none;">VipRemota</a>
        &middot; Please do not reply directly to this email<br/>
        <a href="https://vipremota.com" target="_blank" rel="noopener noreferrer" style="color:#A6B0C3;text-decoration:none;">vipremota.com</a>
      </p>
    </td></tr>
  </table>
</body>
</html>`;

module.exports = { wrapEmail, getEmailLogoUrl };
