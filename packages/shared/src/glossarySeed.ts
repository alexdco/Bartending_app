/**
 * Technique glossary content pipeline (spec 0084 AC-13): the pure parts of
 * the candidate scan, the reviewed proposals checks, the seed SQL, and the
 * match report. The scripts in `scripts/` do the reads and writes; nothing
 * here touches the network or the file system.
 */
import { z } from "zod/v4";
import {
  createGlossaryMatcher,
  findGlossaryMatches,
  foldGlossaryText,
  GLOSSARY_SUBSTRING_LOCALES,
  type GlossaryTerm,
} from "./glossary";
import { sqlLiteral } from "./ingredientSubstituteProposals";
import { SUPPORTED_LOCALES, type Locale } from "./locale";

// Candidate scan --------------------------------------------------------------

/** One English technique phrase the scan looks for, before you approve it. */
export interface GlossaryCandidate {
  readonly slug: string;
  readonly name: string;
  /** English surface forms, matched like the apps match them. */
  readonly forms: readonly string[];
}

/**
 * The starting vocabulary for the scan. It is deliberately wide: you approve
 * 20 to 30 of these, and the uncovered phrase list in the candidates file
 * shows anything common this list missed. No two forms fold to the same text.
 */
export const GLOSSARY_CANDIDATES: readonly GlossaryCandidate[] = [
  {
    slug: "dry-shake",
    name: "Dry shake",
    forms: ["dry shake", "dry-shake", "dry shaken", "dry shaking", "dry-shaking", "dry shook"],
  },
  { slug: "reverse-dry-shake", name: "Reverse dry shake", forms: ["reverse dry shake"] },
  { slug: "whip-shake", name: "Whip shake", forms: ["whip shake", "whip-shake", "whip"] },
  { slug: "shake", name: "Shake", forms: ["shake", "shaken", "shaking", "shakes"] },
  { slug: "stir", name: "Stir", forms: ["stir", "stirred", "stirring", "stirs"] },
  { slug: "build", name: "Build", forms: ["build", "built", "building"] },
  { slug: "muddle", name: "Muddle", forms: ["muddle", "muddled", "muddling", "muddles"] },
  {
    slug: "double-strain",
    name: "Double strain",
    forms: [
      "double strain",
      "double-strain",
      "double strained",
      "double-strained",
      "double straining",
    ],
  },
  {
    slug: "fine-strain",
    name: "Fine strain",
    forms: ["fine strain", "fine-strain", "fine strained", "fine-strained", "fine straining"],
  },
  { slug: "strain", name: "Strain", forms: ["strain", "strained", "straining", "strains"] },
  { slug: "float", name: "Float", forms: ["float", "floated", "floating", "floats"] },
  { slug: "layer", name: "Layer", forms: ["layer", "layered", "layering", "layers"] },
  {
    slug: "back-of-a-spoon",
    name: "Pour over the back of a spoon",
    forms: ["back of a spoon", "back of the spoon", "back of a bar spoon", "back of a barspoon"],
  },
  { slug: "rim", name: "Rim", forms: ["rim", "rimmed", "rimming", "rims"] },
  { slug: "express", name: "Express", forms: ["express", "expressed", "expressing"] },
  { slug: "twist", name: "Twist", forms: ["twist", "twists"] },
  { slug: "zest", name: "Zest", forms: ["zest", "zested", "zesting"] },
  { slug: "flame", name: "Flame", forms: ["flame", "flamed", "flaming"] },
  { slug: "blend", name: "Blend", forms: ["blend", "blended", "blending", "blender"] },
  { slug: "swizzle", name: "Swizzle", forms: ["swizzle", "swizzled", "swizzling"] },
  { slug: "roll", name: "Roll", forms: ["roll", "rolled", "rolling"] },
  { slug: "throw", name: "Throw", forms: ["throw", "thrown", "throwing"] },
  {
    slug: "top",
    name: "Top with",
    forms: ["top with", "topped with", "top up", "topped up", "top off", "topped off"],
  },
  { slug: "rinse", name: "Rinse", forms: ["rinse", "rinsed", "rinsing"] },
  { slug: "chill", name: "Chill", forms: ["chill", "chilled", "chilling"] },
  { slug: "frappe", name: "Frappé", forms: ["frappe", "frappé"] },
  { slug: "dash", name: "Dash", forms: ["dash", "dashes"] },
  { slug: "splash", name: "Splash", forms: ["splash"] },
  { slug: "garnish", name: "Garnish", forms: ["garnish", "garnished", "garnishing"] },
  { slug: "wheel", name: "Wheel", forms: ["wheel", "wheels"] },
  { slug: "wedge", name: "Wedge", forms: ["wedge", "wedges"] },
  { slug: "peel", name: "Peel", forms: ["peel", "peeled"] },
  { slug: "infuse", name: "Infuse", forms: ["infuse", "infused", "infusing", "infusion"] },
  { slug: "steep", name: "Steep", forms: ["steep", "steeped", "steeping"] },
  { slug: "macerate", name: "Macerate", forms: ["macerate", "macerated", "macerating"] },
  { slug: "dilution", name: "Dilution", forms: ["dilute", "diluted", "dilution"] },
  { slug: "neat", name: "Neat", forms: ["neat"] },
  { slug: "on-the-rocks", name: "On the rocks", forms: ["on the rocks"] },
  { slug: "straight-up", name: "Straight up", forms: ["straight up", "served up"] },
  { slug: "crushed-ice", name: "Crushed ice", forms: ["crushed ice"] },
  { slug: "cracked-ice", name: "Cracked ice", forms: ["cracked ice"] },
  { slug: "shaved-ice", name: "Shaved ice", forms: ["shaved ice"] },
  { slug: "smoke", name: "Smoke", forms: ["smoke", "smoked", "smoking"] },
  { slug: "spritz", name: "Spritz", forms: ["spritz", "mist", "atomize", "atomizer"] },
  { slug: "jigger", name: "Jigger", forms: ["jigger", "jiggers"] },
  { slug: "bar-spoon", name: "Bar spoon", forms: ["bar spoon", "barspoon", "bar-spoon"] },
  { slug: "shaker", name: "Shaker", forms: ["shaker", "cocktail shaker", "boston shaker"] },
  { slug: "mixing-glass", name: "Mixing glass", forms: ["mixing glass"] },
  {
    slug: "hawthorne-strainer",
    name: "Hawthorne strainer",
    forms: ["hawthorne strainer", "strainer"],
  },
  { slug: "julep-strainer", name: "Julep strainer", forms: ["julep strainer"] },
  { slug: "muddler", name: "Muddler", forms: ["muddler"] },
];

/** One text the scan or the report reads: a recipe's instructions. */
export interface GlossaryScanText {
  readonly recipeName: string;
  readonly text: string;
}

export interface GlossaryCandidateCount {
  readonly slug: string;
  readonly name: string;
  readonly forms: readonly string[];
  /** Recipes in which this candidate would link (first occurrence, longest form wins). */
  readonly recipes: number;
  /** Per form, the recipes whose first occurrence was written that way. */
  readonly formCounts: Readonly<Record<string, number>>;
  /** Up to three recipe names, for a quick look. */
  readonly examples: readonly string[];
}

const asTerms = (candidates: readonly GlossaryCandidate[]): readonly GlossaryTerm[] =>
  candidates.map((candidate) => ({
    slug: candidate.slug,
    name: candidate.name,
    definition: candidate.name,
    forms: candidate.forms,
    learnArticle: null,
  }));

const folded = (text: string): string => foldGlossaryText(text).folded;

/** The term segments of one text, matched exactly as the apps match them. */
const termSegments = (
  matcher: ReturnType<typeof createGlossaryMatcher>,
  text: string,
): readonly { readonly slug: string; readonly text: string }[] =>
  findGlossaryMatches(matcher, text).segments.flatMap((segment) =>
    typeof segment === "string" ? [] : [segment],
  );

/**
 * Counts, per candidate, the recipes it would link in, all candidates
 * matched together so the longest form wins as it does at runtime. Sorted
 * by recipe count, most first.
 */
export function countGlossaryCandidates(
  candidates: readonly GlossaryCandidate[],
  texts: readonly GlossaryScanText[],
  locale: Locale = "en",
): readonly GlossaryCandidateCount[] {
  const matcher = createGlossaryMatcher(asTerms(candidates), locale);
  const hits = texts.flatMap((entry) =>
    termSegments(matcher, entry.text).map((segment) => ({
      slug: segment.slug,
      form: folded(segment.text),
      recipeName: entry.recipeName,
    })),
  );
  return candidates
    .map((candidate) => {
      const own = hits.filter((hit) => hit.slug === candidate.slug);
      const formCounts = Object.fromEntries(
        candidate.forms.map((form) => [
          form,
          own.filter((hit) => hit.form === folded(form)).length,
        ]),
      );
      return {
        slug: candidate.slug,
        name: candidate.name,
        forms: candidate.forms,
        recipes: own.length,
        formCounts,
        examples: own.slice(0, 3).map((hit) => hit.recipeName),
      };
    })
    .sort((a, b) => b.recipes - a.recipes || a.slug.localeCompare(b.slug));
}

export interface GlossaryPhraseCount {
  readonly text: string;
  readonly recipes: number;
}

/** Common words that never name a technique on their own. */
const SCAN_STOPWORDS: ReadonlySet<string> = new Set(
  (
    "a about add added adding after all also an and any are as at be been before but by can " +
    "cl cm for from fresh glass glasses half if in inch inches into is it its large let little " +
    "ml more of off on one or oz over pour poured pouring place serve served small some " +
    "take than that the then this through to together two until up use very well when " +
    "while with without you your few each other more most slowly gently quickly about just " +
    "remaining mixture drink drinks cocktail cup cups ice cubes cube seconds minutes " +
    "three four five full top"
  ).split(" "),
);

const tokens = (text: string): readonly string[] =>
  folded(text)
    .split(/[^\p{L}\p{N}'-]+/u)
    .map((token) => token.replace(/^['-]+|['-]+$/g, ""))
    .filter((token) => token.length > 1 && !/^\d+$/.test(token));

/**
 * Frequent single words and word pairs in the texts that no candidate form
 * covers, so you can spot a technique the starting list missed. Words in
 * `exclude` (ingredient name words) and stopwords are skipped.
 */
export function uncoveredGlossaryPhrases(
  candidates: readonly GlossaryCandidate[],
  texts: readonly GlossaryScanText[],
  exclude: ReadonlySet<string>,
  limit = 40,
): {
  readonly words: readonly GlossaryPhraseCount[];
  readonly pairs: readonly GlossaryPhraseCount[];
} {
  const covered = new Set(candidates.flatMap((candidate) => candidate.forms.flatMap(tokens)));
  const skip = (word: string): boolean =>
    SCAN_STOPWORDS.has(word) || exclude.has(word) || covered.has(word);
  const perText = texts.map((entry) => {
    const words = tokens(entry.text);
    const pairs = words
      .slice(1)
      .map((word, i) => [words[i] ?? "", word] as const)
      .filter(([first, second]) => !skip(first) && !skip(second))
      .map(([first, second]) => `${first} ${second}`);
    return { words: new Set(words.filter((word) => !skip(word))), pairs: new Set(pairs) };
  });
  const rank = (sets: readonly ReadonlySet<string>[]): readonly GlossaryPhraseCount[] => {
    const counts = sets.reduce<ReadonlyMap<string, number>>(
      (acc, set) =>
        [...set].reduce((inner, text) => new Map(inner).set(text, (inner.get(text) ?? 0) + 1), acc),
      new Map(),
    );
    return [...counts]
      .map(([text, recipes]) => ({ text, recipes }))
      .filter((count) => count.recipes > 1)
      .sort((a, b) => b.recipes - a.recipes || a.text.localeCompare(b.text))
      .slice(0, limit);
  };
  return { words: rank(perText.map((t) => t.words)), pairs: rank(perText.map((t) => t.pairs)) };
}

/** Lowercased words of the names given, for `uncoveredGlossaryPhrases`'s exclude set. */
export const nameWords = (names: readonly string[]): ReadonlySet<string> =>
  new Set(names.flatMap(tokens));

// Reviewed proposals ----------------------------------------------------------

/** One term in one locale, as drafted and then reviewed. */
export interface GlossaryLocaleEntry {
  readonly name: string;
  readonly definition: string;
  readonly forms: readonly string[];
}

/** One term in the proposals file you review (AC-13). */
export interface GlossaryProposal {
  readonly slug: string;
  readonly reviewed: boolean;
  readonly link_in_text: boolean;
  readonly learn_article_id: string | null;
  /** For your review only; the seed reads the id. */
  readonly learn_article_title: string | null;
  readonly locales: Readonly<Partial<Record<Locale, GlossaryLocaleEntry>>>;
}

const LocaleEntrySchema = z.object({
  name: z.string(),
  definition: z.string(),
  forms: z.array(z.string()),
});

const ProposalSchema = z.object({
  slug: z.string(),
  reviewed: z.boolean(),
  link_in_text: z.boolean(),
  learn_article_id: z.string().nullable(),
  learn_article_title: z.string().nullable(),
  locales: z.partialRecord(z.enum(SUPPORTED_LOCALES), LocaleEntrySchema),
});

const ProposalsFileSchema = z.array(ProposalSchema);

/** The database's slug rule (AC-12). */
const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Character count by code point, as Postgres `char_length` counts. */
const charLength = (text: string): number => [...text].length;

export type GlossaryProposalsValidation =
  | {
      readonly ok: true;
      readonly entries: readonly GlossaryProposal[];
      readonly unreviewed: readonly string[];
      readonly warnings: readonly string[];
    }
  | { readonly ok: false; readonly errors: readonly string[] };

const localeEntries = (
  proposal: GlossaryProposal,
): readonly (readonly [Locale, GlossaryLocaleEntry])[] =>
  SUPPORTED_LOCALES.flatMap((locale) => {
    const entry = proposal.locales[locale];
    return entry ? [[locale, entry] as const] : [];
  });

const entryErrors = (
  proposal: GlossaryProposal,
  knownArticleIds: ReadonlySet<string>,
): readonly string[] => {
  const at = `"${proposal.slug}"`;
  const slugErrors =
    SLUG_FORMAT.test(proposal.slug) && charLength(proposal.slug) <= 60
      ? []
      : [`${at}: slug must be lowercase kebab case, 1 to 60 characters.`];
  const enErrors = proposal.locales.en ? [] : [`${at}: has no en row.`];
  const articleErrors =
    proposal.learn_article_id === null || knownArticleIds.has(proposal.learn_article_id)
      ? []
      : [`${at}: learn_article_id ${proposal.learn_article_id} is not a Learn article.`];
  const localeErrors = localeEntries(proposal).flatMap(([locale, entry]) => {
    const where = `${at} ${locale}`;
    const name = charLength(entry.name.trim());
    const definition = charLength(entry.definition.trim());
    return [
      ...(name >= 1 && name <= 60 ? [] : [`${where}: name must be 1 to 60 characters.`]),
      ...(definition >= 1 && definition <= 280
        ? []
        : [`${where}: definition must be 1 to 280 characters (it is ${definition}).`]),
      ...entry.forms.flatMap((form) => [
        ...(form === form.trim() && charLength(form) >= 1 && charLength(form) <= 40
          ? []
          : [`${where}: form "${form}" must be trimmed and 1 to 40 characters.`]),
        ...(GLOSSARY_SUBSTRING_LOCALES.includes(locale) && charLength(form) < 2
          ? [`${where}: form "${form}" is shorter than 2 characters.`]
          : []),
      ]),
    ];
  });
  return [...slugErrors, ...enErrors, ...articleErrors, ...localeErrors];
};

/** Forms in one locale that fold to the same text, across every term (AC-13). */
const collidingForms = (entries: readonly GlossaryProposal[]): readonly string[] =>
  SUPPORTED_LOCALES.flatMap((locale) => {
    const owners = entries.flatMap((proposal) =>
      (proposal.locales[locale]?.forms ?? []).map((form) => ({
        key: folded(form),
        label: `"${form}" (${proposal.slug})`,
      })),
    );
    const byKey = owners.reduce<ReadonlyMap<string, readonly string[]>>(
      (acc, owner) => new Map(acc).set(owner.key, [...(acc.get(owner.key) ?? []), owner.label]),
      new Map(),
    );
    return [...byKey.values()]
      .filter((labels) => labels.length > 1)
      .map((labels) => `${locale}: ${labels.join(" and ")} are the same after folding.`);
  });

/**
 * Checks the proposals file before any SQL is written. Refuses when a
 * reviewed term has no `en` row, when two forms in one locale fold to the
 * same text, when a `ja`, `ko`, or `zh` form is shorter than 2 characters
 * (AC-13), or when a value breaks a database rule (AC-12). Terms not marked
 * reviewed are skipped and listed.
 */
export function validateGlossaryProposals(
  raw: unknown,
  knownArticleIds: ReadonlySet<string>,
): GlossaryProposalsValidation {
  const parsed = ProposalsFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  const all: readonly GlossaryProposal[] = parsed.data;
  const entries = all.filter((proposal) => proposal.reviewed);
  const unreviewed = all.filter((proposal) => !proposal.reviewed).map((p) => p.slug);
  const slugs = entries.map((proposal) => proposal.slug);
  const duplicateSlugs = [...new Set(slugs.filter((slug, i) => slugs.indexOf(slug) !== i))].map(
    (slug) => `"${slug}" appears more than once.`,
  );
  const errors = [
    ...duplicateSlugs,
    ...entries.flatMap((proposal) => entryErrors(proposal, knownArticleIds)),
    ...collidingForms(entries),
  ];
  if (errors.length > 0) return { ok: false, errors };
  const warnings = entries.flatMap((proposal) =>
    localeEntries(proposal)
      .filter(([, entry]) => entry.forms.length === 0)
      .map(([locale]) => `"${proposal.slug}" ${locale}: no forms, so it never links there.`),
  );
  return { ok: true, entries, unreviewed, warnings };
}

// Seed SQL --------------------------------------------------------------------

const valuesList = (rows: readonly string[]): string => rows.map((row) => `    ${row}`).join(",\n");

/**
 * The seed migration body: replaces every glossary row (the tracer included)
 * with the reviewed terms, in one transaction. A Read more article missing
 * from the database (a fresh local reset) becomes null instead of failing.
 */
export function buildGlossarySeedSql(entries: readonly GlossaryProposal[]): string {
  const sorted = [...entries].sort((a, b) => a.slug.localeCompare(b.slug));
  const termRows = sorted.map((proposal) => {
    const article =
      proposal.learn_article_id === null
        ? "null::uuid"
        : `(select a.id from public.learn_articles a where a.id = ${sqlLiteral(proposal.learn_article_id)}::uuid)`;
    return `(${sqlLiteral(proposal.slug)}, ${proposal.link_in_text}, ${article})`;
  });
  const translationRows = sorted.flatMap((proposal) =>
    localeEntries(proposal).map(
      ([locale, entry]) =>
        `(${sqlLiteral(proposal.slug)}, ${sqlLiteral(locale)}, ${sqlLiteral(entry.name.trim())}, ${sqlLiteral(entry.definition.trim())})`,
    ),
  );
  const formRows = sorted.flatMap((proposal) =>
    localeEntries(proposal).flatMap(([locale, entry]) =>
      [...entry.forms]
        .sort((a, b) => a.localeCompare(b))
        .map(
          (form) => `(${sqlLiteral(proposal.slug)}, ${sqlLiteral(locale)}, ${sqlLiteral(form)})`,
        ),
    ),
  );
  return [
    "begin;",
    "",
    "-- Every glossary row is seed only, so the reviewed file replaces them all",
    "-- (translations and forms cascade).",
    "delete from public.glossary_terms;",
    "",
    "insert into public.glossary_terms (slug, link_in_text, learn_article_id)",
    "select v.slug, v.link_in_text, v.learn_article_id",
    "from (values",
    valuesList(termRows),
    ") as v (slug, link_in_text, learn_article_id);",
    "",
    "insert into public.glossary_term_translations (term_id, locale, name, definition)",
    "select t.id, v.locale, v.name, v.definition",
    "from (values",
    valuesList(translationRows),
    ") as v (slug, locale, name, definition)",
    "join public.glossary_terms t on t.slug = v.slug;",
    ...(formRows.length > 0
      ? [
          "",
          "insert into public.glossary_term_forms (term_id, locale, form)",
          "select t.id, v.locale, v.form",
          "from (values",
          valuesList(formRows),
          ") as v (slug, locale, form)",
          "join public.glossary_terms t on t.slug = v.slug;",
        ]
      : []),
    "",
    "commit;",
    "",
  ].join("\n");
}

// Match report ----------------------------------------------------------------

export interface GlossaryReportInput {
  readonly entries: readonly GlossaryProposal[];
  /** Per locale, the instructions written in it (English: `recipes.instructions`). */
  readonly textsByLocale: Readonly<Record<Locale, readonly GlossaryScanText[]>>;
  /** Per locale, recipe and ingredient names, to spot a ja, ko, or zh form inside a longer word. */
  readonly namesByLocale: Readonly<Record<Locale, readonly string[]>>;
}

const termsIn = (entries: readonly GlossaryProposal[], locale: Locale): readonly GlossaryTerm[] =>
  entries.flatMap((proposal) => {
    const entry = proposal.locales[locale];
    return proposal.link_in_text && entry && entry.forms.length > 0
      ? [
          {
            slug: proposal.slug,
            name: entry.name,
            definition: entry.definition,
            forms: entry.forms,
            learnArticle: null,
          },
        ]
      : [];
  });

/** Every occurrence check for one form, using a matcher of that form alone. */
const formOccurs = (
  form: string,
  locale: Locale,
  texts: readonly { readonly raw: string; readonly folded: string }[],
): boolean => {
  const key = folded(form);
  const matcher = createGlossaryMatcher(
    [{ slug: "probe", name: form, definition: form, forms: [form], learnArticle: null }],
    locale,
  );
  return texts.some(
    (text) => text.folded.includes(key) && termSegments(matcher, text.raw).length > 0,
  );
};

/** For ja, ko, zh: names, and for ko space separated words, that hold the form inside a longer word. */
const longerWords = (
  form: string,
  locale: Locale,
  names: readonly string[],
  texts: readonly { readonly raw: string; readonly folded: string }[],
): readonly string[] => {
  const key = folded(form);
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
};

/**
 * The AC-13 report, as Markdown: per term and locale the recipes it links
 * in, any form that matches nothing, ja, ko, and zh forms found inside a
 * longer word, and terms with no Read more article.
 */
export function buildGlossaryMatchReport(input: GlossaryReportInput): string {
  const sorted = [...input.entries].sort((a, b) => a.slug.localeCompare(b.slug));
  const perLocale = SUPPORTED_LOCALES.map((locale) => {
    const texts = input.textsByLocale[locale].map((entry) => ({
      raw: entry.text,
      folded: folded(entry.text),
    }));
    const matcher = createGlossaryMatcher(termsIn(sorted, locale), locale);
    const counts = texts.reduce<ReadonlyMap<string, number>>(
      (acc, text) =>
        termSegments(matcher, text.raw).reduce(
          (inner, segment) => new Map(inner).set(segment.slug, (inner.get(segment.slug) ?? 0) + 1),
          acc,
        ),
      new Map(),
    );
    const unmatched = sorted.flatMap((proposal) =>
      (proposal.locales[locale]?.forms ?? [])
        .filter((form) => !formOccurs(form, locale, texts))
        .map((form) => `${proposal.slug}: "${form}"`),
    );
    const inside = GLOSSARY_SUBSTRING_LOCALES.includes(locale)
      ? sorted.flatMap((proposal) =>
          (proposal.locales[locale]?.forms ?? []).flatMap((form) => {
            const words = longerWords(form, locale, input.namesByLocale[locale], texts);
            return words.length > 0
              ? [`${proposal.slug}: "${form}" inside ${words.map((w) => `"${w}"`).join(", ")}`]
              : [];
          }),
        )
      : [];
    return { locale, texts: texts.length, counts, unmatched, inside };
  });

  const header = `| Term | ${SUPPORTED_LOCALES.join(" | ")} |`;
  const rule = `|---|${SUPPORTED_LOCALES.map(() => "---:").join("|")}|`;
  const rows = sorted.map((proposal) => {
    const cells = perLocale.map(({ locale, counts }) => {
      const entry = proposal.locales[locale];
      if (!entry) return "no row";
      if (!proposal.link_in_text) return "off";
      if (entry.forms.length === 0) return "no forms";
      return String(counts.get(proposal.slug) ?? 0);
    });
    return `| ${proposal.slug} | ${cells.join(" | ")} |`;
  });
  const textsLine = perLocale.map(({ locale, texts }) => `${locale} ${texts}`).join(", ");
  const list = (items: readonly string[]): string =>
    items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "- none";
  const noArticle = sorted.filter((p) => p.learn_article_id === null).map((p) => p.slug);

  return [
    "# Technique glossary match report",
    "",
    "_Spec 0084 AC-13. Recipes each term links in (first occurrence, longest form wins, as the apps match). `off` means `link_in_text` is false._",
    "",
    `Instructions read per locale: ${textsLine}.`,
    "",
    header,
    rule,
    ...rows,
    "",
    "## Forms that match nothing",
    "",
    ...perLocale.flatMap(({ locale, unmatched }) =>
      unmatched.length > 0 ? [`### ${locale}`, "", list(unmatched), ""] : [],
    ),
    ...(perLocale.every((l) => l.unmatched.length === 0) ? ["- none", ""] : []),
    "## ja, ko, zh forms inside a longer word",
    "",
    ...perLocale
      .filter(({ locale }) => GLOSSARY_SUBSTRING_LOCALES.includes(locale))
      .flatMap(({ locale, inside }) => [`### ${locale}`, "", list(inside), ""]),
    "## Terms with no Read more article",
    "",
    list(noArticle),
    "",
  ].join("\n");
}
