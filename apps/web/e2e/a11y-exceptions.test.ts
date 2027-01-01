import { describe, expect, it } from "vitest";
import { A11Y_EXCEPTIONS } from "./a11y-exceptions";

// Spec 0058 AC-7: every exception carries a reason, and none is listed twice.
describe("A11Y_EXCEPTIONS", () => {
  it("gives every entry a non blank reason", () => {
    const blank = A11Y_EXCEPTIONS.filter((e) => e.reason.trim() === "");
    expect(blank).toEqual([]);
  });

  it("lists no entry twice", () => {
    const keys = A11Y_EXCEPTIONS.map((e) => `${e.ruleId}\u0000${e.selector}\u0000${e.pageId}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
