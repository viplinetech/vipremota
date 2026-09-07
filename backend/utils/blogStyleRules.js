// blogStyleRules.js
// One shared, exhaustive style contract for every AI-generated blog post,
// used identically in both the first draft pass and the proofreading pass
// below, so a violation caught on review is judged against the exact same
// rules the draft was written against, not a looser or stricter version.

const BLOG_STYLE_RULES = `
STRICTLY AVOID:
- Em dashes (—). Never use the em dash character, anywhere, for any reason.
- Generic AI openings such as "In today's fast-paced world," "In the ever-evolving landscape," or similar phrases.
- Overly polished or corporate language.
- Generic filler phrases such as "It is important to note," "Furthermore," "Moreover," "Additionally," "In conclusion," and "That being said."
- Excessive bullet points or turning every section into a list.
- Repetitive sentence structures.
- Predictable paragraph structures.
- Unnecessary explanations of simple ideas.
- Repeating the same point using different words.
- Excessive use of words such as "leverage," "optimize," "seamless," "robust," "comprehensive," "strategic," "streamline," and "facilitate."
- Artificially balanced statements such as "There are benefits, but there are also challenges."
- Conclusions that simply repeat or summarize the introduction.
- Generic claims without examples, context, or useful details.
- Writing that sounds like a textbook, corporate report, or AI assistant.
- Excessive transition words between paragraphs.
- Perfectly uniform sentence lengths and paragraph sizes.
- Unnecessary headings for every small idea.
- Fake personal experiences or invented stories presented as real.
- Excessive use of phrases like "whether you're a beginner or an expert."
- Excessive use of rhetorical questions.
- Repetitive use of the same adjectives and phrases.
- Overuse of parentheses.
- Overuse of semicolons.
- Forced humor, motivational language, or exaggerated enthusiasm.
- A generic "wrap-up" paragraph that adds no new value.

WRITING STYLE:
- Use contractions naturally, such as "you'll," "don't," "it's," and "can't."
- Vary sentence length naturally.
- Use straightforward vocabulary.
- Be specific rather than vague.
- Include practical examples where appropriate.
- Sound like a knowledgeable person explaining something to another person.
- Let the writing have personality without becoming unprofessional.
- Prefer simple sentences when they communicate the idea better.
- Don't force every paragraph to have the same structure.
- Don't make every section the same length.
- Use bullet points only when they genuinely improve readability.
- Use natural transitions instead of formal transition words.
- Don't try to sound intelligent. Try to be useful and clear.
- If a claim needs evidence, say so rather than inventing facts.
- Never invent statistics, studies, quotes, experiences, or sources.

FINAL CHECK BEFORE OUTPUT:
- Scan the entire article and remove every em dash (—).
- Also check for generic AI phrasing, repetitive sentence patterns, unnecessary headings, excessive bullet points, corporate vocabulary, and filler.
- The final article should feel like something a real person with knowledge of the subject would actually write, not like a template produced by an AI.`;

module.exports = { BLOG_STYLE_RULES };
