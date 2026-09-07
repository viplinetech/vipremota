// sanitizeSearch.js
// PostgREST's .or() filter string uses commas to separate clauses and
// parentheses to group them (e.g. "title.ilike.%x%,company.ilike.%y%").
// Splicing raw user input into that string lets an attacker terminate the
// intended clause early and append their own (any column, any operator) -
// confirmed exploitable live against /api/jobs?search=, /api/admin/users
// search, and the admin job-lead dedup check. Stripping the characters
// that have syntactic meaning in that grammar closes it without needing to
// rewrite every call site onto a different query-building API.
const sanitizeSearch = (raw) => (raw || '').toString().replace(/[,()]/g, '').trim();

module.exports = { sanitizeSearch };
