import { describe, expect, it } from "vitest";

import {
  ANDROID_CERT_FINGERPRINT_PATTERN,
  ANDROID_CERT_FINGERPRINTS,
  APPLE_TEAM_ID,
  APPLE_TEAM_ID_PATTERN,
  buildAppleAppSiteAssociation,
  buildAssetLinks,
  parseSharedRecipeLink,
  SHARED_LINK_HOSTS,
  sharedAppLinkPathPrefixes,
  sharedCreatorPathPrefixes,
  sharedRecipePathPrefixes,
  toAppPath,
} from "./appLinks";
import { buildRecipeLinkOpenedEvent } from "./analytics";
import { BRAND_BUNDLE_ID } from "./brand";
import { SUPPORTED_LOCALES } from "./locale";

const ID = "0b9f3c1e-6a2d-4c8e-9f10-1a2b3c4d5e6f";
const HOSTS = SHARED_LINK_HOSTS;
const FINGERPRINT = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0"))
  .join(":")
  .toUpperCase();

const recipe = (mocktail = false) => ({ kind: "recipe", id: ID, mocktail }) as const;
const home = { kind: "home" } as const;
const PUBLIC_ID = "ab2cd3ef4g";
const creator = { kind: "creator", publicId: PUBLIC_ID } as const;

describe("parseSharedRecipeLink", () => {
  it.each([
    [`https://cocktailist.bar/en/recipes/negroni-${ID}`, recipe()],
    [`https://www.cocktailist.bar/fr/recipes/negroni-${ID}`, recipe()],
    [`https://cocktailist-five.vercel.app/zh/recipes/negroni-${ID}`, recipe()],
    [`https://COCKTAILIST.BAR/en/recipes/negroni-${ID}`, recipe()],
    [`https://cocktailist.bar:443/en/recipes/negroni-${ID}`, recipe()],
    [`https://cocktailist.bar/en/recipes/negroni-${ID}/`, recipe()],
    [`https://cocktailist.bar/en/recipes/wrong-name-${ID}`, recipe()],
    [`https://cocktailist.bar/en/recipes/negroni-${ID.toUpperCase()}`, recipe()],
  ])("opens the recipe for %s (AC-1, AC-6, AC-8)", (url, expected) => {
    expect(parseSharedRecipeLink(url, HOSTS)).toEqual(expected);
  });

  it("keeps mocktail=1 and drops every other parameter and the fragment (AC-7)", () => {
    const base = `https://cocktailist.bar/en/recipes/negroni-${ID}`;
    expect(parseSharedRecipeLink(`${base}?mocktail=1`, HOSTS)).toEqual(recipe(true));
    expect(parseSharedRecipeLink(`${base}?utm_source=x&mocktail=1#top`, HOSTS)).toEqual(
      recipe(true),
    );
    expect(parseSharedRecipeLink(`${base}?mocktail=0`, HOSTS)).toEqual(recipe(false));
    expect(parseSharedRecipeLink(`${base}?version=abc#mocktail=1`, HOSTS)).toEqual(recipe(false));
  });

  it.each([
    "https://cocktailist.bar/en/recipes/negroni",
    `https://cocktailist.bar/xx/recipes/negroni-${ID}`,
    `https://cocktailist.bar/en/learn/recipes/negroni-${ID}`,
    `https://cocktailist.bar/recipes/negroni-${ID}`,
    "https://cocktailist.bar/en",
    "https://cocktailist.bar",
  ])("sends a link on our host it can't place to Home: %s (AC-8)", (url) => {
    expect(parseSharedRecipeLink(url, HOSTS)).toEqual(home);
  });

  it.each([
    `http://cocktailist.bar/en/recipes/negroni-${ID}`,
    `https://example.com/en/recipes/negroni-${ID}`,
    `https://evil.cocktailist.bar.example.com/en/recipes/negroni-${ID}`,
    "cocktailist://auth/callback?code=abc",
    `cocktailist://recipe/${ID}`,
    `exp://127.0.0.1:8081/--/recipe/${ID}`,
    "/auth/callback",
    `/recipe/${ID}`,
    "/en/recipes/negroni",
    "",
  ])("leaves anything else alone: %s (AC-10)", (url) => {
    expect(parseSharedRecipeLink(url, HOSTS)).toBeNull();
  });

  it("accepts a bare recipe path, in case Expo hands over only the path", () => {
    expect(parseSharedRecipeLink(`/fr/recipes/negroni-${ID}?mocktail=1`, HOSTS)).toEqual(
      recipe(true),
    );
  });
});

describe("parseSharedRecipeLink creator links (spec 0110 AC-16)", () => {
  it.each([
    [`https://cocktailist.bar/en/creators/${PUBLIC_ID}`],
    [`https://www.cocktailist.bar/ja/creators/${PUBLIC_ID}/`],
    [`https://cocktailist-five.vercel.app/ru/creators/${PUBLIC_ID}?mocktail=1#top`],
  ])("opens the creator screen for %s", (url) => {
    expect(parseSharedRecipeLink(url, HOSTS)).toEqual(creator);
  });

  it.each([
    "https://cocktailist.bar/en/creators/",
    "https://cocktailist.bar/en/creators/tooshort",
    "https://cocktailist.bar/en/creators/AB2CD3EF4G",
    "https://cocktailist.bar/en/creators/ab2cd3ef4l",
    `https://cocktailist.bar/xx/creators/${PUBLIC_ID}`,
    `https://cocktailist.bar/en/learn/creators/${PUBLIC_ID}`,
    `https://cocktailist.bar/en/creators/${PUBLIC_ID}/recipes`,
  ])("sends a creator link it can't place to Home: %s", (url) => {
    expect(parseSharedRecipeLink(url, HOSTS)).toEqual(home);
  });

  it("accepts a bare creator path, and leaves a bad one alone", () => {
    expect(parseSharedRecipeLink(`/fr/creators/${PUBLIC_ID}`, HOSTS)).toEqual(creator);
    expect(parseSharedRecipeLink("/fr/creators/nope", HOSTS)).toBeNull();
    expect(parseSharedRecipeLink(`/creator/${PUBLIC_ID}`, HOSTS)).toBeNull();
  });
});

describe("toAppPath", () => {
  it("routes a creator link to the creator screen (spec 0110 AC-16)", () => {
    expect(toAppPath(creator)).toBe(`/creator/${PUBLIC_ID}`);
  });

  it("routes to Home or the recipe screen, with the mocktail flag (AC-7, AC-8)", () => {
    expect(toAppPath(home)).toBe("/");
    expect(toAppPath(recipe())).toBe(`/recipe/${ID}`);
    expect(toAppPath(recipe(true))).toBe(`/recipe/${ID}?mocktail=1`);
  });
});

describe("sharedRecipePathPrefixes", () => {
  it("gives one exact prefix per supported locale, no wildcard (AC-5)", () => {
    const prefixes = sharedRecipePathPrefixes();
    expect(prefixes).toHaveLength(SUPPORTED_LOCALES.length);
    expect(prefixes).toContain("/en/recipes/");
    expect(prefixes).toContain("/zh/recipes/");
    expect(prefixes.every((prefix) => !prefix.includes("*"))).toBe(true);
  });
});

describe("sharedCreatorPathPrefixes", () => {
  it("gives one exact prefix per supported locale, no wildcard (spec 0110 AC-16)", () => {
    const prefixes = sharedCreatorPathPrefixes();
    expect(prefixes).toHaveLength(SUPPORTED_LOCALES.length);
    expect(prefixes).toContain("/en/creators/");
    expect(prefixes).toContain("/zh/creators/");
    expect(prefixes.every((prefix) => !prefix.includes("*"))).toBe(true);
  });

  it("is claimed alongside the recipe prefixes", () => {
    expect(sharedAppLinkPathPrefixes()).toEqual([
      ...sharedRecipePathPrefixes(),
      ...sharedCreatorPathPrefixes(),
    ]);
  });
});

describe("association files", () => {
  it("builds the Apple file with one component per locale (AC-4)", () => {
    expect(
      buildAppleAppSiteAssociation("ABCDE12345", BRAND_BUNDLE_ID, ["/en/recipes/", "/fr/recipes/"]),
    ).toEqual({
      applinks: {
        details: [
          {
            appIDs: ["ABCDE12345.com.cocktailist.app"],
            components: [{ "/": "/en/recipes/*" }, { "/": "/fr/recipes/*" }],
          },
        ],
      },
    });
  });

  it("builds the Android file with every fingerprint (AC-4)", () => {
    expect(buildAssetLinks(BRAND_BUNDLE_ID, [FINGERPRINT])).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "com.cocktailist.app",
          sha256_cert_fingerprints: [FINGERPRINT],
        },
      },
    ]);
  });

  it("gives no body while the IDs are unset, so the routes serve 404 (AC-4)", () => {
    expect(buildAppleAppSiteAssociation(null, BRAND_BUNDLE_ID, sharedRecipePathPrefixes())).toBe(
      null,
    );
    expect(buildAssetLinks(BRAND_BUNDLE_ID, [])).toBeNull();
  });

  it("holds well formed IDs once they are pasted in (AC-4)", () => {
    if (APPLE_TEAM_ID !== null) {
      expect(APPLE_TEAM_ID).toMatch(APPLE_TEAM_ID_PATTERN);
    }
    ANDROID_CERT_FINGERPRINTS.forEach((fingerprint) => {
      expect(fingerprint).toMatch(ANDROID_CERT_FINGERPRINT_PATTERN);
    });
    expect(new Set(ANDROID_CERT_FINGERPRINTS).size).toBe(ANDROID_CERT_FINGERPRINTS.length);
  });

  it("checks the format patterns themselves", () => {
    expect(FINGERPRINT).toMatch(ANDROID_CERT_FINGERPRINT_PATTERN);
    expect(FINGERPRINT.toLowerCase()).not.toMatch(ANDROID_CERT_FINGERPRINT_PATTERN);
    expect("ABCDE12345").toMatch(APPLE_TEAM_ID_PATTERN);
    expect("abcde12345").not.toMatch(APPLE_TEAM_ID_PATTERN);
  });
});

describe("buildRecipeLinkOpenedEvent", () => {
  it("carries exactly recipe_id and platform (AC-11)", () => {
    const wider = { recipe_id: ID, platform: "android", extra: "x" } as const;
    expect(buildRecipeLinkOpenedEvent(wider)).toEqual({
      name: "recipe_link_opened",
      properties: { recipe_id: ID, platform: "android" },
    });
  });
});
