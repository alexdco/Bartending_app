import { describe, expect, it } from "vitest";
import {
  catalogIndex,
  matchBottles,
  MAX_RESULT_ROWS,
  normalizeCatalogName,
  promptCatalogNames,
  type CatalogRow,
} from "./match-bottles";
import type { ReportedBottle } from "./scan-input";

const row = (id: string, name: string, isStaple = false): CatalogRow => ({
  id,
  name,
  normalizedName: normalizeCatalogName(name),
  isStaple,
});

const CATALOG: readonly CatalogRow[] = [
  row("gin", "Gin"),
  row("vodka", "Vodka"),
  row("campari", "Campari"),
  row("sweet-vermouth", "Sweet  Vermouth"),
  row("ice", "Ice", true),
  row("water", "Water", true),
];

const bottle = (seen: string, catalogName: string | null, confident = true): ReportedBottle => ({
  seen,
  catalogName,
  confident,
});

const index = catalogIndex(CATALOG);

describe("normalizeCatalogName", () => {
  it("collapses ASCII whitespace, trims, and lowercases like the column", () => {
    expect(normalizeCatalogName("  Sweet \t Vermouth \n")).toBe("sweet vermouth");
  });

  it("keeps a non breaking space, so odd Unicode misses instead of guessing", () => {
    expect(normalizeCatalogName("Sweet Vermouth")).toBe("sweet vermouth");
  });
});

describe("promptCatalogNames", () => {
  it("leaves out staples and sorts by normalized name", () => {
    expect(promptCatalogNames(CATALOG)).toEqual(["Campari", "Gin", "Sweet  Vermouth", "Vodka"]);
  });

  it("is the same list whatever order the rows arrive in", () => {
    expect(promptCatalogNames([...CATALOG].reverse())).toEqual(promptCatalogNames(CATALOG));
  });
});

// covers: spec 0074 AC-13
describe("matchBottles", () => {
  it("matches exact catalog names case and space insensitively", () => {
    const result = matchBottles(
      [bottle("Tanqueray", " gin "), bottle("Cinzano", "sweet vermouth")],
      index,
      null,
    );
    expect(result.matches).toEqual([
      { ingredientId: "gin", name: "Gin", seen: "Tanqueray", confident: true },
      { ingredientId: "sweet-vermouth", name: "Sweet  Vermouth", seen: "Cinzano", confident: true },
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it("turns a non catalog pick into an unmatched row, drops staples, and merges duplicates", () => {
    const result = matchBottles(
      [
        bottle("Cynar", "Artichoke Liqueur"),
        bottle("Fiji Water", "Water"),
        bottle("Ice bucket", "Ice"),
        bottle("Hendrick's", "Gin", false),
        bottle("Beefeater", "Gin", true),
      ],
      index,
      null,
    );
    expect(result.matches).toEqual([
      { ingredientId: "gin", name: "Gin", seen: "Hendrick's", confident: true },
    ]);
    expect(result.unmatched).toEqual([{ seen: "Cynar" }]);
  });

  it("keeps an unsure duplicate unsure when no copy was confident", () => {
    const result = matchBottles(
      [bottle("A", "Gin", false), bottle("B", "Gin", false)],
      index,
      null,
    );
    expect(result.matches).toEqual([
      { ingredientId: "gin", name: "Gin", seen: "A", confident: false },
    ]);
  });

  it("treats a curly or non breaking space name as unmatched", () => {
    const result = matchBottles([bottle("Martini Rosso", "Sweet Vermouth")], index, null);
    expect(result.matches).toEqual([]);
    expect(result.unmatched).toEqual([{ seen: "Martini Rosso" }]);
  });

  it("uses the pick as the label when the label is blank, and drops a fully blank row", () => {
    const result = matchBottles([bottle("", "Mezcal"), bottle("", null)], index, null);
    expect(result.unmatched).toEqual([{ seen: "Mezcal" }]);
  });

  it("merges unmatched rows with the same label", () => {
    const result = matchBottles([bottle("Cynar", null), bottle("cynar ", null)], index, null);
    expect(result.unmatched).toEqual([{ seen: "Cynar" }]);
  });

  it("orders confident matches first", () => {
    const result = matchBottles([bottle("V", "Vodka", false), bottle("C", "Campari")], index, null);
    expect(result.matches.map((match) => match.ingredientId)).toEqual(["campari", "vodka"]);
  });

  it("caps the result at 30 rows, matches before unmatched", () => {
    const catalog = Array.from({ length: 25 }, (_, i) => row(`id-${i}`, `Spirit ${i}`));
    const bottles = [
      ...Array.from({ length: 10 }, (_, i) => bottle(`Odd ${i}`, null)),
      ...Array.from({ length: 25 }, (_, i) => bottle(`S${i}`, `Spirit ${i}`)),
    ];
    const result = matchBottles(bottles, catalogIndex(catalog), null);
    expect(result.matches).toHaveLength(25);
    expect(result.unmatched).toHaveLength(MAX_RESULT_ROWS - 25);
  });

  // covers: spec 0074 AC-10
  it("drops matches outside the mocktail visible ids and counts them after merging", () => {
    const result = matchBottles(
      [bottle("Absolut", "Vodka"), bottle("Grey Goose", "Vodka"), bottle("Campari", "Campari")],
      index,
      new Set(["campari"]),
    );
    expect(result.matches.map((match) => match.ingredientId)).toEqual(["campari"]);
    expect(result.hiddenCount).toBe(1);
  });

  it("returns empty lists for no bottles", () => {
    expect(matchBottles([], index, null)).toEqual({ matches: [], unmatched: [], hiddenCount: 0 });
  });
});
