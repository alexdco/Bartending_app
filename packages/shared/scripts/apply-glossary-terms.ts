// Apply step for spec 0084 (technique glossary links), AC-13, build task 4.
// Reads tagging/glossary-proposals.json and refuses to write anything when a
// reviewed term has no en row, two forms in one locale fold to the same
// text, a ja, ko, or zh form is shorter than 2 characters, or a value breaks
// a database rule. Otherwise writes:
//   - supabase/migrations/<timestamp>_technique_glossary_seed.sql (replaces
//     the tracer term with every reviewed term), run it in the SQL editor
//   - supabase/rollbacks/<timestamp>_technique_glossary_seed_down.sql
//   - tagging/glossary-match-report.md (matches per term and locale, forms
//     that match nothing, ja/ko/zh forms inside longer words, no Read more)
// It never writes to the database itself.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-glossary-terms
//   --force     rewrite an existing seed migration (keeps its file name)
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  buildGlossaryMatchReport,
  buildGlossarySeedSql,
  validateGlossaryProposals,
  type GlossaryScanText,
} from "../src/glossarySeed";
import { SUPPORTED_LOCALES, isSupportedLocale, type Locale } from "../src/locale";
import { fetchAllRows, readReviewFile, requireEnv, reviewFilePath } from "./review-file";

const PROPOSALS_FILE_PATH = reviewFilePath("glossary-proposals.json");
const REPORT_FILE_PATH = reviewFilePath("glossary-match-report.md");
const SEED_SUFFIX = "_technique_glossary_seed";

const repoPath = (relative: string): string =>
  new URL(`../../../${relative}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

const MIGRATIONS_DIR = repoPath("supabase/migrations/");
const ROLLBACKS_DIR = repoPath("supabase/rollbacks/");

/** The tracer row from 20261205150000_technique_glossary.sql, put back on rollback. */
const ROLLBACK_SQL = `begin;

delete from public.glossary_terms;

with term as (
  insert into public.glossary_terms (slug, link_in_text, learn_article_id)
  values ('dry-shake', true, null)
  returning id
), tr as (
  insert into public.glossary_term_translations (term_id, locale, name, definition)
  select id, 'en', 'Dry shake',
    'Shaking a drink without ice first, so ingredients like egg white or aquafaba whip into a rich foam. Then add ice and shake again to chill it.'
  from term
  returning term_id, locale
)
insert into public.glossary_term_forms (term_id, locale, form)
select tr.term_id, tr.locale, v.form
from tr
cross join (values ('dry shake'), ('dry-shake'), ('dry shaking'), ('dry-shaking')) as v (form);

commit;
`;

const utcStamp = (date: Date): string => date.toISOString().replace(/\D/g, "").slice(0, 14);

const byLocale = <T>(rows: readonly (readonly [Locale, T])[]): Record<Locale, readonly T[]> =>
  Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [
      locale,
      rows.filter(([l]) => l === locale).map(([, value]) => value),
    ]),
  ) as unknown as Record<Locale, readonly T[]>;

async function main() {
  const force = process.argv.includes("--force");
  const existing = readdirSync(MIGRATIONS_DIR).find((name) => name.endsWith(`${SEED_SUFFIX}.sql`));
  if (existing && !force) {
    console.error(
      `${existing} already exists. Pass --force to rewrite it (only before it has been applied).`,
    );
    process.exit(1);
  }
  const stamp = existing?.slice(0, 14) ?? utcStamp(new Date());

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const articles = await fetchAllRows("Learn articles", (from, to) =>
    supabase.from("learn_articles").select("id, status").range(from, to),
  );
  const validation = validateGlossaryProposals(
    readReviewFile(PROPOSALS_FILE_PATH),
    new Set(articles.map((article) => article.id)),
  );
  if (!validation.ok) {
    console.error("Checks failed, no seed written:");
    for (const e of validation.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  if (validation.unreviewed.length > 0) {
    console.warn(`Skipping terms not marked reviewed: ${validation.unreviewed.join(", ")}`);
  }
  for (const warning of validation.warnings) console.warn(warning);
  if (validation.entries.length === 0) {
    console.error('No term is marked "reviewed": true, so there is nothing to seed.');
    process.exit(1);
  }
  const published = new Set(articles.filter((a) => a.status === "published").map((a) => a.id));
  const unpublished = validation.entries.filter(
    (entry) => entry.learn_article_id !== null && !published.has(entry.learn_article_id),
  );
  if (unpublished.length > 0) {
    console.warn(
      `Read more article not published, so it stays hidden until it is: ${unpublished.map((e) => e.slug).join(", ")}`,
    );
  }

  // The texts and names the report matches against.
  const recipes = await fetchAllRows("recipes", (from, to) =>
    supabase
      .from("recipes")
      .select("id, name, instructions")
      .is("deleted_at", null)
      .is("merged_into_recipe_id", null)
      .range(from, to),
  );
  const live = new Map(recipes.map((recipe) => [recipe.id, recipe.name]));
  const recipeTranslations = await fetchAllRows("recipe translations", (from, to) =>
    supabase
      .from("recipe_translations")
      .select("recipe_id, locale, name, instructions")
      .order("recipe_id")
      .order("locale")
      .range(from, to),
  );
  const ingredients = await fetchAllRows("ingredients", (from, to) =>
    supabase.from("ingredients").select("name").range(from, to),
  );
  const ingredientTranslations = await fetchAllRows("ingredient translations", (from, to) =>
    supabase
      .from("ingredient_translations")
      .select("locale, name")
      .order("ingredient_id")
      .order("locale")
      .range(from, to),
  );

  const liveTranslations = recipeTranslations.filter(
    (row) => live.has(row.recipe_id) && isSupportedLocale(row.locale) && row.locale !== "en",
  );
  const textsByLocale = byLocale<GlossaryScanText>([
    ...recipes
      .filter((r) => r.instructions.trim().length > 0)
      .map((r): [Locale, GlossaryScanText] => ["en", { recipeName: r.name, text: r.instructions }]),
    // AC-4: a locale's text is its translation only when it is not blank.
    ...liveTranslations
      .filter((row) => row.instructions.trim().length > 0)
      .map((row): [Locale, GlossaryScanText] => [
        row.locale as Locale,
        { recipeName: live.get(row.recipe_id) ?? row.name, text: row.instructions },
      ]),
  ]);
  const namesByLocale = byLocale<string>([
    ...recipes.map((r): [Locale, string] => ["en", r.name]),
    ...ingredients.map((i): [Locale, string] => ["en", i.name]),
    ...liveTranslations.map((row): [Locale, string] => [row.locale as Locale, row.name]),
    ...ingredientTranslations
      .filter((row) => isSupportedLocale(row.locale))
      .map((row): [Locale, string] => [row.locale as Locale, row.name]),
  ]);

  const migrationName = `${stamp}${SEED_SUFFIX}.sql`;
  const header = [
    `-- Spec 0084 (technique glossary links), build plan task 4: the reviewed seed.`,
    `--`,
    `-- Generated by packages/shared/scripts/apply-glossary-terms.ts from the`,
    `-- reviewed tagging/glossary-proposals.json (${validation.entries.length} terms). Replaces the`,
    `-- dry-shake tracer row from 20261205150000_technique_glossary.sql. Do not edit`,
    `-- by hand: fix the proposals file and rerun with --force before it is applied.`,
    `--`,
    `-- Applied by hand in the dashboard SQL editor. Rollback:`,
    `-- supabase/rollbacks/${stamp}${SEED_SUFFIX}_down.sql (puts the tracer back).`,
    `-- Spec: docs/specs/0084-technique-glossary-links/index.md`,
    ``,
    ``,
  ].join("\n");
  writeFileSync(
    `${MIGRATIONS_DIR}${migrationName}`,
    header + buildGlossarySeedSql(validation.entries),
  );

  const rollbackName = `${stamp}${SEED_SUFFIX}_down.sql`;
  const rollbackHeader = `-- Rollback of ${migrationName}: removes the reviewed glossary and puts the\n-- one term tracer seed back. Spec 0084.\n\n`;
  if (!existsSync(`${ROLLBACKS_DIR}${rollbackName}`) || force) {
    writeFileSync(`${ROLLBACKS_DIR}${rollbackName}`, rollbackHeader + ROLLBACK_SQL);
  }

  writeFileSync(
    REPORT_FILE_PATH,
    buildGlossaryMatchReport({ entries: validation.entries, textsByLocale, namesByLocale }),
  );
  console.log(
    `Wrote supabase/migrations/${migrationName}, its rollback, and ${REPORT_FILE_PATH}. ` +
      "Read the report, then paste the migration into the Supabase SQL editor and run it.",
  );
}

main();
