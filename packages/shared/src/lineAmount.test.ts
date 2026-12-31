import { describe, expect, it } from "vitest";
import { CONVERTIBLE_UNITS } from "./units";
import { lineAmountText, localizedMeasure, type LineAmountFields } from "./lineAmount";

// Spec 0021: what one ingredient line reads as under each toggle unit. The
// web list, the mobile list, and guided mode all call this, so these rules
// hold on every surface.

const line = (fields: Partial<LineAmountFields> = {}): LineAmountFields => ({
  measure: "1 1/2 oz",
  amountValue: 1.5,
  amountMaxValue: null,
  amountUnit: "oz",
  ...fields,
});

describe("lineAmountText for a parsed oz line", () => {
  it("shows the original measure text verbatim in oz (covers: AC-2)", () => {
    expect(lineAmountText(line(), "oz", "en")).toBe("1 1/2 oz");
  });

  it("keeps a decimal oz measure as written, never refractioned (covers: AC-2)", () => {
    const decimal = line({ measure: "0.75 oz", amountValue: 0.75 });
    expect(lineAmountText(decimal, "oz", "en")).toBe("0.75 oz");
  });

  it("converts to ml rounded to the nearest tenth, with a trailing unit (covers: AC-2)", () => {
    expect(lineAmountText(line(), "ml", "en")).toBe("44.4 ml");
  });

  it("converts to cl rounded to the nearest tenth, with a trailing unit (covers: AC-2)", () => {
    expect(lineAmountText(line(), "cl", "en")).toBe("4.4 cl");
  });

  it("drops a trailing .0 after rounding (covers: AC-2)", () => {
    const oneOz = line({ measure: "1 oz", amountValue: 1 });
    expect(lineAmountText(oneOz, "cl", "en")).toBe("3 cl");
  });
});

describe("lineAmountText for a parsed metric line", () => {
  const thirtyMl = line({ measure: "30 ml", amountValue: 30, amountUnit: "ml" });

  it("converts into oz as a fraction with the oz label (covers: AC-2)", () => {
    expect(lineAmountText(thirtyMl, "oz", "en")).toBe("1 oz");
  });

  it("converts into cl (covers: AC-2)", () => {
    expect(lineAmountText(thirtyMl, "cl", "en")).toBe("3 cl");
  });

  it("shows the converted value in its own unit, not the raw measure", () => {
    const fourCl = line({ measure: "4 cl Gin", amountValue: 4, amountUnit: "cl" });
    expect(lineAmountText(fourCl, "ml", "en")).toBe("40 ml");
  });
});

describe("lineAmountText for a line that cannot convert (AC-3)", () => {
  const unconvertible: readonly [string, LineAmountFields][] = [
    ["an unparsed phrase", line({ measure: "a splash", amountValue: null, amountUnit: null })],
    ["dashes", line({ measure: "2 Dashes", amountValue: 2, amountUnit: "dash" })],
    ["a sprig", line({ measure: "1 sprig", amountValue: 1, amountUnit: "sprig" })],
    ["a wedge", line({ measure: "1 wedge", amountValue: 1, amountUnit: "wedge" })],
    ["parts", line({ measure: "2 parts", amountValue: 2, amountUnit: "part" })],
  ];

  it.each(unconvertible)(
    "shows %s as its measure text in every unit (covers: AC-3)",
    (_label, fields) => {
      const shown = CONVERTIBLE_UNITS.map((unit) => lineAmountText(fields, unit, "en"));
      expect(shown).toEqual([fields.measure, fields.measure, fields.measure]);
    },
  );

  it("gives null for a line with no measure at all, so only the name shows", () => {
    const bare = line({ measure: null, amountValue: null, amountUnit: null });
    expect(CONVERTIBLE_UNITS.map((unit) => lineAmountText(bare, unit, "en"))).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe("lineAmountText in a translated view (AC-7)", () => {
  it("shows the same converted number in Spanish as in English (covers: AC-7)", () => {
    expect(lineAmountText(line(), "ml", "en")).toBe("44.4 ml");
    expect(lineAmountText(line(), "ml", "es")).toBe("44,4 ml");
  });

  it("converts from the stored amount, never from translated measure text (covers: AC-7)", () => {
    const translated = line({ measure: "1 1/2 onzas" });
    expect(lineAmountText(translated, "ml", "es")).toBe("44,4 ml");
  });

  it("localizes only the unit word (covers: AC-7)", () => {
    expect(lineAmountText(line(), "ml", "ru")).toBe("44,4 мл");
    expect(lineAmountText(line(), "cl", "ru")).toBe("4,4 сл");
  });

  it("keeps an oz line's own text in oz, with only its decimal separator localized", () => {
    const decimal = line({ measure: "1.5 oz", amountValue: 1.5 });
    expect(lineAmountText(decimal, "oz", "es")).toBe("1,5 oz");
  });
});

describe("localizedMeasure", () => {
  it("gives null for a missing measure", () => {
    expect(localizedMeasure({ measure: null }, "es")).toBeNull();
  });

  it("leaves English measure text unchanged", () => {
    expect(localizedMeasure({ measure: "1.5 oz" }, "en")).toBe("1.5 oz");
  });
});
