// List step for spec 0096 (strength data upkeep), AC-6.
// Writes every alcoholic line of a catalog or admin recipe (the strength
// estimate's scope: not community, not deleted) that has no usable volume
// and no reviewed "no fixed amount" mark to scripts/measure-review.json.
// The script suggests no values: fill action, newMeasure, reason, and note on
// every row, then run apply-measure-review. The file is committed as the
// record of the pass. A rerun lists only lines still unmeasured and unmarked.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm list-measure-review [--force]
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import { isAlcoholicCategory, isIngredientCategory } from "../src/ingredientCategory";
import type { MeasureReviewRow } from "../src/measureReview";
import { usableVolume } from "../src/strength";
import { toRecognizedUnit, validAmountMax } from "../src/units";
import {
  committedReviewFilePath,
  fetchAllRows,
  refuseToOverwrite,
  requireEnv,
  writeReviewFile,
} from "./review-file";

const REVIEW_FILE_PATH = committedReviewFilePath("measure-review.json");

async function main() {
  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  refuseToOverwrite(REVIEW_FILE_PATH, process.argv.includes("--force"));

  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const lines = await fetchAllRows("recipe lines", (from, to) =>
    supabase
      .from("recipe_ingredients")
      .select(
        "recipe_id, ingredient_id, measure, amount_value, amount_max_value, amount_unit, no_measure_reviewed_at, recipes!inner(name, source, deleted_at), ingredients!inner(name, category)",
      )
      .neq("recipes.source", "community")
      .is("recipes.deleted_at", null)
      .is("no_measure_reviewed_at", null)
      .order("recipe_id")
      .order("ingredient_id")
      .range(from, to),
  );

  const rows: MeasureReviewRow[] = lines
    .flatMap((line): MeasureReviewRow[] => {
      const category = line.ingredients.category;
      if (category === null || !isIngredientCategory(category) || !isAlcoholicCategory(category)) {
        return [];
      }
      const amountValue = line.amount_value;
      const volume = usableVolume({
        amountValue,
        amountMaxValue: validAmountMax(amountValue, line.amount_max_value),
        amountUnit: toRecognizedUnit(line.amount_unit),
        category,
        abv: null,
        volumeRole: null,
      });
      if (volume !== null) {
        return [];
      }
      return [
        {
          recipeId: line.recipe_id,
          recipeName: line.recipes.name,
          ingredientId: line.ingredient_id,
          ingredientName: line.ingredients.name,
          category,
          expectedMeasure: line.measure,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.recipeName.localeCompare(b.recipeName) ||
        a.ingredientName.localeCompare(b.ingredientName),
    );

  writeReviewFile(REVIEW_FILE_PATH, rows);
  const recipes = new Set(rows.map((row) => row.recipeId)).size;
  console.log(
    `Wrote ${rows.length} unmeasured alcoholic lines in ${recipes} recipes to ${REVIEW_FILE_PATH}.\n` +
      "Fill action (measure, noMeasure, or adminEdit), newMeasure, reason, and note, then run " +
      "apply-measure-review --dry-run.",
  );
}

main();
