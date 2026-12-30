// Propose step for spec 0065 (ingredient substitution suggestions), AC-13.
// Asks Claude Haiku 5.5 for up to 5 ranked one way swaps per ingredient
// (substitute, ratio, optional note), picking only from the catalog it is
// given, and writes a review file sorted by name. For an alcoholic
// ingredient it also asks for up to 3 non alcoholic swaps (spec 0076
// AC-13), listed after the bar swaps; apply ranks those 6 to 8. Never writes to the
// database; apply-ingredient-substitutes.ts turns the entries you mark
// "reviewed": true into SQL for the SQL editor.
//
// Usage:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ANTHROPIC_API_KEY=... pnpm propose-ingredient-substitutes
//   --all            every ingredient, not only the ones with no substitutes_reviewed_at,
//                    except ingredients an admin edited in the web admin (spec 0087)
//   --include-admin  with --all only: include admin edited ingredients too, listing
//                    each one's stored swaps as "current" in its review entry
//   --limit n        only the first n ingredients, for a thin test run
//   --top n          the n ingredients used in the most live recipes, after dropping
//                    staples, reviewed, and admin edited ones (spec 0111 AC-12). Not
//                    with --all, --include-admin, or --limit. Run it only after the
//                    spec 0076 mocktail seed is applied, so nothing is reviewed twice.
//   --force          replace an existing review file
import { CLAUDE_HAIKU_MODEL } from "../src/claudeModel";
import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { Database } from "../src/database.types";
import { isAlcoholicCategory } from "../src/ingredientCategory";
import {
  sanitizeProposedSubstitutes,
  substituteProposeTarget,
  topUsedSubstituteTargets,
  withCurrentSubstitutes,
  type CatalogIngredientRef,
  type CurrentSubstitute,
  type SubstituteReviewEntry,
} from "../src/ingredientSubstituteProposals";
import {
  assertSameIds,
  chunk,
  fetchAllRows,
  flagValue,
  MAX_RETRIES,
  parseLimitFlag,
  refuseToOverwrite,
  requireEnv,
  reviewFilePath,
  withRetry,
  writeReviewFile,
} from "./review-file";

const REVIEW_FILE_PATH = reviewFilePath("ingredient-substitutes-proposals.json");
const BATCH_SIZE = 20;

const PickSchema = z.object({
  key: z.string().describe("The substitute's key from the catalog."),
  ratio: z.number().describe("Multiply the original amount by this, 0.25 to 4."),
  note: z
    .string()
    .nullable()
    .describe("Optional, under 120 characters: what changes in the drink."),
});

const ResponseSchema = z.object({
  ingredients: z.array(
    z.object({
      key: z.string().describe("The key of the ingredient that is out, echoed exactly."),
      substitutes: z.array(PickSchema).describe("Up to 5 bar swaps, best first."),
      nonAlcoholicSubstitutes: z
        .array(PickSchema)
        .describe(
          "Only for an alcoholic ingredient: up to 3 non alcoholic swaps, best first. Empty otherwise.",
        ),
    }),
  ),
});

interface CatalogIngredient extends CatalogIngredientRef {
  readonly key: string;
}

const INSTRUCTIONS =
  `You help bartenders working a shift. When an ingredient is out of stock, they need a ` +
  `swap they can pour right now. For each ingredient you are asked about, list up to 5 ` +
  `substitutes from the catalog, best first, that a good bartender would actually use in ` +
  `its place in most cocktails. Swaps are one way: only answer "if this is out, use that". ` +
  `Pick only keys from the catalog below, never the ingredient itself. Keep the swap in ` +
  `the same role: a spirit for a spirit of a similar style, a liqueur for a liqueur, a ` +
  `citrus juice for a citrus juice, a syrup for a syrup. Never suggest an alcoholic ` +
  `substitute for a non alcoholic ingredient. The ratio multiplies the original amount ` +
  `(1 for a like for like swap, below 1 when the substitute is stronger or sweeter, above ` +
  `1 when it is weaker), between 0.25 and 4. Add a short note (under 120 characters, plain ` +
  `English, no dashes) only when it helps, such as how the flavor changes. Return an empty ` +
  `list when no catalog item is a sensible swap: an empty list is a good answer for ` +
  `garnishes, specific brands with no close match, and unusual ingredients. ` +
  `Some ingredients asked about are marked "alcoholic". For those, also fill ` +
  `nonAlcoholicSubstitutes with up to 3 swaps someone not drinking would use to make the ` +
  `drink without alcohol, best first, picked only from catalog items whose category is ` +
  `citrus or other (never spirit, liqueur, wine_beer, or unknown). Prefer the matching ` +
  `"Non alcoholic ..." item when the catalog has one, then a juice, syrup, tea, or soda ` +
  `that plays the same role. Leave it empty when nothing non alcoholic plays that role, ` +
  `and always leave it empty for ingredients not marked alcoholic. Return one ` +
  `entry per ingredient asked about, echoing its key exactly.`;

function askedLine(ingredient: CatalogIngredient): string {
  const label = `${ingredient.key}: ${ingredient.name} (${ingredient.category ?? "unknown"})`;
  return isAlcoholicCategory(ingredient.category) ? `${label} alcoholic` : label;
}

function catalogText(catalog: readonly CatalogIngredient[]): string {
  return catalog
    .map(
      (ingredient) => `${ingredient.key}: ${ingredient.name} (${ingredient.category ?? "unknown"})`,
    )
    .join("\n");
}

async function proposeBatch(
  anthropic: Anthropic,
  system: string,
  batch: readonly CatalogIngredient[],
  byKey: ReadonlyMap<string, CatalogIngredient>,
  byId: ReadonlyMap<string, CatalogIngredientRef>,
): Promise<SubstituteReviewEntry[]> {
  const asked = batch.map(askedLine).join("\n");

  const message = await anthropic.messages.parse({
    model: CLAUDE_HAIKU_MODEL,
    max_tokens: 8192,
    // The catalog is the same for every batch, so it is cached after the first call.
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: `Ingredients that are out:\n${asked}` }],
    output_config: { format: zodOutputFormat(ResponseSchema) },
  });

  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error(`no parseable response (stop_reason: ${message.stop_reason})`);
  }

  assertSameIds(
    batch.map((ingredient) => ingredient.key),
    parsed.ingredients.map((ingredient) => ingredient.key),
  );

  return parsed.ingredients.flatMap((answer) => {
    const ingredient = byKey.get(answer.key);
    if (!ingredient) {
      return [];
    }
    // Bar swaps then non alcoholic ones; sanitize sorts them by kind and caps each.
    const picks = [...answer.substitutes, ...answer.nonAlcoholicSubstitutes].flatMap((pick) => {
      const substitute = byKey.get(pick.key);
      return substitute ? [{ id: substitute.id, ratio: pick.ratio, note: pick.note }] : [];
    });
    return [
      {
        id: ingredient.id,
        name: ingredient.name,
        category: ingredient.category,
        reviewed: false,
        substitutes: sanitizeProposedSubstitutes(ingredient, picks, byId),
      },
    ];
  });
}

/** The stored swaps of the given ingredients, read only (spec 0087 AC-11). */
async function readCurrentSubstitutes(
  supabase: ReturnType<typeof createClient<Database>>,
  ingredientIds: ReadonlySet<string>,
  byId: ReadonlyMap<string, { readonly name: string }>,
): Promise<ReadonlyMap<string, readonly CurrentSubstitute[]>> {
  if (ingredientIds.size === 0) return new Map();
  const { data, error } = await supabase
    .from("ingredient_substitutes")
    .select("ingredient_id, substitute_ingredient_id, rank, ratio, note")
    .in("ingredient_id", [...ingredientIds])
    .order("rank");
  if (error) {
    console.error("Failed to read the current swaps of admin edited ingredients:", error);
    process.exit(1);
  }
  return (data ?? []).reduce((map, row) => {
    const swap: CurrentSubstitute = {
      id: row.substitute_ingredient_id,
      name: byId.get(row.substitute_ingredient_id)?.name ?? "",
      rank: row.rank,
      ratio: Number(row.ratio),
      note: row.note,
    };
    return new Map(map).set(row.ingredient_id, [...(map.get(row.ingredient_id) ?? []), swap]);
  }, new Map<string, readonly CurrentSubstitute[]>());
}

/** `--top n`: a positive integer, alone (spec 0111 AC-12); undefined when not passed. */
function parseTopFlag(): number | undefined {
  if (!process.argv.includes("--top")) return undefined;
  // A trailing `--top` has no value: stop rather than run the default (or `--all`) proposal.
  const value = flagValue("--top");
  if (value === undefined) {
    console.error("--top needs a number, for example --top 100.");
    process.exit(1);
  }
  const top = Number(value);
  if (!Number.isInteger(top) || top < 1) {
    console.error(`--top must be a positive integer, got "${value}".`);
    process.exit(1);
  }
  const clashes = ["--all", "--include-admin", "--limit"].filter((flag) =>
    process.argv.includes(flag),
  );
  if (clashes.length > 0) {
    console.error(`--top can't be combined with ${clashes.join(", ")}.`);
    process.exit(1);
  }
  return top;
}

async function main() {
  const top = parseTopFlag();
  const all = process.argv.includes("--all");
  const includeAdmin = process.argv.includes("--include-admin");
  const force = process.argv.includes("--force");
  const limit = parseLimitFlag();
  if (includeAdmin && !all) {
    console.error("--include-admin only works together with --all.");
    process.exit(1);
  }
  refuseToOverwrite(REVIEW_FILE_PATH, force);

  const env = requireEnv(["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY"]);
  const supabase = createClient<Database>(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

  // Paged: one select stops at the 1,000 row API cap and the catalog is larger.
  const rows = await fetchAllRows("ingredients", (from, to) =>
    supabase
      .from("ingredients")
      .select("id, name, category, is_staple, substitutes_reviewed_at, substitutes_source")
      .order("name")
      .order("id")
      .range(from, to),
  );
  // Short keys keep the prompt small and mean Haiku can only answer with
  // catalog items: an unknown key is simply dropped.
  const catalog: CatalogIngredient[] = rows.map((row, index) => ({
    key: `i${index + 1}`,
    id: row.id,
    name: row.name,
    category: row.category,
  }));
  const byKey = new Map(catalog.map((ingredient) => [ingredient.key, ingredient]));
  const byId = new Map(catalog.map((ingredient) => [ingredient.id, ingredient]));

  // Staples (Ice, Water) never get a banner block (AC-1), so they are not
  // asked about. Admin edits are left alone unless --include-admin (spec 0087 AC-11).
  const decisions = rows.map((row) => substituteProposeTarget(row, { all, includeAdmin }));
  // Spec 0111 AC-12: --top ranks by distinct live recipes, the same filter
  // match_recipes_to_pantry uses (recipes.deleted_at is null).
  const usage =
    top === undefined
      ? []
      : await fetchAllRows("recipe_ingredients", (from, to) =>
          supabase
            .from("recipe_ingredients")
            .select("recipe_id, ingredient_id, recipes!inner(deleted_at)")
            .is("recipes.deleted_at", null)
            .order("recipe_id")
            .order("sort_order")
            .order("ingredient_id")
            .range(from, to),
        );
  const topIds =
    top === undefined
      ? null
      : new Set(topUsedSubstituteTargets(rows, usage, top).map((row) => row.id));
  const targets =
    topIds === null
      ? catalog.filter((_, index) => decisions[index] === "target").slice(0, limit)
      : catalog.filter((ingredient) => topIds.has(ingredient.id));
  const adminSkipped = decisions.filter((decision) => decision === "admin_skipped").length;
  if (adminSkipped > 0) {
    console.log(
      `Skipped ${adminSkipped} admin edited ingredients. Pass --include-admin to propose for them too.`,
    );
  }

  const adminTargetIds = new Set(
    targets
      .filter(
        (ingredient) =>
          rows.find((row) => row.id === ingredient.id)?.substitutes_source === "admin",
      )
      .map((ingredient) => ingredient.id),
  );
  const currentById = await readCurrentSubstitutes(supabase, adminTargetIds, byId);
  if (adminTargetIds.size > 0) {
    console.warn(
      `Warning: ${adminTargetIds.size} admin edited ingredients are included. Their review entries list the stored swaps as "current"; applying replaces them.`,
    );
  }

  const system = `${INSTRUCTIONS}\n\nCatalog (key: name (category)):\n${catalogText(catalog)}`;
  console.log(
    `Proposing substitutes for ${targets.length} of ${catalog.length} ingredients in batches of ${BATCH_SIZE}...`,
  );

  let entries: readonly SubstituteReviewEntry[] = [];
  let dropped = 0;

  for (const batch of chunk(targets, BATCH_SIZE)) {
    const result = await withRetry(`Batch starting with "${batch[0]?.name}"`, () =>
      proposeBatch(anthropic, system, batch, byKey, byId),
    );
    if (result) {
      entries = [...entries, ...withCurrentSubstitutes(result, currentById)].sort((a, b) =>
        a.name.localeCompare(b.name),
      );
      writeReviewFile(REVIEW_FILE_PATH, entries);
      console.log(`Proposed ${entries.length} of ${targets.length}.`);
    } else {
      dropped += batch.length;
      console.error(
        `Dropped the batch starting with "${batch[0]?.name}" after ${MAX_RETRIES} failed attempts.`,
      );
    }
  }

  console.log(
    `Done. ${entries.length} entries in ${REVIEW_FILE_PATH}.` +
      (dropped > 0 ? ` ${dropped} ingredients dropped; apply, then rerun to retry them.` : "") +
      ` Edit each entry (order is rank, ratio, note; for an alcoholic ingredient, non alcoholic swaps rank 6 to 8 after the bar swaps), set "reviewed": true, then run apply-ingredient-substitutes.`,
  );
}

main();
