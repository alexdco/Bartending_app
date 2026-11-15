import { describe, expect, it } from "vitest";

import sample from "./eas-metadata.sample.json";
import { STORE_LISTINGS } from "./listing";
import { buildPlayCopy, buildStoreConfig, guardSiteUrl } from "./metadata";

const ORIGIN = "https://cocktailist.test";

describe("guardSiteUrl", () => {
  it.each([
    [undefined, "is not set"],
    ["", "is not set"],
    ["not a url", "is not a valid URL"],
    ["http://cocktailist.app", "is not https"],
    ["http://localhost:3000", "is not https"],
    ["https://localhost:3000", "points at localhost"],
    ["https://127.0.0.1", "is an IP address"],
    ["https://[::1]", "is an IP address"],
    ["https://foo.vercel.app", "is a Vercel preview host"],
    ["https://www.example.com", "is a placeholder example host"],
    ["https://bartendingapp.example.com", "is a placeholder example host"],
  ])("rejects %s", (raw, reason) => {
    const result = guardSiteUrl(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain(reason);
  });

  it("accepts a real origin and drops the trailing slash", () => {
    expect(guardSiteUrl("https://Cocktailist.app/")).toEqual({
      ok: true,
      origin: "https://cocktailist.app",
    });
  });
});

describe("buildStoreConfig", () => {
  const config = buildStoreConfig(STORE_LISTINGS, ORIGIN, { withReleaseNotes: true });

  it("matches the EAS Metadata sample's keys", () => {
    expect(Object.keys(config).sort()).toEqual(Object.keys(sample).sort());
    expect(Object.keys(config.apple).sort()).toEqual(Object.keys(sample.apple).sort());
    const sampleInfoKeys = Object.keys(sample.apple.info["en-US"]).sort();
    Object.values(config.apple.info).forEach((info) => {
      expect(Object.keys(info).sort()).toEqual(sampleInfoKeys);
    });
  });

  it("sets Food & Drink primary and Lifestyle secondary", () => {
    expect(config.apple.categories).toEqual(["FOOD_AND_DRINK", "LIFESTYLE"]);
  });

  it("writes one App Store locale per listing, with URLs on the web locale segment", () => {
    expect(Object.keys(config.apple.info).sort()).toEqual(
      STORE_LISTINGS.map((listing) => listing.appStore.locale).sort(),
    );
    STORE_LISTINGS.forEach((listing) => {
      const info = config.apple.info[listing.appStore.locale];
      expect(info.marketingUrl).toBe(`${ORIGIN}/${listing.locale}`);
      expect(info.privacyPolicyUrl).toBe(`${ORIGIN}/${listing.locale}/privacy`);
      expect(info.supportUrl).toBe(`${ORIGIN}/${listing.locale}/privacy#contact`);
      expect(info.keywords).toEqual(listing.appStore.keywords);
    });
  });

  it("leaves release notes out unless asked", () => {
    const plain = buildStoreConfig(STORE_LISTINGS, ORIGIN, { withReleaseNotes: false });
    Object.values(plain.apple.info).forEach((info) => {
      expect(info).not.toHaveProperty("releaseNotes");
    });
  });
});

describe("buildPlayCopy", () => {
  it("has every Play field and tagged release notes per locale", () => {
    const copy = buildPlayCopy(STORE_LISTINGS);
    STORE_LISTINGS.forEach(({ play, releaseNotes }) => {
      expect(copy).toContain(`## ${play.locale}`);
      expect(copy).toContain(play.shortDescription);
      expect(copy).toContain(play.fullDescription);
      expect(copy).toContain(`<${play.locale}>\n${releaseNotes}\n</${play.locale}>`);
    });
  });
});
