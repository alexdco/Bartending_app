import { describe, expect, it } from "vitest";
import { LINKED_DAILY_QUOTA, startOfNextUtcDay } from "./ai-quota";

describe("ai-quota", () => {
  it("resets at the next midnight UTC", () => {
    expect(startOfNextUtcDay(new Date("2026-11-30T23:59:59Z"))).toBe("2026-12-01T00:00:00.000Z");
    expect(startOfNextUtcDay(new Date("2026-12-31T00:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });

  // spec 0074 AC-7: scans share the signed in user's 10 a day with drink ideas.
  it("gives a signed in user 10 a day", () => {
    expect(LINKED_DAILY_QUOTA).toBe(10);
  });
});
