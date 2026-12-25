import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * Filter by glassware and tools (spec 0075). A user's gear is one
 * `user_gear` row; each group is null (not set, owns everything) or an array
 * (owns exactly these, `[]` owns none). The rules here mirror the SQL
 * functions `required_tool_of` and `glass_family_of`; the list functions do
 * the real labelling and filtering, these drive the UI.
 */

/**
 * The ownable tools, in My gear and chip order. Spec 0094 AC-5 adds the
 * strainer and muddler; keep in step with the `user_gear_tools_check`.
 */
export const GEAR_TOOLS = ["shaker", "mixing_glass", "blender", "strainer", "muddler"] as const;
export type GearTool = (typeof GEAR_TOOLS)[number];

/**
 * Spec 0094 AC-1: the tools a recipe can need beyond its method's own,
 * stored in `recipes.extra_tools` in this fixed order.
 */
export const EXTRA_TOOLS = ["strainer", "muddler"] as const;
export type ExtraTool = (typeof EXTRA_TOOLS)[number];

export const GLASS_FAMILIES = ["stemmed", "tall", "short", "shot", "wine", "mug", "beer"] as const;
export type GlassFamily = (typeof GLASS_FAMILIES)[number];

/**
 * The family of every canonical glass name (`GLASS_MAP` values plus
 * `Tiki mug`). null means the glass has no family and never gets a note
 * (AC-2). Keep in step with `public.glass_family_of` (gear.test.ts checks).
 */
export const GLASS_FAMILY_BY_GLASS: Readonly<Record<string, GlassFamily | null>> = {
  "Cocktail glass": "stemmed",
  Coupe: "stemmed",
  "Martini glass": "stemmed",
  "Nick and Nora glass": "stemmed",
  "Margarita glass": "stemmed",
  "Margarita/Coupette glass": "stemmed",
  "Whiskey sour glass": "stemmed",
  "Highball glass": "tall",
  "Collins glass": "tall",
  "Hurricane glass": "tall",
  "Rocks glass": "short",
  "Old-fashioned glass": "short",
  "Shot glass": "shot",
  "Double shot glass": "shot",
  "Cordial glass": "shot",
  "Pousse cafe glass": "shot",
  "Wine glass": "wine",
  "White wine glass": "wine",
  "Champagne flute": "wine",
  "Balloon glass": "wine",
  "Brandy snifter": "wine",
  "Coffee mug": "mug",
  "Irish coffee cup": "mug",
  "Copper mug": "mug",
  "Tiki mug": "mug",
  "Beer mug": "mug",
  "Pint glass": "beer",
  "Pilsner glass": "beer",
  "Beer glass": "beer",
  Jar: null,
  "Mason jar": null,
  Pitcher: null,
  "Punch bowl": null,
};

const FAMILY_BY_LOWER_GLASS: ReadonlyMap<string, GlassFamily | null> = new Map(
  Object.entries(GLASS_FAMILY_BY_GLASS).map(([glass, family]) => [glass.toLowerCase(), family]),
);

/** AC-2: the family of a glass name, case insensitive; null when none or unknown. */
export function glassFamilyOf(glass: string | null | undefined): GlassFamily | null {
  if (glass == null) return null;
  return FAMILY_BY_LOWER_GLASS.get(glass.trim().toLowerCase()) ?? null;
}

/** AC-3: the tool a method needs; build, layer, and no method need none. */
export function requiredToolOf(method: string | null | undefined): GearTool | null {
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

/**
 * AC-3: whether the user can use a tool. A null group owns everything, and a
 * shaker also works as a mixing glass. Nothing substitutes for a strainer or
 * a muddler (spec 0094 AC-5).
 */
export function ownsTool(tool: GearTool, tools: readonly GearTool[] | null): boolean {
  if (tools === null) return true;
  return tools.includes(tool) || (tool === "mixing_glass" && tools.includes("shaker"));
}

/** The methods a user's tools allow (AC-10): build and layer always. */
export function allowedMethods(tools: readonly GearTool[] | null): readonly string[] {
  return ["shake", "stir", "build", "blend", "layer"].filter((method) => {
    const tool = requiredToolOf(method);
    return tool === null || ownsTool(tool, tools);
  });
}

export interface UserGear {
  readonly tools: readonly GearTool[] | null;
  readonly glassFamilies: readonly GlassFamily[] | null;
  readonly onlyMyGear: boolean;
  /** null when the user has no row yet. */
  readonly updatedAt: string | null;
}

export const UNSET_USER_GEAR: UserGear = {
  tools: null,
  glassFamilies: null,
  onlyMyGear: false,
  updatedAt: null,
};

/** Search and drink ideas pass `use_gear` only when either group is set (AC-5, AC-12). */
export function isGearSet(gear: UserGear | null | undefined): boolean {
  return gear != null && (gear.tools !== null || gear.glassFamilies !== null);
}

/**
 * AC-7, AC-8: whether the "only my gear" filter hides anything: the toggle is
 * on and tools are set (null tools would hide nothing).
 */
export function isGearFilterOn(gear: UserGear | null | undefined): boolean {
  return gear != null && gear.onlyMyGear && gear.tools !== null;
}

/**
 * AC-13: the gear part of a list query key. "off" while loading, with no
 * row, or with both groups null; else the row's updated_at.
 */
export function gearKey(gear: UserGear | null | undefined): string {
  return isGearSet(gear) && gear?.updatedAt ? gear.updatedAt : "off";
}

/**
 * The state transitions of one gear group (spec 0075, state transitions).
 * Ticking an item in a null group starts it with just that item; unticking
 * the last item leaves it empty, never null.
 */
export function toggleGearItem<T extends string>(
  group: readonly T[] | null,
  item: T,
  checked: boolean,
  order: readonly T[],
): readonly T[] {
  const current = group ?? [];
  const next = checked
    ? current.includes(item)
      ? current
      : [...current, item]
    : current.filter((value) => value !== item);
  return order.filter((value) => next.includes(value));
}

export type GearError = "no_session" | "invalid_gear" | "unknown";

export type GearResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: GearError; readonly cause?: unknown };

export type UserGearPatch = Partial<Pick<UserGear, "tools" | "glassFamilies" | "onlyMyGear">>;

type UserGearRow = Database["public"]["Tables"]["user_gear"]["Row"];

const isGearTool = (value: string): value is GearTool =>
  (GEAR_TOOLS as readonly string[]).includes(value);
const isGlassFamily = (value: string): value is GlassFamily =>
  (GLASS_FAMILIES as readonly string[]).includes(value);

/**
 * Spec 0094 AC-7: a list row's missing tools, in the function's order
 * (method tool, strainer, muddler); null when nothing is missing. Reads both
 * shapes while a list function may still return the old `missing_tool`
 * column (migration plan, phase 1); the fallback goes once both list
 * functions return `missing_tools`.
 */
export function missingToolsFromRow(row: {
  readonly missing_tools?: readonly string[] | null;
  readonly missing_tool?: string | null;
}): readonly GearTool[] | null {
  const raw = row.missing_tools ?? (row.missing_tool ? [row.missing_tool] : null);
  const tools = (raw ?? []).filter(isGearTool);
  return tools.length > 0 ? tools : null;
}

export function userGearFromRow(row: UserGearRow): UserGear {
  return {
    tools: row.tools === null ? null : row.tools.filter(isGearTool),
    glassFamilies: row.glass_families === null ? null : row.glass_families.filter(isGlassFamily),
    onlyMyGear: row.only_my_gear,
    updatedAt: row.updated_at,
  };
}

/** The caller's gear; the unset defaults when there is no row (RLS scopes the read). */
export async function fetchUserGear(
  client: SupabaseClient<Database>,
): Promise<GearResult<UserGear>> {
  const { data, error } = await client.from("user_gear").select("*").maybeSingle();
  if (error) return { ok: false, error: "unknown", cause: error };
  return { ok: true, value: data ? userGearFromRow(data) : UNSET_USER_GEAR };
}

/**
 * Upserts only the given fields for the caller; the row's other fields keep
 * their stored values (or take the defaults on first insert).
 */
export async function saveUserGear(
  client: SupabaseClient<Database>,
  patch: UserGearPatch,
): Promise<GearResult<UserGear>> {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) return { ok: false, error: "unknown", cause: sessionError };
  const userId = sessionData.session?.user.id;
  if (!userId) return { ok: false, error: "no_session" };

  const { data, error } = await client
    .from("user_gear")
    .upsert(
      {
        user_id: userId,
        ...(patch.tools !== undefined
          ? { tools: patch.tools === null ? null : [...patch.tools] }
          : {}),
        ...(patch.glassFamilies !== undefined
          ? { glass_families: patch.glassFamilies === null ? null : [...patch.glassFamilies] }
          : {}),
        ...(patch.onlyMyGear !== undefined ? { only_my_gear: patch.onlyMyGear } : {}),
      },
      { onConflict: "user_id" },
    )
    .select("*")
    .single();

  if (error) {
    // 23514: a check constraint rejected an unknown key.
    return { ok: false, error: error.code === "23514" ? "invalid_gear" : "unknown", cause: error };
  }
  return { ok: true, value: userGearFromRow(data) };
}
