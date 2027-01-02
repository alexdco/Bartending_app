import { beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-4: recording a recently viewed recipe teaches the offline keep
// set the ID before any storage await, so killing the app right after opening
// a recipe still saves it.
const store = vi.hoisted(() => new Map<string, string>());
const storage = vi.hoisted(() => ({
  getItem: vi.fn(async (key: string) => store.get(key) ?? null),
  setItem: vi.fn(async (key: string, value: string) => {
    store.set(key, value);
  }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage }));

type Keep = typeof import("@/offline/keep-set");
type Recent = typeof import("./recently-viewed-storage");
let keepSet: Keep;
let recent: Recent;

beforeEach(async () => {
  store.clear();
  vi.resetModules();
  keepSet = await import("@/offline/keep-set");
  recent = await import("./recently-viewed-storage");
});

describe("recordRecentlyViewedRecipe (spec 0114 AC-4)", () => {
  it("adds the ID to the keep set before touching storage", async () => {
    keepSet.setKeepSetRecentIds(["a"]);
    keepSet.setKeepSetFavoriteIds([]);
    let seenAtRead: readonly string[] = [];
    storage.getItem.mockImplementationOnce(async (key: string) => {
      seenAtRead = keepSet.keepSetRecentIds();
      return store.get(key) ?? null;
    });

    await recent.recordRecentlyViewedRecipe("b");

    expect(seenAtRead).toEqual(["b", "a"]);
  });

  it("stores the updated list newest first and returns it", async () => {
    store.set("recentlyViewedRecipeIds", JSON.stringify(["a", "b"]));

    const updated = await recent.recordRecentlyViewedRecipe("b");

    expect(updated).toEqual(["b", "a"]);
    expect(JSON.parse(store.get("recentlyViewedRecipeIds") ?? "[]")).toEqual(["b", "a"]);
  });

  it("leaves the keep set matching what was stored", async () => {
    store.set("recentlyViewedRecipeIds", JSON.stringify(["x"]));

    await recent.recordRecentlyViewedRecipe("y");

    expect(keepSet.keepSetRecentIds()).toEqual(["y", "x"]);
  });

  it("still updates the keep set when the storage write fails", async () => {
    storage.setItem.mockRejectedValueOnce(new Error("quota"));

    const updated = await recent.recordRecentlyViewedRecipe("z");

    expect(updated).toEqual(["z"]);
    expect(keepSet.keepSetRecentIds()).toEqual(["z"]);
  });
});

describe("getRecentlyViewedRecipeIds", () => {
  it("reads an empty list from a corrupt entry", async () => {
    store.set("recentlyViewedRecipeIds", "{not json");

    await expect(recent.getRecentlyViewedRecipeIds()).resolves.toEqual([]);
  });

  it("drops anything that is not a string", async () => {
    store.set("recentlyViewedRecipeIds", JSON.stringify(["a", 3, null, "b"]));

    await expect(recent.getRecentlyViewedRecipeIds()).resolves.toEqual(["a", "b"]);
  });
});
