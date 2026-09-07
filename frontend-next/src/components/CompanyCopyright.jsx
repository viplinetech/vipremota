'use client';

import React from 'react';

const COMPANY_URL = 'https://viplinetech.com';

// Splits a copyright string on the company name and wraps just that part in
// a link to the company site. Colour/size are inherited from the wrapping
// span (not overridden), so it reads as a natural credit line rather than a
// call-to-action - underline only appears on hover, as the sole affordance
// that it's clickable.
const CompanyCopyright = ({ text, companyName = 'Vipline Technologies Limited', style }) => {
  const idx = text.indexOf(companyName);
  if (idx === -1) return <span style={style}>{text}</span>;
  const before = text.slice(0, idx);
  const after = text.slice(idx + companyName.length);
  return (
    <span style={style}>
      {before}
      <a
        href={COMPANY_URL}
        target="_blank"
        rel="noopener noreferrer"
        style={{ color: 'inherit', textDecoration: 'none' }}
        onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline'; }}
        onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none'; }}
      >
        {companyName}
      </a>
      {after}
    </span>
  );
};

export default CompanyCopyright;
