import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import type { Database, Json } from "@bartendingapp/shared";
import { canonicalGlass, canonicalIngredientName } from "@bartendingapp/shared/catalog-names";
import { parseMeasure } from "@bartendingapp/shared/units";
import { translateCatalog } from "@bartendingapp/shared/catalog-translation";
import { classifyIngredients } from "@bartendingapp/shared/ingredient-classification";
import { parseCustomRecipes } from "./customRecipesSchema";
import { parseCatalogOverrides } from "./catalogOverridesSchema";
import { FAME_TAIL_LIMIT, scoreUnscoredRecipes } from "@bartendingapp/shared/fame-scoring";
import { formatFameReport, formatFreshnessReport, parseImportReport } from "./freshnessReport";
import { sourceHash } from "./sourceHash";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const CUSTOM_RECIPES_PATH = fileURLToPath(new URL("./customRecipes.json", import.meta.url));
const OVERRIDES_PATH = fileURLToPath(new URL("./catalogOverrides.json", import.meta.url));

async function main(): Promise<void> {
  const supabaseUrl = requireEnv("SUPABASE_URL");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const raw: unknown = JSON.parse(readFileSync(CUSTOM_RECIPES_PATH, "utf-8"));
  const recipes = parseCustomRecipes(raw);
  // Spec 0066 AC-8: read up front so a bad file fails before any write.
  const overrides = parseCatalogOverrides(JSON.parse(readFileSync(OVERRIDES_PATH, "utf-8")));

  const payload = recipes.map((recipe) => {
    const fields = {
      sourceId: `custom:${recipe.slug}`,
      name: recipe.name,
      instructions: recipe.instructions,
      imageUrl: recipe.imageUrl,
      imageOrigin: recipe.imageUrl ? "external_hotlink" : null,
      // Same casing as the catalog import and admin saves (spec 0036), so the
      // shared ingredient rows never flip names between imports.
      glass: canonicalGlass(recipe.glass),
      alcoholicStatus: recipe.alcoholicStatus,
      ingredients: recipe.ingredients.map((ingredient, index) => {
        const parsed = parseMeasure(ingredient.measure);
        return {
          ingredientName: canonicalIngredientName(ingredient.ingredientName),
          measure: ingredient.measure,
          sortOrder: index + 1,
          amountValue: parsed?.value ?? null,
          amountMaxValue: parsed?.maxValue ?? null,
          amountUnit: parsed?.unit ?? null,
        };
      }),
      tags: recipe.tags.map((tagName) => ({ tagName })),
    };
    // Spec 0056 AC-5: the custom import always writes instructions, so they
    // are hashed; custom recipes have no IBA.
    return { ...fields, sourceHash: sourceHash(fields) };
  });

  const { data: rawReport, error } = await supabase.rpc("import_custom_recipes", {
    recipes: payload as unknown as Json,
  });

  if (error) {
    throw new Error(`Custom recipe import failed: ${error.message}`);
  }

  console.log(`Imported ${payload.length} custom recipe(s).`);

  // The import has committed by now; an unreadable report is a warning, not a failure.
  const report = parseImportReport(rawReport);
  if (report.error === null) {
    formatFreshnessReport(report.data).forEach((line) => console.log(line));
  } else {
    console.warn(`Could not read the freshness report: ${report.error}`);
  }

  const anthropicApiKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicApiKey) {
    console.warn(
      "ANTHROPIC_API_KEY not set; skipping catalog translation, ingredient classification, and fame scoring.",
    );
    return;
  }

  // Runs after the import transaction above has committed, not inside its
  // advisory lock (AC-9); only genuinely new or changed rows are
  // (re)translated (AC-17).
  const anthropic = new Anthropic({ apiKey: anthropicApiKey });
  try {
    await translateCatalog(supabase, anthropic);
  } catch (translationError) {
    console.error(
      "Catalog translation step failed; will retry on the next import run:",
      translationError,
    );
  }

  // Same non fatal handling as the translation step above (spec 0022, AC-9):
  // a failure here must never block or roll back the custom recipe import.
  try {
    await classifyIngredients(supabase, anthropic, {
      categoryOverrides: overrides.ingredientCategories ?? {},
    });
  } catch (classificationError) {
    console.error(
      "Ingredient classification step failed; will retry on the next import run:",
      classificationError,
    );
  }

  // Spec 0056 AC-9: same fame tail as the TheCocktailDB import; never throws.
  formatFameReport(
    await scoreUnscoredRecipes(supabase, anthropic, { limit: FAME_TAIL_LIMIT }),
  ).forEach((line) => console.log(line));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
