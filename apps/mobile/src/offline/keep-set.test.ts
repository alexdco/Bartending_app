import { RECENTLY_VIEWED_CAP } from "@bartendingapp/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-4: the keep set snapshot the persist filter reads. Module
// state, so each test loads a fresh copy.
type KeepSet = typeof import("./keep-set");
let keepSet: KeepSet;

beforeEach(async () => {
  vi.resetModules();
  keepSet = await import("./keep-set");
});

describe("currentKeepSet (spec 0114 AC-4)", () => {
  it("is null until both halves have loaded, so nothing is pruned early", () => {
    expect(keepSet.currentKeepSet()).toBeNull();
    keepSet.setKeepSetRecentIds(["a"]);
    expect(keepSet.currentKeepSet()).toBeNull();
  });

  it("is null while only the favorites half has loaded", () => {
    keepSet.setKeepSetFavoriteIds(["f"]);
    expect(keepSet.currentKeepSet()).toBeNull();
  });

  it("holds recently viewed and favorite IDs once both have loaded", () => {
    keepSet.setKeepSetRecentIds(["a", "b"]);
    keepSet.setKeepSetFavoriteIds(["b", "f"]);
    expect([...(keepSet.currentKeepSet() ?? [])].sort()).toEqual(["a", "b", "f"]);
  });

  it("goes back to null when the owner is cleared (favorites set to null)", () => {
    keepSet.setKeepSetRecentIds(["a"]);
    keepSet.setKeepSetFavoriteIds([]);
    expect(keepSet.currentKeepSet()).not.toBeNull();
    keepSet.setKeepSetFavoriteIds(null);
    expect(keepSet.currentKeepSet()).toBeNull();
  });
});

describe("addKeepSetRecentId (spec 0114 AC-4)", () => {
  it("puts the opened recipe first, without a duplicate", () => {
    keepSet.setKeepSetRecentIds(["a", "b"]);
    keepSet.addKeepSetRecentId("b");
    expect(keepSet.keepSetRecentIds()).toEqual(["b", "a"]);
  });

  it("caps the recent half at the recently viewed limit", () => {
    const full = Array.from({ length: RECENTLY_VIEWED_CAP }, (_, index) => `r${index}`);
    keepSet.setKeepSetRecentIds(full);
    keepSet.addKeepSetRecentId("new");
    expect(keepSet.keepSetRecentIds()).toHaveLength(RECENTLY_VIEWED_CAP);
    expect(keepSet.keepSetRecentIds()[0]).toBe("new");
    expect(keepSet.keepSetRecentIds()).not.toContain(`r${RECENTLY_VIEWED_CAP - 1}`);
  });

  it("does nothing before the startup load, which keeps the snapshot unloaded", () => {
    keepSet.addKeepSetRecentId("a");
    expect(keepSet.keepSetRecentIds()).toEqual([]);
    expect(keepSet.currentKeepSet()).toBeNull();
  });
});

describe("readers before load", () => {
  it("return empty lists instead of null", () => {
    expect(keepSet.keepSetRecentIds()).toEqual([]);
    expect(keepSet.keepSetFavoriteIds()).toEqual([]);
  });
});
