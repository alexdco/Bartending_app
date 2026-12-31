// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuidedRecipeInput, RecipeIngredientDetail } from "@bartendingapp/shared";
import en from "../../messages/en.json";
import type { RecipeMeasuresProps } from "./recipe-measures";

// Spec 0021 on the recipe page: the unit toggle lives in RecipeMeasures'
// state, starts on oz every mount (AC-4), and a click updates every
// convertible line (AC-1). The real IngredientList and shared rules run.
// Mocked: the pantry, shopping list, offline, and analytics boundary, plus
// the sibling panels this test is not about (batch panel, guided mode
// button, recipe version links), which have suites of their own.

vi.mock("@/pantry/use-pantry", () => ({
  usePantry: () => ({ data: [], isError: false }),
}));
vi.mock("@/pantry/use-pantry-mutations", () => ({
  useAddPantryItem: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/shopping-list/use-shopping-list", () => ({
  useShoppingList: () => ({ data: [] }),
}));
vi.mock("@/shopping-list/use-shopping-list-mutations", () => ({
  useAddShoppingListItem: () => ({ mutate: vi.fn(), isError: false }),
}));
vi.mock("@/offline/use-is-offline", () => ({
  useOfflineLock: () => ({ locked: false, label: undefined }),
}));
vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));
// Only the version provider (never mounted here) routes; its context has no provider.
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
vi.mock("@/recipe-versions/use-recipe-versions", () => ({ useRecipeVersions: () => ({}) }));
vi.mock("@/recipes/batch-panel", () => ({ BatchPanel: () => null }));
vi.mock("@/guided-mode/make-it-button", () => ({ MakeItButton: () => null }));
vi.mock("@/recipe-versions/version-switcher", () => ({ VersionSwitcher: () => null }));
vi.mock("@/recipe-versions/version-header", () => ({
  MakeMyVersionLink: () => null,
  RemovedLines: () => null,
  SaveAsVersionLink: () => null,
  VersionHeader: () => null,
}));

const { RecipeMeasures } = await import("./recipe-measures");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  timeZone: string;
  children?: ReactNode;
}>;

function line(
  ingredientId: string,
  name: string,
  sortOrder: number,
  amount: Pick<RecipeIngredientDetail, "measure" | "amountValue" | "amountUnit">,
): RecipeIngredientDetail {
  return {
    ingredientId,
    name,
    sortOrder,
    amountMaxValue: null,
    category: "other",
    isStaple: true,
    allergens: [],
    swapsReviewed: false,
    swaps: [],
    naSwaps: [],
    abv: null,
    volumeRole: "liquid",
    noMeasureReviewed: false,
    ...amount,
  };
}

const ingredients = [
  line("rum", "Rum", 1, { measure: "1 1/2 oz", amountValue: 1.5, amountUnit: "oz" }),
  line("lime", "Lime Juice", 2, { measure: "30 ml", amountValue: 30, amountUnit: "ml" }),
  line("bitters", "Bitters", 3, { measure: "2 Dashes", amountValue: 2, amountUnit: "dash" }),
];

const props = (recipeId: string): RecipeMeasuresProps => ({
  recipeId,
  recipeName: "Daiquiri",
  slugPath: "daiquiri",
  method: null,
  ingredients,
  ingredientsHeading: "Ingredients",
  instructions: null,
  alcoholFree: false,
  guidedRecipe: {} as GuidedRecipeInput,
});

// The page renders RecipeMeasures keyed by recipe id, so a new recipe is a new mount.
const page = (recipeId: string) =>
  createElement(
    IntlProvider,
    { locale: "en", messages: en, timeZone: "UTC" },
    createElement(RecipeMeasures, { key: recipeId, ...props(recipeId) }),
  );

const pressedUnit = () =>
  ["oz", "ml", "cl"].find(
    (name) => screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true",
  );
const lineText = (name: string) =>
  screen.getAllByRole("listitem").find((item) => item.textContent?.includes(name))?.textContent;

afterEach(() => {
  cleanup();
});

describe("RecipeMeasures unit toggle (spec 0021)", () => {
  it("starts on oz on first load (covers: AC-4)", () => {
    render(page("daiquiri"));

    expect(pressedUnit()).toBe("oz");
    expect(lineText("Rum")).toContain("1 1/2 oz Rum");
  });

  it("updates every convertible line when ml is picked (covers: AC-1, AC-2)", async () => {
    const user = userEvent.setup();
    render(page("daiquiri"));

    await user.click(screen.getByRole("button", { name: "ml" }));

    expect(pressedUnit()).toBe("ml");
    expect(lineText("Rum")).toContain("44.4 ml Rum");
    expect(lineText("Lime Juice")).toContain("30 ml Lime Juice");
    expect(lineText("Bitters")).toContain("2 Dashes Bitters");
  });

  it("returns to the original oz text after a round trip (covers: AC-2)", async () => {
    const user = userEvent.setup();
    render(page("daiquiri"));

    await user.click(screen.getByRole("button", { name: "cl" }));
    expect(lineText("Rum")).toContain("4.4 cl Rum");
    await user.click(screen.getByRole("button", { name: "oz" }));

    expect(lineText("Rum")).toContain("1 1/2 oz Rum");
    expect(lineText("Lime Juice")).toContain("1 oz Lime Juice");
  });

  it("starts on oz again on another recipe, never remembering a pick (covers: AC-4)", async () => {
    const user = userEvent.setup();
    const { rerender } = render(page("daiquiri"));
    await user.click(screen.getByRole("button", { name: "cl" }));
    expect(pressedUnit()).toBe("cl");

    rerender(page("mojito"));

    expect(pressedUnit()).toBe("oz");
  });

  it("starts on oz again on a fresh visit after a pick (covers: AC-4)", async () => {
    const user = userEvent.setup();
    const first = render(page("daiquiri"));
    await user.click(screen.getByRole("button", { name: "ml" }));
    first.unmount();

    render(page("daiquiri"));

    expect(pressedUnit()).toBe("oz");
  });
});
