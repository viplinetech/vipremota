// phone.js
// Shared WhatsApp-number sanitizer for every profile/settings field that
// collects a full international number (as opposed to registration's
// separate country-code-dropdown + local-number-only field, which has its
// own correct 10-digit local scheme and isn't touched by this). Strips
// everything except digits and a single leading "+", capped at 14 digits -
// the real length limit for a valid E.164 international number.
export const sanitizeWhatsapp = (raw) => {
  const hasPlus = (raw || '').trim().startsWith('+');
  const digits = (raw || '').replace(/[^\d]/g, '').slice(0, 14);
  return (hasPlus ? '+' : '') + digits;
};
