// Named collections data access (spec 0073). Every function takes the
// caller's Supabase client; RLS scopes owner rows to auth.uid(), so no user
// id is ever sent. Reads throw on error like the other fetchers (TanStack
// Query surfaces them); writes return explicit results so the UI can name
// each expected failure inline (Error handling).
// Spec: docs/specs/0073-named-collections/index.md

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { FAVORITES_PAGE_SIZE } from "./favorites";
import { DEFAULT_LOCALE, type Locale } from "./locale";
import type { RecipeSearchResult } from "./recipes";
import { buildShareUrl, isShareToken } from "./shareLinks";

type Client = SupabaseClient<Database>;

/** AC-2, AC-11: the limits the database enforces. */
export const COLLECTION_NAME_MAX_LENGTH = 60;
export const COLLECTION_LIMIT = 50;
export const COLLECTION_RECIPE_LIMIT = 200;

/** AC-5: a collection pages like Favorites. */
export const COLLECTION_PAGE_SIZE = FAVORITES_PAGE_SIZE;

export type CollectionError =
  | "duplicate_name"
  | "invalid_name"
  | "collection_limit"
  | "collection_recipe_limit"
  | "sign_in_required"
  | "not_found"
  | "own_collection"
  | "unknown";

export type CollectionResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CollectionError; readonly cause?: unknown };

export type SharingAction = "enable" | "disable" | "reset";

export interface CollectionSummary {
  readonly id: string;
  readonly name: string;
  /** Drinks shown under the current mocktails mode (AC-1, AC-6). */
  readonly visibleCount: number;
  /** The first visible drink's photo in the manual order (spec 0112 AC-7); null shows the placeholder glass. */
  readonly coverImageUrl: string | null;
  readonly shareToken: string | null;
  readonly updatedAt: string;
}

export interface FavoritesSummary {
  readonly visibleCount: number;
  readonly coverImageUrl: string | null;
}

export interface Collection {
  readonly id: string;
  readonly name: string;
  readonly shareToken: string | null;
  readonly updatedAt: string;
}

export interface SharedCollection {
  readonly name: string;
  /** The owner's approved display name (spec 0068), else null. */
  readonly ownerDisplayName: string | null;
  /** Set only when the viewer owns it (AC-10: Manage instead of Save a copy). */
  readonly ownedCollectionId: string | null;
  /** The first stored drink in the manual order, for og:image (AC-8, spec 0112 AC-7); null when empty. */
  readonly cover: { readonly id: string; readonly name: string; readonly baseName: string } | null;
}

export interface CopiedCollection {
  readonly collectionId: string;
  readonly copiedCount: number;
}

// Pure helpers ----------------------------------------------------------------------

export type CollectionNameCheck =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly error: "empty_name" | "name_too_long" };

/** AC-2: trims, then requires 1 to 60 characters (counted as code points, like char_length). */
export function validateCollectionName(raw: string): CollectionNameCheck {
  const name = raw.trim();
  if (name.length === 0) {
    return { ok: false, error: "empty_name" };
  }
  if ([...name].length > COLLECTION_NAME_MAX_LENGTH) {
    return { ok: false, error: "name_too_long" };
  }
  return { ok: true, name };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** AC-5: a malformed id is "not available" without a request (Postgres would raise 22P02). */
export function isCollectionId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** Spec 0112 AC-3: Reorder mode loads the whole collection in one call. */
export const COLLECTION_ORDER_PAGE_LIMIT = COLLECTION_RECIPE_LIMIT;

/** Spec 0112: a new list with the item at `from` taken out and put back at `to`. */
export function moveListItem<T>(items: readonly T[], from: number, to: number): readonly T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) {
    return items;
  }
  const item = items[from] as T;
  const without = [...items.slice(0, from), ...items.slice(from + 1)];
  return [...without.slice(0, to), item, ...without.slice(to)];
}

export type CollectionMove =
  { readonly kind: "none" } | { readonly kind: "move"; readonly beforeRecipeId: string | null };

/**
 * Spec 0112 (Value sourcing): what to send for a move. `visibleIds` is the
 * visible list before the move; `toIndex` is the drink's index in the list
 * after it is taken out and put back. The neighbor is the visible drink right
 * after it in that new list, or null when it is last. A move to where it
 * already is (or an unknown drink or index) sends nothing.
 */
export function beforeRecipeIdFor(
  visibleIds: readonly string[],
  recipeId: string,
  toIndex: number,
): CollectionMove {
  const from = visibleIds.indexOf(recipeId);
  if (from < 0 || toIndex < 0 || toIndex >= visibleIds.length || toIndex === from) {
    return { kind: "none" };
  }
  const moved = moveListItem(visibleIds, from, toIndex);
  return { kind: "move", beforeRecipeId: moved[toIndex + 1] ?? null };
}

/** AC-7: `{site origin}/{locale}/c/{token}`. */
export function buildCollectionShareUrl(origin: string, locale: Locale, token: string): string {
  return buildShareUrl(origin, locale, "c", token);
}

interface ErrorLike {
  readonly code?: unknown;
  readonly message?: unknown;
}

const RAISED_ERRORS: Readonly<Record<string, CollectionError>> = {
  collection_limit: "collection_limit",
  collection_recipe_limit: "collection_recipe_limit",
  sign_in_required: "sign_in_required",
  not_found: "not_found",
  own_collection: "own_collection",
};

/** Maps a Supabase/Postgres error to an expected failure; anything else is `unknown`. */
export function collectionErrorFromPostgres(error: unknown): CollectionError {
  const { code, message } = (error ?? {}) as ErrorLike;
  const text = typeof message === "string" ? message.trim() : "";
  if (code === "P0001") {
    return RAISED_ERRORS[text] ?? "unknown";
  }
  if (code === "23505") {
    return "duplicate_name";
  }
  if (code === "23514") {
    return "invalid_name";
  }
  if (code === "23503") {
    return "not_found";
  }
  return "unknown";
}

function failure<T>(error: unknown): CollectionResult<T> {
  return { ok: false, error: collectionErrorFromPostgres(error), cause: error };
}

function toRecipe(row: {
  id: string;
  name: string;
  image_url: string | null;
  alcoholic_status: string;
  base_name: string;
}): RecipeSearchResult {
  return {
    id: row.id,
    name: row.name,
    imageUrl: row.image_url,
    alcoholicStatus: row.alcoholic_status,
    baseName: row.base_name,
  };
}

// Reads ------------------------------------------------------------------------------

/** AC-1: the caller's collections, most recently updated first. */
export async function fetchCollections(
  client: Client,
  { mocktailsOnly = false }: { mocktailsOnly?: boolean } = {},
): Promise<CollectionSummary[]> {
  const { data, error } = await client.rpc(
    "fetch_collections",
    mocktailsOnly ? { p_mocktails_only: true } : {},
  );
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    visibleCount: row.visible_count,
    coverImageUrl: row.cover_image_url ?? null,
    shareToken: row.share_token ?? null,
    updatedAt: row.updated_at,
  }));
}

/** AC-1: the pinned Favorites row. */
export async function fetchFavoritesSummary(
  client: Client,
  { mocktailsOnly = false }: { mocktailsOnly?: boolean } = {},
): Promise<FavoritesSummary> {
  const { data, error } = await client.rpc(
    "fetch_favorites_summary",
    mocktailsOnly ? { p_mocktails_only: true } : {},
  );
  if (error) {
    throw error;
  }
  const row = data?.[0];
  return { visibleCount: row?.visible_count ?? 0, coverImageUrl: row?.cover_image_url ?? null };
}

/** One of the caller's collections; null when missing, someone else's, or malformed (AC-5). */
export async function fetchCollection(client: Client, id: string): Promise<Collection | null> {
  if (!isCollectionId(id)) {
    return null;
  }
  const { data, error } = await client
    .from("collections")
    .select("id, name, share_token, updated_at")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data
    ? { id: data.id, name: data.name, shareToken: data.share_token, updatedAt: data.updated_at }
    : null;
}

export interface FetchCollectionRecipesParams {
  readonly pageLimit?: number;
  readonly pageOffset?: number;
  readonly locale?: Locale;
  readonly mocktailsOnly?: boolean;
}

/** AC-5, AC-6: a collection's visible drinks in the owner's manual order (spec 0112). */
export async function fetchCollectionRecipes(
  client: Client,
  collectionId: string,
  {
    pageLimit = COLLECTION_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
  }: FetchCollectionRecipesParams = {},
): Promise<RecipeSearchResult[]> {
  if (!isCollectionId(collectionId)) {
    return [];
  }
  const { data, error } = await client.rpc("fetch_collection_recipes", {
    p_collection_id: collectionId,
    p_locale: locale,
    p_page_limit: pageLimit,
    p_page_offset: pageOffset,
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
  });
  if (error) {
    throw error;
  }
  return (data ?? []).map(toRecipe);
}

/** AC-4: ids of the caller's collections that hold this recipe (the chooser's ticks). */
export async function fetchCollectionIdsForRecipe(
  client: Client,
  recipeId: string,
): Promise<string[]> {
  const { data, error } = await client
    .from("collection_recipes")
    .select("collection_id")
    .eq("recipe_id", recipeId);
  if (error) {
    throw error;
  }
  return (data ?? []).map((row) => row.collection_id);
}

/** AC-8, AC-9: the shared collection behind a token; null for every failure reason. */
export async function fetchSharedCollection(
  client: Client,
  token: string,
): Promise<SharedCollection | null> {
  if (!isShareToken(token)) {
    return null;
  }
  const { data, error } = await client.rpc("fetch_shared_collection", { p_token: token });
  if (error) {
    throw error;
  }
  const row = data?.[0];
  if (!row) {
    return null;
  }
  return {
    name: row.name,
    ownerDisplayName: row.owner_display_name ?? null,
    ownedCollectionId: row.owned_collection_id ?? null,
    cover:
      row.cover_recipe_id && row.cover_name
        ? {
            id: row.cover_recipe_id,
            name: row.cover_name,
            baseName: row.cover_base_name ?? row.cover_name,
          }
        : null,
  };
}

/** AC-6, AC-8: the shared collection's visible drinks; empty when the token is not live. */
export async function fetchSharedCollectionRecipes(
  client: Client,
  token: string,
  {
    pageLimit = COLLECTION_PAGE_SIZE,
    pageOffset = 0,
    locale = DEFAULT_LOCALE,
    mocktailsOnly = false,
  }: FetchCollectionRecipesParams = {},
): Promise<RecipeSearchResult[]> {
  if (!isShareToken(token)) {
    return [];
  }
  const { data, error } = await client.rpc("fetch_shared_collection_recipes", {
    p_token: token,
    p_locale: locale,
    p_page_limit: pageLimit,
    p_page_offset: pageOffset,
    ...(mocktailsOnly ? { p_mocktails_only: true } : {}),
  });
  if (error) {
    throw error;
  }
  return (data ?? []).map(toRecipe);
}

// Writes ------------------------------------------------------------------------------

/** AC-2: `name` must already be validated (validateCollectionName). */
export async function createCollection(
  client: Client,
  name: string,
): Promise<CollectionResult<Collection>> {
  const { data, error } = await client
    .from("collections")
    .insert({ name })
    .select("id, name, share_token, updated_at")
    .single();
  if (error) {
    return failure(error);
  }
  return {
    ok: true,
    value: {
      id: data.id,
      name: data.name,
      shareToken: data.share_token,
      updatedAt: data.updated_at,
    },
  };
}

/** AC-3: 0 rows updated (gone, or not the caller's) is not_found. */
export async function renameCollection(
  client: Client,
  id: string,
  name: string,
): Promise<CollectionResult<null>> {
  const { data, error } = await client
    .from("collections")
    .update({ name })
    .eq("id", id)
    .select("id");
  if (error) {
    return failure(error);
  }
  return (data ?? []).length > 0 ? { ok: true, value: null } : { ok: false, error: "not_found" };
}

/** AC-3: removes the collection, its drinks, and its link (cascade). */
export async function deleteCollection(
  client: Client,
  id: string,
): Promise<CollectionResult<null>> {
  const { error } = await client.from("collections").delete().eq("id", id);
  return error ? failure(error) : { ok: true, value: null };
}

/** AC-4: adding a drink already there is a no op success. */
export async function addRecipeToCollection(
  client: Client,
  collectionId: string,
  recipeId: string,
): Promise<CollectionResult<null>> {
  const { error } = await client
    .from("collection_recipes")
    .upsert(
      { collection_id: collectionId, recipe_id: recipeId },
      { onConflict: "collection_id,recipe_id", ignoreDuplicates: true },
    );
  return error ? failure(error) : { ok: true, value: null };
}

/** AC-4, AC-5. */
export async function removeRecipeFromCollection(
  client: Client,
  collectionId: string,
  recipeId: string,
): Promise<CollectionResult<null>> {
  const { error } = await client
    .from("collection_recipes")
    .delete()
    .eq("collection_id", collectionId)
    .eq("recipe_id", recipeId);
  return error ? failure(error) : { ok: true, value: null };
}

/**
 * Spec 0112 AC-4 to AC-6, AC-10: puts a drink right before `beforeRecipeId`
 * (null puts it last). Only `not_found` is an expected failure; everything
 * else, including a 23505 or a 40P01 deadlock, is `unknown`. It does not
 * reuse collectionErrorFromPostgres, which reads 23505 as a duplicate name.
 */
export async function moveCollectionRecipe(
  client: Client,
  collectionId: string,
  recipeId: string,
  beforeRecipeId: string | null,
): Promise<CollectionResult<null>> {
  const { error } = await client.rpc("move_collection_recipe", {
    p_collection_id: collectionId,
    p_recipe_id: recipeId,
    ...(beforeRecipeId === null ? {} : { p_before_recipe_id: beforeRecipeId }),
  });
  if (!error) {
    return { ok: true, value: null };
  }
  const notFound = error.code === "P0001" && error.message.trim() === "not_found";
  return { ok: false, error: notFound ? "not_found" : "unknown", cause: error };
}

/** AC-7: the live token after the change (null after disable). */
export async function setCollectionSharing(
  client: Client,
  collectionId: string,
  action: SharingAction,
): Promise<CollectionResult<string | null>> {
  const { data, error } = await client.rpc("set_collection_sharing", {
    p_collection_id: collectionId,
    p_action: action,
  });
  return error ? failure(error) : { ok: true, value: data ?? null };
}

/** AC-10: copies a shared collection into a new one of the caller's. */
export async function copySharedCollection(
  client: Client,
  token: string,
): Promise<CollectionResult<CopiedCollection>> {
  if (!isShareToken(token)) {
    return { ok: false, error: "not_found" };
  }
  const { data, error } = await client.rpc("copy_shared_collection", { p_token: token });
  if (error) {
    return failure(error);
  }
  const row = data?.[0];
  return row
    ? { ok: true, value: { collectionId: row.new_collection_id, copiedCount: row.copied_count } }
    : { ok: false, error: "unknown" };
}
