// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeSearchResult } from "@bartendingapp/shared";
import en from "../../messages/en.json";

// Spec 0112: the web Reorder list. The Reorder hooks are the mocked boundary
// (their own tests cover saving and the cache), so these tests check what
// the owner sees and hears, and the analytics call on Done.

const hooks = vi.hoisted(() => ({
  order: {} as {
    data: RecipeSearchResult[] | undefined;
    error: Error | null;
    isPending: boolean;
    refetch: ReturnType<typeof vi.fn>;
  },
  reorder: {} as {
    move: ReturnType<typeof vi.fn>;
    isSaving: boolean;
    failedDrink: string | null;
    savedMoves: { drag: number; buttons: number };
    writeOrderToCardView: ReturnType<typeof vi.fn>;
  },
  track: vi.fn(),
}));
vi.mock("./use-collection-reorder", () => ({
  useCollectionOrder: () => hooks.order,
  useCollectionReorder: () => hooks.reorder,
}));
vi.mock("@/analytics/posthog-client", () => ({ track: hooks.track }));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => createElement("img", { src, alt }),
}));

const { CollectionReorderList } = await import("./collection-reorder-list");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  children?: ReactNode;
}>;

const drink = (id: string, name: string, imageUrl: string | null = null) =>
  ({ id, name, imageUrl }) as unknown as RecipeSearchResult;
const MULE = drink("a", "Mint Mule", "https://www.thecocktaildb.com/images/mule.jpg");
const ORANGEADE = drink("b", "Orangeade");
const RAMBLE = drink("c", "The Ramble");

const renderList = (onDone = vi.fn()) => {
  render(
    createElement(
      IntlProvider,
      { locale: "en", messages: en },
      createElement(CollectionReorderList, { id: "c1", onDone }),
    ),
  );
  return { onDone };
};

const rows = () => within(screen.getByRole("list")).getAllByRole("listitem");

beforeEach(() => {
  hooks.order = {
    data: [MULE, ORANGEADE, RAMBLE],
    error: null,
    isPending: false,
    refetch: vi.fn(),
  };
  hooks.reorder = {
    move: vi.fn((recipeId: string, toIndex: number) => {
      const current = hooks.order.data ?? [];
      const from = current.findIndex((r) => r.id === recipeId);
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(toIndex, 0, moved!);
      return next;
    }),
    isSaving: false,
    failedDrink: null,
    savedMoves: { drag: 0, buttons: 0 },
    writeOrderToCardView: vi.fn(),
  };
  hooks.track.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("CollectionReorderList rows", () => {
  // covers: AC-3
  it("shows one compact row per drink with its name and thumbnail, and no links", () => {
    renderList();

    expect(rows()).toHaveLength(3);
    expect(within(rows()[0]!).getByText("Mint Mule")).toBeTruthy();
    expect(screen.getByRole("list").querySelectorAll("a")).toHaveLength(0);
  });

  // covers: AC-3 (placeholder glass when a drink has no image)
  it("shows the placeholder glass for a drink with no image", () => {
    renderList();

    const img = rows()[1]!.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/recipe-placeholder.svg");
  });

  // covers: AC-12
  it("labels the drag handle and the Move buttons with the drink name", () => {
    renderList();

    expect(screen.getByRole("button", { name: "Reorder Orangeade" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move Orangeade up" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move Orangeade down" })).toBeTruthy();
  });

  // covers: AC-12 (dnd-kit would say "sortable" in English in every locale)
  it("gives the drag handle a translated role description", () => {
    renderList();

    expect(
      screen
        .getByRole("button", { name: "Reorder Mint Mule" })
        .getAttribute("aria-roledescription"),
    ).toBe(en.saved.reorderRoleDescription);
  });

  // covers: AC-5
  it("disables Move up on the first row and Move down on the last row", () => {
    renderList();

    expect(screen.getByRole("button", { name: "Move Mint Mule up" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "Move The Ramble down" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByRole("button", { name: "Move Mint Mule down" })).toHaveProperty(
      "disabled",
      false,
    );
  });
});

describe("CollectionReorderList Move buttons", () => {
  // covers: AC-5
  it("moves a drink down one place as a buttons move", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: "Move Mint Mule down" }));

    expect(hooks.reorder.move).toHaveBeenCalledWith("a", 1, "buttons");
  });

  // covers: AC-4 (a moved row never waits for the cache to show its new place)
  it("shows the new order from the move itself, before the cache data changes", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: "Move Mint Mule down" }));

    expect(rows().map((row) => row.textContent)).toEqual([
      expect.stringContaining("Orangeade"),
      expect.stringContaining("Mint Mule"),
      expect.stringContaining("The Ramble"),
    ]);
  });

  // covers: AC-5
  it("moves a drink up one place as a buttons move", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: "Move The Ramble up" }));

    expect(hooks.reorder.move).toHaveBeenCalledWith("c", 1, "buttons");
  });

  // covers: AC-5 (after every move screen readers hear the new position)
  it("announces the new position of visible drinks after a button move", async () => {
    const user = userEvent.setup();
    const { container } = render(
      createElement(
        IntlProvider,
        { locale: "en", messages: en },
        createElement(CollectionReorderList, { id: "c1", onDone: vi.fn() }),
      ),
    );

    await user.click(screen.getAllByRole("button", { name: "Move Mint Mule down" })[0]!);

    expect(container.querySelector('p[aria-live="polite"]')?.textContent).toBe(
      "Moved Mint Mule to position 2 of 3",
    );
  });

  it("announces nothing when the move did not happen", async () => {
    hooks.reorder.move.mockReturnValue(null);
    const user = userEvent.setup();
    const { container } = render(
      createElement(
        IntlProvider,
        { locale: "en", messages: en },
        createElement(CollectionReorderList, { id: "c1", onDone: vi.fn() }),
      ),
    );

    await user.click(screen.getAllByRole("button", { name: "Move Mint Mule down" })[0]!);

    expect(container.querySelector('p[aria-live="polite"]')?.textContent).toBe("");
  });
});

describe("CollectionReorderList keyboard drag announcements", () => {
  // covers: AC-5, AC-12 (regression: dnd-kit reports the row over its own
  // spot in the same batch as the pick up, which used to wipe "Picked up")
  it("keeps the Picked up announcement after a keyboard pick up", async () => {
    const user = userEvent.setup();
    renderList();

    screen.getByRole("button", { name: "Reorder Mint Mule" }).focus();
    await user.keyboard(" ");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    const region = document.querySelector('[id^="DndLiveRegion"]');
    expect(region?.textContent).toBe("Picked up Mint Mule, position 1 of 3");
  });

  // covers: AC-5 (Escape cancels and says where the drink is)
  it("announces a cancelled keyboard drag and saves nothing", async () => {
    const user = userEvent.setup();
    renderList();

    screen.getByRole("button", { name: "Reorder Orangeade" }).focus();
    await user.keyboard(" ");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    await user.keyboard("{Escape}");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    const region = document.querySelector('[id^="DndLiveRegion"]');
    expect(region?.textContent).toBe("Move cancelled, Orangeade is back at position 2");
    expect(hooks.reorder.move).not.toHaveBeenCalled();
  });

  // covers: AC-5 (a drop on its own spot is not a cancel)
  it("announces a keyboard drop where the drink started as dropped in place", async () => {
    const user = userEvent.setup();
    renderList();

    // jsdom rows have no size, so the drop lands on the first row: pick that one.
    screen.getByRole("button", { name: "Reorder Mint Mule" }).focus();
    await user.keyboard(" ");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    await user.keyboard(" ");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    const region = document.querySelector('[id^="DndLiveRegion"]');
    expect(region?.textContent).toBe("Dropped Mint Mule where it was, position 1");
    expect(hooks.reorder.move).not.toHaveBeenCalled();
  });

  // covers: AC-12
  it("gives the handle translated keyboard instructions", () => {
    renderList();

    const handle = screen.getByRole("button", { name: "Reorder Mint Mule" });
    const describedBy = handle.getAttribute("aria-describedby");
    expect(describedBy && document.getElementById(describedBy)?.textContent).toBe(
      en.saved.dragInstructions,
    );
  });
});

describe("CollectionReorderList states", () => {
  // covers: AC-3
  it("shows the loading spinner while the list loads", () => {
    hooks.order = { ...hooks.order, data: undefined, isPending: true };

    renderList();

    expect(screen.getByRole("status", { name: en.saved.loading })).toBeTruthy();
  });

  // covers: AC-3
  it("shows Couldn't load with a Retry that reloads the list", async () => {
    hooks.order = { ...hooks.order, data: undefined, error: new Error("boom") };
    const user = userEvent.setup();

    renderList();
    await user.click(screen.getByRole("button", { name: en.common.retry }));

    expect(screen.getByText(en.saved.collectionLoadError)).toBeTruthy();
    expect(hooks.order.refetch).toHaveBeenCalledTimes(1);
  });

  // covers: AC-6
  it("shows which drink failed to move as an alert", () => {
    hooks.reorder = { ...hooks.reorder, failedDrink: "Orangeade" };

    renderList();

    expect(screen.getByRole("alert").textContent).toBe("Couldn't move Orangeade, try again");
  });

  // covers: AC-3
  it("disables Done and shows Saving while a move is saving", () => {
    hooks.reorder = { ...hooks.reorder, isSaving: true };

    renderList();

    const done = screen.getByRole("button", { name: en.saved.savingOrder });
    expect(done).toHaveProperty("disabled", true);
    expect(done.querySelector(".animate-spin")).not.toBeNull();
  });
});

describe("CollectionReorderList Done", () => {
  // Keyboard users: the Reorder button that opened the mode is gone.
  it("moves focus to Done when Reorder mode opens", () => {
    renderList();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: en.saved.done }));
  });

  // covers: AC-3
  it("writes the order to the card view and leaves Reorder mode", async () => {
    const user = userEvent.setup();
    const { onDone } = renderList();

    await user.click(screen.getByRole("button", { name: en.saved.done }));

    expect(hooks.reorder.writeOrderToCardView).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  // covers: AC-11
  it("sends collection_reordered with the move count and a mixed method", async () => {
    hooks.reorder = { ...hooks.reorder, savedMoves: { drag: 2, buttons: 1 } };
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: en.saved.done }));

    expect(hooks.track).toHaveBeenCalledWith("collection_reordered", {
      move_count: 3,
      method: "mixed",
    });
  });

  // covers: AC-11
  it("sends nothing when no move was saved", async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByRole("button", { name: en.saved.done }));

    expect(hooks.track).not.toHaveBeenCalled();
  });
});
