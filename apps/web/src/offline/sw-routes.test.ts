import { describe, expect, it } from "vitest";
import {
  classifyRequest,
  imageSourceUrl,
  imagesToEvict,
  offlineCacheNames,
  type RequestFacts,
} from "./sw-routes";

const ORIGIN = "https://cocktailist.app";
const BUCKET = "https://ctuzjhhpnkkhooneporu.supabase.co/storage/v1/object/public";
const HERO = `${BUCKET}/recipe-images/catalog/abc/1234-hero.webp`;
const COMMENT_PHOTO = `${BUCKET}/comment-photos/u/photo.jpg`;
const COCKTAILDB = "https://www.thecocktaildb.com/images/media/drink/abc.jpg";

const optimized = (url: string) =>
  `${ORIGIN}/_next/image?url=${encodeURIComponent(url)}&w=828&q=75`;

const facts = (url: string, overrides: Partial<RequestFacts> = {}): RequestFacts => ({
  method: "GET",
  url,
  mode: "no-cors",
  rscHeader: null,
  ...overrides,
});

describe("imageSourceUrl (AC-15)", () => {
  it("keys an optimizer request by its source URL, ignoring w and q", () => {
    expect(imageSourceUrl(optimized(HERO), ORIGIN)).toBe(HERO);
    expect(
      imageSourceUrl(`${ORIGIN}/_next/image?url=${encodeURIComponent(HERO)}&w=64&q=50`, ORIGIN),
    ).toBe(HERO);
  });

  it("keeps direct photos from TheCocktailDB and the recipe-images bucket", () => {
    expect(imageSourceUrl(COCKTAILDB, ORIGIN)).toBe(COCKTAILDB);
    expect(imageSourceUrl(HERO, ORIGIN)).toBe(HERO);
  });

  it("never keeps comment photos, directly or through the optimizer", () => {
    expect(imageSourceUrl(COMMENT_PHOTO, ORIGIN)).toBeNull();
    expect(imageSourceUrl(optimized(COMMENT_PHOTO), ORIGIN)).toBeNull();
  });

  it("never keeps an unlisted host", () => {
    expect(imageSourceUrl("https://i.imgur.com/abc.jpg", ORIGIN)).toBeNull();
    expect(imageSourceUrl(optimized("https://i.imgur.com/abc.jpg"), ORIGIN)).toBeNull();
  });

  it("resolves a same origin optimizer source against the origin", () => {
    expect(imageSourceUrl(`${ORIGIN}/_next/image?url=%2Fhero.png&w=64&q=75`, ORIGIN)).toBe(
      `${ORIGIN}/hero.png`,
    );
  });

  it("rejects same origin paths other than the optimizer", () => {
    expect(imageSourceUrl(`${ORIGIN}/api/whatever.png`, ORIGIN)).toBeNull();
  });
});

describe("classifyRequest images and placeholder (AC-15)", () => {
  it("routes allowlisted photos to the image route", () => {
    expect(classifyRequest(facts(COCKTAILDB), ORIGIN)).toBe("image");
    expect(classifyRequest(facts(optimized(HERO)), ORIGIN)).toBe("image");
  });

  it("leaves comment photos and non GET image requests alone", () => {
    expect(classifyRequest(facts(COMMENT_PHOTO), ORIGIN)).toBe("other");
    expect(classifyRequest(facts(COCKTAILDB, { method: "POST" }), ORIGIN)).toBe("other");
  });

  it("keeps the recipe placeholder with the static assets", () => {
    expect(classifyRequest(facts(`${ORIGIN}/recipe-placeholder.svg`), ORIGIN)).toBe("static");
  });
});

describe("imagesToEvict (AC-13)", () => {
  it("removes the oldest entries past the cap", () => {
    expect(imagesToEvict(["a", "b", "c", "d"], 2)).toEqual(["a", "b"]);
  });

  it("removes nothing at or under the cap", () => {
    expect(imagesToEvict(["a", "b"], 2)).toEqual([]);
    expect(imagesToEvict([], 100)).toEqual([]);
  });
});

describe("offlineCacheNames (spec 0086 AC-19)", () => {
  it("picks only the caches this feature owns", () => {
    expect(
      offlineCacheNames([
        "cocktailist-pages-abc",
        "cocktailist-static",
        "cocktailist-images-v1",
        "next-data",
        "other-cocktailist-pages",
      ]),
    ).toEqual(["cocktailist-pages-abc", "cocktailist-static", "cocktailist-images-v1"]);
  });
});
