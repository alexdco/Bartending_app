// Recipe build method/straining and bartender shorthand alias
// classification, used by the one-time classify-method-and-aliases.ts
// backfill script. Mirrors recipeClassification.ts's structure and hash
// gated batching/retry pattern, but is its own module since it gates on
// recipes.method_source_name_hash, a separate column from difficulty's
// gate (method/straining/aliases are a genuinely different classification
// concern, not the same Haiku call). Kept out of index.ts's export barrel
// since it pulls in @anthropic-ai/sdk, a service role only dependency that
// must never reach the web/mobile client bundles; import it via
// "@bartendingapp/shared/method-and-alias-classification" instead.
//
// method/straining are written directly to recipes.method/straining, gated
// by method_source_name_hash. Aliases are inserted into recipe_aliases
// (source = 'generated'); existing generated aliases for a reclassified
// recipe are replaced, manual aliases are never touched.
//
// Spec 0054 AC-8: method is one of RECIPE_METHODS or null (an enum in the
// structured output). The classifier writes method_source = 'classifier'
// with a non null method, and never changes method or method_source on a
// recipe an admin set (method_source = 'admin'), even with --all; straining
// and aliases are still written there. That includes an admin's "No method"
// mark (method null with source admin, spec 0090 AC-4). A null result clears
// a classifier method and still stamps the hash, so a normal run skips an
// unclear recipe until its instructions change; --null-only (spec 0090 AC-5)
// retries every Not set recipe (method and source both null) whatever its
// hash, and --all retries everything. A failed batch writes nothing, so its
// hashes stay old and the next run retries it. Every run ends by listing the
// recipes still Not set, for an admin to finish in the list's Not set filter.
//
// Spec 0094 AC-2, AC-3: the same call also says whether the drink needs a
// strainer or a muddler. The answer goes to recipes.extra_tools with source
// 'classifier' in a second update, guarded so an admin value (source 'admin')
// is never changed, even by an admin save that lands mid run. A normal run
// also picks up every recipe whose extra_tools is still null. With
// --extra-tools-only, only null extra_tools rows are classified and only
// extra_tools is written (method, straining, aliases, and the hash stay).
import { CLAUDE_HAIKU_MODEL } from "./claudeModel";
import type { SupabaseClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { createHash } from "node:crypto";
import type { Database } from "./database.types";
import type { ExtraTool } from "./gear";
import { RECIPE_METHODS, toRecipeMethod, type RecipeMethod } from "./recipes";

const BATCH_SIZE = 10;
const MAX_RETRIES = 3;
const MAX_ALIASES_PER_RECIPE = 5;

function sourceNameHash(instructions: string): string {
  return createHash("sha256").update(instructions).digest("hex");
}

const ClassificationBatchSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      method: z.enum(RECIPE_METHODS).nullable(),
      straining: z.string().max(40).nullable(),
      aliases: z.array(z.string().max(40)).max(MAX_ALIASES_PER_RECIPE),
      // Spec 0094 AC-2: required, defined in the prompt.
      needs_strainer: z.boolean(),
      needs_muddler: z.boolean(),
    }),
  ),
});

interface RecipeInput {
  id: string;
  name: string;
  instructions: string;
}

export type ExtraToolsColumnsUpdate =
  { extra_tools: ExtraTool[]; extra_tools_source: "classifier" } | Record<string, never>;

/**
 * The extra tools columns a classifier result writes (spec 0094 AC-2):
 * nothing on an admin value, nothing when either answer is missing or not a
 * boolean, else the tools in the fixed order strainer, muddler (`[]` when
 * neither) with source 'classifier'.
 */
export function extraToolsColumnsUpdate(
  currentSource: string | null,
  needsStrainer: unknown,
  needsMuddler: unknown,
): ExtraToolsColumnsUpdate {
  if (currentSource === "admin") {
    return {};
  }
  if (typeof needsStrainer !== "boolean" || typeof needsMuddler !== "boolean") {
    return {};
  }
  const tools: ExtraTool[] = [
    ...(needsStrainer ? (["strainer"] as const) : []),
    ...(needsMuddler ? (["muddler"] as const) : []),
  ];
  return { extra_tools: tools, extra_tools_source: "classifier" };
}

export type MethodColumnsUpdate =
  | { method: RecipeMethod; method_source: "classifier" }
  | { method: null; method_source: null }
  | Record<string, never>;

/**
 * The method columns a classifier result writes (spec 0054 AC-8): nothing on
 * an admin pick, the method with source 'classifier' when one came back, and
 * both null otherwise.
 */
export function methodColumnsUpdate(
  currentSource: string | null,
  classified: RecipeMethod | null,
): MethodColumnsUpdate {
  if (currentSource === "admin") {
    return {};
  }
  return classified === null
    ? { method: null, method_source: null }
    : { method: classified, method_source: "classifier" };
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

async function classifyBatch(anthropic: Anthropic, batch: RecipeInput[]) {
  const itemsText = batch
    .map((item) => `id: ${item.id}\nname: ${item.name}\ninstructions: ${item.instructions}`)
    .join("\n---\n");

  const message = await anthropic.messages.parse({
    model: CLAUDE_HAIKU_MODEL,
    // Haiku 5.5 thinks by default; off keeps 4.5's token use and latency.
    thinking: { type: "disabled" },
    max_tokens: 4096,
    messages: [
      {
        role: "user",
        content:
          "For each cocktail below, identify its build method, straining technique, and " +
          "common bartender shorthand names.\n\n" +
          "Method is exactly one of shake, stir, build, blend, or layer, describing how the " +
          "drink is mixed: shake for shaken drinks (a dry shake or whip shake is still " +
          "shake), stir for stirred drinks (a throw or a roll is stir), build for drinks " +
          "made in the serving glass (a swizzle is build), blend for blender drinks, and " +
          "layer for drinks floated in layers.\n" +
          "- Pouring or mixing in the serving glass, with no shaker, mixing glass, or blender, " +
          "is build.\n" +
          '- Instructions that offer a blender or a shaker (for example "prepare in a blender ' +
          'or shaker") are blend, because the blender is the stricter tool.\n' +
          "- A shot or a short drink that is only poured is build.\n" +
          "- Use null for drinks that are cooked, heated, steeped, infused, aged, or batched " +
          "off the bar (hot chocolate, mulled wine, a homemade liqueur, jello shots), for " +
          "instructions with no preparation step at all, and when you are otherwise unsure.\n\n" +
          'Straining is a short phrase (e.g. "Double strain", "Fine strain", "No strain") ' +
          "when the method involves straining, or null if not applicable.\n\n" +
          "Aliases are up to 5 short, common bartender abbreviations or nicknames a working " +
          'bartender would actually say for this drink (e.g. "old f" and "old fash" for an ' +
          'Old Fashioned, "esp mart" for an Espresso Martini). Only include genuinely common ' +
          "shorthand, not a rephrasing of the full name; an empty list is correct when none " +
          "exist.\n\n" +
          "needs_strainer is true when the drink is strained out of a shaker or mixing glass, " +
          "including a fine or double strain. It is false when the drink is dumped into the " +
          "glass, poured unstrained, served with the shaking ice, built in the glass, blended, " +
          "or layered.\n" +
          "needs_muddler is true when the steps muddle, crush, or mash fruit, herbs, sugar, or " +
          "spice. It is false for clapping or slapping herbs, gently pressing a garnish, or " +
          "stirring sugar until it dissolves." +
          `\n\nReturn one item per input, in the same order, referencing each by its ` +
          `id.\n\n${itemsText}`,
      },
    ],
    output_config: {
      format: zodOutputFormat(ClassificationBatchSchema),
    },
  });

  const parsed = message.parsed_output;
  if (!parsed) {
    throw new Error("method/alias classification call did not return a parseable response");
  }
  return parsed.items;
}

export interface ClassifyMethodAndAliasesOptions {
  reprocessAll?: boolean;
  /**
   * Spec 0090 AC-5: classify only Not set recipes (method and method_source
   * both null), ignoring the hash. Can't be combined with reprocessAll.
   */
  nullOnly?: boolean;
  /**
   * Spec 0094 AC-3: classify only recipes whose extra_tools is null,
   * ignoring the hash, and write only extra_tools. Can't be combined with
   * reprocessAll or nullOnly.
   */
  extraToolsOnly?: boolean;
}

type ClassifyInput = RecipeInput & {
  hash: string;
  methodSource: string | null;
  extraToolsSource: string | null;
};

/**
 * Spec 0094 AC-2: writes one result's extra tools in its own update, so
 * the guard never blocks the method write. The `or` filter skips a row an
 * admin saved after the select. Returns "written", "kept" (admin value or no
 * valid answer, nothing written), or "failed".
 */
async function writeExtraTools(
  supabase: SupabaseClient<Database>,
  input: ClassifyInput,
  needsStrainer: unknown,
  needsMuddler: unknown,
): Promise<"written" | "kept" | "failed"> {
  const columns = extraToolsColumnsUpdate(input.extraToolsSource, needsStrainer, needsMuddler);
  if (!("extra_tools" in columns)) {
    return "kept";
  }
  const { error } = await supabase
    .from("recipes")
    .update(columns)
    .eq("id", input.id)
    .or("extra_tools_source.is.null,extra_tools_source.eq.classifier");
  if (error) {
    console.error(`Failed to update recipe ${input.id}'s extra tools:`, error);
    return "failed";
  }
  return "written";
}

// Classifies every recipe whose method_source_name_hash no longer matches
// its current instructions or whose extra_tools is still null (or every row,
// with reprocessAll, or every Not set row, with nullOnly, or every null
// extra_tools row, with extraToolsOnly) into a method, straining technique,
// a set of generated shorthand aliases, and its extra tools.
export async function classifyMethodAndAliases(
  supabase: SupabaseClient<Database>,
  anthropic: Anthropic,
  {
    reprocessAll = false,
    nullOnly = false,
    extraToolsOnly = false,
  }: ClassifyMethodAndAliasesOptions = {},
): Promise<void> {
  if (extraToolsOnly && (reprocessAll || nullOnly)) {
    throw new Error("--extra-tools-only can't be used with --all or --null-only.");
  }
  if (reprocessAll && nullOnly) {
    throw new Error("--all and --null-only can't be used together.");
  }

  const baseQuery = supabase
    .from("recipes")
    .select(
      "id, name, instructions, method_source, method_source_name_hash, extra_tools, extra_tools_source",
    )
    .is("deleted_at", null);

  const { data: recipes, error } = nullOnly
    ? await baseQuery.is("method", null).is("method_source", null)
    : extraToolsOnly
      ? await baseQuery.is("extra_tools", null)
      : await baseQuery;

  if (error) {
    throw new Error(`Failed to read recipes: ${error.message}`);
  }

  const inputs: ClassifyInput[] = (recipes ?? [])
    .map((r) => ({
      id: r.id,
      name: r.name,
      instructions: r.instructions,
      hash: sourceNameHash(r.instructions),
      currentHash: r.method_source_name_hash,
      methodSource: r.method_source,
      extraToolsSource: r.extra_tools_source,
      extraToolsUnset: r.extra_tools === null,
    }))
    .filter(
      (r) =>
        reprocessAll || nullOnly || extraToolsOnly || r.currentHash !== r.hash || r.extraToolsUnset,
    )
    .map(({ id, name, instructions, hash, methodSource, extraToolsSource }) => ({
      id,
      name,
      instructions,
      hash,
      methodSource,
      extraToolsSource,
    }));

  console.log(`Classifying ${inputs.length} recipes in batches of ${BATCH_SIZE}...`);

  let classified = 0;
  let skipped = 0;
  let adminKept = 0;
  let extraToolsWritten = 0;
  let extraToolsKept = 0;
  const methodCounts = new Map<RecipeMethod | "null", number>();

  for (const batch of chunk(inputs, BATCH_SIZE)) {
    const result = await withRetry(
      `method/alias classification batch starting with "${batch[0]?.name}"`,
      () => classifyBatch(anthropic, batch),
    );

    if (!result) {
      skipped += batch.length;
      continue;
    }

    const byId = new Map(batch.map((r) => [r.id, r]));

    for (const item of result) {
      const input = byId.get(item.id);
      if (!input) {
        continue;
      }

      const extraTools = await writeExtraTools(
        supabase,
        input,
        item.needs_strainer,
        item.needs_muddler,
      );
      if (extraTools === "written") extraToolsWritten += 1;
      if (extraTools === "kept") extraToolsKept += 1;

      if (extraToolsOnly) {
        // AC-3: method, straining, aliases, and the hash stay as they are.
        if (extraTools === "failed") {
          skipped += 1;
        } else {
          classified += 1;
        }
        continue;
      }

      const { error: updateError } = await supabase
        .from("recipes")
        .update({
          ...methodColumnsUpdate(input.methodSource, toRecipeMethod(item.method)),
          straining: item.straining,
          method_source_name_hash: input.hash,
        })
        .eq("id", item.id);

      if (updateError) {
        console.error(`Failed to update recipe ${item.id}'s method/straining:`, updateError);
        skipped += 1;
        continue;
      }

      const { error: deleteError } = await supabase
        .from("recipe_aliases")
        .delete()
        .eq("recipe_id", item.id)
        .eq("source", "generated");

      if (deleteError) {
        console.error(`Failed to clear recipe ${item.id}'s generated aliases:`, deleteError);
        skipped += 1;
        continue;
      }

      if (item.aliases.length > 0) {
        const { error: insertError } = await supabase.from("recipe_aliases").insert(
          item.aliases.map((alias) => ({
            recipe_id: item.id,
            alias,
            source: "generated" as const,
          })),
        );

        if (insertError) {
          console.error(`Failed to insert recipe ${item.id}'s aliases:`, insertError);
          skipped += 1;
          continue;
        }
      }

      classified += 1;
      if (input.methodSource === "admin") {
        adminKept += 1;
      } else {
        const key = toRecipeMethod(item.method) ?? "null";
        methodCounts.set(key, (methodCounts.get(key) ?? 0) + 1);
      }
    }

    console.log(`Classified batch of ${result.length} recipes (${classified} so far).`);
  }

  const perMethod = [...RECIPE_METHODS, "null" as const]
    .map((key) => `${key}: ${methodCounts.get(key) ?? 0}`)
    .join(", ");

  console.log(
    extraToolsOnly
      ? `Extra tools classification done. ${classified} classified, ${skipped} failed after ` +
          `retries.`
      : `Method/alias classification done. ${classified} classified, ${skipped} failed after ` +
          `retries, ${adminKept} admin methods kept.\nMethods written: ${perMethod}.` +
          (skipped > 0 ? " Rerun to retry failed recipes." : ""),
  );
  console.log(
    `Extra tools: ${extraToolsWritten} written, ${extraToolsKept} kept (admin value or no ` +
      `valid answer).`,
  );

  if (!extraToolsOnly) {
    await reportNotSet(supabase);
  }
  await reportExtraTools(supabase);
}

/**
 * Spec 0094 AC-3: a fresh count of published recipes needing a strainer, a
 * muddler, and neither, and the names still not classified (null), which a
 * rerun retries.
 */
async function reportExtraTools(supabase: SupabaseClient<Database>): Promise<void> {
  const live = () =>
    supabase.from("recipes").select("id", { count: "exact", head: true }).is("deleted_at", null);

  const [strainer, muddler, neither, unset] = await Promise.all([
    live().contains("extra_tools", ["strainer"]),
    live().contains("extra_tools", ["muddler"]),
    live().filter("extra_tools", "eq", "{}"),
    supabase
      .from("recipes")
      .select("name")
      .is("deleted_at", null)
      .is("extra_tools", null)
      .order("name"),
  ]);

  const failed = [strainer, muddler, neither, unset].find((result) => result.error);
  if (failed?.error) {
    console.error(`Failed to count extra tools: ${failed.error.message}`);
    return;
  }

  const names = (unset.data ?? []).map((row) => row.name);
  console.log(
    `Published recipes needing a strainer: ${strainer.count ?? 0}, a muddler: ` +
      `${muddler.count ?? 0}, neither: ${neither.count ?? 0}.\n` +
      (names.length === 0
        ? "No published recipe has unclassified extra tools."
        : `${names.length} published recipes still have unclassified extra tools (rerun ` +
          `--extra-tools-only to retry):\n${names.map((name) => `  - ${name}`).join("\n")}`),
  );
}

/**
 * Spec 0090 AC-5: lists the published recipes still Not set (method and
 * source both null), including any from failed batches, so an admin can
 * finish them in the admin list's Not set filter.
 */
async function reportNotSet(supabase: SupabaseClient<Database>): Promise<void> {
  const { data, error } = await supabase
    .from("recipes")
    .select("name")
    .is("deleted_at", null)
    .is("method", null)
    .is("method_source", null)
    .order("name");

  if (error) {
    console.error(`Failed to list recipes still Not set: ${error.message}`);
    return;
  }

  const names = (data ?? []).map((row) => row.name);
  console.log(
    names.length === 0
      ? "No published recipe is Not set."
      : `${names.length} published recipes still Not set (finish them in the admin list's ` +
          `Not set filter):\n${names.map((name) => `  - ${name}`).join("\n")}`,
  );
}
