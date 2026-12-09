// Apply step for the technique glossary (spec 0084 AC-13, made add only by
// spec 0088 AC-14). Glossary content is edited in the web admin, so this
// script only adds terms that don't exist yet, and never deletes or updates.
//
// Reads tagging/glossary-proposals.json and the live database. It leaves out
// every reviewed term whose slug already exists (printing their slugs), and
// refuses to write anything when a reviewed term has no en row, two forms in
// one locale fold to the same text (in the file, or against a form already in
// the database), a ja, ko, or zh form is shorter than 2 characters, or a value
// breaks a database rule. Otherwise writes:
//   - supabase/migrations/<timestamp>_glossary_terms_add.sql: inserts the new
//     terms; it raises "apply blocked" and changes nothing if any of its slugs
//     exists when it runs. Run it in the SQL editor.
//   - supabase/rollbacks/<timestamp>_glossary_terms_add_down.sql: deletes only
//     the slugs that file added.
//   - tagging/glossary-match-report.md (the new terms: matches per locale,
//     forms that match nothing, ja/ko/zh forms inside longer words, no Read more)
// It never writes to the database itself.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-glossary-terms
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  buildGlossaryInsertRollbackSql,
  buildGlossaryInsertSql,
  buildGlossaryMatchReport,
  glossaryFormClashes,
  validateGlossaryProposals,
  type GlossaryScanText,
} from "../src/glossarySeed";
import { SUPPORTED_LOCALES, isSupportedLocale, type Locale } from "../src/locale";
import { fetchAllRows, readReviewFile, requireEnv, reviewFilePath, utcStamp } from "./review-file";

const PROPOSALS_FILE_PATH = reviewFilePath("glossary-proposals.json");
const REPORT_FILE_PATH = reviewFilePath("glossary-match-report.md");
const SUFFIX = "_glossary_terms_add";

const repoPath = (relative: string): string =>
  new URL(`../../../${relative}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

const MIGRATIONS_DIR = repoPath("supabase/migrations/");
const ROLLBACKS_DIR = repoPath("supabase/rollbacks/");

const byLocale = <T>(rows: readonly (readonly [Locale, T])[]): Record<Locale, readonly T[]> =>
  Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [
      locale,
      rows.filter(([l]) => l === locale).map(([, value]) => value),
    ]),
  ) as unknown as Record<Locale, readonly T[]>;

async function main() {
  if (process.argv.includes("--update") || process.argv.includes("--force")) {
    console.error(
      "--update and --force were removed (spec 0088): edit existing terms in the web admin. " +
        "This script only adds new terms.",
    );
    process.exit(1);
  }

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
    console.error("Checks failed, nothing written:");
    for (const e of validation.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  if (validation.unreviewed.length > 0) {
    console.warn(`Skipping terms not marked reviewed: ${validation.unreviewed.join(", ")}`);
  }

  // AC-14: the database is the source of truth; existing slugs are left out.
  const terms = await fetchAllRows("glossary terms", (from, to) =>
    supabase.from("glossary_terms").select("id, slug").order("id").range(from, to),
  );
  const existing = new Set(terms.map((term) => term.slug));
  const skipped = validation.entries.filter((entry) => existing.has(entry.slug));
  if (skipped.length > 0) {
    console.warn(
      `Already in the database, left out (edit them in the admin): ${skipped.map((e) => e.slug).join(", ")}`,
    );
  }
  const entries = validation.entries.filter((entry) => !existing.has(entry.slug));
  if (entries.length === 0) {
    console.error("No new reviewed term to add, so nothing was written.");
    process.exit(1);
  }

  const slugOf = new Map(terms.map((term) => [term.id, term.slug]));
  const forms = await fetchAllRows("glossary forms", (from, to) =>
    supabase
      .from("glossary_term_forms")
      .select("term_id, locale, form")
      .order("id")
      .range(from, to),
  );
  const clashes = glossaryFormClashes(
    entries,
    forms.map((row) => ({
      slug: slugOf.get(row.term_id) ?? row.term_id,
      locale: row.locale,
      form: row.form,
    })),
  );
  if (clashes.length > 0) {
    console.error("Forms clash with forms already in the database, nothing written:");
    for (const clash of clashes) console.error(`  - ${clash}`);
    process.exit(1);
  }

  for (const warning of validation.warnings) {
    if (entries.some((entry) => warning.startsWith(`"${entry.slug}"`))) console.warn(warning);
  }
  const published = new Set(articles.filter((a) => a.status === "published").map((a) => a.id));
  const unpublished = entries.filter(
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
    // A locale's text is its translation only when it is not blank.
    ...liveTranslations
      .filter((row) => (row.instructions ?? "").trim().length > 0)
      .map((row): [Locale, GlossaryScanText] => [
        row.locale as Locale,
        { recipeName: live.get(row.recipe_id) ?? row.name, text: row.instructions ?? "" },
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

  const stamp = utcStamp(new Date());
  const migrationName = `${stamp}${SUFFIX}.sql`;
  const rollbackName = `${stamp}${SUFFIX}_down.sql`;
  const slugs = entries.map((entry) => entry.slug).sort();
  const header = [
    `-- Adds ${entries.length} reviewed glossary terms (spec 0084, add only since spec 0088):`,
    `-- ${slugs.join(", ")}.`,
    `--`,
    `-- Generated by packages/shared/scripts/apply-glossary-terms.ts from the`,
    `-- reviewed tagging/glossary-proposals.json. It never deletes or updates, and`,
    `-- changes nothing if any of these slugs already exists. Edit live terms in`,
    `-- the web admin, not here.`,
    `--`,
    `-- Applied by hand in the dashboard SQL editor. Rollback (deletes only these`,
    `-- slugs): supabase/rollbacks/${rollbackName}.`,
    `-- Spec: docs/specs/0088-glossary-admin-tab/index.md`,
    ``,
    ``,
  ].join("\n");
  writeFileSync(`${MIGRATIONS_DIR}${migrationName}`, header + buildGlossaryInsertSql(entries));
  writeFileSync(
    `${ROLLBACKS_DIR}${rollbackName}`,
    `-- Rollback of ${migrationName}: deletes only the terms it added. Spec 0088 AC-14.\n\n` +
      buildGlossaryInsertRollbackSql(entries),
  );

  writeFileSync(
    REPORT_FILE_PATH,
    buildGlossaryMatchReport({ entries, textsByLocale, namesByLocale }),
  );
  console.log(
    `Wrote supabase/migrations/${migrationName}, its rollback, and ${REPORT_FILE_PATH}. ` +
      "Read the report, then paste the migration into the Supabase SQL editor and run it.",
  );
}

main();
