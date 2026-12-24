// Apply step for spec 0085 (food pairing suggestions), AC-8, build task 4.
// Reads the reviewed tagging/recipe-pairings-proposals.json and validates all
// of it against the database (read only selects of live recipe ids and food
// ids): every recipe id exists and is live, every food id exists, each recipe
// has 0, 2, or 3 distinct foods, a none_reason only on a recipe with no foods,
// no recipe listed twice. Then calls apply_recipe_pairings once with every
// row, all or nothing: for each listed recipe it replaces the whole pairing
// set in file order and sets pairings_reviewed_at, including recipes left with
// no foods. Names, reasons, and current are for review only and are stripped.
// Run soon after your review.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-recipe-pairings
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import { countPairingSets, validateRecipePairingProposals } from "../src/foodPairingSeed";
import { fetchAllRows, readReviewFile, requireEnv, reviewFilePath } from "./review-file";

const PROPOSALS_FILE_PATH = reviewFilePath("recipe-pairings-proposals.json");

async function main() {
  const raw = readReviewFile(PROPOSALS_FILE_PATH);

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const recipes = await fetchAllRows("recipes", (from, to) =>
    supabase.from("recipes").select("id").is("deleted_at", null).order("id").range(from, to),
  );
  const foods = await fetchAllRows("pairing foods", (from, to) =>
    supabase.from("pairing_foods").select("id").order("id").range(from, to),
  );

  const validation = validateRecipePairingProposals(raw, {
    foodIds: new Set(foods.map((f) => f.id)),
    recipeIds: new Set(recipes.map((r) => r.id)),
    requireNoneReason: false,
  });
  if (!validation.ok) {
    console.error("Checks failed, no writes made:");
    for (const error of validation.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  const { rows } = validation;
  if (rows.length === 0) {
    console.error("The file lists no recipes, so there is nothing to apply.");
    process.exit(1);
  }

  const { error } = await supabase.rpc("apply_recipe_pairings", {
    proposals: rows.map((row) => ({ id: row.id, food_ids: [...row.food_ids] })),
  });
  if (error) {
    console.error("Apply failed, no writes made:", error.message);
    process.exit(1);
  }

  const counts = countPairingSets(rows);
  console.log(
    `Applied pairings for ${rows.length} recipes: ${counts.three} with 3 foods, ` +
      `${counts.two} with 2, ${counts.none} with none. All are now marked reviewed.`,
  );
}

main();
