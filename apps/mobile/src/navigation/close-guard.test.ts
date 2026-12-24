import { describe, expect, it } from "vitest";

import { closeDecision } from "./close-guard";

// Spec 0104 AC-4, AC-5, AC-6, AC-7: one decision for every way a capture
// modal closes, with a running request winning over unsaved work.
describe("closeDecision", () => {
  it("allows a close with nothing to lose", () => {
    expect(closeDecision({ busy: false, dirty: false })).toBe("allow");
  });

  it("asks first when closing would throw work away", () => {
    expect(closeDecision({ busy: false, dirty: true })).toBe("confirm");
  });

  it("blocks while a request runs", () => {
    expect(closeDecision({ busy: true, dirty: false })).toBe("block");
  });

  it("blocks rather than offering to discard a running save", () => {
    expect(closeDecision({ busy: true, dirty: true })).toBe("block");
  });
});
