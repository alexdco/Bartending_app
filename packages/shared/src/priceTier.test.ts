import { describe, expect, it } from "vitest";
import {
  budgetCap,
  formatPriceTierBands,
  isPriceTier,
  isWithinBudget,
  parseStarterKitBudget,
  PRICE_TIER_BANDS_USD,
  priceTierRank,
  raiseBudget,
} from "./priceTier";

describe("price tiers (spec 0107)", () => {
  it("orders budget, then mid, then premium (AC-9)", () => {
    expect([priceTierRank("budget"), priceTierRank("mid"), priceTierRank("premium")]).toEqual([
      0, 1, 2,
    ]);
  });

  it("holds the two band edges once (AC-1)", () => {
    expect(PRICE_TIER_BANDS_USD).toEqual({ low: 20, high: 40 });
  });

  it("accepts only the three tier strings", () => {
    expect(["budget", "mid", "premium"].every(isPriceTier)).toBe(true);
    expect([null, undefined, "", "cheap", "Budget", 1].some(isPriceTier)).toBe(false);
  });
});

describe("parseStarterKitBudget (spec 0107 AC-6)", () => {
  it("reads a single exact mid or budget", () => {
    expect(parseStarterKitBudget("mid")).toBe("mid");
    expect(parseStarterKitBudget("budget")).toBe("budget");
  });

  it("falls back to any for missing, repeated, or unknown values", () => {
    expect(parseStarterKitBudget(undefined)).toBe("any");
    expect(parseStarterKitBudget(null)).toBe("any");
    expect(parseStarterKitBudget("cheap")).toBe("any");
    expect(parseStarterKitBudget("any")).toBe("any");
    expect(parseStarterKitBudget(" mid")).toBe("any");
    expect(parseStarterKitBudget(["mid", "budget"])).toBe("any");
    expect(parseStarterKitBudget(["mid"])).toBe("any");
  });
});

describe("budget cap and raise (spec 0107 AC-9, AC-12)", () => {
  it("maps each choice to its cap", () => {
    expect(budgetCap("any")).toBeNull();
    expect(budgetCap("mid")).toBe("mid");
    expect(budgetCap("budget")).toBe("budget");
  });

  it("raises one step at a time", () => {
    expect(raiseBudget("budget")).toBe("mid");
    expect(raiseBudget("mid")).toBe("any");
    expect(raiseBudget("any")).toBeNull();
  });

  it("never counts an unpriced bottle within a cap, but allows all with no cap", () => {
    expect(isWithinBudget(null, "mid")).toBe(false);
    expect(isWithinBudget(null, null)).toBe(true);
    expect(isWithinBudget("premium", null)).toBe(true);
    expect(isWithinBudget("budget", "mid")).toBe(true);
    expect(isWithinBudget("mid", "mid")).toBe(true);
    expect(isWithinBudget("premium", "mid")).toBe(false);
    expect(isWithinBudget("mid", "budget")).toBe(false);
  });
});

describe("formatPriceTierBands (spec 0107 AC-8)", () => {
  it("formats the band edges as whole US dollars", () => {
    expect(formatPriceTierBands("en")).toEqual({ low: "$20", high: "$40" });
  });

  it("follows the locale's currency layout with no decimals", () => {
    const { low, high } = formatPriceTierBands("fr");
    expect(low).toContain("20");
    expect(high).toContain("40");
    expect(`${low}${high}`).not.toMatch(/[.,]\d/u);
  });
});
