// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@bartendingapp/shared";

// useProfile (spec 0038 AC-6). The profile is owner scoped, so it waits for the
// guest session: fetched with no session it ran as nobody, and the sign in
// cache clear in Providers dropped it mid flight, leaving Service on a spinner
// for good. The fetch and the session are the mocked boundary; the query cache
// is real.

const fetchProfile = vi.fn<() => Promise<Profile>>();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchProfile: () => fetchProfile(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const auth = vi.hoisted(() => ({ session: null as { user: { id: string } } | null }));
vi.mock("./use-session", () => ({
  useSession: () => ({ session: auth.session, isLinked: false, isLoading: false, expired: false }),
}));

const { useProfile } = await import("./use-preferences");

const PROFILE: Profile = {
  theme: "system",
  displayName: null,
  locale: "en",
  bartenderModeEnabled: true,
};

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

beforeEach(() => {
  // retryDelay 0 so retries run at once; the retry count stays the default (3).
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  fetchProfile.mockReset();
  auth.session = { user: { id: "guest-1" } };
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("useProfile session gate", () => {
  it("sends no profile request while there is no session, and stays pending", async () => {
    auth.session = null;
    fetchProfile.mockResolvedValue(PROFILE);

    const { result } = renderHook(() => useProfile(), { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fetchProfile).not.toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);
    expect(result.current.fetchStatus).toBe("idle");
  });

  it("fetches the profile once the guest session exists", async () => {
    auth.session = null;
    fetchProfile.mockResolvedValue(PROFILE);
    const { result, rerender } = renderHook(() => useProfile(), { wrapper });

    auth.session = { user: { id: "guest-1" } };
    rerender();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchProfile).toHaveBeenCalledTimes(1);
    expect(result.current.data).toEqual(PROFILE);
  });
});

describe("useProfile retry", () => {
  it("tries once more and then fails when the caller asks for retry 1 (AC-6)", async () => {
    fetchProfile.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useProfile({ retry: 1 }), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(fetchProfile).toHaveBeenCalledTimes(2);
  });

  it("keeps the client default of 3 retries when no retry is given", async () => {
    fetchProfile.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useProfile(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(fetchProfile).toHaveBeenCalledTimes(4);
  });
});
