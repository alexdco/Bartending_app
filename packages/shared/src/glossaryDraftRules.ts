/**
 * The prompt rules every glossary draft is written under (spec 0088 AC-8,
 * AC-14): the offline draft-glossary-terms script and the
 * draft-glossary-translations Edge Function both use them. The Edge Function
 * can't import this package, so it keeps a hand copy in glossary-draft.ts,
 * and glossary-draft.test.ts fails when the two differ.
 */

export const GLOSSARY_DRAFT_RULES: readonly string[] = [
  "name: the name bartenders use in that language, short, as a heading, at most 60 characters.",
  "definition: what the technique is and why it is done, in one or two plain sentences, at most 280 characters, written for a home bartender. It must be alcohol neutral: true for any drink, alcoholic or not, never naming a spirit, wine, or beer as required. Use the language's usual punctuation, no dashes, no marketing tone. In Korean, Japanese, and Chinese use the usual polite written style of recipe text.",
  "forms: every way this technique is written in that language's recipe instructions you are shown, copied exactly as it appears there (inflections, plurals, conjugations, spelling variants), lowercase unless the language has no case. A form must be the technique words only, never with a particle, article, or object attached unless the language writes them as one word. Each form is at most 40 characters.",
  "For Japanese, Korean, and Chinese, every form must be at least 2 characters and must not be a piece of a common unrelated word.",
  "Only list forms that really mean this technique. Leave forms empty for a language whose instructions you are shown never write it, or when you are shown no instructions in that language.",
];

/** The rules as prompt lines. */
export const glossaryDraftRulesText = (): string =>
  GLOSSARY_DRAFT_RULES.map((rule) => `- ${rule}`).join("\n");
