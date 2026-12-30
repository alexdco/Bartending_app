// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PickedHomeSwap, RecipeIngredientDetail } from "@bartendingapp/shared";
import en from "../../messages/en.json";
import { HomeSwapBlock, type HomeSwapBlockProps } from "./home-swaps";

// Spec 0111: one line's swap block, the open list (AC-2, AC-4) and the
// closed "Swaps (N)" toggle (AC-5), as the reader sees and hears them.

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  timeZone: string;
  children?: ReactNode;
}>;

const simpleSyrup: RecipeIngredientDetail = {
  ingredientId: "simple-syrup",
  name: "Simple Syrup",
  measure: "1 oz",
  sortOrder: 2,
  amountValue: 1,
  amountMaxValue: null,
  amountUnit: "oz",
  category: "other",
  isStaple: false,
  allergens: [],
  swapsReviewed: false,
  swaps: [],
  naSwaps: [],
  abv: null,
  volumeRole: "liquid",
  noMeasureReviewed: false,
};

function picked(id: string, name: string, overrides: Partial<PickedHomeSwap> = {}): PickedHomeSwap {
  return {
    substituteIngredientId: id,
    name,
    note: null,
    ratio: 1,
    addedAllergens: [],
    allergensUnknown: false,
    alreadyInDrink: false,
    owned: false,
    ...overrides,
  };
}

const sugar = picked("sugar-syrup", "Sugar Syrup", { owned: true });
const agave = picked("agave-syrup", "Agave Syrup", {
  ratio: 0.67,
  note: "Sweeter than simple syrup, so use less",
});
const orgeat = picked("orgeat-syrup", "Orgeat Syrup", { addedAllergens: ["tree_nuts"] });

function renderBlock(overrides: Partial<HomeSwapBlockProps> = {}) {
  return render(
    createElement(
      IntlProvider,
      { locale: "en", messages: en, timeZone: "UTC" },
      createElement(HomeSwapBlock, {
        line: simpleSyrup,
        picked: [sugar, agave],
        unit: "oz",
        display: "open",
        ...overrides,
      }),
    ),
  );
}

afterEach(cleanup);

describe("HomeSwapBlock, open (AC-2, AC-4)", () => {
  it("lists every swap in order under the heading, named for the line", () => {
    renderBlock();
    expect(screen.getByText("You could use instead")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Swaps for Simple Syrup" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Sugar Syrup");
    expect(items[1]?.textContent).toContain("Agave Syrup");
  });

  it("shows each swap's adjusted amount and its note", () => {
    renderBlock();
    expect(screen.getByText("1 oz · Sugar Syrup")).toBeTruthy();
    expect(screen.getByText("5/8 oz · Agave Syrup")).toBeTruthy();
    expect(screen.getByText("Sweeter than simple syrup, so use less")).toBeTruthy();
  });

  it("follows the unit toggle", () => {
    renderBlock({ unit: "ml" });
    expect(screen.getByText("29.6 ml · Sugar Syrup")).toBeTruthy();
    expect(screen.getByText("19.8 ml · Agave Syrup")).toBeTruthy();
  });

  it("marks only owned swaps as in your pantry", () => {
    renderBlock();
    const [first, second] = within(
      screen.getByRole("list", { name: "Swaps for Simple Syrup" }),
    ).getAllByRole("listitem");
    expect(first?.textContent).toContain("In your pantry");
    expect(second?.textContent).not.toContain("In your pantry");
  });

  it("tags a swap already in the drink, an added allergen, and unreviewed allergens", () => {
    renderBlock({
      picked: [
        picked("lemon-juice", "Lemon Juice", { alreadyInDrink: true }),
        orgeat,
        picked("falernum", "Falernum", { allergensUnknown: true }),
      ],
    });
    expect(screen.getByText("Already in this drink")).toBeTruthy();
    expect(screen.getByText("Adds allergens: Tree nuts")).toBeTruthy();
    expect(screen.getByText("Check allergens")).toBeTruthy();
  });

  it("shows no toggle and never calls onOpened", () => {
    const onOpened = vi.fn();
    renderBlock({ onOpened });
    expect(screen.queryByRole("button")).toBeNull();
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("is hidden when printing (AC-7)", () => {
    const { container } = renderBlock();
    expect(container.firstElementChild?.className).toContain("print:hidden");
  });
});

describe("HomeSwapBlock, collapsed (AC-5)", () => {
  it("starts closed, with a toggle named by its visible text and the line", () => {
    renderBlock({ display: "collapsed" });
    const toggle = screen.getByRole("button", { name: "Swaps (2), Simple Syrup" });
    expect(toggle.textContent).toBe("Swaps (2)");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.hasAttribute("aria-controls")).toBe(false);
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("opens the list on click and points aria-controls at it", async () => {
    const user = userEvent.setup();
    renderBlock({ display: "collapsed" });
    const toggle = screen.getByRole("button", { name: "Swaps (2), Simple Syrup" });
    await user.click(toggle);
    const list = screen.getByRole("list", { name: "Swaps for Simple Syrup" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(list.parentElement?.id);
  });

  it("opens and closes with the keyboard", async () => {
    const user = userEvent.setup();
    renderBlock({ display: "collapsed" });
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("button"));
    await user.keyboard("{Enter}");
    expect(screen.getByRole("list")).toBeTruthy();
    await user.keyboard("{Enter}");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("calls onOpened on each open and never on close (the list dedupes)", async () => {
    const user = userEvent.setup();
    const onOpened = vi.fn();
    renderBlock({ display: "collapsed", onOpened });
    const toggle = screen.getByRole("button");
    await user.click(toggle);
    await user.click(toggle);
    expect(onOpened).toHaveBeenCalledTimes(1);
    await user.click(toggle);
    expect(onOpened).toHaveBeenCalledTimes(2);
  });

  it("shows no owned marks when nothing is owned (a failed pantry)", async () => {
    const user = userEvent.setup();
    renderBlock({ display: "collapsed", picked: [{ ...sugar, owned: false }, agave] });
    await user.click(screen.getByRole("button"));
    expect(screen.queryByText("In your pantry")).toBeNull();
  });
});
