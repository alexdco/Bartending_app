import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  beforeRecipeIdFor,
  buildCollectionShareUrl,
  collectionErrorFromPostgres,
  isCollectionId,
  moveCollectionRecipe,
  moveListItem,
  validateCollectionName,
} from "./collections";
import type { Database } from "./database.types";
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

describe("moveListItem (spec 0112)", () => {
  const list = ["a", "b", "c", "d"] as const;

  it("moves an item down and up without touching the input", () => {
    expect(moveListItem(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveListItem(list, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });

  it("returns the same list for a no op or an out of range index", () => {
    expect(moveListItem(list, 1, 1)).toBe(list);
    expect(moveListItem(list, -1, 2)).toBe(list);
    expect(moveListItem(list, 0, 4)).toBe(list);
  });
});

describe("beforeRecipeIdFor (spec 0112 Value sourcing)", () => {
  const visible = ["a", "b", "c", "d"];

  it("moving to the top names the old first drink", () => {
    expect(beforeRecipeIdFor(visible, "c", 0)).toEqual({ kind: "move", beforeRecipeId: "a" });
  });

  it("moving into the middle names the drink right after the new spot", () => {
    expect(beforeRecipeIdFor(visible, "a", 2)).toEqual({ kind: "move", beforeRecipeId: "d" });
    expect(beforeRecipeIdFor(visible, "d", 1)).toEqual({ kind: "move", beforeRecipeId: "b" });
  });

  it("moving to the end sends null", () => {
    expect(beforeRecipeIdFor(visible, "b", 3)).toEqual({ kind: "move", beforeRecipeId: null });
  });

  it("Move down on the second to last row sends null", () => {
    expect(beforeRecipeIdFor(visible, "c", 3)).toEqual({ kind: "move", beforeRecipeId: null });
  });

  it("sends nothing when the drink stays put or is unknown", () => {
    expect(beforeRecipeIdFor(visible, "b", 1)).toEqual({ kind: "none" });
    expect(beforeRecipeIdFor(visible, "z", 0)).toEqual({ kind: "none" });
    expect(beforeRecipeIdFor(visible, "a", 4)).toEqual({ kind: "none" });
    expect(beforeRecipeIdFor(visible, "a", -1)).toEqual({ kind: "none" });
  });

  it("only names visible drinks, so hidden ones keep their place (AC-8)", () => {
    // Stored: m1, alcoholic, m2. Mocktails mode shows m1, m2.
    expect(beforeRecipeIdFor(["m1", "m2"], "m2", 0)).toEqual({
      kind: "move",
      beforeRecipeId: "m1",
    });
  });
});

describe("moveCollectionRecipe (spec 0112)", () => {
  function clientReturning(error: { code: string; message: string } | null) {
    const rpc = vi.fn().mockResolvedValue({ data: null, error });
    return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
  }

  it("sends the neighbor, or leaves it out for the end", async () => {
    const { client, rpc } = clientReturning(null);
    await expect(moveCollectionRecipe(client, "c1", "r1", "r2")).resolves.toEqual({
      ok: true,
      value: null,
    });
    expect(rpc).toHaveBeenCalledWith("move_collection_recipe", {
      p_collection_id: "c1",
      p_recipe_id: "r1",
      p_before_recipe_id: "r2",
    });
    await moveCollectionRecipe(client, "c1", "r1", null);
    expect(rpc).toHaveBeenLastCalledWith("move_collection_recipe", {
      p_collection_id: "c1",
      p_recipe_id: "r1",
    });
  });

  it("maps not_found and reads everything else as unknown", async () => {
    const notFound = await moveCollectionRecipe(
      clientReturning({ code: "P0001", message: "not_found" }).client,
      "c1",
      "r1",
      null,
    );
    expect(notFound).toMatchObject({ ok: false, error: "not_found" });

    for (const code of ["23505", "40P01", "PGRST202"]) {
      const result = await moveCollectionRecipe(
        clientReturning({ code, message: "boom" }).client,
        "c1",
        "r1",
        null,
      );
      expect(result).toMatchObject({ ok: false, error: "unknown" });
    }
  });
});
