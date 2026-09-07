import DOMPurify from 'isomorphic-dompurify';

// Shared sanitizer for dangerouslySetInnerHTML call sites (blog posts,
// legal pages). Uses isomorphic-dompurify (jsdom-backed) so the SANITIZED
// output is what actually gets sent in server-rendered HTML too - a
// window-check fallback to raw HTML on the server would ship the
// unsanitized payload straight to the browser before hydration ever runs.
// 'id' is allowlisted deliberately - it's never attacker-controlled here
// (auto-generated as "admin-sec-N" by TermsPrivacyView's own heading parser,
// not sourced from any user input), and the legal pages' table-of-contents
// anchor links depend on it surviving sanitization to scroll to the right
// section.
export const sanitizeHtml = (html) => DOMPurify.sanitize(html || '', {
  ALLOWED_TAGS: ['p','h1','h2','h3','h4','ul','ol','li','strong','em','b','i','a','blockquote','br','img','table','thead','tbody','tr','th','td','span','div'],
  ALLOWED_ATTR: ['href','title','target','rel','src','alt','class','id'],
});
