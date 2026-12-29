// Community creator pages (spec 0110). A public page per contributor, keyed
// by a random `publicId` that never changes. Every read goes through a
// security definer RPC that decides visibility in one SQL helper, so a
// hidden, not live, or blocked page reads exactly like an unknown id: zero
// rows, mapped here to `not_found`. No function returns a user id.
// Spec: docs/specs/0110-community-creator-pages/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { FAVORITES_PAGE_SIZE } from "./favorites";
import { isCreatorPublicId } from "./creatorPublicId";
import type { Locale } from "./locale";

export { CREATOR_PUBLIC_ID_PATTERN, isCreatorPublicId } from "./creatorPublicId";

type Client = SupabaseClient<Database>;

// Constants -------------------------------------------------------------------------

/** AC-2: the list pages like Favorites. */
export const CREATOR_RECIPES_PAGE_SIZE = FAVORITES_PAGE_SIZE;
/** AC-1: the header shows an overall rating from this many ratings up. */
export const CREATOR_RATING_FLOOR = 3;

/** The page path within a locale, the same on both apps' share links (AC-15). */
export function creatorPagePath(locale: Locale, publicId: string): string {
  return `/${locale}/creators/${publicId}`;
}

// Query keys (the same on both apps) ------------------------------------------------

export const creatorQueryKeyPrefix = ["creator"] as const;
export const creatorPageQueryKey = (publicId: string, mocktailsOnly: boolean) =>
  ["creator", publicId, "page", mocktailsOnly] as const;
export const creatorRecipesQueryKey = (publicId: string, locale: Locale, mocktailsOnly: boolean) =>
  ["creator", publicId, "recipes", locale, mocktailsOnly] as const;
export const myCreatorPageQueryKey = ["creator", "mine"] as const;

// Types -------------------------------------------------------------------------------

/** The owner's status, first match wins (spec 0110 "State"). */
export const CREATOR_PAGE_STATUSES = [
  "submissions_blocked",
  "name_pending",
  "no_live_recipe",
  "hidden",
  "live",
] as const;
export type CreatorPageStatus = (typeof CREATOR_PAGE_STATUSES)[number];

export function isCreatorPageStatus(value: unknown): value is CreatorPageStatus {
  return typeof value === "string" && (CREATOR_PAGE_STATUSES as readonly string[]).includes(value);
}

export interface CreatorPage {
  readonly publicId: string;
  /** The screened name; null only for the owner with no approved name (AC-6). */
  readonly displayName: string | null;
  /** ISO timestamp, "Contributor since" (AC-1). */
  readonly contributorSince: string;
  readonly recipeCount: number;
  /** One decimal, rounded in SQL; null under CREATOR_RATING_FLOOR ratings. */
  readonly ratingAverage: number | null;
  readonly ratingCount: number;
  readonly commentCount: number;
  readonly isOwner: boolean;
  /** Set only for the owner (AC-6, AC-7). */
  readonly ownerStatus: CreatorPageStatus | null;
}

export interface CreatorRecipe {
  readonly id: string;
  /** Translated name. */
  readonly name: string;
  /** English name, for the slug. */
  readonly baseName: string;
  readonly imageUrl: string | null;
  readonly alcoholicStatus: string;
  /** This recipe's own average at any count, like the recipe page. */
  readonly ratingAverage: number | null;
  readonly ratingCount: number;
  readonly createdAt: string;
}

export type CreatorPageError = "not_found" | "network" | "unknown";

export type CreatorPageResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CreatorPageError; readonly cause?: unknown };

// Row guards --------------------------------------------------------------------------

type UnknownRecord = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toCount = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;

/** PostgREST returns numeric as a number or, for some drivers, a string. */
const toAverage = (value: unknown): number | null => {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
};

const toText = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null;

/** Null for a row that doesn't match the `get_creator_page` shape. */
export function parseCreatorPageRow(value: unknown): CreatorPage | null {
  if (!isRecord(value)) return null;
  const publicId = value.public_id;
  const contributorSince = value.contributor_since;
  const recipeCount = toCount(value.recipe_count);
  const ratingCount = toCount(value.rating_count);
  const commentCount = toCount(value.comment_count);
  if (
    !isCreatorPublicId(publicId) ||
    typeof contributorSince !== "string" ||
    recipeCount === null ||
    ratingCount === null ||
    commentCount === null ||
    typeof value.is_owner !== "boolean"
  ) {
    return null;
  }
  const isOwner = value.is_owner;
  const displayName = toText(value.display_name);
  // Invariant 2: only the owner may ever see a page without a name.
  if (displayName === null && !isOwner) return null;
  return {
    publicId,
    displayName,
    contributorSince,
    recipeCount,
    ratingAverage: ratingCount >= CREATOR_RATING_FLOOR ? toAverage(value.rating_average) : null,
    ratingCount,
    commentCount,
    isOwner,
    ownerStatus: isOwner && isCreatorPageStatus(value.owner_status) ? value.owner_status : null,
  };
}

/** Null for a row that doesn't match the `fetch_creator_recipes` shape. */
export function parseCreatorRecipeRow(value: unknown): CreatorRecipe | null {
  if (!isRecord(value)) return null;
  const { id, name, base_name: baseName, alcoholic_status: alcoholicStatus } = value;
  const ratingCount = toCount(value.rating_count);
  if (
    typeof id !== "string" ||
    typeof name !== "string" ||
    typeof alcoholicStatus !== "string" ||
    typeof value.created_at !== "string" ||
    ratingCount === null
  ) {
    return null;
  }
  return {
    id,
    name,
    baseName: typeof baseName === "string" ? baseName : name,
    imageUrl: toText(value.image_url),
    alcoholicStatus,
    ratingAverage: ratingCount > 0 ? toAverage(value.rating_average) : null,
    ratingCount,
    createdAt: value.created_at,
  };
}

/**
 * A PostgREST error with a SQLSTATE or HTTP status reached the server, so it
 * is `unknown`; a thrown fetch failure or an error with neither is `network`.
 */
export function creatorErrorKind(error: unknown): Exclude<CreatorPageError, "not_found"> {
  if (isRecord(error)) {
    const code = error.code;
    if (typeof code === "string" && code.length > 0) return "unknown";
  }
  return "network";
}

const failure = <T>(error: unknown): CreatorPageResult<T> => ({
  ok: false,
  error: creatorErrorKind(error),
  cause: error,
});

/** Merges a new page into the loaded rows, keeping the first copy of each id. */
export function appendCreatorRecipes(
  loaded: readonly CreatorRecipe[],
  page: readonly CreatorRecipe[],
): readonly CreatorRecipe[] {
  const seen = new Set(loaded.map((recipe) => recipe.id));
  return [...loaded, ...page.filter((recipe) => !seen.has(recipe.id))];
}

// Reads -------------------------------------------------------------------------------

/** AC-1, AC-3: the page header, or `not_found` alike for every hidden case. */
export async function fetchCreatorPage(
  client: Client,
  publicId: string,
  mocktailsOnly = false,
): Promise<CreatorPageResult<CreatorPage>> {
  if (!isCreatorPublicId(publicId)) return { ok: false, error: "not_found" };
  try {
    const { data, error } = await client
      .rpc("get_creator_page", { p_public_id: publicId, p_mocktails_only: mocktailsOnly })
      .maybeSingle();
    if (error) return failure(error);
    const page = parseCreatorPageRow(data);
    return page ? { ok: true, value: page } : { ok: false, error: "not_found" };
  } catch (cause) {
    return failure(cause);
  }
}

export interface FetchCreatorRecipesInput {
  readonly publicId: string;
  readonly locale: Locale;
  /** The loaded row count (AC-2). */
  readonly offset: number;
  readonly mocktailsOnly?: boolean;
  readonly pageSize?: number;
}

/** AC-2: one page of the creator's recipes, newest first. Empty when not shown. */
export async function fetchCreatorRecipes(
  client: Client,
  {
    publicId,
    locale,
    offset,
    mocktailsOnly = false,
    pageSize = CREATOR_RECIPES_PAGE_SIZE,
  }: FetchCreatorRecipesInput,
): Promise<CreatorPageResult<readonly CreatorRecipe[]>> {
  if (!isCreatorPublicId(publicId)) return { ok: true, value: [] };
  try {
    const { data, error } = await client.rpc("fetch_creator_recipes", {
      p_public_id: publicId,
      p_locale: locale,
      p_page_limit: pageSize,
      p_page_offset: offset,
      p_mocktails_only: mocktailsOnly,
    });
    if (error) return failure(error);
    const rows = (Array.isArray(data) ? data : [])
      .map(parseCreatorRecipeRow)
      .filter((row): row is CreatorRecipe => row !== null);
    return { ok: true, value: rows };
  } catch (cause) {
    return failure(cause);
  }
}

/**
 * AC-4, AC-11: the credit's link id for this viewer, or null for a plain
 * credit. The recipe page on web is server rendered as a guest, so the
 * browser asks again with the viewer's own session.
 */
export async function fetchRecipeCreatorPublicId(
  client: Client,
  recipeId: string,
): Promise<CreatorPageResult<string | null>> {
  try {
    const { data, error } = await client.rpc("recipe_creator_public_id", {
      p_recipe_id: recipeId,
    });
    if (error) return failure(error);
    return { ok: true, value: isCreatorPublicId(data) ? data : null };
  } catch (cause) {
    return failure(cause);
  }
}

// Owner controls (slice 2) -----------------------------------------------------------

export interface MyCreatorPage {
  readonly publicId: string;
  readonly hidden: boolean;
  readonly status: CreatorPageStatus;
}

/** Null for a row that doesn't match the `get_my_creator_page` shape. */
export function parseMyCreatorPageRow(value: unknown): MyCreatorPage | null {
  if (!isRecord(value)) return null;
  const { public_id: publicId, hidden, status } = value;
  if (!isCreatorPublicId(publicId) || typeof hidden !== "boolean" || !isCreatorPageStatus(status)) {
    return null;
  }
  return { publicId, hidden, status };
}

/**
 * AC-7: the signed in person's own page, or null when they have none (the
 * account section is then not shown). Anonymous sessions always get null.
 */
export async function fetchMyCreatorPage(
  client: Client,
): Promise<CreatorPageResult<MyCreatorPage | null>> {
  try {
    const { data, error } = await client.rpc("get_my_creator_page").maybeSingle();
    if (error) return failure(error);
    return { ok: true, value: data ? parseMyCreatorPageRow(data) : null };
  } catch (cause) {
    return failure(cause);
  }
}

export type SetCreatorPageHiddenError =
  "anonymous_not_allowed" | "no_creator_page" | "network" | "unknown";

export type SetCreatorPageHiddenResult =
  | { readonly ok: true; readonly hidden: boolean }
  | { readonly ok: false; readonly error: SetCreatorPageHiddenError; readonly cause?: unknown };

const SET_HIDDEN_ERRORS: readonly SetCreatorPageHiddenError[] = [
  "anonymous_not_allowed",
  "no_creator_page",
];

/** Maps the write's P0001 messages; anything else follows creatorErrorKind. */
export function setHiddenErrorKind(error: unknown): SetCreatorPageHiddenError {
  if (isRecord(error) && error.code === "P0001") {
    const known = SET_HIDDEN_ERRORS.find((kind) => kind === error.message);
    if (known) return known;
  }
  return creatorErrorKind(error);
}

/** AC-5, AC-19: the owner's Show or Hide switch; the server echoes the saved value. */
export async function setCreatorPageHidden(
  client: Client,
  hidden: boolean,
): Promise<SetCreatorPageHiddenResult> {
  try {
    const { data, error } = await client
      .rpc("set_creator_page_hidden", { p_hidden: hidden })
      .maybeSingle();
    if (error) return { ok: false, error: setHiddenErrorKind(error), cause: error };
    const saved = isRecord(data) && typeof data.hidden === "boolean" ? data.hidden : null;
    return saved === null ? { ok: false, error: "unknown" } : { ok: true, hidden: saved };
  } catch (cause) {
    return { ok: false, error: setHiddenErrorKind(cause), cause };
  }
}

// Discovery (slice 3) ------------------------------------------------------------------

export interface LiveCreatorPage {
  readonly publicId: string;
  /** ISO timestamp of the newest counted recipe; the sitemap's lastModified. */
  readonly lastModified: string | null;
}

/** AC-14: every page that is live for a guest, for the sitemap. */
export async function fetchLiveCreatorPages(
  client: Client,
): Promise<CreatorPageResult<readonly LiveCreatorPage[]>> {
  try {
    const { data, error } = await client.rpc("list_live_creator_pages");
    if (error) return failure(error);
    const rows = (Array.isArray(data) ? data : []).flatMap((row: unknown) => {
      if (!isRecord(row) || !isCreatorPublicId(row.public_id)) return [];
      return [
        {
          publicId: row.public_id,
          lastModified: typeof row.last_modified === "string" ? row.last_modified : null,
        },
      ];
    });
    return { ok: true, value: rows };
  } catch (cause) {
    return failure(cause);
  }
}
