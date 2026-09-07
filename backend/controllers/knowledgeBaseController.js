// knowledgeBaseController.js
// Admin uploads raw knowledge about VipRemota (articles). From that, one
// Groq call generates a categorized FAQ set for the public FAQ page.
// Separately, the public AI Q&A endpoint answers live questions using the
// same knowledge base as context, and logs anything it can't answer so the
// admin can see real gaps and grow the knowledge base from real questions.

const supabase = require('../config/db');
const { callGroqJSON } = require('../utils/groqJSON');
const { extractDocText } = require('../utils/extractDocText');

// Groq context can only hold so much — cap any single uploaded document so
// one huge file can't blow the FAQ-generation/AI-answer prompt budget.
const MAX_ARTICLE_CHARS = 40000;

// The prompt tells the model never to use an em/en dash, but instructions
// aren't guarantees - this is the deterministic backstop so one never
// reaches a user regardless of what the model actually outputs.
const stripDashes = (text) => {
  if (typeof text !== 'string') return text;
  return text
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/,\s*,/g, ',')
    .replace(/,\s*\./g, '.');
};

// Knowledge base articles are static text — if an admin writes "you earn
// ₦200 in referral credits" and later changes the referral_credit setting
// to ₦300, that article still says ₦200 forever. To keep numbers/policies
// that admin actually manages live (pricing, referral credit, trial length,
// minimum withdrawal, WhatsApp support number) always current in AI answers
// and generated FAQs, pull them fresh from site_settings on every call and
// tell the model to trust these over anything conflicting in the static text.
const getLiveDataBlock = async () => {
  const { data: rows } = await supabase
    .from('site_settings')
    .select('key, value')
    .in('key', ['plans_json', 'referral_credit', 'trial_days', 'min_withdrawal', 'support_whatsapp', 'support_email', 'coupon_discount_pct']);

  const s = {};
  (rows || []).forEach(r => { s[r.key] = r.value; });

  let plans = {};
  try { plans = typeof s.plans_json === 'string' ? JSON.parse(s.plans_json) : (s.plans_json || {}); } catch (e) {}

  const planLines = Object.entries(plans).map(([id, p]) =>
    `- ${p.name || id}: ₦${Number(p.price || 0).toLocaleString('en-NG')}/month`
  ).join('\n') || '(not configured)';

  return `- Subscription plans and current prices:\n${planLines}
- Free trial length: ${s.trial_days || '7'} days
- Referral credit earned per converted signup: ₦${Number(s.referral_credit || 0).toLocaleString('en-NG')}
- Minimum withdrawal amount: ₦${Number(s.min_withdrawal || 0).toLocaleString('en-NG')}
- Coupon discount percentage (influencer codes): ${s.coupon_discount_pct || 'N/A'}%
- Support WhatsApp: ${s.support_whatsapp || 'not set'}
- Support email: ${s.support_email || 'not set'}`;
};

// ── Admin: Knowledge Base CRUD ────────────────────────────────────────────────
const listArticles = async (req, res) => {
  try {
    const { data, error } = await supabase.from('kb_articles').select('*').order('created_at', { ascending: false });
    if (error) return res.status(500).json({ message: 'Error fetching articles', error: error.message });
    res.json({ articles: data });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

const createArticle = async (req, res) => {
  try {
    const { title, content } = req.body;
    if (!title || !content) return res.status(400).json({ message: 'Title and content are required' });
    const { data, error } = await supabase.from('kb_articles').insert({ title, content }).select().single();
    if (error) return res.status(500).json({ message: 'Error creating article', error: error.message });
    res.json({ message: 'Article added', article: data });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// POST /api/admin/kb-articles/upload — PDF, .docx or .txt, text extracted
// and stored as a new article the same as a manually typed one.
const uploadArticle = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    let text;
    try {
      text = await extractDocText(req.file.buffer, req.file.mimetype, req.file.originalname);
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    text = (text || '').trim();
    if (!text) return res.status(400).json({ message: 'Could not find any readable text in that file' });
    if (text.length > MAX_ARTICLE_CHARS) text = text.slice(0, MAX_ARTICLE_CHARS);

    const title = req.body.title?.trim() || req.file.originalname.replace(/\.[^.]+$/, '');

    const { data, error } = await supabase.from('kb_articles').insert({ title, content: text }).select().single();
    if (error) {
      console.error('[uploadArticle] insert error:', error.message);
      return res.status(500).json({ message: 'Error saving article', error: error.message });
    }

    res.json({ message: `Extracted ${text.length.toLocaleString()} characters from "${req.file.originalname}"`, article: data });
  } catch (err) {
    console.error('[uploadArticle] error:', err.message);
    res.status(500).json({ message: 'Server error processing file' });
  }
};

const updateArticle = async (req, res) => {
  try {
    const { title, content } = req.body;
    const { error } = await supabase.from('kb_articles').update({ title, content, updated_at: new Date() }).eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error updating article', error: error.message });
    res.json({ message: 'Article updated' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

const deleteArticle = async (req, res) => {
  try {
    const { error } = await supabase.from('kb_articles').delete().eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error deleting article', error: error.message });
    res.json({ message: 'Article deleted' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// ── Admin: generate categorized FAQs from the whole knowledge base ───────────
const generateFaqsFromKB = async (req, res) => {
  try {
    const { data: articles } = await supabase.from('kb_articles').select('title, content').order('created_at', { ascending: false });
    if (!articles?.length) return res.status(400).json({ message: 'Add at least one knowledge base article first' });

    const kbText = articles.map(a => `### ${a.title}\n${a.content}`).join('\n\n');
    const liveData = await getLiveDataBlock();

    const prompt = `You are building the FAQ page for VipRemota, a verified remote job platform for Africans. Based on the knowledge base and live platform data below, generate a comprehensive, well-organized FAQ set grouped into logical categories (e.g. "Getting Started", "Subscriptions & Billing", "Job Matching", "Referrals & Earnings", "Trust & Safety", etc, pick categories that actually fit the content given).

LIVE PLATFORM DATA (always accurate as of right now, use these exact figures whenever relevant):
${liveData}

KNOWLEDGE BASE:
${kbText}

Return a JSON object with EXACTLY this shape:
{
  "categories": [
    { "name": "Category Name", "faqs": [ { "q": "Question a real user would ask", "a": "Clear, complete answer grounded in the knowledge base and live data above" } ] }
  ]
}

Rules:
1. Every answer must be traceable to the knowledge base or live platform data above, never invent facts, prices, or policies not present in either.
2. If a number or policy in the knowledge base text conflicts with the Live Platform Data block, ALWAYS use the Live Platform Data value, it is the current source of truth.
3. Write questions the way a real user would type them, natural and specific, not generic.
4. Group related questions together under the same category, aim for 4-10 categories depending on how much content is given, each with 3-8 FAQs.
5. Keep answers concise but complete, 1-4 sentences, no filler.
6. Write answers like a real person typing a quick, direct reply, not like an AI assistant. Plain, natural sentences. Never use an em dash (—) or en dash (–), use a comma, period, or "and"/"but" instead. Avoid stiff AI phrasing like "I'd be happy to help", "Great question", "It's important to note that", "Certainly!", or excessive exclamation points.`;

    const result = await callGroqJSON(prompt, 4000);
    const categories = (Array.isArray(result.categories) ? result.categories : []).map(c => ({
      name: stripDashes(c.name),
      faqs: (c.faqs || []).map(f => ({ q: stripDashes(f.q), a: stripDashes(f.a) })),
    }));

    await supabase.from('site_settings').upsert({
      key: 'generated_faqs_json', value: JSON.stringify(categories), updated_at: new Date(),
    }, { onConflict: 'key' });

    res.json({ message: `Generated ${categories.reduce((s,c)=>s+c.faqs.length,0)} FAQs across ${categories.length} categories`, categories });
  } catch (err) {
    console.error('[generateFaqsFromKB] error:', err.message);
    res.status(500).json({ message: 'Failed to generate FAQs. Please try again.', error: err.message });
  }
};

// ── Admin: unanswered question log ────────────────────────────────────────────
const listUnansweredQuestions = async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('faq_unanswered_log')
      .select('*')
      .eq('resolved', false)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) return res.status(500).json({ message: 'Error fetching questions', error: error.message });
    res.json({ questions: data });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

const resolveUnansweredQuestion = async (req, res) => {
  try {
    const { error } = await supabase.from('faq_unanswered_log').update({ resolved: true }).eq('id', req.params.id);
    if (error) return res.status(500).json({ message: 'Error updating question', error: error.message });
    res.json({ message: 'Marked as resolved' });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

// ── Public: AI Q&A, answers strictly from the knowledge base ─────────────────
const askFaq = async (req, res) => {
  try {
    const { question } = req.body;
    if (!question || !question.trim()) return res.status(400).json({ message: 'Please enter a question' });

    const [{ data: articles }, { data: settingsRows }, liveData] = await Promise.all([
      supabase.from('kb_articles').select('title, content'),
      supabase.from('site_settings').select('key, value').in('key', ['generated_faqs_json', 'faqs_json', 'support_whatsapp']),
      getLiveDataBlock(),
    ]);

    const settings = {};
    (settingsRows || []).forEach(r => { settings[r.key] = r.value; });

    let manualFaqs = [];
    try { manualFaqs = JSON.parse(settings.faqs_json || '[]'); } catch (e) {}
    let generatedFaqs = [];
    try { generatedFaqs = JSON.parse(settings.generated_faqs_json || '[]'); } catch (e) {}

    const kbText = (articles || []).map(a => `### ${a.title}\n${a.content}`).join('\n\n');
    const faqText = [
      ...manualFaqs.map(f => `Q: ${f.q}\nA: ${f.a}`),
      ...generatedFaqs.flatMap(c => c.faqs.map(f => `Q: ${f.q}\nA: ${f.a}`)),
    ].join('\n\n');

    if (!kbText && !faqText) {
      await supabase.from('faq_unanswered_log').insert({ question, user_id: req.user?.id || null });
      return res.json({ answered: false, message: "We don't have enough information to answer that yet." });
    }

    const prompt = `You are VipRemota's support assistant. Answer the user's question using ONLY the knowledge below, never invent facts, prices, or policies that aren't stated.

LIVE PLATFORM DATA (always accurate as of right now, this always overrides any conflicting number in the knowledge base or FAQs below):
${liveData}

KNOWLEDGE BASE:
${kbText || '(none provided)'}

EXISTING FAQs:
${faqText || '(none provided)'}

USER QUESTION: "${question}"

Return a JSON object exactly like this:
{ "addressed": true or false, "answer": "your answer if addressed is true, otherwise empty string" }

Rules:
1. If the question is about pricing, referral credits, trial length, minimum withdrawal, or support contact, answer using the Live Platform Data above, it is always current, even if the knowledge base text below states an older number.
2. Set "addressed" to false if neither the live platform data nor the knowledge base genuinely contains the answer, don't guess or make something up to force an answer.
3. Write like a real support person typing a quick, direct reply, not like an AI assistant. Plain, natural sentences. Never use an em dash (—) or en dash (–), use a comma, period, or "and"/"but" instead. Avoid stiff AI phrasing like "I'd be happy to help", "Great question", "It's important to note that", "Certainly!", or excessive exclamation points. Keep it short and to the point.`;

    const result = await callGroqJSON(prompt, 700);

    if (!result.addressed || !result.answer) {
      await supabase.from('faq_unanswered_log').insert({ question, user_id: req.user?.id || null });
      return res.json({
        answered: false,
        message: "I couldn't find a confident answer to that in our knowledge base.",
        whatsapp: settings.support_whatsapp || null,
      });
    }

    res.json({ answered: true, answer: stripDashes(result.answer) });
  } catch (err) {
    console.error('[askFaq] error:', err.message);
    res.status(500).json({ message: 'Something went wrong answering that. Please try again.' });
  }
};

// ── Public: read categorized generated FAQs ───────────────────────────────────
const getGeneratedFaqs = async (req, res) => {
  try {
    const { data } = await supabase.from('site_settings').select('value').eq('key', 'generated_faqs_json').single();
    let categories = [];
    try { categories = JSON.parse(data?.value || '[]'); } catch (e) {}
    res.json({ categories });
  } catch (err) { res.status(500).json({ message: 'Server error' }); }
};

module.exports = {
  listArticles, createArticle, uploadArticle, updateArticle, deleteArticle,
  generateFaqsFromKB, listUnansweredQuestions, resolveUnansweredQuestion,
  askFaq, getGeneratedFaqs,
};
