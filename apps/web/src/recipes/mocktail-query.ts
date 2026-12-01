// Make it a mocktail (spec 0076 AC-2, AC-10): the one query that turns the
// mocktail version on. Plain module, so the server page and client code
// share the same value.

export const MOCKTAIL_QUERY = { mocktail: "1" } as const;

/** On is exactly `?mocktail=1`; any other value, or a repeated key, is ignored. */
export function isMocktailQuery(value: string | readonly string[] | undefined): boolean {
  return value === MOCKTAIL_QUERY.mocktail;
}

/** The canonical share URL, plus `?mocktail=1` while the mocktail version is on (AC-10). */
export function withMocktailQuery(url: string, mocktail: boolean): string {
  if (!mocktail) {
    return url;
  }
  const next = new URL(url);
  Object.entries(MOCKTAIL_QUERY).forEach(([key, value]) => next.searchParams.set(key, value));
  return next.toString();
}
