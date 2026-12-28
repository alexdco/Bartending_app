// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@bartendingapp/shared";
import en from "../../../../messages/en.json";

// The Service layout's profile gate (spec 0038 AC-6): never blank, a spinner
// while the profile loads, an error with Retry soon after a failure, and the
// redirect home for bartender mode off. The real useProfile and query cache
// run; the profile fetch, the session, and the router are the mocked boundary.

const fetchProfile = vi.fn<() => Promise<Profile>>();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchProfile: () => fetchProfile(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/auth/use-session", () => ({
  useSession: () => ({
    session: { user: { id: "guest-1" } },
    isLinked: false,
    isLoading: false,
    expired: false,
  }),
}));
const nav = vi.hoisted(() => ({ pathname: "/service", replace: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), back: vi.fn() }),
}));
const guestSession = vi.hoisted(() => ({ failed: false, retry: vi.fn() }));
vi.mock("@/starter-kit/use-guest-session-failure", () => ({
  useGuestSessionFailure: () => guestSession,
}));
vi.mock("@/mocktails/mocktails-hidden-area", () => ({
  MocktailsHiddenArea: ({ children }: { children: ReactNode }) => children,
}));

const { default: ServiceLayout } = await import("./layout");
const { profileQueryKey, useProfile } = await import("@/auth/use-preferences");

const profile = (bartenderModeEnabled: boolean): Profile => ({
  theme: "system",
  displayName: null,
  locale: "en",
  bartenderModeEnabled,
});

// The site nav's own observer: no retry option, so the client default (3).
function NavProbe() {
  useProfile();
  return null;
}

let queryClient: QueryClient;

// next-intl types `children` as required, which createElement only accepts
// inside the props object, and lint bans that (react/no-children-prop). Typed
// with optional children, the provider takes them as the third argument.
const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  children?: ReactNode;
}>;

const tree = (children: ReactNode) =>
  createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(IntlProvider, { locale: "en", messages: en }, children),
  );

const serviceLayout = () =>
  createElement(ServiceLayout, null, createElement("p", null, "Service content"));

beforeEach(() => {
  // The first retry runs at once and the next one waits a minute, so a query
  // is left pending after two failures: the moment the gate must already
  // show its error instead of waiting out the default retries.
  queryClient = new QueryClient({
    defaultOptions: {
      queries: { retryDelay: (failureCount) => (failureCount === 0 ? 0 : 60_000) },
    },
  });
  fetchProfile.mockReset();
  nav.pathname = "/service";
  nav.replace.mockReset();
  guestSession.failed = false;
  guestSession.retry.mockReset();
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe("Service layout profile gate", () => {
  it("shows a labelled spinner, not a blank page, while the profile loads", () => {
    fetchProfile.mockReturnValue(new Promise(() => {}));

    render(tree(serviceLayout()));

    expect(screen.getByRole("status", { name: en.service.loading })).toBeTruthy();
    expect(screen.queryByText("Service content")).toBeNull();
  });

  it("renders the page once bartender mode is on", async () => {
    fetchProfile.mockResolvedValue(profile(true));

    render(tree(serviceLayout()));

    expect(await screen.findByText("Service content")).toBeTruthy();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("sends a user with bartender mode off home and keeps the spinner meanwhile", async () => {
    fetchProfile.mockResolvedValue(profile(false));

    render(tree(serviceLayout()));

    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
    expect(screen.getByRole("status", { name: en.service.loading })).toBeTruthy();
    expect(screen.queryByText("Service content")).toBeNull();
  });

  it("shows the error and Retry after one retry, even when the nav started the fetch with the default retries (AC-6)", async () => {
    fetchProfile.mockRejectedValue(new Error("offline"));

    // The nav is already on screen and starts the shared fetch first, as in the app.
    const view = render(tree(createElement(NavProbe)));
    await vi.waitFor(() => expect(fetchProfile).toHaveBeenCalled());
    view.rerender(
      tree([
        createElement(NavProbe, { key: "nav" }),
        createElement("div", { key: "page" }, serviceLayout()),
      ]),
    );

    expect(await screen.findByText(en.service.loadFailed)).toBeTruthy();
    expect(screen.getByRole("button", { name: en.common.retry })).toBeTruthy();
    // Two attempts, then the error: the third (default) attempt is still waiting.
    expect(fetchProfile).toHaveBeenCalledTimes(2);
  });

  it("recovers on Retry once the profile loads", async () => {
    const user = userEvent.setup();
    fetchProfile.mockRejectedValue(new Error("offline"));
    render(tree(serviceLayout()));
    const retry = await screen.findByRole("button", { name: en.common.retry });

    fetchProfile.mockResolvedValue(profile(true));
    await user.click(retry);

    expect(await screen.findByText("Service content")).toBeTruthy();
    expect(screen.queryByText(en.service.loadFailed)).toBeNull();
  });

  it("shows the error and Retry, not an endless spinner, when no guest session can be created (AC-6)", async () => {
    const user = userEvent.setup();
    guestSession.failed = true;
    fetchProfile.mockReturnValue(new Promise(() => {}));

    render(tree(serviceLayout()));

    expect(screen.getByText(en.service.loadFailed)).toBeTruthy();
    expect(screen.queryByRole("status", { name: en.service.loading })).toBeNull();
    await user.click(screen.getByRole("button", { name: en.common.retry }));
    expect(guestSession.retry).toHaveBeenCalledTimes(1);
  });

  it("keeps the Service page when a background refetch fails but the profile is cached", async () => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    fetchProfile.mockResolvedValue(profile(true));
    render(tree(serviceLayout()));
    expect(await screen.findByText("Service content")).toBeTruthy();

    fetchProfile.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: profileQueryKey });
    });
    // TanStack notifies observers on a timer; let the gate render the new state.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(queryClient.getQueryState(profileQueryKey)?.status).toBe("error");
    expect(screen.getByText("Service content")).toBeTruthy();
    expect(screen.queryByText(en.service.loadFailed)).toBeNull();
  });

  it("lets the invite accept page through without waiting for the profile", () => {
    nav.pathname = "/service/invite";
    fetchProfile.mockReturnValue(new Promise(() => {}));

    render(tree(serviceLayout()));

    expect(screen.getByText("Service content")).toBeTruthy();
  });
});
