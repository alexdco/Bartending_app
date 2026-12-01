// Spec 0073 (named collections), build plan task 10: the AC-11 races that
// the SQL checks file can't cover (one SQL editor session can't race itself).
// Hand run against the live project after 20261130140000_named_collections.sql:
//
//   pnpm --filter @bartendingapp/shared check-collection-races
//
// Needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (the client key, never the
// service role, so RLS and grants apply) in packages/shared/.env.
//
// Runs as a fresh guest (signInAnonymously; the idle anonymous cleanup job
// removes the user later). Every request is its own PostgREST transaction,
// so firing them with Promise.all races them for real. The guest's
// collections are deleted at the end whatever the outcome.
//
// Checks:
// - AC-11: with 48 collections, five parallel creates leave exactly 50.
// - AC-11: with 198 drinks, five parallel adds of new drinks leave exactly 200.
// - AC-11: two parallel creates of the same name (different case) leave one.
// - AC-4: two parallel adds of the same drink are both a no op success.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import {
  COLLECTION_LIMIT,
  COLLECTION_RECIPE_LIMIT,
  addRecipeToCollection,
  createCollection,
  type CollectionResult,
} from "../src/collections";

type Client = SupabaseClient<Database>;

const RACERS = 5;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Set ${name} in packages/shared/.env`);
  }
  return value;
}

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

function summarize<T>(results: readonly CollectionResult<T>[]): string {
  return results.map((result) => (result.ok ? "ok" : result.error)).join(",");
}

async function countCollections(client: Client): Promise<number> {
  const { count, error } = await client
    .from("collections")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

async function countDrinks(client: Client, collectionId: string): Promise<number> {
  const { count, error } = await client
    .from("collection_recipes")
    .select("recipe_id", { count: "exact", head: true })
    .eq("collection_id", collectionId);
  if (error) throw error;
  return count ?? 0;
}

async function insertCollections(client: Client, names: readonly string[]): Promise<string[]> {
  const { data, error } = await client
    .from("collections")
    .insert(names.map((name) => ({ name })))
    .select("id");
  if (error) throw error;
  return (data ?? []).map((row) => row.id);
}

async function raceCollectionLimit(client: Client): Promise<Check> {
  const seeded = COLLECTION_LIMIT - 2;
  await insertCollections(
    client,
    Array.from({ length: seeded }, (_, index) => `Race seed ${index + 1}`),
  );
  const results = await Promise.all(
    Array.from({ length: RACERS }, (_, index) => createCollection(client, `Race ${index + 1}`)),
  );
  const total = await countCollections(client);
  const succeeded = results.filter((result) => result.ok).length;
  const rejected = results.filter((r) => !r.ok && r.error === "collection_limit").length;
  return {
    name: `AC-11 ${RACERS} parallel creates at ${seeded} leave exactly ${COLLECTION_LIMIT}`,
    pass: total === COLLECTION_LIMIT && succeeded === 2 && rejected === RACERS - 2,
    detail: `total=${total} results=${summarize(results)}`,
  };
}

async function raceDuplicateName(client: Client): Promise<Check> {
  const results = await Promise.all([
    createCollection(client, "Dupe race"),
    createCollection(client, "DUPE RACE"),
  ]);
  const succeeded = results.filter((result) => result.ok).length;
  const duplicates = results.filter((r) => !r.ok && r.error === "duplicate_name").length;
  return {
    name: "AC-11 two parallel creates of one name ignoring case leave one",
    pass: succeeded === 1 && duplicates === 1,
    detail: `results=${summarize(results)}`,
  };
}

async function raceDrinkLimit(client: Client, recipeIds: readonly string[]): Promise<Check> {
  const [collectionId] = await insertCollections(client, ["Drink race"]);
  if (collectionId === undefined) throw new Error("Drink race collection not created");
  const seeded = COLLECTION_RECIPE_LIMIT - 2;
  const { error } = await client
    .from("collection_recipes")
    .insert(
      recipeIds.slice(0, seeded).map((recipe_id) => ({ collection_id: collectionId, recipe_id })),
    );
  if (error) throw error;

  const racers = recipeIds.slice(seeded, seeded + RACERS);
  const results = await Promise.all(
    racers.map((recipeId) => addRecipeToCollection(client, collectionId, recipeId)),
  );
  const total = await countDrinks(client, collectionId);
  const succeeded = results.filter((result) => result.ok).length;
  const rejected = results.filter((r) => !r.ok && r.error === "collection_recipe_limit").length;

  // AC-4: re adding drinks already there (on a now full collection) is a no op.
  const repeat = recipeIds[0] as string;
  const noops = await Promise.all([
    addRecipeToCollection(client, collectionId, repeat),
    addRecipeToCollection(client, collectionId, repeat),
  ]);
  const afterNoops = await countDrinks(client, collectionId);

  return {
    name: `AC-11, AC-4 ${RACERS} parallel adds at ${seeded} leave exactly ${COLLECTION_RECIPE_LIMIT}; parallel re adds are no ops`,
    pass:
      total === COLLECTION_RECIPE_LIMIT &&
      succeeded === 2 &&
      rejected === RACERS - 2 &&
      noops.every((result) => result.ok) &&
      afterNoops === COLLECTION_RECIPE_LIMIT,
    detail: `total=${total} results=${summarize(results)} reAdds=${summarize(noops)} after=${afterNoops}`,
  };
}

async function main(): Promise<void> {
  const client: Client = createClient<Database>(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error: signInError } = await client.auth.signInAnonymously();
  if (signInError) throw signInError;

  const needed = COLLECTION_RECIPE_LIMIT - 2 + RACERS;
  const { data: recipes, error: recipesError } = await client
    .from("recipes")
    .select("id")
    .order("id")
    .limit(needed);
  if (recipesError) throw recipesError;
  const recipeIds = (recipes ?? []).map((row) => row.id);
  if (recipeIds.length < needed) {
    throw new Error(`Need ${needed} visible recipes, found ${recipeIds.length}`);
  }

  const checks: Check[] = [];
  try {
    // Name race first, while the guest is far from the 50 limit.
    checks.push(await raceDuplicateName(client));
    const { error } = await client.from("collections").delete().not("id", "is", null);
    if (error) throw error;
    checks.push(await raceDrinkLimit(client, recipeIds));
    const { error: clearError } = await client.from("collections").delete().not("id", "is", null);
    if (clearError) throw clearError;
    checks.push(await raceCollectionLimit(client));
  } finally {
    // RLS limits this to the guest's own rows; drinks go by cascade.
    const { error } = await client.from("collections").delete().not("id", "is", null);
    if (error) console.error("Cleanup failed", error);
    await client.auth.signOut();
  }

  for (const check of checks) {
    console.log(`${check.pass ? "PASS" : "FAIL"} ${check.name} (${check.detail})`);
  }
  if (checks.some((check) => !check.pass)) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
