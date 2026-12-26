import { describe, expect, it } from "vitest";
import type { StarterKitRow } from "@bartendingapp/shared";
import { buildStarterBottlesItemListJsonLd } from "./starter-bottles-json-ld";

const row = (rank: number, name: string): StarterKitRow => ({
  rank,
  ingredientId: `ingredient-${rank}`,
  name,
  priceTier: null,
  addedCount: 3,
  runningTotal: rank * 3,
  closerCount: null,
  completedRecipes: [{ id: "r1", name: "Gimlet", baseName: "Gimlet" }],
});

describe("buildStarterBottlesItemListJsonLd (spec 0095 AC-9)", () => {
  it("lists every bottle by position and localized name, with no item url", () => {
    const jsonLd = buildStarterBottlesItemListJsonLd({
      name: "Les meilleures bouteilles pour démarrer un bar maison",
      pageUrl: "https://example.com/fr/best-starter-bottles",
      rows: [row(1, "Gin"), row(2, "Rhum blanc")],
    });

    expect(jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "Les meilleures bouteilles pour démarrer un bar maison",
      url: "https://example.com/fr/best-starter-bottles",
      numberOfItems: 2,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Gin" },
        { "@type": "ListItem", position: 2, name: "Rhum blanc" },
      ],
    });
  });

  it("has positions 1 to 12 for a full kit", () => {
    const rows = Array.from({ length: 12 }, (_, index) => row(index + 1, `Bottle ${index + 1}`));
    const jsonLd = buildStarterBottlesItemListJsonLd({ name: "x", pageUrl: "https://e.com", rows });

    expect(jsonLd.numberOfItems).toBe(12);
    expect(jsonLd.itemListElement.map((item) => item.position)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );
  });

  it("is an empty list for no rows (the page omits it then, AC-13)", () => {
    const jsonLd = buildStarterBottlesItemListJsonLd({
      name: "x",
      pageUrl: "https://e.com",
      rows: [],
    });
    expect(jsonLd.numberOfItems).toBe(0);
    expect(jsonLd.itemListElement).toEqual([]);
  });
});
