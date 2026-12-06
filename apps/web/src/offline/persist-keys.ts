// Which TanStack Query keys the web persister saves (spec 0086), matched on
// key paths rather than on queryKey[0] alone, so recipe search and every
// other `recipes` key stay in memory only.

/** Key paths the persister saves. */
export const PERSISTED_KEY_PATHS: readonly (readonly string[])[] = [
  ["recipes", "detail"],
  ["bar-service-data"],
  ["quick-build-recipe"],
];

/**
 * Key paths holding one user's data: removed on sign out and on a user change
 * (spec 0023 shared terminal rule, spec 0086 AC-16). Public recipe details
 * are kept.
 */
export const USER_KEY_PATHS: readonly (readonly string[])[] = [
  ["bar-service-data"],
  ["quick-build-recipe"],
];

const startsWithPath = (queryKey: readonly unknown[], path: readonly string[]): boolean =>
  path.every((segment, index) => queryKey[index] === segment);

export const matchesKeyPaths = (
  queryKey: readonly unknown[],
  paths: readonly (readonly string[])[],
): boolean => paths.some((path) => startsWithPath(queryKey, path));

/** Only successful queries on a persisted key path are written. */
export const shouldPersistQuery = (query: {
  readonly queryKey: readonly unknown[];
  readonly state: { readonly status: string };
}): boolean =>
  query.state.status === "success" && matchesKeyPaths(query.queryKey, PERSISTED_KEY_PATHS);
