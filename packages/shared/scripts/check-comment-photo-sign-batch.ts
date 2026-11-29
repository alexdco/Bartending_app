// Spec 0067, task 1: confirms createSignedUrls behavior against the live
// project with one mixed batch, the size of a full comment page. Hand run,
// after migration A and private_comment_photo_storage_seed.sql:
//
//   pnpm --filter @bartendingapp/shared check-comment-photo-sign-batch
//
// Needs SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (the client key, never the
// service role, so the storage select policy applies) in packages/shared/.env.
// Asks for the test account password at run time; it is never stored.
//
// Runs twice: as test@bartendingapp.dev (an admin, so branch 1 of
// can_view_comment_photo_object signs every real file) and as a fresh guest
// (signInAnonymously; the idle anonymous cleanup job removes it later).
// The point of the run: one denied path must not fail the whole call.
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/database.types";
import { COMMENTS_PAGE_SIZE } from "../src/comments";
import { COMMENT_PHOTO_MAX_COUNT, COMMENT_PHOTOS_BUCKET } from "../src/commentPhotos";

const TEST_EMAIL = "test@bartendingapp.dev";
const TEST_UID = "be1be5fb-699b-49f1-a746-19bccfe19860";
const SEED_UID = "b7ba23e8-3efb-4cea-b8ed-f9609f0e4a2e";

const FIXTURES = {
  ownApproved: `${TEST_UID}/d740a5de-4721-4c20-b7bd-47277d701ba5.jpg`,
  ownFlagged: `${TEST_UID}/eb098b40-4821-4eef-b063-b10d44a294ba.jpg`,
  ownUnattached: `${TEST_UID}/dc1ed75c-faee-49be-949a-7c8f96b728be.jpg`,
  otherApproved: `${SEED_UID}/38d975d8-87a9-4d57-8601-85709c62f679.jpg`,
  otherFlagged: `${SEED_UID}/de896230-925b-4184-9c84-96968a1aeecd.jpg`,
} as const;

type FixtureName = keyof typeof FIXTURES;

const BATCH_SIZE = (COMMENTS_PAGE_SIZE + 1) * COMMENT_PHOTO_MAX_COUNT;
const fixturePaths: readonly string[] = Object.values(FIXTURES);
const missingPaths: readonly string[] = Array.from(
  { length: BATCH_SIZE - fixturePaths.length },
  () => `${SEED_UID}/${randomUUID()}.jpg`,
);
const batch: readonly string[] = [...fixturePaths, ...missingPaths];

const EXPECTED_SIGNED: Readonly<Record<"admin" | "guest", readonly FixtureName[]>> = {
  admin: ["ownApproved", "ownFlagged", "ownUnattached", "otherApproved", "otherFlagged"],
  guest: ["ownApproved", "otherApproved"],
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing ${name} in packages/shared/.env`);
    process.exit(1);
  }
  return value;
}

async function runBatch(
  label: "admin" | "guest",
  client: ReturnType<typeof createClient<Database>>,
): Promise<boolean> {
  const { data, error } = await client.storage
    .from(COMMENT_PHOTOS_BUCKET)
    .createSignedUrls([...batch], 60);

  if (error || !data) {
    console.log(`[${label}] FAIL: the whole call failed (${error?.message ?? "no data"}).`);
    console.log("  Switch signCommentPhotoUrls to the filter first fallback (spec 0067).");
    return false;
  }

  const signed = new Set(
    data.filter((item) => item.error === null && item.signedUrl).map((item) => item.path),
  );
  const expected = new Set(EXPECTED_SIGNED[label].map((name) => FIXTURES[name]));

  const fixtureResults = (Object.keys(FIXTURES) as FixtureName[]).map((name) => {
    const path = FIXTURES[name];
    const ok = signed.has(path) === expected.has(path);
    console.log(
      `[${label}] ${ok ? "ok  " : "FAIL"} ${name}: ${signed.has(path) ? "signed" : "denied"}` +
        ` (expected ${expected.has(path) ? "signed" : "denied"})`,
    );
    return ok;
  });

  const missingSigned = missingPaths.filter((path) => signed.has(path)).length;
  console.log(
    `[${label}] ${missingSigned === 0 ? "ok  " : "FAIL"} ${missingPaths.length} missing paths:` +
      ` ${missingSigned} signed (expected 0)`,
  );
  console.log(`[${label}] items returned: ${data.length} of ${batch.length}`);

  return fixtureResults.every(Boolean) && missingSigned === 0 && data.length === batch.length;
}

async function main(): Promise<void> {
  const url = requireEnv("SUPABASE_URL");
  const key = requireEnv("SUPABASE_PUBLISHABLE_KEY");
  const options = { auth: { persistSession: false, autoRefreshToken: false } };

  const rl = createInterface({ input: stdin, output: stdout });
  const password = await rl.question(`Password for ${TEST_EMAIL}: `);
  rl.close();

  console.log(
    `Batch: ${fixturePaths.length} fixtures + ${missingPaths.length} missing = ${batch.length}`,
  );

  const adminClient = createClient<Database>(url, key, options);
  const signIn = await adminClient.auth.signInWithPassword({ email: TEST_EMAIL, password });
  if (signIn.error) {
    console.error(`Sign in failed: ${signIn.error.message}`);
    process.exit(1);
  }
  const adminOk = await runBatch("admin", adminClient);
  await adminClient.auth.signOut();

  const guestClient = createClient<Database>(url, key, options);
  const guest = await guestClient.auth.signInAnonymously();
  if (guest.error) {
    console.error(`Anonymous sign in failed: ${guest.error.message}`);
    process.exit(1);
  }
  const guestOk = await runBatch("guest", guestClient);

  console.log(adminOk && guestOk ? "\nPASS" : "\nFAIL");
  process.exit(adminOk && guestOk ? 0 : 1);
}

void main();
