// Spec 0083 AC-6: the recipe page's `?version=<id>` selection.

export const VERSION_QUERY = "version";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The requested version id, or null when absent or not a uuid (then Original shows). */
export function parseVersionQuery(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw !== undefined && UUID_PATTERN.test(raw) ? raw.toLowerCase() : null;
}
