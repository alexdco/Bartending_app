import { cache } from "react";
import {
  buildStarterKit,
  fetchStarterKitCatalog,
  type Database,
  type Locale,
  type StarterKit,
} from "@bartendingapp/shared";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublic } from "@/lib/supabase-public";

// Server only read for the public /best-starter-bottles page (spec 0095).
// The same greedy pick as the personal kit (spec 0077) over the full bar
// catalog with an empty pantry, so the two lists can never drift (AC-2).
// Throws on a Supabase error (AC-13): a failed background rebuild keeps the
// last good page instead of caching an empty one.

/** Postgres "canceling statement due to statement timeout". */
const STATEMENT_TIMEOUT_CODE = "57014";

/**
 * Waits before each retry of a timed out catalog read. The build prerenders
 * every locale at once, so the first reads all land on fresh database
 * connections that still have to compile and plan starter_kit_catalog, and
 * together they can pass anon's 3 second statement timeout. A retry finds the
 * function compiled and the catalog pages cached, and answers in milliseconds.
 */
export const STATEMENT_TIMEOUT_RETRY_DELAYS_MS: readonly number[] = [500, 1500];

const isStatementTimeout = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === STATEMENT_TIMEOUT_CODE;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `read`, and again after each delay while it fails with a statement
 * timeout. Any other error, or a timeout after the last delay, is thrown.
 */
export async function retryOnStatementTimeout<T>(
  read: () => Promise<T>,
  delaysMs: readonly number[] = STATEMENT_TIMEOUT_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = wait,
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    const [delay, ...rest] = delaysMs;
    if (delay === undefined || !isStatementTimeout(error)) {
      throw error;
    }
    await sleep(delay);
    return retryOnStatementTimeout(read, rest, sleep);
  }
}

/** The bar kit for an empty pantry, read with the given client. */
export async function loadStarterBottles(
  client: SupabaseClient<Database>,
  locale: Locale,
  sleep?: (ms: number) => Promise<void>,
): Promise<StarterKit> {
  const catalog = await retryOnStatementTimeout(
    () => fetchStarterKitCatalog(client, { locale }),
    STATEMENT_TIMEOUT_RETRY_DELAYS_MS,
    sleep,
  );
  return buildStarterKit({ catalog, pantryIngredientIds: [], locale });
}

/**
 * One read per locale per render: generateMetadata does not need it, but the
 * page and any later reader share it, since the RPC is a POST Next won't memoize.
 */
export const getStarterBottles = cache((locale: Locale) =>
  loadStarterBottles(supabasePublic, locale),
);
