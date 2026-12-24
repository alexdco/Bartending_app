// Candidate scan for spec 0084 (technique glossary links), AC-13, build task 4.
// Reads every live recipe's English instructions, counts the recipes each
// candidate technique phrase would link in (matched exactly as the apps
// match), and lists frequent words and pairs no candidate covers. Writes
// tagging/glossary-candidates.json. Never calls Claude and never writes to
// the database.
//
// Next: set "approved": true on 20 to 30 candidates (edit the name or the
// English forms if you like, or add your own entry), then run
// draft-glossary-terms.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... pnpm propose-glossary-candidates
//   --force     replace an existing candidates file
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  countGlossaryCandidates,
  GLOSSARY_CANDIDATES,
  nameWords,
  uncoveredGlossaryPhrases,
} from "../src/glossarySeed";
import { fetchAllRows, refuseToOverwrite, requireEnv, reviewFilePath } from "./review-file";

const CANDIDATES_FILE_PATH = reviewFilePath("glossary-candidates.json");

async function main() {
  const force = process.argv.includes("--force");
  refuseToOverwrite(CANDIDATES_FILE_PATH, force);

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  const recipes = await fetchAllRows("recipes", (from, to) =>
    supabase
      .from("recipes")
      .select("name, instructions")
      .is("deleted_at", null)
      .is("merged_into_recipe_id", null)
      .order("name")
      .range(from, to),
  );
  const ingredients = await fetchAllRows("ingredients", (from, to) =>
    supabase.from("ingredients").select("name").order("name").range(from, to),
  );

  const texts = recipes
    .filter((recipe) => recipe.instructions.trim().length > 0)
    .map((recipe) => ({ recipeName: recipe.name, text: recipe.instructions }));
  const counts = countGlossaryCandidates(GLOSSARY_CANDIDATES, texts);
  const uncovered = uncoveredGlossaryPhrases(
    GLOSSARY_CANDIDATES,
    texts,
    nameWords(ingredients.map((ingredient) => ingredient.name)),
  );

  const file = {
    note:
      'Set "approved": true on 20 to 30 terms (spec 0084 AC-13). You may edit name and forms, ' +
      "or add an entry for a phrase from the uncovered lists. Then run draft-glossary-terms.",
    recipesScanned: texts.length,
    candidates: counts.map((count) => ({ ...count, approved: false })),
    uncovered,
  };
  mkdirSync(dirname(CANDIDATES_FILE_PATH), { recursive: true });
  writeFileSync(CANDIDATES_FILE_PATH, JSON.stringify(file, null, 2) + "\n");

  console.log(`Scanned ${texts.length} recipes. Top candidates by recipes linked:`);
  for (const count of counts.filter((c) => c.recipes > 0)) {
    console.log(`  ${String(count.recipes).padStart(4)}  ${count.slug}`);
  }
  const none = counts.filter((c) => c.recipes === 0).map((c) => c.slug);
  if (none.length > 0) console.log(`No matches: ${none.join(", ")}`);
  console.log(
    `Uncovered words: ${uncovered.words.map((w) => `${w.text} (${w.recipes})`).join(", ")}`,
  );
  console.log(
    `Uncovered pairs: ${uncovered.pairs.map((p) => `${p.text} (${p.recipes})`).join(", ")}`,
  );
  console.log(
    `Wrote ${CANDIDATES_FILE_PATH}. Approve 20 to 30 terms, then run draft-glossary-terms.`,
  );
}

main();
