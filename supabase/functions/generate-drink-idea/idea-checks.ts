// Pure checks for generate-drink-idea (spec 0059 AC-10). No npm: or jsr:
// imports, and a structural input type of its own, so the root vitest runs it.
//
// - Pantry rule (spec 0036 AC-11): every ingredient comes from the pantry or the
//   staples, and at least one from the pantry.
// - Name rule (spec 0059 AC-3): every name_source_names entry is one of the
//   recipe's ingredient source names.
// - Garnish (spec 0059 AC-1, AC-8): a blank garnish becomes null, and the server
//   alone decides in_pantry, folding a trailing plural on both sides.
// - Tool rule (spec 0075 AC-10): with the user's tools set, the idea's method
//   must be one their tools allow; glass is only a prompt hint, never checked.

export interface IdeaIngredient {
  readonly name: string;
  readonly source_name: string;
  readonly amount: string;
}

export interface IdeaGarnish {
  readonly name: string;
  readonly source_name: string;
}

/** The model's output, in the shape the structured output schema produces. */
export interface RawDrinkIdea {
  readonly ingredients: readonly IdeaIngredient[];
  readonly name_source_names: readonly string[];
  readonly name: string;
  readonly garnish: IdeaGarnish | null;
  /** Spec 0075 AC-10: used only for the tool check, never returned to clients. */
  readonly method?: string | null;
  readonly steps: readonly string[];
}

export interface CheckedGarnish extends IdeaGarnish {
  readonly in_pantry: boolean;
}

/** A passed idea: garnish checked, name_source_names stripped. */
export interface CheckedDrinkIdea {
  readonly name: string;
  readonly ingredients: readonly IdeaIngredient[];
  readonly garnish: CheckedGarnish | null;
  readonly steps: readonly string[];
}

export type IdeaCheckFailure = "pantry_mismatch" | "name_mismatch" | "tool_mismatch";

// Hand copies of GEAR_TOOLS, GLASS_FAMILIES, requiredToolOf, ownsTool, and
// allowedMethods in packages/shared/src/gear.ts (spec 0075 AC-3, AC-10); this
// Deno function can't import packages/shared, so change both in the same commit.
export const GEAR_TOOLS = ["shaker", "mixing_glass", "blender"] as const;
export type GearTool = (typeof GEAR_TOOLS)[number];

export const GLASS_FAMILIES = ["stemmed", "tall", "short", "shot", "wine", "mug", "beer"] as const;
export type GlassFamily = (typeof GLASS_FAMILIES)[number];

export const IDEA_METHODS = ["shake", "stir", "build", "blend", "layer"] as const;
export type IdeaMethod = (typeof IDEA_METHODS)[number];

function requiredToolOf(method: IdeaMethod): GearTool | null {
  switch (method) {
    case "shake":
      return "shaker";
    case "stir":
      return "mixing_glass";
    case "blend":
      return "blender";
    default:
      return null;
  }
}

function ownsTool(tool: GearTool, tools: readonly GearTool[] | null): boolean {
  if (tools === null) return true;
  return tools.includes(tool) || (tool === "mixing_glass" && tools.includes("shaker"));
}

/** The methods a user's tools allow: build and layer always (AC-10). */
export function allowedMethods(tools: readonly GearTool[] | null): readonly IdeaMethod[] {
  return IDEA_METHODS.filter((method) => {
    const tool = requiredToolOf(method);
    return tool === null || ownsTool(tool, tools);
  });
}

/** The user's gear as the function reads it; null groups are "not set". */
export interface IdeaGear {
  readonly tools: readonly GearTool[] | null;
  readonly glassFamilies: readonly GlassFamily[] | null;
}

export const UNSET_IDEA_GEAR: IdeaGear = { tools: null, glassFamilies: null };

function knownKeys<T extends string>(value: unknown, keys: readonly T[]): readonly T[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is T => (keys as readonly unknown[]).includes(item));
}

/** A `user_gear` row (or none) as gear; anything not an array reads as not set. */
export function ideaGearFromRow(row: unknown): IdeaGear {
  if (typeof row !== "object" || row === null) return UNSET_IDEA_GEAR;
  const record = row as Record<string, unknown>;
  return {
    tools: knownKeys(record.tools, GEAR_TOOLS),
    glassFamilies: knownKeys(record.glass_families, GLASS_FAMILIES),
  };
}

// English names for the prompt only, written from the spec's glass family map.
const TOOL_PROMPT_NAMES: Record<GearTool, string> = {
  shaker: "a shaker",
  mixing_glass: "a mixing glass",
  blender: "a blender",
};

const FAMILY_PROMPT_NAMES: Record<GlassFamily, string> = {
  stemmed: "a stemmed glass (cocktail, coupe, martini)",
  tall: "a tall glass (highball, collins)",
  short: "a short glass (rocks, old fashioned)",
  shot: "a shot glass",
  wine: "a wine glass, flute, or snifter",
  mug: "a mug (coffee mug, copper mug, tiki mug)",
  beer: "a beer glass (pint, pilsner)",
};

function methodsSentence(tools: readonly GearTool[]): string {
  return `Set "method" to one of: ${allowedMethods(tools).join(", ")}.`;
}

/**
 * The gear lines for the prompt (AC-10): the owned tools and allowed methods
 * when tools are set, and an owned glass hint when glass families are set and
 * not empty. Empty when both groups are null, so the prompt is unchanged.
 */
export function ideaPromptGearRule(gear: IdeaGear): string {
  const toolLine =
    gear.tools === null
      ? ""
      : (gear.tools.length === 0
          ? "The user owns no bar tools. "
          : `The user's bar tools: ${gear.tools.map((tool) => TOOL_PROMPT_NAMES[tool]).join(", ")}. `) +
        `Only use a method these tools allow (a shaker also works for stirring). ` +
        `${methodsSentence(gear.tools)}\n`;
  const glassLine =
    gear.glassFamilies === null || gear.glassFamilies.length === 0
      ? ""
      : `Serve the drink in one of the user's glasses: ` +
        `${gear.glassFamilies.map((family) => FAMILY_PROMPT_NAMES[family]).join(", ")}.\n`;
  return toolLine + glassLine;
}

/** The retry's extra sentence after a tool_mismatch (AC-10); empty with tools unset. */
export function toolMismatchHint(tools: readonly GearTool[] | null): string {
  return tools === null
    ? ""
    : `Your last recipe used a method the user's tools do not allow. ${methodsSentence(tools)} `;
}

/**
 * With tools set, the idea's method must be a known method the tools allow; a
 * missing or invalid method fails too. With tools unset, nothing is checked.
 */
export function methodFitsTools(method: unknown, tools: readonly GearTool[] | null): boolean {
  if (tools === null) return true;
  return (allowedMethods(tools) as readonly unknown[]).includes(method);
}

export type IdeaCheckResult =
  | { readonly ok: true; readonly idea: CheckedDrinkIdea }
  | { readonly ok: false; readonly reason: IdeaCheckFailure; readonly offending?: string };

export function normalizeIngredientName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Staples (Ice, Water) are always on hand, so the pantry never holds them
 * (spec 0036 AC-10). Drop any the pantry somehow lists, so no name is offered twice.
 */
export function stapleNamesOutsidePantry(
  stapleNames: readonly string[],
  pantryNames: readonly string[],
): readonly string[] {
  const pantrySet = new Set(pantryNames.map(normalizeIngredientName));
  return stapleNames.filter((name) => !pantrySet.has(normalizeIngredientName(name)));
}

/**
 * Mocktails only mode (spec 0063 AC-8): only a literal `true` in the request
 * body turns it on; anything else (missing, "true", 1) reads as false.
 */
export function parseMocktailsOnly(body: unknown): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as Record<string, unknown>).mocktailsOnly === true
  );
}

/** An ingredient row as read for the prompt: its id and its English name. */
export interface NamedIngredientRow {
  readonly id: string;
  readonly name: string;
}

/**
 * The names to offer the model. With no visible set (adults) every row is
 * kept; in mocktails only mode only rows whose id is in the
 * `mocktail_visible_ingredients` view (spec 0063 AC-7, AC-8), so `checkIdea`
 * then rejects any idea that uses anything else.
 */
export function visibleIngredientNames(
  rows: readonly NamedIngredientRow[],
  visibleIds: ReadonlySet<string> | null,
): readonly string[] {
  return rows.filter((row) => visibleIds === null || visibleIds.has(row.id)).map((row) => row.name);
}

/** The prompt's opening words; the mode asks for a non alcoholic drink only (spec 0063 AC-8). */
export function ideaPromptOpening(mocktailsOnly: boolean): string {
  return mocktailsOnly
    ? "Invent one original non alcoholic drink (a mocktail) using only these ingredients "
    : "Invent one original cocktail or mocktail recipe using only these ingredients ";
}

/** The extra rule the mode adds to the prompt; empty otherwise (spec 0063 AC-8). */
export function ideaPromptMocktailsRule(mocktailsOnly: boolean): string {
  return mocktailsOnly ? "Do not use or mention any alcoholic ingredient. " : "";
}

/**
 * Every ingredient must come from the pantry or the staples, and at least one
 * from the pantry: an idea of only Ice and Water is no idea (spec 0036 AC-11).
 */
export function usesOnlyAvailableIngredients(
  ingredients: readonly IdeaIngredient[],
  pantryNames: readonly string[],
  stapleNames: readonly string[],
): boolean {
  const pantrySet = new Set(pantryNames.map(normalizeIngredientName));
  const stapleSet = new Set(stapleNames.map(normalizeIngredientName));
  const sourceNames = ingredients.map((ingredient) =>
    normalizeIngredientName(ingredient.source_name),
  );
  return (
    sourceNames.every((name) => pantrySet.has(name) || stapleSet.has(name)) &&
    sourceNames.some((name) => pantrySet.has(name))
  );
}

/**
 * The first name_source_names entry the recipe does not use, or null when every
 * entry is in the recipe. Blank entries are ignored, duplicates allowed (AC-3).
 */
export function nameEntryOutsideRecipe(
  nameSourceNames: readonly string[],
  ingredients: readonly IdeaIngredient[],
): string | null {
  const recipeSet = new Set(
    ingredients.map((ingredient) => normalizeIngredientName(ingredient.source_name)),
  );
  return (
    nameSourceNames
      .map((entry) => entry.trim())
      .find((entry) => entry !== "" && !recipeSet.has(normalizeIngredientName(entry))) ?? null
  );
}

/** A normalized name plus its forms with a trailing plural `s` or `es` removed. */
function pluralForms(name: string): readonly string[] {
  const normalized = normalizeIngredientName(name);
  return [
    normalized,
    ...(normalized.endsWith("s") ? [normalized.slice(0, -1)] : []),
    ...(normalized.endsWith("es") ? [normalized.slice(0, -2)] : []),
  ];
}

/**
 * Null for a missing or blank garnish (AC-8); else the trimmed garnish with
 * in_pantry true only when its source name, plural folded on both sides,
 * matches a pantry ingredient or a staple (AC-1).
 */
export function checkGarnish(
  garnish: IdeaGarnish | null,
  pantryNames: readonly string[],
  stapleNames: readonly string[],
): CheckedGarnish | null {
  if (garnish === null) return null;
  const name = garnish.name.trim();
  const sourceName = garnish.source_name.trim();
  if (name === "" || sourceName === "") return null;
  const available = new Set([...pantryNames, ...stapleNames].flatMap(pluralForms));
  return {
    name,
    source_name: sourceName,
    in_pantry: pluralForms(sourceName).some((form) => available.has(form)),
  };
}

/**
 * Runs every check, in order pantry, tool, name: the pantry rule wins when an
 * idea fails several (spec 0059 AC-7), and the tool rule (spec 0075 AC-10)
 * beats a name slip, since a drink the user can't make is the worse failure.
 * `tools` null (the default) skips the tool rule.
 */
export function checkIdea(
  idea: RawDrinkIdea,
  pantryNames: readonly string[],
  stapleNames: readonly string[],
  tools: readonly GearTool[] | null = null,
): IdeaCheckResult {
  if (!usesOnlyAvailableIngredients(idea.ingredients, pantryNames, stapleNames)) {
    return { ok: false, reason: "pantry_mismatch" };
  }
  if (!methodFitsTools(idea.method, tools)) {
    return { ok: false, reason: "tool_mismatch" };
  }
  const offending = nameEntryOutsideRecipe(idea.name_source_names, idea.ingredients);
  if (offending !== null) {
    return { ok: false, reason: "name_mismatch", offending };
  }
  return {
    ok: true,
    idea: {
      name: idea.name,
      ingredients: idea.ingredients,
      garnish: checkGarnish(idea.garnish, pantryNames, stapleNames),
      steps: idea.steps,
    },
  };
}
