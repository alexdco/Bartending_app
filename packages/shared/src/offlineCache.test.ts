import { describe, expect, it } from "vitest";
import {
  createPersistFilter,
  dropExpiredRecipeDetails,
  FAVORITE_REFRESH_AGE_MS,
  idsDueForPrefetch,
  isDataHoldingQuery,
  settledInBatches,
  isSuccessfulQuery,
  keepNewestLocalePerRecipe,
  ownerChange,
  parseOfflineFavorites,
  pickSavedDetail,
  savedDetailEntry,
  savedRecipeList,
  restorableClient,
  supabaseAuthStorageKey,
  userIdFromStoredSession,
  type KeyPath,
  type PersistableQuery,
} from "./offlineCache";

const PATHS: readonly KeyPath[] = [["recipes", "detail"], ["glossary"]];
const USER_PATHS: readonly KeyPath[] = [["recipes", "detail"]];
const DAY = 24 * 60 * 60 * 1000;

const query = (
  queryKey: readonly unknown[],
  state: PersistableQuery["state"] = { status: "success", data: {} },
): PersistableQuery => ({ queryKey, state });

const client = (...queries: PersistableQuery[]) => ({
  timestamp: 0,
  buster: "",
  clientState: { queries, mutations: [] },
});

describe("createPersistFilter (spec 0114 AC-4)", () => {
  const filter = (keep: ReadonlySet<string> | null) =>
    createPersistFilter(PATHS, () => keep, isDataHoldingQuery);

  it("saves a recipe detail only while its ID is in the keep set", () => {
    expect(filter(new Set(["a"]))(query(["recipes", "detail", "a", "en"]))).toBe(true);
    expect(filter(new Set(["a"]))(query(["recipes", "detail", "b", "en"]))).toBe(false);
  });

  it("prunes no recipe detail before the keep set has loaded", () => {
    expect(filter(null)(query(["recipes", "detail", "b", "en"]))).toBe(true);
  });

  it("never saves other recipes keys, or keys off the persisted paths", () => {
    expect(filter(null)(query(["recipes", "search", "gin"]))).toBe(false);
    expect(filter(null)(query(["comments", "a"]))).toBe(false);
    expect(filter(null)(query(["glossary", "en"]))).toBe(true);
  });

  it("keeps a query that holds data after a failed refetch, but never a null detail", () => {
    const failedWithData = { status: "error", data: { id: "a" } };
    expect(filter(null)(query(["recipes", "detail", "a", "en"], failedWithData))).toBe(true);
    expect(
      filter(null)(query(["recipes", "detail", "a", "en"], { status: "success", data: null })),
    ).toBe(false);
    expect(filter(null)(query(["glossary", "en"], { status: "pending", data: undefined }))).toBe(
      false,
    );
  });

  it("keeps web's rule: only a success is saved", () => {
    const web = createPersistFilter(PATHS, () => new Set(["a"]), isSuccessfulQuery);
    expect(web(query(["recipes", "detail", "a", "en"], { status: "error", data: {} }))).toBe(false);
  });
});

describe("dropExpiredRecipeDetails (spec 0114 AC-2)", () => {
  it("drops a recipe detail older than the max age and keeps a newer one and other keys", () => {
    const now = 100 * DAY;
    const old = query(["recipes", "detail", "old", "en"], {
      status: "success",
      data: {},
      dataUpdatedAt: now - 31 * DAY,
    });
    const fresh = query(["recipes", "detail", "new", "en"], {
      status: "success",
      data: {},
      dataUpdatedAt: now - DAY,
    });
    const glossary = query(["glossary", "en"], { status: "success", data: {}, dataUpdatedAt: 0 });
    const result = dropExpiredRecipeDetails(client(old, fresh, glossary), now, 30 * DAY);
    expect(result.clientState.queries).toEqual([fresh, glossary]);
  });
});

describe("restorableClient (spec 0086 AC-16, spec 0114 AC-13)", () => {
  const stored = {
    client: client(query(["recipes", "detail", "a", "en"]), query(["glossary", "en"])),
    userId: "u1",
  };

  it("keeps user entries for the stamped user and drops them for another", () => {
    const options = { dropWhenUnknown: false };
    expect(restorableClient(stored, "u1", USER_PATHS, options)).toBe(stored.client);
    expect(restorableClient(stored, "u2", USER_PATHS, options).clientState.queries).toHaveLength(1);
  });

  it("keeps user entries for an unknown user only when asked to", () => {
    expect(restorableClient(stored, null, USER_PATHS, { dropWhenUnknown: false })).toBe(
      stored.client,
    );
    expect(
      restorableClient(stored, null, USER_PATHS, { dropWhenUnknown: true }).clientState.queries,
    ).toHaveLength(1);
  });
});

describe("keepNewestLocalePerRecipe (spec 0114 AC-4)", () => {
  const detail = (id: string, locale: string, dataUpdatedAt: number) =>
    query(["recipes", "detail", id, locale], { status: "success", data: {}, dataUpdatedAt });

  it("keeps only the newest locale copy of each recipe", () => {
    const kept = keepNewestLocalePerRecipe(
      client(detail("a", "es", 1), detail("a", "en", 5), detail("b", "fr", 2), query(["glossary"])),
    ).clientState.queries.map((q) => q.queryKey);
    expect(kept).toEqual([
      ["recipes", "detail", "a", "en"],
      ["recipes", "detail", "b", "fr"],
      ["glossary"],
    ]);
  });

  it("keeps the first copy on a tie", () => {
    const kept = keepNewestLocalePerRecipe(client(detail("a", "es", 3), detail("a", "en", 3)));
    expect(kept.clientState.queries.map((q) => q.queryKey[3])).toEqual(["es"]);
  });
});

describe("stored session user (spec 0114 AC-13)", () => {
  it("names the key supabase-js stores its session under", () => {
    expect(supabaseAuthStorageKey("https://abcd.supabase.co")).toBe("sb-abcd-auth-token");
    expect(supabaseAuthStorageKey("not a url")).toBeNull();
  });

  it("reads the user ID with no refresh, and null when it can't", () => {
    expect(userIdFromStoredSession(JSON.stringify({ access_token: "x", user: { id: "u1" } }))).toBe(
      "u1",
    );
    expect(
      userIdFromStoredSession(JSON.stringify({ currentSession: { user: { id: "u2" } } })),
    ).toBe("u2");
    expect(userIdFromStoredSession(null)).toBeNull();
    expect(userIdFromStoredSession("{broken")).toBeNull();
    expect(userIdFromStoredSession(JSON.stringify({ user: {} }))).toBeNull();
  });
});

describe("ownerChange (spec 0114 AC-13)", () => {
  it("clears on SIGNED_OUT and on a different non null user", () => {
    expect(ownerChange("a", "SIGNED_OUT", null)).toEqual({ kind: "clear", nextOwner: null });
    expect(ownerChange("a", "SIGNED_IN", "b")).toEqual({ kind: "clear", nextOwner: "b" });
  });

  it("changes nothing for a null user or the same user (a guest upgrade keeps its ID)", () => {
    expect(ownerChange("a", "INITIAL_SESSION", null)).toEqual({ kind: "none" });
    expect(ownerChange("a", "USER_UPDATED", "a")).toEqual({ kind: "none" });
  });

  it("adopts the first known user when there is no stamp", () => {
    expect(ownerChange(null, "INITIAL_SESSION", "a")).toEqual({ kind: "adopt", owner: "a" });
  });
});

describe("parseOfflineFavorites (spec 0114 AC-5)", () => {
  it("reads a stored entry and caps it at 50 IDs", () => {
    const ids = Array.from({ length: 60 }, (_, i) => String(i));
    const parsed = parseOfflineFavorites(
      JSON.stringify({ ids, fetchedAt: "2027-01-01T00:00:00Z" }),
    );
    expect(parsed?.ids).toHaveLength(50);
    expect(parsed?.fetchedAt).toBe("2027-01-01T00:00:00Z");
  });

  it("is null when missing or malformed", () => {
    expect(parseOfflineFavorites(null)).toBeNull();
    expect(parseOfflineFavorites(JSON.stringify({ ids: [1] }))).toBeNull();
    expect(parseOfflineFavorites("nope")).toBeNull();
  });
});

describe("pickSavedDetail (spec 0114 AC-11)", () => {
  it("prefers the current locale, then English, then any saved locale", () => {
    const es = { locale: "es", detail: "es copy" };
    const en = { locale: "en", detail: "en copy" };
    const fr = { locale: "fr", detail: "fr copy" };
    expect(pickSavedDetail([en, es], "es")).toEqual({ detail: "es copy", locale: "es" });
    expect(pickSavedDetail([fr, en], "ja")).toEqual({ detail: "en copy", locale: "en" });
    expect(pickSavedDetail([fr], "ja")).toEqual({ detail: "fr copy", locale: "fr" });
  });

  it("never picks a copy with no data or null data", () => {
    expect(
      pickSavedDetail(
        [
          { locale: "es", detail: null },
          { locale: "en", detail: undefined },
        ],
        "es",
      ),
    ).toBeNull();
  });
});

describe("savedDetailEntry", () => {
  it("reads the ID and locale from a recipe detail key only", () => {
    expect(savedDetailEntry(["recipes", "detail", "a", "en"], 1)).toEqual({
      id: "a",
      locale: "en",
      detail: 1,
    });
    expect(savedDetailEntry(["recipes", "search", "a", "en"], 1)).toBeNull();
  });
});

describe("savedRecipeList (spec 0114 AC-12)", () => {
  const recipe = (id: string, name: string, mocktailSafe = true) => ({
    id,
    name,
    imageUrl: null,
    mocktailSafe,
  });
  const entry = (id: string, locale: string, name: string, mocktailSafe = true) => ({
    id,
    locale,
    detail: recipe(id, name, mocktailSafe),
  });

  it("lists recently viewed first, then favorites, then any other saved recipe, once each", () => {
    const entries = [
      entry("c", "en", "C"),
      entry("b", "en", "B"),
      entry("a", "en", "A"),
      entry("a", "es", "A es"),
    ];
    expect(
      savedRecipeList(entries, ["a"], ["b", "a"], "en", false).map((item) => item.name),
    ).toEqual(["A", "B", "C"]);
  });

  it("skips IDs with no saved copy and uses the locale fallback", () => {
    expect(savedRecipeList([entry("a", "es", "A es")], ["x", "a"], [], "en", false)).toEqual([
      { id: "a", name: "A es", imageUrl: null },
    ]);
  });

  it("leaves out recipes that aren't mocktail safe in mocktails only mode", () => {
    const entries = [entry("a", "en", "A", false), entry("b", "en", "B")];
    expect(savedRecipeList(entries, ["a", "b"], [], "en", true).map((item) => item.id)).toEqual([
      "b",
    ]);
  });
});

describe("idsDueForPrefetch (spec 0114 AC-5)", () => {
  const now = Date.parse("2027-01-01T00:00:00Z");
  const saved: Record<string, number> = {
    fresh: now - 1000,
    old: now - FAVORITE_REFRESH_AGE_MS,
    future: now + 60_000,
  };

  it("keeps unsaved and 7 day old copies, in order, and skips fresh ones", () => {
    expect(
      idsDueForPrefetch(["missing", "fresh", "old", "future"], (id) => saved[id], now),
    ).toEqual(["missing", "old"]);
  });
});

describe("settledInBatches", () => {
  it("attempts every item, at most size at a time, and keeps the order", async () => {
    let inFlight = 0;
    let peak = 0;
    const outcomes = await settledInBatches([1, 2, 3, 4, 5], 2, async (n) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      if (n === 2) throw new Error("two");
      return n * 10;
    });
    expect(peak).toBe(2);
    expect(outcomes.map((outcome) => outcome.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
    expect(outcomes[4]).toEqual({ status: "fulfilled", value: 50 });
  });

  it("resolves empty for no items", async () => {
    expect(await settledInBatches([], 4, async () => 1)).toEqual([]);
  });
});
