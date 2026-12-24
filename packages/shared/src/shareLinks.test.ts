import { describe, expect, it } from "vitest";
import { buildCollectionShareUrl } from "./collections";
import { buildPartyPlanShareUrl, buildShareUrl, isShareToken } from "./shareLinks";

const TOKEN = "abcdefghijklmnopqrstuv";

describe("buildShareUrl", () => {
  it("builds a collection link under /c/ and a plan link under /p/ (spec 0089 AC-1)", () => {
    expect(buildShareUrl("https://example.com", "en", "c", TOKEN)).toBe(
      `https://example.com/en/c/${TOKEN}`,
    );
    expect(buildShareUrl("https://example.com", "fr", "p", TOKEN)).toBe(
      `https://example.com/fr/p/${TOKEN}`,
    );
  });

  it("keeps both wrappers equal to the shared builder", () => {
    expect(buildCollectionShareUrl("https://example.com", "ja", TOKEN)).toBe(
      buildShareUrl("https://example.com", "ja", "c", TOKEN),
    );
    expect(buildPartyPlanShareUrl("https://example.com//", "ko", TOKEN)).toBe(
      `https://example.com/ko/p/${TOKEN}`,
    );
  });
});

describe("isShareToken", () => {
  it("accepts exactly 22 base64url characters", () => {
    expect(isShareToken("A_-bcdefghijklmnopqrst")).toBe(true);
    expect(isShareToken(TOKEN.slice(1))).toBe(false);
    expect(isShareToken(`${TOKEN}w`)).toBe(false);
    expect(isShareToken("abcdefghijklmnopqrstu+")).toBe(false);
  });
});
