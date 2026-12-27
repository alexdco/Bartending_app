// Apply step for spec 0107 (starter kit budget tier), AC-3.
// Reads the reviewed price tier file, validates all of it again, and sends
// only { id, price_tier } to apply_ingredient_price_tiers in one all or
// nothing call. The function writes only rows still unpriced, so an admin
// edit made since the propose run is never overwritten; it returns the
// written and skipped counts.
//
// Usage (reads packages/shared/.env when present):
//   pnpm --filter @bartendingapp/shared apply-ingredient-price-tiers
import { createClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import {
  toIngredientPriceTierPayload,
  validateIngredientPriceTierProposals,
} from "../src/ingredientPriceTierProposals";
import { committedReviewFilePath, readReviewFile, requireEnv } from "./review-file";

const REVIEW_FILE_PATH = committedReviewFilePath("ingredient-price-tier-proposals.json");

const ResultSchema = z.object({ written: z.number(), skipped: z.number() });

async function main() {
  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);

  const validation = validateIngredientPriceTierProposals(readReviewFile(REVIEW_FILE_PATH));
  if (!validation.ok) {
    console.error("Validation failed, no writes made:");
    for (const e of validation.errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await supabase.rpc("apply_ingredient_price_tiers", {
    proposals: toIngredientPriceTierPayload(validation.proposals).map((row) => ({ ...row })),
  });

  if (error) {
    console.error("Apply failed, no writes made:", error);
    process.exit(1);
  }

  const result = ResultSchema.safeParse(data);
  if (!result.success) {
    console.error("Apply returned an unexpected result:", data);
    process.exit(1);
  }
  console.log(
    `Applied price tiers: ${result.data.written} written, ${result.data.skipped} skipped ` +
      "(already priced). Run supabase/tests/starter_kit_budget_tier_check.sql next.",
  );
}

main();
