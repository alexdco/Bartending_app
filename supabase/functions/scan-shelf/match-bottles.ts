// Pure matching for scan-shelf (spec 0074 AC-10, AC-13). No npm: or jsr:
// imports, so the root vitest runs it.
//
// - A model pick matches only when its normalized name equals a catalog row's
//   `normalized_name`, the same rule as the column:
//   lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))). Postgres `\s` is
//   ASCII whitespace only, so a non breaking space or curly quote misses and
//   becomes an unmatched row, never a guess.
// - Staples (Ice, Water) are dropped, never proposed.
// - Duplicate matches merge into one row, confident if any duplicate was.
// - Mocktails only mode drops matches outside the visible ids and counts them.
// - At most 30 rows come back, matches (confident first) before unmatched.

import type { ReportedBottle } from "./scan-input.ts";

export const MAX_RESULT_ROWS = 30;

export interface CatalogRow {
  readonly id: string;
  readonly name: string;
  readonly normalizedName: string | null;
  readonly isStaple: boolean;
}

/** A matched bottle, still carrying the catalog's English name. */
export interface MatchedBottle {
  readonly ingredientId: string;
  readonly name: string;
  readonly seen: string;
  readonly confident: boolean;
}

export interface UnmatchedBottle {
  readonly seen: string;
}

export interface BottleMatches {
  readonly matches: readonly MatchedBottle[];
  readonly unmatched: readonly UnmatchedBottle[];
  readonly hiddenCount: number;
}

/** JavaScript twin of the `ingredients.normalized_name` rule. */
export function normalizeCatalogName(name: string): string {
  return name
    .replace(/[ \t\n\r\f\v]+/g, " ")
    .replace(/^ +| +$/g, "")
    .toLowerCase();
}

/** Catalog rows keyed by their normalized name. */
export function catalogIndex(rows: readonly CatalogRow[]): ReadonlyMap<string, CatalogRow> {
  return new Map(
    rows.map((row) => [row.normalizedName ?? normalizeCatalogName(row.name), row] as const),
  );
}

/**
 * The prompt's catalog: non staple names, sorted by normalized name, so the
 * cached prefix is byte identical across requests.
 */
export function promptCatalogNames(rows: readonly CatalogRow[]): readonly string[] {
  return rows
    .filter((row) => !row.isStaple)
    .map((row) => ({ key: row.normalizedName ?? normalizeCatalogName(row.name), name: row.name }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((row) => row.name);
}

export function matchBottles(
  bottles: readonly ReportedBottle[],
  catalog: ReadonlyMap<string, CatalogRow>,
  visibleIds: ReadonlySet<string> | null,
): BottleMatches {
  const merged = bottles.reduce<{
    readonly matches: ReadonlyMap<string, MatchedBottle>;
    readonly unmatched: ReadonlyMap<string, UnmatchedBottle>;
  }>(
    (acc, bottle) => {
      const row =
        bottle.catalogName === null
          ? undefined
          : catalog.get(normalizeCatalogName(bottle.catalogName));

      if (row === undefined) {
        const seen = bottle.seen !== "" ? bottle.seen : (bottle.catalogName ?? "");
        const key = normalizeCatalogName(seen);
        if (key === "" || acc.unmatched.has(key)) return acc;
        return { ...acc, unmatched: new Map([...acc.unmatched, [key, { seen }]]) };
      }

      if (row.isStaple) return acc;

      const existing = acc.matches.get(row.id);
      const next: MatchedBottle =
        existing === undefined
          ? { ingredientId: row.id, name: row.name, seen: bottle.seen, confident: bottle.confident }
          : { ...existing, confident: existing.confident || bottle.confident };
      return { ...acc, matches: new Map([...acc.matches, [row.id, next]]) };
    },
    { matches: new Map(), unmatched: new Map() },
  );

  const allMatches = [...merged.matches.values()];
  const visible =
    visibleIds === null
      ? allMatches
      : allMatches.filter((match) => visibleIds.has(match.ingredientId));

  const ordered = [
    ...visible.filter((match) => match.confident),
    ...visible.filter((match) => !match.confident),
  ];
  const matches = ordered.slice(0, MAX_RESULT_ROWS);
  const unmatched = [...merged.unmatched.values()].slice(0, MAX_RESULT_ROWS - matches.length);

  return { matches, unmatched, hiddenCount: allMatches.length - visible.length };
}
