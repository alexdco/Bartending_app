import { describe, expect, it } from "vitest";
import {
  DROP_ML,
  STANDARD_DRINK_GRAMS,
  estimateStrength,
  formatStrength,
  strengthInfo,
  usableVolume,
  type StrengthLine,
  type StrengthWords,
} from "./strength";

const line = (overrides: Partial<StrengthLine>): StrengthLine => ({
  amountValue: 1,
  amountMaxValue: null,
  amountUnit: "oz",
  category: "spirit",
  abv: 40,
  volumeRole: null,
  ...overrides,
});

const gin = line({ abv: 40 });
const campari = line({ category: "liqueur", abv: 24 });
const vermouth = line({ category: "liqueur", abv: 16 });
const orangePeel = line({
  category: "other",
  abv: null,
  volumeRole: "garnish",
  amountValue: 1,
  amountUnit: "each",
});

const words: StrengthWords = {
  under: (value) => `under ${value}`,
  range: (low, high) => `${low} to ${high}`,
  percent: (value) => `${value}%`,
};

describe("estimateStrength", () => {
  it("estimates a stirred Negroni (AC-2, AC-3, AC-4, AC-7)", () => {
    const estimate = estimateStrength([gin, campari, vermouth, orangePeel], "stir", "en");
    expect(estimate.state).toBe("full");
    expect(estimate.dilutionPercent).toBe(20);
    expect(formatStrength(estimate, "en", words)).toEqual({
      abv: "22%",
      drinks: "1.3",
      grams: "19",
      drinksPluralValue: 1.3,
    });
  });

  it("counts standard drinks by the locale's grams (AC-7)", () => {
    const estimate = estimateStrength([gin, campari, vermouth], "stir", "fr");
    expect(estimate.gramsPerDrink).toBe(STANDARD_DRINK_GRAMS.fr);
    expect(formatStrength(estimate, "fr", words).drinks).toBe("1,9");
  });

  it("gives drinksOnly for an unmeasured top up, with a liquid or null role (AC-2)", () => {
    const whisky = line({ amountValue: 2, abv: 40 });
    for (const volumeRole of ["liquid", null] as const) {
      const soda = line({
        category: "other",
        abv: null,
        amountValue: null,
        amountUnit: null,
        volumeRole,
      });
      const estimate = estimateStrength([whisky, soda], "build", "en");
      expect(estimate.state).toBe("drinksOnly");
      expect(estimate.abv).toBeNull();
      expect(formatStrength(estimate, "en", words)).toMatchObject({
        abv: null,
        drinks: "1.3",
        grams: "19",
      });
    }
  });

  it("ignores garnish lines, measured or not (AC-2, AC-3)", () => {
    const martini = [
      line({ amountValue: 2.5 }),
      line({ category: "liqueur", abv: 18, amountValue: 0.5 }),
    ];
    const twist = line({
      category: "citrus",
      abv: null,
      volumeRole: "garnish",
      amountUnit: null,
      amountValue: null,
    });
    const ice = line({
      category: "other",
      abv: null,
      volumeRole: "garnish",
      amountValue: 1,
      amountUnit: "cup",
    });
    const plain = estimateStrength(martini, "stir", "en");
    const garnished = estimateStrength([...martini, twist, ice], "stir", "en");
    expect(garnished.state).toBe("full");
    expect(garnished.abv).toEqual(plain.abv);
  });

  it("is insufficient on a null abv, an each line, or a null category (AC-2)", () => {
    expect(estimateStrength([gin, line({ abv: null })], "stir", "en").state).toBe("insufficient");
    const corona = line({ category: "wine_beer", abv: 4.5, amountUnit: "each" });
    expect(estimateStrength([corona], "build", "en").state).toBe("insufficient");
    expect(estimateStrength([gin, line({ category: null })], "stir", "en").state).toBe(
      "insufficient",
    );
  });

  it("never reads a null category line as none (AC-2)", () => {
    const juice = line({ category: "citrus", abv: null, volumeRole: "liquid" });
    expect(
      estimateStrength([juice, line({ category: null, abv: null })], "shake", "en").state,
    ).toBe("insufficient");
  });

  it("is none for an alcohol free recipe and for an empty one (AC-2)", () => {
    const juice = line({ category: "citrus", abv: null, volumeRole: "liquid" });
    const soda = line({ category: "other", abv: null, volumeRole: "liquid", amountValue: null });
    expect(estimateStrength([juice, soda], "build", "en").state).toBe("none");
    expect(estimateStrength([], null, "en").state).toBe("none");
  });

  it("is none when every alcoholic line is reviewed at 0% (AC-2)", () => {
    const naBeer = line({ category: "wine_beer", abv: 0, amountValue: 12 });
    expect(estimateStrength([naBeer], "build", "en").state).toBe("none");
  });

  it("never reads abv on a non alcoholic line or volume role on an alcoholic one (AC-9)", () => {
    const juice = line({ category: "citrus", abv: 99, volumeRole: "liquid" });
    const garnishedGin = line({ volumeRole: "garnish" });
    const estimate = estimateStrength([garnishedGin, juice], "build", "en");
    // gin 40% of 1 oz over 2 oz of liquid, no dilution: 20%.
    expect(estimate.state).toBe("full");
    expect(estimate.abv?.low).toBeCloseTo(20, 5);
  });

  it("gives drinksOnly for a fully measured blended drink (AC-2)", () => {
    const juice = line({ category: "citrus", abv: null, volumeRole: "liquid" });
    const estimate = estimateStrength([gin, juice], "blend", "en");
    expect(estimate.state).toBe("drinksOnly");
    expect(estimate.isBlend).toBe(true);
  });

  it("dilutes by method: shake 25, build 0 (AC-3)", () => {
    expect(estimateStrength([gin], "shake", "en").dilutionPercent).toBe(25);
    expect(estimateStrength([gin], "build", "en").abv?.low).toBeCloseTo(40, 5);
    expect(estimateStrength([gin], null, "en").dilutionPercent).toBe(0);
  });

  it("shows a drinks range only when the rounded ends differ (AC-5)", () => {
    const ranged = estimateStrength([line({ amountValue: 1, amountMaxValue: 2 })], "build", "en");
    expect(formatStrength(ranged, "en", words).drinks).toBe("0.7 to 1.3");
    const close = estimateStrength([line({ amountValue: 1, amountMaxValue: 1.01 })], "build", "en");
    expect(formatStrength(close, "en", words).drinks).toBe("0.7");
  });

  it("pairs ABV ends against the opposite mixer end (AC-5)", () => {
    const ginRange = line({ amountValue: 1, amountMaxValue: 2 });
    const tonic = line({
      category: "other",
      abv: null,
      volumeRole: "liquid",
      amountValue: 4,
      amountMaxValue: 6,
    });
    const estimate = estimateStrength([ginRange, tonic], "build", "en");
    // low: 1 oz gin + 6 oz tonic = 40/7; high: 2 oz gin + 4 oz tonic = 80/6.
    expect(estimate.abv?.low).toBeCloseTo(40 / 7, 5);
    expect(estimate.abv?.high).toBeCloseTo(80 / 6, 5);
    expect(formatStrength(estimate, "en", words).abv).toBe("6% to 13%");
  });

  it("uses under wording below each rounding step, ends included (AC-4)", () => {
    const tiny = estimateStrength(
      [line({ amountUnit: "drop", amountValue: 1, abv: 40 })],
      "build",
      "en",
    );
    expect(formatStrength(tiny, "en", words)).toMatchObject({
      drinks: "under 0.1",
      grams: "under 1",
    });
    const bitters = line({ category: "other", abv: null, volumeRole: "liquid", amountValue: 10 });
    const weak = estimateStrength([line({ amountUnit: "dash", abv: 40 }), bitters], "build", "en");
    expect(formatStrength(weak, "en", words).abv).toBe("under 1%");
    const ranged = estimateStrength(
      [line({ amountUnit: "dash", amountValue: 1, amountMaxValue: 100, abv: 40 }), bitters],
      "build",
      "en",
    );
    expect(formatStrength(ranged, "en", words).abv).toMatch(/^under 1% to \d+%$/);
  });

  it("notes a part line only when one is counted (AC-6)", () => {
    expect(estimateStrength([line({ amountUnit: "part" })], "stir", "en").hasPartLine).toBe(true);
    expect(estimateStrength([gin], "stir", "en").hasPartLine).toBe(false);
  });
});

describe("usableVolume", () => {
  it("converts every unit kind and rejects the unusable (AC-3)", () => {
    expect(usableVolume(line({ amountUnit: "part", amountValue: 2 }))).toEqual({
      low: 60,
      high: 60,
    });
    expect(usableVolume(line({ amountUnit: "drop", amountValue: 2 }))?.low).toBeCloseTo(
      2 * DROP_ML,
    );
    expect(usableVolume(line({ amountUnit: "splash" }))?.low).toBeCloseTo(7.393375);
    expect(usableVolume(line({ amountUnit: "ml", amountValue: 30, amountMaxValue: 45 }))).toEqual({
      low: 30,
      high: 45,
    });
    expect(usableVolume(line({ amountUnit: "each" }))).toBeNull();
    expect(usableVolume(line({ amountUnit: null }))).toBeNull();
    expect(usableVolume(line({ amountValue: null }))).toBeNull();
    expect(usableVolume(line({ amountValue: 0 }))).toBeNull();
  });
});

describe("strengthInfo", () => {
  const soda = line({
    category: "other",
    abv: null,
    volumeRole: "liquid",
    amountValue: null,
    amountUnit: null,
  });

  it("names the stir dilution and no ABV reason for a full Negroni (AC-6)", () => {
    const estimate = estimateStrength([gin, campari, vermouth, orangePeel], "stir", "en");
    expect(strengthInfo(estimate, "stir")).toEqual({
      dilution: "stir",
      showPartSize: false,
      noAbvReason: null,
    });
  });

  it("names the shake dilution and notes the part size when a part line exists (AC-6)", () => {
    const estimate = estimateStrength(
      [
        line({ amountUnit: "part", amountValue: 2 }),
        line({ category: "citrus", abv: null, volumeRole: "liquid", amountUnit: "part" }),
      ],
      "shake",
      "en",
    );
    expect(strengthInfo(estimate, "shake")).toEqual({
      dilution: "shake",
      showPartSize: true,
      noAbvReason: null,
    });
  });

  it("gives the top up reason and no dilution for a built highball (AC-6)", () => {
    const estimate = estimateStrength([line({ amountValue: 2 }), soda], "build", "en");
    expect(estimate.state).toBe("drinksOnly");
    expect(strengthInfo(estimate, "build")).toEqual({
      dilution: "none",
      showPartSize: false,
      noAbvReason: "topUp",
    });
  });

  it("gives the blend reason for a blended drink (AC-6)", () => {
    const estimate = estimateStrength([gin], "blend", "en");
    expect(strengthInfo(estimate, "blend").noAbvReason).toBe("blend");
  });

  it("hides the part size note when the estimate is insufficient (AC-6)", () => {
    const estimate = estimateStrength([line({ amountUnit: "part", abv: null })], "stir", "en");
    expect(estimate.state).toBe("insufficient");
    expect(strengthInfo(estimate, "stir").showPartSize).toBe(false);
  });
});

describe("estimateStrength noEstimate (spec 0096 AC-5)", () => {
  const unmeasuredWine = line({
    category: "wine_beer",
    abv: 12,
    amountValue: null,
    amountUnit: null,
  });

  it("gives noEstimate for a marked alcoholic line with no amount, with no part size note", () => {
    const estimate = estimateStrength(
      [line({ amountUnit: "part" }), { ...unmeasuredWine, noMeasureReviewed: true }],
      "build",
      "en",
    );
    expect(estimate.state).toBe("noEstimate");
    expect(estimate.abv).toBeNull();
    expect(estimate.drinks).toBeNull();
    expect(estimate.grams).toBeNull();
    expect(strengthInfo(estimate, "build")).toMatchObject({
      showPartSize: false,
      noAbvReason: null,
    });
  });

  it("gives insufficient for the same line unmarked, or with no field at all", () => {
    expect(
      estimateStrength([gin, { ...unmeasuredWine, noMeasureReviewed: false }], "stir", "en").state,
    ).toBe("insufficient");
    expect(estimateStrength([gin, unmeasuredWine], "stir", "en").state).toBe("insufficient");
  });

  it("gives insufficient when a marked line sits beside another unmarked unmeasured one", () => {
    const estimate = estimateStrength(
      [
        { ...unmeasuredWine, noMeasureReviewed: true },
        { ...unmeasuredWine, category: "spirit" },
      ],
      "stir",
      "en",
    );
    expect(estimate.state).toBe("insufficient");
  });

  it("keeps insufficient for an unreviewed ABV even when the line is marked", () => {
    expect(
      estimateStrength([{ ...unmeasuredWine, abv: null, noMeasureReviewed: true }], "stir", "en")
        .state,
    ).toBe("insufficient");
  });

  it("ignores a mark on a measured line", () => {
    const marked = estimateStrength(
      [{ ...gin, noMeasureReviewed: true }, campari, vermouth],
      "stir",
      "en",
    );
    expect(marked).toEqual(estimateStrength([gin, campari, vermouth], "stir", "en"));
  });

  it("ignores a mark on a non alcoholic line", () => {
    const soda = line({
      category: "other",
      abv: null,
      volumeRole: "liquid",
      amountValue: null,
      amountUnit: null,
      noMeasureReviewed: true,
    });
    expect(estimateStrength([gin, soda], "build", "en").state).toBe("drinksOnly");
  });
});
