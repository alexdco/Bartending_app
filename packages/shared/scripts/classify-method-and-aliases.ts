// One time backfill script for recipe build method, straining technique,
// and bartender shorthand aliases. Classifies every catalog recipe via
// Claude Haiku, updating recipes.method/straining/method_source_name_hash
// and inserting generated rows into recipe_aliases. Mirrors
// classify-recipes.ts's structure.
//
// The classification logic itself lives in methodAndAliasClassification.ts.
//
// Usage:
//   ANTHROPIC_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm classify-method-and-aliases
//   pnpm classify-method-and-aliases --all   (reclassify every row, ignoring the hash)
//   pnpm classify-method-and-aliases --null-only   (only Not set rows, ignoring the hash; spec 0090)
//   pnpm classify-method-and-aliases --extra-tools-only   (only rows whose extra_tools is null,
//     writing only extra_tools; spec 0094)
//
// Admin picks, including an admin's "No method" mark and an admin's extra
// tools, are never changed. Every run ends by listing the recipes still Not
// set (except --extra-tools-only) and the extra tools counts with any names
// still unclassified.
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import type { Database } from "../src/database.types";
import { classifyMethodAndAliases } from "../src/methodAndAliasClassification";

async function main() {
  const reprocessAll = process.argv.includes("--all");
  const nullOnly = process.argv.includes("--null-only");
  const extraToolsOnly = process.argv.includes("--extra-tools-only");

  // Spec 0094 AC-3: stop before any call.
  if (extraToolsOnly && (reprocessAll || nullOnly)) {
    console.error("--extra-tools-only can't be used with --all or --null-only.");
    process.exit(1);
  }

  if (reprocessAll && nullOnly) {
    console.error("--all and --null-only can't be used together.");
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

  await classifyMethodAndAliases(supabase, anthropic, { reprocessAll, nullOnly, extraToolsOnly });

  console.log("\nDone.");
}

main();
