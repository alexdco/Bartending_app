// Apply step for spec 0085 (food pairing suggestions), AC-6, build task 3.
// Reads tagging/pairing-foods-proposals.json and refuses to write anything
// when any food is still "reviewed": false, an id breaks the slug rule, an id
// or English name (ignoring case) repeats, a group is outside the six, any of
// the 8 non English names is missing, or a name is blank or over 60
// characters. Otherwise writes a migration and its rollback, which you run in
// the dashboard SQL editor. It never writes to the database itself.
//
// First run: supabase/migrations/<timestamp>_food_pairing_seed.sql. It clears
// every pairing and the tracer foods (recipes that had pairings go back to
// unreviewed), then inserts the reviewed foods. Its rollback puts the three
// tracer foods back.
//
// --update: after you edit the reviewed file by hand, compares it with the
// live list (a read only select of pairing_foods and
// pairing_food_translations, the source of truth) and writes
// <timestamp>_food_pairing_update.sql: inserts new foods, updates changed
// names, groups, and translations, rewrites every sort_order, and deletes
// foods missing from the file. Refuses when a deleted food is still used by
// any recipe (a read only select of recipe_food_pairings). Its rollback turns
// the list back into the live list as read.
//
// Usage:
//   pnpm apply-pairing-foods
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-pairing-foods --update
//   --force    rewrite the latest migration of that kind, keeping its file name
//              (only before it has been applied)
import { readdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  buildFoodListUpdateSql,
  buildFoodPairingSeedRollbackSql,
  buildFoodPairingSeedSql,
  diffFoodLists,
  isEmptyDiff,
  removedFoodsInUse,
  toLiveFoodList,
  validateFoodProposals,
  type PairingFoodSeedRow,
} from "../src/foodPairingSeed";
import { fetchAllRows, readReviewFile, requireEnv, reviewFilePath, utcStamp } from "./review-file";

const PROPOSALS_FILE_PATH = reviewFilePath("pairing-foods-proposals.json");
const SEED_SUFFIX = "_food_pairing_seed";
const UPDATE_SUFFIX = "_food_pairing_update";

const repoPath = (relative: string): string =>
  new URL(`../../../${relative}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

const MIGRATIONS_DIR = repoPath("supabase/migrations/");
const ROLLBACKS_DIR = repoPath("supabase/rollbacks/");

const migrationsOfKind = (suffix: string): readonly string[] =>
  readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(`${suffix}.sql`))
    .sort();

/** The timestamp to write under: a new one, or the latest of that kind on --force. */
const chooseStamp = (update: boolean, force: boolean): string => {
  const seeds = migrationsOfKind(SEED_SUFFIX);
  const ofKind = update ? migrationsOfKind(UPDATE_SUFFIX) : seeds;
  const latest = ofKind[ofKind.length - 1];
  if (!update && latest && !force) {
    console.error(
      `${latest} already exists. Pass --update to write a new migration after it, or --force ` +
        "to rewrite it (only before it has been applied).",
    );
    process.exit(1);
  }
  if (update && seeds.length === 0) {
    console.error("No food pairing seed migration yet. Run without --update first.");
    process.exit(1);
  }
  return force && latest !== undefined ? latest.slice(0, 14) : utcStamp(new Date());
};

const header = (lines: readonly string[]): string =>
  [...lines, "-- Spec: docs/specs/0085-food-pairing-suggestions/index.md", "", ""].join("\n");

/** Reads the live list and the foods any recipe uses (both read only). */
async function readLive(): Promise<{
  readonly live: readonly PairingFoodSeedRow[];
  readonly inUse: ReadonlySet<string>;
}> {
  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const foods = await fetchAllRows("pairing foods", (from, to) =>
    supabase
      .from("pairing_foods")
      .select("id, name, food_group, sort_order")
      .order("id")
      .range(from, to),
  );
  const translations = await fetchAllRows("pairing food translations", (from, to) =>
    supabase
      .from("pairing_food_translations")
      .select("food_id, locale, name")
      .order("food_id")
      .order("locale")
      .range(from, to),
  );
  const used = await fetchAllRows("recipe food pairings", (from, to) =>
    supabase
      .from("recipe_food_pairings")
      .select("food_id")
      .order("recipe_id")
      .order("position")
      .range(from, to),
  );
  return {
    live: toLiveFoodList(foods, translations),
    inUse: new Set(used.map((row) => row.food_id)),
  };
}

async function main() {
  const force = process.argv.includes("--force");
  const update = process.argv.includes("--update");
  const stamp = chooseStamp(update, force);

  const validation = validateFoodProposals(readReviewFile(PROPOSALS_FILE_PATH), {
    requireReviewed: true,
  });
  if (!validation.ok) {
    console.error("Checks failed, nothing written:");
    for (const error of validation.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  const { foods } = validation;
  if (foods.length === 0) {
    console.error("The file holds no foods, so there is nothing to write.");
    process.exit(1);
  }

  const suffix = update ? UPDATE_SUFFIX : SEED_SUFFIX;
  const migrationName = `${stamp}${suffix}.sql`;
  const rollbackName = `${stamp}${suffix}_down.sql`;

  if (!update) {
    writeFileSync(
      `${MIGRATIONS_DIR}${migrationName}`,
      header([
        "-- Spec 0085 (food pairing suggestions), build plan task 3: the reviewed food list.",
        "--",
        "-- Generated by packages/shared/scripts/apply-pairing-foods.ts from the reviewed",
        `-- tagging/pairing-foods-proposals.json (${foods.length} foods). Clears every pairing and the`,
        "-- tracer foods (recipes that had pairings go back to unreviewed), then inserts",
        "-- the reviewed foods. Do not edit by hand: fix the review file and rerun with",
        "-- --force before it is applied, or with --update after.",
        "--",
        `-- Applied by hand in the dashboard SQL editor. Rollback: supabase/rollbacks/${rollbackName}.`,
      ]) + buildFoodPairingSeedSql(foods),
    );
    writeFileSync(
      `${ROLLBACKS_DIR}${rollbackName}`,
      `-- Rollback of ${migrationName}: clears every pairing and food, then puts the\n` +
        "-- three tracer foods back (the tracer recipe is left unpaired). Spec 0085.\n\n" +
        buildFoodPairingSeedRollbackSql(),
    );
    console.log(
      `Wrote supabase/migrations/${migrationName} (${foods.length} foods) and its rollback.\n` +
        "Paste the migration into the Supabase SQL editor and run it.",
    );
    return;
  }

  const { live, inUse } = await readLive();
  const diff = diffFoodLists(live, foods);
  if (isEmptyDiff(diff)) {
    console.log("The reviewed file matches the live list; nothing written.");
    return;
  }
  const blocked = removedFoodsInUse(diff, inUse);
  if (blocked.length > 0) {
    console.error(
      `Nothing written: these foods are missing from the file but recipes still use them: ` +
        `${blocked.join(", ")}. Re-pick those recipes first, or keep the foods.`,
    );
    process.exit(1);
  }

  const summary = [
    `added ${diff.added.length}`,
    `removed ${diff.removed.length}`,
    `changed ${diff.changed.length}`,
    `reordered ${diff.reordered.length}`,
  ].join(", ");
  writeFileSync(
    `${MIGRATIONS_DIR}${migrationName}`,
    header([
      "-- Spec 0085 (food pairing suggestions): a reviewed food list update.",
      "--",
      "-- Generated by packages/shared/scripts/apply-pairing-foods.ts --update from the",
      `-- reviewed tagging/pairing-foods-proposals.json against the live list (${summary}).`,
      `-- Added: ${diff.added.join(", ") || "none"}`,
      `-- Removed: ${diff.removed.join(", ") || "none"}`,
      `-- Changed: ${diff.changed.join(", ") || "none"}`,
      "--",
      `-- Applied by hand in the dashboard SQL editor. Rollback: supabase/rollbacks/${rollbackName}.`,
    ]) + buildFoodListUpdateSql(live, foods),
  );
  writeFileSync(
    `${ROLLBACKS_DIR}${rollbackName}`,
    `-- Rollback of ${migrationName}: puts the food list back as it was read before it.\n` +
      "-- A food it would delete fails if a recipe uses it by then. Spec 0085.\n\n" +
      buildFoodListUpdateSql(foods, live),
  );
  console.log(
    `Wrote supabase/migrations/${migrationName} (${summary}) and its rollback.\n` +
      "Paste the migration into the Supabase SQL editor and run it.",
  );
}

main();
