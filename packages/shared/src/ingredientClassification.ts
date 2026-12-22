// Ingredient category classification for spec 0022 (batch cocktail
// conversion), used by both the one-time classify-ingredients.ts backfill
// script and the import job's ongoing classification step. Kept out of
// index.ts's export barrel since it pulls in @anthropic-ai/sdk, a service
// role only dependency that must never reach the web/mobile client bundles;
// import it via "@bartendingapp/shared/ingredient-classification" instead.
//
// Skips ingredients whose source_name_hash already matches the ingredient's
// current name (AC-9), so a call only classifies new or renamed ingredients,
// bounding ongoing AI cost regardless of how often it runs. Mirrors
// catalogTranslation.ts's hash gated batching/retry pattern (spec 0020).
//
// Spec 0066 adds wine_beer, takes the category list from ingredientCategory.ts,
// and lets reviewed overrides (catalogOverrides.json ingredientCategories)
// win over Haiku whatever the hash says.
import { CLAUDE_HAIKU_MODEL } from "./claudeModel";
import type { SupabaseClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { createHash } from "node:crypto";
import type { Database } from "./database.types";
import {
  INGREDIENT_CATEGORIES,
  isNormalizedNameKey,
  type IngredientCategory,
} from "./ingredientCategory";

const BATCH_SIZE = 10;
const MAX_RETRIES = 3;

function sourceNameHash(name: string): string {
  return createHash("sha256").update(name).digest("hex");
}

const ClassificationBatchSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      category: z.enum(INGREDIENT_CATEGORIES),
    }),
  ),
});

/** The classifier instructions (spec 0066 AC-7); the items follow them. */
export const CLASSIFICATION_INSTRUCTIONS =
  "Classify each cocktail ingredient below into exactly one category:\n" +
  '- "spirit": a base spirit like vodka, gin, rum, whiskey, tequila, mezcal, brandy.\n' +
  '- "liqueur": a flavored, typically lower proof modifier like triple sec, amaretto, ' +
  "cordials; also every fortified or aromatized wine (vermouth, sherry, port, Lillet, " +
  "Madeira, Marsala) and every bitters.\n" +
  '- "wine_beer": unfortified still or sparkling wine (red wine, white wine, rosé, ' +
  "champagne, prosecco, cava), beer of any style (lager, ale, stout, porter, and branded " +
  "beers like Corona or Guinness), hard cider, sake, and mead.\n" +
  '- "citrus": a citrus fruit or its juice, e.g. lime, lemon, orange, grapefruit.\n' +
  '- "other": anything else: mixers, syrups, garnishes, non citrus fruit, dairy, etc.\n' +
  "When a name could be alcoholic, choose an alcoholic category (spirit, liqueur, or " +
  'wine_beer): a bare "Cider" or "Apple Cider" is "wine_beer". Only a name that is ' +
  'clearly a soft drink stays "other": ginger beer, ginger ale, root beer, and anything ' +
  "marked alcohol free, non alcoholic, or 0.0%.\n" +
  "Classify from the ingredient name alone. Return one item per input, in the same " +
  "order, referencing each by its id.";

/** Reviewed category fixes keyed by `ingredients.normalized_name` (AC-8). */
export type CategoryOverrides = Readonly<Record<string, IngredientCategory>>;

const CategoryOverridesSchema = z.record(
  z.string().refine(isNormalizedNameKey, {
    message: "keys must be in normalized_name form (lowercase, trimmed, single spaces)",
  }),
  z.enum(INGREDIENT_CATEGORIES),
);

/**
 * Validates an `ingredientCategories` map read from catalogOverrides.json
 * (undefined gives an empty map). The import job validates the same key rule
 * and enum in its own zod schema; this is for the shared classify script.
 */
export function parseCategoryOverrides(
  raw: unknown,
): { ok: true; overrides: CategoryOverrides } | { ok: false; error: string } {
  if (raw === undefined) {
    return { ok: true, overrides: {} };
  }
  const result = CategoryOverridesSchema.safeParse(raw);
  if (!result.success) {
    // A bad record key nests its own message one level down in zod v4.
    const issues = result.error.issues
      .flatMap((issue) =>
        "issues" in issue && Array.isArray(issue.issues) && issue.issues.length > 0
          ? issue.issues.map((inner) => ({ path: issue.path, message: inner.message }))
          : [{ path: issue.path, message: issue.message }],
      )
      .map((issue) => `  ingredientCategories.${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    return { ok: false, error: issues };
  }
  return { ok: true, overrides: result.data };
}

interface IngredientInput {
  id: string;
  name: string;
}

export interface IngredientRow {
  readonly id: string;
  readonly name: string;
  /** Nullable in the generated types; a null never matches an override. */
  readonly normalized_name: string | null;
  readonly category: string | null;
  readonly category_source_name_hash: string | null;
}

export interface CategoryOverridePlan {
  /** Rows to set to their override category, with the hash of their current name. */
  readonly updates: ReadonlyArray<{ id: string; category: IngredientCategory; hash: string }>;
  /** Every row with an override, changed or not; never sent to Haiku. */
  readonly overriddenIds: ReadonlySet<string>;
  /** Override keys that match no ingredient's normalized_name. */
  readonly unmatchedKeys: readonly string[];
}

/**
 * Pure: which rows an override sets (AC-8). A row with an entry is updated
 * whenever its category differs from the entry, whatever its hash says, and
 * is left out of the Haiku batches either way.
 */
export function applyCategoryOverrides(
  rows: readonly IngredientRow[],
  overrides: CategoryOverrides,
): CategoryOverridePlan {
  const overridden = rows.flatMap((row) => {
    const key = row.normalized_name;
    return key !== null && Object.prototype.hasOwnProperty.call(overrides, key)
      ? [{ row, key, category: overrides[key]! }]
      : [];
  });
  const matched = new Set(overridden.map(({ key }) => key));
  return {
    updates: overridden
      .filter(({ row, category }) => row.category !== category)
      .map(({ row, category }) => ({ id: row.id, category, hash: sourceNameHash(row.name) })),
    overriddenIds: new Set(overridden.map(({ row }) => row.id)),
    unmatchedKeys: Object.keys(overrides).filter((key) => !matched.has(key)),
  };
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function withRetry<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (error) {
      const isLast = attempt === MAX_RETRIES - 1;
      console.error(`${label} failed (attempt ${attempt + 1}/${MAX_RETRIES}): ${error}`);
      if (isLast) {
        return null;
      }
      await new Promise((resolve) => setTimeout(resolve, 2 ** attempt * 1000));
    }
  }
  return null;
}

async function classifyBatch(anthropic: Anthropic, batch: IngredientInput[]) {
  const itemsText = batch.map((item) => `id: ${item.id}\nname: ${item.name}`).join("\n---\n");

  const message = await anthropic.messages.parse({
    model: CLAUDE_HAIKU_MODEL,
    // Haiku 5.5 thinks by default; off keeps 4.5's token use and latency.
    thinking: { type: "disabled" },
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content: `${CLASSIFICATION_INSTRUCTIONS}\n\n${itemsText}`,
      },
    ],
    output_config: {
      format: zodOutputFormat(ClassificationBatchSchema),
    },
  });

  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error("ingredient classification call did not return a parseable response");
  }
  return parsed.items;
}

async function updateCategory(
  supabase: SupabaseClient<Database>,
  row: { id: string; category: IngredientCategory; hash: string },
): Promise<boolean> {
  const { error } = await supabase
    .from("ingredients")
    .update({ category: row.category, category_source_name_hash: row.hash })
    .eq("id", row.id);
  if (error) {
    console.error(`Failed to update ingredient ${row.id}'s category:`, error);
    return false;
  }
  return true;
}

/** Prints how many ingredients are still null (AC-10); a read failure is logged, never thrown. */
async function reportUnclassified(supabase: SupabaseClient<Database>): Promise<void> {
  const { count, error } = await supabase
    .from("ingredients")
    .select("id", { count: "exact", head: true })
    .is("category", null);
  if (error || count === null) {
    console.error("Could not count unclassified ingredients:", error ?? "no count returned");
    return;
  }
  console.log(
    `${count} ingredients are still unclassified; they count as alcohol until classified.`,
  );
}

export interface ClassifyIngredientsOptions {
  reprocessAll?: boolean;
  /** Reviewed fixes that always win over Haiku (spec 0066 AC-8). */
  categoryOverrides?: CategoryOverrides;
}

// Sets every overridden row first, then classifies every other ingredient
// whose source_name_hash no longer matches its current name (or every other
// row, with reprocessAll). Safe to call after every catalog import: unchanged
// rows are skipped via the hash check, so cost is bounded to genuinely new or
// renamed ingredients regardless of how often it runs (AC-9). Ends by
// printing the unclassified count (spec 0066 AC-10).
export async function classifyIngredients(
  supabase: SupabaseClient<Database>,
  anthropic: Anthropic,
  { reprocessAll = false, categoryOverrides = {} }: ClassifyIngredientsOptions = {},
): Promise<void> {
  const { data: ingredients, error } = await supabase
    .from("ingredients")
    .select("id, name, normalized_name, category, category_source_name_hash");

  if (error) {
    throw new Error(`Failed to read ingredients: ${error.message}`);
  }

  const rows = ingredients ?? [];
  const plan = applyCategoryOverrides(rows, categoryOverrides);
  plan.unmatchedKeys.forEach((key) =>
    console.warn(`ingredientCategories: "${key}" matches no ingredient's normalized_name.`),
  );

  let overridden = 0;
  for (const update of plan.updates) {
    if (await updateCategory(supabase, update)) {
      overridden += 1;
    }
  }
  if (plan.updates.length > 0) {
    console.log(`Set ${overridden} of ${plan.updates.length} ingredients from overrides.`);
  }

  const inputs: (IngredientInput & { hash: string })[] = rows
    .filter((i) => !plan.overriddenIds.has(i.id))
    .map((i) => ({
      id: i.id,
      name: i.name,
      hash: sourceNameHash(i.name),
      currentHash: i.category_source_name_hash,
    }))
    .filter((i) => reprocessAll || i.currentHash !== i.hash)
    .map(({ id, name, hash }) => ({ id, name, hash }));

  console.log(`Classifying ${inputs.length} ingredients in batches of ${BATCH_SIZE}...`);

  let classified = 0;
  let skipped = 0;

  for (const batch of chunk(inputs, BATCH_SIZE)) {
    const result = await withRetry(
      `ingredient classification batch starting with "${batch[0]?.name}"`,
      () => classifyBatch(anthropic, batch),
    );

    if (!result) {
      skipped += batch.length;
      continue;
    }

    const byId = new Map(batch.map((i) => [i.id, i]));
    const updates = result
      .filter((r) => byId.has(r.id))
      .map((r) => ({ id: r.id, category: r.category, hash: byId.get(r.id)!.hash }));

    for (const update of updates) {
      if (await updateCategory(supabase, update)) {
        classified += 1;
      } else {
        skipped += 1;
      }
    }

    console.log(`Classified batch of ${updates.length} ingredients (${classified} so far).`);
  }

  console.log(
    `Ingredient classification done. ${classified} classified, ${skipped} skipped after retries.` +
      (skipped > 0 ? " Rerun to retry skipped ingredients." : ""),
  );

  await reportUnclassified(supabase);
}
