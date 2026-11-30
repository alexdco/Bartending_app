import { describe, expect, it } from "vitest";
import { parseAdminNameReviewPage, toAdminNameActionResult } from "./adminDisplayNameReview";

const row = {
  user_id: "u1",
  approved_name: "Kept",
  candidate: "Bad Name",
  is_existing_name: false,
  status: "flagged",
  label: "flagged",
  flag_note: "slur",
  screening_attempts: 0,
  submitted_at: "2026-11-29T10:00:00Z",
};

describe("parseAdminNameReviewPage", () => {
  it("parses rows and the cursor", () => {
    const page = parseAdminNameReviewPage({
      rows: [row],
      next_cursor: { label: "flagged", submitted_at: row.submitted_at, user_id: "u1" },
    });
    expect(page.rows).toEqual([
      {
        userId: "u1",
        approvedName: "Kept",
        candidate: "Bad Name",
        isExistingName: false,
        status: "flagged",
        label: "flagged",
        flagNote: "slur",
        screeningAttempts: 0,
        submittedAt: row.submitted_at,
      },
    ]);
    expect(page.nextCursor).toEqual({
      label: "flagged",
      submittedAt: row.submitted_at,
      userId: "u1",
    });
  });

  it("skips rows with a missing candidate or an unknown label", () => {
    const page = parseAdminNameReviewPage({
      rows: [{ ...row, candidate: null }, { ...row, label: "approved" }, row],
      next_cursor: null,
    });
    expect(page.rows).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it("keeps a null approved name and note", () => {
    const page = parseAdminNameReviewPage({
      rows: [
        { ...row, approved_name: null, flag_note: null, label: "not_screened", status: "pending" },
      ],
    });
    expect(page.rows[0]).toMatchObject({
      approvedName: null,
      flagNote: null,
      label: "not_screened",
    });
  });

  it("returns an empty page for a bad shape", () => {
    expect(parseAdminNameReviewPage(null)).toEqual({ rows: [], nextCursor: null });
    expect(parseAdminNameReviewPage([])).toEqual({ rows: [], nextCursor: null });
  });
});

describe("toAdminNameActionResult", () => {
  it("passes approved, reset, and stale through as successes", () => {
    expect(toAdminNameActionResult("approved", null)).toEqual({ data: "approved", error: null });
    expect(toAdminNameActionResult("reset", null)).toEqual({ data: "reset", error: null });
    expect(toAdminNameActionResult("stale", null)).toEqual({ data: "stale", error: null });
  });

  it("maps forbidden and anything else", () => {
    expect(toAdminNameActionResult(null, { message: "forbidden" }).error).toEqual({
      reason: "forbidden",
    });
    expect(toAdminNameActionResult(null, { message: "boom" }).error).toEqual({
      reason: "request_failed",
      message: "boom",
    });
    expect(toAdminNameActionResult("weird", null).error).toEqual({
      reason: "request_failed",
      message: "unexpected response",
    });
  });
});
