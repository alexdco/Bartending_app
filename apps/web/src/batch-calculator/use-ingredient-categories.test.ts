// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IngredientCategoryMap } from "@bartendingapp/shared";

// covers: spec 0113 AC-8 on web. Linked rows get their category from
// `ingredients.category` by id; a new pick never flickers the other rows back
// to uncategorized; an error leaves rows uncategorized. The Supabase read is
// the mocked boundary; the query cache is real.

const fetchIngredientCategories = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  fetchIngredientCategories: (...args: unknown[]) => fetchIngredientCategories(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));

const { useIngredientCategories } = await import("./use-ingredient-categories");

const renderCategories = (initialIds: readonly string[]) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return renderHook(({ ids }: { ids: readonly string[] }) => useIngredientCategories(ids), {
    wrapper,
    initialProps: { ids: initialIds },
  });
};

beforeEach(() => {
  fetchIngredientCategories.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("useIngredientCategories (spec 0113 AC-8)", () => {
  it("never calls the database when no row is linked", () => {
    const { result } = renderCategories([]);

    expect(result.current.size).toBe(0);
    expect(fetchIngredientCategories).not.toHaveBeenCalled();
  });

  it("reads each linked id once, sorted, from the Supabase client", async () => {
    fetchIngredientCategories.mockResolvedValue(
      new Map([
        ["gin", "spirit"],
        ["lime", "citrus"],
      ]) satisfies IngredientCategoryMap,
    );

    const { result } = renderCategories(["lime", "gin", "lime"]);

    await waitFor(() => expect(result.current.get("gin")).toBe("spirit"));
    expect(result.current.get("lime")).toBe("citrus");
    expect(fetchIngredientCategories).toHaveBeenCalledTimes(1);
    expect(fetchIngredientCategories).toHaveBeenCalledWith({ tag: "web-client" }, ["gin", "lime"]);
  });

  it("reuses the cached read when the same ids come back in another order", async () => {
    fetchIngredientCategories.mockResolvedValue(new Map([["gin", "spirit"]]));
    const { result, rerender } = renderCategories(["gin", "lime"]);
    await waitFor(() => expect(result.current.get("gin")).toBe("spirit"));

    rerender({ ids: ["lime", "gin"] });

    expect(fetchIngredientCategories).toHaveBeenCalledTimes(1);
    expect(result.current.get("gin")).toBe("spirit");
  });

  it("keeps the previous categories while a newly picked ingredient loads, so rows don't flicker", async () => {
    fetchIngredientCategories.mockResolvedValueOnce(new Map([["gin", "spirit"]]));
    const { result, rerender } = renderCategories(["gin"]);
    await waitFor(() => expect(result.current.get("gin")).toBe("spirit"));

    let resolveNext: (map: IngredientCategoryMap) => void = () => {};
    fetchIngredientCategories.mockReturnValueOnce(
      new Promise<IngredientCategoryMap>((resolve) => {
        resolveNext = resolve;
      }),
    );
    rerender({ ids: ["gin", "lime"] });

    expect(result.current.get("gin")).toBe("spirit");

    await act(async () => {
      resolveNext(
        new Map([
          ["gin", "spirit"],
          ["lime", "citrus"],
        ]),
      );
    });
    await waitFor(() => expect(result.current.get("lime")).toBe("citrus"));
  });

  it("drops back to no categories when the last linked row goes", async () => {
    fetchIngredientCategories.mockResolvedValue(new Map([["gin", "spirit"]]));
    const { result, rerender } = renderCategories(["gin"]);
    await waitFor(() => expect(result.current.get("gin")).toBe("spirit"));

    rerender({ ids: [] });

    expect(result.current.size).toBe(0);
  });

  it("leaves every row without a category when the read fails", async () => {
    fetchIngredientCategories.mockRejectedValue(new Error("offline"));

    const { result } = renderCategories(["gin"]);

    await waitFor(() => expect(fetchIngredientCategories).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current.size).toBe(0);
  });
});
