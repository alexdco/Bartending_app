import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  countWords,
  cursorFilter,
  deleteLearnArticleRow,
  escapeIlike,
  isUuid,
  listAdminLearnArticles,
  updateLearnArticle,
  validateLearnArticleInput,
  type ValidLearnArticleInput,
} from "./adminLearnArticles";

type StubResult = { data: unknown; error: unknown };

// A query builder whose every chained call returns itself and records the
// call; awaiting it (or a terminal single/maybeSingle) resolves to the next
// queued result.
function stubSupabase(results: StubResult[]) {
  const queue = [...results];
  const calls: [string, ...unknown[]][] = [];
  const next = () => Promise.resolve(queue.shift() ?? { data: null, error: null });

  const makeBuilder = () => {
    const builder: Record<string, unknown> = {
      then: (resolve: (value: StubResult) => unknown, reject: (reason: unknown) => unknown) =>
        next().then(resolve, reject),
    };
    for (const method of [
      "select",
      "eq",
      "or",
      "ilike",
      "order",
      "limit",
      "update",
      "insert",
      "delete",
    ]) {
      builder[method] = vi.fn((...args: unknown[]) => {
        calls.push([method, ...args]);
        return builder;
      });
    }
    builder.single = vi.fn(next);
    builder.maybeSingle = vi.fn(next);
    return builder;
  };

  const client = { from: vi.fn(() => makeBuilder()) };
  return { client: client as unknown as SupabaseClient<Database>, calls };
}

const validValues = {
  title: "  What Is a Jigger?  ",
  category: "tools",
  summary:
    "  What a jigger is, why measuring makes better cocktails, and the common jigger sizes.  ",
  bodyMarkdown: "## Intro\n\nBody",
  status: "draft",
};

describe("validateLearnArticleInput (spec 0069 AC-4)", () => {
  it("trims the title and summary and accepts a valid form", () => {
    const result = validateLearnArticleInput(validValues);
    expect(result.error).toBeNull();
    expect(result.data?.title).toBe("What Is a Jigger?");
    expect(result.data?.summary).toBe(validValues.summary.trim());
    expect(result.data?.bodyMarkdown).toBe(validValues.bodyMarkdown);
  });

  it("flags each broken rule next to its field", () => {
    const result = validateLearnArticleInput({
      title: "Ab",
      category: "cocktails",
      summary: "Too short",
      bodyMarkdown: "",
      status: "live",
    });
    expect(result.error?.fieldErrors).toEqual({
      title: "length",
      category: "invalid",
      summary: "length",
      bodyMarkdown: "length",
      status: "invalid",
    });
  });

  it("rejects a body over 20,000 characters and a markdown summary", () => {
    const result = validateLearnArticleInput({
      ...validValues,
      bodyMarkdown: "x".repeat(20_001),
      summary: "**Bold** summary that is long enough to pass the seventy character minimum rule.",
    });
    expect(result.error?.fieldErrors).toEqual({ bodyMarkdown: "length", summary: "markdown" });
  });

  it("checks the title length after trimming", () => {
    expect(
      validateLearnArticleInput({ ...validValues, title: "  Ab  " }).error?.fieldErrors.title,
    ).toBe("length");
    expect(
      validateLearnArticleInput({ ...validValues, title: "x".repeat(121) }).error?.fieldErrors
        .title,
    ).toBe("length");
  });
});

describe("helpers", () => {
  it("counts words split on whitespace", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  ## Intro\n\nTwo  words ")).toBe(4);
  });

  it("escapes ILIKE wildcards", () => {
    expect(escapeIlike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });

  it("quotes the cursor timestamp", () => {
    expect(cursorFilter({ updatedAt: "2026-11-29T12:00:00.123456+00:00", id: "abc" })).toBe(
      'updated_at.lt."2026-11-29T12:00:00.123456+00:00",and(updated_at.eq."2026-11-29T12:00:00.123456+00:00",id.lt.abc)',
    );
  });

  it("checks uuids", () => {
    expect(isUuid("d7389446-31f0-48fd-bc9d-e2c7501bed50")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
  });
});

const input: ValidLearnArticleInput = {
  title: "What Is a Jigger?",
  category: "tools",
  summary: "What a jigger is, why measuring makes better cocktails, and the common jigger sizes.",
  bodyMarkdown: "## Intro",
  status: "published",
};

describe("updateLearnArticle (spec 0069 AC-12)", () => {
  const microseconds = "2026-11-29T12:00:00.123456+00:00";

  it("matches on the exact microsecond updated_at string", async () => {
    const { client, calls } = stubSupabase([
      {
        data: [
          { id: "a", updated_at: "2026-11-29T12:05:00.654321+00:00", published_at: microseconds },
        ],
        error: null,
      },
    ]);

    const result = await updateLearnArticle(client, "a", microseconds, input, undefined);

    expect(calls).toContainEqual(["eq", "updated_at", microseconds]);
    expect(result).toEqual({
      data: { id: "a", updatedAt: "2026-11-29T12:05:00.654321+00:00", publishedAt: microseconds },
      error: null,
    });
  });

  it("returns stale when no row matched", async () => {
    const { client } = stubSupabase([{ data: [], error: null }]);
    expect((await updateLearnArticle(client, "a", microseconds, input, undefined)).error).toEqual({
      reason: "stale",
    });
  });

  it("never sends published_at, and leaves source_topic out unless a draft ran", async () => {
    const { client, calls } = stubSupabase([
      { data: [], error: null },
      { data: [], error: null },
    ]);
    await updateLearnArticle(client, "a", microseconds, input, undefined);
    await updateLearnArticle(client, "a", microseconds, input, "Jigger sizes");

    const updates = calls.filter(([method]) => method === "update").map(([, payload]) => payload);
    expect(updates[0]).not.toHaveProperty("source_topic");
    expect(updates[0]).not.toHaveProperty("published_at");
    expect(updates[1]).toHaveProperty("source_topic", "Jigger sizes");
  });

  it("maps an RLS denial to forbidden", async () => {
    const { client } = stubSupabase([{ data: null, error: { code: "42501", message: "denied" } }]);
    expect((await updateLearnArticle(client, "a", microseconds, input, undefined)).error).toEqual({
      reason: "forbidden",
    });
  });
});

describe("deleteLearnArticleRow (spec 0069 AC-9)", () => {
  it("succeeds when a row was deleted", async () => {
    const { client } = stubSupabase([{ data: [{ id: "a" }], error: null }]);
    expect(await deleteLearnArticleRow(client, "a")).toEqual({ data: { id: "a" }, error: null });
  });

  it("reports was_published when nothing was deleted but the row is still there", async () => {
    const { client } = stubSupabase([
      { data: [], error: null },
      { data: { id: "a" }, error: null },
    ]);
    expect((await deleteLearnArticleRow(client, "a")).error).toEqual({ reason: "was_published" });
  });

  it("counts a row that is already gone as success", async () => {
    const { client } = stubSupabase([
      { data: [], error: null },
      { data: null, error: null },
    ]);
    expect(await deleteLearnArticleRow(client, "a")).toEqual({ data: { id: "a" }, error: null });
  });
});

describe("listAdminLearnArticles (spec 0069 AC-1)", () => {
  const row = (n: number) => ({
    id: `id-${n}`,
    title: `Article ${n}`,
    category: "tools",
    status: "draft",
    updated_at: `2026-11-29T12:00:${String(60 - n).padStart(2, "0")}.000001+00:00`,
    published_at: null,
  });

  it("asks for one extra row and returns a cursor from the last shown row", async () => {
    const { client, calls } = stubSupabase([{ data: [row(1), row(2), row(3)], error: null }]);

    const result = await listAdminLearnArticles(client, { limit: 2 });

    expect(calls).toContainEqual(["limit", 3]);
    expect(result.data?.rows.map((r) => r.id)).toEqual(["id-1", "id-2"]);
    expect(result.data?.nextCursor).toEqual({ updatedAt: row(2).updated_at, id: "id-2" });
  });

  it("has no cursor on the last page", async () => {
    const { client } = stubSupabase([{ data: [row(1)], error: null }]);
    expect((await listAdminLearnArticles(client, { limit: 2 })).data?.nextCursor).toBeNull();
  });

  it("combines the filters and the cursor, newest updated first", async () => {
    const { client, calls } = stubSupabase([{ data: [], error: null }]);

    await listAdminLearnArticles(client, {
      status: "draft",
      category: "wine",
      q: " 50% ",
      cursor: { updatedAt: "2026-11-29T12:00:00.123456+00:00", id: "id-9" },
    });

    expect(calls).toContainEqual(["eq", "status", "draft"]);
    expect(calls).toContainEqual(["eq", "category", "wine"]);
    expect(calls).toContainEqual(["ilike", "title", "%50\\%%"]);
    expect(calls).toContainEqual([
      "or",
      cursorFilter({ updatedAt: "2026-11-29T12:00:00.123456+00:00", id: "id-9" }),
    ]);
    expect(calls).toContainEqual(["order", "updated_at", { ascending: false }]);
    expect(calls).toContainEqual(["order", "id", { ascending: false }]);
    expect(calls).toContainEqual(["limit", 51]);
  });

  it("sends no search when q is blank", async () => {
    const { client, calls } = stubSupabase([{ data: [], error: null }]);
    await listAdminLearnArticles(client, { q: "   " });
    expect(calls.some(([method]) => method === "ilike")).toBe(false);
  });
});
