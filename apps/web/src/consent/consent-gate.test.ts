import { describe, expect, it } from "vitest";
import { canShowConsentBanner, canStartAnalytics } from "./consent-gate";

describe("canShowConsentBanner (spec 0037 AC-15, spec 0063 AC-13)", () => {
  it("shows once the gate is confirmed or the route is exempt", () => {
    expect(canShowConsentBanner("confirmed", false)).toBe(true);
    expect(canShowConsentBanner("exempt", false)).toBe(true);
  });

  it("hides while the gate is open or unread", () => {
    expect(canShowConsentBanner("ask", false)).toBe(false);
    expect(canShowConsentBanner("denied", false)).toBe(false);
    expect(canShowConsentBanner("unknown", "unknown")).toBe(false);
  });

  it("hides in mocktails mode, even on an exempt route like /privacy", () => {
    expect(canShowConsentBanner("exempt", true)).toBe(false);
    expect(canShowConsentBanner("mocktails", true)).toBe(false);
  });
});

describe("canStartAnalytics (spec 0063 AC-13)", () => {
  it("starts with consent outside the mode", () => {
    expect(canStartAnalytics(true, false)).toBe(true);
  });

  it("never starts without consent", () => {
    expect(canStartAnalytics(false, false)).toBe(false);
  });

  it("never starts in mocktails mode, even with consent stored from an earlier visit", () => {
    expect(canStartAnalytics(true, true)).toBe(false);
  });

  it("waits while the mode is unknown", () => {
    expect(canStartAnalytics(true, "unknown")).toBe(false);
  });
});
