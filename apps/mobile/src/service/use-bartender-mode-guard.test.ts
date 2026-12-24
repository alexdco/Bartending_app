// @vitest-environment jsdom
import { act, createElement } from "react";
// @ts-expect-error mobile ships react-dom 19.2.3 (matching its react) without @types/react-dom.
import * as reactDomClient from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The Bartender Mode guard's redirect home. The profile query and the tab
// helpers are the mocked boundary.

const fake = vi.hoisted(() => ({
  profile: { isPending: false, isError: false, data: undefined as unknown },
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
    fake.profile = { isPending: false, isError: false, data: { bartenderModeEnabled: false } };

    renderGuard();

    expect(fake.dismissToTab).toHaveBeenCalledWith("/");
    expect(fake.goToTab).not.toHaveBeenCalled();
  });

  it("stays put while the profile loads", () => {
    fake.profile = { isPending: true, isError: false, data: undefined };

    renderGuard();

    expect(fake.dismissToTab).not.toHaveBeenCalled();
  });

  it("stays put when Bartender Mode is on", () => {
    fake.profile = { isPending: false, isError: false, data: { bartenderModeEnabled: true } };

    renderGuard();

    expect(fake.dismissToTab).not.toHaveBeenCalled();
  });
});
