import { describe, expect, it } from "vitest";
import {
  favoritesPagesToCover,
  idsMissingDetail,
  inBatches,
  isPrefetchDue,
  PREFETCH_INTERVAL_MS,
  prefetchedFavoriteIds,
  prefetchStampKey,
} from "./offline-prefetch";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

describe("isPrefetchDue (AC-12)", () => {
  it("is due with no stamp or an unreadable one", () => {
    expect(isPrefetchDue(null, NOW)).toBe(true);
    expect(isPrefetchDue("not a date", NOW)).toBe(true);
  });

  it("waits 24 hours after the last run", () => {
    expect(isPrefetchDue(new Date(NOW - PREFETCH_INTERVAL_MS + 1).toISOString(), NOW)).toBe(false);
    expect(isPrefetchDue(new Date(NOW - PREFETCH_INTERVAL_MS).toISOString(), NOW)).toBe(true);
  });

  it("is due when the stamp is in the future", () => {
    expect(isPrefetchDue(new Date(NOW + 60_000).toISOString(), NOW)).toBe(true);
  });
});

describe("prefetch selection (AC-12)", () => {
  it("keys the stamp per user", () => {
    expect(prefetchStampKey("u1")).toBe("offlinePrefetchAt:u1");
  });

  it("takes the 50 most recent favorites", () => {
    const ids = Array.from({ length: 70 }, (_, index) => `id-${index}`);
    expect(prefetchedFavoriteIds(ids)).toEqual(ids.slice(0, 50));
  });

  it("loads enough pages to cover the favorites, never fewer than already loaded", () => {
    expect(favoritesPagesToCover(50, 20, 0)).toBe(3);
    expect(favoritesPagesToCover(3, 20, 0)).toBe(1);
    expect(favoritesPagesToCover(50, 20, 5)).toBe(5);
  });

  it("fetches only details not already saved", () => {
    const saved = new Set(["a"]);
    expect(idsMissingDetail(["a", "b", "c"], (id) => saved.has(id))).toEqual(["b", "c"]);
  });
});

describe("inBatches", () => {
  it("never runs more than the batch size at once", async () => {
    let running = 0;
    let peak = 0;
    await inBatches([1, 2, 3, 4, 5], 2, async () => {
      running += 1;
      peak = Math.max(peak, running);
      await Promise.resolve();
      running -= 1;
    });
    expect(peak).toBe(2);
  });

  it("rejects on the first failure", async () => {
    await expect(
      inBatches([1, 2], 2, async (item) => {
        if (item === 2) throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
  });
});
