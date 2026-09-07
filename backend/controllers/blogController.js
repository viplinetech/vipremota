// blogController.js
// Fully automated blog pipeline: picks a topic that hasn't been covered
// recently, writes a full article against a strict human-voice style
// contract, runs a dedicated editorial pass to catch anything that slipped
// through (grammar, banned phrasing, stray em dashes), then a deterministic
// code-level safety net that guarantees the banned characters are gone
// even if the AI missed one. Two content lanes: evergreen career advice
// (no invented numbers, ever) and data-grounded posts built from real,
// freshly-queried platform stats (job category counts, etc.), which is the
// one kind of content only VipRemota can actually produce and Google has
// never seen anywhere else.

const supabase = require('../config/db');
const sanitizeHtml = require('sanitize-html');
const { callGroqJSON } = require('../utils/groqJSON');
const { BLOG_STYLE_RULES } = require('../utils/blogStyleRules');
const { generateCoverPng } = require('../utils/blogCover');

// Blog content is rendered with dangerouslySetInnerHTML on the public site,
// so it's a stored-XSS target regardless of whether it came from the AI
// pipeline or a manual admin write - both paths get sanitized before ever
// reaching the DB. Allowlist covers exactly what a career-advice article
// needs; nothing script/event/style-capable gets through.
const sanitizeBlogHtml = (html) => sanitizeHtml(html || '', {
  allowedTags: ['p','h2','h3','h4','ul','ol','li','strong','em','b','i','a','blockquote','br','img','table','thead','tbody','tr','th','td'],
  allowedAttributes: {
    a: ['href','title','target','rel'],
    img: ['src','alt','title'],
  },
  allowedSchemes: ['http','https','mailto'],
});

// In-memory cache of generated cover PNGs, keyed by slug — the image is
// fully deterministic from title+category, so there's no need to persist it
// anywhere or regenerate it on every page view/crawler hit. Cleared for a
// slug whenever that post's title or category actually changes.
const coverCache = new Map();

const CATEGORIES = [
  'job-search-strategy', 'interview-prep', 'cv-and-cover-letters', 'remote-work-skills',
  'scam-awareness', 'salary-and-negotiation', 'freelancing', 'career-growth', 'platform-insights',
];

const slugify = (title) => title
  .toLowerCase()
  .replace(/[^a-z0-9\s-]/g, '')
  .trim()
  .replace(/\s+/g, '-')
  .slice(0, 80);

// Strips any em dash the model produced anyway and a handful of the most
// common banned filler phrases, as a hard guarantee independent of how well
// the AI followed instructions. Never the only line of defense, but always
// the last one.
const enforceStyleFloor = (text) => {
  if (!text) return text;
  let out = text.replace(/—/g, ', ').replace(/\s{2,}/g, ' ');
  const bannedOpeners = [
    /^in today'?s fast-paced world[,.]?\s*/i,
    /^in the ever-evolving landscape[,.]?\s*/i,
  ];
  bannedOpeners.forEach(re => { out = out.replace(re, ''); });
  const bannedPhrases = [
    'it is important to note that', 'it is important to note',
    'that being said,', 'in conclusion,',
  ];
  bannedPhrases.forEach(p => {
    out = out.replace(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '');
  });
  return out.trim();
};

// Cleans up whatever tag strings the AI returns (single hashtag-safe words,
// deduped) and guarantees "vipremota" is always one of them, and that there
// are always at least 6 — padding from the post's own category/title words
// if the model came back light, so every post is ready to share as hashtags
// without any admin cleanup.
const normalizeBlogTags = (rawTags = [], fallbackSeeds = []) => {
  const clean = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const seen = new Set();
  const out = [];
  const add = (t) => {
    const tag = clean(t);
    if (tag.length > 1 && !seen.has(tag)) { seen.add(tag); out.push(tag); return true; }
    return false;
  };
  rawTags.forEach(add);
  if (out.length < 6) fallbackSeeds.forEach(add);
  if (!seen.has('vipremota')) out.push('vipremota');
  return out.slice(0, 12);
};

// Real, freshly-queried numbers only — never handed to the AI as something
// to embellish, only as ground truth to reference plainly.
const getPlatformSnapshot = async () => {
  const { data: jobs } = await supabase.from('jobs').select('category').eq('status', 'active');
  const counts = {};
  (jobs || []).forEach(j => { if (j.category) counts[j.category] = (counts[j.category] || 0) + 1; });
  const topCategories = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return { totalActiveJobs: jobs?.length || 0, topCategories };
};

// ── Topic + content generation (used by both the cron and "generate now") ──
const generateBlogPost = async (options = {}) => {
  const { data: recentPosts } = await supabase
    .from('blog_posts')
    .select('title')
    .order('created_at', { ascending: false })
    .limit(40);
  const recentTitles = (recentPosts || []).map(p => p.title);

  const useDataLane = Math.random() < 0.35; // roughly 1 in 3 posts is a platform-data post
  const category = CATEGORIES[Math.floor(Math.random() * CATEGORIES.length)];
  let snapshot = null;
  if (useDataLane) snapshot = await getPlatformSnapshot();

  const topicPrompt = `You are picking the topic for the next post on VipRemota's career blog, aimed at Nigerian and African remote job seekers.

Category to write in: ${category}
${useDataLane ? `This post should be grounded in this REAL, current platform data (use these exact numbers, never invent your own):\nTotal active job listings right now: ${snapshot.totalActiveJobs}\nTop hiring categories right now: ${snapshot.topCategories.map(([c, n]) => `${c} (${n} listings)`).join(', ')}` : 'This post should be general, useful career/job-search advice, not tied to specific platform numbers.'}

Do not repeat any of these already-published topics:
${recentTitles.length ? recentTitles.map(t => `- ${t}`).join('\n') : '(none yet)'}

Pick one specific, genuinely useful angle. Not a vague topic like "remote work tips", something a real person would search for or click on, specific enough that it hasn't been written a thousand times before.

Return a JSON object with EXACTLY this shape:
{ "title": "the article title, specific and plain, no clickbait", "angle": "one sentence describing the specific angle and what makes it useful" }`;

  const topicResult = await callGroqJSON(topicPrompt, 500);
  const title = topicResult.title || 'Remote Job Search Tips';
  const angle = topicResult.angle || '';

  const draftPrompt = `Write a full blog article for VipRemota's career blog, for Nigerian and African remote job seekers.

TITLE: ${title}
ANGLE: ${angle}
${useDataLane ? `Reference these real numbers naturally where relevant, do not round them into different numbers or invent additional ones: ${snapshot.totalActiveJobs} active listings right now, top categories: ${snapshot.topCategories.map(([c, n]) => `${c} (${n})`).join(', ')}. Use this as supporting evidence inside the article, not as the article's whole point — never let a raw listing count stand in for the actual value VipRemota offers.` : ''}

VIPREMOTA POSITIONING (weave this in naturally, do not force it into every paragraph):
VipRemota exists to help Nigerians (and other Africans) find international remote jobs that pay in US dollars or other foreign currency, that are verified as genuinely open to Nigerian applicants (no citizenship/visa dead ends), and that are screened against scams. Wherever the article's topic naturally allows it, position VipRemota as the trustworthy way to actually find and land those jobs, not as a database of listings. Never rest the article's value on a listing count alone.

CALL TO ACTION: End the article with a genuine call to action that makes the reader want to check out VipRemota. Vary the CTA to fit the article's specific topic, it must NOT always be "register" or "sign up" — depending on the article, it could instead be to browse verified remote jobs, set up job alerts, check eligibility for a role, build/optimize a profile, or something else that flows naturally from what the article just covered. Keep it to one or two sentences, no hard selling.

Length: 500 to 900 words. Write it as clean HTML using only these tags: <p>, <h2>, <h3>, <ul>, <li>, <strong>, <em>. No <html>, <head>, <body>, or <h1> tags, the title is handled separately.
${BLOG_STYLE_RULES}

Also write:
- A one-sentence excerpt (max 160 characters) that would work as both a preview blurb and a search engine meta description.
- A list of 8 to 10 tags for this post, used as shareable hashtags. Each tag is ONE lowercase word only, no spaces, no punctuation (e.g. "remotejobs" not "remote jobs"). Base them on the specific topic, skills, and role type covered, not generic filler. Always include "vipremota" as one of the tags.

Return a JSON object with EXACTLY this shape:
{
  "content_html": "the full article as HTML using only the allowed tags",
  "excerpt": "one sentence, max 160 characters",
  "tags": ["remotejobs", "vipremota", "..."]
}`;

  const draft = await callGroqJSON(draftPrompt, 4000);

  const proofPrompt = `You are a strict human editor reviewing a draft blog post before publishing. Fix grammar, spelling, and punctuation errors. Rewrite anything that violates these rules, keep everything else as close to the original as possible, do not shorten the article or remove real content.
${BLOG_STYLE_RULES}

DRAFT HTML:
${draft.content_html}

Return a JSON object with EXACTLY this shape:
{ "content_html": "the corrected, final article HTML, same tag rules as before" }`;

  const proofed = await callGroqJSON(proofPrompt, 4000);

  const finalHtml = sanitizeBlogHtml(enforceStyleFloor(proofed.content_html || draft.content_html));
  const finalExcerpt = enforceStyleFloor(draft.excerpt || '').slice(0, 160);
  const finalTitle = enforceStyleFloor(title);

  let slug = slugify(finalTitle);
  const { data: clash } = await supabase.from('blog_posts').select('id').eq('slug', slug).single();
  if (clash) slug = `${slug}-${Date.now().toString(36)}`;

  const wordCount = finalHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const readingMinutes = Math.max(1, Math.round(wordCount / 200));

  const tags = normalizeBlogTags(
    Array.isArray(draft.tags) ? draft.tags : [],
    [category.replace(/\s*&\s*/g, ''), 'remotejobs', 'careeradvice', 'nigeriajobs', 'africaremote', 'jobsearch']
  );

  return {
    title: finalTitle, slug, excerpt: finalExcerpt, content_html: finalHtml,
    category, tags,
    reading_minutes: readingMinutes, generated: true,
  };
};

// ── Public: list published posts ──────────────────────────────────────────
const listPublicPosts = async (req, res) => {
  try {
    const { category, page = 1, limit = 12 } = req.query;
    let query = supabase
      .from('blog_posts')
      .select('id, title, slug, excerpt, category, tags, reading_minutes, published_at, view_count, like_count', { count: 'exact' })
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (category) query = query.eq('category', category);

    const { data, error, count } = await query;
    if (error) throw error;
    res.json({ posts: data || [], total: count || 0 });
  } catch (err) {
    console.error('[listPublicPosts] error:', err.message);
    res.status(500).json({ message: 'Failed to load blog posts' });
  }
};

// ── Public: single post by slug ───────────────────────────────────────────
const getPublicPost = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .eq('slug', req.params.slug)
      .eq('status', 'published')
      .single();
    if (error || !data) return res.status(404).json({ message: 'Post not found' });

    res.json({ post: data });
  } catch (err) {
    console.error('[getPublicPost] error:', err.message);
    res.status(500).json({ message: 'Failed to load post' });
  }
};

// ── Public: record a view (called once per visit from the frontend, not
// tied to the GET above so a StrictMode double-render or a second component
// re-fetching the post can't double-count) ────────────────────────────────
const incrementView = async (req, res) => {
  try {
    const { data, error } = await supabase.rpc('increment_blog_view', { post_slug: req.params.slug });
    if (error) throw error;
    res.json({ view_count: data });
  } catch (err) {
    console.error('[incrementView] error:', err.message);
    res.status(500).json({ message: 'Failed to record view' });
  }
};

// ── Public: like/unlike a post. No account required - the frontend tracks
// "have I liked this" per-browser (localStorage) and tells us which
// direction to move the counter. Uses an atomic Postgres function
// (adjust_blog_likes) rather than read-then-write, so concurrent likes from
// different readers can never race and clobber each other. ────────────────
const toggleLike = async (req, res) => {
  try {
    const liked = !!req.body?.liked;
    const { data, error } = await supabase.rpc('adjust_blog_likes', { post_slug: req.params.slug, delta: liked ? 1 : -1 });
    if (error) throw error;
    res.json({ like_count: data });
  } catch (err) {
    console.error('[toggleLike] error:', err.message);
    res.status(500).json({ message: 'Failed to update like' });
  }
};

// ── Public: cover image, PNG, cached in memory per slug ────────────────────
// If the post has a manually-uploaded cover_image_url (from the admin's
// manual post editor), that always wins over the auto-generated one.
const getCoverImage = async (req, res) => {
  try {
    const { slug } = req.params;
    const { data, error } = await supabase.from('blog_posts').select('title, category, status, cover_image_url').eq('slug', slug).single();
    if (error || !data || data.status !== 'published') return res.status(404).end();

    if (data.cover_image_url) return res.redirect(302, data.cover_image_url);

    let png = coverCache.get(slug);
    if (!png) {
      png = await generateCoverPng({ title: data.title, category: data.category });
      coverCache.set(slug, png);
    }
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=86400'); // 1 day — long enough for crawlers/CDNs, short enough that an edit isn't stuck forever
    res.send(png);
  } catch (err) {
    console.error('[getCoverImage] error:', err.message);
    res.status(500).end();
  }
};

// ── Admin: list every post (any status) ───────────────────────────────────
const listAdminPosts = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('id, title, slug, category, status, generated, reading_minutes, published_at, created_at, view_count, like_count')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ posts: data || [] });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load posts' });
  }
};

const getAdminPost = async (req, res) => {
  try {
    const { data, error } = await supabase.from('blog_posts').select('*').eq('id', req.params.id).single();
    if (error || !data) return res.status(404).json({ message: 'Post not found' });
    res.json({ post: data });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load post' });
  }
};

// ── Admin: generate a new post right now (draft or auto-published) ────────
const generateNow = async (req, res) => {
  try {
    // Deferred require avoids a circular import at module-load time
    // (blogCron also imports generateBlogPost from this file).
    const { publishGeneratedPost } = require('../jobs/blogCron');
    const saved = await publishGeneratedPost();
    res.json({ message: `Post ${saved.status === 'published' ? 'generated and published' : 'generated as draft'}`, post: saved });
  } catch (err) {
    console.error('[generateNow] error:', err.message);
    res.status(500).json({ message: 'Failed to generate post', error: err.message });
  }
};

// ── Admin: create a post manually (title, category, excerpt, rich-text
// content, tags, optional uploaded cover image) — the counterpart to the
// AI `generateNow` flow, for posts an admin writes themselves. ───────────
const createPost = async (req, res) => {
  try {
    const { title, excerpt, content_html, category, tags, status, cover_image_url } = req.body;
    if (!title || !title.trim()) return res.status(400).json({ message: 'Title is required' });
    if (!content_html || !content_html.trim()) return res.status(400).json({ message: 'Content is required' });

    const safeHtml = sanitizeBlogHtml(content_html);

    let slug = slugify(title);
    const { data: clash } = await supabase.from('blog_posts').select('id').eq('slug', slug).single();
    if (clash) slug = `${slug}-${Date.now().toString(36)}`;

    const wordCount = safeHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    const readingMinutes = Math.max(1, Math.round(wordCount / 200));

    const record = {
      title: title.trim(), slug, excerpt: (excerpt || '').trim(), content_html: safeHtml,
      category: CATEGORIES.includes(category) ? category : CATEGORIES[0],
      tags: Array.isArray(tags) ? tags.slice(0, 6) : [],
      reading_minutes: readingMinutes, generated: false,
      status: status === 'published' ? 'published' : 'draft',
      cover_image_url: cover_image_url || null,
    };
    if (record.status === 'published') record.published_at = new Date();

    const { data, error } = await supabase.from('blog_posts').insert([record]).select().single();
    if (error) throw error;
    res.json({ message: 'Post created', post: data });
  } catch (err) {
    console.error('[createPost] error:', err.message);
    res.status(500).json({ message: 'Failed to create post' });
  }
};

// ── Admin: upload a featured/cover image for a manually-written post ──────
const uploadCoverImage = async (req, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ message: 'No file uploaded' });
    const ext = (file.originalname.split('.').pop() || 'jpg').toLowerCase();
    const path = `blog-covers/${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const { error } = await supabase.storage.from('brand-assets').upload(path, file.buffer, { contentType: file.mimetype, upsert: true });
    if (error) throw error;
    const { data } = supabase.storage.from('brand-assets').getPublicUrl(path);
    res.json({ url: data.publicUrl });
  } catch (err) {
    console.error('[uploadCoverImage] error:', err.message);
    res.status(500).json({ message: 'Upload failed' });
  }
};

// ── Admin: update a post (manual edits, publish/unpublish) ────────────────
const updatePost = async (req, res) => {
  try {
    const allowed = ['title', 'excerpt', 'content_html', 'category', 'tags', 'status', 'cover_image_url'];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });
    if (updates.content_html !== undefined) updates.content_html = sanitizeBlogHtml(updates.content_html);
    if (updates.status === 'published') updates.published_at = new Date();

    const { data, error } = await supabase.from('blog_posts').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    // Title, category, or cover change means the served cover would be stale, force a regenerate on next request.
    if (data?.slug && (updates.title !== undefined || updates.category !== undefined || updates.cover_image_url !== undefined)) coverCache.delete(data.slug);
    res.json({ message: 'Post updated', post: data });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update post' });
  }
};

const deletePost = async (req, res) => {
  try {
    const { error } = await supabase.from('blog_posts').delete().eq('id', req.params.id);
    if (error) throw error;
    res.json({ message: 'Post deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete post' });
  }
};

module.exports = {
  generateBlogPost, listPublicPosts, getPublicPost, getCoverImage, incrementView, toggleLike,
  listAdminPosts, getAdminPost, generateNow, createPost, uploadCoverImage, updatePost, deletePost,
};
