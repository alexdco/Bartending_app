import { describe, expect, it } from "vitest";
import type { CreatorPage } from "@bartendingapp/shared";
import { buildCreatorJsonLd } from "./creator-json-ld";

const page: CreatorPage = {
  publicId: "abcdk23m9z",
  displayName: "Ana",
  contributorSince: "2026-11-01T10:00:00+00:00",
  recipeCount: 2,
  ratingAverage: 4.3,
  ratingCount: 3,
  commentCount: 1,
  isOwner: false,
  ownerStatus: null,
};

describe("buildCreatorJsonLd (spec 0110 AC-14)", () => {
  it("builds a ProfilePage about a Person", () => {
    const url = "https://example.test/en/creators/abcdk23m9z";
    expect(buildCreatorJsonLd(page, url)).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url,
      dateCreated: "2026-11-01T10:00:00+00:00",
      mainEntity: { "@type": "Person", name: "Ana", url, identifier: "abcdk23m9z" },
    });
  });

  it("has no JSON-LD without a screened name", () => {
    expect(buildCreatorJsonLd({ ...page, displayName: null }, "https://x.test")).toBeNull();
  });
});
