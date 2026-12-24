// Apply step for spec 0096 (strength data upkeep), AC-7.
// Reads the reviewed scripts/measure-review.json, validates all of it again,
// computes each measure row's amounts with the shared parseMeasure, and sends
// the measure and noMeasure rows to apply_measure_review in one all or
// nothing call. adminEdit rows are only reported: fix them by hand in the web
// admin recipe editor. The RPC refuses any line whose stored measure changed
// since the file was listed.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-measure-review [--dry-run]
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import { parseMeasureReviewFile, toMeasureReviewPayload } from "../src/measureReview";
import { committedReviewFilePath, readReviewFile, requireEnv } from "./review-file";

const REVIEW_FILE_PATH = committedReviewFilePath("measure-review.json");

const formatAmount = (value: number, max: number | null, unit: string): string =>
  max === null ? `${value} ${unit}` : `${value} to ${max} ${unit}`;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const env = dryRun ? null : requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

  const validation = parseMeasureReviewFile(readReviewFile(REVIEW_FILE_PATH));
  if (!validation.ok) {
    console.error("Validation failed, no writes made:");
    for (const e of validation.errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const payload = toMeasureReviewPayload(validation.rows);
  const adminEdits = validation.rows.filter((row) => row.action === "adminEdit");
  const label = (recipeId: string, ingredientId: string): string => {
    const row = validation.rows.find(
      (r) => r.recipeId === recipeId && r.ingredientId === ingredientId,
    );
    return row ? `${row.recipeName} / ${row.ingredientName}` : `${recipeId}/${ingredientId}`;
  };

  for (const fix of payload) {
    const name = label(fix.recipe_id, fix.ingredient_id);
    if (fix.action === "measure") {
      console.log(
        `  measure    ${name}: ${JSON.stringify(fix.expected_measure)} -> "${fix.measure}" ` +
          `(${formatAmount(fix.amount_value, fix.amount_max_value, fix.amount_unit)})`,
      );
    } else {
      console.log(`  noMeasure  ${name}: ${JSON.stringify(fix.expected_measure)}`);
    }
  }
  for (const row of adminEdits) {
    console.log(`  adminEdit  ${row.recipeName} / ${row.ingredientName}: ${row.note}`);
  }

  if (dryRun || env === null) {
    console.log(
      `Dry run: ${payload.length} rows would be sent, ${adminEdits.length} to fix by hand.`,
    );
    return;
  }

  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc("apply_measure_review", {
    fixes: payload.map((row) => ({ ...row })),
  });
  if (error) {
    console.error("Apply failed, no writes made:", error);
    process.exit(1);
  }

  console.log(
    `Applied: ${JSON.stringify(data)}. ${adminEdits.length} adminEdit rows to fix by hand in the ` +
      "admin recipe editor. Then run translate-catalog for the changed measures and " +
      "supabase/tests/measure_review_check.sql.",
  );
}

main();
