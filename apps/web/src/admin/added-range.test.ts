import { describe, expect, it } from "vitest";
import { addedRange } from "./added-range";

describe("addedRange", () => {
  it("returns no bounds when both dates are empty", () => {
    expect(addedRange("", "")).toEqual({ addedFrom: undefined, addedBefore: undefined });
  });

  it("starts at local midnight of the from date", () => {
    expect(addedRange("2026-03-10", "").addedFrom).toBe(new Date(2026, 2, 10).toISOString());
  });

  it("makes the to date inclusive by ending at the next local midnight", () => {
    expect(addedRange("", "2026-03-10").addedBefore).toBe(new Date(2026, 2, 11).toISOString());
  });

  it("rolls the to date over a month end", () => {
    expect(addedRange("", "2026-01-31").addedBefore).toBe(new Date(2026, 1, 1).toISOString());
  });

  it("ignores a malformed date", () => {
    expect(addedRange("not-a-date", "2026-13")).toEqual({
      addedFrom: undefined,
      addedBefore: undefined,
    });
  });
});
