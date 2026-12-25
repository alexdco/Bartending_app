import { describe, expect, it } from "vitest";
import {
  buildCollectionShareUrl,
  collectionErrorFromPostgres,
  isCollectionId,
  validateCollectionName,
} from "./collections";
import { isShareToken } from "./shareLinks";

describe("validateCollectionName", () => {
  it("trims and accepts 1 to 60 characters", () => {
    expect(validateCollectionName("  Summer  ")).toEqual({ ok: true, name: "Summer" });
    expect(validateCollectionName("x".repeat(60))).toEqual({ ok: true, name: "x".repeat(60) });
  });

  it("rejects an empty or blank name", () => {
    expect(validateCollectionName("")).toEqual({ ok: false, error: "empty_name" });
    expect(validateCollectionName("   ")).toEqual({ ok: false, error: "empty_name" });
  });

  it("rejects more than 60 characters after trimming", () => {
    expect(validateCollectionName("x".repeat(61))).toEqual({ ok: false, error: "name_too_long" });
    expect(validateCollectionName(` ${"x".repeat(60)} `).ok).toBe(true);
  });

  it("counts characters as code points like Postgres char_length", () => {
    expect(validateCollectionName("🍹".repeat(60)).ok).toBe(true);
    expect(validateCollectionName("🍹".repeat(61))).toEqual({ ok: false, error: "name_too_long" });
  });
});

describe("collectionErrorFromPostgres", () => {
  it.each([
    [{ code: "P0001", message: "collection_limit" }, "collection_limit"],
    [{ code: "P0001", message: "collection_recipe_limit" }, "collection_recipe_limit"],
    [{ code: "P0001", message: "sign_in_required" }, "sign_in_required"],
    [{ code: "P0001", message: "not_found" }, "not_found"],
    [{ code: "P0001", message: "own_collection" }, "own_collection"],
    [{ code: "P0001", message: "invalid_action" }, "unknown"],
    [{ code: "23505", message: "duplicate key" }, "duplicate_name"],
    [{ code: "23514", message: "check" }, "invalid_name"],
    [{ code: "23503", message: "fk" }, "not_found"],
    [{ code: "42501", message: "denied" }, "unknown"],
    [new Error("network"), "unknown"],
    [null, "unknown"],
  ])("maps %j to %s", (error, expected) => {
    expect(collectionErrorFromPostgres(error)).toBe(expected);
  });
});

describe("buildCollectionShareUrl", () => {
  it("joins origin, locale, and token", () => {
    expect(buildCollectionShareUrl("https://example.com", "en", "abcdefghijklmnopqrstuv")).toBe(
      "https://example.com/en/c/abcdefghijklmnopqrstuv",
    );
  });

  it("drops trailing slashes on the origin", () => {
    expect(buildCollectionShareUrl("https://example.com//", "ja", "A_-bcdefghijklmnopqrst")).toBe(
      "https://example.com/ja/c/A_-bcdefghijklmnopqrst",
    );
  });
});

describe("isShareToken and isCollectionId", () => {
  it("accepts only 22 base64url characters", () => {
    expect(isShareToken("abcdefghijklmnopqrstu_")).toBe(true);
    expect(isShareToken("abcdefghijklmnopqrstu")).toBe(false);
    expect(isShareToken("abcdefghijklmnopqrstu+")).toBe(false);
  });

  it("accepts only uuids", () => {
    expect(isCollectionId("1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe(true);
    expect(isCollectionId("not-a-uuid")).toBe(false);
  });
});
