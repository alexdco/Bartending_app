import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import { ensureAnonymousSession } from "./supabaseClient";
import {
  AuthError,
  completeOAuthRedirect,
  guestHasData,
  hasEmailIdentity,
  isOAuthIntent,
  isOAuthProvider,
  prefillDisplayName,
  providerDisplayName,
  providerErrorReason,
  readOAuthRedirect,
  signInWithPassword,
  signOutToAnonymous,
  startOAuthLink,
  startOAuthSignIn,
} from "./auth";

const asClient = (value: unknown) => value as SupabaseClient<Database>;

describe("providerErrorReason (spec 0044 Conflict codes)", () => {
  it.each(["identity_already_exists", "email_exists", "user_already_exists"])(
    "%s triggers the fallback sign in (AC-2, AC-3)",
    (code) => {
      expect(providerErrorReason(code)).toBe("identity_already_exists");
    },
  );

  it("maps manual linking off to provider_unavailable (AC-9)", () => {
    expect(providerErrorReason("manual_linking_disabled")).toBe("provider_unavailable");
  });

  it("treats a declined provider prompt as a cancel (AC-8)", () => {
    expect(providerErrorReason(null, "access_denied")).toBe("oauth_cancelled");
  });

  it("falls back to network_error for anything else (AC-9)", () => {
    expect(providerErrorReason("unexpected_failure")).toBe("network_error");
    expect(providerErrorReason(undefined)).toBe("network_error");
  });
});

describe("readOAuthRedirect", () => {
  const base = "https://example.com/en/auth/callback?provider=google&intent=link";

  it("reads a PKCE code from the query", () => {
    expect(readOAuthRedirect(`${base}&code=abc`)).toEqual({ kind: "code", code: "abc" });
  });

  it("reads a conflict error from the query", () => {
    expect(
      readOAuthRedirect(
        `${base}&error=server_error&error_code=identity_already_exists&error_description=x`,
      ),
    ).toEqual({
      kind: "error",
      reason: "identity_already_exists",
      errorCode: "identity_already_exists",
    });
  });

  it("reads an error from the hash", () => {
    expect(readOAuthRedirect(`${base}#error=access_denied&error_description=denied`)).toEqual({
      kind: "error",
      reason: "oauth_cancelled",
      errorCode: null,
    });
  });

  it("prefers the error over a code when both are present", () => {
    expect(readOAuthRedirect(`${base}&code=abc&error_code=email_exists`).kind).toBe("error");
  });

  it("is none when the code was already consumed (a reload)", () => {
    expect(readOAuthRedirect(base)).toEqual({ kind: "none" });
    expect(readOAuthRedirect("not a url")).toEqual({ kind: "none" });
  });
});

describe("type guards", () => {
  it("accepts only the known providers and intents", () => {
    expect(isOAuthProvider("google")).toBe(true);
    expect(isOAuthProvider("apple")).toBe(true);
    expect(isOAuthProvider("github")).toBe(false);
    expect(isOAuthIntent("link")).toBe(true);
    expect(isOAuthIntent("signin")).toBe(true);
    expect(isOAuthIntent(null)).toBe(false);
  });
});

describe("hasEmailIdentity (AC-7)", () => {
  it("is false for a Google only account", () => {
    expect(hasEmailIdentity({ identities: [{ provider: "google" }] })).toBe(false);
  });

  it("is true when an email identity is linked", () => {
    expect(hasEmailIdentity({ identities: [{ provider: "google" }, { provider: "email" }] })).toBe(
      true,
    );
  });

  it("keeps today's screen when the identities list is missing", () => {
    expect(hasEmailIdentity({})).toBe(true);
  });
});

describe("providerDisplayName (AC-6)", () => {
  it("prefers full_name, trimmed", () => {
    expect(providerDisplayName({ user_metadata: { full_name: " Sam Lee ", name: "S" } })).toBe(
      "Sam Lee",
    );
  });

  it("falls back to name, and to null when both are empty", () => {
    expect(providerDisplayName({ user_metadata: { full_name: " ", name: "Sam" } })).toBe("Sam");
    expect(providerDisplayName({ user_metadata: {} })).toBeNull();
    expect(providerDisplayName({})).toBeNull();
  });
});

describe("guestHasData (AC-2)", () => {
  const clientWithCounts = (results: readonly { count: number | null; error: unknown }[]) => {
    const queue = [...results];
    return asClient({
      from: vi.fn(() => ({ select: vi.fn(() => Promise.resolve(queue.shift())) })),
    });
  };

  it("is false when every table is empty", async () => {
    const client = clientWithCounts([
      { count: 0, error: null },
      { count: 0, error: null },
      { count: 0, error: null },
    ]);
    await expect(guestHasData(client)).resolves.toBe(false);
  });

  it("is true when any table has a row", async () => {
    const client = clientWithCounts([
      { count: 0, error: null },
      { count: 1, error: null },
      { count: 0, error: null },
    ]);
    await expect(guestHasData(client)).resolves.toBe(true);
  });

  it("fails closed when a count query errors", async () => {
    const client = clientWithCounts([
      { count: 0, error: null },
      { count: null, error: { message: "boom" } },
      { count: 0, error: null },
    ]);
    await expect(guestHasData(client)).resolves.toBe(true);
  });

  it("fails closed when the request throws", async () => {
    const client = asClient({
      from: () => ({ select: () => Promise.reject(new Error("offline")) }),
    });
    await expect(guestHasData(client)).resolves.toBe(true);
  });
});

describe("prefillDisplayName (AC-6)", () => {
  const clientWithName = (state: Record<string, unknown> | null) => {
    const rpc = vi.fn((name: string) => {
      if (name === "get_my_display_name") {
        return Promise.resolve(
          state ? { data: state, error: null } : { data: null, error: { message: "x" } },
        );
      }
      return Promise.resolve({ data: { status: "pending" }, error: null });
    });
    const client = asClient({
      rpc,
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: { user: { id: "u1" } } }, error: null }),
      },
    });
    return { client, rpc };
  };

  const emptyName = {
    display_name: null,
    pending_display_name: null,
    status: null,
    next_rename_at: null,
  };

  it("fills an empty name from the provider", async () => {
    const { client, rpc } = clientWithName(emptyName);
    await prefillDisplayName(client, "Sam Lee");
    expect(rpc).toHaveBeenCalledWith("set_display_name", { p_name: "Sam Lee" });
  });

  it("never overwrites an approved name", async () => {
    const { client, rpc } = clientWithName({ ...emptyName, display_name: "Sam" });
    await prefillDisplayName(client, "Samuel");
    expect(rpc).not.toHaveBeenCalledWith("set_display_name", expect.anything());
  });

  it("never overwrites a name still pending review", async () => {
    const { client, rpc } = clientWithName({ ...emptyName, pending_display_name: "Sam" });
    await prefillDisplayName(client, "Samuel");
    expect(rpc).not.toHaveBeenCalledWith("set_display_name", expect.anything());
  });

  it("skips an empty candidate and a failed lookup", async () => {
    const empty = clientWithName(emptyName);
    await prefillDisplayName(empty.client, "  ");
    expect(empty.rpc).not.toHaveBeenCalled();

    const failed = clientWithName(null);
    await prefillDisplayName(failed.client, "Sam");
    expect(failed.rpc).not.toHaveBeenCalledWith("set_display_name", expect.anything());
  });
});

describe("startOAuthLink / startOAuthSignIn", () => {
  it("links with the redirect and Google's account picker, and returns the provider URL", async () => {
    const linkIdentity = vi.fn(() =>
      Promise.resolve({ data: { provider: "google", url: "https://accounts" }, error: null }),
    );
    const client = asClient({ auth: { linkIdentity } });

    await expect(startOAuthLink(client, "google", "https://site/cb")).resolves.toEqual({
      url: "https://accounts",
    });
    expect(linkIdentity).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "https://site/cb",
        skipBrowserRedirect: undefined,
        queryParams: { prompt: "select_account" },
      },
    });
  });

  it("asks Apple for nothing extra on the link", async () => {
    const linkIdentity = vi.fn(() =>
      Promise.resolve({ data: { provider: "apple", url: "https://appleid" }, error: null }),
    );
    const client = asClient({ auth: { linkIdentity } });

    await startOAuthLink(client, "apple", "https://site/cb");
    expect(linkIdentity).toHaveBeenCalledWith({
      provider: "apple",
      options: {
        redirectTo: "https://site/cb",
        skipBrowserRedirect: undefined,
        queryParams: undefined,
      },
    });
  });

  it("maps a link error to an AuthError reason", async () => {
    const client = asClient({
      auth: {
        linkIdentity: () =>
          Promise.resolve({
            data: { provider: "google", url: null },
            error: { message: "Manual linking is disabled", code: "manual_linking_disabled" },
          }),
      },
    });

    await expect(startOAuthLink(client, "google", "https://site/cb")).rejects.toMatchObject({
      reason: "provider_unavailable",
    });
  });

  it("asks Google for its account picker on the fallback, and Apple for nothing extra", async () => {
    const signInWithOAuth = vi.fn(() => Promise.resolve({ data: { url: "u" }, error: null }));
    const client = asClient({ auth: { signInWithOAuth } });

    await startOAuthSignIn(client, "google", "https://site/cb");
    await startOAuthSignIn(client, "apple", "https://site/cb", { skipBrowserRedirect: true });

    expect(signInWithOAuth).toHaveBeenNthCalledWith(1, {
      provider: "google",
      options: {
        redirectTo: "https://site/cb",
        skipBrowserRedirect: undefined,
        queryParams: { prompt: "select_account" },
      },
    });
    expect(signInWithOAuth).toHaveBeenNthCalledWith(2, {
      provider: "apple",
      options: { redirectTo: "https://site/cb", skipBrowserRedirect: true, queryParams: undefined },
    });
  });
});

describe("completeOAuthRedirect", () => {
  const clientWith = (exchangeError: unknown, user: unknown) =>
    asClient({
      auth: {
        exchangeCodeForSession: vi.fn(() =>
          Promise.resolve({ data: { session: null }, error: exchangeError }),
        ),
        refreshSession: vi.fn(() =>
          Promise.resolve({ data: { session: user ? { user } : null }, error: null }),
        ),
      },
    });

  const linkedUser = { id: "u1", identities: [{ provider: "anonymous" }, { provider: "google" }] };

  it("succeeds when the refreshed user carries the provider identity", async () => {
    await expect(completeOAuthRedirect(clientWith(null, linkedUser), "google", "c")).resolves.toBe(
      linkedUser,
    );
  });

  it("succeeds when the client already exchanged the code on load", async () => {
    const client = clientWith({ message: "code verifier not found" }, linkedUser);
    await expect(completeOAuthRedirect(client, "google", "c")).resolves.toBe(linkedUser);
  });

  it("fails when the provider identity is not on the session", async () => {
    const client = clientWith({ message: "expired" }, { id: "u1", identities: [] });
    await expect(completeOAuthRedirect(client, "google", "c")).rejects.toBeInstanceOf(AuthError);
  });
});

describe("signInWithPassword", () => {
  const clientWith = (error: { message: string; code?: string } | null) => {
    const signOut = vi.fn(async () => ({ error: null }));
    const signIn = vi.fn(async () => ({ data: {}, error }));
    return {
      signOut,
      signIn,
      client: asClient({ auth: { signOut, signInWithPassword: signIn } }),
    };
  };

  // A sign out first fires SIGNED_OUT, and each app's root listener answers
  // it by minting a new guest session that races the password sign in and
  // replaces it, so the user stays signed out.
  it("replaces the guest session without signing out first", async () => {
    const { client, signOut, signIn } = clientWith(null);
    await signInWithPassword(client, "a@b.co", "secret");
    expect(signIn).toHaveBeenCalledWith({ email: "a@b.co", password: "secret" });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("keeps the guest session when the password is wrong", async () => {
    const { client, signOut } = clientWith({
      message: "Invalid login credentials",
      code: "invalid_credentials",
    });
    await expect(signInWithPassword(client, "a@b.co", "nope")).rejects.toMatchObject({
      reason: "invalid_credentials",
    });
    expect(signOut).not.toHaveBeenCalled();
  });

  // The client sends a failed read once (no built in retry), so the profile
  // read behind the guest locale sync can fail right after a good sign in.
  it("still succeeds when the guest locale sync cannot read the profile", async () => {
    const signIn = vi.fn(async () => ({ data: {}, error: null }));
    const maybeSingle = vi.fn(async () => ({
      data: null,
      error: { message: "TypeError: Failed to fetch", code: "" },
    }));
    const client = asClient({
      auth: { signInWithPassword: signIn },
      from: vi.fn(() => ({ select: vi.fn(() => ({ maybeSingle })) })),
    });

    await expect(signInWithPassword(client, "a@b.co", "secret", "es")).resolves.toBeUndefined();
    expect(maybeSingle).toHaveBeenCalled();
  });
});

describe("signOutToAnonymous", () => {
  it("mints one guest even though the SIGNED_OUT listener also bootstraps one", async () => {
    let session: { user: { id: string } } | null = { user: { id: "member" } };
    let minted = 0;
    const auth = {
      getSession: vi.fn(async () => ({ data: { session }, error: null })),
      signInAnonymously: vi.fn(async () => {
        await Promise.resolve();
        minted += 1;
        session = { user: { id: `guest-${minted}` } };
        return { data: { session }, error: null };
      }),
      signOut: vi.fn(async () => {
        session = null;
        // Each app's root listener answers SIGNED_OUT with a guest bootstrap.
        void ensureAnonymousSession(client);
        return { error: null };
      }),
    };
    const client = asClient({ auth });

    await signOutToAnonymous(client);

    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(session).toEqual({ user: { id: "guest-1" } });
  });
});
