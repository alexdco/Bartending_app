// @vitest-environment jsdom
import { act, createElement } from "react";
// @ts-expect-error mobile ships react-dom 19.2.3 (matching its react) without @types/react-dom.
import * as reactDomClient from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Bartender Mode guard's redirect home. The profile query and the tab
// helpers are the mocked boundary.

const fake = vi.hoisted(() => ({
  profile: { isPending: false, isError: false, failureCount: 0, data: undefined as unknown },
  goToTab: vi.fn(),
  dismissToTab: vi.fn(),
}));

vi.mock("@/auth/use-preferences", () => ({
  useProfile: () => ({ ...fake.profile, refetch: vi.fn() }),
}));
vi.mock("@/navigation/go-to-tab", () => ({
  goToTab: fake.goToTab,
  dismissToTab: fake.dismissToTab,
}));

const { useBartenderModeGuardState } = await import("./use-bartender-mode-guard");

interface TestRoot {
  render(node: unknown): void;
  unmount(): void;
}
const { createRoot } = reactDomClient as { createRoot: (container: Element) => TestRoot };

let root: TestRoot | null = null;

function renderGuard(): void {
  function Probe() {
    useBartenderModeGuardState();
    return null;
  }
  root = createRoot(document.createElement("div"));
  act(() => root?.render(createElement(Probe)));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  fake.goToTab.mockReset();
  fake.dismissToTab.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe("useBartenderModeGuardState redirect", () => {
  it("dismisses to Home without asking canDismiss, so a link opened screen adds no second (tabs)", () => {
    fake.profile = {
      isPending: false,
      isError: false,
      failureCount: 0,
      data: { bartenderModeEnabled: false },
    };

    renderGuard();

    expect(fake.dismissToTab).toHaveBeenCalledWith("/");
    expect(fake.goToTab).not.toHaveBeenCalled();
  });

  it("stays put while the profile loads", () => {
    fake.profile = { isPending: true, isError: false, failureCount: 0, data: undefined };

    renderGuard();

    expect(fake.dismissToTab).not.toHaveBeenCalled();
  });

  it("stays put when Bartender Mode is on", () => {
    fake.profile = {
      isPending: false,
      isError: false,
      failureCount: 0,
      data: { bartenderModeEnabled: true },
    };

    renderGuard();

    expect(fake.dismissToTab).not.toHaveBeenCalled();
  });
});

// Spec 0038 AC-6: another screen (the header account badge) usually starts the
// shared profile fetch with the default 3 retries, so Service fails fast from
// the failure count rather than waiting about 7 seconds for isError.
describe("useBartenderModeGuardState fail fast", () => {
  let state: ReturnType<typeof useBartenderModeGuardState> | null = null;

  function renderWithRetry(retry?: number): void {
    function Probe() {
      state = useBartenderModeGuardState(retry === undefined ? {} : { retry });
      return null;
    }
    root = createRoot(document.createElement("div"));
    act(() => root?.render(createElement(Probe)));
  }

  it("reports an error once failures pass the caller's retry, while still retrying", () => {
    fake.profile = { isPending: true, isError: false, failureCount: 2, data: undefined };

    renderWithRetry(1);

    expect(state).toMatchObject({ isError: true, isPending: false, allowed: false });
  });

  it("keeps loading after the first failure, which is within the retry budget", () => {
    fake.profile = { isPending: true, isError: false, failureCount: 1, data: undefined };

    renderWithRetry(1);

    expect(state).toMatchObject({ isError: false, isPending: true, allowed: false });
  });

  it("waits for isError when the caller sets no retry", () => {
    fake.profile = { isPending: true, isError: false, failureCount: 3, data: undefined };

    renderWithRetry();

    expect(state).toMatchObject({ isError: false, isPending: true });
  });

  it("keeps the screen when a background refetch fails but the profile is cached", () => {
    fake.profile = {
      isPending: false,
      isError: true,
      failureCount: 2,
      data: { bartenderModeEnabled: true },
    };

    renderWithRetry(1);

    expect(state).toMatchObject({ isError: false, isPending: false, allowed: true });
  });

  it("reports an error when the first load fails with nothing cached", () => {
    fake.profile = { isPending: false, isError: true, failureCount: 2, data: undefined };

    renderWithRetry(1);

    expect(state).toMatchObject({ isError: true, allowed: false });
  });
});
