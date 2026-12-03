import { describe, expect, it } from "vitest";
import {
  EMPTY_RECIPE_JOURNAL,
  NOTE_BODY_MAX,
  checkComment,
  checkNoteBody,
  clampToLength,
  compareEntries,
  formatMadeOn,
  formatMonthHeading,
  groupByMonth,
  isMadeOnInRange,
  journalWithEditedEntry,
  journalWithEntry,
  journalWithoutEntry,
  localDateString,
  noteSaveAction,
  parseJournalEntries,
  parseMadeOn,
  recipeJournalErrorFromPostgres,
  withRemovedRows,
  type JournalEntry,
} from "./recipeJournal";

const entry = (id: string, madeOn: string, createdAt = "2026-11-01T12:00:00Z"): JournalEntry => ({
  id,
  madeOn,
  comment: null,
  createdAt,
});

describe("localDateString (Value sourcing: today)", () => {
  it("uses the local calendar day, not UTC", () => {
    // 23:30 local on 1 Dec: toISOString would give 2 Dec in zones behind UTC.
    expect(localDateString(new Date(2026, 11, 1, 23, 30))).toBe("2026-12-01");
    expect(localDateString(new Date(2026, 11, 2, 0, 5))).toBe("2026-12-02");
  });

  it("pads month and day", () => {
    expect(localDateString(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("parseMadeOn and isMadeOnInRange (AC-5)", () => {
  it("rejects malformed and impossible dates", () => {
    expect(parseMadeOn("2026-02-30")).toBeNull();
    expect(parseMadeOn("26-1-1")).toBeNull();
    expect(parseMadeOn("2026-11-30")).toEqual({ year: 2026, month: 11, day: 30 });
  });

  it("bounds dates to 2000-01-01 through today", () => {
    expect(isMadeOnInRange("2000-01-01", "2026-12-02")).toBe(true);
    expect(isMadeOnInRange("1999-12-31", "2026-12-02")).toBe(false);
    expect(isMadeOnInRange("2026-12-02", "2026-12-02")).toBe(true);
    expect(isMadeOnInRange("2026-12-03", "2026-12-02")).toBe(false);
  });
});

describe("formatMadeOn and month headings (AC-4, AC-7)", () => {
  it("never shifts the day, whatever the zone", () => {
    expect(formatMadeOn("2026-11-01", "en-US", { dateStyle: "long" })).toBe("November 1, 2026");
  });

  it("formats a month heading in the locale", () => {
    expect(formatMonthHeading("2026-11", "en-US")).toBe("November 2026");
  });
});

describe("groupByMonth (AC-7)", () => {
  it("keeps one heading for a month split across pages", () => {
    const pageOne = [entry("a", "2026-11-20"), entry("b", "2026-11-03")];
    const pageTwo = [entry("c", "2026-11-01"), entry("d", "2026-10-31")];
    const groups = groupByMonth([...pageOne, ...pageTwo]);
    expect(groups.map((g) => [g.monthKey, g.entries.length])).toEqual([
      ["2026-11", 3],
      ["2026-10", 1],
    ]);
  });
});

describe("compareEntries", () => {
  it("orders by made_on, then created_at, then id, all descending", () => {
    const sorted = [
      entry("a", "2026-11-01", "2026-11-01T10:00:00Z"),
      entry("b", "2026-11-02", "2026-11-01T09:00:00Z"),
      entry("c", "2026-11-01", "2026-11-01T11:00:00Z"),
      entry("d", "2026-11-01", "2026-11-01T11:00:00Z"),
    ].sort(compareEntries);
    expect(sorted.map((e) => e.id)).toEqual(["b", "d", "c", "a"]);
  });
});

describe("note and comment checks (AC-2, AC-5)", () => {
  it("trims, deletes on empty, and caps at 1000 code points", () => {
    expect(checkNoteBody("  less syrup  ")).toEqual({ kind: "save", body: "less syrup" });
    expect(checkNoteBody("   \n ")).toEqual({ kind: "delete" });
    expect(checkNoteBody("🍸".repeat(NOTE_BODY_MAX)).kind).toBe("save");
    expect(checkNoteBody("x".repeat(NOTE_BODY_MAX + 1))).toEqual({ kind: "too_long" });
  });

  it("treats an empty comment as none and caps at 140", () => {
    expect(checkComment("  ")).toEqual({ ok: true, comment: null });
    expect(checkComment(" party ")).toEqual({ ok: true, comment: "party" });
    expect(checkComment("x".repeat(141))).toEqual({ ok: false });
  });

  it("clamps input by code points", () => {
    expect(clampToLength("🍋🍋🍋", 2)).toBe("🍋🍋");
    expect(clampToLength("abc", 5)).toBe("abc");
  });
});

describe("noteSaveAction (AC-12)", () => {
  it("derives created, updated, deleted, or nothing", () => {
    expect(noteSaveAction(null, "new")).toBe("created");
    expect(noteSaveAction("old", "new")).toBe("updated");
    expect(noteSaveAction("old", "")).toBe("deleted");
    expect(noteSaveAction(null, "")).toBeNull();
  });
});

describe("parseJournalEntries", () => {
  it("keeps well formed items and drops the rest", () => {
    expect(
      parseJournalEntries([
        { id: "a", made_on: "2026-11-01", comment: null, created_at: "t" },
        { id: "b", made_on: "2026-11-01", comment: 4, created_at: "t" },
        "junk",
      ]),
    ).toEqual([{ id: "a", madeOn: "2026-11-01", comment: null, createdAt: "t" }]);
    expect(parseJournalEntries(null)).toEqual([]);
  });
});

describe("optimistic journal updates (AC-3, AC-5, AC-6)", () => {
  const journal = {
    ...EMPTY_RECIPE_JOURNAL,
    makeCount: 3,
    lastMadeOn: "2026-11-03",
    latest: [entry("c", "2026-11-03"), entry("b", "2026-11-02"), entry("a", "2026-11-01")],
  };

  it("adds a log at the top and keeps 3", () => {
    const next = journalWithEntry(journal, entry("d", "2026-11-04"));
    expect(next.makeCount).toBe(4);
    expect(next.lastMadeOn).toBe("2026-11-04");
    expect(next.latest.map((e) => e.id)).toEqual(["d", "c", "b"]);
  });

  it("removes an entry and lowers the count", () => {
    const next = journalWithoutEntry(journal, "b");
    expect(next.makeCount).toBe(2);
    expect(next.latest.map((e) => e.id)).toEqual(["c", "a"]);
    expect(journalWithoutEntry({ ...journal, makeCount: 1 }, "c").lastMadeOn).toBeNull();
  });

  it("moves an edited entry to its new place", () => {
    const next = journalWithEditedEntry(journal, { id: "a", madeOn: "2026-11-05", comment: "x" });
    expect(next.latest.map((e) => e.id)).toEqual(["a", "c", "b"]);
    expect(next.lastMadeOn).toBe("2026-11-05");
  });
});

describe("withRemovedRows (AC-6)", () => {
  it("shows a removed entry in its own place after a refetch dropped it", () => {
    const items = withRemovedRows(
      [entry("c", "2026-11-03"), entry("a", "2026-11-01")],
      [entry("b", "2026-11-02")],
    );
    expect(items.map((i) => `${i.kind}:${i.entry.id}`)).toEqual([
      "entry:c",
      "removed:b",
      "entry:a",
    ]);
  });

  it("shows a removed entry once even while the list still has it", () => {
    const items = withRemovedRows([entry("b", "2026-11-02")], [entry("b", "2026-11-02")]);
    expect(items).toEqual([{ kind: "removed", entry: entry("b", "2026-11-02") }]);
  });
});

describe("recipeJournalErrorFromPostgres", () => {
  it("maps raised and constraint errors", () => {
    expect(recipeJournalErrorFromPostgres({ code: "P0001", message: "made_it_limit" })).toBe(
      "made_it_limit",
    );
    expect(recipeJournalErrorFromPostgres({ code: "P0001", message: "made_on_in_future" })).toBe(
      "made_on_in_future",
    );
    expect(recipeJournalErrorFromPostgres({ code: "23514" })).toBe("invalid_value");
    expect(recipeJournalErrorFromPostgres({ code: "23505" })).toBe("already_exists");
    expect(recipeJournalErrorFromPostgres({ code: "42501" })).toBe("unknown");
  });
});
