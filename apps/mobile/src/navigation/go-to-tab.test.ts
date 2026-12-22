import { beforeEach, describe, expect, it, vi } from "vitest";

import { dismissToTab, goToTab, tabMethod } from "./go-to-tab";

// vi.hoisted and vi.mock run before the imports above.
const router = vi.hoisted(() => ({
  canDismiss: vi.fn<() => boolean>(),
  dismissTo: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("expo-router", () => ({ router }));

const popular = { pathname: "/popular", params: { region: "latin-america" } } as const;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("tabMethod (spec 0102 AC-9, AC-12)", () => {
  it("dismisses when a stack screen sits above the tabs", () => {
    expect(tabMethod(true)).toBe("dismissTo");
  });

  it("navigates when a tab is showing", () => {
    expect(tabMethod(false)).toBe("navigate");
  });
});

describe("goToTab", () => {
  it.each(["/pantry", popular] as const)("from a stack screen, dismisses to %o", (href) => {
    router.canDismiss.mockReturnValue(true);
    goToTab(href);
    expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(href);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it.each(["/pantry", popular] as const)("from a tab, navigates to %o", (href) => {
    router.canDismiss.mockReturnValue(false);
    goToTab(href);
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(href);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});

describe("dismissToTab", () => {
  it.each(["/", popular] as const)("always dismisses to %o", (href) => {
    router.canDismiss.mockReturnValue(false);
    dismissToTab(href);
    expect(router.dismissTo).toHaveBeenCalledExactlyOnceWith(href);
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
