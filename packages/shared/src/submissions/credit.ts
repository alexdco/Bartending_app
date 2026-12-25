/**
 * Who a recipe credits (spec 0064 AC-16). Catalog and admin recipes credit
 * nobody; a community recipe credits its author's current display name, or
 * "a community member" once the account is deleted (submitted_by null) or
 * the author has no name. Pure: each app turns this into its own string.
 */
export type RecipeCredit = { kind: "named"; name: string } | { kind: "community" };

export function toRecipeCredit(
  isCommunity: boolean | null | undefined,
  submittedByName: string | null | undefined,
): RecipeCredit | null {
  if (isCommunity !== true) return null;
  const name = submittedByName?.trim() ?? "";
  return name.length > 0 ? { kind: "named", name } : { kind: "community" };
}

/**
 * The original a community recipe riffs on (spec 0083 AC-17): its id,
 * translated name, and English base name (for the slug). Present only while
 * the original is visible to the reader; each app words the line itself.
 */
export interface RecipeBasedOn {
  readonly id: string;
  readonly name: string;
  readonly baseName: string;
}

/** Null for anything that is not a `{id, name, base_name}` object. */
export function toRecipeBasedOn(value: unknown): RecipeBasedOn | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { id, name, base_name: baseName } = value as Record<string, unknown>;
  if (typeof id !== "string" || typeof name !== "string" || name.trim().length === 0) return null;
  return { id, name, baseName: typeof baseName === "string" ? baseName : name };
}
