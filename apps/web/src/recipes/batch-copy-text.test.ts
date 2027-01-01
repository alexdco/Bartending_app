import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import {
  emptyBatchCalculatorDraft,
  evaluateBatchCalculator,
  setDraftMethod,
  type BatchCalculatorDraft,
  type Locale,
} from "@bartendingapp/shared";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { batchCopyHeader } from "@/batch-calculator/batch-copy-header";
import { batchCopyText } from "./batch-copy-text";

// covers: spec 0113 AC-12. The copied batch for the happy path (2 oz gin,
// 3/4 oz lemon, 1-2 dash bitters, 10 servings, stirred) as fixed text.

const MESSAGES = { en, fr } as const;

const draft: BatchCalculatorDraft = setDraftMethod(
  {
    ...emptyBatchCalculatorDraft("unused"),
    servings: "10",
    rows: [
      {
        rowId: "gin",
        name: "Gin",
        ingredientId: null,
        customCategory: "spirit",
        amount: "2",
        unit: "oz",
      },
      {
        rowId: "lemon",
        name: "Lemon",
        ingredientId: null,
        customCategory: "citrus",
        amount: "3/4",
        unit: "oz",
      },
      {
        rowId: "bitters",
        name: "Bitters",
        ingredientId: null,
        customCategory: null,
        amount: "1-2",
        unit: "dash",
      },
    ],
  },
  "stir",
);

function copyFor(locale: "en" | "fr", source: BatchCalculatorDraft = draft): string {
  const messages = MESSAGES[locale];
  const t = createTranslator({ locale, messages, namespace: "batch" });
  const tCalc = createTranslator({ locale, messages, namespace: "batchCalculator" });
  const evaluation = evaluateBatchCalculator(source, new Map(), {
    mocktailsOnly: false,
    locale: locale as Locale,
  });
  if (evaluation.result === null || evaluation.servings === null) throw new Error("no result");
  const header = batchCopyHeader(tCalc, evaluation.servings, evaluation.dilutionPercent, locale);
  return batchCopyText(evaluation.result, header, t, locale);
}

describe("batchCopyText (spec 0113 AC-12)", () => {
  it("copies the happy path batch in English", () => {
    expect(copyFor("en")).toBe(
      [
        "Batch for 10 servings, 20% dilution",
        "Gin: 20 oz",
        "Lemon: 7.5 oz",
        "Bitters: 10–20 dashes (≈ 0.2–0.4 oz)",
        "Water: 5.5–5.6 oz",
        "Total: 33.3–33.5 oz",
      ].join("\n"),
    );
  });

  it("copies the same batch in French, with the decimal comma", () => {
    expect(copyFor("fr")).toBe(
      [
        "Batch pour 10 portions, 20\u202F% de dilution",
        "Gin\u00A0: 20 oz",
        "Lemon\u00A0: 7,5 oz",
        "Bitters\u00A0: 10–20 traits (≈ 0,2–0,4 oz)",
        "Eau\u00A0: 5,5–5,6 oz",
        "Total\u00A0: 33,3–33,5 oz",
      ].join("\n"),
    );
  });

  it("says no dilution when there is none", () => {
    const undiluted = { ...draft, dilutionLevel: "none" as const, dilutionPicked: true };
    expect(copyFor("en", undiluted).split("\n")[0]).toBe("Batch for 10 servings, no dilution");
  });

  it("uses the singular for one serving", () => {
    const one = { ...draft, servings: "1" };
    expect(copyFor("en", one).split("\n")[0]).toBe("Batch for 1 serving, 20% dilution");
  });

  it("writes a decimal custom dilution in the locale's format", () => {
    const custom = {
      ...draft,
      dilutionLevel: "custom" as const,
      dilutionPicked: true,
      customDilution: "17.5",
    };
    expect(copyFor("en", custom).split("\n")[0]).toBe("Batch for 10 servings, 17.5% dilution");
    expect(copyFor("fr", custom).split("\n")[0]).toBe(
      "Batch pour 10 portions, 17,5\u202F% de dilution",
    );
  });

  it("copies only the ingredients the scope includes", () => {
    const noCitrus = { ...draft, scope: "except_citrus" as const };
    const lines = copyFor("en", noCitrus).split("\n");
    expect(lines.some((line) => line.startsWith("Lemon"))).toBe(false);
    expect(lines.some((line) => line.startsWith("Gin:"))).toBe(true);
  });
});
