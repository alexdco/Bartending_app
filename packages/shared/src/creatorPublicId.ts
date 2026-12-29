// The creator page id format (spec 0110 AC-8), in its own module so
// recipes.ts can read it without an import cycle through favorites.ts.

/** 10 characters from `abcdefghijkmnpqrstuvwxyz23456789` (the DB check). */
export const CREATOR_PUBLIC_ID_PATTERN = /^[a-km-np-z2-9]{10}$/;

export function isCreatorPublicId(value: unknown): value is string {
  return typeof value === "string" && CREATOR_PUBLIC_ID_PATTERN.test(value);
}
