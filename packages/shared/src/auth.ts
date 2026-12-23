import type { SupabaseClient } from "@supabase/supabase-js";
import { ensureAnonymousSession } from "./supabaseClient";
import type { Database } from "./database.types";
import { fetchProfile, updateLocale } from "./preferences";
import { fetchDisplayNameState, updateDisplayName } from "./displayNames";
import { resolveStoredLocale, type Locale } from "./locale";

export type AuthErrorReason =
  | "weak_password"
  | "invalid_credentials"
  | "email_already_registered"
  | "no_session"
  | "network_error"
  // Spec 0044: the provider identity (or its email) already belongs to
  // another user. Internal: it triggers the fallback sign in, never a message.
  | "identity_already_exists"
  // Spec 0044 AC-8: the user closed the provider sheet or tab. Shown as nothing.
  | "oauth_cancelled"
  // Spec 0044 AC-9: provider disabled, manual linking off, or Play Services missing.
  | "provider_unavailable";

export class AuthError extends Error {
  reason: AuthErrorReason;

  constructor(reason: AuthErrorReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

function toAuthError(error: { message: string; code?: string }): AuthError {
  const message = error.message.toLowerCase();

  if (error.code === "weak_password" || message.includes("password")) {
    return new AuthError("weak_password", error.message);
  }
  if (error.code === "invalid_credentials" || message.includes("invalid login")) {
    return new AuthError("invalid_credentials", error.message);
  }
  if (error.code === "user_already_exists" || message.includes("already registered")) {
    return new AuthError("email_already_registered", error.message);
  }

  return new AuthError("network_error", error.message);
}

// How many deliberate session replacements are running per client. Auth is
// I/O at the edge, and this is the one bit of state its listeners need: the
// SIGNED_OUT that sign in and sign out fire themselves is not a lapsed guest
// session, so the guest re-bootstrap in each app must skip it. Without the
// skip, the re-bootstrap's anonymous sign in races the password sign in and,
// with AsyncStorage's slower reads on mobile, lands last and replaces it.
const replacingSessions = new WeakMap<SupabaseClient<Database>, number>();

/** True while this client is signing in or signing out to a new guest on purpose. */
export function isReplacingSession(client: SupabaseClient<Database>): boolean {
  return (replacingSessions.get(client) ?? 0) > 0;
}

async function replacingSession<T>(
  client: SupabaseClient<Database>,
  replace: () => Promise<T>,
): Promise<T> {
  replacingSessions.set(client, (replacingSessions.get(client) ?? 0) + 1);
  try {
    return await replace();
  } finally {
    replacingSessions.set(client, (replacingSessions.get(client) ?? 1) - 1);
  }
}

export interface SignUpResult {
  /** False only when a name was provided but saving it after linking failed; sign up itself still succeeded. */
  nameSaved: boolean;
}

export async function signUpWithPassword(
  client: SupabaseClient<Database>,
  email: string,
  password: string,
  name?: string,
): Promise<SignUpResult> {
  const { error } = await client.auth.updateUser({ email, password });

  if (error) {
    throw toAuthError(error);
  }

  const trimmedName = name?.trim() ?? "";
  if (trimmedName.length === 0) {
    return { nameSaved: true };
  }

  // Non blocking: sign up already succeeded above regardless of this outcome.
  const result = await updateDisplayName(client, trimmedName);
  return { nameSaved: result.error === null };
}

export async function signInWithPassword(
  client: SupabaseClient<Database>,
  email: string,
  password: string,
  guestLocale?: Locale | null,
): Promise<void> {
  await replacingSession(client, async () => {
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) {
      throw toAuthError(signOutError);
    }

    const { error } = await client.auth.signInWithPassword({ email, password });

    if (error) {
      // The guest session is already gone (spec 0008), so leave the device
      // on a fresh guest, as a lapsed session would.
      await ensureAnonymousSession(client).catch(() => undefined);
      throw toAuthError(error);
    }
  });

  await applyGuestLocale(client, guestLocale);
}

/**
 * AC-16 (spec 0008), AC-13 (spec 0044): the account's own stored locale
 * always wins; the guest's local choice is written up only when the account
 * has none yet. Shared by email sign in and the provider fallback sign in.
 */
export async function applyGuestLocale(
  client: SupabaseClient<Database>,
  guestLocale?: Locale | null,
): Promise<void> {
  const launchedGuestLocale = resolveStoredLocale(guestLocale);
  if (!launchedGuestLocale) {
    return;
  }

  const profile = await fetchProfile(client);
  if (profile.locale === null) {
    await updateLocale(client, launchedGuestLocale);
  }
}

export async function signOutToAnonymous(client: SupabaseClient<Database>): Promise<void> {
  await replacingSession(client, async () => {
    const { error } = await client.auth.signOut();
    if (error) {
      throw toAuthError(error);
    }

    await ensureAnonymousSession(client);
  });
}

export async function requestPasswordReset(
  client: SupabaseClient<Database>,
  email: string,
  redirectTo: string,
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });

  if (error) {
    throw toAuthError(error);
  }
}

export async function completePasswordReset(
  client: SupabaseClient<Database>,
  newPassword: string,
): Promise<void> {
  const { error } = await client.auth.updateUser({ password: newPassword });

  if (error) {
    throw toAuthError(error);
  }
}

export async function changeEmail(
  client: SupabaseClient<Database>,
  newEmail: string,
): Promise<void> {
  const { error } = await client.auth.updateUser({ email: newEmail });

  if (error) {
    throw toAuthError(error);
  }
}

// ---------------------------------------------------------------------------
// Spec 0044: Google and Apple sign in. Link first onto the anonymous session
// (same user id, AC-1); fall back to signing in when the identity exists
// (AC-2). No provider path ever calls signOut(), so a cancel or failure never
// costs the guest their data.
// ---------------------------------------------------------------------------

export type OAuthProvider = "google" | "apple";

export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ["google", "apple"];

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === "google" || value === "apple";
}

/** Whether a link or sign in attempt came back from the provider as a link or a sign in. */
export type OAuthIntent = "link" | "signin";

export function isOAuthIntent(value: unknown): value is OAuthIntent {
  return value === "link" || value === "signin";
}

// Spec 0044 Conflict codes table. PROVISIONAL until build plan step 2a (the
// conflict code spike against the real project) confirms the exact codes.
const CONFLICT_CODES: ReadonlySet<string> = new Set([
  "identity_already_exists",
  "email_exists",
  "user_already_exists",
]);

const UNAVAILABLE_CODES: ReadonlySet<string> = new Set([
  "manual_linking_disabled",
  "provider_disabled",
  "oauth_provider_not_supported",
]);

/** The OAuth `error` value a provider sends when the user declines or closes the prompt. */
const CANCELLED_ERRORS: ReadonlySet<string> = new Set(["access_denied"]);

/**
 * Pure: maps a Supabase `error_code` (or the OAuth `error`) from a provider
 * attempt to the reason the app acts on, per the Conflict codes table.
 */
export function providerErrorReason(
  errorCode: string | null | undefined,
  oauthError?: string | null,
): AuthErrorReason {
  if (errorCode && CONFLICT_CODES.has(errorCode)) {
    return "identity_already_exists";
  }
  if (errorCode && UNAVAILABLE_CODES.has(errorCode)) {
    return "provider_unavailable";
  }
  if (oauthError && CANCELLED_ERRORS.has(oauthError)) {
    return "oauth_cancelled";
  }
  return "network_error";
}

function toProviderAuthError(error: { message: string; code?: string }): AuthError {
  return new AuthError(providerErrorReason(error.code), error.message);
}

export type OAuthRedirectResult =
  | { readonly kind: "code"; readonly code: string }
  | {
      readonly kind: "error";
      readonly reason: AuthErrorReason;
      /** The raw Supabase `error_code`, kept for logging an unexpected failure. */
      readonly errorCode: string | null;
    }
  | { readonly kind: "none" };

/**
 * Pure: reads what a provider redirect carried. Supabase puts a PKCE `code`
 * in the query, and errors in the query or the hash, so both are read.
 */
export function readOAuthRedirect(url: string): OAuthRedirectResult {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "none" };
  }

  const hash = new URLSearchParams(parsed.hash.startsWith("#") ? parsed.hash.slice(1) : "");
  const read = (key: string): string | null => parsed.searchParams.get(key) ?? hash.get(key);

  const errorCode = read("error_code");
  const oauthError = read("error");
  if (errorCode || oauthError || read("error_description")) {
    return { kind: "error", reason: providerErrorReason(errorCode, oauthError), errorCode };
  }

  const code = parsed.searchParams.get("code");
  return code ? { kind: "code", code } : { kind: "none" };
}

/**
 * Google shows its account picker on both the link and the fallback, so a
 * browser already signed into Google never links or signs in silently.
 */
function providerQueryParams(provider: OAuthProvider): Record<string, string> | undefined {
  return provider === "google" ? { prompt: "select_account" } : undefined;
}

export interface StartOAuthOptions {
  /** Return the provider URL instead of navigating (the Android browser flow). */
  readonly skipBrowserRedirect?: boolean;
}

/**
 * Starts linking a provider onto the current (anonymous) session. On web it
 * navigates away; with `skipBrowserRedirect` it returns the URL to open.
 */
export async function startOAuthLink(
  client: SupabaseClient<Database>,
  provider: OAuthProvider,
  redirectTo: string,
  options: StartOAuthOptions = {},
): Promise<{ url: string }> {
  const { data, error } = await client.auth.linkIdentity({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: options.skipBrowserRedirect,
      queryParams: providerQueryParams(provider),
    },
  });

  if (error) {
    throw toProviderAuthError(error);
  }

  return { url: data.url };
}

/**
 * Starts the fallback sign in. The anonymous session stays in place until the
 * provider returns and the code exchange replaces it, so a cancel here keeps
 * the guest exactly as they were.
 */
export async function startOAuthSignIn(
  client: SupabaseClient<Database>,
  provider: OAuthProvider,
  redirectTo: string,
  options: StartOAuthOptions = {},
): Promise<{ url: string }> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: options.skipBrowserRedirect,
      queryParams: providerQueryParams(provider),
    },
  });

  if (error) {
    throw toProviderAuthError(error);
  }

  return { url: data.url };
}

/** Minimal user shape the pure helpers read, so tests need no full Supabase `User`. */
export interface AuthUserLike {
  readonly identities?: readonly { readonly provider: string }[] | null;
  readonly user_metadata?: Readonly<Record<string, unknown>> | null;
}

export function hasProviderIdentity(user: AuthUserLike, provider: string): boolean {
  return (user.identities ?? []).some((identity) => identity.provider === provider);
}

/**
 * AC-7: whether the account can use password and email actions. A user
 * object without an identities list keeps today's screen (true).
 */
export function hasEmailIdentity(user: AuthUserLike): boolean {
  return user.identities == null ? true : hasProviderIdentity(user, "email");
}

/** AC-6: the name the provider shared, or null. */
export function providerDisplayName(user: AuthUserLike): string | null {
  const metadata = user.user_metadata ?? {};
  const candidates = [metadata.full_name, metadata.name];
  const found = candidates.find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  return found?.trim() ?? null;
}

/**
 * Finishes a provider redirect that came back with a code. The web client
 * may already have exchanged it on load (detectSessionInUrl), so an exchange
 * error alone is not a failure: success means the refreshed session's user
 * now carries the provider identity. Refreshing also makes the JWT's
 * `is_anonymous` claim current for RLS.
 */
export async function completeOAuthRedirect(
  client: SupabaseClient<Database>,
  provider: OAuthProvider,
  code: string,
): Promise<AuthUserLike> {
  await client.auth.exchangeCodeForSession(code).catch(() => undefined);

  const { data, error } = await client.auth.refreshSession();
  if (error) {
    throw toProviderAuthError(error);
  }

  const user = data.session?.user ?? null;
  if (!user || !hasProviderIdentity(user, provider)) {
    throw new AuthError("network_error", "provider identity missing after redirect");
  }

  return user;
}

const GUEST_DATA_TABLES = ["pantry_items", "favorites", "shopping_list_items"] as const;

/**
 * AC-2: whether this device's guest has anything a switch would leave
 * behind. Fails closed: any query error counts as data, so the warning shows.
 */
export async function guestHasData(client: SupabaseClient<Database>): Promise<boolean> {
  try {
    const counts = await Promise.all(
      GUEST_DATA_TABLES.map((table) =>
        client.from(table).select("*", { count: "exact", head: true }),
      ),
    );
    return counts.some(({ count, error }) => error !== null || (count ?? 0) > 0);
  } catch {
    return true;
  }
}

/**
 * AC-6: fills an empty display name from the provider's name. Never
 * overwrites a name, approved or still pending review. Best effort: any
 * failure leaves the name empty, the sign in has already succeeded.
 */
export async function prefillDisplayName(
  client: SupabaseClient<Database>,
  candidate: string | null,
): Promise<void> {
  const trimmed = candidate?.trim() ?? "";
  if (trimmed.length === 0) {
    return;
  }

  try {
    const state = await fetchDisplayNameState(client);
    if (!state.data || state.data.displayName || state.data.pendingDisplayName) {
      return;
    }
    await updateDisplayName(client, trimmed);
  } catch {
    // Non blocking, like the name save after email sign up.
  }
}
