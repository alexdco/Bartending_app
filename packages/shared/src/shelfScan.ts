// Snap your bottles: the scan-shelf client and the review rows (spec 0074).
// Errors reuse GenerateDrinkIdeaError so both AI features share one limit shape.
import { FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  GenerateDrinkIdeaError,
  parseLimitDetails,
  type DrinkIdeaLimitDetails,
} from "./generateDrinkIdea";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import type {
  ShelfScanCompletedProperties,
  ShelfScanFailedReason,
  ShelfScanItemsAddedProperties,
} from "./analytics";

export interface ShelfScanMatch {
  readonly ingredientId: string;
  /** The catalog ingredient's name in the request locale. */
  readonly name: string;
  /** The label text the model read; plain text only. */
  readonly seen: string;
  readonly confident: boolean;
}

export interface ShelfScanUnmatched {
  readonly seen: string;
}

export interface ShelfScanResult {
  readonly matches: readonly ShelfScanMatch[];
  readonly unmatched: readonly ShelfScanUnmatched[];
  /** Matches hidden by mocktails only mode (AC-10). */
  readonly hiddenCount: number;
}

const isString = (value: unknown): value is string => typeof value === "string";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function isMatch(value: unknown): value is ShelfScanMatch {
  return (
    isRecord(value) &&
    isString(value.ingredientId) &&
    isString(value.name) &&
    isString(value.seen) &&
    typeof value.confident === "boolean"
  );
}

function isUnmatched(value: unknown): value is ShelfScanUnmatched {
  return isRecord(value) && isString(value.seen);
}

/** The function's success body, or null when it is malformed. */
export function parseShelfScanResult(body: unknown): ShelfScanResult | null {
  if (!isRecord(body)) return null;
  const { matches, unmatched, hiddenCount } = body;
  if (
    !Array.isArray(matches) ||
    !matches.every(isMatch) ||
    !Array.isArray(unmatched) ||
    !unmatched.every(isUnmatched) ||
    typeof hiddenCount !== "number"
  ) {
    return null;
  }
  return {
    matches: matches.map(({ ingredientId, name, seen, confident }) => ({
      ingredientId,
      name,
      seen,
      confident,
    })),
    unmatched: unmatched.map(({ seen }) => ({ seen })),
    hiddenCount,
  };
}

export interface ScanShelfInput {
  /** A JPEG, base64 without the `data:` prefix. */
  readonly imageBase64: string;
  readonly locale?: Locale;
  readonly mocktailsOnly?: boolean;
}

/**
 * Sends one shelf photo to scan-shelf. Throws GenerateDrinkIdeaError:
 * `no_session` (401, or 403 for a guest), `bad_image` (400), `quota_exceeded`
 * (429, with the limit details), or `generation_failed` (anything else).
 */
export async function scanShelf(
  client: SupabaseClient<Database>,
  { imageBase64, locale = DEFAULT_LOCALE, mocktailsOnly = false }: ScanShelfInput,
): Promise<ShelfScanResult> {
  const { data, error } = await client.functions.invoke<unknown>("scan-shelf", {
    method: "POST",
    body: { image: imageBase64, locale, mocktailsOnly },
  });

  if (error) {
    if (error instanceof FunctionsHttpError) {
      const status = error.context.status as number;
      if (status === 401 || status === 403) {
        throw new GenerateDrinkIdeaError("no_session", "Sign in to scan your shelf.");
      }
      if (status === 400) {
        throw new GenerateDrinkIdeaError("bad_image", "The photo can't be scanned.");
      }
      if (status === 429) {
        let details: DrinkIdeaLimitDetails = {};
        try {
          details = parseLimitDetails(await error.context.json());
        } catch {
          // body already consumed or not JSON; the details stay empty
        }
        throw new GenerateDrinkIdeaError("quota_exceeded", "Daily AI limit reached.", details);
      }
    }
    throw new GenerateDrinkIdeaError("generation_failed", "Scan failed.");
  }

  const result = parseShelfScanResult(data);
  if (result === null) {
    throw new GenerateDrinkIdeaError("generation_failed", "Scan failed.");
  }
  return result;
}

export type ShelfScanReviewRow =
  | {
      readonly kind: "match";
      readonly key: string;
      readonly ingredientId: string;
      readonly name: string;
      readonly seen: string;
      readonly confident: boolean;
      /** Initial state: confident and not already owned (AC-3). */
      readonly checked: boolean;
      /** True when the user mapped an unmatched bottle to this ingredient (AC-5). */
      readonly mapped: boolean;
    }
  | {
      readonly kind: "in_pantry";
      readonly key: string;
      readonly ingredientId: string;
      readonly name: string;
      readonly seen: string;
      readonly checked: false;
    }
  | {
      readonly kind: "unmatched";
      readonly key: string;
      readonly seen: string;
      readonly checked: false;
    };

/**
 * The review list (AC-3 to AC-5): matches (confident first), then the ones
 * already in the pantry, then the bottles that matched nothing.
 */
export function buildShelfScanReview(
  result: ShelfScanResult,
  pantryIds: ReadonlySet<string>,
): readonly ShelfScanReviewRow[] {
  const owned = result.matches.filter((match) => pantryIds.has(match.ingredientId));
  const fresh = result.matches.filter((match) => !pantryIds.has(match.ingredientId));
  const ordered = [
    ...fresh.filter((match) => match.confident),
    ...fresh.filter((match) => !match.confident),
  ];

  return [
    ...ordered.map((match): ShelfScanReviewRow => ({
      kind: "match",
      key: `match:${match.ingredientId}`,
      ingredientId: match.ingredientId,
      name: match.name,
      seen: match.seen,
      confident: match.confident,
      checked: match.confident,
      mapped: false,
    })),
    ...owned.map((match): ShelfScanReviewRow => ({
      kind: "in_pantry",
      key: `in_pantry:${match.ingredientId}`,
      ingredientId: match.ingredientId,
      name: match.name,
      seen: match.seen,
      checked: false,
    })),
    ...result.unmatched.map((row, index): ShelfScanReviewRow => ({
      kind: "unmatched",
      key: `unmatched:${index}`,
      seen: row.seen,
      checked: false,
    })),
  ];
}

/** The ingredient ids a review starts with checked. */
export function initialShelfScanSelection(
  rows: readonly ShelfScanReviewRow[],
): ReadonlySet<string> {
  return new Set(
    rows.flatMap((row) => (row.kind === "match" && row.checked ? [row.ingredientId] : [])),
  );
}

/** A catalog ingredient the user picked for an unmatched bottle (AC-5). */
export interface ShelfScanMapping {
  readonly ingredientId: string;
  readonly name: string;
}

export interface ShelfScanReviewState {
  readonly rows: readonly ShelfScanReviewRow[];
  readonly selected: ReadonlySet<string>;
}

/**
 * Turns the unmatched row `key` into a match for the picked ingredient (AC-5).
 * An ingredient already in the pantry becomes an "In your pantry" row and is
 * never selected (AC-4). One already listed absorbs the row and is checked,
 * so the same ingredient never shows twice. Any other key changes nothing.
 */
export function mapUnmatchedShelfScanRow(
  { rows, selected }: ShelfScanReviewState,
  key: string,
  ingredient: ShelfScanMapping,
  pantryIds: ReadonlySet<string>,
): ShelfScanReviewState {
  const target = rows.find((row) => row.key === key);
  if (target === undefined || target.kind !== "unmatched") return { rows, selected };

  const owned = pantryIds.has(ingredient.ingredientId);
  const nextSelected = owned ? selected : new Set([...selected, ingredient.ingredientId]);
  const alreadyListed = rows.some(
    (row) => row.kind !== "unmatched" && row.ingredientId === ingredient.ingredientId,
  );

  if (alreadyListed) {
    return { rows: rows.filter((row) => row.key !== key), selected: nextSelected };
  }

  const replacement: ShelfScanReviewRow = owned
    ? {
        kind: "in_pantry",
        key: `in_pantry:${ingredient.ingredientId}`,
        ingredientId: ingredient.ingredientId,
        name: ingredient.name,
        seen: target.seen,
        checked: false,
      }
    : {
        kind: "match",
        key: `match:${ingredient.ingredientId}`,
        ingredientId: ingredient.ingredientId,
        name: ingredient.name,
        seen: target.seen,
        confident: true,
        checked: true,
        mapped: true,
      };

  return {
    rows: rows.map((row) => (row.key === key ? replacement : row)),
    selected: nextSelected,
  };
}

/** `shelf_scan_completed` counts, taken from the rows the user is shown (AC-14). */
export function shelfScanCompletedCounts(
  rows: readonly ShelfScanReviewRow[],
  hiddenCount: number,
): ShelfScanCompletedProperties {
  const count = (kind: ShelfScanReviewRow["kind"]) =>
    rows.filter((row) => row.kind === kind).length;
  return {
    matched: count("match"),
    unmatched: count("unmatched"),
    in_pantry: count("in_pantry"),
    hidden: hiddenCount,
  };
}

/** `shelf_scan_items_added` counts for the ids the user added (AC-14). */
export function shelfScanAddedCounts(
  rows: readonly ShelfScanReviewRow[],
  addedIds: ReadonlySet<string>,
): ShelfScanItemsAddedProperties {
  return {
    added: addedIds.size,
    mapped_from_unmatched: rows.filter(
      (row) => row.kind === "match" && row.mapped && addedIds.has(row.ingredientId),
    ).length,
  };
}

/** The `shelf_scan_failed` reason for an error state the user is shown (AC-14). */
export function shelfScanFailedReason(
  step: "limited" | "error" | "bad_image" | "process_failed",
): ShelfScanFailedReason {
  return step === "limited" ? "limit" : step;
}
