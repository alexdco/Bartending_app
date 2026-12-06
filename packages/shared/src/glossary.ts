/**
 * Technique glossary links (spec 0084): the glossary read and the pure
 * matcher both apps use to mark technique terms in recipe instructions and
 * Learn articles. No UI and no side effects beyond the one read.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { isMocktailsHiddenLearnCategory } from "./learnArticles";
import type { Locale } from "./locale";

/** The published Learn article a term's Read more opens (AC-6). */
export interface GlossaryLearnArticle {
  readonly id: string;
  /** The English title, for the web article slug. */
  readonly title: string;
  /** `learn_articles.category`, also the URL segment. */
  readonly category: string;
}

/** One term linkable in one locale, as `fetch_glossary` returns it (AC-5). */
export interface GlossaryTerm {
  readonly slug: string;
  /** The localized name, the popover or sheet heading. */
  readonly name: string;
  readonly definition: string;
  /** Every way the term is written in that locale's text, as stored. */
  readonly forms: readonly string[];
  /** Null when no published article is attached. */
  readonly learnArticle: GlossaryLearnArticle | null;
}

export type GlossaryResult =
  | { readonly ok: true; readonly value: readonly GlossaryTerm[] }
  | { readonly ok: false; readonly error: "unknown"; readonly cause?: unknown };

/** Locales matched as plain substrings: no spaces in ja and zh, Korean particles attach to words (AC-3). */
export const GLOSSARY_SUBSTRING_LOCALES: readonly Locale[] = ["ja", "ko", "zh"];

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const toLearnArticle = (raw: unknown): GlossaryLearnArticle | null => {
  if (raw === null || typeof raw !== "object") return null;
  const { id, title, category } = raw as Record<string, unknown>;
  return isNonEmptyString(id) && isNonEmptyString(title) && isNonEmptyString(category)
    ? { id, title, category }
    : null;
};

/**
 * One raw `fetch_glossary` row to a term, or null when it is malformed
 * (missing slug, name, definition, or any form). A bad row is dropped alone
 * so the rest still link (AC-10).
 */
export function toGlossaryTerm(row: unknown): GlossaryTerm | null {
  if (row === null || typeof row !== "object") return null;
  const { slug, name, definition, forms, learn_article } = row as Record<string, unknown>;
  if (!isNonEmptyString(slug) || !isNonEmptyString(name) || !isNonEmptyString(definition)) {
    return null;
  }
  const validForms = Array.isArray(forms) ? forms.filter(isNonEmptyString) : [];
  if (validForms.length === 0) return null;
  return { slug, name, definition, forms: validForms, learnArticle: toLearnArticle(learn_article) };
}

/**
 * Reads the terms linkable in `locale`. Never throws: a read failure is an
 * explicit error result, and the caller renders plain text (AC-10).
 */
export async function fetchGlossary(
  client: SupabaseClient<Database>,
  locale: Locale,
): Promise<GlossaryResult> {
  try {
    const { data, error } = await client.rpc("fetch_glossary", { p_locale: locale });
    if (error) return { ok: false, error: "unknown", cause: error };
    const rows: readonly unknown[] = Array.isArray(data) ? data : [];
    const value = rows.map(toGlossaryTerm).filter((term): term is GlossaryTerm => term !== null);
    return { ok: true, value };
  } catch (cause) {
    return { ok: false, error: "unknown", cause };
  }
}

// Folding (AC-3) -------------------------------------------------------------

export interface FoldedText {
  readonly folded: string;
  /**
   * For each folded UTF-16 index, the original index it came from. One extra
   * last entry equals the original length, so a match ending at the folded
   * end maps back cleanly.
   */
  readonly toOriginal: readonly number[];
}

const CURLY_APOSTROPHES = /[‘’ʼ]/g;
const WHITESPACE = /^\s+$/u;
/**
 * A base character with the combining marks after it, so NFC composes within
 * one unit and every folded character maps back to where its unit starts.
 * Conjoining Hangul jamo stay together for the same reason.
 */
const FOLD_UNITS = /[ᄀ-ᅟ][ᅠ-ᇿ]+\p{M}*|[^]\p{M}*/gu;

/**
 * The one shared fold for text and forms: NFC, curly apostrophes to `'`, any
 * whitespace run (no break spaces included) to one space, then lowercase.
 */
export function foldGlossaryText(text: string): FoldedText {
  const units = [...text.matchAll(FOLD_UNITS)];
  const pieces = units.reduce<{
    readonly parts: readonly (readonly [string, number])[];
    readonly inSpace: boolean;
  }>(
    (acc, match) => {
      const unit = match[0];
      const start = match.index ?? 0;
      if (WHITESPACE.test(unit)) {
        return acc.inSpace ? acc : { parts: [...acc.parts, [" ", start] as const], inSpace: true };
      }
      const folded = unit.normalize("NFC").replace(CURLY_APOSTROPHES, "'").toLowerCase();
      return { parts: [...acc.parts, [folded, start] as const], inSpace: false };
    },
    { parts: [], inSpace: false },
  ).parts;
  const folded = pieces.map(([piece]) => piece).join("");
  const toOriginal = [
    ...pieces.flatMap(([piece, start]) => Array.from({ length: piece.length }, () => start)),
    text.length,
  ];
  return { folded, toOriginal };
}

// Matching (AC-3) ------------------------------------------------------------

interface MatcherForm {
  readonly folded: string;
  readonly slug: string;
}

export interface GlossaryMatcher {
  readonly locale: Locale;
  /** False for ja, ko, zh: plain substring matching. */
  readonly wordBoundaries: boolean;
  /** Folded forms by their first UTF-16 unit, longest first. */
  readonly formsByFirstUnit: ReadonlyMap<string, readonly MatcherForm[]>;
}

export type GlossarySegment = string | { readonly slug: string; readonly text: string };

export interface GlossaryMatchResult {
  /** Plain text and term segments; joined, they give back the input exactly. */
  readonly segments: readonly GlossarySegment[];
  /** The slugs linked so far, this text's included, for the next text of the same article. */
  readonly linked: ReadonlySet<string>;
}

/** Built once per term list and locale (`useMemo` or React `cache`), not per render. */
export function createGlossaryMatcher(
  terms: readonly GlossaryTerm[],
  locale: Locale,
): GlossaryMatcher {
  const forms = terms
    .flatMap((term) =>
      term.forms.map((form) => ({ folded: foldGlossaryText(form).folded, slug: term.slug })),
    )
    .filter((form) => form.folded.length > 0)
    .sort((a, b) => b.folded.length - a.folded.length);
  const formsByFirstUnit = forms.reduce<Map<string, MatcherForm[]>>((map, form) => {
    const key = form.folded[0] ?? "";
    return map.set(key, [...(map.get(key) ?? []), form]);
  }, new Map());
  return {
    locale,
    wordBoundaries: !GLOSSARY_SUBSTRING_LOCALES.includes(locale),
    formsByFirstUnit,
  };
}

const WORD_CHAR = /[\p{L}\p{N}\p{M}]/u;

const codePointBefore = (text: string, index: number): string => {
  if (index <= 0) return "";
  const low = text.charCodeAt(index - 1);
  const isLowSurrogate = low >= 0xdc00 && low <= 0xdfff;
  return isLowSurrogate && index >= 2 ? text.slice(index - 2, index) : text.slice(index - 1, index);
};

const codePointAt = (text: string, index: number): string => {
  const point = text.codePointAt(index);
  return point === undefined ? "" : String.fromCodePoint(point);
};

const isWordChar = (char: string): boolean => char !== "" && WORD_CHAR.test(char);

interface FoundMatch {
  readonly start: number;
  readonly end: number;
  readonly slug: string;
}

/**
 * Scan left to right: at each position the longest form of a term not yet
 * linked wins, and the scan jumps past it, so matches never overlap. The
 * loop state is local to this call.
 */
const scan = (
  matcher: GlossaryMatcher,
  folded: string,
  linked: ReadonlySet<string>,
): { readonly found: readonly FoundMatch[]; readonly linked: ReadonlySet<string> } => {
  let position = 0;
  let currentLinked = linked;
  let currentFound: readonly FoundMatch[] = [];
  while (position < folded.length) {
    const candidates = matcher.formsByFirstUnit.get(folded[position] ?? "") ?? [];
    const atBoundaryStart =
      !matcher.wordBoundaries || !isWordChar(codePointBefore(folded, position));
    const match = atBoundaryStart
      ? candidates.find(
          (form) =>
            !currentLinked.has(form.slug) &&
            folded.startsWith(form.folded, position) &&
            (!matcher.wordBoundaries ||
              !isWordChar(codePointAt(folded, position + form.folded.length))),
        )
      : undefined;
    if (match) {
      const end = position + match.folded.length;
      currentFound = [...currentFound, { start: position, end, slug: match.slug }];
      currentLinked = new Set([...currentLinked, match.slug]);
      position = end;
    } else {
      position += 1;
    }
  }
  return { found: currentFound, linked: currentLinked };
};

/**
 * Splits `text` into plain and term segments. Each term links at its first
 * occurrence only; slugs in `alreadyLinked` stay plain (a Learn article
 * threads this through its text nodes). The text itself never changes.
 */
export function findGlossaryMatches(
  matcher: GlossaryMatcher,
  text: string,
  alreadyLinked: ReadonlySet<string> = new Set(),
): GlossaryMatchResult {
  if (matcher.formsByFirstUnit.size === 0 || text.length === 0) {
    return { segments: text.length > 0 ? [text] : [], linked: alreadyLinked };
  }
  const { folded, toOriginal } = foldGlossaryText(text);
  const { found, linked } = scan(matcher, folded, alreadyLinked);
  const ranges = found
    .map((m) => ({
      start: toOriginal[m.start] ?? 0,
      end: toOriginal[m.end] ?? text.length,
      slug: m.slug,
    }))
    .filter((range) => range.end > range.start);
  const { segments, cursor } = ranges.reduce<{
    readonly segments: readonly GlossarySegment[];
    readonly cursor: number;
  }>(
    (acc, range) => ({
      segments: [
        ...acc.segments,
        ...(range.start > acc.cursor ? [text.slice(acc.cursor, range.start)] : []),
        { slug: range.slug, text: text.slice(range.start, range.end) },
      ],
      cursor: range.end,
    }),
    { segments: [], cursor: 0 },
  );
  const tail = cursor < text.length ? [text.slice(cursor)] : [];
  return { segments: [...segments, ...tail], linked };
}

/** The terms by slug, for rendering a term segment's popover or sheet. */
export const indexGlossaryTerms = (
  terms: readonly GlossaryTerm[],
): ReadonlyMap<string, GlossaryTerm> => new Map(terms.map((term) => [term.slug, term]));

// Learn and Read more (AC-6, AC-7) -------------------------------------------

/** Learn bodies are English only until feature 64, so they are matched as `en` (AC-4). */
export const GLOSSARY_LEARN_LOCALE: Locale = "en";

/**
 * The terms that may link inside one Learn article: a term whose Read more
 * is this very article is removed before matching (AC-7).
 */
export const withoutGlossaryArticle = (
  terms: readonly GlossaryTerm[],
  articleId: string,
): readonly GlossaryTerm[] => terms.filter((term) => term.learnArticle?.id !== articleId);

/**
 * The article a term's Read more opens, or null when it shows no Read more:
 * no published article, or a spirits, wine, or beer article in mocktails only
 * mode (AC-6). Published is already decided in SQL.
 */
export const glossaryReadMoreArticle = (
  term: GlossaryTerm,
  mocktailsOnly: boolean,
): GlossaryLearnArticle | null =>
  term.learnArticle !== null &&
  !(mocktailsOnly && isMocktailsHiddenLearnCategory(term.learnArticle.category))
    ? term.learnArticle
    : null;
