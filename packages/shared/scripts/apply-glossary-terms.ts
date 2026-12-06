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
//   --update    write a new update migration after an applied seed (or update);
//               its rollback puts back the glossary the previous migration left
//   --force     rewrite the latest migration of that kind, keeping its file name
//               (only before it has been applied)
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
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
const UPDATE_SUFFIX = "_technique_glossary_update";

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

/** Every glossary seed and update migration, oldest first. */
const glossaryMigrations = (): readonly string[] =>
  readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(`${SEED_SUFFIX}.sql`) || name.endsWith(`${UPDATE_SUFFIX}.sql`))
    .sort();

/** A seed or update migration's SQL from `begin;` on, without its header comments. */
const migrationBody = (name: string): string => {
  const text = readFileSync(`${MIGRATIONS_DIR}${name}`, "utf-8");
  const start = text.indexOf("begin;");
  return start === -1 ? text : text.slice(start);
};

interface Target {
  readonly suffix: string;
  readonly stamp: string;
  /** What the rollback restores: the tracer, or the previous glossary migration. */
  readonly rollbackSql: string;
  readonly rollbackNote: string;
}

/**
 * Where this run writes. The first run writes the seed. Once a seed exists,
 * `--update` writes a new update migration (the seed may already be applied);
 * `--force` rewrites the latest migration of that kind, only before it is applied.
 */
const chooseTarget = (update: boolean, force: boolean): Target => {
  const all = glossaryMigrations();
  const suffix = update ? UPDATE_SUFFIX : SEED_SUFFIX;
  const ofKind = all.filter((name) => name.endsWith(`${suffix}.sql`));
  const latest = ofKind[ofKind.length - 1];
  if (!update && latest && !force) {
    console.error(
      `${latest} already exists. Pass --update to write a new migration after it, or --force ` +
        "to rewrite it (only before it has been applied).",
    );
    process.exit(1);
  }
  if (update && all.length === 0) {
    console.error("No glossary seed migration yet. Run without --update first.");
    process.exit(1);
  }
  const rewrite = force && latest !== undefined;
  const stamp = rewrite ? latest.slice(0, 14) : utcStamp(new Date());
  const before = all.filter((name) => name.slice(0, 14) < stamp);
  const previous = before[before.length - 1];
  return previous && update
    ? {
        suffix,
        stamp,
        rollbackSql: migrationBody(previous),
        rollbackNote: `puts back the glossary exactly as ${previous} left it`,
      }
    : { suffix, stamp, rollbackSql: ROLLBACK_SQL, rollbackNote: "puts the tracer back" };
};

async function main() {
  const force = process.argv.includes("--force");
  const update = process.argv.includes("--update");
  const target = chooseTarget(update, force);
  const { stamp } = target;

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

  const migrationName = `${stamp}${target.suffix}.sql`;
  const rollbackName = `${stamp}${target.suffix}_down.sql`;
  const header = [
    update
      ? `-- Spec 0084 (technique glossary links): a reviewed glossary update.`
      : `-- Spec 0084 (technique glossary links), build plan task 4: the reviewed seed.`,
    `--`,
    `-- Generated by packages/shared/scripts/apply-glossary-terms.ts from the`,
    `-- reviewed tagging/glossary-proposals.json (${validation.entries.length} terms). Replaces every`,
    `-- glossary row. Do not edit by hand: fix the proposals file and rerun with`,
    `-- --force before it is applied, or with --update after.`,
    `--`,
    `-- Applied by hand in the dashboard SQL editor. Rollback:`,
    `-- supabase/rollbacks/${rollbackName} (${target.rollbackNote}).`,
    `-- Spec: docs/specs/0084-technique-glossary-links/index.md`,
    ``,
    ``,
  ].join("\n");
  writeFileSync(
    `${MIGRATIONS_DIR}${migrationName}`,
    header + buildGlossarySeedSql(validation.entries),
  );

  const rollbackHeader = `-- Rollback of ${migrationName}: ${target.rollbackNote}. Spec 0084.\n\n`;
  if (!existsSync(`${ROLLBACKS_DIR}${rollbackName}`) || force) {
    writeFileSync(`${ROLLBACKS_DIR}${rollbackName}`, rollbackHeader + target.rollbackSql);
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
