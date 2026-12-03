// Apply step for spec 0078 (drink strength estimate), AC-10.
// Reads the reviewed ingredient strength file, validates all of it again,
// and sends only { id, abv } or { id, volume_role } to
// apply_ingredient_strength in one all or nothing call. Name, category,
// reason, and needsCheck stay in the file. Run soon after your review.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm apply-ingredient-strength
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  toIngredientStrengthPayload,
  validateIngredientStrengthProposals,
} from "../src/ingredientStrengthProposals";
import { readReviewFile, requireEnv, reviewFilePath } from "./review-file";

const REVIEW_FILE_PATH = reviewFilePath("ingredient-strength-proposals.json");

async function main() {
  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

  const validation = validateIngredientStrengthProposals(readReviewFile(REVIEW_FILE_PATH));
  if (!validation.ok) {
    console.error("Validation failed, no writes made:");
    for (const e of validation.errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const { error } = await supabase.rpc("apply_ingredient_strength", {
    proposals: toIngredientStrengthPayload(validation.proposals).map((row) => ({ ...row })),
  });

  if (error) {
    console.error("Apply failed, no writes made:", error);
    process.exit(1);
  }

  const abvCount = validation.proposals.filter((p) => p.abv !== undefined).length;
  console.log(
    `Applied strength data for ${validation.proposals.length} ingredients ` +
      `(${abvCount} ABVs, ${validation.proposals.length - abvCount} volume roles). ` +
      "Run supabase/tests/strength_coverage_check.sql next.",
  );
}

main();
