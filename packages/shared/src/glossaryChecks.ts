/**
 * Glossary form checks (spec 0088 AC-9): the pure functions the match report
 * (spec 0084 AC-13) and the admin editor share, so the script and the editor
 * can never disagree. Every count matches exactly as the apps match.
 */
import {
  createGlossaryMatcher,
  findGlossaryMatches,
  foldGlossaryText,
  GLOSSARY_SUBSTRING_LOCALES,
  type GlossaryMatcher,
  type GlossaryTerm,
} from "./glossary";
import type { Locale } from "./locale";

/** One text to match, with its fold computed once. */
export interface GlossaryCheckText {
  readonly raw: string;
  readonly folded: string;
}

export const toGlossaryCheckTexts = (texts: readonly string[]): readonly GlossaryCheckText[] =>
  texts.map((raw) => ({ raw, folded: foldGlossaryText(raw).folded }));

const folded = (text: string): string => foldGlossaryText(text).folded;

/** The slugs linked in one text. */
const linkedSlugs = (matcher: GlossaryMatcher, text: string): readonly string[] =>
  findGlossaryMatches(matcher, text).segments.flatMap((segment) =>
    typeof segment === "string" ? [] : [segment.slug],
  );

/**
 * The texts (recipes, each at most once) where `form` alone matches, as
 * "In {n} recipes" shows it. A cheap folded substring check runs first.
 */
export function formOccurrenceCount(
  form: string,
  locale: Locale,
  texts: readonly GlossaryCheckText[],
): number {
  const key = folded(form);
  if (key === "") return 0;
  const matcher = createGlossaryMatcher(
    [{ slug: "probe", name: form, definition: form, forms: [form], learnArticle: null }],
    locale,
  );
  return texts.filter(
    (text) => text.folded.includes(key) && linkedSlugs(matcher, text.raw).length > 0,
  ).length;
}

/**
 * For ja, ko, zh: up to 5 names that hold the form inside a longer word, and
 * for ko, space separated instruction words that hold it after their start.
 */
export function longerWordsForForm(
  form: string,
  locale: Locale,
  names: readonly string[],
  texts: readonly GlossaryCheckText[],
): readonly string[] {
  const key = folded(form);
  if (key === "") return [];
  const inNames = names.filter((name) => {
    const f = folded(name);
    return f !== key && f.includes(key);
  });
  const inWords =
    locale === "ko"
      ? texts.flatMap((text) =>
          text.folded
            .split(/[\s.,;:!?()"“”]+/u)
            .filter((word) => word.includes(key) && !word.startsWith(key)),
        )
      : [];
  return [...new Set([...inNames, ...inWords])].slice(0, 5);
}

/**
 * Per slug, the texts each term links in, every term competing (first
 * occurrence, longest form first), exactly as the apps match.
 */
export function termLinkCounts(
  terms: readonly GlossaryTerm[],
  locale: Locale,
  texts: readonly GlossaryCheckText[],
): ReadonlyMap<string, number> {
  const matcher = createGlossaryMatcher(terms, locale);
  return texts.reduce<ReadonlyMap<string, number>>(
    (acc, text) =>
      linkedSlugs(matcher, text.raw).reduce(
        (inner, slug) => new Map(inner).set(slug, (inner.get(slug) ?? 0) + 1),
        acc,
      ),
    new Map(),
  );
}

/** The texts the term `slug` links in, with every other term in `terms` competing. */
export const termLinkCount = (
  terms: readonly GlossaryTerm[],
  locale: Locale,
  texts: readonly GlossaryCheckText[],
  slug: string,
): number => termLinkCounts(terms, locale, texts).get(slug) ?? 0;

// One locale's editor check (AC-9) ----------------------------------------------

export interface GlossaryFormCheck {
  readonly form: string;
  /** "In {n} recipes": the form alone. */
  readonly count: number;
  /** ja, ko, zh only: up to 5 longer words that hold the form. */
  readonly insideLonger: readonly string[];
}

export interface GlossaryLocaleCheck {
  /** "Links in {n} recipes"; null for "Never links" (no forms, or Link in text off). */
  readonly linksIn: number | null;
  readonly forms: readonly GlossaryFormCheck[];
}

/** The slug the term on screen competes under; no saved slug can hold a space. */
export const GLOSSARY_DRAFT_SLUG = "draft term";

/**
 * Every AC-9 result for one locale. `otherTerms` are the other linkable terms
 * in that locale as saved; this term counts as it is on screen.
 */
export function checkGlossaryLocale(input: {
  readonly locale: Locale;
  readonly forms: readonly string[];
  readonly linkInText: boolean;
  readonly otherTerms: readonly GlossaryTerm[];
  readonly texts: readonly GlossaryCheckText[];
  /** Recipe and ingredient names in that locale (only read for ja, ko, zh). */
  readonly names: readonly string[];
}): GlossaryLocaleCheck {
  const substring = GLOSSARY_SUBSTRING_LOCALES.includes(input.locale);
  const forms = input.forms.map((form) => ({
    form,
    count: formOccurrenceCount(form, input.locale, input.texts),
    insideLonger: substring ? longerWordsForForm(form, input.locale, input.names, input.texts) : [],
  }));
  const linksIn =
    input.forms.length === 0 || !input.linkInText
      ? null
      : termLinkCount(
          [
            ...input.otherTerms,
            {
              slug: GLOSSARY_DRAFT_SLUG,
              name: GLOSSARY_DRAFT_SLUG,
              definition: GLOSSARY_DRAFT_SLUG,
              forms: input.forms,
              learnArticle: null,
            },
          ],
          input.locale,
          input.texts,
          GLOSSARY_DRAFT_SLUG,
        );
  return { linksIn, forms };
}
