import { describe, expect, it } from "vitest";
import { buildSeasonalItemListJsonLd, serializeJsonLd } from "./seasonal-json-ld";

const recipes = [
  {
    id: "5b1f0c2e-3d4a-4b5c-8d6e-7f8091a2b3c4",
    name: "Hot Toddy",
    imageUrl: null,
    alcoholicStatus: "alcoholic",
    baseName: "Hot Toddy",
  },
  {
    id: "6c2a1d3f-4e5b-4c6d-9e7f-8091a2b3c4d5",
    name: "Vin chaud",
    imageUrl: "https://example.com/v.jpg",
    alcoholicStatus: "alcoholic",
    baseName: "Mulled Wine",
  },
];

describe("buildSeasonalItemListJsonLd (spec 0080 AC-10)", () => {
  it("lists every recipe URL in order, in the page's locale", () => {
    const jsonLd = buildSeasonalItemListJsonLd({
      siteUrl: "https://example.com",
      locale: "fr",
      name: "Boissons d'hiver",
      pageUrl: "https://example.com/fr/seasonal/winter",
      recipes,
    });

    expect(jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Boissons d'hiver",
      url: "https://example.com/fr/seasonal/winter",
      numberOfItems: 2,
    });
    expect(jsonLd.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "Hot Toddy",
        url: `https://example.com/fr/recipes/hot-toddy-${recipes[0]?.id}`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Vin chaud",
        url: `https://example.com/fr/recipes/vin-chaud-${recipes[1]?.id}`,
      },
    ]);
  });

  it("gives an empty list when there are no recipes", () => {
    const jsonLd = buildSeasonalItemListJsonLd({
      siteUrl: "https://example.com",
      locale: "en",
      name: "Winter",
      pageUrl: "https://example.com/en/seasonal/winter",
      recipes: [],
    });
    expect(jsonLd.itemListElement).toEqual([]);
    expect(jsonLd.numberOfItems).toBe(0);
  });
});

describe("serializeJsonLd", () => {
  it("escapes < so a name cannot close the script tag", () => {
    const text = serializeJsonLd({ name: "</script><b>" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual({ name: "</script><b>" });
  });
});
