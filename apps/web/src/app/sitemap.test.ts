import { afterEach, describe, expect, it, vi } from "vitest";
import { LAUNCHED_LOCALES } from "@bartendingapp/shared";

// The sitemap's creator entries (spec 0110 AC-14). The reads are the mocked
// boundary; every other section comes back empty so only creators count.

const fetchLiveCreatorPages = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  listAllRecipesForSitemap: async () => [],
  listPopularRegions: async () => [],
  listPublishedLearnArticlesForSitemap: async () => [],
  fetchSeasonalCollections: async () => [],
  fetchLiveCreatorPages: (...args: unknown[]) => fetchLiveCreatorPages(...args),
}));
vi.mock("@/lib/supabase-public", () => ({ supabasePublic: {} }));

const { default: sitemap, revalidate } = await import("./sitemap");

const creatorEntries = (entries: Awaited<ReturnType<typeof sitemap>>) =>
  entries.filter((entry) => entry.url.includes("/creators/"));

afterEach(() => fetchLiveCreatorPages.mockReset());

describe("sitemap creator pages (AC-14)", () => {
  it("lists every live page once per launched locale, with its last change", async () => {
    fetchLiveCreatorPages.mockResolvedValue({
      ok: true,
      value: [{ publicId: "ab2cd3ef4g", lastModified: "2026-03-01T00:00:00.000Z" }],
    });

    const entries = creatorEntries(await sitemap());

    expect(entries).toHaveLength(LAUNCHED_LOCALES.length);
    expect(entries.every((entry) => entry.url.endsWith("/creators/ab2cd3ef4g"))).toBe(true);
    expect(entries.every((entry) => entry.lastModified === "2026-03-01T00:00:00.000Z")).toBe(true);
    expect(Object.keys(entries[0]?.alternates?.languages ?? {})).toHaveLength(
      LAUNCHED_LOCALES.length,
    );
  });

  it("leaves lastModified out when the page has no date", async () => {
    fetchLiveCreatorPages.mockResolvedValue({
      ok: true,
      value: [{ publicId: "ab2cd3ef4g", lastModified: null }],
    });

    const entries = creatorEntries(await sitemap());

    expect(entries.every((entry) => !("lastModified" in entry))).toBe(true);
  });

  it("lists no creator entry when no page is live", async () => {
    fetchLiveCreatorPages.mockResolvedValue({ ok: true, value: [] });

    expect(creatorEntries(await sitemap())).toEqual([]);
  });

  it("throws on a failed read, so revalidation keeps the last good sitemap", async () => {
    fetchLiveCreatorPages.mockResolvedValue({ ok: false, error: "network" });

    await expect(sitemap()).rejects.toThrow("Creator pages sitemap read failed: network");
  });

  it("rebuilds at most hourly, so a hidden page leaves within an hour", () => {
    expect(revalidate).toBe(3600);
  });
});
