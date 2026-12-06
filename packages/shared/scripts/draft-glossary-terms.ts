// Draft step for spec 0084 (technique glossary links), AC-13, build task 4.
// For each candidate you approved in tagging/glossary-candidates.json, asks
// Claude Haiku 5.5 (offline, never live) for the name, an alcohol neutral
// definition, and the surface forms in all 9 locales, plus a suggested
// link_in_text and Read more article. Each call sees the same few recipes'
// real instructions in every locale, so forms come from the actual text.
// Writes tagging/glossary-proposals.json with "reviewed": false. Never writes
// to the database; apply-glossary-terms turns the reviewed file into the seed.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANTHROPIC_API_KEY=... pnpm draft-glossary-terms
//   --force          replace an existing proposals file
//   --slugs a,b      redraft only these approved slugs, keeping every other entry
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import {
  createGlossaryMatcher,
  findGlossaryMatches,
  foldGlossaryText,
  GLOSSARY_SUBSTRING_LOCALES,
} from "../src/glossary";
import type { GlossaryLocaleEntry, GlossaryProposal } from "../src/glossarySeed";
import { LOCALE_AI_LANGUAGE, SUPPORTED_LOCALES, type Locale } from "../src/locale";
import {
  assertSameIds,
  chunk,
  fetchAllRows,
  flagValue,
  MAX_RETRIES,
  readReviewFile,
  refuseToOverwrite,
  requireEnv,
  reviewFilePath,
  withRetry,
  writeReviewFile,
} from "./review-file";

// Haiku 5.5, as spec 0065's substitute drafts use.
const MODEL = "claude-haiku-5-5";
const CANDIDATES_FILE_PATH = reviewFilePath("glossary-candidates.json");
const PROPOSALS_FILE_PATH = reviewFilePath("glossary-proposals.json");
const EXAMPLES_PER_TERM = 6;

const ApprovedSchema = z.object({
  candidates: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      forms: z.array(z.string()),
      approved: z.boolean(),
    }),
  ),
});

const ResponseSchema = z.object({
  link_in_text: z
    .boolean()
    .describe("False only when the term's words are too common or ambiguous to link usefully."),
  learn_article_key: z
    .string()
    .nullable()
    .describe("The key of the one Learn article that explains this technique well, else null."),
  locales: z.array(
    z.object({
      locale: z.enum(SUPPORTED_LOCALES),
      name: z.string().describe("The term's usual name in this language, 1 to 60 characters."),
      definition: z
        .string()
        .describe("One or two plain sentences, at most 250 characters, alcohol neutral."),
      forms: z
        .array(z.string())
        .describe("Every way the term is written in this language's instructions, as written."),
    }),
  ),
});

interface ApprovedTerm {
  readonly slug: string;
  readonly name: string;
  readonly forms: readonly string[];
}

interface Article {
  readonly key: string;
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly summary: string;
}

const INSTRUCTIONS =
  `You write a bar technique glossary for a cocktail and mocktail app in 9 languages. ` +
  `Readers tap a technique word in a recipe's instructions and see a short explanation. ` +
  `For the one technique you are given, return one entry per language: ` +
  SUPPORTED_LOCALES.map((locale) => `${locale} (${LOCALE_AI_LANGUAGE[locale]})`).join(", ") +
  `.\n\n` +
  `name: the name bartenders use in that language, short, as a heading.\n` +
  `definition: what the technique is and why it is done, in one or two plain sentences, at ` +
  `most 250 characters, written for a home bartender. It must be alcohol neutral: true for ` +
  `any drink, alcoholic or not, never naming a spirit, wine, or beer as required. Use the ` +
  `language's usual punctuation, no dashes, no marketing tone. In Korean, Japanese, and ` +
  `Chinese use the usual polite written style of recipe text.\n` +
  `forms: every way this technique is written in that language's recipe instructions you are ` +
  `shown, copied exactly as it appears there (inflections, plurals, conjugations, spelling ` +
  `variants), lowercase unless the language has no case. A form must be the technique words ` +
  `only, never with a particle, article, or object attached unless the language writes them ` +
  `as one word. For Japanese, Korean, and Chinese, every form must be at least 2 characters ` +
  `and must not be a piece of a common unrelated word. Only list forms that really mean this ` +
  `technique; leave forms empty for a language whose instructions never write it. Each form ` +
  `is at most 40 characters.\n` +
  `link_in_text: true, unless the words are so generic in recipe text that linking them ` +
  `would mostly link something else.\n` +
  `learn_article_key: the key of a Learn article from the list below whose main subject is ` +
  `this technique or the tool it needs, else null. Do not pick a loosely related article.`;

const articleText = (articles: readonly Article[]): string =>
  articles.length === 0
    ? "(no published articles)"
    : articles.map((a) => `${a.key}: ${a.title} (${a.category}). ${a.summary}`).join("\n");

const fold = (text: string): string => foldGlossaryText(text).folded;

/** Trimmed, deduplicated by fold, within the database limits, short CJK forms dropped. */
const cleanForms = (forms: readonly string[], locale: Locale): readonly string[] =>
  forms
    .map((form) => form.trim())
    .filter((form) => form.length > 0 && [...form].length <= 40)
    .filter((form) => !GLOSSARY_SUBSTRING_LOCALES.includes(locale) || [...form].length >= 2)
    .reduce<readonly string[]>(
      (acc, form) => (acc.some((kept) => fold(kept) === fold(form)) ? acc : [...acc, form]),
      [],
    );

async function draftTerm(
  anthropic: Anthropic,
  system: string,
  term: ApprovedTerm,
  examples: readonly { readonly name: string; readonly byLocale: ReadonlyMap<Locale, string> }[],
  articlesByKey: ReadonlyMap<string, Article>,
): Promise<GlossaryProposal> {
  const exampleText = examples
    .map((example, i) => {
      const lines = SUPPORTED_LOCALES.flatMap((locale) => {
        const text = example.byLocale.get(locale);
        return text ? [`  ${locale}: ${text.replace(/\s+/g, " ")}`] : [];
      });
      return `Recipe ${i + 1} (${example.name}):\n${lines.join("\n")}`;
    })
    .join("\n\n");
  const user =
    `Technique: ${term.name} (slug ${term.slug}).\n` +
    `English forms already approved: ${term.forms.map((f) => `"${f}"`).join(", ")}.\n\n` +
    `Instructions that use it, in every language they are written in:\n\n${exampleText}`;

  const message = await anthropic.messages.parse({
    model: MODEL,
    max_tokens: 8192,
    // Instructions and the article list are the same for every term, so they are cached.
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: user }],
    output_config: { format: zodOutputFormat(ResponseSchema) },
  });
  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }
  assertSameIds(
    [...SUPPORTED_LOCALES],
    parsed.locales.map((entry) => entry.locale),
  );

  const article = parsed.learn_article_key
    ? articlesByKey.get(parsed.learn_article_key)
    : undefined;
  const locales = Object.fromEntries(
    parsed.locales.map((entry): [Locale, GlossaryLocaleEntry] => [
      entry.locale,
      {
        name: entry.name.trim(),
        definition: entry.definition.trim(),
        // English keeps the forms you approved, plus any the draft found.
        forms: cleanForms(
          entry.locale === "en" ? [...term.forms, ...entry.forms] : entry.forms,
          entry.locale,
        ),
      },
    ]),
  );
  return {
    slug: term.slug,
    reviewed: false,
    link_in_text: parsed.link_in_text,
    learn_article_id: article?.id ?? null,
    learn_article_title: article?.title ?? null,
    locales,
  };
}

async function main() {
  const force = process.argv.includes("--force");
  const onlySlugs = flagValue("--slugs")
    ?.split(",")
    .map((slug) => slug.trim())
    .filter(Boolean);
  if (!onlySlugs) refuseToOverwrite(PROPOSALS_FILE_PATH, force);

  const candidates = ApprovedSchema.safeParse(readReviewFile(CANDIDATES_FILE_PATH));
  if (!candidates.success) {
    console.error(`${CANDIDATES_FILE_PATH} is not a candidates file:`, candidates.error.message);
    process.exit(1);
  }
  const approved: readonly ApprovedTerm[] = candidates.data.candidates.filter((c) => c.approved);
  if (approved.length < 20 || approved.length > 30) {
    console.warn(`${approved.length} terms approved; spec 0084 asks for 20 to 30.`);
  }
  if (approved.length === 0) {
    console.error('No candidate is marked "approved": true.');
    process.exit(1);
  }
  const targets = onlySlugs ? approved.filter((term) => onlySlugs.includes(term.slug)) : approved;

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  const recipes = await fetchAllRows("recipes", (from, to) =>
    supabase
      .from("recipes")
      .select("id, name, instructions")
      .is("deleted_at", null)
      .is("merged_into_recipe_id", null)
      .order("name")
      .range(from, to),
  );
  const { data: articleRows, error: articleError } = await supabase
    .from("learn_articles")
    .select("id, title, category, summary")
    .eq("status", "published")
    .order("title");
  if (articleError) {
    console.error("Failed to read Learn articles:", articleError.message);
    process.exit(1);
  }
  const articles: readonly Article[] = (articleRows ?? []).map((row, i) => ({
    key: `a${i + 1}`,
    ...row,
  }));
  const articlesByKey = new Map(articles.map((article) => [article.key, article]));

  // The English recipes each approved term links in, matched as the apps match.
  const matcher = createGlossaryMatcher(
    approved.map((term) => ({ ...term, definition: term.name, learnArticle: null })),
    "en",
  );
  const recipesBySlug = recipes.reduce<ReadonlyMap<string, readonly (typeof recipes)[number][]>>(
    (acc, recipe) =>
      findGlossaryMatches(matcher, recipe.instructions).segments.reduce(
        (inner, segment) =>
          typeof segment === "string"
            ? inner
            : new Map(inner).set(segment.slug, [...(inner.get(segment.slug) ?? []), recipe]),
        acc,
      ),
    new Map(),
  );

  const exampleIds = [
    ...new Set(
      targets.flatMap((term) =>
        (recipesBySlug.get(term.slug) ?? []).slice(0, EXAMPLES_PER_TERM).map((r) => r.id),
      ),
    ),
  ];
  const translations = (
    await Promise.all(
      chunk(exampleIds, 50).map((ids) =>
        fetchAllRows("recipe translations", (from, to) =>
          supabase
            .from("recipe_translations")
            .select("recipe_id, locale, instructions")
            .in("recipe_id", ids)
            .range(from, to),
        ),
      ),
    )
  ).flat();

  const system = `${INSTRUCTIONS}\n\nPublished Learn articles (key: title (category). summary):\n${articleText(articles)}`;
  console.log(`Drafting ${targets.length} terms in ${SUPPORTED_LOCALES.length} locales...`);

  let drafted: readonly GlossaryProposal[] = [];
  let dropped: readonly string[] = [];
  for (const term of targets) {
    const examples = (recipesBySlug.get(term.slug) ?? []).slice(0, EXAMPLES_PER_TERM).map((r) => ({
      name: r.name,
      byLocale: new Map<Locale, string>([
        ["en", r.instructions],
        ...translations
          .filter((t) => t.recipe_id === r.id && t.instructions.trim().length > 0)
          .map((t): [Locale, string] => [t.locale as Locale, t.instructions]),
      ]),
    }));
    if (examples.length === 0) console.warn(`"${term.slug}" links in no recipe; drafting anyway.`);
    const result = await withRetry(`"${term.slug}"`, () =>
      draftTerm(anthropic, system, term, examples, articlesByKey),
    );
    if (result) {
      drafted = [...drafted, result];
      console.log(`Drafted ${drafted.length} of ${targets.length}: ${term.slug}`);
    } else {
      dropped = [...dropped, term.slug];
      console.error(`Dropped "${term.slug}" after ${MAX_RETRIES} failed attempts.`);
    }
  }

  const kept: readonly GlossaryProposal[] = onlySlugs
    ? (readReviewFile(PROPOSALS_FILE_PATH) as GlossaryProposal[]).filter(
        (entry) => !drafted.some((d) => d.slug === entry.slug),
      )
    : [];
  const entries = [...kept, ...drafted].sort((a, b) => a.slug.localeCompare(b.slug));
  writeReviewFile(PROPOSALS_FILE_PATH, entries);

  const long = drafted.flatMap((entry) =>
    SUPPORTED_LOCALES.filter((l) => [...(entry.locales[l]?.definition ?? "")].length > 280).map(
      (l) => `${entry.slug} ${l}`,
    ),
  );
  if (long.length > 0) console.warn(`Definitions over 280 characters: ${long.join(", ")}`);
  console.log(
    `Done. ${entries.length} terms in ${PROPOSALS_FILE_PATH}.` +
      (dropped.length > 0 ? ` Dropped: ${dropped.join(", ")}; rerun with --slugs to retry.` : "") +
      ` Review each term (name, definition, forms per locale, link_in_text, learn_article_id),` +
      ` set "reviewed": true, then run apply-glossary-terms.`,
  );
}

main();
