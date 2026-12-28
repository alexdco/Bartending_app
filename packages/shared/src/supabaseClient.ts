import { createClient, type SupabaseClient, type SupportedStorage } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type { Session } from "@supabase/supabase-js";

export function createSupabaseClient(
  url: string,
  anonKey: string,
  storage?: SupportedStorage,
): SupabaseClient<Database> {
  return createClient<Database>(url, anonKey, {
    // TanStack Query owns retries for app reads; the built in PostgREST retry
    // (1s, 2s, 4s per call) stacked under it and slowed every error state
    // (spec 0038 AC-6).
    db: { retry: false },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      ...(storage ? { storage } : {}),
    },
  });
}

export interface EnsureAnonymousSessionResult {
  userId: string;
}

// One in flight bootstrap per client. Sign out fires SIGNED_OUT, so each
// app's root listener and signOutToAnonymous both ask for a guest at once;
// both would see no session and each mint an anonymous user. Overlapping
// callers share the first call instead. The entry clears once it settles, so a
// later call (or a retry after a failure) checks the session afresh.
const inFlightBootstraps = new WeakMap<
  SupabaseClient<Database>,
  Promise<EnsureAnonymousSessionResult>
>();

export function ensureAnonymousSession(
  client: SupabaseClient<Database>,
): Promise<EnsureAnonymousSessionResult> {
  const pending = inFlightBootstraps.get(client);
  if (pending) {
    return pending;
  }

  const bootstrap = bootstrapAnonymousSession(client).finally(() => {
    inFlightBootstraps.delete(client);
  });
  inFlightBootstraps.set(client, bootstrap);
  return bootstrap;
}

async function bootstrapAnonymousSession(
  client: SupabaseClient<Database>,
): Promise<EnsureAnonymousSessionResult> {
  const { data: existing, error: getSessionError } = await client.auth.getSession();

  if (getSessionError) {
    throw getSessionError;
  }

  if (existing.session) {
    return { userId: existing.session.user.id };
  }

  const { data, error } = await client.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  if (!data.session) {
    throw new Error("Anonymous sign in did not return a session.");
  }

  return { userId: data.session.user.id };
}
