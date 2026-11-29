// One time backfill script for spec 0022 (batch cocktail conversion).
// Classifies the full ingredient catalog into the categories in
// src/ingredientCategory.ts via Claude Haiku, updating ingredients.category
// and category_source_name_hash directly. Mirrors translate-catalog.ts's
// structure (spec 0020).
//
// The classification logic itself lives in ingredientClassification.ts,
// shared with the import job's ongoing classification step (build plan
// steps 2-3). Spec 0066: reviewed fixes in catalogOverrides.json
// (ingredientCategories) always win over Haiku.
//
// Usage:
//   ANTHROPIC_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm classify-ingredients
//   pnpm classify-ingredients --all   (reclassify every row, ignoring the hash)
//   pnpm classify-ingredients --overrides <path>
//     (defaults to ../import-job/src/catalogOverrides.json)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "../src/database.types";
import { classifyIngredients, parseCategoryOverrides } from "../src/ingredientClassification";

const DEFAULT_OVERRIDES_PATH = "../import-job/src/catalogOverrides.json";

function overridesPathArg(argv: readonly string[]): string {
  const index = argv.indexOf("--overrides");
  const value = index === -1 ? undefined : argv[index + 1];
  return resolve(value ?? DEFAULT_OVERRIDES_PATH);
}

async function main() {
  const reprocessAll = process.argv.includes("--all");
  const overridesPath = overridesPathArg(process.argv);

  let overridesFile: unknown;
  try {
    overridesFile = JSON.parse(readFileSync(overridesPath, "utf-8"));
  } catch (error) {
    console.error(`Could not read overrides file ${overridesPath}: ${error}`);
    process.exit(1);
  }
  const parsed = parseCategoryOverrides(
    (overridesFile as { ingredientCategories?: unknown } | null)?.ingredientCategories,
  );
  if (!parsed.ok) {
    console.error(`${overridesPath} is invalid:\n${parsed.error}`);
    process.exit(1);
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anthropicApiKey = process.env.ANTHROPIC_API_KEY;

  if (!supabaseUrl || !serviceRoleKey || !anthropicApiKey) {
    console.error("Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or ANTHROPIC_API_KEY.");
    process.exit(1);
  }

  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const anthropic = new Anthropic({ apiKey: anthropicApiKey });

  await classifyIngredients(supabase, anthropic, {
    reprocessAll,
    categoryOverrides: parsed.overrides,
  });

  console.log("\nDone.");
}

main();
