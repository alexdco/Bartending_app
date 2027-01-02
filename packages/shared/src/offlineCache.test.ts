import { describe, expect, it } from "vitest";
import {
  createPersistFilter,
  dropExpiredRecipeDetails,
  isDataHoldingQuery,
  isSuccessfulQuery,
  restorableClient,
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
