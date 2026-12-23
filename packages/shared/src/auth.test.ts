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
  isReplacingSession,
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

// Spec 0008: sign in and sign out replace the session while each app re-bootstraps a lapsed guest.
interface FakeSession {
  readonly user: { readonly id: string; readonly is_anonymous: boolean };
}

type Listener = (event: string) => void;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * A fake auth client with the timing seen on the phone: signOut notifies
 * listeners before it resolves, and an anonymous sign up answers later than
 * a password sign in, so a racing guest re-bootstrap lands last.
 */
function fakeClient({ passwordOk }: { readonly passwordOk: boolean }) {
  let session: FakeSession | null = { user: { id: "guest-1", is_anonymous: true } };
  const listeners: Listener[] = [];
  const anonymousSignUps: string[] = [];
  const notify = (event: string) => listeners.forEach((listener) => listener(event));

  const auth = {
    getSession: async () => {
      await wait(5);
      return { data: { session }, error: null };
    },
    signOut: async () => {
      session = null;
      notify("SIGNED_OUT");
      return { error: null };
    },
    signInWithPassword: async () => {
      await wait(10);
      if (!passwordOk) {
        return { error: { message: "Invalid login credentials", code: "invalid_credentials" } };
      }
      session = { user: { id: "account-1", is_anonymous: false } };
      notify("SIGNED_IN");
      return { error: null };
    },
    signInAnonymously: async () => {
      await wait(30);
      const id = `guest-${anonymousSignUps.length + 2}`;
      anonymousSignUps.push(id);
      session = { user: { id, is_anonymous: true } };
      notify("SIGNED_IN");
      return { data: { session }, error: null };
    },
    onAuthStateChange: (listener: Listener) => {
      listeners.push(listener);
    },
  };

  const client = { auth } as unknown as SupabaseClient<Database>;

  // The guest re-bootstrap both apps run on SIGNED_OUT (mobile _layout.tsx, web providers.tsx).
  auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && !isReplacingSession(client)) {
      void ensureAnonymousSession(client).catch(() => undefined);
    }
  });

  return {
    client,
    currentUserId: () => session?.user.id ?? null,
    anonymousSignUps: () => anonymousSignUps,
    /** A guest session lapsing on its own, outside any sign in or sign out. */
    lapse: () => {
      session = null;
      notify("SIGNED_OUT");
    },
  };
}

describe("signInWithPassword and the guest re-bootstrap", () => {
  it("keeps the account session instead of a racing new guest", async () => {
    const fake = fakeClient({ passwordOk: true });

    await signInWithPassword(fake.client, "test@example.com", "secret");
    await wait(60);

    expect(fake.currentUserId()).toBe("account-1");
    expect(fake.anonymousSignUps()).toEqual([]);
    expect(isReplacingSession(fake.client)).toBe(false);
  });

  it("leaves one fresh guest session when the password is wrong", async () => {
    const fake = fakeClient({ passwordOk: false });

    await expect(
      signInWithPassword(fake.client, "test@example.com", "wrong"),
    ).rejects.toMatchObject({
      reason: "invalid_credentials",
    });
    await wait(60);

    expect(fake.anonymousSignUps()).toHaveLength(1);
    expect(fake.currentUserId()).toBe(fake.anonymousSignUps()[0]);
    expect(isReplacingSession(fake.client)).toBe(false);
  });
});

describe("signOutToAnonymous and the guest re-bootstrap", () => {
  it("creates exactly one new guest session", async () => {
    const fake = fakeClient({ passwordOk: true });

    await signOutToAnonymous(fake.client);
    await wait(60);

    expect(fake.anonymousSignUps()).toHaveLength(1);
    expect(fake.currentUserId()).toBe(fake.anonymousSignUps()[0]);
  });
});

describe("the guest re-bootstrap outside a replacement", () => {
  it("still replaces a guest session that lapses on its own", async () => {
    const fake = fakeClient({ passwordOk: true });

    fake.lapse();

    // Wait for the outcome, not a fixed time: under a busy full suite run the
    // fake's delays can stretch past any fixed sleep.
    await vi.waitFor(() => expect(fake.anonymousSignUps()).toHaveLength(1));
    expect(fake.currentUserId()).toBe(fake.anonymousSignUps()[0]);
  });
});

/**
 * A client whose signOut waits until the test releases it, so the test can
 * look at isReplacingSession while a replacement is still running.
 */
function gatedSignOutClient({ signOutError }: { readonly signOutError?: string } = {}) {
  const releases: (() => void)[] = [];
  const auth = {
    signOut: () =>
      new Promise<{ error: { message: string } | null }>((resolve) => {
        releases.push(() => resolve({ error: signOutError ? { message: signOutError } : null }));
      }),
    getSession: async () => ({
      data: { session: { user: { id: "guest-2", is_anonymous: true } } },
      error: null,
    }),
    signInAnonymously: async () => ({ data: { session: null }, error: null }),
  };
  return {
    client: asClient({ auth }),
    pendingSignOuts: () => releases.length,
    releaseNextSignOut: () => releases.shift()?.(),
  };
}

const flush = () => wait(0);

describe("isReplacingSession", () => {
  it("is false for a client that has never signed in or out", () => {
    expect(isReplacingSession(gatedSignOutClient().client)).toBe(false);
  });

  it("is true while a sign out runs and false once it finishes", async () => {
    const gated = gatedSignOutClient();

    const signingOut = signOutToAnonymous(gated.client);
    await flush();
    const during = isReplacingSession(gated.client);
    gated.releaseNextSignOut();
    await signingOut;

    expect(during).toBe(true);
    expect(isReplacingSession(gated.client)).toBe(false);
  });

  it("resets to false when the sign out fails", async () => {
    const gated = gatedSignOutClient({ signOutError: "network down" });

    const signingOut = signOutToAnonymous(gated.client);
    await flush();
    gated.releaseNextSignOut();

    await expect(signingOut).rejects.toBeInstanceOf(AuthError);
    expect(isReplacingSession(gated.client)).toBe(false);
  });

  it("resets to false when the sign out step of a sign in fails", async () => {
    const gated = gatedSignOutClient({ signOutError: "network down" });

    const signingIn = signInWithPassword(gated.client, "test@example.com", "secret");
    await flush();
    gated.releaseNextSignOut();

    await expect(signingIn).rejects.toBeInstanceOf(AuthError);
    expect(isReplacingSession(gated.client)).toBe(false);
  });

  it("only marks the client that is replacing its session", async () => {
    const replacing = gatedSignOutClient();
    const other = gatedSignOutClient();

    const signingOut = signOutToAnonymous(replacing.client);
    await flush();
    const otherDuring = isReplacingSession(other.client);
    replacing.releaseNextSignOut();
    await signingOut;

    expect(otherDuring).toBe(false);
  });

  it("stays true until every overlapping replacement on a client finishes", async () => {
    const gated = gatedSignOutClient();

    const first = signOutToAnonymous(gated.client);
    const second = signOutToAnonymous(gated.client);
    await flush();
    expect(gated.pendingSignOuts()).toBe(2);

    gated.releaseNextSignOut();
    await first;
    const afterFirst = isReplacingSession(gated.client);
    gated.releaseNextSignOut();
    await second;

    expect(afterFirst).toBe(true);
    expect(isReplacingSession(gated.client)).toBe(false);
  });
});
