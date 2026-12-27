// @vitest-environment jsdom
import { createElement, type ComponentProps, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PopularRecipe } from "@bartendingapp/shared";
import en from "../../../../../messages/en.json";

// Spec 0010 on the server rendered /popular/[region] page (spec 0011 routes).
// The real slug matching, region picker, and English messages run; the data
// fetches, the router, and the client only children (RecipeCard's favorites,
// the mocktails list) are the mocked boundary.

vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "en", messages: en, namespace: namespace as "popular" }),
}));

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/lib/supabase-public", () => ({ supabasePublic: {} }));
vi.mock("@/lib/open-graph", () => ({ buildOpenGraph: async () => ({}) }));
vi.mock("@/components/back-button", () => ({ BackButton: () => null }));
vi.mock("@/popular/popular-region-mocktails", () => ({ PopularRegionMocktails: () => null }));
vi.mock("@/recipes/recipe-card", () => ({
  RecipeCard: ({ recipe }: { recipe: { id: string; name: string } }) =>
    createElement("article", { "data-testid": "recipe-card", "data-id": recipe.id }, recipe.name),
}));

const data = vi.hoisted(() => ({
  regions: [] as string[],
  recipes: [] as PopularRecipe[],
  regionsError: null as Error | null,
  recipesError: null as Error | null,
}));
const fetchPopularByRegion = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  listPopularRegions: async () => {
    if (data.regionsError) throw data.regionsError;
    return data.regions;
  },
  fetchPopularByRegion: (...args: unknown[]) => fetchPopularByRegion(...args),
  fetchQuizBySource: async () => null,
}));

const { default: PopularRegionPage, generateMetadata } = await import("./page");

const ALL_REGIONS = [
  "American",
  "Asian",
  "British",
  "Caribbean",
  "Cuban",
  "French",
  "International/Global",
  "Italian",
  "Mexican",
];

const ranked = (names: readonly string[]): PopularRecipe[] =>
  names.map((name, index) => ({
    id: `id-${index + 1}`,
    name,
    baseName: name,
    imageUrl: index === 1 ? null : `https://example.test/${index}.jpg`,
    alcoholicStatus: "Alcoholic",
    popularityRank: index + 1,
  }));

const renderRegion = async (slug: string) => {
  const page = await PopularRegionPage({ params: Promise.resolve({ region: slug }) });
  return render(
    createElement(
      NextIntlClientProvider,
      { locale: "en", messages: en } as ComponentProps<typeof NextIntlClientProvider>,
      page,
    ),
  );
};

const cardNames = () => screen.queryAllByTestId("recipe-card").map((card) => card.textContent);

beforeEach(() => {
  data.regions = ALL_REGIONS;
  data.regionsError = null;
  fetchPopularByRegion.mockReset();
  fetchPopularByRegion.mockImplementation(async () => {
    if (data.recipesError) throw data.recipesError;
    return data.recipes;
  });
  data.recipesError = null;
  notFound.mockClear();
});

afterEach(cleanup);

describe("/popular/[region]", () => {
  it("renders the selected region's top ten in rank order (AC-1, AC-3)", async () => {
    const italian = [
      "Negroni",
      "Spritz",
      "Bellini",
      "Boulevardier",
      "Americano",
      "Old Pal",
      "Campari Beer",
      "Imperial Cocktail",
      "Bitter Negroni",
      "Little Italy",
    ];
    data.recipes = ranked(italian);

    await renderRegion("italian");

    expect(cardNames()).toEqual(italian);
    expect(fetchPopularByRegion).toHaveBeenCalledWith(expect.anything(), "Italian", "en");
  });

  it("renders exactly as many cards as a short region has, never padding (AC-3)", async () => {
    data.recipes = ranked(["Negroni", "Spritz", "Bellini"]);

    await renderRegion("italian");

    expect(cardNames()).toEqual(["Negroni", "Spritz", "Bellini"]);
  });

  it("offers every tagged region in the picker, in the order given, with the current one pressed (AC-1, AC-2)", async () => {
    data.recipes = ranked(["Margarita"]);

    await renderRegion("mexican");

    const picker = screen.getByRole("group", { name: en.popular.region });
    const chips = within(picker).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual(ALL_REGIONS);
    const pressed = chips.filter((chip) => chip.getAttribute("aria-pressed") === "true");
    expect(pressed.map((chip) => chip.textContent)).toEqual(["Mexican"]);
  });

  it("links each region chip to its own slugged route", async () => {
    data.recipes = ranked(["Mimosa"]);

    await renderRegion("french");

    const picker = screen.getByRole("group", { name: en.popular.region });
    const hrefs = within(picker)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(hrefs).toContain("/popular/international-global");
    expect(hrefs).toContain("/popular/french");
  });

  it("matches a slug with a slash in the region name", async () => {
    data.recipes = ranked(["Vodka Tonic"]);

    await renderRegion("international-global");

    expect(fetchPopularByRegion).toHaveBeenCalledWith(
      expect.anything(),
      "International/Global",
      "en",
    );
  });

  it("returns not found for a region that has no tagged recipes, without fetching (AC-2)", async () => {
    data.regions = ["Italian"];

    await expect(renderRegion("mexican")).rejects.toThrow("NEXT_NOT_FOUND");

    expect(notFound).toHaveBeenCalledTimes(1);
    expect(fetchPopularByRegion).not.toHaveBeenCalled();
  });

  it("shows the region empty state with a way to browse every recipe when the list is empty", async () => {
    data.recipes = [];

    await renderRegion("italian");

    expect(screen.getByText(en.popular.regionEmptyTitle)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.popular.browseAll }).getAttribute("href")).toBe(
      "/search",
    );
    expect(cardNames()).toEqual([]);
  });

  it("lets a failed region list query reach the error boundary instead of rendering (AC-5)", async () => {
    data.regionsError = new Error("fetch failed");

    await expect(renderRegion("italian")).rejects.toThrow("fetch failed");
  });

  it("lets a failed popular list query reach the error boundary instead of rendering (AC-5)", async () => {
    data.recipesError = new Error("timeout");

    await expect(renderRegion("italian")).rejects.toThrow("timeout");
  });
});

describe("/popular/[region] metadata", () => {
  it("titles the page after the region", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({ region: "cuban" }) });

    expect(metadata.title).toBe(en.popular.metaTitle.replace("{region}", "Cuban"));
    expect(metadata.alternates?.canonical).toBe("/en/popular/cuban");
  });

  it("returns empty metadata for an unknown region", async () => {
    await expect(
      generateMetadata({ params: Promise.resolve({ region: "atlantis" }) }),
    ).resolves.toEqual({});
  });
});
