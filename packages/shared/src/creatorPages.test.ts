import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  appendCreatorRecipes,
  creatorErrorKind,
  creatorPagePath,
  creatorPageQueryKey,
  creatorRecipesQueryKey,
  fetchCreatorPage,
  fetchCreatorRecipes,
  fetchLiveCreatorPages,
  fetchMyCreatorPage,
  fetchRecipeCreatorPublicId,
  isCreatorPublicId,
  parseCreatorPageRow,
  parseCreatorRecipeRow,
  parseMyCreatorPageRow,
  setCreatorPageHidden,
  setHiddenErrorKind,
  type CreatorRecipe,
} from "./creatorPages";

const PUBLIC_ID = "abcdk23m9z";

const pageRow = {
  public_id: PUBLIC_ID,
  display_name: "Ana",
  contributor_since: "2026-11-01T10:00:00+00:00",
  recipe_count: 2,
  rating_average: 4.3,
  rating_count: 3,
  comment_count: 1,
  is_owner: false,
  owner_status: null,
};

const recipeRow = {
  id: "r1",
  name: "Sauer",
  base_name: "Sour",
  image_url: null,
  alcoholic_status: "alcoholic",
  rating_average: 4.5,
  rating_count: 2,
  created_at: "2026-12-01T10:00:00+00:00",
};

function rpcClient(result: { data: unknown; error: unknown } | Error) {
  const call = () => {
    if (result instanceof Error) throw result;
    return result;
  };
  const rpc = vi.fn(() => {
    const value = call();
    return Object.assign(Promise.resolve(value), { maybeSingle: () => Promise.resolve(value) });
  });
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("isCreatorPublicId", () => {
  it("accepts 10 characters from the alphabet", () => {
    expect(isCreatorPublicId(PUBLIC_ID)).toBe(true);
  });

  it("rejects confusable letters, digits, case, and length", () => {
    expect(isCreatorPublicId("abcdk23m9l")).toBe(false);
    expect(isCreatorPublicId("abcdk23m9o")).toBe(false);
    expect(isCreatorPublicId("abcdk23m90")).toBe(false);
    expect(isCreatorPublicId("abcdk23m91")).toBe(false);
    expect(isCreatorPublicId("ABCDK23M9Z")).toBe(false);
    expect(isCreatorPublicId("abcdk23m9")).toBe(false);
    expect(isCreatorPublicId("abcdk23m9zz")).toBe(false);
    expect(isCreatorPublicId(null)).toBe(false);
  });
});

describe("paths and keys", () => {
  it("builds the locale page path", () => {
    expect(creatorPagePath("es", PUBLIC_ID)).toBe(`/es/creators/${PUBLIC_ID}`);
  });

  it("keys the page and list by id and mocktails mode", () => {
    expect(creatorPageQueryKey(PUBLIC_ID, true)).toEqual(["creator", PUBLIC_ID, "page", true]);
    expect(creatorRecipesQueryKey(PUBLIC_ID, "en", false)).toEqual([
      "creator",
      PUBLIC_ID,
      "recipes",
      "en",
      false,
    ]);
  });
});

describe("parseCreatorPageRow", () => {
  it("maps a live row", () => {
    expect(parseCreatorPageRow(pageRow)).toEqual({
      publicId: PUBLIC_ID,
      displayName: "Ana",
      contributorSince: "2026-11-01T10:00:00+00:00",
      recipeCount: 2,
      ratingAverage: 4.3,
      ratingCount: 3,
      commentCount: 1,
      isOwner: false,
      ownerStatus: null,
    });
  });

  it("drops the average under the floor of 3", () => {
    expect(parseCreatorPageRow({ ...pageRow, rating_count: 2 })?.ratingAverage).toBeNull();
  });

  it("reads a numeric string average", () => {
    expect(parseCreatorPageRow({ ...pageRow, rating_average: "4.3" })?.ratingAverage).toBe(4.3);
  });

  it("keeps the owner status only for the owner", () => {
    expect(
      parseCreatorPageRow({ ...pageRow, is_owner: true, owner_status: "hidden" })?.ownerStatus,
    ).toBe("hidden");
    expect(parseCreatorPageRow({ ...pageRow, owner_status: "hidden" })?.ownerStatus).toBeNull();
    expect(
      parseCreatorPageRow({ ...pageRow, is_owner: true, owner_status: "bogus" })?.ownerStatus,
    ).toBeNull();
  });

  it("allows a missing name only for the owner", () => {
    expect(parseCreatorPageRow({ ...pageRow, display_name: null })).toBeNull();
    expect(
      parseCreatorPageRow({ ...pageRow, display_name: null, is_owner: true })?.displayName,
    ).toBeNull();
  });

  it("rejects malformed rows", () => {
    expect(parseCreatorPageRow(null)).toBeNull();
    expect(parseCreatorPageRow({ ...pageRow, public_id: "nope" })).toBeNull();
    expect(parseCreatorPageRow({ ...pageRow, recipe_count: -1 })).toBeNull();
    expect(parseCreatorPageRow({ ...pageRow, is_owner: "no" })).toBeNull();
  });
});

describe("parseCreatorRecipeRow", () => {
  it("maps a card row", () => {
    expect(parseCreatorRecipeRow(recipeRow)).toEqual({
      id: "r1",
      name: "Sauer",
      baseName: "Sour",
      imageUrl: null,
      alcoholicStatus: "alcoholic",
      ratingAverage: 4.5,
      ratingCount: 2,
      createdAt: "2026-12-01T10:00:00+00:00",
    });
  });

  it("has no average with no ratings", () => {
    expect(
      parseCreatorRecipeRow({ ...recipeRow, rating_count: 0, rating_average: null })?.ratingAverage,
    ).toBeNull();
  });

  it("rejects malformed rows", () => {
    expect(parseCreatorRecipeRow({ ...recipeRow, id: 1 })).toBeNull();
    expect(parseCreatorRecipeRow({ ...recipeRow, rating_count: 1.5 })).toBeNull();
  });
});

describe("appendCreatorRecipes", () => {
  it("dedupes by id across pages, keeping the first copy", () => {
    const a = parseCreatorRecipeRow(recipeRow) as CreatorRecipe;
    const b = { ...a, id: "r2" };
    const repeat = { ...a, name: "later copy" };
    expect(appendCreatorRecipes([a], [repeat, b])).toEqual([a, b]);
  });
});

describe("creatorErrorKind", () => {
  it("reads an error with a SQLSTATE as unknown", () => {
    expect(creatorErrorKind({ code: "42501", message: "denied" })).toBe("unknown");
  });

  it("reads a fetch failure as network", () => {
    expect(creatorErrorKind(new TypeError("Failed to fetch"))).toBe("network");
    expect(creatorErrorKind({ code: "", message: "TypeError: Failed to fetch" })).toBe("network");
  });
});

describe("fetchCreatorPage", () => {
  it("returns the page", async () => {
    const { client, rpc } = rpcClient({ data: pageRow, error: null });
    const result = await fetchCreatorPage(client, PUBLIC_ID, true);
    expect(result.ok && result.value.displayName).toBe("Ana");
    expect(rpc).toHaveBeenCalledWith("get_creator_page", {
      p_public_id: PUBLIC_ID,
      p_mocktails_only: true,
    });
  });

  it("maps zero rows to not_found", async () => {
    const { client } = rpcClient({ data: null, error: null });
    expect(await fetchCreatorPage(client, PUBLIC_ID)).toEqual({ ok: false, error: "not_found" });
  });

  it("answers a malformed id as not_found without a request", async () => {
    const { client, rpc } = rpcClient({ data: pageRow, error: null });
    expect(await fetchCreatorPage(client, "bad")).toEqual({ ok: false, error: "not_found" });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps a failed load apart from not found", async () => {
    const thrown = rpcClient(new TypeError("Failed to fetch"));
    expect((await fetchCreatorPage(thrown.client, PUBLIC_ID)).ok).toBe(false);
    const result = await fetchCreatorPage(thrown.client, PUBLIC_ID);
    expect(!result.ok && result.error).toBe("network");
  });
});

describe("fetchCreatorRecipes", () => {
  it("sends the page window and parses rows, skipping bad ones", async () => {
    const { client, rpc } = rpcClient({ data: [recipeRow, { id: 2 }], error: null });
    const result = await fetchCreatorRecipes(client, {
      publicId: PUBLIC_ID,
      locale: "es",
      offset: 20,
    });
    expect(result.ok && result.value.map((r) => r.id)).toEqual(["r1"]);
    expect(rpc).toHaveBeenCalledWith("fetch_creator_recipes", {
      p_public_id: PUBLIC_ID,
      p_locale: "es",
      p_page_limit: 20,
      p_page_offset: 20,
      p_mocktails_only: false,
    });
  });

  it("returns the error kind on failure", async () => {
    const { client } = rpcClient({ data: null, error: { code: "XX000", message: "boom" } });
    const result = await fetchCreatorRecipes(client, {
      publicId: PUBLIC_ID,
      locale: "en",
      offset: 0,
    });
    expect(!result.ok && result.error).toBe("unknown");
  });
});

describe("fetchRecipeCreatorPublicId", () => {
  it("returns the id or null", async () => {
    expect(
      await fetchRecipeCreatorPublicId(rpcClient({ data: PUBLIC_ID, error: null }).client, "r1"),
    ).toEqual({ ok: true, value: PUBLIC_ID });
    expect(
      await fetchRecipeCreatorPublicId(rpcClient({ data: null, error: null }).client, "r1"),
    ).toEqual({ ok: true, value: null });
  });
});

describe("owner controls", () => {
  it("parses the owner's row and rejects a bad status", () => {
    expect(parseMyCreatorPageRow({ public_id: PUBLIC_ID, hidden: true, status: "hidden" })).toEqual(
      {
        publicId: PUBLIC_ID,
        hidden: true,
        status: "hidden",
      },
    );
    expect(
      parseMyCreatorPageRow({ public_id: PUBLIC_ID, hidden: true, status: "nope" }),
    ).toBeNull();
  });

  it("reads no row as no creator page", async () => {
    const { client } = rpcClient({ data: null, error: null });
    expect(await fetchMyCreatorPage(client)).toEqual({ ok: true, value: null });
  });

  it("saves and echoes the hidden value", async () => {
    const { client, rpc } = rpcClient({ data: { hidden: true }, error: null });
    expect(await setCreatorPageHidden(client, true)).toEqual({ ok: true, hidden: true });
    expect(rpc).toHaveBeenCalledWith("set_creator_page_hidden", { p_hidden: true });
  });

  it("maps the write's expected errors", () => {
    expect(setHiddenErrorKind({ code: "P0001", message: "anonymous_not_allowed" })).toBe(
      "anonymous_not_allowed",
    );
    expect(setHiddenErrorKind({ code: "P0001", message: "no_creator_page" })).toBe(
      "no_creator_page",
    );
    expect(setHiddenErrorKind({ code: "P0001", message: "other" })).toBe("unknown");
    expect(setHiddenErrorKind(new TypeError("Failed to fetch"))).toBe("network");
  });

  it("returns a failed save with its kind", async () => {
    const { client } = rpcClient({
      data: null,
      error: { code: "P0001", message: "no_creator_page" },
    });
    const result = await setCreatorPageHidden(client, false);
    expect(!result.ok && result.error).toBe("no_creator_page");
  });
});

describe("fetchLiveCreatorPages", () => {
  it("keeps patterned ids and their dates", async () => {
    const { client } = rpcClient({
      data: [
        { public_id: PUBLIC_ID, last_modified: "2026-12-01T00:00:00+00:00" },
        { public_id: "bad", last_modified: null },
      ],
      error: null,
    });
    expect(await fetchLiveCreatorPages(client)).toEqual({
      ok: true,
      value: [{ publicId: PUBLIC_ID, lastModified: "2026-12-01T00:00:00+00:00" }],
    });
  });
});
