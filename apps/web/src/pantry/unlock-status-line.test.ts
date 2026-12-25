import { describe, expect, it, vi } from "vitest";

// Spec 0093 AC-3: a Show again for the ingredient the status line names
// clears the line (one restore, one event); anything else leaves it alone.

vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
// The line's strings are not under test; this keeps next/navigation out.
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/mocktails/use-mocktails-query", () => ({
  useMocktailsQuery: () => ({ mocktailsOnly: false, ready: true }),
}));

const { clearIfHidden } = await import("./unlock-status-line");
type UnlockStatus = Parameters<ReturnType<typeof clearIfHidden>>[0];

const hidden: UnlockStatus = {
  kind: "hidden",
  ingredientId: "i-campari",
  name: "Campari",
  unlockCount: 3,
  undoError: false,
};

describe("clearIfHidden", () => {
  it("clears the line when it names the restored ingredient", () => {
    expect(clearIfHidden("i-campari")(hidden)).toBeNull();
  });

  it("keeps the line when another ingredient is restored", () => {
    expect(clearIfHidden("i-aperol")(hidden)).toBe(hidden);
  });

  it("keeps an 'Unlocked N drinks' line", () => {
    const unlocked: UnlockStatus = { kind: "unlocked", count: 2 };

    expect(clearIfHidden("i-campari")(unlocked)).toBe(unlocked);
  });

  it("returns null when there is no line", () => {
    expect(clearIfHidden("i-campari")(null)).toBeNull();
  });
});
