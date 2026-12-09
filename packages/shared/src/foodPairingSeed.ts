/**
 * Food pairing suggestions (spec 0085), the food list pipeline: the review
 * file validator, the catalog summary the propose prompt sends, and the SQL
 * builders for the reviewed seed and later `--update` migrations; and the
 * recipe picks pipeline: the picks review file validator and the payload the
 * apply RPC takes. Pure, no I/O. Kept out of the `index.ts` barrel, like
 * `glossarySeed.ts`.
 */
import { z } from "zod/v4";
import { FOOD_GROUPS, isFoodGroup, validatePairingSelection, type FoodGroup } from "./foodPairings";
import { sqlLiteral } from "./ingredientSubstituteProposals";
import { NON_DEFAULT_LOCALES, type NonDefaultLocale } from "./locale";

/** Mirrors `pairing_foods_id_format` (AC-10). */
export const PAIRING_FOOD_ID_PATTERN = /^[a-z][a-z0-9_]{1,40}$/;
/** Mirrors the name checks on `pairing_foods` and `pairing_food_translations` (AC-10). */
export const PAIRING_FOOD_NAME_MAX = 60;
/** AC-5: how many foods a proposals file should hold. */
export const PROPOSED_FOOD_COUNT = { min: 50, max: 80 } as const;
/** AC-5: how many non staple ingredients the catalog summary lists. */
export const SUMMARY_TOP_INGREDIENTS = 60;

export type FoodNames = Readonly<Record<NonDefaultLocale, string>>;

/** One food as the review file holds it (AC-5). */
export interface FoodProposal {
  readonly id: string;
  readonly name: string;
  readonly food_group: FoodGroup;
  readonly names: FoodNames;
  readonly reviewed: boolean;
}

/** One food ready to write: trimmed, with its 1 based place in its group. */
export interface PairingFoodSeedRow {
  readonly id: string;
  readonly name: string;
  readonly foodGroup: FoodGroup;
  readonly sortOrder: number;
  /** Partial only for a live snapshot read back from the database. */
  readonly names: Readonly<Partial<Record<NonDefaultLocale, string>>>;
}

export type FoodProposalsValidation =
  | { readonly ok: true; readonly foods: readonly PairingFoodSeedRow[] }
  | { readonly ok: false; readonly errors: readonly string[] };

const EntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  food_group: z.string(),
  names: z.record(z.string(), z.unknown()),
  reviewed: z.boolean(),
});

/** Database `char_length` counts code points, not UTF-16 units. */
const charLength = (value: string): number => [...value].length;

const nameProblem = (label: string, value: unknown): string | null => {
  if (typeof value !== "string" || value.trim() === "") return `${label} is missing or blank`;
  return charLength(value.trim()) > PAIRING_FOOD_NAME_MAX
    ? `${label} is over ${PAIRING_FOOD_NAME_MAX} characters`
    : null;
};

const groupIndex = (group: FoodGroup): number => FOOD_GROUPS.indexOf(group);

/** 1 based position of each food within its group, in the given order. */
const withSortOrder = (
  foods: readonly Omit<PairingFoodSeedRow, "sortOrder">[],
): readonly PairingFoodSeedRow[] =>
  foods.map((food, index) => ({
    ...food,
    sortOrder: foods.slice(0, index + 1).filter((f) => f.foodGroup === food.foodGroup).length,
  }));

/** Stable sort into `FOOD_GROUPS` order, keeping file order within a group. */
export const inGroupOrder = <T extends { readonly food_group: FoodGroup }>(
  foods: readonly T[],
): readonly T[] =>
  foods
    .map((food, index) => ({ food, index }))
    .sort(
      (a, b) => groupIndex(a.food.food_group) - groupIndex(b.food.food_group) || a.index - b.index,
    )
    .map(({ food }) => food);

/**
 * Every AC-6 check over a whole food review file. Collects all problems
 * rather than stopping at the first. With `requireReviewed`, any entry still
 * marked `reviewed: false` is an error (apply); propose validates without it.
 */
export function validateFoodProposals(
  raw: unknown,
  { requireReviewed }: { readonly requireReviewed: boolean },
): FoodProposalsValidation {
  if (!Array.isArray(raw)) return { ok: false, errors: ["The file must hold a JSON array."] };

  const parsed = raw.map((entry, index) => ({ index, result: EntrySchema.safeParse(entry) }));
  const shapeErrors = parsed
    .filter(({ result }) => !result.success)
    .map(
      ({ index }) =>
        `Entry ${index + 1}: needs id, name, food_group (strings), names (object), reviewed (boolean).`,
    );
  if (shapeErrors.length > 0) return { ok: false, errors: shapeErrors };

  const entries = parsed.flatMap(({ result }) => (result.success ? [result.data] : []));
  const label = (entry: { id: string }, index: number) => `Entry ${index + 1} (${entry.id})`;

  const entryErrors = entries.flatMap((entry, index) => {
    const at = label(entry, index);
    return [
      requireReviewed && !entry.reviewed ? `${at}: still marked "reviewed": false.` : null,
      PAIRING_FOOD_ID_PATTERN.test(entry.id)
        ? null
        : `${at}: id must match ${PAIRING_FOOD_ID_PATTERN.source}.`,
      isFoodGroup(entry.food_group)
        ? null
        : `${at}: food_group must be one of ${FOOD_GROUPS.join(", ")}.`,
      nameProblem(`${at}: the English name`, entry.name),
      ...NON_DEFAULT_LOCALES.map((locale) =>
        nameProblem(`${at}: the ${locale} name`, entry.names[locale]),
      ),
    ].filter((error): error is string => error !== null);
  });

  const repeats = (values: readonly string[]): readonly string[] => [
    ...new Set(values.filter((value, i) => values.indexOf(value) !== i)),
  ];
  const repeatErrors = [
    ...repeats(entries.map((e) => e.id)).map((id) => `The id "${id}" appears more than once.`),
    ...repeats(entries.map((e) => e.name.trim().toLowerCase())).map(
      (name) => `The English name "${name}" appears more than once (ignoring case).`,
    ),
  ];

  const errors = [...entryErrors, ...repeatErrors];
  if (errors.length > 0) return { ok: false, errors };

  // Every group was checked above.
  const ordered = inGroupOrder(
    entries.map((entry) => ({ ...entry, food_group: entry.food_group as FoodGroup })),
  );
  const foods = ordered.map((entry) => ({
    id: entry.id,
    name: entry.name.trim(),
    foodGroup: entry.food_group,
    names: Object.fromEntries(
      NON_DEFAULT_LOCALES.map((locale) => [locale, String(entry.names[locale]).trim()]),
    ) as FoodNames,
  }));
  return { ok: true, foods: withSortOrder(foods) };
}

// Catalog summary (AC-5) ---------------------------------------------------------------------

export interface CatalogSummaryInput {
  /** Live recipes only (`deleted_at is null`). */
  readonly recipes: readonly { readonly id: string; readonly drink_style: string | null }[];
  readonly tasteAxes: readonly {
    readonly recipe_id: string | null;
    readonly axis: string | null;
  }[];
  readonly recipeIngredients: readonly {
    readonly recipe_id: string;
    readonly ingredient_id: string;
  }[];
  readonly ingredients: readonly {
    readonly id: string;
    readonly name: string;
    readonly is_staple: boolean;
  }[];
}

export interface CountedValue {
  readonly value: string;
  readonly recipes: number;
}

export interface CatalogSummary {
  readonly liveRecipes: number;
  readonly axes: readonly CountedValue[];
  readonly drinkStyles: readonly CountedValue[];
  readonly topIngredients: readonly CountedValue[];
}

/** Distinct recipes per value, most first, then by value. */
const countDistinct = (pairs: readonly (readonly [string, string])[]): readonly CountedValue[] => {
  const byValue = pairs.reduce(
    (acc, [value, recipeId]) => acc.set(value, (acc.get(value) ?? new Set()).add(recipeId)),
    new Map<string, Set<string>>(),
  );
  return [...byValue.entries()]
    .map(([value, recipes]) => ({ value, recipes: recipes.size }))
    .sort((a, b) => b.recipes - a.recipes || (a.value < b.value ? -1 : 1));
};

/**
 * The live catalog in numbers, for the food list prompt (AC-5): distinct live
 * recipes per taste axis, per drink style (null as `unknown`), and the top
 * non staple ingredients by distinct live recipe count.
 */
export function summarizeCatalogForFoods(input: CatalogSummaryInput): CatalogSummary {
  const live = new Set(input.recipes.map((r) => r.id));
  const nonStaple = new Map(
    input.ingredients.filter((i) => !i.is_staple).map((i) => [i.id, i.name] as const),
  );
  return {
    liveRecipes: live.size,
    axes: countDistinct(
      input.tasteAxes.flatMap((row) =>
        row.recipe_id !== null && row.axis !== null && live.has(row.recipe_id)
          ? [[row.axis, row.recipe_id] as const]
          : [],
      ),
    ),
    drinkStyles: countDistinct(
      input.recipes.map((r) => [r.drink_style ?? "unknown", r.id] as const),
    ),
    topIngredients: countDistinct(
      input.recipeIngredients.flatMap((row) => {
        const name = nonStaple.get(row.ingredient_id);
        return name !== undefined && live.has(row.recipe_id)
          ? [[name, row.recipe_id] as const]
          : [];
      }),
    ).slice(0, SUMMARY_TOP_INGREDIENTS),
  };
}

// SQL builders (AC-6) ------------------------------------------------------------------------

const foodValues = (foods: readonly PairingFoodSeedRow[]): string =>
  foods
    .map(
      (f) =>
        `  (${sqlLiteral(f.id)}, ${sqlLiteral(f.name)}, ${sqlLiteral(f.foodGroup)}, ${f.sortOrder})`,
    )
    .join(",\n");

const translationRows = (
  foods: readonly PairingFoodSeedRow[],
): readonly (readonly [string, NonDefaultLocale, string])[] =>
  foods.flatMap((f) =>
    NON_DEFAULT_LOCALES.flatMap((locale) => {
      const name = f.names[locale];
      return name === undefined ? [] : [[f.id, locale, name] as const];
    }),
  );

const translationValues = (rows: readonly (readonly [string, string, string])[]): string =>
  rows
    .map(
      ([id, locale, name]) => `  (${sqlLiteral(id)}, ${sqlLiteral(locale)}, ${sqlLiteral(name)})`,
    )
    .join(",\n");

const insertFoods = (foods: readonly PairingFoodSeedRow[]): string =>
  foods.length === 0
    ? ""
    : `insert into public.pairing_foods (id, name, food_group, sort_order) values\n${foodValues(foods)};\n\n`;

const insertTranslations = (rows: readonly (readonly [string, string, string])[]): string =>
  rows.length === 0
    ? ""
    : `insert into public.pairing_food_translations (food_id, locale, name) values\n${translationValues(rows)};\n\n`;

/**
 * Clears every pairing and every food: recipes that had pairings go back to
 * unpaired (both pairings_reviewed_at and pairings_source null, as the
 * recipes check requires), so the next default propose run picks them up.
 */
const CLEAR_ALL_SQL = `update public.recipes r
set pairings_reviewed_at = null,
    pairings_source = null
where r.id in (select distinct p.recipe_id from public.recipe_food_pairings p);

delete from public.recipe_food_pairings;

-- Translations cascade.
delete from public.pairing_foods;

`;

/**
 * The reviewed seed (build task 3): clears the tracer foods and any pairing
 * that uses them, then inserts every reviewed food and translation.
 */
export function buildFoodPairingSeedSql(foods: readonly PairingFoodSeedRow[]): string {
  return `begin;\n\n${CLEAR_ALL_SQL}${insertFoods(foods)}${insertTranslations(translationRows(foods))}commit;\n`;
}

/** The three tracer foods from 20261206130000_food_pairings.sql. */
export const TRACER_FOODS: readonly PairingFoodSeedRow[] = [
  {
    id: "salted_nuts",
    name: "Salted nuts",
    foodGroup: "snack",
    sortOrder: 1,
    names: {
      es: "Frutos secos salados",
      pt: "Castanhas salgadas",
      fr: "Noix salées",
      ru: "Солёные орехи",
      hi: "नमकीन मेवे",
      ja: "塩味のナッツ",
      ko: "짭짤한 견과류",
      zh: "咸味坚果",
    },
  },
  {
    id: "aged_cheddar",
    name: "Aged cheddar",
    foodGroup: "cheese",
    sortOrder: 1,
    names: {
      es: "Queso cheddar curado",
      pt: "Queijo cheddar curado",
      fr: "Cheddar affiné",
      ru: "Выдержанный чеддер",
      hi: "पुराना चेडर चीज़",
      ja: "熟成チェダーチーズ",
      ko: "숙성 체다 치즈",
      zh: "陈年切达奶酪",
    },
  },
  {
    id: "dark_chocolate",
    name: "Dark chocolate",
    foodGroup: "dessert",
    sortOrder: 1,
    names: {
      es: "Chocolate negro",
      pt: "Chocolate amargo",
      fr: "Chocolat noir",
      ru: "Тёмный шоколад",
      hi: "डार्क चॉकलेट",
      ja: "ダークチョコレート",
      ko: "다크 초콜릿",
      zh: "黑巧克力",
    },
  },
];

/** The seed's rollback: the same clear, then the tracer foods back (no tracer pairing). */
export const buildFoodPairingSeedRollbackSql = (): string => buildFoodPairingSeedSql(TRACER_FOODS);

export interface FoodListDiff {
  readonly added: readonly string[];
  readonly removed: readonly string[];
  /** Name, group, or a translation differs. */
  readonly changed: readonly string[];
  /** Only the place within its group differs. */
  readonly reordered: readonly string[];
}

const sameNames = (a: PairingFoodSeedRow, b: PairingFoodSeedRow): boolean =>
  NON_DEFAULT_LOCALES.every((locale) => a.names[locale] === b.names[locale]);

/** What turning the `from` list into the `to` list adds, removes, and changes. */
export function diffFoodLists(
  from: readonly PairingFoodSeedRow[],
  to: readonly PairingFoodSeedRow[],
): FoodListDiff {
  const before = new Map(from.map((f) => [f.id, f]));
  const after = new Set(to.map((f) => f.id));
  const kept = to.flatMap((f) => {
    const old = before.get(f.id);
    return old === undefined ? [] : [[old, f] as const];
  });
  const changed = kept
    .filter(
      ([old, f]) => old.name !== f.name || old.foodGroup !== f.foodGroup || !sameNames(old, f),
    )
    .map(([, f]) => f.id);
  return {
    added: to.filter((f) => !before.has(f.id)).map((f) => f.id),
    removed: from.filter((f) => !after.has(f.id)).map((f) => f.id),
    changed,
    reordered: kept
      .filter(([old, f]) => old.sortOrder !== f.sortOrder && !changed.includes(f.id))
      .map(([, f]) => f.id),
  };
}

export const isEmptyDiff = (diff: FoodListDiff): boolean =>
  diff.added.length + diff.removed.length + diff.changed.length + diff.reordered.length === 0;

/** AC-6: removed foods any recipe still uses, which `--update` refuses to delete. */
export const removedFoodsInUse = (
  diff: FoodListDiff,
  inUse: ReadonlySet<string>,
): readonly string[] => diff.removed.filter((id) => inUse.has(id));

/**
 * One transaction that turns the `from` list into the `to` list (AC-6
 * `--update`): deletes removed foods, rewrites every kept food's name, group,
 * and sort order, inserts new foods, then upserts changed or missing
 * translations and deletes translations `to` no longer has. Built backwards
 * (to → from) it is the update's rollback.
 *
 * Renaming two foods into each other's names in one run breaks the unique
 * name index; the transaction then fails whole, and you rename in two runs.
 */
export function buildFoodListUpdateSql(
  from: readonly PairingFoodSeedRow[],
  to: readonly PairingFoodSeedRow[],
): string {
  const diff = diffFoodLists(from, to);
  const before = new Map(from.map((f) => [f.id, f]));
  const kept = to.filter((f) => before.has(f.id));
  const added = to.filter((f) => !before.has(f.id));

  const deleteFoods =
    diff.removed.length === 0
      ? ""
      : `-- Translations cascade; a food still in use fails here (on delete restrict).\n` +
        `delete from public.pairing_foods where id in (${diff.removed.map(sqlLiteral).join(", ")});\n\n`;

  const updateFoods =
    kept.length === 0
      ? ""
      : `update public.pairing_foods f\nset name = v.name, food_group = v.food_group, sort_order = v.sort_order\n` +
        `from (values\n${foodValues(kept)}\n) as v (id, name, food_group, sort_order)\nwhere f.id = v.id;\n\n`;

  const upserts = to.flatMap((f) =>
    NON_DEFAULT_LOCALES.flatMap((locale) => {
      const name = f.names[locale];
      const old = before.get(f.id)?.names[locale];
      return name !== undefined && name !== old ? [[f.id, locale, name] as const] : [];
    }),
  );
  const upsertTranslations =
    upserts.length === 0
      ? ""
      : `insert into public.pairing_food_translations (food_id, locale, name) values\n${translationValues(upserts)}\n` +
        `on conflict (food_id, locale) do update set name = excluded.name;\n\n`;

  const dropped = kept.flatMap((f) =>
    NON_DEFAULT_LOCALES.filter(
      (locale) => f.names[locale] === undefined && before.get(f.id)?.names[locale] !== undefined,
    ).map((locale) => [f.id, locale] as const),
  );
  const deleteTranslations =
    dropped.length === 0
      ? ""
      : `delete from public.pairing_food_translations t\nusing (values\n` +
        dropped.map(([id, locale]) => `  (${sqlLiteral(id)}, ${sqlLiteral(locale)})`).join(",\n") +
        `\n) as v (food_id, locale)\nwhere t.food_id = v.food_id and t.locale = v.locale;\n\n`;

  return `begin;\n\n${deleteFoods}${updateFoods}${insertFoods(added)}${upsertTranslations}${deleteTranslations}commit;\n`;
}

/** Rows read back from `pairing_foods` and `pairing_food_translations`, as a list. */
export function toLiveFoodList(
  foods: readonly {
    readonly id: string;
    readonly name: string;
    readonly food_group: string;
    readonly sort_order: number;
  }[],
  translations: readonly {
    readonly food_id: string;
    readonly locale: string;
    readonly name: string;
  }[],
): readonly PairingFoodSeedRow[] {
  return foods
    .flatMap((f) =>
      isFoodGroup(f.food_group)
        ? [
            {
              id: f.id,
              name: f.name,
              foodGroup: f.food_group,
              sortOrder: f.sort_order,
              names: Object.fromEntries(
                translations
                  .filter(
                    (t) =>
                      t.food_id === f.id &&
                      (NON_DEFAULT_LOCALES as readonly string[]).includes(t.locale),
                  )
                  .map((t) => [t.locale, t.name]),
              ),
            },
          ]
        : [],
    )
    .sort(
      (a, b) =>
        groupIndex(a.foodGroup) - groupIndex(b.foodGroup) ||
        a.sortOrder - b.sortOrder ||
        (a.id < b.id ? -1 : 1),
    );
}

// Recipe picks (AC-7, AC-8) ------------------------------------------------------------------

const RECIPE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One ranked pick as the review file holds it; name and reason are for review only. */
export interface RecipePairingPick {
  readonly food_id: string;
  readonly food_name: string;
  readonly reason: string;
}

/** One recipe as the picks review file holds it (AC-7). */
export interface RecipePairingProposal {
  readonly id: string;
  readonly name: string;
  /** The recipe's existing food names, by position; `--all` runs only. */
  readonly current?: readonly string[];
  readonly pairings: readonly RecipePairingPick[];
  readonly none_reason: string | null;
}

/** One recipe's row in the `apply_recipe_pairings` payload: array order is position. */
export interface RecipePairingPayloadRow {
  readonly id: string;
  readonly food_ids: readonly string[];
}

export type RecipePairingProposalsValidation =
  | { readonly ok: true; readonly rows: readonly RecipePairingPayloadRow[] }
  | { readonly ok: false; readonly errors: readonly string[] };

export interface RecipePairingCheckContext {
  /** Every food id on the list. */
  readonly foodIds: ReadonlySet<string>;
  /** The recipes the file may name: live recipes on apply, the batch on propose. */
  readonly recipeIds: ReadonlySet<string>;
  /** Propose only: a recipe with no foods must say why. */
  readonly requireNoneReason: boolean;
}

// Only what apply recomputes from is required; names, reasons, and `current`
// are for review and may be edited or dropped by hand.
const PickEntrySchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  pairings: z.array(z.object({ food_id: z.string() }).loose()),
  none_reason: z.string().nullable().optional(),
});

const isBlank = (value: string | null | undefined): boolean =>
  value === null || value === undefined || value.trim() === "";

/**
 * Every AC-8 check over a whole picks review file, collecting all problems:
 * each recipe id is a uuid, in `recipeIds`, and listed once; each food id is
 * on the list; each recipe has 0, 2, or 3 distinct foods; a `none_reason`
 * only on a recipe with no foods. Returns the payload with reasons and names
 * stripped, foods in file order.
 */
export function validateRecipePairingProposals(
  raw: unknown,
  context: RecipePairingCheckContext,
): RecipePairingProposalsValidation {
  if (!Array.isArray(raw)) return { ok: false, errors: ["The file must hold a JSON array."] };

  const parsed = raw.map((entry, index) => ({ index, result: PickEntrySchema.safeParse(entry) }));
  const shapeErrors = parsed
    .filter(({ result }) => !result.success)
    .map(
      ({ index }) =>
        `Entry ${index + 1}: needs id (string), pairings (array of { food_id }), and none_reason (string or null).`,
    );
  if (shapeErrors.length > 0) return { ok: false, errors: shapeErrors };

  const entries = parsed.flatMap(({ result }) => (result.success ? [result.data] : []));

  const entryErrors = entries.flatMap((entry, index) => {
    const at = `Entry ${index + 1} (${entry.name ?? entry.id})`;
    const foodIds = entry.pairings.map((p) => p.food_id);
    const selection = validatePairingSelection(foodIds);
    return [
      !RECIPE_ID_PATTERN.test(entry.id)
        ? `${at}: id must be a recipe uuid.`
        : context.recipeIds.has(entry.id)
          ? null
          : `${at}: unknown or deleted recipe.`,
      ...foodIds
        .filter((id) => !context.foodIds.has(id))
        .map((id) => `${at}: "${id}" is not on the food list.`),
      selection.ok
        ? null
        : selection.reason === "count"
          ? `${at}: has ${foodIds.length} foods; a recipe needs 0, 2, or 3.`
          : `${at}: names the same food twice.`,
      foodIds.length > 0 && !isBlank(entry.none_reason)
        ? `${at}: has foods and a none_reason; keep one.`
        : null,
      context.requireNoneReason && foodIds.length === 0 && isBlank(entry.none_reason)
        ? `${at}: has no foods and no none_reason.`
        : null,
    ].filter((error): error is string => error !== null);
  });

  const ids = entries.map((e) => e.id.toLowerCase());
  const repeatErrors = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].map(
    (id) => `The recipe ${id} is listed more than once.`,
  );

  const errors = [...entryErrors, ...repeatErrors];
  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    rows: entries.map((entry) => ({
      id: entry.id,
      food_ids: entry.pairings.map((p) => p.food_id),
    })),
  };
}

// Recipe picks prompt (AC-7, AC-13) ----------------------------------------------------------
// One copy, read by propose-recipe-pairings and by the drift test of the
// auto-pair-recipes Edge Function's hand copy (supabase/functions/
// auto-pair-recipes/pairing-checks.ts). Change both in the same commit.

/** One food as the picks prompt lists it. */
export interface PairingPromptFood {
  readonly id: string;
  readonly name: string;
  readonly foodGroup: FoodGroup;
}

/** One recipe as the picks prompt describes it. */
export interface PairingPromptRecipe {
  readonly id: string;
  readonly name: string;
  /** The raw `recipes.drink_style`, or `unknown` when null. */
  readonly drinkStyle: string;
  /** Mapped taste axes from `recipe_taste_axes`. */
  readonly axes: readonly string[];
  /** Ingredient lines with measures, in recipe order (`recipeIngredientLines`). */
  readonly ingredients: readonly string[];
}

/** One `recipe_ingredients` row with its ingredient name, as both callers read it. */
export interface PairingIngredientRow {
  readonly measure: string | null;
  readonly sort_order: number;
  readonly ingredients: { readonly name: string } | null;
}

/** The system prompt: the food list by group, then the picking rules. */
export const buildRecipePairingSystemPrompt = (foods: readonly PairingPromptFood[]): string =>
  [
    "You suggest food for a cocktail app's 'Pairs well with' line on each recipe page.",
    "Pick only from this food list (id: name), grouped by food group:",
    ...FOOD_GROUPS.flatMap((group) => [
      `${group}:`,
      ...foods.filter((f) => f.foodGroup === group).map((f) => `  ${f.id}: ${f.name}`),
    ]),
    "",
    "For each drink, either:",
    "- pick 2 or 3 different foods from the list, ranked best match first, each with a short",
    "  reason (one sentence, plain text, about the flavors that meet), and none_reason null; or",
    "- pick no foods and give a short none_reason.",
    "Rules:",
    "- Match the drink's flavor, weight, and style: bright citrus drinks with seafood and light",
    "  snacks, rich or stirred drinks with cheese, cured meat, or chocolate, creamy or sweet",
    "  drinks with desserts.",
    "- When two foods fit equally well, prefer foods from different groups.",
    "- No foods is better than a weak pick. A shooter, a hot toddy, or a drink you would not",
    "  serve alongside food may get none.",
    "- Use only ids from the list, exactly as written. Return one entry per drink, echoing its",
    "  id exactly.",
  ].join("\n");

/** One recipe's block in the user message; blocks are joined with `\n---\n`. */
export const describeRecipeForPairing = (recipe: PairingPromptRecipe): string =>
  [
    `id: ${recipe.id}`,
    `name: ${recipe.name}`,
    `drink style: ${recipe.drinkStyle}`,
    `taste: ${recipe.axes.length > 0 ? recipe.axes.join(", ") : "unknown"}`,
    `ingredients: ${recipe.ingredients.join("; ")}`,
  ].join("\n");

/** "2 oz Gin" lines in `sort_order`, skipping a row with neither measure nor name. */
export const recipeIngredientLines = (
  rows: readonly PairingIngredientRow[] | null,
): readonly string[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((ri) => [ri.measure?.trim(), ri.ingredients?.name].filter(Boolean).join(" "))
    .filter((line) => line.length > 0);

export interface PairingCountSummary {
  readonly none: number;
  readonly two: number;
  readonly three: number;
}

/** How many recipes get no foods, 2, or 3 (the apply report, build task 4). */
export const countPairingSets = (
  rows: readonly RecipePairingPayloadRow[],
): PairingCountSummary => ({
  none: rows.filter((r) => r.food_ids.length === 0).length,
  two: rows.filter((r) => r.food_ids.length === 2).length,
  three: rows.filter((r) => r.food_ids.length === 3).length,
});
