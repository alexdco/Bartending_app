import { describe, expect, it } from "vitest";
import {
  buildShelfScanCompletedEvent,
  buildShelfScanFailedEvent,
  buildShelfScanItemsAddedEvent,
} from "./analytics";
import {
  buildShelfScanReview,
  mapUnmatchedShelfScanRow,
  shelfScanAddedCounts,
  shelfScanCompletedCounts,
  shelfScanFailedReason,
  type ShelfScanResult,
} from "./shelfScan";

const RESULT: ShelfScanResult = {
  matches: [
    { ingredientId: "gin", name: "Gin", seen: "Tanqueray", confident: true },
    { ingredientId: "vodka", name: "Vodka", seen: "Absolut?", confident: false },
    { ingredientId: "campari", name: "Campari", seen: "Campari", confident: true },
  ],
  unmatched: [{ seen: "Cynar" }, { seen: "Mystery" }],
  hiddenCount: 2,
};

describe("shelf scan events (spec 0074 AC-14)", () => {
  it("shelf_scan_completed carries exactly the four counts", () => {
    const wider = { matched: 2, unmatched: 1, in_pantry: 1, hidden: 0, seen: "Tanqueray" };
    expect(buildShelfScanCompletedEvent(wider)).toEqual({
      name: "shelf_scan_completed",
      properties: { matched: 2, unmatched: 1, in_pantry: 1, hidden: 0 },
    });
  });

  it("shelf_scan_items_added carries exactly added and mapped_from_unmatched", () => {
    const wider = { added: 3, mapped_from_unmatched: 1, ids: ["gin"] };
    expect(buildShelfScanItemsAddedEvent(wider)).toEqual({
      name: "shelf_scan_items_added",
      properties: { added: 3, mapped_from_unmatched: 1 },
    });
  });

  it("shelf_scan_failed carries exactly reason", () => {
    expect(buildShelfScanFailedEvent({ reason: "bad_image" })).toEqual({
      name: "shelf_scan_failed",
      properties: { reason: "bad_image" },
    });
  });
});

describe("shelfScanCompletedCounts", () => {
  it("counts the rows the user sees, plus the hidden count", () => {
    const rows = buildShelfScanReview(RESULT, new Set(["campari"]));
    expect(shelfScanCompletedCounts(rows, RESULT.hiddenCount)).toEqual({
      matched: 2,
      unmatched: 2,
      in_pantry: 1,
      hidden: 2,
    });
  });

  it("is all zero for an empty review", () => {
    expect(shelfScanCompletedCounts([], 0)).toEqual({
      matched: 0,
      unmatched: 0,
      in_pantry: 0,
      hidden: 0,
    });
  });
});

describe("shelfScanAddedCounts", () => {
  it("counts only added rows that came from a mapped unmatched bottle", () => {
    const rows = buildShelfScanReview(RESULT, new Set());
    const mapped = mapUnmatchedShelfScanRow(
      { rows, selected: new Set(["gin", "campari"]) },
      "unmatched:0",
      { ingredientId: "cynar", name: "Cynar" },
      new Set(),
    );
    expect(shelfScanAddedCounts(mapped.rows, mapped.selected)).toEqual({
      added: 3,
      mapped_from_unmatched: 1,
    });
  });

  it("does not count a mapped row the user unchecked", () => {
    const rows = buildShelfScanReview(RESULT, new Set());
    const mapped = mapUnmatchedShelfScanRow(
      { rows, selected: new Set(["gin"]) },
      "unmatched:0",
      { ingredientId: "cynar", name: "Cynar" },
      new Set(),
    );
    expect(shelfScanAddedCounts(mapped.rows, new Set(["gin"]))).toEqual({
      added: 1,
      mapped_from_unmatched: 0,
    });
  });
});

describe("shelfScanFailedReason", () => {
  it("maps the limited step to limit and keeps the others", () => {
    expect(shelfScanFailedReason("limited")).toBe("limit");
    expect(shelfScanFailedReason("error")).toBe("error");
    expect(shelfScanFailedReason("bad_image")).toBe("bad_image");
    expect(shelfScanFailedReason("process_failed")).toBe("process_failed");
  });
});
